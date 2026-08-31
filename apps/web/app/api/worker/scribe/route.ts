import { NextResponse, type NextRequest } from "next/server";
import { Receiver } from "@upstash/qstash";
import { AI_QUOTA_DRAFT_FAILURE, ScribeJobSchema } from "@repo/contracts";
import { InvalidTransitionError, draftFailureMessage } from "@repo/core";
import { withTenant } from "@repo/db";
import { consumeAiConsult } from "@/lib/ai-quota";
import { CLINICAL_ACCESS_METADATA_ONLY, readDraft } from "@/lib/clinical-access";
import { acquireScribeLease, releaseScribeLease } from "@/lib/scribe-lease";
import { buildScribeService, buildStorage, internalWorkerSecret } from "@/lib/scribe-services";

export const maxDuration = 300; // pipeline ASR+LLM pode demorar

/**
 * Tentativas do pipeline DENTRO do job, antes de dar o rascunho por perdido
 * (D79, opção 1).
 *
 * ────────────────────────────────────────────────────────────────────────────
 * POR QUE 3, E POR QUE UM NÚMERO E NÃO "até dar certo"
 *
 * O áudio está na mão do worker e ainda não foi apagado; uma falha transitória
 * do ASR (429, 502, conexão cortada) hoje custa a consulta inteira, e a segunda
 * chamada quase sempre resolve. Três tentativas cobrem a maior parte disso sem
 * mudar retenção nenhuma.
 *
 * ⚠️ O teto existe porque ASR e LLM são pagos POR USO. Worker que tenta para
 * sempre é pior que worker que desiste: a franquia debitada é uma só (a chave é o
 * `draftId`), então um laço infinito gastaria com o fornecedor sem nunca cobrar
 * do plano — conta aberta, invisível, crescendo. Três é o mesmo raciocínio do
 * `MAX_IMPORT_REPROCESS` em `lib/ai-quota.ts`.
 *
 * ⚠️ E o retry é do PROCESSAMENTO, não do débito: `consumeAiConsult` fica FORA
 * do laço, chamado uma vez, antes. Retentar dentro dele é o erro caro deste
 * sprint.
 */
const MAX_PIPELINE_ATTEMPTS = 3;

/**
 * ☠️ O OUTRO TETO — O DE TEMPO. Um teto que não segura tempo não é teto.
 *
 * ────────────────────────────────────────────────────────────────────────────
 * A ARITMÉTICA QUE FALTAVA
 *
 * `MAX_PIPELINE_ATTEMPTS` conta TENTATIVAS. O runtime conta SEGUNDOS: o
 * `maxDuration` acima são 300. Uma `asr.transcribe()` do Deepgram é bounded em
 * `ASR_TIMEOUT_SECONDS` (90s, ver `DeepgramASRAdapter`) — e antes deste sprint
 * não era bounded em nada, porque o SDK v5 retenta 2× por conta própria em
 * 408/429/≥500 honrando `Retry-After` até 60s. Três tentativas de cima × três
 * requisições de baixo = até nove chamadas e ~360s, acima do `maxDuration`.
 *
 * ⚠️ OS DOIS TETOS TÊM DE FECHAR JUNTOS, e é o de tempo que manda. Com o ASR em
 * 90s a conta fecha: 3 × 90 + 1,5 de backoff = 271,5 ≤ 280, então as três
 * tentativas acontecem mesmo no pior caso, em que cada falha queima o timeout
 * inteiro. ⚠️ **Subir `ASR_TIMEOUT_SECONDS` reduz tentativas em silêncio**: com
 * 150s, 2 × 150 = 300 > 280 e a segunda tentativa nem inicia — o retry sumiria
 * justamente na falha lenta. Isso foi medido, proposto e revertido em 17/08/2026
 * (a razão está escrita no `ASR_TIMEOUT_SECONDS`). Quem mexer num dos dois
 * números refaz esta conta.
 *
 * ⚠️ E ESTOURAR O `maxDuration` NÃO É "o job demora": a invocação é MORTA pelo
 * runtime, e aí **nada** do `catch`/`finally` roda. O áudio fica no S3, o
 * rascunho fica GRAVANDO, a sessão fica PROCESSANDO e a tela gira para sempre —
 * ou seja, o retry desligaria a garantia do critério 7 (áudio efêmero) pelo
 * caminho do tempo. Somado ao `Upstash-Retries: 3` do QStash, seriam até 4
 * entregas × 3 tentativas com UM débito de franquia: a "conta aberta, invisível,
 * crescendo" que o comentário acima descreve, alcançada sem laço infinito.
 *
 * Antes do retry uma tentativa cabia com folga. Com três, não cabia — a dívida
 * nasceu com o laço, então o laço é quem paga.
 *
 * O orçamento sai do `maxDuration`, na mesma unidade, menos a reserva do
 * `finally` (apagar o áudio no S3 + duas escritas no banco + a trilha). O
 * `finally` é o que garante o critério 7: ele NÃO pode ser o que fica sem tempo.
 */
