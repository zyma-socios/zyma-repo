import { describe, expect, it } from "vitest";
import {
  CLINIC_TIMEZONE,
  formatZoned,
  fromZonedWallClock,
  toZonedParts,
  zoneOffsetMs,
  zonedDayRange,
  zonedDayRangeAt,
} from "./sao-paulo";

/**
 * Todas as asserções abaixo são feitas em UTC absoluto (`toISOString`) ou em
 * partes de parede explícitas — nunca em `toString()`/`getHours()`, que
 * dependem do fuso do processo. É o que faz a suíte dar o MESMO resultado
 * rodando com TZ=UTC (Vercel) e TZ=America/Sao_Paulo (máquina do médico).
 */

describe("zoneOffsetMs", () => {
  it("São Paulo é -03:00 desde o fim do horário de verão", () => {
    expect(zoneOffsetMs(new Date("2026-07-23T12:00:00Z"))).toBe(-3 * 60 * 60 * 1000);
    expect(zoneOffsetMs(new Date("2026-01-15T12:00:00Z"))).toBe(-3 * 60 * 60 * 1000);
  });

  it("respeita o horário de verão histórico (-02:00 em dez/2018)", () => {
    expect(zoneOffsetMs(new Date("2018-12-15T12:00:00Z"))).toBe(-2 * 60 * 60 * 1000);
  });
});

describe("fromZonedWallClock — parede local → instante UTC", () => {
  it("09:00 em São Paulo é 12:00Z", () => {
    expect(fromZonedWallClock("2026-07-23", "09:00")?.toISOString()).toBe(
      "2026-07-23T12:00:00.000Z",
    );
  });

  it("meia-noite local não é meia-noite UTC", () => {
    expect(fromZonedWallClock("2026-07-23", "00:00")?.toISOString()).toBe(
      "2026-07-23T03:00:00.000Z",
    );
  });

  it("vira o dia em UTC quando a hora local passa das 21h", () => {
    expect(fromZonedWallClock("2026-07-23", "22:30")?.toISOString()).toBe(
      "2026-07-24T01:30:00.000Z",
    );
  });

  it("converte corretamente sob horário de verão histórico", () => {
    // Dez/2018: offset -02:00, então 09:00 local = 11:00Z (e não 12:00Z).
    expect(fromZonedWallClock("2018-12-15", "09:00")?.toISOString()).toBe(
      "2018-12-15T11:00:00.000Z",
    );
  });

  it("devolve null para data que não existe", () => {
    expect(fromZonedWallClock("2026-02-30", "09:00")).toBeNull();
    expect(fromZonedWallClock("2026-13-01", "09:00")).toBeNull();
  });

  it("devolve null para hora pulada pela virada do horário de verão", () => {
    // Em 04/11/2018 o relógio saltou de 00:00 para 01:00 — 00:30 não existiu.
    expect(fromZonedWallClock("2018-11-04", "00:30")).toBeNull();
  });

  it("devolve null para formato fora do contrato (o LLM não dita formato)", () => {
    expect(fromZonedWallClock("23/07/2026", "09:00")).toBeNull();
    expect(fromZonedWallClock("2026-07-23", "9:00")).toBeNull();
    expect(fromZonedWallClock("2026-07-23", "25:00")).toBeNull();
  });
});

describe("toZonedParts — instante UTC → parede local", () => {
  it("desloca as 3 horas e preserva a data local", () => {
    const parts = toZonedParts(new Date("2026-07-23T12:00:00Z"));
    expect(parts.date).toBe("2026-07-23");
    expect(parts.time).toBe("09:00");
    expect(parts.hour).toBe(9);
  });

  it("volta um dia quando o instante UTC é de madrugada", () => {
    const parts = toZonedParts(new Date("2026-07-23T02:00:00Z"));
    expect(parts.date).toBe("2026-07-22");
    expect(parts.time).toBe("23:00");
  });

  it("meia-noite local é 00:00 e nunca 24:00", () => {
    expect(toZonedParts(new Date("2026-07-23T03:00:00Z")).time).toBe("00:00");
  });

  it("weekday usa o calendário local — 23/07/2026 é quinta", () => {
    expect(toZonedParts(new Date("2026-07-23T12:00:00Z")).weekday).toBe(4);
  });

  it("é o inverso exato de fromZonedWallClock", () => {
    for (const time of ["00:00", "07:30", "12:00", "18:45", "23:59"]) {
      const instant = fromZonedWallClock("2026-07-23", time);
      expect(instant).not.toBeNull();
      expect(toZonedParts(instant!).time).toBe(time);
    }
  });
});

describe("formatZoned — o que o paciente lê na mensagem", () => {
  it("formata em dd/mm/aaaa hh:mm no fuso da clínica", () => {
    expect(formatZoned(new Date("2026-07-23T12:00:00Z"))).toBe("23/07/2026 09:00");
  });
});

describe("zonedDayRange — janela de busca da agenda", () => {
  it("cobre exatamente o dia local em instantes UTC", () => {
    const range = zonedDayRange("2026-07-23");
    expect(range?.start.toISOString()).toBe("2026-07-23T03:00:00.000Z");
    expect(range?.end.toISOString()).toBe("2026-07-24T03:00:00.000Z");
  });

  it("devolve null para data inexistente", () => {
    expect(zonedDayRange("2026-02-30")).toBeNull();
  });
});

/**
 * Janela "HOJE" dos KPIs do Início (Caixa de hoje / Faltas hoje). O caso que
 * importa é o do processo em UTC (Vercel): um instante que já é "amanhã" em UTC
 * mas ainda é "hoje" no relógio da clínica precisa cair no dia CIVIL da clínica,
 * não no de UTC — foi exatamente o deslize do B9. Asserção em UTC absoluto.
 */
describe("zonedDayRangeAt — janela 'hoje' dos KPIs do Início", () => {
  it("22h em São Paulo (já 01h UTC do dia seguinte) ainda é o dia da clínica", () => {
    // 2026-08-04 22:30 em São Paulo = 2026-08-05 01:30Z.
    const instant = new Date("2026-08-05T01:30:00.000Z");
    const range = zonedDayRangeAt(instant);
    // O dia da CLÍNICA é 04/08 — janela [04/08 00:00 local, 05/08 00:00 local).
    expect(range.start.toISOString()).toBe("2026-08-04T03:00:00.000Z");
    expect(range.end.toISOString()).toBe("2026-08-05T03:00:00.000Z");
    // E o instante cai dentro da janela (gte start, lt end) — o lançamento/falta
    // das 22h30 conta em "hoje", não escorrega para amanhã.
    expect(instant >= range.start && instant < range.end).toBe(true);
  });
});

describe("CLINIC_TIMEZONE", () => {
  it("é o fuso do Brasil onde estão os design partners", () => {
    expect(CLINIC_TIMEZONE).toBe("America/Sao_Paulo");
  });
});
