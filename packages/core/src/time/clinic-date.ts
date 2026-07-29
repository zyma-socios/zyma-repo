import { CLINIC_TIMEZONE, toZonedParts } from "./sao-paulo";

/**
 * Formatação de data/hora NO FUSO DA CLÍNICA (B9). O repo formatava no fuso do
 * PROCESSO — certo no browser em São Paulo, 3h deslocado no servidor da Vercel
 * (UTC). Tudo aqui fixa `timeZone: CLINIC_TIMEZONE` via Intl (sem dependência
 * nova, mesmo motor do sao-paulo.ts).
 */
function clinicParts(instant: Date, opts: Intl.DateTimeFormatOptions): Record<string, string> {
  const out: Record<string, string> = {};
  for (const p of new Intl.DateTimeFormat("pt-BR", {
    timeZone: CLINIC_TIMEZONE,
    hourCycle: "h23",
    ...opts,
  }).formatToParts(instant)) {
    out[p.type] = p.value;
  }
  return out;
}

/** "23/07/2026" — data civil da clínica. */
export function formatClinicDate(instant: Date): string {
  const p = clinicParts(instant, { day: "2-digit", month: "2-digit", year: "numeric" });
  return `${p.day}/${p.month}/${p.year}`;
}

/** "21:30" — hora de parede 24h da clínica. */
export function formatClinicTime(instant: Date): string {
  const p = clinicParts(instant, { hour: "2-digit", minute: "2-digit" });
  return `${p.hour}:${p.minute}`;
}

/** "23/07/2026 21:30:45" — carimbo com segundos (assinatura). */
export function formatClinicDateTime(instant: Date): string {
  const p = clinicParts(instant, {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  return `${p.day}/${p.month}/${p.year} ${p.hour}:${p.minute}:${p.second}`;
}

/** "quinta-feira, 23 de julho" — rótulo longo do cabeçalho do Início. */
export function formatClinicLongDate(instant: Date): string {
  const p = clinicParts(instant, { weekday: "long", day: "numeric", month: "long" });
  return `${p.weekday}, ${p.day} de ${p.month}`;
}

/** Saudação do Início pela hora de parede da clínica (não a do servidor). */
export function clinicGreeting(instant: Date): string {
  const hour = toZonedParts(instant).hour;
  if (hour < 12) return "Bom dia";
  if (hour < 18) return "Boa tarde";
  return "Boa noite";
}