const FINALLY_RESERVE_MS = 20_000;
const PIPELINE_BUDGET_MS = maxDuration * 1000 - FINALLY_RESERVE_MS;

/**
 * Espera entre tentativas (multiplicada pelo número da tentativa: 500ms, 1s).
 * Curta de propósito — o orçamento do job é `maxDuration` (300s) e quem está do
 * outro lado é um médico olhando a tela de "Gerando o rascunho…". Backoff longo
 * aqui não espera o provedor voltar (queda de provedor dura minutos ou horas, e
 * isso a D79 resolveu por outro caminho: o registro manual); ele só desempilha o
 * pico de um 429.
 */
const PIPELINE_RETRY_BASE_MS = 500;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Estados em que o rascunho JÁ chegou ao fim com sucesso — os que autorizam o
 * worker a tratar uma entrada nova como duplicata e sair em paz (F2).
 *
 * `APROVADO` entra junto porque a reentrega pode chegar depois de o médico já ter
 * aprovado: aí o `ProntuarioEntry` existe e é imutável, e mexer na sessão seria
 * pior ainda que no caso de AGUARDANDO_REVISAO.
 */
const DRAFT_SUCCESS_STATES = new Set(["AGUARDANDO_REVISAO", "APROVADO"]);

/**
 * Estado do rascunho — METADADO, lido pelo ponto único de acesso clínico.
 *
 * ⚠️ Vai por `readDraft` com `CLINICAL_ACCESS_METADATA_ONLY` e não por
 * `tx.prontuarioDraft.findUnique`: a invariante 3 do AGENTS.md vale para o
 * MODELO, não para o campo, e o `scripts/check-clinical-access.mjs` FALHA O BUILD
 * numa leitura direta — mesmo de um campo inocente. É o mesmo caminho que o
 * `page.tsx` e o `stream/route.ts` usam, pelo mesmo motivo.
 *
 * ⚠️ Devolve `null` se a leitura falhar, e isso é uma escolha de segurança, não
 * desleixo: sem confirmar que o rascunho chegou ao fim, o worker NÃO tem
 * autorização para sair em paz e cai no tratamento normal de falha. O lado seguro
 * do erro aqui é FALHOU, nunca "presumo que deu certo".
 */
async function readDraftStage(tenantId: string, draftId: string): Promise<string | null> {
  try {
    const draft = await withTenant(tenantId, (tx) =>
      readDraft(tx, CLINICAL_ACCESS_METADATA_ONLY, draftId),
    );
    return draft?.state ?? null;
  } catch (e) {
    console.error("[worker:scribe] não foi possível ler o estado do rascunho:", e);
    return null;
  }
}

