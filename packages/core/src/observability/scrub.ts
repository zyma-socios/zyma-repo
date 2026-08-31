/**
 * Scrubbing de PHI e segredo — a linha que separa observabilidade de vazamento.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * A POSTURA: NEGA POR PADRÃO
 *
 * Num app médico, um logger que passa adiante tudo que não reconhece está
 * errado do lado perigoso. Um campo novo chamado `queixa` seria registrado
 * inteiro até alguém notar — e "até alguém notar" pode ser meses de
 * transcrição de consulta acumulada num painel de terceiro.
 *
 * Então o contexto estruturado é **allowlist**: só as chaves de
 * `SAFE_CONTEXT_KEYS` passam com valor. Qualquer outra chave é mantida (saber
 * que ela existia ajuda a depurar) com o valor trocado por `[removido]`.
 *
 * O preço é conhecido: às vezes falta um campo no log e é preciso adicioná-lo
 * à lista. Esse é o erro barato. O inverso não é.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * A SEGUNDA CAMADA: TEXTO LIVRE
 *
 * Mensagem de erro e stack não têm chaves para filtrar — e é justamente onde
 * o dado sensível costuma vazar sem ninguém planejar: o Prisma põe o valor
 * que violou a constraint na mensagem, o Stripe põe a chave usada, uma URL de
 * conexão aparece inteira num ECONNREFUSED. Aí a defesa é por PADRÃO: CPF,
 * e-mail, telefone, chave de API, JWT, URL com credencial.
 *
 * Isto roda ANTES de sair do processo, não na configuração do provedor. A
 * config do provedor é dele; se ela mudar, ou se alguém apontar para outro
 * destino, a garantia tem que continuar valendo.
 */

/** O texto que fica no lugar. Curto e reconhecível num painel. */
export const REDACTED = "[removido]";

/**
 * Chaves que PODEM sair com valor. Identificadores opacos e metadado
 * operacional — o que liga os pontos numa investigação sem dizer nada sobre
 * nenhuma pessoa.
 *
 * Antes de acrescentar algo aqui, a pergunta é: se este campo inteiro
 * aparecesse num painel de terceiro, e vazasse, alguém seria identificado ou
 * teria a saúde exposta? Se a resposta for "depende", a resposta é não.
 */
