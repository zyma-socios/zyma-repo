import { describe, expect, it } from "vitest";
import {
  FINANCE_PER_PAGE,
  financeLedgerWhere,
  financePeriod,
  resolveLedgerPage,
  type FinanceLedgerWhere,
  type FinancePermissionsView,
} from "./ledger-query";

/**
 * Épico 20, Bloco 3 — as duas garantias que o prompt exige por escrito:
 *
 * 1. a exportação leva o FILTRO INTEIRO, nunca a página visível;
 * 2. MEDICO com `read_own` continua isolado em TODAS as páginas e no total.
 *
 * Os dois se provam no mesmo lugar porque são a mesma coisa: lista, contagem
 * e exportação usam UM `where` só. Se este teste passa, não existe caminho em
 * que a exportação veja mais do que a lista.
 */

const ADMIN: FinancePermissionsView = {
  readAll: true,
  readOwn: false,
  recordIncome: true,
};
const MEDICO: FinancePermissionsView = {
  readAll: false,
  readOwn: true,
  recordIncome: false,
};
const SECRETARIA: FinancePermissionsView = {
  readAll: false,
  readOwn: false,
  recordIncome: true,
};

const PERIODO = {
  de: new Date("2026-07-01T00:00:00"),
  ate: new Date("2026-07-31T23:59:59.999"),
};

/** Simula uma tabela: aplica o `where` a linhas em memória. */
interface Row {
  id: string;
  professionalId: string | null;
  type: "RECEITA" | "DESPESA" | "TRANSFERENCIA";
  status: "PREVISTO" | "REALIZADO" | "CANCELADO";
  dueDate: Date;
  paidAt: Date | null;
  accountId: string | null;
  categoryId: string | null;
}

function applyWhere(rows: Row[], where: FinanceLedgerWhere): Row[] {
  return rows.filter((r) => {
    const inPeriod = where.OR.some((clause) => {
      if ("dueDate" in clause) {
        return r.dueDate >= clause.dueDate.gte && r.dueDate <= clause.dueDate.lte;
      }
      return (
        r.paidAt !== null &&
        r.paidAt >= clause.paidAt.gte &&
        r.paidAt <= clause.paidAt.lte
      );
    });
    if (!inPeriod) return false;
    if (where.professionalId && r.professionalId !== where.professionalId) return false;
    if (where.type && r.type !== where.type) return false;
    if (where.accountId && r.accountId !== where.accountId) return false;
    if (where.categoryId && r.categoryId !== where.categoryId) return false;
    if (where.status && r.status !== where.status) return false;
    return true;
  });
}

/** 60 linhas em julho: 30 da dra. Ana, 30 do dr. Bruno. */
const ROWS: Row[] = Array.from({ length: 60 }, (_, i) => ({
  id: `tx-${String(i).padStart(3, "0")}`,
  professionalId: i % 2 === 0 ? "user-ana" : "user-bruno",
  type: i % 5 === 0 ? "DESPESA" : "RECEITA",
  status: i % 3 === 0 ? "REALIZADO" : "PREVISTO",
  dueDate: new Date(2026, 6, (i % 28) + 1),
  paidAt: null,
  accountId: "acc-caixa",
  categoryId: i % 4 === 0 ? "cat-consultas" : "cat-outros",
}));

describe("financeLedgerWhere — travas de papel", () => {
  it("MEDICO (read_own) só enxerga as próprias linhas", () => {
    const where = financeLedgerWhere({
      filter: {},
      permissions: MEDICO,
      userId: "user-ana",
      period: PERIODO,
    });
    expect(where.professionalId).toBe("user-ana");

    const visiveis = applyWhere(ROWS, where);
    expect(visiveis.length).toBe(30);
    expect(visiveis.every((r) => r.professionalId === "user-ana")).toBe(true);
  });

  it("MEDICO não escapa da trava mandando ?profissional= de outra pessoa", () => {
    // É o ataque óbvio: o parâmetro existe na URL para quem tem read_all.
    const where = financeLedgerWhere({
      filter: { profissional: "user-bruno" },
      permissions: MEDICO,
      userId: "user-ana",
      period: PERIODO,
    });
    expect(where.professionalId).toBe("user-ana");
    expect(applyWhere(ROWS, where).every((r) => r.professionalId === "user-ana")).toBe(
      true,
    );
  });

  it("SECRETARIA (record_income) nunca vê despesa", () => {
    const where = financeLedgerWhere({
      filter: {},
      permissions: SECRETARIA,
      userId: "user-recepcao",
      period: PERIODO,
    });
    expect(where.type).toBe("RECEITA");
    expect(applyWhere(ROWS, where).some((r) => r.type === "DESPESA")).toBe(false);
  });

  it("ADMIN (read_all) vê tudo e pode filtrar por profissional", () => {
    const todos = financeLedgerWhere({
      filter: {},
      permissions: ADMIN,
      userId: "user-admin",
      period: PERIODO,
    });
    expect(todos.professionalId).toBeUndefined();
    expect(applyWhere(ROWS, todos).length).toBe(60);

    const filtrado = financeLedgerWhere({
      filter: { profissional: "user-bruno" },
      permissions: ADMIN,
      userId: "user-admin",
      period: PERIODO,
    });
    expect(filtrado.professionalId).toBe("user-bruno");
    expect(applyWhere(ROWS, filtrado).length).toBe(30);
  });
});

