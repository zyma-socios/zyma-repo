import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * O LADO DO BANCO DA SUSPENSÃO (Sprint 8, features 8.1 e 8.3) —
 * GATE `testar-sistema:features`.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * O QUE ESTE ARQUIVO PROVA QUE NENHUM OUTRO PROVA
 *
 * `suspensao-acoes.test.ts` dubla `business-data-access` para observar a ORDEM
 * entre os dois sistemas. Aqui o módulo é o REAL, e o Prisma é que é dublado —
 * porque o que está sob teste é o CONTEÚDO do que se escreve, não a sequência.
 *
 * Três coisas, e a terceira é a que mais vale:
 *
 *  1. A trilha `tenant.suspended` carrega CÓDIGO e identificador, e mais nada
 *     (D62 — a `AdminAuditLog` é append-only, prosa gravada ali não se apaga).
 *  2. As duas leituras que alimentam as listagens (detalhe e lista de clientes)
 *     enxergam só a suspensão ABERTA — uma clínica reativada não pode continuar
 *     aparecendo com selo.
 *  3. ⚠️ `reactivateTenant` escreve EXATAMENTE `reactivatedAt` e
 *     `reactivatedByAdminId`, e MAIS NADA.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * POR QUE (3) É UMA ARMADILHA DE DEV × PRODUÇÃO, E NÃO PREFERÊNCIA DE ESTILO
 *
 * O GRANT do painel em produção é POR COLUNA:
 *
 *   GRANT UPDATE ("reactivatedAt", "reactivatedByAdminId")
 *     ON "TenantSuspension" TO zyma_admin;
 *
 * Em DEV o painel roda como `neondb_owner` (D5) e o papel `zyma_admin` NEM
 * EXISTE — a sonda do gate confirmou. Ou seja: acrescentar um campo àquele
 * `data` passa em dev, passa no CI, passa na revisão de código, e explode em
 * PRODUÇÃO com `permission denied for column` na hora de devolver o acesso a
 * uma clínica que está sem ele. É a mesma família do erro que já derrubou a
 * primeira versão desta migration (42704, o papel que não existe em dev).
 *
 * Este teste é o único lugar do repositório onde aquele GRANT por coluna tem
 * consequência antes de produção.
 *
 * NENHUM banco é tocado.
 */

/* ── Estado do banco falso ────────────────────────────────────────────────── */

interface LinhaSuspensao {
  id: string;
  tenantId: string;
  reason: string;
  suspendedAt: Date;
  suspendedByAdminId: string;
  reactivatedAt: Date | null;
  reactivatedByAdminId: string | null;
  stripeSubId: string | null;
  createdAt: Date;
}

interface LinhaAuditoria {
  adminUserId: string;
  action: string;
  targetTenantId?: string;
  metadata?: Record<string, unknown> | null;
}

const h = vi.hoisted(() => ({
  orgs: [] as { id: string; name: string }[],
  subs: [] as { tenantId: string; stripeSubId: string | null; stripeCustomerId?: string | null }[],
  suspensoes: [] as LinhaSuspensao[],
  admins: [] as { id: string; name: string; email: string }[],
  auditoria: [] as LinhaAuditoria[],
  /** As chaves que cada `update`/`updateMany` tentou escrever, na ordem. */
  camposEscritos: [] as string[][],
  /** Erro do índice único parcial, programado por teste. */
  erroNoCreate: null as { code?: string } | null,
  seq: 0,
  /** `true` quando a transação foi revertida — o dublê desfaz o estado. */
  revertida: false,
}));

vi.mock("server-only", () => ({}));

vi.mock("@/lib/admin-audit", async () => {
  // O `recordAdminAudit` REAL escreveria em `adminAuditLog` pelo `tx`; aqui o
  // que importa é o CONTEÚDO da linha, e ele chega íntegro por este limite.
  return {
    recordAdminAudit: async (linha: LinhaAuditoria) => {
      h.auditoria.push({ ...linha });
    },
  };
});

