import { beforeEach, describe, expect, it, vi } from "vitest";
import { DRAFT_FAILURE_BY_CLASS } from "@repo/contracts";
import { ASRError, LLMError, ProntuarioService } from "@repo/core";
import {
  ASRSabotavel,
  LLMSabotavel,
  RepositorioEmMemoria,
  StorageSabotavel,
  TrilhaEmMemoria,
} from "./support/scribe-em-memoria";

/**
 * ☠️ SABOTAGEM DO ASR NO LUGAR ONDE A FALHA ACONTECE — critérios 5, 6 e 7 do
 * sprint 3 da SPEC-PRE-PENTEST (D79).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * POR QUE ESTE ARQUIVO EXISTE SE JÁ HÁ `scribe-worker-retry.test.ts`
 *
 * Aquele arquivo troca `buildScribeService` inteiro por `{ processDraft: () =>
 * { throw } }`. Ele prova que o LAÇO conta certo — e é uma prova válida do teto.
 * O que ele não pode provar é o que a D79 nomeia: "o buraco é só a falha DURANTE
 * a transcrição, quando ainda não há transcript". Com `processDraft` dublado, não
 * existe transcrição, nem estado, nem máquina de estados: a falha é injetada
 * DEPOIS da fronteira onde ela acontece em produção.
 *
 * Aqui a falha é injetada no **ASRPort**, dentro de `transcribeDraft`, entre o
 * `assertTransition` e a gravação do transcript. O `ProntuarioService` é o de
 * produção e a máquina de estados é a real. É a única bancada em que estas duas
 * perguntas têm resposta:
 *
 *   • depois do retry, o transcript EXISTE? (o rascunho PRONTO tem de ter
 *     conteúdo — "não FALHOU" é metade da afirmação do critério 5);
 *   • quantas vezes o fornecedor PAGO foi chamado? (o `risco_razao` do sprint é
 *     "retry sem teto ou sem idempotência vira custo multiplicado", e isso se
 *     responde com contador, não com leitura do código).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ AS MUTAÇÕES QUE CADA CASO REPROVA (rodadas, não imaginadas)
 *
 * • `MAX_PIPELINE_ATTEMPTS = 1` (tirar o retry) → "falha na 1ª, acerta na 2ª"
 *   reprova: o rascunho termina FALHOU e sem transcript;
 * • `MAX_PIPELINE_ATTEMPTS = 5` → "a conta do fornecedor" reprova: 5 chamadas ao
 *   ASR onde o teto declarado são 3;
 * • acrescentar `"TRANSCREVENDO"` à lista de `DRAFT_STATE_TRANSITIONS.TRANSCREVENDO`
 *   (o jeito "natural" de fazer o retry cobrir a falha do LLM) → "LLM falhando: o
 *   ASR NÃO é chamado de novo" reprova com **3 chamadas** ao ASR onde deve haver 1:
 *   a clínica paga a transcrição do mesmo áudio três vezes. ⚠️ Esta mutação passa
 *   VERDE por `scribe-worker-retry.test.ts` e por `scribe-worker-audio.test.ts`;
 * • trocar a chave de idempotência (`consumeAiConsult(tenantId, draftId)` →
 *   qualquer coisa única) → "a chave é o draftId" reprova. Também passa verde nos
 *   dois arquivos acima;
 * • tirar o `try/catch` de dentro do `finally` → "descarte que falha" reprova,
 *   porque a exceção do descarte substituiria o 200 do job.
 *
 * ⚠️ E uma que NÃO reprova, medida e dita aqui para ninguém alegar cobertura que
 * não existe: apagar o `if (attempt >= MAX_PIPELINE_ATTEMPTS) break;`. O teto de
 * verdade é o `attempt <= MAX_PIPELINE_ATTEMPTS` do `for` — sem o `break` o
 * comportamento é idêntico, só 1,5s mais lento. O "sem laço infinito" do critério 6
 * é estrutural, não testável por comportamento.
 */

