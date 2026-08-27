import { scrubContext, scrubText } from "./scrub";

/**
 * Opções compartilhadas do Sentry (Épico 24, Bloco 1).
 *
 * Vive em `@repo/core` para que `apps/web` e `apps/site` usem exatamente a
 * mesma política. Duas cópias divergiriam, e a que divergisse seria a que
 * vaza.
 *
 * ⚠️ O `beforeSend` daqui é a MESMA garantia do logger, aplicada ao caminho do
 * Sentry: o evento é varrido **no processo**, antes de sair pela rede. Não se
 * confia na configuração do painel do provedor — ela é dele, pode mudar, e um
 * dia alguém aponta o DSN para outro lugar.
 */

/** Forma mínima de um evento do Sentry, sem depender do SDK aqui. */
export interface SentryEventLike {
  message?: string;
  exception?: {
    values?: { type?: string; value?: string; stacktrace?: unknown }[];
  };
  breadcrumbs?: { message?: string; data?: Record<string, unknown> }[];
  request?: {
    url?: string;
    /** Campo IRMÃO do url — o SDK preenche os dois. */
    query_string?: unknown;
    cookies?: unknown;
    headers?: Record<string, string>;
    data?: unknown;
  };
  extra?: Record<string, unknown>;
  contexts?: Record<string, unknown>;
  tags?: Record<string, unknown>;
  user?: { id?: string; email?: string; username?: string; ip_address?: string };
  [key: string]: unknown;
}

/**
 * Varre um evento inteiro antes do envio.
 *
 * O que sobra: tipo da exceção, mensagem varrida, stack varrido, e os
 * identificadores opacos que ligam os pontos.
 *
 * O que some: `user.email` e `user.username` (o `id` fica — é opaco e é o que
 * permite ver "este usuário viu 4 erros"), `request.data` (corpo de POST num
 * app médico é prontuário), cabeçalhos de autorização e cookie, e `extra`
 * inteiro, que é justamente onde as pessoas despejam o objeto sob depuração.
 */
export function scrubSentryEvent<T extends object>(input: T): T {
  /*
   * O genérico é `T extends object`, não `T extends SentryEventLike`, para
   * casar com a assinatura que o SDK espera em `beforeSend` (`ErrorEvent`,
   * `TransactionEvent`…). O cast interno é o preço de não depender de
   * `@sentry/*` aqui — `@repo/core` não deve conhecer o SDK, senão o site
   * institucional passa a arrastá-lo junto.
   */
  const event = input as SentryEventLike;
  if (typeof event.message === "string") {
    event.message = scrubText(event.message);
  }

  /*
   * ☠️ `transaction` NUNCA FOI VARRIDO — achado do gate `verificar-seguranca:full`
   * (B430), confirmado por execução: com todos os outros 11 campos redigidos,
   * este saía inteiro. Ele guarda a ROTA, e a rota `/verificar/{protocolo}` tem
   * o segredo dentro do caminho — ao contrário de `/pacientes?q=Maria`, para
   * quem o `stripQuery` foi desenhado.
   */
  if (typeof (event as { transaction?: unknown }).transaction === "string") {
    (event as { transaction: string }).transaction = scrubText(
      (event as { transaction: string }).transaction,
    );
  }

  for (const value of event.exception?.values ?? []) {
    if (typeof value.value === "string") value.value = scrubText(value.value);
  }

  for (const crumb of event.breadcrumbs ?? []) {
    if (typeof crumb.message === "string") crumb.message = scrubText(crumb.message);
    // Breadcrumb de fetch/console carrega payload. Some inteiro: o valor de
    // depuração dele não compensa o risco num app com PHI.
    if (crumb.data) delete crumb.data;
  }

  if (event.request) {
    /*
     * ⚠️ A QUERY STRING SAI INTEIRA, não é "varrida".
     *
     * Varrer por padrão não serve aqui: a busca de pacientes do app manda o
     * termo digitado na URL (`/pacientes?q=...`), e o que se digita ali é
     * NOME DE PACIENTE — para o qual não existe regex. Nenhum padrão
     * reconhece "Maria Silva Santos".
     *
     * Então a rota fica (é o que se precisa para depurar) e a query some.
     * `query_string` é campo IRMÃO de `url`: o SDK preenche os dois, e
     * limpar só um deixa o outro passando.
     */
    if (event.request.url) event.request.url = stripQuery(event.request.url);
    delete event.request.query_string;
    delete event.request.data;
    // Cookie carrega sessão. O SDK filtra alguns nomes por conta própria —
    // mas depender disso é depender da configuração do provedor.
    delete event.request.cookies;
    if (event.request.headers) {
      const seguros: Record<string, string> = {};
      for (const [k, v] of Object.entries(event.request.headers)) {
        if (!SAFE_HEADERS.has(k.toLowerCase())) continue;
        // `referer` é a URL da página ANTERIOR — e ela também pode ser
        // `/pacientes?q=Maria`. Mesmo tratamento da url.
        seguros[k] = k.toLowerCase() === "referer" ? stripQuery(v) : scrubText(v);
      }
      event.request.headers = seguros;
    }
  }

  if (event.user) {
    // Só o id opaco sobrevive. E-mail identifica; ip identifica.
    event.user = event.user.id ? { id: event.user.id } : {};
  }

  // `extra` é o campo onde qualquer coisa cabe — então nada cabe.
  if (event.extra) delete event.extra;

  /*
   * `contexts` e `tags` passavam INTEIROS antes (achado da revisão do Épico
   * 24). O `captureIssue` do app escreve os campos de diagnóstico em
   * `contexts.zyma`, então a política de allowlist do logger não valia nada
   * do lado do Sentry: o mesmo objeto era varrido num caminho e cru no outro.
   */
  if (event.contexts) {
    for (const [nome, valor] of Object.entries(event.contexts)) {
      // `trace` é estrutura do próprio SDK (trace_id, span_id) — opaca e
      // necessária para correlacionar. O resto passa pela allowlist.
      if (nome === "trace") continue;
      event.contexts[nome] = scrubContext(valor);
    }
  }
  if (event.tags) {
    for (const [nome, valor] of Object.entries(event.tags)) {
      if (typeof valor === "string") event.tags[nome] = scrubText(valor);
    }
  }

  return input;
}

