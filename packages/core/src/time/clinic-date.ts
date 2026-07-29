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

export interface ClinicWallParts {
  /** Dia sem zero à esquerda, ex.: "23". */
  day: string;
  /** Mês por extenso, ex.: "julho". */
  monthLong: string;
  /** Mês abreviado SEM ponto, ex.: "jul" (o Intl dá "jul."; date-fns dava "jul"). */
  monthShort: string;
  year: string;
  /** Hora de parede 24h, ex.: "21:30". */
  time: string;
}

/**
 * Partes de parede no fuso da clínica, para compor os formatos variados das
 * telas (as strings dos `formatClinic*` abaixo reproduzem exatamente o que o
 * `date-fns` mostrava — só o fuso muda).
 */
export function clinicWallParts(instant: Date): ClinicWallParts {
  const p = clinicParts(instant, {
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
  const short = clinicParts(instant, { month: "short" });
  return {
    day: p.day ?? "",
    monthLong: p.month ?? "",
    monthShort: (short.month ?? "").replace(/\.$/, ""),
    year: p.year ?? "",
    time: `${p.hour}:${p.minute}`,
  };
}

/** "23 de julho". */
export function formatClinicDayMonth(instant: Date): string {
  const p = clinicWallParts(instant);
  return `${p.day} de ${p.monthLong}`;
}

/** "23 de julho · 21:30". */
export function formatClinicDayMonthTime(instant: Date): string {
  const p = clinicWallParts(instant);
  return `${p.day} de ${p.monthLong} · ${p.time}`;
}

/** "23 de julho de 2026 · 21:30". */
export function formatClinicDayMonthYearTime(instant: Date): string {
  const p = clinicWallParts(instant);
  return `${p.day} de ${p.monthLong} de ${p.year} · ${p.time}`;
}

/** "23 jul". */
export function formatClinicShortDay(instant: Date): string {
  const p = clinicWallParts(instant);
  return `${p.day} ${p.monthShort}`;
}

/** "23 jul, 21:30". */
export function formatClinicShortDayTime(instant: Date): string {
  const p = clinicWallParts(instant);
  return `${p.day} ${p.monthShort}, ${p.time}`;
}

/** "23 de jul". */
export function formatClinicShortDayDe(instant: Date): string {
  const p = clinicWallParts(instant);
  return `${p.day} de ${p.monthShort}`;
}

/**
 * Diferença em dias CIVIS da clínica: `later` − `earlier`. Conta as viradas de
 * meia-noite de Brasília, não as de UTC — perto da meia-noite o `date-fns`
 * `differenceInCalendarDays` no servidor erra por 1.
 */
export function clinicDaysBetween(later: Date, earlier: Date): number {
  const a = toZonedParts(later);
  const b = toZonedParts(earlier);
  return Math.round(
    (Date.UTC(a.year, a.month - 1, a.day) - Date.UTC(b.year, b.month - 1, b.day)) / 86_400_000,
  );
}
