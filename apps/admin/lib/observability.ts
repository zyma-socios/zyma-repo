import {
  baseSentryOptions,
  createLogger,
  scrubContext,
  scrubText,
  type BaseSentryOptions,
} from "@repo/core/observability";

/**
 * Observabilidade do apps/admin.
 *
 * Enxuto de propósito, como o do apps/site: o Admin não processa PHI nem áudio,
 * é uma ferramenta interna de baixo volume (single-user no v1). O que importa
 * enxergar aqui é a leitura cross-tenant falhando calada e, no futuro, a escrita
 * em billing (Stripe) — mas isso chega nos sprints seguintes. Aqui fica só o
 * mínimo que instrumentation.ts e o health check precisam.
 *
 * Um lugar só para montar opções do Sentry a partir do ambiente evita que
 * `process.env.SENTRY_*` se espalhe pelos arquivos de config e divirja.
 */

/**
 * O commit que está no ar. Sem isto, todo erro parece igualmente antigo — e a
 * primeira pergunta diante de um erro novo é sempre "isso é regressão?".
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
 * `development` | `preview` | `production`. Separar preview de produção evita que
 * todo deploy de teste encha o painel de produção e transforme alerta em ruído.
 */
export function environment(): string {
  return process.env.VERCEL_ENV || process.env.NODE_ENV || "development";
}

/**
 * Opções do Sentry para servidor e navegador. Sem DSN, nada é enviado e o app
 * sobe igual — mesmo espírito dos adapters do repo.
 */
export function sentryOptions(): BaseSentryOptions {
  return baseSentryOptions({
    dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
    environment: environment(),
    release: release(),
    tracesSampleRate: Number(process.env.SENTRY_TRACES_SAMPLE_RATE ?? 0.05),
  });
}

/* ── Logger e escalação de falha (Sprint 3) ───────────────────────────────── */

/**
 * Loggers por subsistema. O painel só tem um hoje, e é o que precisa de regra
 * própria: o canal de SUPORTE.
 *
 * ⚠️ `log.suporte` NUNCA recebe corpo de mensagem nem assunto de chamado — só
 * ids. É a mesma regra do logger homônimo do `apps/web`, e ela existe porque
 * esses dois campos são texto livre da clínica e podem conter dado de paciente
 * apesar do aviso na tela.
 */
export const log = {
  suporte: createLogger("suporte"),
};

/**
 * Registra uma falha que ninguém vai reclamar — e por isso ela precisa gritar
 * sozinha.
 *
 * Espelha o `captureIssue` do `apps/web`, enxuto: o painel não processa PHI nem
 * áudio, e o único caminho que o usa hoje é o e-mail de resposta do suporte, que
 * falha CALADO por natureza (a clínica não sabe que devia ter recebido algo).
 *
 * `scrubContext` aqui, e não só no `beforeSend` do Sentry: o mesmo objeto vai
 * para o log e para o Sentry, e deixar as duas saídas com políticas diferentes
 * na MESMA chamada é como um campo sensível escapa por uma delas.
 *
 * Nunca lança: falha ao reportar não pode derrubar o fluxo que estava
 * reportando.
 */
export async function capturarFalha(
  mensagem: string,
  erro: unknown,
  campos?: Record<string, unknown>,
): Promise<void> {
  log.suporte.error(mensagem, erro, campos);
  if (!process.env.NEXT_PUBLIC_SENTRY_DSN) return;
  try {
    const Sentry = await import("@sentry/nextjs");
    Sentry.captureException(erro instanceof Error ? erro : new Error(mensagem), {
      level: "error",
      tags: { subsistema: scrubText(mensagem).slice(0, 40) },
      contexts: { zyma: (scrubContext(campos ?? {}) ?? {}) as Record<string, unknown> },
    });
  } catch {
    // Falha ao reportar não pode derrubar o fluxo que estava reportando.
  }
}