/**
 * Roda o pipeline com retry e, se nunca der certo, lança o **PRIMEIRO** erro.
 *
 * ⚠️ O primeiro, não o último, e isso é a diferença entre a tela dizer a verdade
 * e a tela mentir: o erro que diagnostica a falha é o original ("Deepgram fora do
 * ar"). O da última tentativa costuma ser consequência do estado em que a
 * primeira deixou o rascunho, e é ele que ia para `failDraft` — ou seja, para os
 * olhos do médico.
 *
 * ⚠️ `InvalidTransitionError` interrompe o laço na hora. Ela significa que o
 * rascunho JÁ AVANÇOU de estado — a transcrição existe e a falha foi depois
 * dela. Retentar `processDraft` daí não transcreve nada de novo (a máquina de
 * estados recusa TRANSCREVENDO → TRANSCREVENDO): só queima tentativa. E não
 * precisa, porque este caso já tem dono — é o `retryDraft`, que re-estrutura a
 * partir do transcript preservado, acionado pelo médico na tela. A D79 diz isso
 * com estas palavras: "o buraco é só a falha DURANTE a transcrição, quando ainda
 * não há transcript — e é exatamente ali que o retry no job age".
 */
async function processWithRetry(
  service: ReturnType<typeof buildScribeService>,
  draftId: string,
  // O tipo vem do próprio `processDraft` para não haver união de `mode` escrita à
  // mão aqui, que poderia divergir do contrato sem ninguém notar.
  options: Parameters<ReturnType<typeof buildScribeService>["processDraft"]>[1],
): Promise<void> {
  const inicio = Date.now();
  let firstError: unknown;
  /**
   * Quanto a tentativa mais longa levou até agora — a estimativa do que a
   * PRÓXIMA vai custar. Medida em vez de chutada: uma constante "tentativa dura
   * X" envelheceria escondida a cada mudança de modelo ou de fornecedor.
   */
  let maiorTentativaMs = 0;

  for (let attempt = 1; attempt <= MAX_PIPELINE_ATTEMPTS; attempt++) {
    const inicioDaTentativa = Date.now();
    try {
      await service.processDraft(draftId, options);
      if (attempt > 1) {
        console.warn(`[worker:scribe] pipeline recuperado na tentativa ${attempt}.`);
      }
      return;
    } catch (error) {
      if (attempt === 1) firstError = error;
      if (error instanceof InvalidTransitionError) break;
      if (attempt >= MAX_PIPELINE_ATTEMPTS) break;

      maiorTentativaMs = Math.max(maiorTentativaMs, Date.now() - inicioDaTentativa);
      const espera = PIPELINE_RETRY_BASE_MS * attempt;
      const gasto = Date.now() - inicio;

      /*
       * ⚠️ NÃO INICIAR uma tentativa que não caiba. A pergunta não é "já
       * estourou?" — é "o que sobrou dá para mais uma tentativa E para o
       * `finally`?". Perguntar depois de estourar é tarde: a invocação já teria
       * sido morta no meio, com o áudio no bucket.
       */
      if (gasto + espera + maiorTentativaMs > PIPELINE_BUDGET_MS) {
        console.warn(
          `[worker:scribe] orçamento de tempo esgotado (${Math.round(gasto / 1000)}s de ` +
            `${Math.round(PIPELINE_BUDGET_MS / 1000)}s); desistindo na tentativa ${attempt} ` +
            `de ${MAX_PIPELINE_ATTEMPTS} para o descarte do áudio ainda caber.`,
        );
        break;
      }

      console.warn(
        `[worker:scribe] tentativa ${attempt}/${MAX_PIPELINE_ATTEMPTS} falhou; tentando de novo:`,
        error instanceof Error ? error.message : error,
      );
      await sleep(espera);
    }
  }

  throw firstError;
}

/**
 * Worker do scribe (arquitetura §5): consome o job do QStash e leva o rascunho
 * de GRAVANDO até AGUARDANDO_REVISAO — transcreve (ASRPort), estrutura
 * (LLMPort, saída Zod-validada), DESCARTA O ÁUDIO e notifica via SSE (o
 * stream observa a sessão no banco).
 *
 * Confiança: assinatura QStash (produção) OU segredo interno de dev — o
 * tenantId do payload só é usado depois dessa validação.
 */
