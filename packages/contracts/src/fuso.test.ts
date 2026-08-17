import { afterAll, beforeAll, describe, expect, it } from "vitest";

/**
 * B352 — O MÊS DA FRANQUIA NO FUSO CERTO (SPEC-PRE-PENTEST sprint 2,
 * critérios 4 e 5).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ POR QUE ESTE ARQUIVO FORÇA O `TZ`, E POR QUE ELE CONFERE QUE FORÇOU
 *
 * O critério 4 é explícito: *"teste com `TZ=UTC` no processo e instante fixo
 * `2026-09-01T01:00:00Z`, afirmando `usagePeriod() === "2026-08"`. ⚠️ Sem
 * forçar o `TZ` o teste passa na máquina de quem desenvolve e não prova nada —
 * é assim que o defeito chegou até aqui."*
 *
 * Isso não é paranoia: a máquina de quem desenvolve está em São Paulo, e sob
 * São Paulo o código DEFEITUOSO acertava. O defeito só aparecia na Vercel, que
 * roda em UTC. Um teste escrito sem forçar o fuso teria ficado verde nos dois
 * mundos — cobertura de aparência, que é o que deixou o B352 vivo.
 *
 * ⚠️ `TZ` está declarado no `globalEnv` do `turbo.json` POR CAUSA DESTE ARQUIVO.
 * Não é burocracia de lint: se o fuso do processo muda o resultado da suíte — e
 * aqui muda, de propósito —, o cache do turbo precisa ser chaveado nele. Sem a
 * declaração, um `turbo test` poderia servir o resultado cacheado de OUTRO fuso
 * e devolver verde sem ter rodado nada.
 *
 * ⚠️ MAS FORÇAR NÃO BASTA: `process.env.TZ` em tempo de execução só funciona
 * porque o Node relê a variável a cada operação de `Date` (conferido no v24
 * desta máquina). Se um dia isso deixar de valer — outro runtime, outra versão,
 * um pool de worker que congela o fuso na inicialização —, a atribuição viraria
 * um no-op SILENCIOSO e este arquivo passaria a testar São Paulo contra São
 * Paulo, achando que testa UTC.
 *
 * Por isso a primeira asserção de cada bloco é uma **sonda do ambiente**: ela
 * afirma que o `Date` cru realmente enxerga o fuso que pedimos. Sonda vermelha =
 * o teste não vale, e você fica sabendo — em vez de receber um verde que não
 * significa nada.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * A MUTAÇÃO, MEDIDA (17/08/2026) — e o caso que ficou VERDE é o mais eloquente
 *
 * Devolvendo `usagePeriod` para `getFullYear()`/`getMonth()`, **6 dos 11 casos
 * reprovam**. Os 5 que continuam verdes dizem por quê:
 *
 *   • as duas SONDAS DO AMBIENTE — elas afirmam sobre o `Date` cru, não sobre o
 *     código sob teste. Ficar verde na mutação é o comportamento correto delas;
 *   • "depois da meia-noite de São Paulo" — 03h30 UTC é 1º de setembro nos dois
 *     fusos, então não distingue nada nesta borda. Fica porque é o espelho que
 *     impede a função de simplesmente devolver "o mês anterior" sempre;
 *   • ☠️ **`TZ=America/Sao_Paulo devolve o mesmo período` FICA VERDE COM O
 *     DEFEITO DE PÉ** — e é a prova executada de por que este bug sobreviveu.
 *     Sob São Paulo, o código quebrado acertava. Quem escrevesse o teste sem
 *     forçar o fuso teria visto verde e ido embora.
 */

/** 31/08/2026 às 22h em São Paulo. Já é 1º de setembro em UTC. */
const VIRADA = new Date("2026-09-01T01:00:00.000Z");

/** 01/09/2026 às 00h30 em São Paulo (03h30 UTC) — o outro lado da mesma borda. */
const DEPOIS_DA_VIRADA = new Date("2026-09-01T03:30:00.000Z");

const TZ_ORIGINAL = process.env.TZ;

function comFuso(tz: string): void {
  process.env.TZ = tz;
}

afterAll(() => {
  // Deixar o processo com o fuso trocado contaminaria os outros arquivos da
  // suíte, e o sintoma apareceria em qualquer teste que tocasse data.
  if (TZ_ORIGINAL === undefined) delete process.env.TZ;
  else process.env.TZ = TZ_ORIGINAL;
});

/* ═══ Critério 4 — a franquia debita do mês CORRENTE ═══════════════════════ */

