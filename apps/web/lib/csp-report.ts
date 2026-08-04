/**
 * Coleta de violações de CSP (follow-up do B39).
 *
 * A CSP do apps/web está em `Content-Security-Policy-Report-Only` e, sem
 * `report-uri`, ninguém recebia as violações. Este módulo é a parte PURA e
 * testável do endpoint que passa a recebê-las: parsing do corpo
 * `application/csp-report`, descarte de ruído de extensão, e dedupe.
 *
 * O endpoint NÃO manda nada para o Sentry: relatório de CSP é volumoso e
 * estouraria a cota do plano free — o que custaria a captura de erro do app.
 */

/** Corpo de um report legítimo é pequeno (< ~2KB). Acima disto é abuso/flood. */
export const CSP_REPORT_MAX_BYTES = 8_192;

/**
 * Esquemas de extensão de navegador (e `about:`): a violação vem de um add-on
 * do usuário, não do app. É a MAIOR parte do volume — descartada antes de logar.
 */
const EXTENSION_SCHEMES = [
  "chrome-extension:",
  "moz-extension:",
  "safari-extension:",
  "safari-web-extension:",
  "webkit-masked-url:", // Safari mascara o source-file de extensão assim.
  "about:",
];

export interface CspViolation {
  directive: string;
  blockedUri: string;
}

/**
 * Extrai (diretiva, blocked-uri, source-file) de um corpo `application/csp-report`.
 * Formato: `{ "csp-report": { "effective-directive"|"violated-directive",
 * "blocked-uri", "source-file", ... } }`. Devolve `null` se não der para ler.
 */
export function parseCspReport(
  payload: unknown,
): { violation: CspViolation; sourceFile: string } | null {
  if (!payload || typeof payload !== "object") return null;
  const report = (payload as Record<string, unknown>)["csp-report"];
  if (!report || typeof report !== "object") return null;
  const r = report as Record<string, unknown>;
  const directive = String(r["effective-directive"] ?? r["violated-directive"] ?? "").trim();
  if (!directive) return null;
  const blockedUri = String(r["blocked-uri"] ?? "").trim();
  const sourceFile = String(r["source-file"] ?? "").trim();
  return { violation: { directive, blockedUri }, sourceFile };
}

/** É ruído de extensão do navegador? (blocked-uri OU source-file de extensão). */
export function isExtensionNoise(v: CspViolation, sourceFile = ""): boolean {
  return [v.blockedUri, sourceFile].some((u) =>
    EXTENSION_SCHEMES.some((scheme) => u.startsWith(scheme)),
  );
}

/**
 * Origem (esquema+host) de uma blocked-uri. Keyword do CSP (`inline`, `eval`,
 * `self`, `data`) ou string sem `://` volta intacta. Normalizar aqui é o que
 * evita que `https://x.com/a?b=1` e `https://x.com/c?d=2` contem como duas
 * violações distintas — e é o que mantém o log (e a chave de dedupe) sem PII.
 */
export function blockedOrigin(blockedUri: string): string {
  if (!blockedUri || !blockedUri.includes("://")) return blockedUri;
  try {
    const u = new URL(blockedUri);
    return `${u.protocol}//${u.host}`;
  } catch {
    return blockedUri.split("/").slice(0, 3).join("/");
  }
}

/** Chave de dedupe: diretiva + ORIGEM bloqueada (path/query variam e inflam). */
export function dedupeKey(v: CspViolation): string {
  return `${v.directive}|${blockedOrigin(v.blockedUri)}`;
}

/**
 * Dedupe em memória, por instância — best-effort para não escrever a mesma
 * violação mil vezes no log. `shouldLog` devolve `true` só na PRIMEIRA vez de
 * cada chave dentro da janela. Per-instância em serverless (mesma dívida
 * conhecida do rate-limit em Map); para redução de ruído de log é suficiente.
 */
export class CspReportDeduper {
  private readonly seen = new Map<string, number>();
  constructor(
    private readonly windowMs = 3_600_000,
    private readonly maxKeys = 2_000,
  ) {}

  shouldLog(key: string, nowMs: number): boolean {
    const last = this.seen.get(key);
    if (last !== undefined && nowMs - last < this.windowMs) return false;
    if (this.seen.size >= this.maxKeys) {
      for (const [k, t] of this.seen) if (nowMs - t >= this.windowMs) this.seen.delete(k);
      if (this.seen.size >= this.maxKeys) this.seen.clear(); // backstop contra crescimento sem fim
    }
    this.seen.set(key, nowMs);
    return true;
  }
}