vi.mock("@repo/db", () => {
  const modelo = {
    tenantSuspension: {
      create: async ({
        data,
      }: {
        // Exatamente os quatro campos que `suspendTenant` manda. Um dublê que
        // aceitasse mais deixaria passar despercebido o dia em que a criação
        // começar a carimbar data à mão em vez de usar o DEFAULT do banco.
        data: Pick<LinhaSuspensao, "tenantId" | "reason" | "suspendedByAdminId" | "stripeSubId">;
      }) => {
        if (h.erroNoCreate) throw h.erroNoCreate;
        /*
         * O ÍNDICE ÚNICO PARCIAL, imitado: `(tenantId) WHERE reactivatedAt IS
         * NULL`. Um dublê que aceitasse a segunda inserção deixaria o teste do
         * duplo-submit passar sobre um banco que não tem o índice — que é
         * exatamente o defeito que ele existe para pegar.
         */
        const aberta = h.suspensoes.find(
          (s) => s.tenantId === data.tenantId && s.reactivatedAt === null,
        );
        if (aberta) throw Object.assign(new Error("Unique constraint failed"), { code: "P2002" });

        h.seq += 1;
        const linha: LinhaSuspensao = {
          id: `susp_${h.seq}`,
          createdAt: new Date("2026-08-10T12:00:00.000Z"),
          suspendedAt: new Date("2026-08-10T12:00:00.000Z"),
          reactivatedAt: null,
          reactivatedByAdminId: null,
          ...data,
        };
        h.suspensoes.push(linha);
        return { ...linha };
      },
      updateMany: async ({
        where,
        data,
      }: {
        where: { id?: string; tenantId?: string; reactivatedAt: null };
        data: Record<string, unknown>;
      }) => {
        h.camposEscritos.push(Object.keys(data));
        /*
         * CAS: só casa a linha ABERTA — e desde o conserto do B85 ela é
         * identificada por `id`, não por `tenantId`. A diferença importa: o `id`
         * vem do `findFirst` que leu qual assinatura foi pausada, e é esse par
         * (ler a linha, reivindicar aquela linha) que impede a reativação de
         * retomar uma assinatura diferente da que suspendemos.
         */
        const alvo = h.suspensoes.find(
          (s) =>
            (where.id ? s.id === where.id : s.tenantId === where.tenantId) &&
            s.reactivatedAt === null,
        );
        if (!alvo || where.reactivatedAt !== null) return { count: 0 };
        Object.assign(alvo, data);
        return { count: 1 };
      },
      findFirst: async ({
        where,
        select,
      }: {
        where: { tenantId: string; reactivatedAt: null };
        select?: Record<string, boolean>;
      }) => {
        const linha = h.suspensoes.find(
          (s) => s.tenantId === where.tenantId && s.reactivatedAt === null,
        );
        if (!linha) return null;
        if (!select) return { ...linha };
        const saida: Record<string, unknown> = {};
        for (const chave of Object.keys(select)) saida[chave] = linha[chave as keyof LinhaSuspensao];
        return saida;
      },
      findMany: async ({
        where,
      }: {
        where: { tenantId: { in: string[] }; reactivatedAt: null };
      }) =>
        h.suspensoes
          .filter((s) => where.tenantId.in.includes(s.tenantId) && s.reactivatedAt === null)
          .map((s) => ({ tenantId: s.tenantId })),
    },
    organization: {
      findUnique: async ({ where }: { where: { id: string } }) =>
        h.orgs.find((o) => o.id === where.id) ?? null,
    },
    subscription: {
      findUnique: async ({ where }: { where: { tenantId: string } }) =>
        h.subs.find((s) => s.tenantId === where.tenantId) ?? null,
    },
    adminUser: {
      findMany: async ({ where }: { where: { id: { not: string } } }) =>
        h.admins
          .filter((a) => a.id !== where.id.not)
          .map((a) => ({ id: a.id, name: a.name, email: a.email })),
    },
  };

  return {
    Prisma: {},
    searchTermVariants: (t: string) => [t],
    resolveTenantAdminEmails: async (tenantId: string) => ({
      emails: [`gestor+${tenantId}@clinica.test`],
      clinicName: h.orgs.find((o) => o.id === tenantId)?.name ?? null,
    }),
    prisma: {
      ...modelo,
      /**
       * A transação, imitada com ROLLBACK de verdade: um snapshot antes, e a
       * restauração se o callback lançar. Sem isso, o teste de "a trilha e a
       * suspensão entram JUNTAS" passaria sobre um dublê que sempre commita.
       */
      $transaction: async <T>(fn: (tx: typeof modelo) => Promise<T>): Promise<T> => {
        const snapshotSusp = h.suspensoes.map((s) => ({ ...s }));
        const snapshotAudit = h.auditoria.map((a) => ({ ...a }));
        try {
          return await fn(modelo);
        } catch (erro) {
          h.suspensoes = snapshotSusp;
          h.auditoria = snapshotAudit;
          h.revertida = true;
          throw erro;
        }
      },
    },
  };
});