describe("B352 — usagePeriod sob TZ=UTC (o fuso da Vercel)", () => {
  beforeAll(() => comFuso("UTC"));

  it("SONDA DO AMBIENTE: o `Date` cru realmente enxerga UTC", () => {
    /*
     * Se esta asserção falhar, NADA neste bloco vale — o `process.env.TZ` não
     * pegou e estaríamos medindo o fuso da máquina. É a diferença entre um
     * teste que prova e um teste que combina com o resultado.
     */
    expect(VIRADA.getMonth() + 1).toBe(9);
    expect(VIRADA.getFullYear()).toBe(2026);
  });

  it("☠️ uma consulta às 22h do último dia debita a franquia do mês CORRENTE", async () => {
    const { usagePeriod } = await import("./billing");

    // O código antigo devolvia "2026-09" aqui — a clínica perdia uma consulta
    // de um mês que ainda nem tinha começado.
    expect(usagePeriod(VIRADA)).toBe("2026-08");
  });

  it("depois da meia-noite de São Paulo, aí sim vira o mês", async () => {
    const { usagePeriod } = await import("./billing");

    // O espelho do caso acima: sem ele, `usagePeriod` poderia estar simplesmente
    // devolvendo "o mês anterior" e passaria no teste de cima por acidente.
    expect(usagePeriod(DEPOIS_DA_VIRADA)).toBe("2026-09");
  });

  it("o dia e o mês do fuso do negócio concordam na mesma borda", async () => {
    const { mesNoFusoDoNegocio, diaNoFusoDoNegocio } = await import("./fuso");

    expect(diaNoFusoDoNegocio(VIRADA)).toBe("2026-08-31");
    expect(mesNoFusoDoNegocio(VIRADA)).toBe("2026-08");
    expect(diaNoFusoDoNegocio(DEPOIS_DA_VIRADA)).toBe("2026-09-01");
  });
});

/* ═══ A resposta NÃO pode depender do fuso do processo ═════════════════════ */

describe("B352 — o fuso do processo não muda a resposta", () => {
  /**
   * ⚠️ ESTE BLOCO É O QUE MATA A CLASSE DO DEFEITO, não só a instância.
   *
   * O B352 não era "o mês estava errado" — era "o mês dependia de onde o código
   * rodava". Um conserto que trocasse `getMonth()` por outra leitura local
   * continuaria passando no bloco de cima se a máquina estivesse em UTC. O que
   * prova a correção é a resposta ser a MESMA nos quatro fusos, inclusive nos
   * dois que ficam do outro lado da linha internacional da data.
   */
  const FUSOS = [
    "UTC",
    "America/Sao_Paulo",
    "Asia/Tokyo", // +09 — já é dia 1º há horas
    "Pacific/Honolulu", // −10 — ainda é dia 31 de manhã
  ];

  for (const tz of FUSOS) {
    it(`TZ=${tz} devolve o mesmo período`, async () => {
      comFuso(tz);
      const { usagePeriod } = await import("./billing");

      expect(usagePeriod(VIRADA)).toBe("2026-08");
      expect(usagePeriod(DEPOIS_DA_VIRADA)).toBe("2026-09");
    });
  }

  it("SONDA: os fusos escolhidos realmente discordam entre si no `Date` cru", () => {
    /*
     * A prova de que a lista acima não é decorativa. Se todos os fusos
     * concordassem no `Date` cru, o bloco inteiro estaria medindo nada — e é
     * exatamente esse "nada" que se disfarça de cobertura.
     */
    comFuso("Asia/Tokyo");
    const emToquio = VIRADA.getDate();
    comFuso("Pacific/Honolulu");
    const emHonolulu = VIRADA.getDate();

    expect(emToquio).not.toBe(emHonolulu);
  });
});

/* ═══ Critério 5 — numerador e denominador respondem ao MESMO mês ══════════ */

describe("B352 — a régua do mês é uma só", () => {
  beforeAll(() => comFuso("UTC"));

  it("`usagePeriod` e `mesNoFusoDoNegocio` nunca divergem", async () => {
    const { usagePeriod } = await import("./billing");
    const { mesNoFusoDoNegocio } = await import("./fuso");

    /*
     * O descasamento do B227 nasceu de duas réguas para a mesma pergunta. Esta
     * trava existe para que `usagePeriod` não volte a ter aritmética própria:
     * ela delega, e delegar é o que se afirma aqui.
     *
     * Varre a borda inteira, hora a hora, em vez de um instante só — é a faixa
     * das 21h à meia-noite que o B352 nomeia.
     */
    for (let h = 0; h < 6; h += 1) {
      const instante = new Date(Date.UTC(2026, 8, 1, h, 0, 0));
      expect(usagePeriod(instante)).toBe(mesNoFusoDoNegocio(instante));
    }
  });

  it("a faixa das 21h à meia-noite de São Paulo fica toda no mês corrente", async () => {
    const { usagePeriod } = await import("./billing");

    // 31/08 21h, 22h e 23h em São Paulo = 1º/09 00h, 01h e 02h em UTC.
    for (const horaUtc of [0, 1, 2]) {
      const instante = new Date(Date.UTC(2026, 8, 1, horaUtc, 0, 0));
      expect(usagePeriod(instante)).toBe("2026-08");
    }
    /*
     * A borda de cima, escrita pelo HELPER e não com `Date.UTC(..., 3)`.
     *
     * ⚠️ A primeira versão desta linha somava a hora 3 à mão — e a trava
     * `scripts/check-fuso.mjs` a pegou, com razão: era exatamente a forma do
     * `saoPauloMonthStartUtc` antigo, dentro do teste que existe para provar
     * que aquela forma acabou. Teste que reintroduz o padrão que ele condena é
     * como o padrão volta.
     */
    const { inicioDoMesNoFusoDoNegocio } = await import("./fuso");
    expect(usagePeriod(inicioDoMesNoFusoDoNegocio(2026, 9))).toBe("2026-09");
  });
});
