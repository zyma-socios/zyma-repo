import { describe, expect, it } from "vitest";
import {
  clinicDaysBetween,
  clinicGreeting,
  formatClinicDate,
  formatClinicDateTime,
  formatClinicDayMonth,
  formatClinicDayMonthTime,
  formatClinicDayMonthYearTime,
  formatClinicLongDate,
  formatClinicLongDayMonthYear,
  formatClinicRelative,
  formatClinicShortDay,
  formatClinicShortDayDe,
  formatClinicShortDayTime,
  formatClinicTime,
} from "./clinic-date";
import {
  zonedDayRangeAt,
  zonedMonthRange,
  zonedNextMonthStart,
  zonedWeekRange,
} from "./sao-paulo";

/**
 * B9 — a Vercel roda em UTC; data/janela no fuso do PROCESSO sai 3h deslocada.
 * Estes helpers fixam America/Sao_Paulo, então o resultado INDEPENDE do TZ do
 * processo (rode com TZ=UTC, o ambiente real, e passa igual).
 *   2026-07-24T00:30Z = qui 23/07 21:30 BRT · 01:00Z = 22:00 · 02:00:45Z = 23:00:45
 *   2026-07-23T12:00Z = qui 23/07 09:00 BRT
 */
const AT_2130 = new Date("2026-07-24T00:30:00Z");
const AT_2200 = new Date("2026-07-24T01:00:00Z");
const AT_2300 = new Date("2026-07-24T02:00:45Z");
const AT_0900 = new Date("2026-07-23T12:00:00Z");

describe("clinicGreeting — saudação pela hora da clínica (B9)", () => {
  it("22h BRT → Boa noite (servidor UTC leria 01h → Bom dia)", () => {
    expect(clinicGreeting(AT_2200)).toBe("Boa noite");
  });
  it("21h BRT → Boa noite, apesar de 00h em UTC", () => {
    expect(clinicGreeting(new Date("2026-07-24T00:00:00Z"))).toBe("Boa noite");
  });
  it("09h BRT → Bom dia", () => {
    expect(clinicGreeting(AT_0900)).toBe("Bom dia");
  });
});

describe("formatClinic* — carimbos no fuso da clínica (B9)", () => {
  it("PDF às 23h BRT carimba 23/07, não 24/07 (UTC)", () => {
    expect(formatClinicDate(AT_2300)).toBe("23/07/2026");
    expect(formatClinicTime(AT_2300)).toBe("23:00");
  });
  it("carimbo de assinatura inclui segundos, no fuso da clínica", () => {
    expect(formatClinicDateTime(AT_2300)).toBe("23/07/2026 23:00:45");
  });
  it("rótulo longo do Início", () => {
    expect(formatClinicLongDate(AT_2130)).toBe("quinta-feira, 23 de julho");
  });
});

describe("formatClinic* — formatos das telas reproduzem o date-fns (B9 Passada 2a)", () => {
  it("dia/mês e variações com hora, no fuso da clínica", () => {
    expect(formatClinicDayMonth(AT_2130)).toBe("23 de julho");
    expect(formatClinicDayMonthTime(AT_2130)).toBe("23 de julho · 21:30");
    expect(formatClinicDayMonthYearTime(AT_2130)).toBe("23 de julho de 2026 · 21:30");
  });
  it("formatos curtos (abreviação de mês sem ponto, como o date-fns)", () => {
    expect(formatClinicShortDay(AT_2130)).toBe("23 jul");
    expect(formatClinicShortDayTime(AT_2130)).toBe("23 jul, 21:30");
    expect(formatClinicShortDayDe(AT_2130)).toBe("23 de jul");
  });
});

