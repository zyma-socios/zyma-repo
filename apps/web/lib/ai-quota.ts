import "server-only";
import {
  AI_ASSISTANT_USAGE_KIND,
  AI_IMPORTS_USAGE_KIND,
  AI_USAGE_KIND,
  usagePeriod,
  limitOf,
  type EntitlementKey,
  type EntitlementValue,
} from "@repo/contracts";
import { withTenant, type Prisma } from "@repo/db";
import { entitlements } from "./entitlements";

/**
 * Franquia de consultas com IA (Épico 21, Blocos 1.1 e 1.2).
 *
 * ────────────────────────────────────────────────────────────────────────────
 * O QUE ESTAVA ERRADO
 *
 * O gate existia em `chooseCapture` e `claimPairing` — as duas PORTAS DE
 * ENTRADA — e em nenhum lugar do caminho onde o custo é realmente incorrido.
 * A cadeia `startConsultationWithConsent` → `getAudioUploadUrl` →
 * `finalizeRecording` → worker rodava ASR e LLM completos sem consumir um
 * crédito. Server action é endpoint HTTP: bastava chamar `finalizeRecording`
 * direto e pular as duas portas. O worker não checava nada — nem franquia,
 * nem assinatura ativa.
 *
 * E onde o gate existia, ele não era transacional: `getAiQuota` rodava numa
 * transação, `incrementAiUsage` em outra. Duas requisições concorrentes liam
 * `used = limite-1` e ambas incrementavam.
 *
 * ────────────────────────────────────────────────────────────────────────────
 * COMO FICOU
 *
 * **Débito no PONTO DE CONSUMO, não em cada porta.** Quem debita é o worker,
 * imediatamente antes de chamar ASR/LLM. As portas anteriores continuam
 * checando, mas só por antecipação — para dar erro cedo e bom, não para
 * autorizar. Fechar o ponto de consumo fecha todos os caminhos de uma vez,
 * inclusive os que ainda não existem.
 *
 * **A condição vive no BANCO.** O incremento é um único `INSERT ... ON
 * CONFLICT DO UPDATE ... WHERE count < limite`, atômico. Se a condição falha,
 * nenhuma linha volta e a franquia acabou. Não há janela entre ler e escrever
 * porque não há leitura separada.
 *
 * **Idempotente por rascunho.** O QStash reentrega job. O `AiUsageEvent` tem
 * unique em `(tenantId, kind, refId)`, então o mesmo rascunho debita uma vez
 * só. E como o evento e o incremento estão na MESMA transação, se o
 * incremento for recusado o evento some junto — uma retentativa futura
 * consegue tentar de novo.
 */

export interface AiQuota {
  used: number;
  /** null = ilimitado. */
  limit: number | null;
  exhausted: boolean;
}

/**
 * Uso de IA já consumido no mês corrente (pool da clínica), por `kind`.
 * Default `ai_consults` (retrocompatível); `ai_imports` conta a extração de
 * prontuário importado (2.2).
 */
export async function getAiUsage(
  tenantId: string,
  kind: string = AI_USAGE_KIND,
): Promise<number> {
  const row = await withTenant(tenantId, (tx) =>
    tx.usageCounter.findUnique({
      where: {
        tenantId_kind_period: {
          tenantId,
          kind,
          period: usagePeriod(),
        },
      },
    }),
  );
  return row?.count ?? 0;
}

/**
 * Estado da franquia — para a UI e para as checagens POR ANTECIPAÇÃO.
 *
 * ⚠️ Isto NÃO autoriza nada. É uma leitura, e entre ela e o consumo existe
 * uma janela. Quem autoriza é `consumeAiConsult`, que decide dentro da
 * transação. Use isto para mostrar aviso e para falhar cedo, nunca como gate
 * final — foi confundir os dois que produziu o furo original.
 */
export async function getAiQuota(tenantId: string): Promise<AiQuota> {
  const [{ values }, used] = await Promise.all([
    entitlements(tenantId),
    getAiUsage(tenantId),
  ]);
  const limit = limitOf(values, "ai_consults_per_month");
  return { used, limit, exhausted: limit !== null && used >= limit };
}

