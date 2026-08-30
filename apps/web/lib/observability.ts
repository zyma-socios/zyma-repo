import {
  baseSentryOptions,
  createLogger,
  safeErrorForTransport,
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
  // O log do servidor é NOSSA infraestrutura e fica com o erro ORIGINAL — é
  // dele que sai o diagnóstico. A linha abaixo é a outra fronteira.
  logger.error(message, error, fields);
  if (!process.env.NEXT_PUBLIC_SENTRY_DSN) return;
  try {
    const Sentry = await import("@sentry/nextjs");
    /*
     * ☠️ O ERRO VAI REDUZIDO, NUNCA CRU — achado **V2** do gate
     * `verificar-seguranca:full` (4ª rodada), e ele nasceu de um conserto:
     * `0a36ca3` tirou `e.message` do toast do médico e, no mesmo gesto, passou
     * a entregar o objeto de erro inteiro a `captureException`.
     *
     * Medido no envelope real: um `PrismaClientValidationError` ecoa o bloco
     * `data` do `create` dentro da própria mensagem, e ali ia
     * `title: "Receita de <NOME COMPLETO DO PACIENTE>"`. O `beforeSend` varre
     * `exception.values[].value` com `scrubText` — e `scrubText` **não tem
     * padrão para nome de pessoa**, o que está declarado em `scrub.ts`.
     *
     * ⚠️ E o conserto é AQUI, na fronteira, e não em cada `catch`: são 18
     * call-sites de `captureIssue` neste app, vários entregando erro de
     * persistência (webhook do Stripe, worker de importação, troca de plano).
     * Regra escrita num `catch` só vale para aquele `catch`.
     */
    Sentry.captureException(safeErrorForTransport(error, message), {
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
   * ⚠️ Os CAMPOS nunca levam o corpo do documento, o nome do paciente nem o
   * **protocolo de verificação** — só ids opacos, e a allowlist do
   * `scrubContext` garante isso mesmo se alguém escorregar. O protocolo é o que
   * destranca a rota pública e anônima `/verificar/{protocolo}`: mandá-lo a um
   * painel de terceiro é entregar a chave (D70/B430). O `scrubText` o redige por
   * padrão, mas depender disso seria depender da segunda linha de defesa.
   *
   * ☠️ E O OBJETO DE ERRO NÃO É CAMPO — a frase acima já foi escrita como se
   * fosse, e o achado **V2** do gate `verificar-seguranca:full` (4ª rodada)
   * nasceu exatamente daí. `logger.error(msg, erro, campos)` varre `erro` por
   * PADRÃO (`scrubError`), e **não existe padrão para nome de pessoa**: um erro
   * do Prisma que ecoa o bloco `data` do `create` deixa
   * `title: "Receita de <nome do paciente>"` passar. Medido: passa.
   *
   * O que o V2 fechou foi a fronteira do TERCEIRO — `captureIssue` reduz o erro
   * por allowlist antes do Sentry. O stdout do servidor (nossa infraestrutura,
   * mesmo escopo de tratamento do banco) segue com a mensagem varrida por
   * padrão, e é dele que sai o diagnóstico. São fronteiras diferentes, e é de
   * propósito que tenham políticas diferentes — mas quem escrever aqui de novo
   * precisa saber qual das duas está descrevendo.
   */
  documentos: createLogger("documentos"),
  /**
   * Ferramentas do assistente (sprint 3). NUNCA recebe corpo de conversa nem
   * argumento de ferramenta — só o NOME da ferramenta e o erro já raspado.
   *
   * ⚠️ A razão de passar pelo `createLogger` em vez de `console.error`: o erro
   * de banco pode ecoar o valor que falhou (nome de paciente, telefone), e o
   * Sentry serializa a cadeia de `cause`. É a mesma porta da B373, por dentro.
   *
   * ☠️ E o `createLogger` sozinho NÃO fecha essa porta: ele varre por padrão, e
   * padrão não reconhece nome de pessoa. Quem a fecha do lado do Sentry é o
   * `safeErrorForTransport` no `captureIssue` acima (achado V2, 4ª rodada) —
   * inclusive a cadeia de `cause`, que vira texto de classes em vez de objeto.
   */
  assistant: createLogger("assistant"),
  /**
   * Assinatura ICP-Brasil (`SPEC-ICP-CERTILLION`).
   *
   * ⚠️ NUNCA recebe o corpo do documento, o nome do paciente nem o protocolo de
   * verificação — só ids opacos, o PSC e o código de erro. O corpo do erro do
   * FORNECEDOR também não passa por aqui: o adapter o loga por dentro, com
   * envelope reduzido, e não o entrega a quem chama (B373/B374).
   */
  assinatura: createLogger("assinatura"),
};