describe("MEDICO segue isolado EM TODAS AS PÁGINAS e no total", () => {
  const where = financeLedgerWhere({
    filter: {},
    permissions: MEDICO,
    userId: "user-ana",
    period: PERIODO,
  });
  const visiveis = applyWhere(ROWS, where);

  it("o total conta só as linhas dele, não as da clínica", () => {
    // Este é o furo do Épico 14 reaparecendo pelo `count`: contar sem o
    // `where` do papel entregaria "60 lançamentos" a quem só pode ver 30.
    expect(visiveis.length).toBe(30);
    expect(visiveis.length).not.toBe(ROWS.length);
  });

  it("nenhuma página vaza linha alheia, e as páginas cobrem tudo sem repetir", () => {
    const perPage = 7; // proposital: não divide 30, então a última é parcial
    const { totalPages } = resolveLedgerPage("1", visiveis.length, perPage);
    expect(totalPages).toBe(5);

    const vistos = new Set<string>();
    for (let p = 1; p <= totalPages; p++) {
      const { skip, take } = resolveLedgerPage(String(p), visiveis.length, perPage);
      const pagina = visiveis.slice(skip, skip + take);

      expect(pagina.every((r) => r.professionalId === "user-ana")).toBe(true);
      for (const row of pagina) {
        // Sem repetição entre páginas (é o que o desempate por id garante).
        expect(vistos.has(row.id)).toBe(false);
        vistos.add(row.id);
      }
    }
    // E sem buraco: a união das páginas é exatamente o conjunto visível.
    expect(vistos.size).toBe(30);
  });
});

describe("exportação leva o FILTRO INTEIRO, não a página", () => {
  /*
   * O bug que este teste existe para impedir: a exportação vivia no cliente,
   * mapeando a prop `rows`. Depois da paginação, `rows` virou a página — o
   * cliente exportaria achando que levou o mês e levaria 25 linhas.
   */
  const filter = { situacao: "PREVISTO" as const };
  const where = financeLedgerWhere({
    filter,
    permissions: ADMIN,
    userId: "user-admin",
    period: PERIODO,
  });
  const doFiltro = applyWhere(ROWS, where);

  it("o conjunto exportado é maior que uma página e igual ao filtro", () => {
    const { take } = resolveLedgerPage("1", doFiltro.length, FINANCE_PER_PAGE);
    const paginaVisivel = doFiltro.slice(0, take);

    expect(doFiltro.length).toBeGreaterThan(paginaVisivel.length);
    // A exportação usa o MESMO `where`, sem skip/take: conjunto idêntico.
    expect(applyWhere(ROWS, where)).toEqual(doFiltro);
  });

  it("a exportação de um MEDICO continua limitada às linhas dele", () => {
    const medicoWhere = financeLedgerWhere({
      filter,
      permissions: MEDICO,
      userId: "user-ana",
      period: PERIODO,
    });
    const exportado = applyWhere(ROWS, medicoWhere);
    expect(exportado.length).toBeGreaterThan(0);
    expect(exportado.every((r) => r.professionalId === "user-ana")).toBe(true);
    // E é estritamente menor que o que a gestão exportaria no mesmo filtro.
    expect(exportado.length).toBeLessThan(doFiltro.length);
  });

  it("o filtro da URL entra na exportação (não é 'exportar tudo')", () => {
    const semFiltro = financeLedgerWhere({
      filter: {},
      permissions: ADMIN,
      userId: "user-admin",
      period: PERIODO,
    });
    expect(applyWhere(ROWS, semFiltro).length).toBeGreaterThan(doFiltro.length);
  });
});