export const SAFE_CONTEXT_KEYS = new Set([
  // Identificadores opacos (cuid/uuid) — não dizem nada sozinhos.
  "tenantId",
  "userId",
  "sessionId",
  "draftId",
  "entryId",
  "documentId",
  "appointmentId",
  "patientId",
  "jobId",
  "intentId",
  "eventId",
  "subscriptionId",
  "customerId",
  "invoiceId",
  /**
   * Os mesmos dois identificadores, com o nome que o nosso schema usa.
   *
   * `subscriptionId` e `customerId` já estavam aqui, mas as colunas do Prisma se
   * chamam `stripeSubId` e `stripeCustomerId` — então tudo que o painel logava
   * saía `[removido]`, e a linha de dúvida da suspensão (que existe justamente
   * para alguém CONFERIR a assinatura no Stripe) chegava ao Sentry sem dizer
   * qual assinatura conferir. Registro que não responde a própria pergunta.
   *
   * São `sub_…` e `cus_…`: opacos, sem significado fora da conta do Stripe, da
   * mesma natureza dos irmãos acima.
   */
  "stripeSubId",
  "stripeCustomerId",
  /**
   * Chamado de suporte. Cuid opaco, como os irmãos acima — liga o log ao
   * chamado sem dizer nada sobre ninguém. O CORPO da mensagem continua fora
   * daqui, e de propósito: ele pode ter dado de paciente.
   */
  "ticketId",
  /**
   * A CONVERSA do assistente (SPEC-ASSISTENTE-IA sprint 4). Mesmo caso do
   * `ticketId` logo acima, e pela mesma razão: cuid opaco que liga o log ao
   * turno sem dizer nada sobre ninguém.
   *
   * ☠️ O CORPO DA CONVERSA CONTINUA FORA DAQUI, e aqui isso é mais forte que no
   * chamado de suporte: o que a pessoa digita para a assistente pode ser
   * qualquer coisa, inclusive dado clínico que ferramenta nenhuma devolveria
   * (invariante 5). Estes dois campos são id, e só.
   */
  "threadId",
  "messageId",
  /**
   * Quantas iterações de ferramenta o turno gastou, e se ele parou no meio
   * (D120 / AC-4.2.6). Metadado operacional puro — é o que responde "este turno
   * ficou caro?" e "o usuário viu resposta pela metade?" sem abrir a conversa.
   */
  "passos",
  "incompleta",
  /**
   * A ASSINATURA ICP-BRASIL — as quatro chaves do log de reconciliação
   * (achado N1 do gate `verificar-seguranca:full`, sprint 4 da
   * `SPEC-ICP-CERTILLION`; decisão do dono em 29/08/2026).
   *
   * ☠️ POR QUE ELAS PRECISAM SAIR COM VALOR: quando a Certillion cobra e
   * nenhuma das duas escritas do `transactionId` consegue gravá-lo
   * (`SignatureProofLostError`), o log do servidor é **o único fio para
   * reconciliar contra a fatura** — está escrito assim no docblock da própria
   * exceção. Saindo `[removido]`, a linha existe e não responde a própria
   * pergunta: sabe-se que houve cobrança perdida e não QUAL. É a mesma classe
   * do `stripeSubId` logo acima, com dinheiro irreversível do outro lado (não
   * há sandbox na Certillion, R2; o PDF assinado não se reescreve, invariante
   * 6, nem se apaga, invariante 4).
   *
   * Por que cada uma é segura, uma a uma:
   *
   *   `transactionId` — identificador OPACO devolvido pelo provedor. Não é
   *     nosso, não deriva de pessoa nenhuma e não significa nada fora da conta
   *     da Certillion. Mesma natureza de `sub_…`/`cus_…` do Stripe.
   *   `tentativaId`   — o `id` (cuid) da linha de `SignatureAttempt`. Opaco,
   *     como `entryId` e `documentId`, que já estão aqui.
   *   `targetKind`    — a palavra `DOCUMENT` ou `PRONTUARIO`. Enum fechado de
   *     duas palavras fixas; não carrega valor de campo nenhum.
   *   `targetId`      — o id do alvo, que é o `entryId` ou o `documentId` —
   *     os dois JÁ nesta lista, com o mesmo valor, sob outro nome. Barrá-lo
   *     aqui não protegeria nada que os irmãos não entreguem.
   *
   * ⛔ O que continua fora, e de propósito: nome de paciente, `content`,
   * `contentHash` do prontuário, `sourceSha256`, credencial e o corpo do erro
   * do provedor (regra permanente do `AGENTS.md`, B373/B441).
   *
   * ⚠️ FURO DECLARADO: allowlist não é passe livre — o valor ainda passa por
   * `scrubText`. Um `transactionId` que por acaso tenha a forma de 26
   * caracteres do alfabeto Crockford sairia como `[protocolo]`. Não observei
   * essa forma (o mock emite `mock-tx-<uuid>` e a do fornecedor não foi
   * medida); fica registrado em vez de suposto.
   */
  "transactionId",
  "tentativaId",
  "targetKind",
  "targetId",
  "requestId",
  "traceId",
  // Metadado operacional.
  "route",
  "method",
  "status",
  "statusCode",
  "durationMs",
  "attempt",
  "count",
  "total",
  "done",
  "limit",
  "used",
  "remaining",
  "sizeBytes",
  "missingFiles",
  "stage",
  "state",
  "kind",
  "scope",
  "action",
  "reason",
  "source",
  "adapter",
  "provider",
  "environment",
  "release",
  // Comercial — plano e intervalo são do contrato, não da pessoa.
  "plan",
  "fromPlan",
  "toPlan",
  "interval",
  "seats",
  "doctorCount",
  "capability",
  // Erro.
  "errorName",
  "errorCode",
  // Relatório de CSP (endpoint de coleta): nome de diretiva é palavra fixa do
  // padrão; a origem bloqueada é normalizada para esquema+host antes de logar.
  // Nenhum dos dois carrega PII.
  "directive",
  "blockedUri",
]);

