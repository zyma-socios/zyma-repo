import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * 🔥 SABOTAGEM — A LEITURA DO HISTÓRICO DE COBRANÇA FALHANDO (Sprint 14).
 * Gate `testar-sistema:falhas`, 15/08/2026.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * O QUE PODE DAR ERRADO AQUI, E QUAL DELES É INACEITÁVEL
 *
 * A tela responde uma disputa de dinheiro. Os modos de falha, do menos ao mais
 * grave:
 *
 *  1. **Não carregar e dizer que não carregou.** Aceitável — o suporte abre o
 *     Stripe e a conversa continua.
 *  2. **Uma parte falhar e derrubar o resto.** Ruim, e é o que este gate achou:
 *     ver §"a data de início".
 *  3. **Mostrar lista vazia por causa de erro.** INACEITÁVEL. Lista vazia é lida
 *     como "nunca foi cobrado", e o suporte repetiria isso ao cliente.
 *
 * NENHUM banco é tocado.
 */

const h = vi.hoisted(() => ({
  linhas: [] as Record<string, unknown>[],
  /** Sabotagens, uma por dependência da leitura. */
  falhaNoFindMany: null as Error | null,
  falhaNoCount: null as Error | null,
  falhaNoInicioDoRegistro: null as Error | null,
  observabilidade: [] as string[],
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/admin-audit", () => ({ recordAdminAudit: async () => {} }));
vi.mock("@/lib/admin-context", () => ({
  requireAdminContext: async () => ({ adminUserId: "adm_1" }),
}));
vi.mock("@/lib/observability", () => ({
  capturarFalha: async (msg: string) => {
    h.observabilidade.push(msg);
  },
  log: { admin: { info: () => {}, error: () => {} } },
}));

vi.mock("@repo/db", () => ({
  Prisma: {},
  searchTermVariants: (t: string) => [t],
  resolveTenantAdminEmails: async () => ({ emails: [], clinicName: null }),
  recordAdminSupportReply: async () => ({}),
  chargeRegistryStart: async () => {
    if (h.falhaNoInicioDoRegistro) throw h.falhaNoInicioDoRegistro;
    return new Date("2026-08-15T03:00:00Z");
  },
  prisma: {
    tenantCharge: {
      findMany: async () => {
        if (h.falhaNoFindMany) throw h.falhaNoFindMany;
        return h.linhas;
      },
      count: async () => {
        if (h.falhaNoCount) throw h.falhaNoCount;
        return h.linhas.length;
      },
    },
  },
}));

const { readTenantCharges } = await import("@/lib/business-data-access");
const { getTenantCharges } = await import("@/lib/actions/clients");

const TENANT = "org_1";

const linha = (over: Record<string, unknown> = {}) => ({
  id: "tc_1",
  tenantId: TENANT,
  kind: "SUCESSO",
  amountCents: 24_900,
  currency: "brl",
  stripeInvoiceId: "in_agosto",
  stripeChargeId: null,
  periodStart: new Date("2026-08-01T00:00:00Z"),
  periodEnd: new Date("2026-09-01T00:00:00Z"),
  failureCode: null,
  failureMessage: null,
  occurredAt: new Date("2026-08-01T10:00:00Z"),
  createdAt: new Date("2026-08-01T10:00:00Z"),
  ...over,
});

beforeEach(() => {
  h.linhas = [linha()];
  h.falhaNoFindMany = null;
  h.falhaNoCount = null;
  h.falhaNoInicioDoRegistro = null;
  h.observabilidade = [];
});

/* ══════════════════════════════════════════════════════════════════════════
 * O BANCO FORA
 * ══════════════════════════════════════════════════════════════════════════ */

describe("banco fora na leitura das cobranças", () => {
  /**
   * ☠️ O modo de falha 3 do cabeçalho. Se a action engolisse o erro e
   * devolvesse `{ ok: true, data: { grupos: [] } }`, a tela mostraria a frase
   * "Nenhuma cobrança registrada" — e o suporte responderia ao cliente que ele
   * nunca foi cobrado, por causa de um banco fora do ar.
   */
  it("erro na consulta vira `internal`, NUNCA lista vazia com `ok: true`", async () => {
    h.falhaNoFindMany = new Error("connection terminated unexpectedly");

    const r = await getTenantCharges(TENANT);

    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.code).toBe("internal");
    expect(h.observabilidade).toHaveLength(1);
  });

  it("a mensagem ao operador não vaza host nem porta", async () => {
    h.falhaNoFindMany = new Error("connect ECONNREFUSED 10.0.0.4:5432");

    const r = await getTenantCharges(TENANT);

    if (!r.ok) {
      expect(r.error).not.toContain("ECONNREFUSED");
      expect(r.error).not.toContain("5432");
      expect(r.error).toMatch(/histórico de cobrança/i);
    }
  });

  it("a contagem falhando também é falha honesta, não um total inventado", async () => {
    h.falhaNoCount = new Error("statement timeout");

    const r = await getTenantCharges(TENANT);

    expect(r.ok).toBe(false);
  });
});

/* ══════════════════════════════════════════════════════════════════════════
 * ⚠️ A DATA DE INÍCIO — O ACHADO DESTE GATE
 * ══════════════════════════════════════════════════════════════════════════ */

describe("a data de início do registro falhando", () => {
  /**
   * ☠️ ACHADO DO GATE `testar-sistema:falhas` (15/08/2026).
   *
   * `chargeRegistryStart()` lê `_prisma_migrations` — INFRAESTRUTURA. Ela serve
   * a uma frase de rodapé. Antes do conserto, ela vivia dentro do mesmo
   * `Promise.all` das duas leituras que importam, então uma falha nela
   * derrubava o histórico INTEIRO: a tela dizia "não foi possível carregar" e o
   * suporte ia ao Stripe por causa de uma consulta de catálogo.
   *
   * Isso inverte a hierarquia. A frase é a parte dispensável; as cobranças são o
   * produto. E o componente JÁ sabia tratar `registroDesde: null` — ele diz, com
   * todas as letras, que não conseguiu determinar desde quando a base registra.
   * O grau de degradação certo já existia; faltava chegar até ele.
   */
  it("a leitura das cobranças SOBREVIVE à falha da data — ela degrada para `null`", async () => {
    h.falhaNoInicioDoRegistro = new Error("permission denied for table _prisma_migrations");

    const r = await readTenantCharges({ tenantId: TENANT });

    expect(r.grupos).toHaveLength(1);
    expect(r.registroDesde).toBeNull();
  });

  it("e a action continua devolvendo `ok: true` — a tela mostra as cobranças", async () => {
    h.falhaNoInicioDoRegistro = new Error("relation \"_prisma_migrations\" does not exist");

    const r = await getTenantCharges(TENANT);

    expect(r.ok).toBe(true);
    if (r.ok) expect(r.data.grupos).toHaveLength(1);
  });

  /**
   * ⚠️ Mas a degradação NÃO pode ser silenciosa. A frase que a tela mostra sem
   * data manda conferir no Stripe antes de responder — e o Sentry precisa saber,
   * senão a base inteira passa a dizer "não sei desde quando" e ninguém
   * descobre por quê.
   */
  it("a degradação é registrada na observabilidade — não some em silêncio", async () => {
    h.falhaNoInicioDoRegistro = new Error("permission denied");

    await readTenantCharges({ tenantId: TENANT });

    expect(h.observabilidade).toHaveLength(1);
    expect(h.observabilidade[0]).toMatch(/registro de cobrança/i);
  });

  /** E com lista VAZIA a degradação vale igual: vazio + "não sei desde quando". */
  it("cliente sem cobrança e sem data: devolve vazio COM `registroDesde: null`", async () => {
    h.linhas = [];
    h.falhaNoInicioDoRegistro = new Error("permission denied");

    const r = await readTenantCharges({ tenantId: TENANT });

    expect(r.grupos).toEqual([]);
    expect(r.registroDesde).toBeNull();
    expect(r.total).toBe(0);
  });
});

/* ══════════════════════════════════════════════════════════════════════════
 * DADO SUJO NO BANCO
 * ══════════════════════════════════════════════════════════════════════════ */

describe("linha suja não derruba a classificação", () => {
  it("cobrança sem fatura, sem charge e sem período é classificada sem estourar", async () => {
    h.linhas = [
      linha({ id: "tc_a", stripeInvoiceId: null, stripeChargeId: null, periodStart: null, periodEnd: null }),
      linha({ id: "tc_b", stripeInvoiceId: null, stripeChargeId: null, periodStart: null, periodEnd: null }),
    ];

    const r = await readTenantCharges({ tenantId: TENANT });

    expect(r.grupos).toHaveLength(2);
    // ⚠️ E, sem período, NENHUMA duplicata é inventada — a regra é fato, não palpite.
    expect(r.duplicatas).toEqual([]);
  });

  it("período com início e sem fim não vira duplicata inventada", async () => {
    h.linhas = [
      linha({ id: "tc_a", stripeInvoiceId: "in_a", periodEnd: null }),
      linha({ id: "tc_b", stripeInvoiceId: "in_b", periodEnd: null }),
    ];

    const r = await readTenantCharges({ tenantId: TENANT });

    expect(r.duplicatas).toEqual([]);
  });

  it("valor zero é lido como zero, e não vira ausência", async () => {
    h.linhas = [linha({ amountCents: 0 })];

    const r = await readTenantCharges({ tenantId: TENANT });

    expect(r.grupos[0]!.linhas[0]!.amountCents).toBe(0);
  });
});