/**
 * Estado da franquia de IMPORTAÇÕES por IA (2.2), para a UI e para o GATE POR
 * ANTECIPAÇÃO nas actions `presignImportedUpload`/`finalizeImportedRecord`
 * (recusar ANTES de presignar/enfileirar, com mensagem de upgrade). Mesma
 * advertência de `getAiQuota`: NÃO
 * autoriza — quem autoriza é `consumeAiImport` dentro da transação, no worker.
 */
export async function getImportsQuota(tenantId: string): Promise<AiQuota> {
  const [{ values }, used] = await Promise.all([
    entitlements(tenantId),
    getAiUsage(tenantId, AI_IMPORTS_USAGE_KIND),
  ]);
  const limit = limitOf(values, "ai_imports_per_month");
  return { used, limit, exhausted: limit !== null && used >= limit };
}

export type ConsumeResult =
  /** Debitou agora. */
  | { ok: true; reason: "consumed"; used: number }
  /** Este rascunho já tinha debitado (retry do worker). Segue o jogo. */
  | { ok: true; reason: "already_counted"; used: number }
  /** Franquia esgotada — não rode ASR nem LLM. */
  | { ok: false; reason: "exhausted"; used: number; limit: number }
  /** Sem assinatura ativa, ou plano não resolvido. */
  | { ok: false; reason: "no_entitlement"; used: number; limit: number };

/**
 * Debita UMA consulta com IA, de forma atômica e idempotente.
 *
 * Chame imediatamente antes de incorrer no custo (ASR/LLM). Se devolver
 * `ok: false`, **não rode o processamento**.
 *
 * @param refId identidade do consumo — hoje o `draftId`. É a chave de
 *              idempotência: o mesmo `refId` nunca debita duas vezes.
 */
export async function consumeAiConsult(
  tenantId: string,
  refId: string,
): Promise<ConsumeResult> {
  return consumeAiUsage({
    tenantId,
    refId,
    kind: AI_USAGE_KIND,
    limitKey: "ai_consults_per_month",
  });
}

/**
 * Debita UMA extração de prontuário importado por IA (2.2), atômica e
 * idempotente. Chame no WORKER, imediatamente antes da chamada de visão.
 *
 * @param importedRecordId chave de idempotência: o QStash é at-least-once, e a
 *              reentrega do MESMO registro nunca debita duas vezes (`AiUsageEvent`
 *              tem unique em `(tenantId, kind, refId)`). Uma falha do LLM que
 *              devolve 500 e é reprocessada reusa o débito já feito.
 */
export async function consumeAiImport(
  tenantId: string,
  importedRecordId: string,
): Promise<ConsumeResult> {
  return consumeAiUsage({
    tenantId,
    refId: importedRecordId,
    kind: AI_IMPORTS_USAGE_KIND,
    limitKey: "ai_imports_per_month",
  });
}

/**
 * Debita UMA mensagem ao assistente (Sprint 4, feature 4.1 — D112), atômica e
 * idempotente. Chame na PORTA, depois do kill-switch, do teto global, do rate
 * limit e das checagens de sessão/assento/suspensão, e ANTES de instanciar o
 * adapter (AC-4.2.1 — a ordem é ela mesma um critério, e a razão é o B7).
 *
 * ⚠️ UMA MENSAGEM DEBITA UM, não uma por iteração do laço. Um turno pode fazer
 * até 6 chamadas ao provedor (D120) e cada uma vira uma linha de `AiCallUsage`,
 * porque é isso que a ZYMA paga; a FRANQUIA do cliente conta a pergunta que ele
 * fez. Debitar por iteração faria o teto do cliente variar conforme quantas
 * ferramentas o modelo resolveu chamar — quer dizer, conforme uma decisão que
 * não é dele e que ele não vê.
 *
 * @param messageId chave de idempotência: é o id da `AssistantMessage` do
 *              usuário. Reenvio da mesma mensagem (retentativa do cliente, aba
 *              recarregada no meio do stream) não debita duas vezes.
 */
export async function consumeAssistantMessage(
  tenantId: string,
  messageId: string,
): Promise<ConsumeResult> {
  return consumeAiUsage({
    tenantId,
    refId: messageId,
    kind: AI_ASSISTANT_USAGE_KIND,
    limitKey: "ai_assistant_messages_per_month",
  });
}