/** Mantém origem e caminho, descarta a query. */
function stripQuery(url: string): string {
  const corte = url.search(/[?#]/);
  const limpa = corte === -1 ? url : `${url.slice(0, corte)}?[removido]`;
  return scrubText(limpa);
}

/** Cabeçalhos que podem viajar. O resto pode carregar sessão ou token. */
const SAFE_HEADERS = new Set([
  "content-type",
  "user-agent",
  "accept-language",
  "referer",
]);

export interface BaseSentryOptions {
  dsn: string | undefined;
  environment: string;
  release: string | undefined;
  tracesSampleRate: number;
  sendDefaultPii: false;
  beforeSend: <T extends object>(event: T) => T;
  /**
   * ⚠️ EXISTE PORQUE `beforeSend` NÃO BASTA.
   *
   * O SDK aplica `beforeSend` **só em evento de erro**; transaction vai por
   * `beforeSendTransaction` e span por `beforeSendSpan`. Sem estes dois, todo
   * evento de tracing saía sem varredura nenhuma — e tracing é exatamente
   * onde a URL completa viaja, com a query string junto.
   *
   * No app isso não era hipótese: a busca de pacientes navega para
   * `/pacientes?q=<termo digitado>`, e o termo digitado é nome de paciente.
   */
  beforeSendTransaction: <T extends object>(event: T) => T;
  beforeSendSpan: <T extends object>(span: T) => T;
  beforeBreadcrumb: (crumb: { category?: string }) => { category?: string } | null;
}

/** Atributos de span que carregam a URL completa. */
const SPAN_URL_ATTRS = ["url.full", "url.query", "http.url", "http.target", "http.route"];

/**
 * Varre um span. Atributo de URL vira só o caminho; cabeçalho de request
 * capturado como atributo some inteiro.
 */
export function scrubSentrySpan<T extends object>(input: T): T {
  const span = input as { description?: string; data?: Record<string, unknown> };
  if (typeof span.description === "string") span.description = scrubText(span.description);
  if (span.data) {
    for (const chave of Object.keys(span.data)) {
      if (chave.startsWith("http.request.header.") || chave.startsWith("http.response.header.")) {
        delete span.data[chave];
        continue;
      }
      const valor = span.data[chave];
      if (typeof valor !== "string") continue;
      span.data[chave] = SPAN_URL_ATTRS.includes(chave) ? stripQuery(valor) : scrubText(valor);
    }
  }
  return input;
}

/**
 * Monta as opções base. Sem DSN o SDK não envia nada e o app sobe igual —
 * mesmo espírito dos outros adapters: o produto tem que rodar em qualquer
 * máquina, sem conta em serviço nenhum.
 */
export function baseSentryOptions(input: {
  dsn?: string;
  environment?: string;
  release?: string;
  tracesSampleRate?: number;
}): BaseSentryOptions {
  return {
    dsn: input.dsn || undefined,
    environment: input.environment ?? "development",
    release: input.release,
    /*
     * Amostragem baixa por padrão — custo de tracing cresce rápido e este
     * épico é para enxergar falha, não montar APM. As rotas caras (scribe,
     * webhook) sobem a própria taxa em `tracesSampler` no app.
     */
    tracesSampleRate: input.tracesSampleRate ?? 0.05,
    /*
     * `sendDefaultPii: false` é o padrão do SDK, mas está explícito porque é
     * uma decisão, não uma omissão: ligar isso manda IP, cookies e corpo de
     * request. Num app médico, é o oposto do que se quer.
     */
    sendDefaultPii: false,
    beforeSend: scrubSentryEvent,
    // Os três caminhos de saída do SDK, com a mesma política. Faltar um é o
    // mesmo que não ter nenhum.
    beforeSendTransaction: scrubSentryEvent,
    beforeSendSpan: scrubSentrySpan,
    beforeBreadcrumb: (crumb) => {
      // Breadcrumb de console repetiria no Sentry tudo que o logger já
      // registrou — inclusive o que ainda não foi migrado para o logger.
      if (crumb.category === "console") return null;
      return crumb;
    },
  };
}
