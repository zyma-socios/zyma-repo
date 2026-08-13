import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * `confirmPlanChange` — B69 e B70 no caminho `immediate`, B77 na porta.
 *
 * Os dois bugs moram na mesma dúzia de linhas, e os dois passavam despercebidos
 * pela asserção óbvia: "a action chamou o Stripe?" respondia ✓ no código
 * bugado, porque o Stripe SEMPRE foi chamado. O que faltava era olhar o que
 * sobrou NO BANCO depois que a action retornou.
 *
 *   • B69 — `Subscription.plan` continuava o ANTIGO. Quem escrevia era só o
 *     webhook, 3,1s depois no teste em dev; o `router.refresh()` da tela relia
 *     o plano velho e o upgrade ficava invisível para quem pagou mais.
 *   • B70 — a intenção virava APLICADA sem desativar ninguém. Alcançável por
 *     upgrade com `requires_choice`: clínica acima do teto do destino escolhe
 *     quem sai, e ninguém saía.
 *
 * ⚠️ Os dois testes partem de um estado em que o valor esperado É DIFERENTE do
 * inicial (SOLO/month → CLINICA/year; membros ACTIVE → INACTIVE). Asserção
 * sobre valor que já estava lá não prova nada — passaria no código bugado.
 *
 * O banco é dublê (o runner de `apps/web` é jsdom, sem banco por desenho — ver
 * `vitest.config.ts`). O que se prova aqui é a SEQUÊNCIA de escritas da action,
 * que é exatamente onde os dois bugs estavam.
 */

interface MembroFalso {
  id: string;
  userId: string;
  organizationId: string;
  role: string;
  seatState: "ACTIVE" | "INACTIVE";
  seatChangedAt: Date | null;
  seatReason: string | null;
}

interface IntencaoFalsa {
  id: string;
  tenantId: string;
  fromPlan: string | null;
  toPlan: string;
  interval: string;
  status: "PENDENTE" | "APLICADA" | "FALHOU" | "CANCELADA";
  deactivateUserIds: string;
  effectiveAt: Date | null;
  createdBy: string;
  createdAt: Date;
  appliedAt: Date | null;
  error: string | null;
}

const TENANT = "org_1";

const h = vi.hoisted(() => ({
  assinatura: {
    tenantId: "org_1",
    stripeSubId: "sub_123",
    status: "ACTIVE",
    plan: "SOLO" as string | null,
    billingInterval: "month" as string | null,
    currentPeriodEnd: new Date("2026-09-01T00:00:00.000Z"),
  },
  membros: [] as MembroFalso[],
  usuarios: [] as { id: string; name: string; email: string }[],
  intencoes: [] as IntencaoFalsa[],
  auditoria: [] as { action: string; metadata: Record<string, unknown> }[],
  /** Argumentos de cada `changePlan` — prova que o Stripe foi chamado. */
  chamadasStripe: [] as Record<string, unknown>[],
  seq: 0,
  eventosDeAssinatura: [] as Record<string, unknown>[],
}));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

vi.mock("@/lib/app-context", () => ({
  requireAppContext: async () => ({
    userId: "u_admin",
    tenantId: TENANT,
    role: "ADMIN",
    memberRole: "ADMIN",
  }),
}));

vi.mock("@/lib/observability", () => ({
  captureIssue: async () => {},
  log: { planChange: { info: () => {}, warn: () => {}, error: () => {} } },
}));

// Sem prontuário pendente: o consentimento reforçado do 1.3.4 tem suíte
// própria, e aqui ele só atrapalharia o que se quer medir.
vi.mock("@/lib/clinical-access", () => ({
  CLINICAL_ACCESS_METADATA_ONLY: { scope: "metadata" },
  readEntries: async () => [],
}));

vi.mock("@/lib/billing", () => ({
  billingProviders: { stripe: true },
  getSubscription: async () => ({ ...h.assinatura }),
  buildPayment: () => ({
    changePlan: async (args: Record<string, unknown>) => {
      h.chamadasStripe.push(args);
    },
  }),
}));