const {
  SuspensionTenantNotFoundError,
  TenantAlreadySuspendedError,
  TenantNotSuspendedError,
  readActiveSuspension,
  readActiveSuspensionsFor,
  readAdminUsersParaAviso,
  readSubscriptionForSuspension,
  reactivateTenant,
  suspendTenant,
} = await import("@/lib/business-data-access");

/* ── Fixtures ─────────────────────────────────────────────────────────────── */

const entrada = (over: Record<string, unknown> = {}) => ({
  adminUserId: "adm_1",
  tenantId: "t1",
  reason: "INADIMPLENCIA" as const,
  stripeSubId: "sub_1" as string | null,
  ...over,
});

beforeEach(() => {
  h.orgs = [
    { id: "t1", name: "Clínica São Lucas" },
    { id: "t2", name: "Clínica Bem Viver" },
  ];
  h.subs = [{ tenantId: "t1", stripeSubId: "sub_1", stripeCustomerId: "cus_1" }];
  h.suspensoes = [];
  h.admins = [
    { id: "adm_1", name: "Ana", email: "ana@zyma.app" },
    { id: "adm_2", name: "Bruno", email: "bruno@zyma.app" },
  ];
  h.auditoria = [];
  h.camposEscritos = [];
  h.erroNoCreate = null;
  h.revertida = false;
  h.seq = 0;
});

/* ═══════════════════════════════════════════════════════════════════════════ */

describe("suspendTenant — a linha e a trilha", () => {
  it("grava a suspensão e devolve id + carimbo", async () => {
    const r = await suspendTenant(entrada());

    expect(r.suspensionId).toBe("susp_1");
    expect(h.suspensoes).toHaveLength(1);
    expect(h.suspensoes[0]!.reactivatedAt).toBeNull();
  });

  it("a trilha é `tenant.suspended`, com o tenant alvo", async () => {
    await suspendTenant(entrada());

    expect(h.auditoria).toHaveLength(1);
    expect(h.auditoria[0]!.action).toBe("tenant.suspended");
    expect(h.auditoria[0]!.targetTenantId).toBe("t1");
  });

  /**
   * O acceptance criterion "motivo é código: não existe caminho que grave prosa
   * na AdminAuditLog", medido no ÚNICO lugar que escreve a linha de sucesso.
   */
  it("o metadata só tem código, identificador e booleano — nenhuma prosa", async () => {
    await suspendTenant(entrada({ caseRef: "CHAMADO-1234" }));

    const meta = h.auditoria[0]!.metadata!;
    expect(meta.reason).toBe("INADIMPLENCIA");
    expect(meta.suspensionId).toBe("susp_1");
    expect(meta.stripeSubId).toBe("sub_1");
    expect(meta.cobrancaPausada).toBe(true);
    for (const [campo, valor] of Object.entries(meta)) {
      if (typeof valor === "string") expect(valor, campo).not.toMatch(/\s/);
    }
  });

  it("`stripeSubId` nulo vira `cobrancaPausada: false` na trilha", async () => {
    await suspendTenant(entrada({ stripeSubId: null }));

    expect(h.auditoria[0]!.metadata!.cobrancaPausada).toBe(false);
    expect(h.auditoria[0]!.metadata!.stripeSubId).toBeNull();
  });

  it("sem `caseRef` a trilha grava null — nunca `undefined` nem string vazia", async () => {
    await suspendTenant(entrada());

    expect(h.auditoria[0]!.metadata!.caseRef).toBeNull();
  });

  it("clínica inexistente é erro de NEGÓCIO, e nada é gravado", async () => {
    await expect(suspendTenant(entrada({ tenantId: "fantasma" }))).rejects.toBeInstanceOf(
      SuspensionTenantNotFoundError,
    );
    expect(h.suspensoes).toHaveLength(0);
    expect(h.auditoria).toHaveLength(0);
  });

  /**
   * A idempotência é do BANCO. O P2002 do índice parcial precisa virar erro de
   * negócio aqui — é o que deixa a action responder 409 em vez de 500.
   */
  it("segunda suspensão aberta: P2002 vira TenantAlreadySuspendedError", async () => {
    await suspendTenant(entrada());

    await expect(suspendTenant(entrada())).rejects.toBeInstanceOf(TenantAlreadySuspendedError);
    expect(h.suspensoes).toHaveLength(1);
  });

  it("P2002 NÃO vaza como erro cru do Prisma", async () => {
    await suspendTenant(entrada());

    const erro = await suspendTenant(entrada()).catch((e: unknown) => e);
    expect((erro as { code?: string }).code).toBeUndefined();
    expect((erro as Error).name).toBe("TenantAlreadySuspendedError");
  });

  /** Erro que NÃO é P2002 continua subindo cru: quem trata é o ramo do parcial. */
  it("erro de infraestrutura NÃO é confundido com duplo-submit", async () => {
    h.erroNoCreate = Object.assign(new Error("connection terminated"), { code: "P1001" });

    const erro = await suspendTenant(entrada()).catch((e: unknown) => e);
    expect(erro).not.toBeInstanceOf(TenantAlreadySuspendedError);
  });

  it("depois de REATIVAR, o índice libera o slot e a clínica pode ser suspensa de novo", async () => {
    await suspendTenant(entrada());
    await reactivateTenant({ adminUserId: "adm_1", tenantId: "t1" });

    const r = await suspendTenant(entrada());

    expect(r.suspensionId).toBe("susp_2");
    // O histórico guarda as DUAS — é o produto numa denúncia.
    expect(h.suspensoes).toHaveLength(2);
  });
});

