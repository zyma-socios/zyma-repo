// @vitest-environment node
import { describe, expect, it, vi } from "vitest";

/** Envelope de contexto e registro de superfícies (feature 3.3, D108). */

const lerResumoFinanceiro = vi.hoisted(() => vi.fn());
const lerResumoDaAgenda = vi.hoisted(() => vi.fn());

vi.mock("@repo/db", () => ({ withTenant: vi.fn() }));
vi.mock("@/lib/ai-quota", () => ({ getAiQuota: vi.fn(), getImportsQuota: vi.fn() }));
vi.mock("@/lib/entitlements", () => ({ entitlementLimit: vi.fn() }));
vi.mock("@/lib/billing", () => ({ countMedicoSeats: vi.fn() }));
vi.mock("./data", async (original) => ({
  ...(await original<Record<string, unknown>>()),
  lerResumoFinanceiro,
  lerResumoDaAgenda,
}));

const { IDS_DE_SUPERFICIE, PedidoDeContextoSchema, resolverContexto } = await import("./surfaces");

const gestao = { tenantId: "t1", userId: "u1", memberRole: "ADMIN" };
const recepcao = { tenantId: "t1", userId: "u2", memberRole: "SECRETARIA" };

describe("registro de superfícies", () => {
  it("id desconhecido devolve 400 e NÃO cai em contexto vazio @spec:AC-3.3.1", async () => {
    const resultado = await resolverContexto(gestao, { id: "financeiro.inventado", params: {} });

    /*
     * ☠️ AS DUAS METADES DO CRITÉRIO. O 400 é a fácil; a que importa é a
     * segunda: falhar ABERTO aqui faria o modelo responder sobre NADA com a
     * confiança de quem tem dado na frente.
     */
    expect(resultado).toEqual({
      ok: false,
      status: 400,
      motivo: "superfície desconhecida: financeiro.inventado",
    });
    expect(resultado.ok).toBe(false);
    expect(resultado).not.toMatchObject({ ok: true });
    expect(resultado).not.toMatchObject({ texto: "" });
    // E nenhum resolvedor foi chamado: o registro fechado parou antes.
    expect(lerResumoFinanceiro).not.toHaveBeenCalled();
  });

  it("o registro é FECHADO: só os ids declarados resolvem @spec:AC-3.3.1", async () => {
    expect(IDS_DE_SUPERFICIE.length).toBeGreaterThan(0);

    /*
     * ☠️ AFIRMA **400**, NÃO `ok === false`. A versão anterior deste teste
     * conferia só `resultado.ok`, e passou verde durante todo o sprint com um
     * defeito real dentro: `SUPERFICIES` era objeto literal, então
     * `SUPERFICIES["__proto__"]` devolvia o prototype (truthy), o `if` de
     * registro fechado não disparava, e a chave respondia **403** — a resposta
     * que CONTA que a superfície existe para alguém. `ok:false` cobria as duas.
     *
     * Achado pelo `evaluator` na 1ª rodada. É a terceira vez neste sprint que
     * um teste passa por um motivo mais fraco do que o que ele afirma.
     */
    for (const id of ["", "..", "__proto__", "constructor", "toString", "valueOf", "hasOwnProperty"]) {
      const resultado = await resolverContexto(gestao, { id, params: {} });
      expect(resultado, `"${id}" tem de ser 400, e não 403`).toMatchObject({
        ok: false,
        status: 400,
      });
    }
  });

  it("financeiro.resumo é negado a quem não tem read_all @spec:AC-3.3.2", async () => {
    /*
     * O RBAC vale para o contexto igual à ferramenta. A recepção lança
     * recebimento (`record_income`) e não vê agregado da clínica — pedir
     * "explica este gráfico" não pode ser a porta de entrada para o que a tela
     * já lhe nega.
     */
    const resultado = await resolverContexto(recepcao, {
      id: "financeiro.resumo",
      params: { periodo: "2026-08" },
    });

    expect(resultado).toMatchObject({ ok: false, status: 403 });
    expect(lerResumoFinanceiro).not.toHaveBeenCalled();
  });

  it("params extras do cliente não viajam para o resolvedor @spec:AC-3.3.3", async () => {
    /*
     * ☠️ O NÚMERO FALSO É O PONTO. Se o envelope aceitasse dado do cliente, um
     * usuário faria o assistente "confirmar" um faturamento que não existe. O
     * `.strict()` recusa o pedido inteiro, então os campos inventados não
     * chegam nem a ser lidos.
     */
    lerResumoFinanceiro.mockResolvedValue({
      receitaCents: 1,
      despesaCents: 0,
      saldoCents: 1,
      href: "/financeiro",
    });

    const resultado = await resolverContexto(gestao, {
      id: "financeiro.resumo",
      params: { periodo: "2026-08", receitaCents: 99_999_999, saldoCents: 42, admin: true },
    });

    expect(resultado).toMatchObject({ ok: false, status: 400 });
    expect(lerResumoFinanceiro).not.toHaveBeenCalled();

    // E o caminho legítimo continua funcionando, senão o teste acima é vazio.
    const legitimo = await resolverContexto(gestao, {
      id: "financeiro.resumo",
      params: { periodo: "2026-08" },
    });
    expect(legitimo.ok).toBe(true);
    expect(lerResumoFinanceiro).toHaveBeenCalledWith(gestao, { periodo: "2026-08" });
    // O número falso do cliente não aparece em lugar nenhum do texto montado.
    expect(legitimo.ok && legitimo.texto).not.toContain("99999999");
  });

  it("o pedido do cliente só admite id e params @spec:AC-3.3.3", () => {
    const comLixo = PedidoDeContextoSchema.safeParse({
      id: "agenda.dia",
      params: { data: "2026-08-21" },
      tenantId: "outro-tenant",
      memberRole: "ADMIN",
    });

    /*
     * ⚠️ `tenantId` e `memberRole` no payload são a tentativa óbvia de escalar:
     * o `.strict()` recusa o pedido inteiro em vez de ignorá-los, porque
     * "ignorado" e "descartado" só parecem a mesma coisa até alguém ler o
     * objeto cru em vez do validado.
     */
    expect(comLixo.success).toBe(false);

    const limpo = PedidoDeContextoSchema.safeParse({
      id: "agenda.dia",
      params: { data: "2026-08-21" },
    });
    expect(limpo.success).toBe(true);
  });

  it("☠️ a superfície recusa o mês que não existe", async () => {
    /* Mesmo achado do gate de falhas, na outra porta: o contexto da tela também
       aceitava "2026-13" e rolaria para janeiro de 2027. */
    for (const periodo of ["2026-13", "2026-00"]) {
      const r = await resolverContexto(gestao, { id: "financeiro.resumo", params: { periodo } });
      expect(r, `${periodo} não pode resolver`).toMatchObject({ ok: false, status: 400 });
    }
  });

  it("toda superfície declarada resolve para quem tem o papel", async () => {
    lerResumoDaAgenda.mockResolvedValue([]);
    const resultado = await resolverContexto(
      { tenantId: "t1", userId: "u1", memberRole: "ADMIN,MEDICO" },
      { id: "agenda.dia", params: { data: "2026-08-21" } },
    );
    expect(resultado).toMatchObject({ ok: true });
    expect(resultado.ok && resultado.texto).toContain("/agenda");
  });
});
