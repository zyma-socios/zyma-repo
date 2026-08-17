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

/**
 * "1º de setembro de 2026" — data longa POR EXTENSO com o ano.
 *
 * Existe para o "quando volta" da franquia de IA (D78), que cai sempre no dia 1
 * do mês seguinte. Em pt-BR só o dia 1 é ordinal ("1º de setembro"); do 2 em
 * diante é cardinal ("2 de setembro"), e é por isso que o "º" é condicional em
 * vez de fixo — grudá-lo em todo dia produziria "2º de setembro", que ninguém
 * escreve.
 *
 * Difere do `formatClinicDayMonth` ("23 de julho") por levar o ANO: a frase é
 * uma promessa de data futura, e "1º de janeiro" sem ano vira ambíguo na virada
 * de dezembro, que é exatamente quando ela mais aparece.
 */
export function formatClinicLongDayMonthYear(instant: Date): string {
  const p = clinicWallParts(instant);
  return `${p.day === "1" ? "1º" : p.day} de ${p.monthLong} de ${p.year}`;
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
 * "agora mesmo" · "há 5 min" · "há 3 h" · "ontem" · "há 4 dias" · "23 jul".
 *
 * Tempo decorrido para a lista de chamados do suporte (SPEC-WEB-SITE 4.2), que
 * pede tempo RELATIVO nos cards: numa fila de conversas, "há 5 min" responde a
 * pergunta real (isto está andando?) melhor do que uma data absoluta.
 *
 * Duas decisões que este helper carrega:
 *
 * • **`now` é PARÂMETRO, não `Date.now()` escondido.** É o que torna a função
 *   pura — e testável sem congelar o relógio do processo.
 * • **A virada do dia usa `clinicDaysBetween`, não uma divisão por 86.400.000.**
 *   "ontem" é uma afirmação sobre o CALENDÁRIO da clínica: 23:50 de ontem e
 *   00:10 de hoje distam 20 minutos e mesmo assim são dias diferentes. Dividir a
 *   diferença em milissegundos diria "há 0 dias" — e no servidor da Vercel (UTC)
 *   ainda erraria a virada por 3 horas (B9).
 *
 * Passada uma semana, o relativo perde a utilidade ("há 34 dias" não diz nada) e
 * a função devolve a data curta.
 */
export function formatClinicRelative(instant: Date, now: Date): string {
  const segundos = Math.floor((now.getTime() - instant.getTime()) / 1000);
  // Futuro (relógio do cliente adiantado, ou mensagem gravada no mesmo tick):
  // "em 3 s" seria mentira sobre uma mensagem que já existe.
  if (segundos < 60) return "agora mesmo";

  const minutos = Math.floor(segundos / 60);
  if (minutos < 60) return `há ${minutos} min`;

  const horas = Math.floor(minutos / 60);
  if (horas < 24) return `há ${horas} h`;

  const dias = clinicDaysBetween(now, instant);
  if (dias <= 1) return "ontem";
  if (dias < 7) return `há ${dias} dias`;
  return formatClinicShortDay(instant);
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