/**
 * Franquia de mensagens do assistente no mês corrente — para a UI mostrar o
 * estado "franquia esgotada" (AC-4.3.1) sem tentar mandar a mensagem primeiro.
 */
export async function getAssistantQuota(tenantId: string): Promise<AiQuota> {
  const [used, { values }] = await Promise.all([
    getAiUsage(tenantId, AI_ASSISTANT_USAGE_KIND),
    entitlements(tenantId),
  ]);
  const limit = limitOf(values, "ai_assistant_messages_per_month");
  return { used, limit, exhausted: limit !== null && used >= limit };
}

/**
 * O motor comum de débito atômico + idempotente, parametrizado por `kind` e pela
 * chave de entitlement que o teto vem. `consumeAiConsult` e `consumeAiImport` são
 * os dois pontos de consumo do produto; a corrida e a idempotência morrem AQUI,
 * uma vez só, para os dois. (A generalização não muda o comportamento do scribe:
 * `consumeAiConsult` continua debitando `ai_consults` sob `ai_consults_per_month`.)
 */
async function consumeAiUsage(params: {
  tenantId: string;
  refId: string;
  kind: string;
  limitKey: EntitlementKey;
}): Promise<ConsumeResult> {
  const { tenantId, refId, kind, limitKey } = params;
  const { values } = await entitlements(tenantId);
  const limit = limitOf(values, limitKey);
  const period = usagePeriod();

  // Teto zero = sem assinatura ativa, ou plano não resolvido (fail-closed do
  // resolvedor). Nem chega a abrir transação.
  if (limit !== null && limit <= 0) {
    return {
      ok: false,
      reason: "no_entitlement",
      used: await getAiUsage(tenantId, kind),
      limit: 0,
    };
  }

  return withTenant(tenantId, async (tx) => {
    // (1) Idempotência. Unique em (tenantId, kind, refId): se este ref já
    // debitou, a criação falha e a gente NÃO debita de novo.
    const already = await tx.aiUsageEvent.findUnique({
      where: {
        tenantId_kind_refId: { tenantId, kind, refId },
      },
      select: { id: true },
    });
    if (already) {
      const row = await tx.usageCounter.findUnique({
        where: { tenantId_kind_period: { tenantId, kind, period } },
        select: { count: true },
      });
      return {
        ok: true as const,
        reason: "already_counted" as const,
        used: row?.count ?? 0,
      };
    }

    await tx.aiUsageEvent.create({
      data: { tenantId, kind, refId, quantity: 1, period },
    });

    // (2) O incremento CONDICIONADO AO TETO, numa instrução só.
    //
    // É aqui que a corrida morre: não existe "ler e depois escrever". O
    // `WHERE count < limite` é avaliado pelo Postgres no momento do UPDATE,
    // com a linha travada. N requisições paralelas viram N tentativas
    // serializadas, e a que passar do teto não atualiza nada.
    //
    // Ilimitado (`limit === null`) não leva condição.
    const rows = await incrementUnderLimit(tx, tenantId, kind, period, limit);

    if (rows.length === 0) {
      // Recusado: a transação inteira rola para trás, inclusive o
      // AiUsageEvent criado acima. Uma retentativa futura tenta de novo.
      throw new QuotaExhausted(limit ?? 0);
    }

    return {
      ok: true as const,
      reason: "consumed" as const,
      used: rows[0]!.count,
    };
  }).catch(async (error: unknown) => {
    if (error instanceof QuotaExhausted) {
      return {
        ok: false as const,
        reason: "exhausted" as const,
        used: await getAiUsage(tenantId, kind),
        limit: error.limit,
      };
    }
    /*
     * ☠️ B384 — A CORRIDA PERDIDA É "JÁ CONTABILIZADO", NÃO UM ERRO.
     *
     * A invariante nunca esteve em risco, e é isso que torna este bug fácil de
     * subestimar: sob corrida real o contador anda **1** e nasce **um**
     * `AiUsageEvent`, exatamente como a SPEC promete. Quem segura é o
     * `UNIQUE (tenantId, kind, refId)` do BANCO — não o código. A sequência
     * `findUnique` seguida de `create` não é segura por construção, e o caminho
     * gentil que devolve `already_counted` cobre só o caso SEQUENCIAL.
     *
     * O que a perdedora recebia era `P2002` cru: semanticamente "já
     * contabilizado", entregue como erro opaco. **Custo real: um job de scribe
     * marcado como FALHOU onde tudo deu certo** — o médico vê "falhou" numa
     * consulta que foi processada.
     *
     * ⚠️ POR QUE O TRATAMENTO MORA AQUI FORA E NÃO NUM `try` EM VOLTA DO
     * `create`: violação de unique **aborta a transação no Postgres**. Depois
     * dela, qualquer query na mesma transação falha com *"current transaction is
     * aborted"* — então capturar lá dentro e tentar ler o contador não
     * funcionaria. Aqui a transação já rolou para trás inteira (o nosso
     * incremento não aconteceu; o da vencedora aconteceu), e a leitura é NOVA.
     *
     * ⚠️ E o filtro é ESTREITO de propósito: só engole o conflito do unique de
     * idempotência. Um `P2002` de outra restrição continua subindo — engolir
     * conflito alheio aqui transformaria um defeito real em "deu tudo certo".
     */
    if (ehConflitoDeIdempotencia(error)) {
      return {
        ok: true as const,
        reason: "already_counted" as const,
        used: await getAiUsage(tenantId, kind),
      };
    }
    throw error;
  });
}