describe("formatClinicRelative — tempo decorrido nos cards de suporte (4.2)", () => {
  const min = 60_000;
  const hora = 60 * min;

  it("abaixo de um minuto é 'agora mesmo' (inclusive com relógio adiantado)", () => {
    expect(formatClinicRelative(AT_2130, new Date(AT_2130.getTime() + 30_000))).toBe(
      "agora mesmo",
    );
    // Mensagem "do futuro": o relógio de quem escreveu estava adiantado. Dizer
    // "em 3 s" sobre algo que já está na tela seria pior do que arredondar.
    expect(formatClinicRelative(AT_2130, new Date(AT_2130.getTime() - 3_000))).toBe(
      "agora mesmo",
    );
  });

  it("minutos e horas, sempre para baixo (59 min não vira 1 h)", () => {
    expect(formatClinicRelative(AT_2130, new Date(AT_2130.getTime() + 5 * min))).toBe(
      "há 5 min",
    );
    expect(formatClinicRelative(AT_2130, new Date(AT_2130.getTime() + 59 * min))).toBe(
      "há 59 min",
    );
    expect(formatClinicRelative(AT_2130, new Date(AT_2130.getTime() + 3 * hora))).toBe(
      "há 3 h",
    );
  });

  /*
   * O caso que justifica `clinicDaysBetween` em vez de dividir por 86.400.000:
   * 23:50 de 23/07 BRT (= 02:50Z de 24/07) e 00:10 de 24/07 BRT (= 03:10Z)
   * distam 20 MINUTOS e mesmo assim são dias civis diferentes.
   */
  const AS_2350_DE_23 = new Date("2026-07-24T02:50:00Z");
  const AS_0010_DE_24 = new Date("2026-07-24T03:10:00Z");

  it("20 minutos antes da meia-noite ainda é 'há 20 min', não 'ontem'", () => {
    expect(formatClinicRelative(AS_2350_DE_23, AS_0010_DE_24)).toBe("há 20 min");
  });

  it("passadas 24 h, a virada de dia é a da CLÍNICA (B9)", () => {
    // 24 h e 5 min depois → 23:55 BRT de 24/07: um dia civil de distância.
    expect(
      formatClinicRelative(
        AS_2350_DE_23,
        new Date(AS_2350_DE_23.getTime() + 24 * hora + 5 * min),
      ),
    ).toBe("ontem");
    // 25 h depois → 00:50 BRT de 25/07: já são DOIS dias civis, apesar de pouco
    // mais de um dia de relógio. É o calendário que a pessoa lê, não o relógio.
    expect(
      formatClinicRelative(AS_2350_DE_23, new Date(AS_2350_DE_23.getTime() + 25 * hora)),
    ).toBe("há 2 dias");
    expect(
      formatClinicRelative(AT_2130, new Date(AT_2130.getTime() + 4 * 24 * hora)),
    ).toBe("há 4 dias");
  });

  it("passada a semana volta a ser data absoluta — 'há 34 dias' não diz nada", () => {
    expect(
      formatClinicRelative(AT_2130, new Date(AT_2130.getTime() + 34 * 24 * hora)),
    ).toBe("23 jul");
  });
});

describe("zonedDayRangeAt — janela 'consultas de hoje' (B9)", () => {
  it("consulta 21:30 BRT cai no dia civil de 23/07, não 24/07", () => {
    const { start, end } = zonedDayRangeAt(AT_2130);
    expect(start.toISOString()).toBe("2026-07-23T03:00:00.000Z"); // 23/07 00:00 BRT
    expect(end.toISOString()).toBe("2026-07-24T03:00:00.000Z"); // 24/07 00:00 BRT (excl.)
    expect(AT_2130 >= start && AT_2130 < end).toBe(true);
  });
  it("cobre o dia civil brasileiro inteiro: 00:00 e 23:59 BRT entram", () => {
    const { start, end } = zonedDayRangeAt(new Date("2026-07-23T03:00:00Z"));
    expect(new Date("2026-07-23T03:00:00Z") >= start).toBe(true); // 00:00 BRT
    expect(new Date("2026-07-24T02:59:00Z") < end).toBe(true); // 23:59 BRT
  });
});

describe("zonedWeekRange — semana civil da clínica (B9)", () => {
  it("semana de qui 23/07 vai de seg 20/07 a seg 27/07 00:00 BRT", () => {
    const { start, end } = zonedWeekRange(AT_2130);
    expect(start.toISOString()).toBe("2026-07-20T03:00:00.000Z");
    expect(end.toISOString()).toBe("2026-07-27T03:00:00.000Z");
  });
  it("weekStartsOn 0 (domingo) → 19/07", () => {
    expect(zonedWeekRange(AT_2130, 0).start.toISOString()).toBe("2026-07-19T03:00:00.000Z");
  });
});

