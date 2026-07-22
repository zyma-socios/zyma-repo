import { scrubContext, scrubError } from "./scrub";

/**
 * Logger estruturado (Épico 24, Bloco 2).
 *
 * Substitui o `console.error` espalhado, que em produção some no vazio: sem
 * nível, sem tenant, sem correlação, e impossível de filtrar. O formato é JSON
 * em produção (para a plataforma indexar) e legível em dev (para o olho
 * humano) — a mesma chamada nos dois.
 *
 * ⚠️ O scrubbing é aplicado AQUI, e não só em quem chama. É a segunda linha
 * de defesa do Bloco 0: se alguém passar `{ paciente }` sem pensar, o logger
 * corta antes de sair do processo. Confiar em quem chama é como o vazamento
 * acontece — não por má-fé, por pressa.
 */

export type LogLevel = "debug" | "info" | "warn" | "error";

const LEVEL_ORDER: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

export interface LogFields {
  tenantId?: string;
  userId?: string;
  requestId?: string;
  [key: string]: unknown;
}

/** Para onde o log vai. Injetável para o teste poder capturar. */
export interface LogSink {
  write(level: LogLevel, line: string, record: Record<string, unknown>): void;
}

const consoleSink: LogSink = {
  write(level, line) {
    // `console` continua sendo o transporte: em Vercel/Node é o stdout que a
    // plataforma coleta. O que muda é o que sai por ele.
    if (level === "error") console.error(line);
    else if (level === "warn") console.warn(line);
    else console.info(line);
  },
};

export interface LoggerOptions {
  /** Prefixo do subsistema: "billing", "webhook:stripe", "scribe". */
  scope: string;
  /** Campos herdados por toda mensagem deste logger. */
  base?: LogFields;
  /** Piso de severidade. Abaixo disso nada sai. */
  minLevel?: LogLevel;
  /** JSON de uma linha (produção) vs. legível (dev). */
  json?: boolean;
  sink?: LogSink;
  /** Injetável para o teste — `Date.now` real por padrão. */
  now?: () => Date;
}

export class Logger {
  private readonly scope: string;
  private readonly base: LogFields;
  private readonly minLevel: number;
  private readonly json: boolean;
  private readonly sink: LogSink;
  private readonly now: () => Date;

  constructor(options: LoggerOptions) {
    this.scope = options.scope;
    this.base = options.base ?? {};
    this.minLevel = LEVEL_ORDER[options.minLevel ?? "info"];
    this.json = options.json ?? process.env.NODE_ENV === "production";
    this.sink = options.sink ?? consoleSink;
    this.now = options.now ?? (() => new Date());
  }

  /**
   * Deriva um logger com campos fixos — o jeito de carregar `tenantId` e
   * `requestId` por um fluxo inteiro sem repetir em cada chamada (e sem
   * esquecer em metade delas, que é o que acontece na prática).
   */
  child(fields: LogFields): Logger {
    return new Logger({
      scope: this.scope,
      base: { ...this.base, ...fields },
      minLevel: levelName(this.minLevel),
      json: this.json,
      sink: this.sink,
      now: this.now,
    });
  }

  debug(message: string, fields?: LogFields): void {
    this.emit("debug", message, fields);
  }
  info(message: string, fields?: LogFields): void {
    this.emit("info", message, fields);
  }
  warn(message: string, fields?: LogFields): void {
    this.emit("warn", message, fields);
  }

  /**
   * Erro com o objeto de exceção reduzido ao que é seguro: nome, mensagem
   * varrida, stack varrido e a causa (uma camada).
   */
  error(message: string, error?: unknown, fields?: LogFields): void {
    this.emit("error", message, fields, error === undefined ? undefined : scrubError(error));
  }

  private emit(
    level: LogLevel,
    message: string,
    fields?: LogFields,
    error?: ReturnType<typeof scrubError>,
  ): void {
    if (LEVEL_ORDER[level] < this.minLevel) return;

    const merged = { ...this.base, ...fields };
    const record: Record<string, unknown> = {
      ts: this.now().toISOString(),
      level,
      scope: this.scope,
      // A MENSAGEM também é varrida. É texto que alguém escreveu à mão, e
      // interpolar `${paciente.name}` numa mensagem é o erro mais fácil
      // deste sistema inteiro.
      msg: scrubContext(message),
      ...(scrubContext(merged) as Record<string, unknown>),
    };
    if (error) record.err = error;

    this.sink.write(level, this.json ? JSON.stringify(record) : humanize(record), record);
  }
}

function levelName(order: number): LogLevel {
  return (Object.keys(LEVEL_ORDER) as LogLevel[]).find((k) => LEVEL_ORDER[k] === order) ?? "info";
}

/** Linha legível para o terminal de dev. */
function humanize(record: Record<string, unknown>): string {
  const { ts, level, scope, msg, err, ...rest } = record;
  const extras = Object.entries(rest)
    .map(([k, v]) => `${k}=${typeof v === "object" ? JSON.stringify(v) : String(v)}`)
    .join(" ");
  const head = `${String(ts).slice(11, 23)} ${String(level).toUpperCase().padEnd(5)} [${scope}] ${msg}`;
  const tail = [extras, err ? `err=${JSON.stringify(err)}` : ""].filter(Boolean).join(" ");
  return tail ? `${head} ${tail}` : head;
}

/** Fábrica — o jeito normal de obter um logger num módulo. */
export function createLogger(scope: string, base?: LogFields): Logger {
  return new Logger({
    scope,
    base,
    minLevel: (process.env.LOG_LEVEL as LogLevel | undefined) ?? "info",
  });
}
