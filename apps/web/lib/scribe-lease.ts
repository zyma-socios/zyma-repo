import "server-only";
import { usagePeriod } from "@repo/contracts";
import { withTenant } from "@repo/db";

/**
 * LEASE DE PROCESSAMENTO DO SCRIBE — exclusão mútua entre ENTREGAS SIMULTÂNEAS
 * do mesmo job (F3 / B357).
 *
 * ────────────────────────────────────────────────────────────────────────────
 * O DEFEITO QUE ISTO FECHA
 *
 * O QStash é at-least-once, e quando o timeout da entrega é menor que a duração
 * do pipeline ele entrega o MESMO job outra vez com a primeira entrega ainda em
 * voo. Medido no gate de falhas do sprint 3: `débitos: 1, asr: 2, llm: 2`.
 *
 * ⚠️ A franquia do CLIENTE já estava protegida — `consumeAiConsult` é idempotente
 * por `draftId` e o `AiUsageEvent` tem unique em `(tenantId, kind, refId)`. Quem
 * não estava protegido é o FORNECEDOR: paga-se duas transcrições e duas
 * estruturações por uma consulta só. Não aparece em tela nenhuma — só na fatura.
 * E o retry do sprint 3 triplica a janela em que as duas entregas se cruzam.
 *
 * ⚠️ ISTO NÃO É A DEFESA DA REENTREGA DEPOIS DO FIM (F2). Aquela é reconhecida
 * pelo estado do rascunho, no `catch` do worker (`scribe.duplicate_delivery`).
 * Esta aqui é a duplicata DURANTE — quando ainda não há estado nenhum que
 * denuncie a corrida, porque o primeiro worker mal começou.
 *
 * ────────────────────────────────────────────────────────────────────────────
 * O DESENHO: `AiUsageEvent` COM `kind` PRÓPRIO, SEM MIGRATION
 *
 * O modelo já tem `@@unique([tenantId, kind, refId])` e `createdAt @default(now())`
 * — é tudo que um lease precisa: uma chave que só um pode tomar e um instante
 * para saber se quem tomou ainda está vivo. Nenhuma tabela nova, nenhuma
 * migration, nenhum grant novo (`zyma_app` tem DML nesta tabela desde o
 * `ALTER DEFAULT PRIVILEGES` de `20260721000001_app_role_grants`; ela NÃO está em
 * `TABELAS_SO_LEITURA` do `check-app-write-grants.mts`).
 *
 * ⚠️ E o `kind` separado mantém o lease FORA da contabilidade: o
 * `consumoDeIaNoPeriodo` do painel filtra por `kind: "ai_consults"`, então linha
 * de lease não vira consumo de IA em relatório. Mesmo motivo pelo qual
 * `ai_retry` e `ai_import_retry` já moram aqui.
 *
 * ────────────────────────────────────────────────────────────────────────────
 * ⚠️ A CONDIÇÃO VIVE NO SQL, NÃO EM JAVASCRIPT
 *
 * A tomada é UMA instrução: `INSERT ... ON CONFLICT DO UPDATE ... WHERE createdAt
 * < now() - ttl`. Não existe "ler e depois escrever" — é o Postgres que avalia a
 * condição com a linha travada, e por isso N entregas simultâneas viram N
 * tentativas serializadas com UM vencedor. É a mesma regra que
 * `incrementUnderLimit` (em `lib/ai-quota.ts`) documenta com estas palavras: "a
 * condição tem que ser do SQL, senão o próximo a chamar esta função sem o guarda
 * reabre o furo". Ler antes de escrever aqui devolveria o defeito inteiro, e o
 * teste que prova isso está em `test/scribe-worker-concorrencia.test.ts`.
 *
 * ────────────────────────────────────────────────────────────────────────────
 * POR QUE AQUI E NÃO EM `lib/ai-quota.ts`
 *
 * Aquele arquivo é FRANQUIA — o dinheiro do cliente, o teto do plano. Este é
 * EXCLUSÃO MÚTUA — o dinheiro do fornecedor, a corrida entre dois workers. Os
 * dois usam a mesma tabela e o mesmo idioma de SQL, e é só isso que têm em
 * comum: nada aqui autoriza nem recusa consumo de plano, e o débito continua
 * sendo o único gate de franquia.
 */

