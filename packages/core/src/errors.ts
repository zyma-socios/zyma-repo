/** Erro de domínio com `code` estável para serializar nas fronteiras. */
export class DomainError extends Error {
  readonly code: string;
  readonly details?: Record<string, unknown>;

  constructor(code: string, message: string, options?: { cause?: unknown; details?: Record<string, unknown> }) {
    super(message, options?.cause !== undefined ? { cause: options.cause } : undefined);
    this.name = new.target.name;
    this.code = code;
    this.details = options?.details;
  }
}

/** Transição de estado inválida na máquina do ProntuarioDraft. */
export class InvalidTransitionError extends DomainError {
  constructor(from: string, to: string) {
    super("draft.invalid_transition", `Transição inválida: ${from} → ${to}`, {
      details: { from, to },
    });
  }
}

export class NotFoundError extends DomainError {
  constructor(entity: string, id: string) {
    super("not_found", `${entity} não encontrado: ${id}`, { details: { entity, id } });
  }
}

/** Falha de transcrição (ASR). */
export class ASRError extends DomainError {
  constructor(message: string, options?: { cause?: unknown }) {
    super("asr.failed", message, options);
  }
}

/** Falha de estruturação (LLM). */
export class LLMError extends DomainError {
  constructor(message: string, options?: { cause?: unknown }) {
    super("llm.failed", message, options);
  }
}

/** Falha de armazenamento de objeto (S3). */
export class StorageError extends DomainError {
  constructor(message: string, options?: { cause?: unknown }) {
    super("storage.failed", message, options);
  }
}

/**
 * Armazenamento (S3) NÃO CONFIGURADO no ambiente — distinta de StorageError, que
 * é falha de OPERAÇÃO (bucket fora do ar, credencial inválida). Aqui é
 * pré-requisito de infra faltando, e a mensagem ao usuário precisa dizer isso,
 * não "tente de novo" (B10).
 */
export class StorageConfigError extends DomainError {
  constructor(message: string) {
    super("storage.unconfigured", message);
  }
}

/** Falha de enfileiramento (QStash). */
export class QueueError extends DomainError {
  constructor(message: string, options?: { cause?: unknown }) {
    super("queue.failed", message, options);
  }
}

/** Falha de cobrança (Stripe). */
export class PaymentError extends DomainError {
  constructor(message: string, options?: { cause?: unknown }) {
    super("payment.failed", message, options);
  }
}

/* ── Assinatura digital ICP (Épico 5) — erros de 1ª classe ────────────── */

/** Sessão/token do PSC expirou ou foi revogada: reconectar o certificado. */
export class SignatureAuthExpiredError extends DomainError {
  constructor(message = "A sessão do certificado expirou — conecte novamente.") {
    super("signature.auth_expired", message);
  }
}

/** Conta BRy sem créditos de assinatura. */
export class SignatureNoCreditsError extends DomainError {
  constructor(message = "Sem créditos de assinatura no provedor.") {
    super("signature.no_credits", message);
  }
}

/** O titular negou a operação no app do PSC (PIN/push recusado). */
export class SignatureRejectedError extends DomainError {
  constructor(message = "Assinatura negada no aplicativo do certificado.") {
    super("signature.rejected", message);
  }
}

/** Falha genérica de assinatura (rede, payload, certificado revogado...). */
export class SignatureError extends DomainError {
  constructor(message: string, options?: { cause?: unknown }) {
    super("signature.failed", message, options);
  }
}

/* ── WhatsApp (Fase 2 — lembretes) ────────────────────────────────────── */

/** Falha no canal do WhatsApp (envio ou webhook da Meta Cloud API). */
export class WhatsAppError extends DomainError {
  constructor(message: string, options?: { cause?: unknown }) {
    super("whatsapp.failed", message, options);
  }
}

/** Falha ao extrair a intenção da resposta do paciente (DeepSeek). */
export class IntentError extends DomainError {
  constructor(message: string, options?: { cause?: unknown }) {
    super("intent.failed", message, options);
  }
}