vi.mock("@repo/db", () => {
  const membrosDe = (where: Record<string, unknown>) =>
    h.membros.filter((m) => {
      if (where.organizationId && m.organizationId !== where.organizationId) return false;
      if (where.seatState && m.seatState !== where.seatState) return false;
      const filtroId = where.userId as { in?: string[] } | string | undefined;
      if (typeof filtroId === "string" && m.userId !== filtroId) return false;
      if (filtroId && typeof filtroId === "object" && filtroId.in) {
        if (!filtroId.in.includes(m.userId)) return false;
      }
      return true;
    });

  /*
   * O delegate de `member`, servido por DOIS caminhos de propósito: o cliente
   * base (`previewPlanChange`/`listProfessionalsWithPending` continuam lendo por
   * lá) e o `tx` da transação, para onde a DESATIVAÇÃO migrou no B74. Um objeto
   * só para os dois evita que o dublê responda diferente conforme a porta.
   */
  const memberDelegate = {
    findMany: async ({ where }: { where: Record<string, unknown> }) => membrosDe(where),
    updateMany: async ({
      where,
      data,
    }: {
      where: Record<string, unknown>;
      data: Record<string, unknown>;
    }) => {
      const alvos = membrosDe(where);
      for (const m of alvos) Object.assign(m, data);
      return { count: alvos.length };
    },
  };

  const tx = {
    member: memberDelegate,
    subscription: {
      update: async ({ data }: { data: Record<string, unknown> }) => {
        Object.assign(h.assinatura, data);
        return { ...h.assinatura };
      },
      /*
       * A escrita otimista do plano virou COMPARE-AND-SWAP no sprint 10: ela
       * casa pelo plano ANTIGO, para duas trocas em voo não produzirem um evento
       * de linha do tempo com um `de` que já não é verdade. O dublê precisa
       * honrar o `where` — aceitar tudo faria o teste medir um mundo sem CAS.
       */
      updateMany: async ({
        where,
        data,
      }: {
        where: Record<string, unknown>;
        data: Record<string, unknown>;
      }) => {
        const casa = Object.entries(where).every(
          ([k, v]) => v === undefined || (h.assinatura as Record<string, unknown>)[k] === v,
        );
        if (!casa) return { count: 0 };
        Object.assign(h.assinatura, data);
        return { count: 1 };
      },
      findUnique: async () => ({ ...h.assinatura }),
    },
    subscriptionEvent: {
      // A linha do tempo do cliente (Sprint 10) nasce junto da escrita otimista.
      create: async ({ data }: { data: Record<string, unknown> }) => {
        h.eventosDeAssinatura.push(data);
        return data;
      },
    },
    planChangeIntent: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const linha = {
          ...(data as unknown as IntencaoFalsa),
          id: `i_${(h.seq += 1)}`,
          createdAt: new Date(),
          appliedAt: null,
          error: null,
        };
        h.intencoes.push(linha);
        return linha;
      },
      findFirst: async ({ where }: { where: Record<string, unknown> }) =>
        h.intencoes
          .filter((i) => {
            if (where.status && i.status !== where.status) return false;
            if (where.toPlan && i.toPlan !== where.toPlan) return false;
            if (where.id && i.id !== where.id) return false;
            return true;
          })
          .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0] ?? null,
      update: async ({
        where,
        data,
      }: {
        where: { id: string };
        data: Record<string, unknown>;
      }) => {
        const linha = h.intencoes.find((i) => i.id === where.id);
        if (linha) Object.assign(linha, data);
        return linha;
      },
      /*
       * O compare-and-swap do B72. O dublê PRECISA honrar o `status` do `where`
       * — se ele ignorasse a condição e atualizasse por id, a idempotência
       * pareceria funcionar aqui mesmo com o CAS quebrado, que é exatamente o
       * tipo de falso verde que levou a prova do B70 para o banco de verdade.
       */
      updateMany: async ({
        where,
        data,
      }: {
        where: Record<string, unknown>;
        data: Record<string, unknown>;
      }) => {
        const alvos = h.intencoes.filter((i) => {
          if (where.id && i.id !== where.id) return false;
          if (where.status && i.status !== where.status) return false;
          return true;
        });
        for (const linha of alvos) Object.assign(linha, data);
        return { count: alvos.length };
      },
    },
    auditLog: {
      create: async ({ data }: { data: { action: string; metadata: unknown } }) => {
        h.auditoria.push({
          action: data.action,
          metadata: (data.metadata ?? {}) as Record<string, unknown>,
        });
        return data;
      },
    },
    consultationSession: { findMany: async () => [] },
  };

  return {
    prisma: {
      member: memberDelegate,
      user: {
        findMany: async ({ where }: { where: { id: { in: string[] } } }) =>
          h.usuarios.filter((u) => where.id.in.includes(u.id)),
      },
    },
    withTenant: async <T>(_tenantId: string, fn: (t: typeof tx) => Promise<T> | T) => fn(tx),
  };
});

/**
 * Membro da clínica com assento ativo, SEM presumir que é médico.
 *
 * Existe separado do `criarMedico` por causa do B77: a secretária com papel
 * `ADMIN` conta como gestão e **não** aparece na lista de profissionais. Sem
 * poder criar essa pessoa, o caso que separa "contar de `member`" de "contar de
 * `preview.professionals`" não é escrevível.
 */
