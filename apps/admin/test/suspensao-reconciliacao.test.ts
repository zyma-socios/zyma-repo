import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * ✅ TRAVA — A RECONCILIAÇÃO DA SUSPENSÃO (B83, a metade que faltava).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * O QUE ESTA TELA EXISTE PARA DESCOBRIR
 *
 * Suspender é DUAS escritas: pausar no Stripe e gravar no nosso banco. A metade
 * *"Stripe pausou, banco falhou"* já tinha cobertura desde 11/08. **A oposta não
 * tinha nenhuma**: o `subscriptions.update` APLICOU e a resposta se perdeu
 * (timeout de 20s, queda) — o `catch` devolveu 502 com o banco intocado, e a
 * clínica ficou **com a cobrança pausada no Stripe e sem registro nosso**,
 * usando o produto de graça por tempo indeterminado.
 *
 * Não há linha nossa para consultar: o que falhou foi justamente escrever a
 * linha. Cruzar a conta do Stripe com a nossa tabela é a ÚNICA forma de saber.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ O QUE ESTES CASOS TRAVAM, E POR QUE CADA UM EXISTE
 *
 * O cruzamento tem TRÊS decisões, e as três já erraram em algum lugar deste
 * repositório: contra o que cruzar (só suspensões ABERTAS), o que fica de fora
 * (`canceled`), e o que uma lista vazia significa quando a varredura não
 * terminou. Um teste que só afirmasse "achou a órfã" passaria com as três
 * erradas.
 */

const h = vi.hoisted(() => ({
  doStripe: [] as {
    stripeSubId: string;
    stripeCustomerId: string | null;
    comportamento: string | null;
    retomaEm: Date | null;
    status: string;
  }[],
  varreduraCompleta: true,
  examinadas: 0,
  suspensoesAbertas: new Set<string>(),
  orgs: new Map<string, { tenantId: string; nome: string; slug: string }>(),
  auditoria: [] as string[],
}));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

vi.mock("@/lib/admin-context", () => ({
  requireAdminContext: async () => ({ adminUserId: "admin-1" }),
}));

vi.mock("@/lib/admin-audit", () => ({
  recordAdminAudit: async ({ action }: { action: string }) => {
    h.auditoria.push(action);
  },
}));

vi.mock("@/lib/email", () => ({ sendEmail: async () => {} }));
vi.mock("@/lib/observability", () => ({ capturarFalha: () => {} }));

vi.mock("@/lib/stripe-admin", () => ({
  StripeAdminError: class extends Error {},
  acharAssinaturaAtivaDoCliente: async () => ({}),
  pausarCobrancaDaAssinatura: async () => ({}),
  retomarCobrancaDaAssinatura: async () => ({}),
  listStripePausedSubscriptions: async () => ({
    rows: h.doStripe,
    varreduraCompleta: h.varreduraCompleta,
    examinadas: h.examinadas,
  }),
}));

vi.mock("@/lib/business-data-access", () => ({
  SuspensionTenantNotFoundError: class extends Error {},
  TenantAlreadySuspendedError: class extends Error {},
  TenantNotSuspendedError: class extends Error {},
  readAdminUsersParaAviso: async () => [],
  readSubscriptionForSuspension: async () => null,
  reactivateTenant: async () => ({}),
  resolverAvisoDaClinica: async () => ({}),
  suspendTenant: async () => ({}),
  readOpenSuspensionSubIds: async () => h.suspensoesAbertas,
  readOrganizationsByStripeCustomer: async () => h.orgs,
}));

function pausada(over: Partial<(typeof h.doStripe)[number]> = {}) {
  return {
    stripeSubId: "sub_orfa",
    stripeCustomerId: "cus_1",
    comportamento: "void",
    retomaEm: null,
    status: "active",
    ...over,
  };
}

beforeEach(() => {
  h.doStripe = [];
  h.varreduraCompleta = true;
  h.examinadas = 0;
  h.suspensoesAbertas = new Set();
  h.orgs = new Map();
  h.auditoria = [];
  vi.resetModules();
});