/* ═══════════════════════════════════════════════════════════════════════════ */

describe("reactivateTenant — o CAS e o GRANT por coluna", () => {
  it("fecha a suspensão aberta e grava a trilha", async () => {
    await suspendTenant(entrada());
    h.auditoria = [];

    const r = await reactivateTenant({ adminUserId: "adm_2", tenantId: "t1" });

    expect(h.suspensoes[0]!.reactivatedAt).toEqual(r.reactivatedAt);
    expect(h.suspensoes[0]!.reactivatedByAdminId).toBe("adm_2");
    expect(h.auditoria[0]!.action).toBe("tenant.reactivated");
  });

  /**
   * ⚠️ O TESTE QUE DEFENDE O GRANT POR COLUNA — ver o docblock do arquivo.
   *
   * `zyma_admin` tem UPDATE em DUAS colunas e mais nenhuma. Em dev o painel roda
   * como owner e o papel nem existe, então um campo a mais aqui só apareceria em
   * produção, com `permission denied for column`, na hora de devolver acesso a
   * uma clínica que está sem ele.
   */
  it("escreve EXATAMENTE reactivatedAt e reactivatedByAdminId — nada além", async () => {
    await suspendTenant(entrada());

    await reactivateTenant({ adminUserId: "adm_2", tenantId: "t1" });

    expect(h.camposEscritos).toHaveLength(1);
    expect([...h.camposEscritos[0]!].sort()).toEqual(["reactivatedAt", "reactivatedByAdminId"]);
  });

  it("nunca escreve `reason` nem o autor da suspensão — eles são imutáveis", async () => {
    await suspendTenant(entrada());

    await reactivateTenant({ adminUserId: "adm_2", tenantId: "t1" });

    expect(h.camposEscritos[0]).not.toContain("reason");
    expect(h.camposEscritos[0]).not.toContain("suspendedByAdminId");
    expect(h.camposEscritos[0]).not.toContain("stripeSubId");
    expect(h.suspensoes[0]!.reason).toBe("INADIMPLENCIA");
    expect(h.suspensoes[0]!.suspendedByAdminId).toBe("adm_1");
  });

  /** Nunca há DELETE: suspensão não se apaga, se reativa. */
  it("a linha continua existindo depois de reativada", async () => {
    await suspendTenant(entrada());
    await reactivateTenant({ adminUserId: "adm_2", tenantId: "t1" });

    expect(h.suspensoes).toHaveLength(1);
  });

  it("clínica não suspensa: CAS com count 0 vira TenantNotSuspendedError", async () => {
    await expect(
      reactivateTenant({ adminUserId: "adm_1", tenantId: "t1" }),
    ).rejects.toBeInstanceOf(TenantNotSuspendedError);
    expect(h.auditoria).toHaveLength(0);
  });

  it("reativar DUAS vezes: a segunda é recusada, sem segunda linha de trilha", async () => {
    await suspendTenant(entrada());
    await reactivateTenant({ adminUserId: "adm_1", tenantId: "t1" });
    h.auditoria = [];

    await expect(
      reactivateTenant({ adminUserId: "adm_1", tenantId: "t1" }),
    ).rejects.toBeInstanceOf(TenantNotSuspendedError);
    expect(h.auditoria).toHaveLength(0);
  });

  it("o CAS não desfaz a reativação de OUTRO admin em silêncio", async () => {
    await suspendTenant(entrada());
    await reactivateTenant({ adminUserId: "adm_1", tenantId: "t1" });
    const quemReativou = h.suspensoes[0]!.reactivatedByAdminId;

    await reactivateTenant({ adminUserId: "adm_2", tenantId: "t1" }).catch(() => {});

    expect(h.suspensoes[0]!.reactivatedByAdminId).toBe(quemReativou);
  });
});