function criarMembro(userId: string, role: string) {
  h.membros.push({
    id: `m_${userId}`,
    userId,
    organizationId: TENANT,
    role,
    seatState: "ACTIVE",
    seatChangedAt: null,
    seatReason: null,
  });
  h.usuarios.push({ id: userId, name: `Dr. ${userId}`, email: `${userId}@clinica.test` });
}

function criarMedico(userId: string, role = "MEDICO") {
  criarMembro(userId, role);
}

const { confirmPlanChange } = await import("@/lib/actions/plan-change");

beforeEach(() => {
  h.assinatura.plan = "SOLO";
  h.assinatura.billingInterval = "month";
  h.membros.length = 0;
  h.usuarios.length = 0;
  h.intencoes.length = 0;
  h.auditoria.length = 0;
  h.chamadasStripe.length = 0;
  h.seq = 0;
});

describe("B69 — o upgrade imediato grava o plano novo LOCALMENTE", () => {
  it("Subscription.plan e billingInterval mudam ao fim da action", async () => {
    // Uma médica só: SOLO → CLINICA cabe (3 inclusos) e é upgrade → immediate.
    criarMedico("u_admin", "ADMIN,MEDICO");
    expect(h.assinatura.plan).toBe("SOLO");
    expect(h.assinatura.billingInterval).toBe("month");

    const res = await confirmPlanChange({
      toPlan: "CLINICA",
      interval: "year",
      deactivateUserIds: [],
    });

    expect(res).toEqual({ ok: true });
    // A asserção que o código antigo reprova: quem escrevia isto era SÓ o
    // webhook, segundos depois — e a tela relia o plano velho no refresh.
    expect(h.assinatura.plan).toBe("CLINICA");
    expect(h.assinatura.billingInterval).toBe("year");
    // O Stripe continua sendo chamado: a escrita local é otimista, não um
    // atalho que pula a cobrança.
    expect(h.chamadasStripe).toHaveLength(1);
  });

  it("o downgrade NÃO escreve otimista — quem manda é o fim do ciclo", async () => {
    // Contraparte da garantia acima: só o caminho imediato antecipa o estado.
    h.assinatura.plan = "PRO";
    criarMedico("u_admin", "ADMIN,MEDICO");

    const res = await confirmPlanChange({
      toPlan: "CLINICA",
      interval: "month",
      deactivateUserIds: [],
    });

    expect(res).toEqual({ ok: true });
    expect(h.assinatura.plan).toBe("PRO");
    expect(h.intencoes[0]?.status).toBe("PENDENTE");
  });
});

describe("B70 — o upgrade imediato desativa quem foi escolhido", () => {
  it("requires_choice no caminho imediato aplica deactivateUserIds", async () => {
    // SOLO com 12 médicos ativos subindo para CLINICA (teto 10): a validação
    // EXIGE escolher 2 para sair. É upgrade, então timing = immediate.
    criarMedico("u_admin", "ADMIN,MEDICO");
    for (let i = 1; i <= 11; i += 1) criarMedico(`med_${i}`);
    expect(h.membros.filter((m) => m.seatState === "ACTIVE")).toHaveLength(12);

    const res = await confirmPlanChange({
      toPlan: "CLINICA",
      interval: "month",
      deactivateUserIds: ["med_10", "med_11"],
    });

    expect(res).toEqual({ ok: true });

    // A asserção que o código antigo reprova: a intenção fechava como APLICADA
    // e os dois continuavam ACTIVE — clínica em excedente, ninguém desativado.
    const saiu = h.membros.filter((m) => ["med_10", "med_11"].includes(m.userId));
    expect(saiu.map((m) => m.seatState)).toEqual(["INACTIVE", "INACTIVE"]);
    expect(saiu.every((m) => m.seatReason === "troca de plano para CLINICA")).toBe(true);

    // Ninguém além dos escolhidos perdeu o assento.
    expect(h.membros.filter((m) => m.seatState === "ACTIVE")).toHaveLength(10);
    // E a intenção fechou — pelo dono único da transição.
    expect(h.intencoes[0]?.status).toBe("APLICADA");
    expect(h.auditoria.some((a) => a.action === "plan.change_applied")).toBe(true);
  });

  it("a intenção já APLICADA não desativa de novo quando o webhook chega", async () => {
    // Idempotência: o webhook roda o MESMO applyPendingPlanChange logo depois.
    // Sem isto, a escolha seria aplicada duas vezes — inócuo hoje, mas é a
    // garantia que permite os dois chamadores coexistirem.
    criarMedico("u_admin", "ADMIN,MEDICO");
    for (let i = 1; i <= 11; i += 1) criarMedico(`med_${i}`);

    await confirmPlanChange({
      toPlan: "CLINICA",
      interval: "month",
      deactivateUserIds: ["med_10", "med_11"],
    });

    // Reativa manualmente e reexecuta o passo do webhook: como a intenção já
    // está APLICADA, ela não casa e ninguém é desativado outra vez.
    for (const m of h.membros) m.seatState = "ACTIVE";
    const { applyPendingPlanChange } = await import("@/lib/plan-change");
    await applyPendingPlanChange(TENANT, "CLINICA");

    expect(h.membros.every((m) => m.seatState === "ACTIVE")).toBe(true);
  });
});