async function isTrusted(req: NextRequest, rawBody: string): Promise<boolean> {
  const signature = req.headers.get("upstash-signature");
  if (signature && process.env.QSTASH_CURRENT_SIGNING_KEY) {
    const receiver = new Receiver({
      currentSigningKey: process.env.QSTASH_CURRENT_SIGNING_KEY,
      nextSigningKey: process.env.QSTASH_NEXT_SIGNING_KEY ?? "",
    });
    try {
      // `url` amarra a assinatura a ESTE endpoint: sem ele, uma mensagem
      // legitimamente assinada para outro endpoint da mesma conta QStash
      // poderia ser reapresentada aqui.
      //
      // Usamos a MESMA constante do publisher (scribe-services.ts), não
      // `req.url`: o QStash assina a URL publicada, enquanto `req.url` é
      // derivada do header Host em runtime. Atrás de proxy/CDN (TLS terminado
      // sem x-forwarded-proto, apex vs www, barra final) as duas divergem e
      // TODO job cairia em 401 até o QStash desistir. De quebra, o Host é
      // influenciável pelo cliente e a constante não é.
      const expectedUrl = `${process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000"}/api/worker/scribe`;
      return await receiver.verify({ signature, body: rawBody, url: expectedUrl });
    } catch {
      return false;
    }
  }
  // Fallback dev (DirectQueueAdapter) — NUNCA aceito em produção.
  if (process.env.NODE_ENV !== "production") {
    return req.headers.get("x-zyma-internal") === internalWorkerSecret();
  }
  return false;
}