describe("listOrphanPausedSubscriptions — B83", () => {
  it("pausada no Stripe SEM suspensão aberta é órfã", async () => {
    h.doStripe = [pausada()];
    h.examinadas = 1;
    h.orgs = new Map([["cus_1", { tenantId: "t1", nome: "Clínica A", slug: "clinica-a" }]]);
    const { listOrphanPausedSubscriptions } = await import("@/lib/actions/suspension");

    const r = await listOrphanPausedSubscriptions();

    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.orfas).toHaveLength(1);
    /* O nome é o que torna a linha acionável — `sub_...` não diz nada a quem lê. */
    expect(r.data.orfas[0]?.nome).toBe("Clínica A");
    expect(r.data.orfas[0]?.tenantId).toBe("t1");
  });

  it("pausada COM suspensão aberta NÃO é órfã — é o caminho normal", async () => {
    /*
     * ⚠️ O par obrigatório. Sem ele, um cruzamento que ignorasse o lado B (ou
     * devolvesse tudo) passaria no caso de cima — e a tela viraria alarme
     * permanente sobre toda clínica legitimamente suspensa, que é como uma tela
     * de reconciliação deixa de ser lida.
     */
    h.doStripe = [pausada()];
    h.examinadas = 1;
    h.suspensoesAbertas = new Set(["sub_orfa"]);
    const { listOrphanPausedSubscriptions } = await import("@/lib/actions/suspension");

    const r = await listOrphanPausedSubscriptions();

    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.orfas).toEqual([]);
  });

  it("☠️ suspensão REATIVADA não protege: a cobrança que não voltou aparece", async () => {
    /*
     * O segundo caso, que a B83 não nomeia e este cruzamento pega de graça: a
     * clínica voltou (`reactivatedAt` preenchido) e o Stripe continua pausado —
     * a REATIVAÇÃO que não chegou lá. `readOpenSuspensionSubIds` só devolve as
     * ABERTAS justamente para isto; cruzar contra TODAS as linhas esconderia
     * este caso, e ele é tão invisível quanto o original.
     */
    h.doStripe = [pausada()];
    h.examinadas = 1;
    // Reativada = NÃO está no conjunto de abertas.
    h.suspensoesAbertas = new Set();
    const { listOrphanPausedSubscriptions } = await import("@/lib/actions/suspension");

    const r = await listOrphanPausedSubscriptions();

    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.orfas).toHaveLength(1);
  });

  it("assinatura sem clínica correspondente ainda aparece — é achado, não ruído", async () => {
    /*
     * Um cliente do Stripe que não casa com nenhuma `Organization` é mais
     * estranho que a órfã comum. Sumir com ele por não ter nome seria perder o
     * caso mais grave por falta de rótulo.
     */
    h.doStripe = [pausada({ stripeCustomerId: "cus_fantasma" })];
    h.examinadas = 1;
    const { listOrphanPausedSubscriptions } = await import("@/lib/actions/suspension");

    const r = await listOrphanPausedSubscriptions();

    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.orfas).toHaveLength(1);
    expect(r.data.orfas[0]?.nome).toBeNull();
  });

  it("varredura incompleta viaja até a tela — vazio NÃO é \"não há\"", async () => {
    /*
     * ☠️ A única mentira que uma tela de reconciliação não pode contar. Sem este
     * campo, "não achei nada" e "não olhei tudo" chegam idênticos, e a segunda
     * lida como a primeira é exatamente o silêncio que a B83 veio quebrar.
     */
    h.doStripe = [];
    h.varreduraCompleta = false;
    h.examinadas = 500;
    const { listOrphanPausedSubscriptions } = await import("@/lib/actions/suspension");

    const r = await listOrphanPausedSubscriptions();

    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.orfas).toEqual([]);
    expect(r.data.varreduraCompleta).toBe(false);
    /* O denominador: sem ele, "examinei 500 e não achei" e "a conta está vazia"
       também chegariam iguais. */
    expect(r.data.examinadas).toBe(500);
  });

  it("a varredura entra na trilha, com literal PRÓPRIA", async () => {
    /*
     * Ela lê a conta INTEIRA do Stripe — cross-tenant, sem alvo. Reusar
     * `tenant.suspended` faria a trilha de uma clínica específica ganhar linhas
     * de uma varredura que não era sobre ela.
     */
    const { listOrphanPausedSubscriptions } = await import("@/lib/actions/suspension");
    await listOrphanPausedSubscriptions();

    expect(h.auditoria).toContain("tenant.suspension_reconciliation_viewed");
  });
});