describe("zonedMonthRange — mês civil da clínica (B9)", () => {
  it("julho/2026: 01/07 00:00 BRT a 31/07 23:59:59.999 BRT", () => {
    const { start, end } = zonedMonthRange(2026, 7);
    expect(start.toISOString()).toBe("2026-07-01T03:00:00.000Z");
    expect(end.toISOString()).toBe("2026-08-01T02:59:59.999Z");
  });
  it("rollover: mês 0 = dezembro/2025, mês 13 = janeiro/2027", () => {
    expect(zonedMonthRange(2026, 0).start.toISOString()).toBe("2025-12-01T03:00:00.000Z");
    expect(zonedMonthRange(2026, 13).start.toISOString()).toBe("2027-01-01T03:00:00.000Z");
  });
  it("fronteira de ano: dezembro fecha em 01/01 00:00 BRT", () => {
    expect(zonedMonthRange(2026, 12).end.toISOString()).toBe("2027-01-01T02:59:59.999Z");
  });
});

describe("clinicDaysBetween — dias civis da clínica (B9)", () => {
  it("22h BRT × 09h BRT do dia seguinte = 1 dia (UTC diria 0)", () => {
    const hoje22 = new Date("2026-07-24T01:00:00Z"); // 23/07 22:00 BRT
    const amanha09 = new Date("2026-07-24T12:00:00Z"); // 24/07 09:00 BRT
    expect(clinicDaysBetween(amanha09, hoje22)).toBe(1);
  });
  it("mesmo dia civil BRT → 0, mesmo cruzando a meia-noite UTC", () => {
    const a = new Date("2026-07-24T00:30:00Z"); // 23/07 21:30 BRT
    const b = new Date("2026-07-24T02:59:00Z"); // 23/07 23:59 BRT
    expect(clinicDaysBetween(b, a)).toBe(0);
  });
});

/**
 * O "QUANDO A FRANQUIA DE IA VOLTA" (D78 do sprint 3 da SPEC-PRE-PENTEST).
 *
 * O contador de uso (`UsageCounter`) é chaveado pelo MÊS NO FUSO DO NEGÓCIO, e
 * não pelo mês UTC. Então o dia que a tela promete ao médico é o primeiro do mês
 * seguinte NA CLÍNICA — e os dois divergem por três horas em cada virada de mês.
 *
 * ☠️ A mutação que estes casos reprovam: trocar `zonedNextMonthStart` por
 * aritmética no fuso do processo (`new Date(Date.UTC(y, m + 1, 1))` ou um
 * `setMonth`). Rodando com TZ=UTC — o ambiente da Vercel — o caso das 23h de
 * 31/08 anunciaria OUTUBRO, um mês inteiro errado, por uma noite a cada mês.
 */
describe("zonedNextMonthStart + formatClinicLongDayMonthYear (D78)", () => {
  it("no meio do mês: aponta para o dia 1 do mês seguinte, por extenso", () => {
    const meioDeAgosto = new Date("2026-08-17T15:00:00Z");
    expect(formatClinicLongDayMonthYear(zonedNextMonthStart(meioDeAgosto))).toBe(
      "1º de setembro de 2026",
    );
  });

  /** ☠️ 01:00Z de 01/09 ainda é 31/08 22:00 na clínica — o mês NÃO virou. */
  it("22h BRT do último dia do mês: continua apontando para o mês seguinte", () => {
    const ultimaNoiteDeAgosto = new Date("2026-09-01T01:00:00Z");
    expect(formatClinicLongDayMonthYear(zonedNextMonthStart(ultimaNoiteDeAgosto))).toBe(
      "1º de setembro de 2026",
    );
  });

  /** ⚠️ E às 00:30 BRT de 01/09 a franquia JÁ voltou: o próximo é outubro. */
  it("depois da virada na clínica, aponta para o mês seguinte a esse", () => {
    const madrugadaDeSetembro = new Date("2026-09-01T03:30:00Z");
    expect(formatClinicLongDayMonthYear(zonedNextMonthStart(madrugadaDeSetembro))).toBe(
      "1º de outubro de 2026",
    );
  });

  it("dezembro rola o ANO", () => {
    const natal = new Date("2026-12-25T15:00:00Z");
    expect(formatClinicLongDayMonthYear(zonedNextMonthStart(natal))).toBe(
      "1º de janeiro de 2027",
    );
  });

  /**
   * ⚠️ O ordinal é do dia 1 e SÓ dele. Em pt-BR ninguém escreve "2º de setembro",
   * então o "º" é condicional — uma implementação que o grudasse em todo dia
   * passaria em todos os casos acima e morreria aqui.
   */
  it("não inventa ordinal em dia que não é o primeiro", () => {
    const dia23 = new Date("2026-07-23T15:00:00Z");
    expect(formatClinicLongDayMonthYear(dia23)).toBe("23 de julho de 2026");
  });
});