/*
 * Padrões de dado sensível em texto livre. Ordem importa: o mais específico
 * primeiro, senão um padrão largo come o começo de outro.
 */
const PATTERNS: { re: RegExp; label: string }[] = [
  /*
   * ☠️ O PROTOCOLO DE VERIFICAÇÃO DE DOCUMENTO — B430, e ele nasce AQUI e não no
   * `stripQuery` por uma razão medida.
   *
   * O gate `verificar-seguranca:full` mediu, corrigindo o próprio número duas
   * vezes (2 → 4 → 12): o protocolo saía inteiro por **12 canais** do Sentry.
   * Só quatro deles (`request.url`, `referer`, `url.full`, `http.target`) passam
   * pelo `stripQuery`; os outros oito — `transaction`, `span.description`,
   * `next.route`, `exception.value`, dois `breadcrumbs`, `message` e `tags` —
   * passam DIRETO por `scrubText`. Uma regra escrita só no `stripQuery` deixaria
   * oito portas abertas.
   *
   * 🔴 Por que isso é grave o bastante para o dono ter mandado bloquear o
   * go-live: a rota `/verificar/{protocolo}` é PÚBLICA e ANÔNIMA, e a única
   * defesa dela é a POSSE do protocolo — o próprio `withVerificationProtocol`
   * diz "é a entropia ou nada", porque rate limit em memória não vale em
   * serverless. Quem abre a URL vazada vê tipo do documento, iniciais do
   * paciente, médico com CRM/UF e data, sobre pessoa identificável.
   *
   * ⚠️ A MESMA porta existe no `/p/{token}` e este padrão NÃO a fecha — aquele
   * token tem outra forma. Fica registrado; o conserto é irmão, não o mesmo.
   *
   * A forma casada é a do `generateVerificationProtocol`: 26 caracteres do
   * alfabeto Crockford (base32 sem I, L, O, U). O `(?![A-Z0-9])` no fim evita
   * cortar ao meio um hash maior que passe por perto.
   */
  { re: /\b[0-9ABCDEFGHJKMNPQRSTVWXYZ]{26}(?![0-9A-Z])/g, label: "[protocolo]" },
  // URL de conexão com credencial (postgres://user:senha@host/db). Vaza
  // inteira em erro de rede do Prisma.
  { re: /\b[a-z][a-z0-9+.-]*:\/\/[^\s/@]+:[^\s/@]+@[^\s]+/gi, label: "[url-com-credencial]" },
  // Chaves do Stripe (sk_live_, rk_test_, whsec_) e Bearer tokens.
  { re: /\b(?:sk|pk|rk|whsec)_(?:live|test)?_?[A-Za-z0-9]{8,}/g, label: "[chave]" },
  { re: /\bBearer\s+[A-Za-z0-9._~+/-]{12,}=*/gi, label: "[bearer]" },
  // JWT (três blocos base64url separados por ponto).
  { re: /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g, label: "[jwt]" },
  // E-mail.
  { re: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, label: "[email]" },
  // CPF na forma MASCARADA — inequívoco.
  { re: /\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/g, label: "[cpf]" },
  // Telefone com parênteses ou separadores — inequívoco.
  { re: /(?:\+55\s?)?\(\d{2}\)\s?9?\d{4}[\s.-]?\d{4}\b/g, label: "[telefone]" },
  { re: /\b\d{2}[\s.-]9?\d{4}[\s.-]\d{4}\b/g, label: "[telefone]" },
  /*
   * Corrida de 10 a 11 dígitos sem máscara. É AMBÍGUA por natureza:
   * `11988887777` é um celular e `12345678901` é um CPF, e não há como
   * distinguir olhando. Os dois são dado pessoal, então os dois somem — e o
   * rótulo diz a verdade em vez de chutar qual era.
   *
   * Fica por último de propósito: os padrões acima classificam o que dá para
   * classificar, e este recolhe o resto em vez de deixar passar.
   */
  { re: /\b\d{10,11}\b/g, label: "[digitos-pessoais]" },
];