/**
 * `kind` do lease no ledger. Separado dos `kind` de consumo (`ai_consults`,
 * `ai_imports`) e dos de reprocessamento (`ai_retry`, `ai_import_retry`) porque
 * lease NÃO é consumo: a linha nasce para ser apagada no fim do job.
 */
export const SCRIBE_LEASE_KIND = "ai_scribe_lease";

/**
 * ☠️ QUANTO TEMPO UM LEASE VALE — 360s, e o número tem de fechar com o
 * `maxDuration` do worker (300s).
 *
 * ────────────────────────────────────────────────────────────────────────────
 * O PISO: ≥ `maxDuration`, SENÃO O LEASE EXPIRA DEBAIXO DE QUEM TRABALHA
 *
 * Um TTL menor que o `maxDuration` deixa a duplicata entrar de novo: worker A
 * está a 200s dentro de um pipeline lento e legítimo, o lease dele já venceu, e a
 * entrega B toma o lease e roda ASR e LLM em paralelo — exatamente o defeito que
 * este arquivo existe para fechar, só que mais difícil de enxergar. O `maxDuration`
 * é o teto de vida de uma invocação: enquanto ela puder estar viva, o lease dela
 * tem de valer.
 *
 * O TETO: não pode ser eterno. Worker morto (invocação abatida pelo runtime,
 * processo caído) não roda `finally` e não libera nada; sem expiração, aquele
 * rascunho ficaria barrado para sempre e nenhuma reentrega o salvaria.
 *
 * 300 + 60 de margem. A margem cobre o intervalo entre o começo da invocação e a
 * gravação da linha (o lease é sempre MAIS NOVO que a invocação, nunca mais
 * velho) e qualquer folga de relógio. Consequência aritmética que vale escrever,
 * porque é ela que autoriza a liberação incondicional lá embaixo: **lease com
 * mais de 360s é lease de worker que o runtime já matou** — nenhum worker vivo
 * chega lá.
 *
 * ⚠️ Quem mexer no `maxDuration` do worker refaz esta conta. E quem for tentado a
 * baixar isto para "destravar mais rápido" está trocando um bloqueio de 6 minutos
 * (raro, só depois de invocação abatida) por custo dobrado com o fornecedor
 * (comum, toda vez que o QStash duplicar).
 *
 * ⚠️ A JANELA QUE ESTE TTL ABRE, e por que ela não encalha nada: se a invocação
 * for abatida pelo runtime aos 300s, ela não roda o `finally` e não libera o
 * lease; a reentrega do QStash que chegar DENTRO dos 360s encontra um lease morto
 * ainda vivo e recua. São ~60s em que ninguém processa aquele rascunho.
 *
 * ☠️ É EXATAMENTE POR CAUSA DESSA JANELA QUE O PERDEDOR DEVOLVE **409, NÃO 200**
 * (ver o bloco da tomada do lease em `app/api/worker/scribe/route.ts`). Com 200 o
 * QStash encerraria a mensagem, e o rascunho ficaria pendurado para sempre, sem
 * sweeper nenhum para recolher; com 409 ele reentrega, e a entrega seguinte
 * encontra ou o lease expirado (toma e processa) ou o job pronto (sai pelo F2).
 * A janela vira atraso, não perda.
 *
 * ⚠️ Uma versão anterior deste comentário dizia que o perdedor devolve 200 e
 * tratava o encalhe como preço aceito. **Estava errado** — o worker devolve 409
 * desde que o F3 entrou, e a correção do briefing (200 → 409) não tinha alcançado
 * este arquivo. O conserto do orçamento de tempo (`PIPELINE_BUDGET_MS`) existe
 * para que a invocação abatida seja rara, o que mantém a janela rara também.
 */
export const SCRIBE_LEASE_TTL_SECONDS = 360;

export type ScribeLeaseResult =
  /** Tomado: este worker é o dono e pode gastar com ASR/LLM. */
  | { ok: true; reason: "acquired" }
  /**
   * O lease não pôde ser AVALIADO (banco fora, permissão negada). Degrada para o
   * comportamento anterior ao F3 — ver `acquireScribeLease`.
   */
  | { ok: true; reason: "unavailable" }
  /** Outro worker está com o lease VIVO. Recue sem tocar em nada. */
  | { ok: false; reason: "held" };

