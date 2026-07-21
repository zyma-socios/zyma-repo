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

/** Falha ao extrair a intenção da resposta do paciente (DeepSeek). */
export class IntentError extends DomainError {
  constructor(message: string, options?: { cause?: unknown }) {
    super("intent.failed", message, options);
  }
}

/** Falha no canal do WhatsApp (envio ou webhook da Meta Cloud API). */
export class WhatsAppError extends DomainError {
  constructor(message: string, options?: { cause?: unknown }) {
    super("whatsapp.failed", message, options);
  }
}