/**
 * Limpa texto livre. Usado em mensagem, stack e em qualquer string que chegue
 * por um caminho sem chave para filtrar.
 */
export function scrubText(input: string): string {
  let out = input;
  for (const { re, label } of PATTERNS) {
    out = out.replace(re, label);
  }
  return out;
}

const MAX_DEPTH = 4;
const MAX_STRING = 500;

/**
 * Limpa um objeto de contexto pela allowlist.
 *
 * Chave conhecida → valor passa (ainda assim varrido por padrão, porque um
 * `reason` escrito à mão pode ter e-mail dentro).
 * Chave desconhecida → `[removido]`, mas a chave fica: saber que existia
 * `queixaPrincipal` no contexto é útil e não expõe ninguém.
 */
export function scrubContext(
  input: unknown,
  depth = 0,
): unknown {
  if (input === null || input === undefined) return input;
  if (depth > MAX_DEPTH) return REDACTED;

  if (typeof input === "string") return truncate(scrubText(input));
  if (typeof input === "number" || typeof input === "boolean") return input;
  if (input instanceof Date) return input.toISOString();

  if (Array.isArray(input)) {
    // Array longo vira contagem: um array de 800 pacientes num log não ajuda
    // ninguém e é exatamente o tipo de coisa que não deveria estar ali.
    if (input.length > 20) return `[${input.length} itens]`;
    return input.map((v) => scrubContext(v, depth + 1));
  }

  if (typeof input === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
      out[key] = SAFE_CONTEXT_KEYS.has(key) ? scrubContext(value, depth + 1) : REDACTED;
    }
    return out;
  }

  // function, symbol, bigint — nada disso tem por que ir para um log.
  return REDACTED;
}

function truncate(value: string): string {
  return value.length > MAX_STRING ? `${value.slice(0, MAX_STRING)}…[truncado]` : value;
}

/**
 * Reduz um erro ao que é seguro e útil: nome, mensagem varrida e stack varrido.
 *
 * A `cause` entra também (uma camada só): o erro que interessa costuma estar
 * embrulhado — `StorageError: falha ao ler` sem a causa não diz nada.
 */
export function scrubError(error: unknown): {
  errorName: string;
  message: string;
  stack?: string;
  cause?: string;
} {
  if (!(error instanceof Error)) {
    return { errorName: "NaoErro", message: scrubText(String(error)) };
  }
  const out: { errorName: string; message: string; stack?: string; cause?: string } = {
    errorName: error.name,
    message: truncate(scrubText(error.message)),
  };
  if (error.stack) out.stack = scrubText(error.stack);
  if (error.cause instanceof Error) {
    out.cause = truncate(scrubText(`${error.cause.name}: ${error.cause.message}`));
  }
  return out;
}

/* ── O erro que atravessa para um TERCEIRO ────────────────────────────── */

/**
 * Códigos de erro são enums curtos e sem espaço: `P2002` (Prisma), `ENOTFOUND`
 * (Node), `storage.failed` (nosso), `resource_missing` (Stripe). A forma é o
 * filtro — prosa não passa por aqui, e é prosa que carrega dado de gente.
 */
const CODIGO_DE_ERRO = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$/;

/** Quantos elos de `cause` entram no resumo. Além disso é ruído. */
const MAX_ELOS = 4;

function codigoDe(error: Error): string | undefined {
  const bruto = (error as { code?: unknown }).code;
  return typeof bruto === "string" && CODIGO_DE_ERRO.test(bruto) ? bruto : undefined;
}

/** `Classe(codigo) < Classe(codigo) < …` — a cadeia inteira, sem uma palavra de prosa. */
function cadeiaDeClasses(error: unknown): string {
  const elos: string[] = [];
  let atual: unknown = error;
  while (atual instanceof Error && elos.length < MAX_ELOS) {
    const codigo = codigoDe(atual);
    elos.push(codigo ? `${atual.name}(${codigo})` : atual.name);
    atual = atual.cause;
  }
  if (atual instanceof Error) elos.push("…");
  return elos.length > 0 ? elos.join(" < ") : "NaoErro";
}