const h = vi.hoisted(() => ({
  quota: { ok: true } as { ok: boolean; reason?: string; limit?: number },
  debitos: 0,
  refsDebitados: [] as string[],
  sessoes: [] as Record<string, unknown>[],
  auditoria: [] as { action: string; metadata: unknown }[],
  /** A bancada, montada por caso no `beforeEach`. */
  repo: null as unknown as RepositorioEmMemoria,
  trilha: null as unknown as TrilhaEmMemoria,
  asr: null as unknown as ASRSabotavel,
  llm: null as unknown as LLMSabotavel,
  storage: null as unknown as StorageSabotavel,
}));

vi.mock("server-only", () => ({}));

vi.mock("@repo/db", () => ({
  withTenant: async (_t: string, fn: (tx: unknown) => Promise<unknown>) =>
    fn({
      consultationSession: {
        update: async (args: { data: Record<string, unknown> }) => {
          h.sessoes.push(args.data);
          return args.data;
        },
      },
      prontuarioDraft: {
        // O worker zera o `audioKey` por Prisma, fora do service — a bancada
        // recebe a escrita no MESMO repositório para o estado final ser um só.
        update: async (args: { data: Record<string, unknown> }) => {
          await h.repo.updateDraft("d1", args.data);
          return args.data;
        },
      },
      auditLog: {
        create: async (args: { data: { action: string; metadata: unknown } }) => {
          h.auditoria.push({ action: args.data.action, metadata: args.data.metadata });
          return args.data;
        },
      },
    }),
}));

vi.mock("@/lib/ai-quota", () => ({
  consumeAiConsult: async (_tenantId: string, refId: string) => {
    h.debitos += 1;
    h.refsDebitados.push(refId);
    return h.quota;
  },
}));

vi.mock("@/lib/scribe-services", () => ({
  internalWorkerSecret: () => "segredo-de-dev",
  buildStorage: () => h.storage,
  /* O service de PRODUÇÃO, com as bordas dubladas. É isso que põe a máquina de
     estados real no circuito. */
  buildScribeService: () =>
    new ProntuarioService({
      repo: h.repo,
      audit: h.trilha,
      asr: h.asr,
      llm: h.llm,
      storage: h.storage as never,
    }),
}));

const { POST } = await import("@/app/api/worker/scribe/route");

const CHAVE = "tmp-audio/t1/s1/1786000000000.webm";

function pedido(over: Record<string, unknown> = {}) {
  return new Request("http://localhost:3000/api/worker/scribe", {
    method: "POST",
    headers: { "content-type": "application/json", "x-zyma-internal": "segredo-de-dev" },
    body: JSON.stringify({
      tenantId: "t1",
      sessionId: "s1",
      draftId: "d1",
      audioKey: CHAVE,
      ...over,
    }),
  }) as unknown as Parameters<typeof POST>[0];
}

/** Monta a bancada; `falhasASR`/`falhasLLM` são consumidas por tentativa. */
function bancada(falhasASR: (Error | null)[] = [], falhasLLM: (Error | null)[] = []) {
  h.repo = new RepositorioEmMemoria();
  h.trilha = new TrilhaEmMemoria();
  h.asr = new ASRSabotavel(falhasASR);
  h.llm = new LLMSabotavel(falhasLLM);
  h.storage = new StorageSabotavel();
}

beforeEach(() => {
  h.quota = { ok: true };
  h.debitos = 0;
  h.refsDebitados = [];
  h.sessoes = [];
  h.auditoria = [];
  bancada();
});

/* ── Critério 5, no nível em que a falha acontece ────────────────────────── */