/**
 * Toma o lease do rascunho, numa instrução atômica.
 *
 * Chame DEPOIS do débito de franquia e da recusa por franquia (aquele ramo tem
 * semântica própria: apaga o áudio e marca FALHOU) e ANTES do `try/finally` que
 * descarta o áudio.
 *
 * ⚠️ FALHA AO AVALIAR O LEASE DEVOLVE `ok: true`, E ISSO É DELIBERADO. O lease é
 * guarda de CUSTO, não invariante de segurança — quem protege a franquia do
 * cliente é o unique do débito, que continua de pé. Recuar por um erro de banco
 * significaria: não processar, não descartar o áudio, deixar o rascunho em
 * GRAVANDO e a tela girando, e ainda devolver 200 (que o QStash não reentrega).
 * Trocar "pagar duas vezes" por "perder a consulta e deixar PHI no bucket" é o
 * lado errado do erro. O log fica alto para o caso não passar despercebido.
 */
export async function acquireScribeLease(
  tenantId: string,
  draftId: string,
  ttlSeconds: number = SCRIBE_LEASE_TTL_SECONDS,
): Promise<ScribeLeaseResult> {
  try {
    const rows = await withTenant(tenantId, (tx) =>
      tx.$queryRaw<{ id: string }[]>`
        INSERT INTO "AiUsageEvent" ("id", "tenantId", "kind", "refId", "quantity", "period", "createdAt")
        VALUES (gen_random_uuid()::text, ${tenantId}, ${SCRIBE_LEASE_KIND}, ${draftId}, 1, ${usagePeriod()}, now())
        ON CONFLICT ("tenantId", "kind", "refId")
        DO UPDATE SET "createdAt" = now(), "quantity" = "AiUsageEvent"."quantity" + 1
        WHERE "AiUsageEvent"."createdAt" < now() - (${ttlSeconds} * INTERVAL '1 second')
        RETURNING "id"
      `,
    );
    // Linha voltou = tomado. Vazio = o `WHERE` recusou, e o dono está vivo.
    return rows.length > 0
      ? { ok: true, reason: "acquired" }
      : { ok: false, reason: "held" };
  } catch (e) {
    console.error(
      "[scribe-lease] não foi possível avaliar o lease; seguindo sem ele " +
        "(risco de custo duplicado com o fornecedor, não de franquia):",
      e,
    );
    return { ok: true, reason: "unavailable" };
  }
}

/**
 * Libera o lease. Chame no `finally` do worker, DEPOIS do descarte do áudio.
 *
 * O TTL é a rede de segurança para worker MORTO; o caminho normal é este, para
 * que uma entrega legítima posterior (o médico reprocessando, uma reentrega
 * tardia) não fique barrada pelos 6 minutos inteiros.
 *
 * ⚠️ NUNCA LANÇA. Falhar em liberar é degradação (o lease expira sozinho); deixar
 * a exceção subir pelo `finally` substituiria o 200 do job e — pior — apagaria o
 * resultado do bloco anterior, que é o descarte do áudio (critério 7).
 *
 * ⚠️ A liberação é INCONDICIONAL (não confere de quem é o lease), e isso só é
 * seguro por causa da aritmética do `SCRIBE_LEASE_TTL_SECONDS`: como o TTL é maior
 * que o `maxDuration`, um worker vivo nunca teve o lease roubado por expiração —
 * logo o lease que ele apaga só pode ser o dele. Encurtar o TTL para menos que o
 * `maxDuration` quebraria as DUAS coisas de uma vez.
 */
export async function releaseScribeLease(tenantId: string, draftId: string): Promise<void> {
  try {
    await withTenant(tenantId, (tx) =>
      tx.aiUsageEvent.deleteMany({
        where: { tenantId, kind: SCRIBE_LEASE_KIND, refId: draftId },
      }),
    );
  } catch (e) {
    console.error(
      "[scribe-lease] falha ao liberar o lease; ele expira sozinho em " +
        `${SCRIBE_LEASE_TTL_SECONDS}s:`,
      e,
    );
  }
}