/**
 * Só os quadros `at …` do stack. A LINHA DE CABEÇALHO É A MENSAGEM — e num erro
 * do Prisma ela tem dezenas de linhas com o bloco `data` inteiro dentro.
 */
function quadrosDoStack(error: Error, cabecalho: string): string | undefined {
  if (typeof error.stack !== "string") return undefined;
  const quadros = error.stack
    .split("\n")
    .filter((linha) => /^\s*at\s/.test(linha))
    .map((linha) => scrubText(linha));
  return quadros.length > 0 ? [cabecalho, ...quadros].join("\n") : undefined;
}

/**
 * REDUZ um erro ao que pode atravessar a fronteira do processo rumo a um
 * provedor de TERCEIRO (o Sentry). Devolve um `Error` novo — o original nunca é
 * mutado, porque quem chamou ainda precisa dele para o log e para o fluxo.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ POR QUE ISTO É ALLOWLIST, E NÃO "VARRE A MENSAGEM"
 *
 * Achado **V2** do gate `verificar-seguranca:full` (4ª rodada), medido no
 * envelope real: um `PrismaClientValidationError` ecoa o bloco `data` inteiro
 * dentro da própria mensagem, e ali estava
 * `title: "Receita de <NOME COMPLETO DO PACIENTE>"`. O `scrubText` varreu e o
 * nome sobreviveu — porque **não existe padrão para nome de pessoa**, e isso
 * está declarado logo acima, no comentário de `PATTERNS`. A defesa do projeto
 * contra nome é a allowlist do `scrubContext`, que não alcança texto livre.
 *
 * Então a regra não pode ser "tire o que reconhecemos como perigoso". É a
 * mesma postura do `scrubContext`, aplicada ao objeto de erro:
 *
 *   **só atravessa o que o PRODUTO escreveu.** A classe (`name`), o `code`
 *   quando ele tem forma de código, os quadros do `stack` — e a `descricao`,
 *   que é a frase escrita à mão no call-site. A mensagem do erro NÃO
 *   atravessa: ela é texto livre de terceiro, e é onde o Prisma ecoa a linha,
 *   o driver do S3 ecoa o host e o Stripe ecoa o objeto.
 *
 * ⚠️ E O `stack` ENTRA SÓ PELOS QUADROS. `err.stack` começa por
 * `${name}: ${message}` — manter o stack inteiro devolveria pela janela a
 * mensagem que a porta acabou de recusar.
 *
 * ⚠️ A cadeia de `cause` vira TEXTO (`Classe < Classe`) em vez de virar objeto:
 * o SDK do Sentry percorre `cause` e envia cada elo como exceção ligada, então
 * um `cause` preservado reabriria a porta um nível abaixo.
 *
 * 🔴 O DIAGNÓSTICO NÃO SE PERDE, e é a metade que costuma sumir junto: quem
 * chama registra o erro ORIGINAL no log do servidor antes disto. São duas
 * fronteiras diferentes — o stdout é nossa infraestrutura, o Sentry é um
 * terceiro — e é de propósito que elas tenham políticas diferentes.
 *
 * @param error   O erro cru, como o `catch` o pegou.
 * @param descricao A frase escrita no call-site. É nossa por construção; ainda
 *                  assim passa pelo `scrubText`, porque nada impede alguém de
 *                  interpolar um campo nela.
 */
export function safeErrorForTransport(error: unknown, descricao: string): Error {
  const resumo = truncate(scrubText(`${descricao} [${cadeiaDeClasses(error)}]`));
  const saneado = new Error(resumo);
  saneado.name = error instanceof Error ? error.name : "NaoErro";
  if (error instanceof Error) {
    const quadros = quadrosDoStack(error, `${saneado.name}: ${resumo}`);
    if (quadros) saneado.stack = quadros;
  }
  return saneado;
}
