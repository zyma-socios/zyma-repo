/**
 * Horário local da clínica ↔ instante UTC.
 *
 * O repositório inteiro construía datas no fuso **do processo** — no browser do
 * médico em São Paulo isso "funciona", mas o sweeper e o worker rodam na Vercel
 * em UTC, onde o mesmo código desloca 3 horas. Como o paciente escreve "quinta
 * de manhã" pensando no relógio dele, todo o fluxo de remarcação depende de uma
 * conversão explícita.
 *
 * Sem dependência nova: `Intl.DateTimeFormat` já resolve o offset de qualquer
 * IANA time zone, inclusive histórico (o Brasil teve horário de verão até 2019,
 * então datas antigas não são -03:00 fixo).
 *
 * Regra do fluxo: o LLM **nunca** devolve `Date` nem offset — devolve parede
 * (`"2026-07-23"` + `"09:00"`) e a conversão acontece aqui, determinística.
 */

/** Fuso da clínica. Vira coluna em `Clinic` quando houver clínica fora de -03. */
export const CLINIC_TIMEZONE = "America/Sao_Paulo";

export interface ZonedDateTimeParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  /** Data de parede em ISO curto, ex.: "2026-07-23". */
  date: string;
  /** Hora de parede 24h, ex.: "09:00". */
  time: string;
  /** 0 = domingo … 6 = sábado, no calendário local. */
  weekday: number;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^\d{2}:\d{2}$/;

function formatterFor(timeZone: string): Intl.DateTimeFormat {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    // h23 evita o "24:00" que hour12:false produz em alguns runtimes.
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function wallClockOf(instant: Date, timeZone: string) {
  const parts = formatterFor(timeZone).formatToParts(instant);
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((part) => part.type === type)?.value ?? "0");

  return {
    year: get("year"),
    month: get("month"),
    day: get("day"),
    hour: get("hour"),
    minute: get("minute"),
    second: get("second"),
  };
}

const pad = (value: number, size = 2) => String(value).padStart(size, "0");

/**
 * Offset do fuso **naquele instante**, em ms (negativo a oeste de Greenwich).
 * São Paulo hoje = -10.800.000; em 2018, sob horário de verão, -7.200.000.
 */
export function zoneOffsetMs(instant: Date, timeZone: string = CLINIC_TIMEZONE): number {
  const wall = wallClockOf(instant, timeZone);
  const asIfUtc = Date.UTC(wall.year, wall.month - 1, wall.day, wall.hour, wall.minute, wall.second);
  // Zera os ms do instante: só o offset interessa, e ele nunca tem fração de segundo.
  return asIfUtc - Math.floor(instant.getTime() / 1000) * 1000;
}

/** Instante UTC → partes de parede no fuso da clínica. */
export function toZonedParts(
  instant: Date,
  timeZone: string = CLINIC_TIMEZONE,
): ZonedDateTimeParts {
  const wall = wallClockOf(instant, timeZone);
  const date = `${wall.year}-${pad(wall.month)}-${pad(wall.day)}`;
  const time = `${pad(wall.hour)}:${pad(wall.minute)}`;

  return {
    year: wall.year,
    month: wall.month,
    day: wall.day,
    hour: wall.hour,
    minute: wall.minute,
    date,
    time,
    weekday: new Date(Date.UTC(wall.year, wall.month - 1, wall.day)).getUTCDay(),
  };
}

/**
 * Parede no fuso da clínica → instante UTC. `null` quando a data/hora não
 * existe de fato ("2026-02-30", ou uma hora pulada por horário de verão).
 *
 * Duas passadas: a primeira estima o offset pela data ingênua, a segunda
 * corrige usando o offset do instante já aproximado — é o que faz a conversão
 * ficar certa nas bordas de transição de fuso.
 */
export function fromZonedWallClock(
  date: string,
  time: string,
  timeZone: string = CLINIC_TIMEZONE,
): Date | null {
  if (!DATE_RE.test(date) || !TIME_RE.test(time)) return null;

  const [year, month, day] = date.split("-").map(Number) as [number, number, number];
  const [hour, minute] = time.split(":").map(Number) as [number, number];

  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  if (hour > 23 || minute > 59) return null;

  const naive = Date.UTC(year, month - 1, day, hour, minute, 0);
  let instant = naive - zoneOffsetMs(new Date(naive), timeZone);
  instant = naive - zoneOffsetMs(new Date(instant), timeZone);

  const result = new Date(instant);

  // Round-trip: se a parede reconstruída difere da pedida, a data não existe
  // (30 de fevereiro) ou a hora foi pulada pelo fuso. Melhor null que mentira.
  const parts = toZonedParts(result, timeZone);
  if (parts.date !== date || parts.time !== time) return null;

  return result;
}

/** Ex.: "23/07/2026 09:00" — formato para a mensagem ao paciente. */
export function formatZoned(instant: Date, timeZone: string = CLINIC_TIMEZONE): string {
  const parts = toZonedParts(instant, timeZone);
  return `${pad(parts.day)}/${pad(parts.month)}/${parts.year} ${parts.time}`;
}