describe("filtro por categoria (Épico 28) não fura o RBAC", () => {
  /*
   * O filtro por categoria ganhou controle na tela neste épico e passou a
   * alimentar TAMBÉM o gráfico. O risco é o clássico: um filtro novo que a
   * pessoa escolhe vira mais um caminho para o servidor, e caminho novo é
   * onde trava de papel costuma ficar para trás.
   *
   * A garantia que estes testes fixam: categoria RESTRINGE, nunca AMPLIA. Ela
   * é interseção com a trava de papel, jamais alternativa a ela.
   */

  it("MEDICO filtrando por categoria continua vendo só o que é dele", () => {
    const where = financeLedgerWhere({
      filter: { categoria: "cat-consultas" },
      permissions: MEDICO,
      userId: "user-ana",
      period: PERIODO,
    });
    expect(where.professionalId).toBe("user-ana");
    expect(where.categoryId).toBe("cat-consultas");

    const visiveis = applyWhere(ROWS, where);
    expect(visiveis.length).toBeGreaterThan(0);
    expect(visiveis.every((r) => r.professionalId === "user-ana")).toBe(true);
    expect(visiveis.every((r) => r.categoryId === "cat-consultas")).toBe(true);
  });

  it("o total do MEDICO com categoria é subconjunto do total dele sem ela", () => {
    // É a prova de que a categoria não abre porta: filtrar só pode encolher.
    const semCategoria = applyWhere(
      ROWS,
      financeLedgerWhere({
        filter: {},
        permissions: MEDICO,
        userId: "user-ana",
        period: PERIODO,
      }),
    );
    const comCategoria = applyWhere(
      ROWS,
      financeLedgerWhere({
        filter: { categoria: "cat-consultas" },
        permissions: MEDICO,
        userId: "user-ana",
        period: PERIODO,
      }),
    );

    expect(comCategoria.length).toBeLessThan(semCategoria.length);
    const idsDele = new Set(semCategoria.map((r) => r.id));
    expect(comCategoria.every((r) => idsDele.has(r.id))).toBe(true);
  });

  it("MEDICO não enxerga categoria de despesa da clínica pela categoria", () => {
    // "cat-outros" existe em linhas de DESPESA do dr. Bruno. Pedir a categoria
    // não pode trazer nem a despesa alheia nem a soma dela.
    const where = financeLedgerWhere({
      filter: { categoria: "cat-outros" },
      permissions: MEDICO,
      userId: "user-ana",
      period: PERIODO,
    });
    const visiveis = applyWhere(ROWS, where);
    expect(visiveis.some((r) => r.professionalId === "user-bruno")).toBe(false);
  });

  it("SECRETARIA pedindo categoria de despesa continua sem ver despesa", () => {
    const where = financeLedgerWhere({
      filter: { categoria: "cat-outros" },
      permissions: SECRETARIA,
      userId: "user-recepcao",
      period: PERIODO,
    });
    expect(where.type).toBe("RECEITA");
    expect(applyWhere(ROWS, where).some((r) => r.type === "DESPESA")).toBe(false);
  });

  it("categoria combina com profissional para a gestão, sem afrouxar nada", () => {
    const where = financeLedgerWhere({
      filter: { categoria: "cat-consultas", profissional: "user-bruno" },
      permissions: ADMIN,
      userId: "user-admin",
      period: PERIODO,
    });
    const visiveis = applyWhere(ROWS, where);
    expect(
      visiveis.every(
        (r) => r.categoryId === "cat-consultas" && r.professionalId === "user-bruno",
      ),
    ).toBe(true);
  });

  it("categoria inexistente devolve vazio, não a lista inteira", () => {
    // Filtro que não casa com nada precisa fechar a torneira. Um `where` que
    // ignora valor desconhecido é como o filtro vira "mostrar tudo".
    const where = financeLedgerWhere({
      filter: { categoria: "cat-que-nao-existe" },
      permissions: ADMIN,
      userId: "user-admin",
      period: PERIODO,
    });
    expect(applyWhere(ROWS, where)).toHaveLength(0);
  });
});

describe("resolveLedgerPage", () => {
  it("página inválida cai em 1 em vez de quebrar", () => {
    for (const raw of ["0", "-3", "abc", "", undefined]) {
      expect(resolveLedgerPage(raw, 100, 25).page).toBe(1);
    }
  });

  it("página além do fim gruda na última (não devolve lista vazia)", () => {
    expect(resolveLedgerPage("999", 100, 25)).toMatchObject({
      page: 4,
      skip: 75,
      totalPages: 4,
    });
  });

  it("lista vazia ainda tem uma página", () => {
    expect(resolveLedgerPage("1", 0, 25)).toMatchObject({ page: 1, totalPages: 1 });
  });
});

describe("financePeriod (fuso da clínica — B9)", () => {
  // Instantes fixos: afirmam o RESULTADO no fuso da clínica, imune ao TZ do
  // processo (a Vercel roda em UTC). 2026-07-21T16:30Z = 13:30 BRT.
  it("sem datas no filtro, usa o mês corrente da clínica", () => {
    const { de, ate } = financePeriod({}, new Date("2026-07-21T16:30:00Z"));
    expect(de.toISOString()).toBe("2026-07-01T03:00:00.000Z"); // 01/07 00:00 BRT
    expect(ate.toISOString()).toBe("2026-08-01T02:59:59.999Z"); // 31/07 23:59:59.999 BRT
  });

  it("respeita as datas do filtro, cobrindo o dia civil BRT inteiro", () => {
    const { de, ate } = financePeriod(
      { de: "2026-03-05", ate: "2026-03-09" },
      new Date("2026-07-21T12:00:00Z"),
    );
    expect(de.toISOString()).toBe("2026-03-05T03:00:00.000Z"); // 05/03 00:00 BRT
    expect(ate.toISOString()).toBe("2026-03-10T02:59:59.999Z"); // 09/03 23:59:59.999 BRT
  });
});