describe("ASR sabotado dentro da transcrição", () => {
  /**
   * ☠️ O CASO TEXTUAL DO CRITÉRIO 5, um nível abaixo: "sabotar o ASR para falhar
   * na primeira chamada e ter sucesso na segunda produz rascunho PRONTO, não
   * FALHOU".
   *
   * ⚠️ "PRONTO" aqui é afirmado por DUAS coisas, e a segunda é a que o dublê de
   * `processDraft` não conseguia dizer: o estado é AGUARDANDO_REVISAO **e o
   * transcript existe**. Um rascunho em AGUARDANDO_REVISAO sem transcript é o
   * pior resultado possível — a tela abre, o médico revisa e não há o que
   * revisar.
   */
  it("falha na 1ª chamada e acerta na 2ª: rascunho AGUARDANDO_REVISAO **com transcript**", async () => {
    bancada([new ASRError("Deepgram devolveu 502")]);

    const r = await POST(pedido());

    expect(h.asr.chamadas, "o ASR não foi chamado de novo").toBe(2);
    expect(h.repo.estado(), "o rascunho não chegou ao fim do pipeline").toBe("AGUARDANDO_REVISAO");
    expect(h.repo.transcript(), "rascunho pronto e VAZIO — nada a revisar").toBeTruthy();
    expect(h.sessoes.some((s) => s.state === "PRONTA")).toBe(true);
    expect(h.sessoes.some((s) => s.state === "FALHOU"), "desistiu na primeira").toBe(false);
    expect(r.status).toBe(200);
  });

  /**
   * ⚠️ O RETRY É DO PROCESSAMENTO, NÃO DO DÉBITO (2ª metade do critério 5). E a
   * chave importa tanto quanto a contagem: se o `refId` deixar de ser o
   * `draftId`, a idempotência do `AiUsageEvent` (unique em `tenantId,kind,refId`)
   * deixa de valer para a reentrega do QStash — a contagem local continuaria 1 e
   * o furo passaria.
   */
  it("duas tentativas de ASR, UM débito — e a chave é o draftId", async () => {
    bancada([new ASRError("timeout")]);

    await POST(pedido());

    expect(h.asr.chamadas).toBe(2);
    expect(h.debitos, "a instabilidade do fornecedor virou consulta do cliente").toBe(1);
    expect(h.refsDebitados, "a chave de idempotência não é mais o draftId").toEqual(["d1"]);
  });

  /**
   * ⚠️ A cada tentativa o áudio é resolvido DE NOVO a partir do `audioKey` — a
   * URL presignada da tentativa anterior pode ter expirado. Duas tentativas, duas
   * URLs: prova que a segunda não reusou um link morto.
   */
  it("cada tentativa resolve o áudio outra vez, em vez de reusar a URL da anterior", async () => {
    bancada([new ASRError("502")]);

    await POST(pedido());

    expect(h.asr.urls).toHaveLength(2);
    expect(h.asr.urls[0]).toContain(CHAVE);
    expect(h.asr.urls[1]).toContain(CHAVE);
  });
});

/* ── O que o retry salva além do ASR: a piscada do banco ─────────────────── */

describe("falha que NÃO é do fornecedor de IA", () => {
  /**
   * ⚠️ A PISCADA DO NEON, e ela não estava no roteiro do sprint. O ASR responde
   * certo e a GRAVAÇÃO do transcript falha (Neon é free tier, com horas de compute
   * e conexões que caem). Antes do retry isso perdia a consulta inteira depois de
   * já ter pagado a transcrição — o pior dos dois mundos. Agora a segunda
   * tentativa recupera, porque o rascunho ficou em GRAVANDO e a transcrição pode
   * ser refeita.
   *
   * ⚠️ O PREÇO ESTÁ DITO: recuperar aqui custa uma SEGUNDA chamada ao ASR (o
   * transcript não sobreviveu para ser reusado). É um caso em que o retry paga
   * duas vezes de propósito — e o número está afirmado para que ninguém descubra
   * isso por uma fatura.
   */
  it("banco pisca ao gravar o transcript: a 2ª tentativa recupera (e o ASR é pago 2×)", async () => {
    bancada();
    const original = h.repo.updateDraft.bind(h.repo);
    let escritas = 0;
    h.repo.updateDraft = async (id: string, data: Record<string, unknown>) => {
      escritas += 1;
      // A 1ª escrita é a transição GRAVANDO → TRANSCREVENDO, com o transcript.
      if (escritas === 1) throw new Error("Neon: connection terminated unexpectedly");
      return original(id, data);
    };

    await POST(pedido());

    expect(h.repo.estado(), "a piscada do banco custou a consulta").toBe("AGUARDANDO_REVISAO");
    expect(h.repo.transcript()).toBeTruthy();
    expect(h.sessoes.some((s) => s.state === "PRONTA")).toBe(true);
    expect(h.asr.chamadas, "o preço de recuperar de uma falha de escrita").toBe(2);
  });
});