/**
 * Janela UTC que cobre um dia de calendário local — o intervalo que a query de
 * disponibilidade usa para buscar os compromissos daquele dia.
 */
export function zonedDayRange(
  date: string,
  timeZone: string = CLINIC_TIMEZONE,
): { start: Date; end: Date } | null {
  const start = fromZonedWallClock(date, "00:00", timeZone);
  if (!start) return null;

  // +24h em instante e não em parede: o dia local pode ter 23h ou 25h.
  const nextDay = toZonedParts(new Date(start.getTime() + 36 * 60 * 60 * 1000), timeZone);
  const end = fromZonedWallClock(nextDay.date, "00:00", timeZone);
  if (!end) return null;

  return { start, end };
}

/**
 * Janela UTC de UM dia civil da clínica a partir de um INSTANTE (não string).
 * Sibling do zonedDayRange para o caso "o dia de agora": a data vem de
 * toZonedParts(instant), sempre válida — nunca null.
 */
export function zonedDayRangeAt(
  instant: Date,
  timeZone: string = CLINIC_TIMEZONE,
): { start: Date; end: Date } {
  const range = zonedDayRange(toZonedParts(instant, timeZone).date, timeZone);
  if (!range) throw new Error("zonedDayRangeAt: intervalo inesperadamente inválido");
  return range;
}

/**
 * Janela UTC da SEMANA civil da clínica que contém `instant`. `weekStartsOn`:
 * 1 = segunda (padrão do produto), 0 = domingo. `end` é o início do dia seguinte
 * ao último (exclusivo), como no zonedDayRange. Recua/avança em INSTANTE e
 * re-ancora no dia civil — robusto a qualquer transição de fuso.
 */
export function zonedWeekRange(
  instant: Date,
  weekStartsOn: 0 | 1 = 1,
  timeZone: string = CLINIC_TIMEZONE,
): { start: Date; end: Date } {
  const today = toZonedParts(instant, timeZone);
  const todayStart = zonedDayRangeAt(instant, timeZone).start;
  const back = (today.weekday - weekStartsOn + 7) % 7;
  const startDate = toZonedParts(new Date(todayStart.getTime() - back * 86_400_000), timeZone).date;
  const startRange = zonedDayRange(startDate, timeZone);
  if (!startRange) throw new Error("zonedWeekRange: início inválido");
  const lastDate = toZonedParts(
    new Date(startRange.start.getTime() + 6 * 86_400_000 + 12 * 3_600_000),
    timeZone,
  ).date;
  const lastRange = zonedDayRange(lastDate, timeZone);
  if (!lastRange) throw new Error("zonedWeekRange: fim inválido");
  return { start: startRange.start, end: lastRange.end };
}

/**
 * Instante do PRIMEIRO DIA do mês civil SEGUINTE ao de `instant`, no fuso da
 * clínica. É o "quando volta" da franquia mensal de IA (D78): o `UsageCounter`
 * é chaveado por `usagePeriod()`, que é o mês no fuso do negócio, então a
 * franquia zera exatamente na virada deste instante — não na meia-noite UTC.
 *
 * Delega a aritmética ao `zonedMonthRange`, que aceita `month = 13` e rola o
 * ano. Nenhuma hora somada à mão: a D77 proíbe, e um `Date.UTC(y, m, 1, 3)`
 * erraria por uma hora em qualquer data sob horário de verão.
 */
export function zonedNextMonthStart(
  instant: Date,
  timeZone: string = CLINIC_TIMEZONE,
): Date {
  const parts = toZonedParts(instant, timeZone);
  return zonedMonthRange(parts.year, parts.month + 1, timeZone).start;
}

/**
 * Janela UTC de UM mês civil da clínica. `month` é 1-based e aceita valores fora
 * de 1..12 (rola o ano) — `zonedMonthRange(2026, 0)` = dezembro/2025,
 * `zonedMonthRange(2026, 13)` = janeiro/2027. `end` é INCLUSIVO (último instante
 * do mês), para casar com o `lte` do ledger financeiro.
 */
export function zonedMonthRange(
  year: number,
  month: number,
  timeZone: string = CLINIC_TIMEZONE,
): { start: Date; end: Date } {
  const y = year + Math.floor((month - 1) / 12);
  const m = ((((month - 1) % 12) + 12) % 12) + 1;
  const start = fromZonedWallClock(`${y}-${pad(m)}-01`, "00:00", timeZone);
  const nextStart = fromZonedWallClock(
    `${m === 12 ? y + 1 : y}-${pad(m === 12 ? 1 : m + 1)}-01`,
    "00:00",
    timeZone,
  );
  if (!start || !nextStart) throw new Error("zonedMonthRange: mês inválido");
  return { start, end: new Date(nextStart.getTime() - 1) };
}