/**
 * B77 — A PORTA PERGUNTA SOBRE O CONJUNTO, NÃO SOBRE A PESSOA.
 *
 * A guarda antiga avaliava `lastAdmin = ehAdmin && adminsAtivos <= 1`, um por
 * um. Com DOIS admins ativos nenhum dos dois é "o último", então os dois
 * passavam e a clínica ficaria sem gestão.
 *
 * ⚠️ Por que aqui e não no arquivo `.db`: o bug é da PORTA (`confirmPlanChange`),
 * e a porta decide a partir do preview — que é montado dos mesmos dados que o
 * dublê já serve. Não há efeito em banco para observar: o desfecho correto é
 * **não escrever nada**. O arquivo `.db` prova o outro lado da invariante (o
 * `selecionarAlvos` da aplicação, B73) e continua sendo o lugar dele; duplicar
 * aqui custaria um banco por um teste que não precisa de um.
 *
 * O caso 2 é obrigatório: sem ele, "consertar" tornando qualquer admin
 * inelegível deixaria o caso 1 verde.
 */
describe("B77 — a porta recusa a seleção que leva TODA a gestão", () => {
  /** 12 médicos para CLINICA (teto 10): `requires_choice`, exige escolher 2. */
  function clinicaApertada(adminsMedicos: string[]) {
    for (const id of adminsMedicos) criarMedico(id, "ADMIN,MEDICO");
    for (let i = 1; i <= 12 - adminsMedicos.length; i += 1) criarMedico(`med_${i}`);
  }

  it("dois admins ativos, os dois marcados: RECUSA e não escreve nada", async () => {
    clinicaApertada(["u_admin", "adm_2"]);

    const res = await confirmPlanChange({
      toPlan: "CLINICA",
      interval: "month",
      deactivateUserIds: ["u_admin", "adm_2"],
    });

    // A asserção que o código antigo reprova: nenhum dos dois é `lastAdmin`,
    // então a guarda per-pessoa deixava passar.
    expect(res.ok).toBe(false);
    expect(res.ok === false && res.error).toMatch(/gestão/);

    // Recusa é ANTES do Stripe e antes da intenção: nada mudou na clínica.
    expect(h.chamadasStripe).toHaveLength(0);
    expect(h.intencoes).toHaveLength(0);
    expect(h.membros.every((m) => m.seatState === "ACTIVE")).toBe(true);
  });

  it("dois admins ativos, só um marcado: PASSA", async () => {
    // Contraponto do caso acima. Se a correção fosse "admin não pode ser
    // desativado", este teste é quem reprova.
    clinicaApertada(["u_admin", "adm_2"]);

    const res = await confirmPlanChange({
      toPlan: "CLINICA",
      interval: "month",
      deactivateUserIds: ["u_admin", "med_10"],
    });

    expect(res).toEqual({ ok: true });
    const porId = new Map(h.membros.map((m) => [m.userId, m.seatState]));
    expect(porId.get("u_admin")).toBe("INACTIVE");
    expect(porId.get("med_10")).toBe("INACTIVE");
    // Sobrou gestão — que é a única coisa que a invariante exige.
    expect(porId.get("adm_2")).toBe("ACTIVE");
  });

  it("a gestão coberta por quem NÃO é médico também conta: PASSA", async () => {
    /*
     * A armadilha da contagem. `preview.professionals` sai dos MÉDICOS, então a
     * secretária com papel ADMIN não está lá — mas ela administra a clínica.
     * Contar admins a partir da lista de profissionais faria esta troca ser
     * recusada, trocando permissividade por bloqueio.
     */
    clinicaApertada(["u_admin"]);
    criarMembro("sec_1", "ADMIN");

    const res = await confirmPlanChange({
      toPlan: "CLINICA",
      interval: "month",
      deactivateUserIds: ["u_admin", "med_10"],
    });

    expect(res).toEqual({ ok: true });
    const porId = new Map(h.membros.map((m) => [m.userId, m.seatState]));
    expect(porId.get("u_admin")).toBe("INACTIVE");
    expect(porId.get("sec_1")).toBe("ACTIVE");
  });
});
