import { log } from "@/lib/observability";
import { rateLimit } from "@/lib/rate-limit";
import {
  CSP_REPORT_MAX_BYTES,
  CspReportDeduper,
  dedupeKey,
  isExtensionNoise,
  parseCspReport,
} from "@/lib/csp-report";

/**
 * Destino do `report-uri` da CSP (report-only, B39 → follow-up).
 *
 * Pública por natureza: o navegador posta a violação SEM sessão (é a resposta a
 * uma página que o próprio browser bloqueou). Por isso a rota está fora do guard
 * de sessão (`proxy.ts`) e se protege sozinha — rate limit por IP + teto de
 * corpo, senão vira vetor de flood.
 *
 * NUNCA manda para o Sentry: report de CSP é volumoso e estouraria a cota do
 * plano free (o que custaria a captura de erro do app). Loga compacto no
 * servidor, depois de filtrar ruído de extensão e deduplicar.
 */
export const runtime = "nodejs";

// Uma instância por lambda — dedupe best-effort, per-instância (ver o módulo).
const deduper = new CspReportDeduper();

function clientIp(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]?.trim() || "local";
  return headers.get("x-real-ip")?.trim() || "local";
}

export async function POST(request: Request): Promise<Response> {
  /*
   * "read"/fail-open — julgamento próprio: telemetria de segurança, mas de
   * baixíssimo risco. Ao contrário de `share.ts` (também anônimo por IP),
   * aqui não há PHI nem credencial em jogo — o pior caso de um Upstash fora
   * do ar é um pico de log, já contido pelo `CspReportDeduper` e pelo teto de
   * tamanho do corpo logo abaixo. Travar 429 num endpoint que o navegador
   * chama sozinho (sem usuário para "tentar de novo") custaria mais do que
   * vale: silenciaria justamente o sinal de CSP no exato momento em que o
   * Upstash, uma dependência externa, está tendo problema.
   */
  if (
    !(await rateLimit(`csp-report:${clientIp(request.headers)}`, {
      max: 60,
      windowMs: 60_000,
      kind: "read",
    }))
  ) {
    return new Response(null, { status: 429 });
  }

  const raw = await request.text();
  // Teto de tamanho ANTES de parsear: report legítimo é pequeno; acima disso é
  // abuso, e não se gasta CPU parseando JSON gigante de um endpoint anônimo.
  if (raw.length > CSP_REPORT_MAX_BYTES) return new Response(null, { status: 413 });

  let payload: unknown;
  try {
    payload = JSON.parse(raw);
  } catch {
    return new Response(null, { status: 400 });
  }

  const parsed = parseCspReport(payload);
  // Malformado, ou ruído de extensão do usuário: engole quieto (204), não loga.
  if (!parsed) return new Response(null, { status: 204 });
  if (isExtensionNoise(parsed.violation, parsed.sourceFile)) {
    return new Response(null, { status: 204 });
  }

  if (deduper.shouldLog(dedupeKey(parsed.violation), Date.now())) {
    log.csp.info("violação de csp (report-only)", {
      directive: parsed.violation.directive,
      blockedUri: parsed.violation.blockedUri,
    });
  }

  // 204: o navegador não faz nada com o corpo da resposta de um report.
  return new Response(null, { status: 204 });
}
