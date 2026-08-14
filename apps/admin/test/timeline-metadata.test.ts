import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * ✅ TRAVA — O QUE DO `metadata` DA TRILHA CHEGA À TELA (Sprint 10, 10.2 · B95).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * O DEFEITO QUE ESTE ARQUIVO IMPEDE DE VOLTAR
 *
 * A primeira versão de `readClientTimeline` fazia `...metadata` e mandava o
 * objeto inteiro da trilha para o navegador — o B95. As outras duas fontes
 * enumeravam campo a campo; só a trilha abria. A correção foi o
 * `CAMPOS_POR_ACAO`, um allowlist por ação, mais um teto no único campo de
 * texto livre que chega à tela.
 *
 * ⚠️ Nenhuma das duas defesas tinha teste. A rerodada do gate
 * `testar-sistema:features` (14/08/2026) trocou o allowlist por
 * `Object.keys(metadata)` — ou seja, reintroduziu o B95 inteiro — e a suíte do
 * `apps/admin` seguiu **972 verdes**. O teto de prosa, idem.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * POR QUE ISSO É MAIS QUE ARRUMAÇÃO
 *
 * O `metadata` é o lugar do painel onde os sprints vão acrescentando chave — o
 * `caseRef` entrou assim, o `etapa` também. "Vai tudo" significa que a PRÓXIMA
 * chave nasce visível na tela sem ninguém decidir que ela deve ser, inclusive
 * se for texto livre digitado por um admin, ou identificador de terceiro. Numa
 * aba append-only, o que aparece uma vez aparece para sempre.
 */

interface LinhaTrilha {
  id: string;
  action: string;
  metadata: Record<string, unknown> | null;
  createdAt: Date;
  adminUserId: string;
  targetTenantId: string;
}

const h = vi.hoisted(() => ({ trilha: [] as LinhaTrilha[] }));

vi.mock("server-only", () => ({}));

vi.mock("@repo/db", () => ({
  prisma: {
    adminAuditLog: {
      findMany: async ({ where, take }: { where: { targetTenantId: string }; take: number }) =>
        h.trilha
          .filter((l) => l.targetTenantId === where.targetTenantId)
          .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
          .slice(0, take),
    },
    subscriptionEvent: { findMany: async () => [] },
    planChangeIntent: { findMany: async () => [] },
  },
}));

const { readClientTimeline } = await import("@/lib/business-data-access");

const TENANT = "org_abc123";

function trilha(metadata: Record<string, unknown>, action = "tenant.suspended"): LinhaTrilha {
  return {
    id: "log_1",
    action,
    metadata,
    createdAt: new Date("2026-08-12T13:30:00.000Z"),
    adminUserId: "adm_1",
    targetTenantId: TENANT,
  };
}

const dadosDaPrimeira = async () => {
  const pagina = await readClientTimeline({ tenantId: TENANT });
  return pagina.eventos[0]!.dados;
};

beforeEach(() => {
  h.trilha = [];
});

describe("o `metadata` da trilha passa por allowlist, e não por espalhamento", () => {
  /**
   * ☠️ Mata a mutação `const permitidos = Object.keys(metadata)` — o B95 de
   * volta.
   *
   * A chave inventada aqui é deliberadamente parecida com o que um sprint
   * futuro acrescentaria sem pensar: um identificador de terceiro e uma nota
   * interna. Nenhuma das duas foi decidida como visível.
   */
  it("chave que ninguém decidiu mostrar NÃO chega à tela", async () => {
    h.trilha.push(
      trilha({
        reason: "INADIMPLENCIA",
        caseRef: "CH-2026-0810",
        stripeCustomerId: "cus_SEGREDO",
        notaInterna: "cliente reclamou por telefone, ver gravação",
      }),
    );

    const dados = await dadosDaPrimeira();

    expect(dados.stripeCustomerId, "chave nova vazou para a tela sem ninguém decidir").toBeUndefined();
    expect(dados.notaInterna).toBeUndefined();
  });

  it("e as chaves que a ação declara continuam chegando", async () => {
    h.trilha.push(
      trilha({ reason: "INADIMPLENCIA", caseRef: "CH-2026-0810", cobrancaPausada: true }),
    );

    const dados = await dadosDaPrimeira();

    expect(dados.reason).toBe("INADIMPLENCIA");
    expect(dados.caseRef).toBe("CH-2026-0810");
    expect(dados.cobrancaPausada).toBe(true);
  });

  /**
   * O allowlist é POR AÇÃO, e não global: o `reason` de uma exceção de
   * capacidade é prosa longa que alguém quer ler; o `newValue` só faz sentido
   * ali. Uma ação sem entrada no mapa não mostra campo nenhum — nasce fechada.
   */
  it("o allowlist é por AÇÃO: campo de uma não vaza pela outra", async () => {
    h.trilha.push(trilha({ key: "maxDoctors", newValue: 9 }, "tenant.reactivated"));

    const dados = await dadosDaPrimeira();

    expect(dados.key).toBeUndefined();
    expect(dados.newValue).toBeUndefined();
  });

  it("ação sem entrada no mapa não mostra campo nenhum, só quem agiu", async () => {
    h.trilha.push(trilha({ qualquerCoisa: 1 }, "support.assigned"));

    const dados = await dadosDaPrimeira();

    expect(Object.keys(dados)).toEqual(["adminUserId"]);
  });
});

describe("o único campo de texto livre tem teto", () => {
  /**
   * ☠️ Mata a mutação que remove o `slice(0, TETO_DE_PROSA)`.
   *
   * O `reason` da exceção de capacidade é o exemplo vivo: até 500 caracteres
   * digitados por um admin, sem a trava de formato que o `caseRef` ganhou. Ele
   * CONTINUA aparecendo — é a justificativa da exceção e é o que alguém quer
   * ler — mas com teto, e o reticências avisa que foi cortado.
   */
  it("prosa longa é cortada e o corte é VISÍVEL", async () => {
    const longa = "a".repeat(500);
    h.trilha.push(trilha({ key: "maxDoctors", newValue: 9, reason: longa }, "entitlement.overridden"));

    const dados = await dadosDaPrimeira();
    const texto = dados.reason as string;

    expect(texto.length).toBeLessThan(longa.length);
    expect(texto.endsWith("…"), "cortou sem avisar que cortou").toBe(true);
  });

  it("prosa curta passa intacta, sem reticências inventada", async () => {
    h.trilha.push(
      trilha({ key: "maxDoctors", newValue: 9, reason: "acordo comercial" }, "entitlement.overridden"),
    );

    expect((await dadosDaPrimeira()).reason).toBe("acordo comercial");
  });

  /** O teto é de CARACTERE, não de tipo: número declarado não vira string. */
  it("valor que não é texto atravessa sem ser mexido", async () => {
    h.trilha.push(trilha({ key: "maxDoctors", newValue: 9 }, "entitlement.overridden"));

    expect((await dadosDaPrimeira()).newValue).toBe(9);
  });
});