/* ── Assistente (SPEC-ASSISTENTE-IA) ──────────────────────────────────── */

/**
 * O motivo da falha, tipado — é ele que o laço lê para decidir o que dizer.
 *
 * Sem isto o laço precisaria olhar a MENSAGEM do erro para distinguir "o
 * provedor está sobrecarregado" de "a resposta veio quebrada", e mensagem é
 * texto que muda sem ninguém avisar.
 */
export type AssistantFailure =
  | "rate_limited"
  | "invalid_response"
  | "unavailable"
  | "timeout"
  | "unconfigured"
  /**
   * ☠️ ESTE PAYLOAD É GRANDE DEMAIS — e ele existe porque `unavailable`
   * significa "tente de novo", e este caso é o oposto: tentar de novo com o
   * MESMO payload falha de novo, de graça para o provedor e pago por nós.
   *
   * Resolve o `P6`, decidido pelo dono em 20/08/2026. ⚠️ A implementação estava
   * marcada para o sprint 3 e não aconteceu; entrou no 4 porque é aqui que o
   * histórico longo passa a existir (D107) — as duas coisas são as duas metades
   * do mesmo assunto: o que fazer quando o contexto estoura.
   *
   * ⚠️ **É A PREMISSA DA QUEDA AUTOMÁTICA (D128), e é por isso que ela precisa
   * existir ANTES dela**: uma política de queda que lesse `unavailable` tentaria
   * o SEGUNDO provedor com o mesmo payload impossível. Duas chamadas pagas
   * falhando onde cabe um erro honesto e imediato. Quem construir a D128 lê
   * este código como "não retente, encurte".
   */
  | "context_too_long"
  /**
   * ☠️ O PEDIDO ESTÁ ERRADO — e nenhum provedor vai aceitá-lo (D158).
   *
   * Este código existe porque o ramo genérico do `400` estava **invertido**: um
   * `400` caía em `unavailable`, que significa "tente de novo", quando `400`
   * quer dizer literalmente *"seu pedido está errado"* e não *"eu caí"*.
   *
   * ⚠️ **A INVERSÃO É A DECISÃO**: agora `400` é PERMANENTE até prova em
   * contrário, e as exceções é que se nomeiam. Perseguir frase por frase foi o
   * que a B421 provou não escalar — o `ehContextoEstourado` casava as frases de
   * contexto e deixou passar `"Schema is too complex."`, que é tão permanente
   * quanto, e o payload nem chegava ao modelo. Ninguém consegue enumerar de
   * antemão as frases que um provedor vai inventar; o STATUS, sim.
   *
   * ⛔ **NÃO confundir com `unconfigured`**: aquele é sobre a NOSSA credencial;
   * este é sobre o CORPO da requisição. E não confundir com `401`, que continua
   * `unavailable` **de propósito** — chave ruim num provedor é exatamente o caso
   * em que cair para o segundo provedor É a coisa certa, porque lá a chave é
   * outra. A pergunta que separa os dois: *"mandar o MESMO payload a OUTRO
   * provedor tem chance de funcionar?"* Em `400`, não.
   *
   * ⚠️ **`context_too_long` continua existindo e continua vindo ANTES**: os dois
   * são `400` permanentes, mas só ele tem conserto automático conhecido
   * (encurtar o histórico, D107). Fundi-los perderia essa informação.
   *
   * ✅ Quem construir a queda automática (D128) lê este código como **"não
   * retente e não caia para o próximo — o problema é nosso"**.
   */
  | "pedido_invalido";

/**
 * Falha ao conversar com o provedor do assistente.
 *
 * ⚠️ NUNCA derruba o processo por conta própria: o laço a converte em mensagem
 * ao usuário. `reason` é a chave estável para essa conversão.
 */
export class AssistantError extends DomainError {
  readonly reason: AssistantFailure;

  constructor(reason: AssistantFailure, message: string, options?: { cause?: unknown }) {
    super(`assistant.${reason}`, message, options);
    this.reason = reason;
  }
}