/* ═══════════════════════════════════════════════════════════════════════════ */

describe("as leituras que alimentam as duas listagens (8.4)", () => {
  it("readActiveSuspension devolve a suspensão ABERTA, em forma de view", async () => {
    await suspendTenant(entrada());

    const v = await readActiveSuspension("t1");

    expect(v).toMatchObject({ tenantId: "t1", reason: "INADIMPLENCIA", stripeSubId: "sub_1" });
    expect(typeof v!.suspendedAtISO).toBe("string");
  });

  it("clínica REATIVADA volta a ser null — o selo some", async () => {
    await suspendTenant(entrada());
    await reactivateTenant({ adminUserId: "adm_1", tenantId: "t1" });

    expect(await readActiveSuspension("t1")).toBeNull();
  });

  it("clínica nunca suspensa é null", async () => {
    expect(await readActiveSuspension("t2")).toBeNull();
  });

  it("readActiveSuspensionsFor devolve só os suspensos AGORA", async () => {
    await suspendTenant(entrada({ tenantId: "t1" }));
    await suspendTenant(entrada({ tenantId: "t2" }));
    await reactivateTenant({ adminUserId: "adm_1", tenantId: "t2" });

    const suspensos = await readActiveSuspensionsFor(["t1", "t2"]);

    expect([...suspensos]).toEqual(["t1"]);
  });

  /** Página vazia não pode virar `IN ()` — o N+1 ao contrário. */
  it("lista vazia não consulta o banco", async () => {
    expect(await readActiveSuspensionsFor([])).toEqual(new Set());
  });
});

/* ═══════════════════════════════════════════════════════════════════════════ */

describe("as leituras de apoio da action", () => {
  it("readSubscriptionForSuspension devolve o id da assinatura", async () => {
    /*
     * `stripeCustomerId` entrou com o conserto do B82: quando o Stripe devolve
     * 404 no nosso id, é pelo CLIENTE que se descobre se existe assinatura ATIVA
     * que o 404 não menciona — e é a diferença entre "não há cobrança" e "há
     * cobrança e cortaríamos o acesso mantendo a fatura".
     */
    expect(await readSubscriptionForSuspension("t1")).toEqual({
      existe: true,
      stripeSubId: "sub_1",
      stripeCustomerId: "cus_1",
    });
  });

  it("clínica SEM linha de Subscription: existe, com stripeSubId nulo", async () => {
    expect(await readSubscriptionForSuspension("t2")).toEqual({
      existe: true,
      stripeSubId: null,
      stripeCustomerId: null,
    });
  });

  it("assinatura com stripeSubId nulo (onboarding/INCOMPLETE) também é null", async () => {
    h.subs = [{ tenantId: "t2", stripeSubId: null, stripeCustomerId: "cus_2" }];

    expect(await readSubscriptionForSuspension("t2")).toEqual({
      existe: true,
      stripeSubId: null,
      stripeCustomerId: "cus_2",
    });
  });

  it("clínica que não existe: `existe: false`", async () => {
    expect(await readSubscriptionForSuspension("fantasma")).toEqual({
      existe: false,
      stripeSubId: null,
      stripeCustomerId: null,
    });
  });

  /** Receber a própria ação de volta treina a pessoa a filtrar o alerta (D64). */
  it("readAdminUsersParaAviso exclui quem agiu", async () => {
    const avisados = await readAdminUsersParaAviso("adm_1");

    expect(avisados.map((a) => a.id)).toEqual(["adm_2"]);
    expect(avisados[0]!.email).toBe("bruno@zyma.app");
  });

  it("admin sozinho no painel: ninguém a avisar, e isso não é erro", async () => {
    h.admins = [{ id: "adm_1", name: "Ana", email: "ana@zyma.app" }];

    expect(await readAdminUsersParaAviso("adm_1")).toEqual([]);
  });
});