/**
 * É o conflito do unique `(tenantId, kind, refId)` — o de idempotência?
 *
 * O `meta.target` do Prisma vem ora como lista de campos, ora como o nome da
 * restrição (`AiUsageEvent_tenantId_kind_refId_key`), conforme o conector e a
 * versão. As duas formas mencionam `refId`, e é isso que se pergunta — em vez de
 * casar um nome exato que muda de forma sem avisar.
 */
function ehConflitoDeIdempotencia(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  const { code, meta } = error as { code?: unknown; meta?: { target?: unknown } };
  if (code !== "P2002") return false;
  const alvo = meta?.target;
  const texto = Array.isArray(alvo) ? alvo.join(",") : typeof alvo === "string" ? alvo : "";
  return texto.includes("refId");
}

/** Sinaliza recusa do incremento condicionado, para desfazer a transação. */
class QuotaExhausted extends Error {
  constructor(readonly limit: number) {
    super("franquia esgotada");
    this.name = "QuotaExhausted";
  }
}

/**
 * `INSERT ... ON CONFLICT DO UPDATE ... WHERE count < limite`, atômico.
 * Devolve a linha quando incrementou; vazio quando o teto barrou.
 *
 * O `WHERE` no `DO UPDATE` é o coração da correção do Bloco 1.2 — a condição
 * fica no banco, não em JavaScript.
 */
async function incrementUnderLimit(
  tx: Prisma.TransactionClient,
  tenantId: string,
  kind: string,
  period: string,
  limit: number | null,
): Promise<{ count: number }[]> {
  if (limit === null) {
    return tx.$queryRaw<{ count: number }[]>`
      INSERT INTO "UsageCounter" ("id", "tenantId", "kind", "period", "count")
      VALUES (gen_random_uuid()::text, ${tenantId}, ${kind}, ${period}, 1)
      ON CONFLICT ("tenantId", "kind", "period")
      DO UPDATE SET "count" = "UsageCounter"."count" + 1
      RETURNING "count"
    `;
  }
  /*
   * ⚠️ O `INSERT ... SELECT ... WHERE ${limit} > 0` não é enfeite.
   *
   * O `WHERE` de um `ON CONFLICT DO UPDATE` só é avaliado no ramo do UPDATE.
   * Com teto 0 e a linha do mês ainda inexistente, não há conflito — o INSERT
   * passava e gravava `count = 1`, estourando um teto de zero. O teste de
   * banco pegou isso (`test/entitlements.quota.test.ts`).
   *
   * `consumeAiConsult` já barra teto <= 0 antes de chegar aqui, mas depender
   * disso seria deixar a correção do lado errado: a condição tem que ser do
   * SQL, senão o próximo a chamar esta função sem o guarda reabre o furo.
   */
  return tx.$queryRaw<{ count: number }[]>`
    INSERT INTO "UsageCounter" ("id", "tenantId", "kind", "period", "count")
    SELECT gen_random_uuid()::text, ${tenantId}, ${kind}, ${period}, 1
    WHERE ${limit} > 0
    ON CONFLICT ("tenantId", "kind", "period")
    DO UPDATE SET "count" = "UsageCounter"."count" + 1
    WHERE "UsageCounter"."count" < ${limit}
    RETURNING "count"
  `;
}