/* ── Critério 6 + o risco declarado: a CONTA do fornecedor ───────────────── */

describe("a conta do fornecedor no cenário de falha permanente", () => {
  /**
   * ☠️ O NÚMERO, MEDIDO — não lido. O `risco_razao` do sprint é "retry sem teto
   * ou sem idempotência vira custo multiplicado", e ASR/LLM são pagos POR USO. A
   * afirmação é exata nos dois sentidos: menos de 3 perde o valor do retry, mais
   * de 3 é conta aberta com o fornecedor sem débito correspondente na franquia
   * (o débito é UM, por construção).
   */
  it("ASR sempre falhando: exatamente 3 chamadas ao ASR e ZERO ao LLM", async () => {
    bancada(Array.from({ length: 20 }, () => new ASRError("Deepgram fora do ar")));

    const r = await POST(pedido());

    expect(h.asr.chamadas, "o teto de tentativas mudou").toBe(3);
    expect(h.llm.chamadas, "pagou o LLM sem ter transcrição").toBe(0);
    expect(h.debitos).toBe(1);
    expect(h.repo.estado()).toBe("FALHOU");
    expect(h.sessoes.some((s) => s.state === "FALHOU")).toBe(true);
    expect(r.status).toBe(200);
  });

  /**
   * ☠️ A MUTAÇÃO CARA. Falhou o LLM, então a transcrição JÁ EXISTE e já foi paga.
   * Retentar `processDraft` inteiro chamaria o ASR outra vez — mesma clínica,
   * mesmo áudio, segunda cobrança. O que impede isso é a máquina de estados
   * (TRANSCREVENDO → TRANSCREVENDO é recusado) somada ao `break` do
   * `InvalidTransitionError`, e nenhuma das duas coisas aparece num teste que
   * dubla `processDraft`.
   *
   * ⚠️ E o transcript tem de SOBREVIVER: é dele que o `retryDraft` da tela parte
   * para re-estruturar sem áudio novo. Perdê-lo aqui transforma uma falha
   * recuperável em consulta perdida.
   */
  it("LLM falhando: o ASR NÃO é chamado de novo, e o transcript sobrevive", async () => {
    bancada([], Array.from({ length: 20 }, () => new LLMError("Gemini HTTP 429")));

    await POST(pedido());

    expect(h.asr.chamadas, "retranscreveu o mesmo áudio — cobrança dupla no ASR").toBe(1);
    expect(h.llm.chamadas).toBe(1);
    expect(h.repo.estado()).toBe("FALHOU");
    expect(h.repo.transcript(), "perdeu o transcript, que é o que o retryDraft usa").toBeTruthy();
    expect(h.debitos).toBe(1);
  });

  /**
   * ⚠️ A MENSAGEM QUE CHEGA AO MÉDICO É A DA PRIMEIRA FALHA — aqui provada com a
   * mensagem passando pelo `failDraft` real e pelo repositório, não por um dublê
   * que só guarda a string.
   *
   * ☠️ REESCRITO em 18/08/2026 pelo sprint 4 (B373), com a regra INTACTA.
   *
   * Antes comparava o texto CRU do erro. Isso só funcionava porque o worker
   * gravava `error.message` em `errorMessage` — o mesmo caminho que trazia o
   * corpo do 400 do provedor (com o ditado ecoado) para um campo publicado no
   * SSE e servido a quem não pode ler conteúdo clínico. A regra do sprint 3 não
   * mudou; mudou o que se compara: a CLASSE do primeiro erro, mapeada para uma
   * constante nossa.
   */
  it("o rascunho guarda a classe da PRIMEIRA falha, não a da última", async () => {
    // ASR primeiro, LLM depois: se o worker passasse a usar o ÚLTIMO erro, a
    // asserção viraria a constante de `llm` e este caso morre.
    bancada([
      new ASRError("Deepgram fora do ar"),
      new LLMError("erro derivado 2"),
      new LLMError("erro derivado 3"),
    ]);

    await POST(pedido());

    const escrita = h.repo.escritas.find((e) => e.data.state === "FALHOU");
    expect(escrita?.data.errorMessage).toBe(DRAFT_FAILURE_BY_CLASS.asr);
  });

  /**
   * ☠️ A TRAVA DO B373, no caminho REAL: `ProntuarioService` de produção,
   * repositório de verdade, e o corpo que a API do Google devolve quando ecoa o
   * payload. O que se assere é o que ficou GRAVADO na coluna — que é o que o SSE
   * publica e o que atravessa a fronteira de autorização clínica.
   */
  it("nenhum texto de provedor chega à coluna, nem quando o erro o carrega @spec:AC-4.3", async () => {
    bancada([
      new ASRError(
        'Gemini HTTP 400: {"error":{"message":"Invalid JSON payload received. Unknown name \\"x\\" at contents[0].parts[0].text: \\"a paciente Maria Silva, CPF 123.456.789-00, relatou\\""}}',
      ),
      new ASRError("derivado 2"),
      new ASRError("derivado 3"),
    ]);

    await POST(pedido());

    const gravado = String(
      h.repo.escritas.find((e) => e.data.state === "FALHOU")?.data.errorMessage ?? "",
    );
    expect(gravado).toBe(DRAFT_FAILURE_BY_CLASS.asr);
    expect(gravado).not.toContain("Maria Silva");
    expect(gravado).not.toContain("123.456.789-00");
    expect(gravado).not.toContain("contents[0]");
    expect(gravado).not.toContain("Invalid JSON payload");
  });
});

