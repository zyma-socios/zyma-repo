import {
  baseSentryOptions,
  createLogger,
  scrubContext,
  scrubText,
  type BaseSentryOptions,
} from "@repo/core/observability";

/**
 * Observabilidade do app (Épico 24).
 *
 * Um lugar só para: (1) montar as opções do Sentry a partir do ambiente, e
 * (2) entregar loggers por subsistema. Espalhar `process.env.SENTRY_*` pelos
 * arquivos de config é como as três configurações divergem.
 */

/**
 * O commit que está no ar. Sem isto, todo erro parece igualmente antigo — e a
 * primeira pergunta diante de um erro novo é sempre "isso é regressão?".
 * A Vercel expõe o SHA; fora dela, `ZYMA_RELEASE` cobre.
 */
export function release(): string | undefined {
  return (
    process.env.ZYMA_RELEASE ||
    process.env.VERCEL_GIT_COMMIT_SHA ||
    process.env.NEXT_PUBLIC_ZYMA_RELEASE ||
    undefined
  );
}

/**
 * `development` | `preview` | `production`.
 *
 * Separar preview de produção não é detalhe: sem isso, todo deploy de teste
 * enche o painel de produção e o alerta vira ruído — e alerta ruidoso é
 * alerta desligado.
 */
export function environment(): string {
  return process.env.VERCEL_ENV || process.env.NODE_ENV || "development";
}

export function sentryOptions(): BaseSentryOptions {
  return baseSentryOptions({
    dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
    environment: environment(),
    release: release(),
    tracesSampleRate: Number(process.env.SENTRY_TRACES_SAMPLE_RATE ?? 0.05),
  });
}

/**
 * Amostragem por rota. O scribe e o webhook merecem taxa maior: são o caminho
 * caro e o caminho que, quando falha calado, deixa assinatura fora de sincronia.
 * O resto fica na taxa base — tracing custa por evento.
 */
export function tracesSampler(ctx: { name?: string; attributes?: Record<string, unknown> }): number {
  const nome = ctx.name ?? "";
  if (nome.includes("/api/worker/") || nome.includes("/api/webhooks/")) return 1.0;
  if (nome.includes("/api/scribe") || nome.includes("/api/deepgram")) return 0.5;
  return Number(process.env.SENTRY_TRACES_SAMPLE_RATE ?? 0.05);
}

/**
 * Registra E escala: log estruturado sempre, evento no Sentry quando a coisa
 * exige ação humana.
 *
 * A separação importa. Nem toda falha merece alerta — mas as do Bloco 3
 * merecem, porque hoje elas falham CALADAS: o médico extra não é cobrado, a
 * assinatura fica fora de sincronia, o cliente pagante é bloqueado por
 * fail-closed. Nenhuma delas gera reclamação imediata, e é por isso que só se
 * descobre tarde.
 *
 * O import do SDK é dinâmico para não puxar o Sentry para dentro de módulos
 * que rodam no Edge nem para o bundle do cliente.
 */
export async function captureIssue(
  logger: { error: (msg: string, err?: unknown, fields?: Record<string, unknown>) => void },
  message: string,
  error: unknown,
  fields?: Record<string, unknown>,
): Promise<void> {
  logger.error(message, error, fields);
  if (!process.env.NEXT_PUBLIC_SENTRY_DSN) return;
  try {
    const Sentry = await import("@sentry/nextjs");
    Sentry.captureException(error instanceof Error ? error : new Error(message), {
      level: "error",
      tags: { subsistema: scrubText(message).slice(0, 40) },
      /*
       * `scrubContext` AQUI, e não só no `beforeSend`.
       *
       * O logger acima já varre este mesmo objeto — mandá-lo cru para o
       * Sentry deixava as duas saídas com políticas opostas na MESMA
       * chamada. O `beforeSend` cobre `contexts` desde a revisão do Épico 24,
       * mas o campo sai varrido daqui também: é a diferença entre a garantia
       * valer por desenho e valer porque um segundo lugar lembrou.
       */
      contexts: { zyma: (scrubContext(fields ?? {}) ?? {}) as Record<string, unknown> },
    });
  } catch {
    // Falha ao reportar não pode derrubar o fluxo que estava reportando.
  }
}

/* Loggers por subsistema — o `scope` é o que se filtra num painel. */
export const log = {
  billing: createLogger("billing"),
  webhook: createLogger("webhook:stripe"),
  scribe: createLogger("scribe"),
  entitlements: createLogger("entitlements"),
  auth: createLogger("auth"),
  export: createLogger("export"),
  planChange: createLogger("plan-change"),
  whatsapp: createLogger("whatsapp"),
  /** Canal de suporte (Sprint 4). NUNCA recebe corpo de mensagem — só ids. */
  suporte: createLogger("suporte"),
  /** Violações de CSP (report-only). Log de servidor, NUNCA Sentry (volume). */
  csp: createLogger("csp"),
  /**
   * Emissão de documento médico (receita, atestado, pedido de exame).
   *
   * ⚠️ NUNCA recebe o corpo do documento, o nome do paciente nem o
   * **protocolo de verificação** — só ids opacos. O protocolo é o que destranca
   * a rota pública e anônima `/verificar/{protocolo}`: mandá-lo a um painel de
   * terceiro é entregar a chave (D70/B430). O `scrubText` o redige por padrão,
   * mas depender disso seria depender da segunda linha de defesa.
   */
  documentos: createLogger("documentos"),
  /**
   * Ferramentas do assistente (sprint 3). NUNCA recebe corpo de conversa nem
   * argumento de ferramenta — só o NOME da ferramenta e o erro já raspado.
   *
   * ⚠️ A razão de passar pelo `createLogger` em vez de `console.error`: o erro
   * de banco pode ecoar o valor que falhou (nome de paciente, telefone), e o
   * Sentry serializa a cadeia de `cause`. É a mesma porta da B373, por dentro.
   */
  assistant: createLogger("assistant"),
};