/** `kind` do ledger para reprocessamento — separado da franquia de propósito. */
export const AI_RETRY_KIND = "ai_retry";

/**
 * Registra um reprocessamento e diz se ele é permitido.
 *
 * Regra (Épico 21, Bloco 1.1): falha do sistema NÃO consome franquia do
 * cliente, mas o reprocessamento é limitado a **um por rascunho** — cobrar de
 * novo por falha nossa é errado, e permitir infinitos é conta aberta com o
 * fornecedor de LLM.
 *
 * O limite é o próprio unique `(tenantId, kind, refId)`: a segunda tentativa
 * colide e é recusada. Sem contador, sem corrida.
 */
export async function registerAiRetry(
  tenantId: string,
  draftId: string,
): Promise<{ allowed: boolean }> {
  try {
    await withTenant(tenantId, (tx) =>
      tx.aiUsageEvent.create({
        data: {
          tenantId,
          kind: AI_RETRY_KIND,
          refId: draftId,
          quantity: 1,
          period: usagePeriod(),
        },
      }),
    );
    return { allowed: true };
  } catch {
    // Unique violation = já houve reprocessamento deste rascunho.
    return { allowed: false };
  }
}

/** `kind` do ledger para reprocessamento de importação — separado do scribe. */
export const AI_IMPORT_RETRY_KIND = "ai_import_retry";

/**
 * Teto de reprocessamentos por REGISTRO importado (B44).
 *
 * O débito de franquia `ai_imports` é idempotente por `importedRecordId`, então
 * reprocessar o MESMO registro não bate no gate de franquia — mas cada
 * reprocessamento roda o LLM de verdade e QUEIMA crédito de IA (o único gasto
 * que dói no free tier). Sem um teto por registro, uma sessão roubada ou um
 * insider reprocessa o mesmo registro em laço. Três é folgado para recuperar
 * uma extração ruim sem virar conta aberta com o fornecedor.
 */
export const MAX_IMPORT_REPROCESS = 3;

/**
 * Registra um reprocessamento de importação e diz se ele é permitido.
 *
 * Ao contrário do `registerAiRetry` do scribe (um-por-rascunho via unique), aqui
 * o teto é N por registro: o reprocessamento de uma extração PRONTA é caso
 * legítimo (o médico refina). Reusa `AiUsageEvent` com `(tenantId, kind, refId)`
 * e incrementa `quantity` até o teto — mesmo padrão de incremento-com-teto do
 * `UsageCounter` (ver `incrementUnderLimit`), sem tabela nem migration novas.
 *
 * O `WHERE ${max} > 0` no INSERT e o `WHERE quantity < ${max}` no UPDATE seguem
 * a mesma armadilha documentada em `incrementUnderLimit`: a condição tem que
 * viver no SQL, não no chamador.
 */
export async function registerAiImportRetry(
  tenantId: string,
  importedRecordId: string,
  max: number = MAX_IMPORT_REPROCESS,
): Promise<{ allowed: boolean }> {
  const rows = await withTenant(tenantId, (tx) =>
    tx.$queryRaw<{ quantity: number }[]>`
      INSERT INTO "AiUsageEvent" ("id", "tenantId", "kind", "refId", "quantity", "period")
      SELECT gen_random_uuid()::text, ${tenantId}, ${AI_IMPORT_RETRY_KIND}, ${importedRecordId}, 1, ${usagePeriod()}
      WHERE ${max} > 0
      ON CONFLICT ("tenantId", "kind", "refId")
      DO UPDATE SET "quantity" = "AiUsageEvent"."quantity" + 1
      WHERE "AiUsageEvent"."quantity" < ${max}
      RETURNING "quantity"
    `,
  );
  return { allowed: rows.length > 0 };
}

/** Só para leitura em teste/diagnóstico: o valor bruto da capacidade. */
export async function aiConsultsCapacity(
  tenantId: string,
): Promise<EntitlementValue> {
  const { values } = await entitlements(tenantId);
  return values.ai_consults_per_month;
}