/* ── Critério 7: o áudio, COM retry no meio ──────────────────────────────── */

describe("o áudio continua efêmero quando houve retry", () => {
  /**
   * ☠️ O RECORTE QUE FALTAVA DO CRITÉRIO 7. As seis travas de
   * `scribe-worker-audio.test.ts` cobrem sucesso, falha e recusa por franquia —
   * todas com UMA passagem pelo pipeline. Nenhuma delas passa pelo laço. O
   * critério diz "nos DOIS ramos, com ou sem retry", e é este arquivo que
   * exercita o "com".
   */
  it("recuperado na 2ª tentativa: o áudio é apagado e o rascunho perde a chave", async () => {
    bancada([new ASRError("502")]);

    await POST(pedido());

    expect(h.asr.chamadas).toBe(2);
    expect(h.storage.apagados, "áudio de consulta preservado depois de retry").toContain(CHAVE);
    expect(h.repo.rascunhos.get("d1")?.audioKey, "ponteiro morto para o áudio").toBeNull();
  });

  it("três tentativas e desistiu: o áudio é apagado assim mesmo", async () => {
    bancada(Array.from({ length: 3 }, () => new ASRError("fora do ar")));

    await POST(pedido());

    expect(h.asr.chamadas).toBe(3);
    expect(h.storage.apagados, "áudio preservado depois de esgotar o retry — é PHI").toContain(
      CHAVE,
    );
  });

  /**
   * ⚠️ O DESCARTE QUE FALHA não pode transformar um rascunho BOM em falha. O S3
   * fora do ar é problema nosso com o fornecedor de storage; a consulta do médico
   * já está pronta e revisável. Sem o `try/catch` dentro do `finally`, a exceção
   * do descarte substituiria o `return` e o job responderia erro — o QStash
   * reentregaria, e a reentrega roda o pipeline outra vez.
   *
   * ⚠️ E o `audioKey` NÃO é zerado neste caminho, de propósito: o objeto continua
   * no bucket. Apagar o ponteiro de um objeto que existe é criar órfão invisível,
   * que é pior do que a chave apontando para algo real.
   */
  it("descarte que falha não derruba o rascunho pronto", async () => {
    bancada();
    h.storage.falhaAoApagar = new Error("S3 recusou o DELETE (403)");

    const r = await POST(pedido());

    expect(r.status).toBe(200);
    expect(h.repo.estado()).toBe("AGUARDANDO_REVISAO");
    expect(h.sessoes.some((s) => s.state === "PRONTA")).toBe(true);
    expect(h.repo.rascunhos.get("d1")?.audioKey, "apagou a chave de um objeto que ficou").toBe(
      CHAVE,
    );
  });
});