export async function POST(req: NextRequest) {
  const rawBody = await req.text();
  if (!(await isTrusted(req, rawBody))) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const parsed = ScribeJobSchema.safeParse(JSON.parse(rawBody));
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid_job" }, { status: 400 });
  }
  const { tenantId, sessionId, draftId, audioKey, mode } = parsed.data;

  /*
   * ═══════════════════════════════════════════════════════════════════════════
   * ☠️ A CONSTRUÇÃO VEM ANTES DO DÉBITO — E É ELA QUE VALIDA A CONFIGURAÇÃO (B394)
   *
   * Esta linha morava lá embaixo, depois de `consumeAiConsult` e de
   * `acquireScribeLease`, e **fora do `try`**. Ordem medida no gate:
   * débito **271** → lease **389** → construção **415** → `try` **418**.
   *
   * Quando o default do Gemini foi removido de propósito (para falhar alto sem
   * `GEMINI_MODEL`), isso criou um `throw` na CONSTRUÇÃO. Consequência de um erro
   * de configuração NOSSO: **a franquia do cliente já debitada**, o lease preso
   * por ~360s, o áudio não descartado e o rascunho sem ir para FALHOU.
   *
   * ✅ O que NÃO acontecia, e foi medido (`chamouRede=false`): nenhuma chamada
   * paga a provedor. `buildScribeService` constrói ASR e LLM juntos e **nenhum
   * dos dois construtores faz I/O** — é exatamente isso que torna seguro subir a
   * construção para cá. Ela não custa nada e passa a ser a validação de config
   * mais cedo do fluxo.
   *
   * ⚠️ **POR QUE SUBIR E NÃO SÓ ENVOLVER NUM `try`**: envolver trataria o erro
   * com elegância, mas a cota do cliente já teria sido consumida — e não há
   * caminho de estorno (`consumeAiConsult` é idempotente por `draftId`, não
   * reversível). O dano da B394 não é o `throw` solto, é o cliente pagar por um
   * erro nosso. Subindo, nada foi gasto quando o erro acontece.
   *
   * ⛔ E NÃO memoize `buildScribeService` para "economizar" agora que ela subiu:
   * o contexto de consumo fica preso à INSTÂNCIA, e um adapter cacheado carimba
   * TODAS as linhas de `AiCallUsage` com o `refId` do primeiro job do processo —
   * sem quebrar nada e sem avisar ninguém. Ver o alerta em `buildLLM`.
   *
   * O `draftId` desce junto (feature 2.3): é ele que vira `AiCallUsage.refId` e
   * casa a linha de CUSTO com a linha de FRANQUIA (`AiUsageEvent`) do mesmo
   * rascunho. Sem ele o gasto existiria como total do mês e ninguém saberia de
   * qual consulta veio.
   * ═══════════════════════════════════════════════════════════════════════════
   */
  const service = buildScribeService(tenantId, draftId);
  const storage = buildStorage();

  /*
   * ⚠️ O PONTO DE CONSUMO (Épico 21, Bloco 1.1).
   *
   * Até aqui este worker validava só o HMAC do QStash: nem franquia, nem
   * assinatura ativa. E como ele é quem chama ASR e LLM, era aqui que o
   * dinheiro saía — enquanto os dois únicos gates existentes ficavam lá atrás,
   * em `chooseCapture` e `claimPairing`, puláveis chamando
   * `finalizeRecording` direto.
   *
   * Agora o crédito é debitado AQUI, imediatamente antes do custo. As portas
   * anteriores seguem checando, mas só para falhar cedo — quem autoriza é
   * esta linha. Fechar o ponto de consumo fecha todos os caminhos de uma vez,
   * inclusive os que ainda não existem.
   *
   * `draftId` é a chave de idempotência: reentrega do QStash não debita duas
   * vezes (ver lib/ai-quota.ts).
   */
  const debit = await consumeAiConsult(tenantId, draftId);
  if (!debit.ok) {
    await withTenant(tenantId, async (tx) => {
      await tx.consultationSession.update({
        where: { id: sessionId },
        data: { state: "FALHOU" },
      });
      /*
       * O RASCUNHO também é marcado — antes ele ficava em GRAVANDO para sempre,
       * com a sessão em FALHOU (D78, critério 9), e a tela de falha não tinha o
       * que dizer, porque a `errorMessage` mora no rascunho e estava vazia.
       *
       * A mensagem é a constante COMPARTILHADA: é ela que o stream reconhece
       * para dizer à tela que "Tentar novamente" não tem chance neste mês.
       *
       * ⚠️ E o `audioKey` NÃO é zerado aqui. Ele era — e isso criava órfão de
       * PHI: com o `deleteObject` abaixo falhando (403 do S3), o objeto FICAVA no
       * bucket e o ponteiro já era `null`. Áudio de consulta médica sem ponteiro
       * é áudio que ninguém encontra para apagar depois, sem prazo e sem dono
       * (LGPD art. 5º, II — o assunto do B351). O `state` e a `errorMessage` não
       * dependem do storage e ficam gravados de qualquer forma; a chave só cai
       * DEPOIS de o objeto ter ido, logo abaixo.
       */
      await tx.prontuarioDraft.update({
        where: { id: draftId },
        data: { state: "FALHOU", errorMessage: AI_QUOTA_DRAFT_FAILURE },
      });
      await tx.auditLog.create({
        data: {
          tenantId,
          action: "scribe.blocked_by_quota",
          metadata: { sessionId, draftId, reason: debit.reason, limit: debit.limit },
        },
      });
    });
    /*
     * Descarta o áudio: sem processar, ele não tem por que continuar existindo.
     *
     * ⚠️ A ORDEM É A MESMA DO `finally` LÁ EMBAIXO, e ela é a regra: **apagar
     * primeiro, zerar o ponteiro depois — e só se o apagar deu certo.** Se o
     * `deleteObject` rejeitar, o `audioKey` FICA, porque ponteiro para objeto que
     * existe é recuperável e ponteiro nulo para objeto que existe não é.
     */
    try {
      await buildStorage().deleteObject(audioKey);
      await withTenant(tenantId, (tx) =>
        tx.prontuarioDraft.update({ where: { id: draftId }, data: { audioKey: null } }),
      );
    } catch (e) {
      console.error("[worker:scribe] falha ao descartar áudio:", e);
    }
    console.warn(
      `[worker:scribe] job recusado por franquia (tenant ${tenantId}, ${debit.reason}).`,
    );
    // 200 de propósito: o job não deve ser reentregue — a recusa é definitiva
    // até a clínica trocar de plano ou virar o mês.
    return NextResponse.json({ ok: false, reason: debit.reason });
  }

  /*
   * ☠️ DUAS ENTREGAS DO MESMO JOB **AO MESMO TEMPO** (F3 / B357).
   *
   * O QStash é at-least-once. Quando o timeout da entrega é menor que a duração
   * do pipeline, a segunda entrega chega com a primeira ainda EM VOO — e as duas
   * rodam o pipeline inteiro. Medido: `débitos: 1, asr: 2, llm: 2`. A franquia do
   * cliente está protegida (o débito é idempotente por `draftId`); o FORNECEDOR
   * não: duas transcrições e duas estruturações pagas por uma consulta. Não
   * aparece em tela nenhuma, só na fatura — e o retry deste sprint TRIPLICA a
   * janela em que as duas entregas se cruzam.
   *
   * ⚠️ ISTO É DIFERENTE DA REENTREGA DEPOIS DO FIM (F2, tratada no `catch`). Lá o
   * estado do rascunho denuncia a duplicata; aqui não há estado nenhum ainda,
   * porque o primeiro worker mal começou.
   *
   * ⚠️ E VEM DEPOIS DO DÉBITO E DA RECUSA POR FRANQUIA, de propósito: aquele ramo
   * tem semântica própria (apaga o áudio, marca FALHOU, 200 definitivo) e é
   * guardado por seis travas em `test/scribe-worker-audio.test.ts`. Tomar lease
   * antes dele significaria segurar um lease de um job que nunca vai rodar.
   *
   * ☠️ O PERDEDOR NÃO PODE ENTRAR NO `try/finally` ABAIXO. O `finally` apaga o
   * áudio no S3: se o perdedor passasse por ele, apagaria o áudio que o VENCEDOR
   * ainda está transcrevendo — trocaríamos custo dobrado (dinheiro) por consulta
   * perdida (a consulta do paciente), que é infinitamente pior. Por isso a tomada
   * fica ACIMA do `try`, e o perdedor devolve daqui sem tocar em áudio, em
   * sessão, em rascunho nem em `failDraft`.
   *
   * ☠️ E O PERDEDOR DEVOLVE **409**, NÃO 200. A distinção é a coisa mais fácil de
   * "simplificar" de volta neste arquivo, e ela custa uma consulta.
   *
   *   • **200 é para "FEITO"** — é o F2, logo abaixo no `catch`: o job já foi
   *     processado, a duplicata não tem o que fazer, e encerrar a mensagem é a
   *     verdade;
   *   • **409 é para "OCUPADO, VOLTE"** — é aqui: o perdedor NÃO tratou nada. Um
   *     200 seria mentira, e o QStash acredita nela.
   *
   * ⚠️ POR QUE A MENTIRA CUSTA CARO, com a janela nomeada: se o vencedor for
   * ABATIDO pelo runtime aos 300s (`maxDuration`), ele não roda o `finally` e não
   * libera o lease; o QStash não recebe resposta dele e reentrega. Essa reentrega
   * caindo **antes** dos 360s do TTL encontraria o lease morto ainda vivo e
   * receberia 200 — e **200 encerra a mensagem**. Sobram ~60s de janela em que o
   * rascunho fica pendurado, a sessão em PROCESSANDO e a tela girando, sem
   * sweeper nenhum para recolher. Com 409 o QStash reentrega de novo, e a
   * entrega seguinte encontra ou o lease expirado (toma e processa) ou o job
   * pronto (sai pelo F2).
   *
   * ⚠️ E a janela abre exatamente quando as coisas JÁ estão dando errado. Antes do
   * lease este caso era "caro mas funcionava" — a duplicata processava, pagando
   * dobrado, e produzia rascunho. Com lease + 200 viraria "barato e encalhado":
   * trocar custo por consulta perdida é a mesma direção errada que o fail-open do
   * `scribe-lease.ts` recusa.
   *
   * ⚠️ A reentrega extra é BARATA de propósito: o perdedor faz um INSERT
   * condicional e uma linha de trilha — zero ASR, zero LLM. É o que uma duplicata
   * deve custar.
   *
   * ⚠️ E a trilha registra — silêncio foi o que deixou este defeito viver
   * escondido até o gate de falhas medir a conta.
   */
  const lease = await acquireScribeLease(tenantId, draftId);
  if (!lease.ok) {
    console.warn(
      `[worker:scribe] entrega concorrente do rascunho ${draftId} (tenant ${tenantId}); ` +
        "outro worker está com o lease — recuando sem tocar em áudio nem em estado.",
    );
    await withTenant(tenantId, (tx) =>
      tx.auditLog.create({
        data: {
          tenantId,
          action: "scribe.concurrent_delivery",
          metadata: { sessionId, draftId },
        },
      }),
    );
    // 409 Conflict: "outro está com este recurso". Não-2xx = o QStash reentrega,
    // que é o que se quer — o trabalho NÃO foi feito por ninguém ainda.
    return NextResponse.json({ ok: false, reason: "in_progress" }, { status: 409 });
  }

  try {
    // mode (B27): DITADO usa o prompt de ditado; ausente = AMBIENTE (diálogo).
    // O retry (D79) é AQUI DENTRO: o débito já aconteceu e não se repete.
    await processWithRetry(service, draftId, { ...(mode ? { mode } : {}) });
    await withTenant(tenantId, async (tx) => {
      await tx.consultationSession.update({
        where: { id: sessionId },
        data: { state: "PRONTA" },
      });
      await tx.auditLog.create({
        data: {
          tenantId,
          action: "session.transitioned",
          metadata: { sessionId, to: "PRONTA", via: "worker" },
        },
      });
    });
  } catch (error) {
    /*
     * ☠️ ESTE JOB JÁ FOI FEITO? (F2 — reentrega de job CONCLUÍDO.)
     *
     * O QStash é at-least-once. Na segunda entrega de um job que deu certo, o
     * débito devolve `already_counted` (a idempotência funciona), o pipeline roda
     * e `transcribeDraft` lança `InvalidTransitionError`, porque o rascunho já
     * está em AGUARDANDO_REVISAO. Até aqui, tudo correto.
     *
     * O defeito estava no que vinha depois: `failDraft` também lança (a máquina
     * recusa AGUARDANDO_REVISAO → FALHOU) e o `catch {}` vazio engolia — mas o
     * `consultationSession.update` **não passa por máquina de estados nenhuma** e
     * gravava. Resultado medido: a sessão caía de PRONTA para FALHOU com o
     * rascunho PRONTO. E como o `page.tsx` só redireciona para `/revisao` quando a
     * sessão é PRONTA/APROVADA, o rascunho ficava ENCALHADO: a tela do critério 9
     * oferecia "registrar manualmente" uma consulta que a IA já havia entregue, e
     * o médico redigitava o que existia.
     *
     * ⚠️ Reentrega de job concluído não é falha — é DUPLICATA. O worker reconhece
     * e sai em paz: não toca na sessão, não chama `failDraft`, e devolve 200 (um
     * não-200 faria o QStash reentregar de novo, repetindo tudo).
     *
     * ⚠️ E A DISTINÇÃO É PELO ESTADO REAL DO RASCUNHO, não pelo tipo do erro
     * sozinho: `InvalidTransitionError` também sai de corrida de verdade (duas
     * entregas em voo ao mesmo tempo, sem lease — que é bug reportado à parte). O
     * que autoriza sair em paz é o rascunho estar num estado de SUCESSO. As duas
     * condições juntas, nunca uma.
     */
    if (error instanceof InvalidTransitionError) {
      const estado = await readDraftStage(tenantId, draftId);
      if (estado !== null && DRAFT_SUCCESS_STATES.has(estado)) {
        console.warn(
          `[worker:scribe] reentrega de job já concluído (rascunho ${draftId} em ${estado}); nada a fazer.`,
        );
        // A trilha registra — silêncio é o que deixou isto viver escondido.
        await withTenant(tenantId, (tx) =>
          tx.auditLog.create({
            data: {
              tenantId,
              action: "scribe.duplicate_delivery",
              metadata: { sessionId, draftId, draftState: estado },
            },
          }),
        );
        // `return` aqui ainda passa pelo `finally`: o áudio continua descartado.
        return NextResponse.json({ ok: true, reason: "already_processed" });
      }
    }

    console.error("[worker:scribe] pipeline falhou:", error);
    try {
      /*
       * ☠️ CONSTANTE, nunca `error.message` (B373, sprint 4 da SPEC-PRE-PENTEST).
       *
       * `errorMessage` mora no lado METADADO da fronteira de autorização
       * clínica, que é o lado servido a quem NÃO pode ler conteúdo. Antes daqui
       * ia `error.message`, e o `gemini-llm` punha nele o corpo do 400 do
       * Google — que ecoa o ditado enviado. Texto de origem externa não entra
       * numa coluna declarada livre de PHI.
       *
       * O diagnóstico de verdade está no `console.error` acima e no painel do
       * provedor. Aqui só vai o que o médico pode ler.
       *
       * ⚠️ `draftFailureMessage` mapeia a CLASSE do erro para uma constante —
       * ele NÃO achata tudo numa frase só. A regra do sprint 3 continua de pé e
       * é o que dá sentido a isto: `error` aqui é o PRIMEIRO erro do laço (ver
       * `processWithRetry`), então a classe que o médico lê é a que
       * diagnostica, não a da consequência.
       */
      await service.failDraft(draftId, draftFailureMessage(error));
    } catch {
      /* draft pode já estar FALHOU */
    }
    await withTenant(tenantId, async (tx) => {
      await tx.consultationSession.update({
        where: { id: sessionId },
        data: { state: "FALHOU" },
      });
      await tx.auditLog.create({
        data: {
          tenantId,
          action: "session.transitioned",
          metadata: { sessionId, to: "FALHOU" },
        },
      });
    });
  } finally {
    // O áudio é efêmero SEMPRE — sucesso ou falha (transcript fica p/ retry).
    try {
      await storage.deleteObject(audioKey);
      await withTenant(tenantId, (tx) =>
        tx.prontuarioDraft.update({ where: { id: draftId }, data: { audioKey: null } }),
      );
      await withTenant(tenantId, (tx) =>
        tx.auditLog.create({
          data: {
            tenantId,
            action: "draft.transitioned",
            metadata: { draftId, note: "audio_descartado" },
          },
        }),
      );
    } catch (e) {
      console.error("[worker:scribe] falha ao descartar áudio:", e);
    }

    /*
     * ⚠️ A LIBERAÇÃO VEM DEPOIS DO DESCARTE, e nunca antes. O descarte do áudio é
     * o critério 7 (PHI efêmero) e tem prioridade sobre tudo que está neste
     * `finally`; `releaseScribeLease` não lança justamente para não poder
     * atravessar o que já rodou.
     *
     * Liberar existe para a PRÓXIMA entrega legítima não esperar o TTL inteiro. O
     * TTL é a rede para worker morto, não o caminho normal.
     */
    await releaseScribeLease(tenantId, draftId);
  }

  // 200 mesmo em falha de pipeline. Chegar aqui em FALHOU agora significa "as
  // MAX_PIPELINE_ATTEMPTS tentativas acabaram" — o que sobra é decisão do médico
  // na UI (o estado FALHOU preserva o transcript p/ reprocessar sem novo áudio,
  // ou o registro manual).
  return NextResponse.json({ ok: true });
}
