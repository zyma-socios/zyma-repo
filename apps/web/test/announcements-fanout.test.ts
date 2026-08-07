import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AppContext } from "@/lib/app-context";

/**
 * Contexto completo, e não `{ userId, tenantId }` solto: `getAnnouncementsForBell`
 * recebe um `AppContext` inteiro, e um dublê com menos campos que o contrato
 * passa no vitest (que não checa tipo) e QUEBRA no `tsc --noEmit` do
 * `check-types` — que é gate. Os campos extras não influenciam a resolução;
 * estão aqui para o teste falar a mesma língua da função que testa.
 */
function contexto(over: Partial<AppContext> = {}): AppContext {
  return {
    userId: "u_medico",
    userName: "Dra. Ana",
    userEmail: "ana@exemplo.com",
    tenantId: "org_1",
    clinicName: "Clínica Exemplo",
    role: "MEDICO",
    memberRole: "MEDICO",
    seatInactive: false,
    ...over,
  };
}

/**
 * FAN-OUT NA LEITURA dos avisos de plataforma (SPEC-ADMIN-OPERACAO 2.3, D50).
 *
 * ─────────────────────────────────────────────────────────────────────────
 * POR QUE ESTE ARQUIVO EXISTE
 *
 * Os acceptance criteria da 2.3 são quase todos "Manual:" — "aparece no sino da
 * clínica do segmento", "clínica FORA do segmento não recebe", "agendado não
 * aparece antes de startsAt". Conferidos à mão, os três passam hoje e ninguém
 * sabe deles na terça-feira seguinte. E a segmentação é o erro caro deste
 * sprint: publicar para o segmento errado manda aviso de manutenção para quem
 * não é afetado — ou não manda para quem é — e ninguém confere depois.
 *
 * O dublê de banco reproduz o que o RLS faz de verdade: `Announcement` é global
 * (sem RLS, todo mundo enxerga todas as linhas) e `AnnouncementRead` é escopada
 * ao tenant da transação.
 */

interface AvisoFalso {
  id: string;
  title: string;
  body: string;
  linkLabel: string | null;
  linkUrl: string | null;
  kind: "NOVIDADE" | "MANUTENCAO" | "AVISO";
  audience: unknown;
  state: "RASCUNHO" | "PUBLICADO" | "ARQUIVADO";
  startsAt: Date;
  endsAt: Date | null;
  createdAt: Date;
}

interface LeituraFalsa {
  tenantId: string;
  announcementId: string;
  userId: string;
}

const h = vi.hoisted(() => ({
  ctx: contexto(),
  assinatura: { plan: "SOLO", status: "ACTIVE" } as {
    plan: string | null;
    status: string | null;
  } | null,
  avisos: [] as AvisoFalso[],
  leituras: [] as LeituraFalsa[],
  /** Sabotagem: o banco cai no meio da resolução. */
  falhaNaLeitura: null as Error | null,
  /** Tudo que o dublê recebeu — a base das asserções de trabalho. */
  chamadas: [] as { modelo: string; metodo: string; args: unknown }[],
}));

vi.mock("server-only", () => ({}));

vi.mock("@/lib/billing", () => ({
  getSubscription: async () => h.assinatura,
}));

vi.mock("@repo/db", () => {
  const registrar = (modelo: string, metodo: string, args: unknown) =>
    h.chamadas.push({ modelo, metodo, args });

  /** O tenant da transação corrente — é o que a policy de RLS enxerga. */
  let tenantDaTransacao = "";

  const tx = {
    announcement: {
      // GLOBAL: sem RLS, o tenant da transação não filtra nada aqui (D50).
      findMany: async (args: {
        where: { state: string; startsAt: { lte: Date } };
      }) => {
        registrar("announcement", "findMany", args);
        if (h.falhaNaLeitura) throw h.falhaNaLeitura;
        return h.avisos
          .filter(
            (a) =>
              a.state === args.where.state &&
              a.startsAt.getTime() <= args.where.startsAt.lte.getTime(),
          )
          .sort((a, b) => b.startsAt.getTime() - a.startsAt.getTime());
      },
      findUnique: async (args: { where: { id: string } }) => {
        registrar("announcement", "findUnique", args);
        return h.avisos.find((a) => a.id === args.where.id) ?? null;
      },
    },
    announcementRead: {
      // SOB RLS: só as linhas do tenant da transação existem.
      findMany: async (args: {
        where: { userId: string; announcementId: { in: string[] } };
      }) => {
        registrar("announcementRead", "findMany", args);
        return h.leituras.filter(
          (l) =>
            l.tenantId === tenantDaTransacao &&
            l.userId === args.where.userId &&
            args.where.announcementId.in.includes(l.announcementId),
        );
      },
      createMany: async (args: { data: LeituraFalsa[]; skipDuplicates: boolean }) => {
        registrar("announcementRead", "createMany", args);
        for (const linha of args.data) {
          const jaTem = h.leituras.some(
            (l) =>
              l.tenantId === linha.tenantId &&
              l.announcementId === linha.announcementId &&
              l.userId === linha.userId,
          );
          if (jaTem) {
            if (!args.skipDuplicates) throw new Error("unique violation");
            continue;
          }
          h.leituras.push(linha);
        }
        return { count: args.data.length };
      },
    },
  };

  return {
    withTenant: async <T,>(tenantId: string, fn: (t: typeof tx) => Promise<T>) => {
      tenantDaTransacao = tenantId;
      return fn(tx);
    },
  };
});

const { dismissAnnouncement, getAnnouncementsForBell } = await import("@/lib/announcements");

const AGORA = new Date();
const ONTEM = new Date(AGORA.getTime() - 24 * 3600_000);
const AMANHA = new Date(AGORA.getTime() + 24 * 3600_000);

function aviso(over: Partial<AvisoFalso> = {}): AvisoFalso {
  return {
    id: "av_1",
    title: "Manutenção programada",
    body: "O sistema fica fora do ar no domingo.",
    linkLabel: null,
    linkUrl: null,
    kind: "MANUTENCAO",
    audience: { tipo: "TODOS" },
    state: "PUBLICADO",
    startsAt: ONTEM,
    endsAt: null,
    createdAt: ONTEM,
    ...over,
  };
}

beforeEach(() => {
  h.ctx = contexto();
  h.assinatura = { plan: "SOLO", status: "ACTIVE" };
  h.avisos = [];
  h.leituras = [];
  h.falhaNaLeitura = null;
  h.chamadas = [];
});

describe("segmentação — quem recebe e quem não recebe", () => {
  it("TODOS alcança a clínica", async () => {
    h.avisos = [aviso()];
    const r = await getAnnouncementsForBell(h.ctx);
    expect(r.items.map((a) => a.id)).toEqual(["av_1"]);
  });

  it("PLANO: a clínica DENTRO do segmento recebe", async () => {
    h.assinatura = { plan: "SOLO", status: "ACTIVE" };
    h.avisos = [aviso({ audience: { tipo: "PLANO", planos: ["SOLO"] } })];
    expect((await getAnnouncementsForBell(h.ctx)).items).toHaveLength(1);
  });

  it("PLANO: a clínica FORA do segmento NÃO recebe", async () => {
    h.assinatura = { plan: "PRO", status: "ACTIVE" };
    h.avisos = [aviso({ audience: { tipo: "PLANO", planos: ["SOLO"] } })];
    expect((await getAnnouncementsForBell(h.ctx)).items).toHaveLength(0);
  });

  it("STATUS_ASSINATURA: só quem está no status", async () => {
    h.avisos = [aviso({ audience: { tipo: "STATUS_ASSINATURA", status: ["PAST_DUE"] } })];
    h.assinatura = { plan: "SOLO", status: "ACTIVE" };
    expect((await getAnnouncementsForBell(h.ctx)).items).toHaveLength(0);

    h.assinatura = { plan: "SOLO", status: "PAST_DUE" };
    expect((await getAnnouncementsForBell(h.ctx)).items).toHaveLength(1);
  });

  it("clínica sem assinatura (onboarding) só recebe TODOS", async () => {
    h.assinatura = null;
    h.avisos = [
      aviso({ id: "todos", audience: { tipo: "TODOS" } }),
      aviso({ id: "plano", audience: { tipo: "PLANO", planos: ["SOLO"] } }),
    ];
    expect((await getAnnouncementsForBell(h.ctx)).items.map((a) => a.id)).toEqual(["todos"]);
  });

  it("segmentação ILEGÍVEL não mostra — o desfecho seguro é não mandar", async () => {
    // Linha editada à mão no banco, ou gravada por outra versão do código.
    h.avisos = [aviso({ audience: { tipo: "CIDADE", cidades: ["SP"] } })];
    expect((await getAnnouncementsForBell(h.ctx)).items).toHaveLength(0);
  });
});

describe("janela e estado", () => {
  it("agendado para o futuro não aparece antes de startsAt", async () => {
    h.avisos = [aviso({ startsAt: AMANHA })];
    expect((await getAnnouncementsForBell(h.ctx)).items).toHaveLength(0);
  });

  it("some depois de endsAt", async () => {
    h.avisos = [aviso({ startsAt: new Date(ONTEM.getTime() - 3600_000), endsAt: ONTEM })];
    expect((await getAnnouncementsForBell(h.ctx)).items).toHaveLength(0);
  });

  it("endsAt nulo vale indefinidamente", async () => {
    h.avisos = [aviso({ endsAt: null })];
    expect((await getAnnouncementsForBell(h.ctx)).items).toHaveLength(1);
  });

  it("rascunho e arquivado nunca chegam ao sino", async () => {
    h.avisos = [aviso({ id: "r", state: "RASCUNHO" }), aviso({ id: "a", state: "ARQUIVADO" })];
    expect((await getAnnouncementsForBell(h.ctx)).items).toHaveLength(0);
  });

  it("o corte por estado e início vai no WHERE — é o que o índice cobre", async () => {
    h.avisos = [aviso()];
    await getAnnouncementsForBell(h.ctx);
    const busca = h.chamadas.find((c) => c.modelo === "announcement" && c.metodo === "findMany");
    expect(busca?.args).toMatchObject({ where: { state: "PUBLICADO" } });
  });
});

describe("dispensar (P21) — banco, não localStorage", () => {
  it("aviso dispensado some do sino", async () => {
    h.avisos = [aviso()];
    h.leituras = [{ tenantId: "org_1", announcementId: "av_1", userId: "u_medico" }];
    expect((await getAnnouncementsForBell(h.ctx)).items).toHaveLength(0);
  });

  it("o dispensar é POR USUÁRIO: o colega continua vendo", async () => {
    h.avisos = [aviso()];
    h.leituras = [{ tenantId: "org_1", announcementId: "av_1", userId: "u_outro" }];
    expect((await getAnnouncementsForBell(h.ctx)).items).toHaveLength(1);
  });

  it("o dispensar é POR CLÍNICA: a linha de outro tenant não vale aqui", async () => {
    // O mesmo usuário pode ser membro de duas clínicas, e a RLS de
    // AnnouncementRead escopa por tenant — é por isso que o unique inclui
    // `tenantId`. Sem ele, dispensar na clínica A travaria o dispensar na B.
    h.avisos = [aviso()];
    h.leituras = [{ tenantId: "org_2", announcementId: "av_1", userId: "u_medico" }];
    expect((await getAnnouncementsForBell(h.ctx)).items).toHaveLength(1);
  });

  it("dispensar grava com tenantId e userId", async () => {
    h.avisos = [aviso()];
    expect(await dismissAnnouncement(h.ctx, "av_1")).toBe(true);
    expect(h.leituras).toEqual([
      { tenantId: "org_1", announcementId: "av_1", userId: "u_medico" },
    ]);
  });

  it("dispensar duas vezes não explode (dois cliques, duas abas, retry)", async () => {
    h.avisos = [aviso()];
    await dismissAnnouncement(h.ctx, "av_1");
    await expect(dismissAnnouncement(h.ctx, "av_1")).resolves.toBe(true);
    expect(h.leituras).toHaveLength(1);
  });

  it("dispensar aviso inexistente devolve false — erro de negócio, não 500", async () => {
    expect(await dismissAnnouncement(h.ctx, "av_fantasma")).toBe(false);
    expect(h.leituras).toHaveLength(0);
  });
});

describe("teto do sino — a notificação da clínica não pode ser empurrada para fora", () => {
  it("mostra no máximo 3, mesmo com 10 avisos ativos", async () => {
    h.avisos = Array.from({ length: 10 }, (_, i) =>
      aviso({ id: `av_${i}`, startsAt: new Date(ONTEM.getTime() + i * 1000) }),
    );
    const r = await getAnnouncementsForBell(h.ctx);
    expect(r.items).toHaveLength(3);
  });

  it("mas a contagem de não lidos conta TODOS os ativos, não só os exibidos", async () => {
    h.avisos = Array.from({ length: 10 }, (_, i) => aviso({ id: `av_${i}` }));
    const r = await getAnnouncementsForBell(h.ctx);
    expect(r.naoLidos).toBe(10);
  });

  it("o teto é aplicado DEPOIS de descartar os dispensados", async () => {
    // Se fosse antes, dispensar os três da vez mostraria um sino vazio com sete
    // avisos ainda ativos escondidos atrás do corte.
    h.avisos = Array.from({ length: 5 }, (_, i) =>
      aviso({ id: `av_${i}`, startsAt: new Date(ONTEM.getTime() + i * 1000) }),
    );
    h.leituras = ["av_4", "av_3", "av_2"].map((id) => ({
      tenantId: "org_1",
      announcementId: id,
      userId: "u_medico",
    }));
    const r = await getAnnouncementsForBell(h.ctx);
    expect(r.items.map((a) => a.id)).toEqual(["av_1", "av_0"]);
  });
});

describe("link — a URL é REVALIDADA na leitura (D56)", () => {
  it("https válido com rótulo passa", async () => {
    h.avisos = [aviso({ linkLabel: "Ver status", linkUrl: "https://status.zyma.com.br" })];
    const [a] = (await getAnnouncementsForBell(h.ctx)).items;
    expect(a?.linkUrl).toBe("https://status.zyma.com.br/");
    expect(a?.linkLabel).toBe("Ver status");
  });

  it.each([
    ["javascript:", "javascript:alert(document.cookie)"],
    ["data:", "data:text/html,<script>alert(1)</script>"],
    ["http sem TLS", "http://status.zyma.com.br"],
  ])("linha do banco com %s NÃO vira href", async (_rotulo, url) => {
    // Revalidar na leitura não é redundância com o Zod da escrita: uma linha
    // gravada antes desta regra existir — ou por um caminho que não passou pela
    // action — não pode virar `href` só porque está no banco.
    h.avisos = [aviso({ linkLabel: "Clique", linkUrl: url })];
    const [a] = (await getAnnouncementsForBell(h.ctx)).items;
    expect(a?.linkUrl).toBeNull();
    expect(a?.linkLabel).toBeNull();
  });

  it("URL sem rótulo não renderiza link — endereço cru não aparece no item", async () => {
    h.avisos = [aviso({ linkLabel: null, linkUrl: "https://status.zyma.com.br" })];
    const [a] = (await getAnnouncementsForBell(h.ctx)).items;
    expect(a?.linkUrl).toBeNull();
  });

  it("o CORPO chega intacto — quem escapa é a renderização, não esta camada", async () => {
    const corpo = '<script>alert("xss")</script>';
    h.avisos = [aviso({ body: corpo })];
    const [a] = (await getAnnouncementsForBell(h.ctx)).items;
    expect(a?.body).toBe(corpo);
  });
});

describe("falha não é fatal — o layout do (app) não pode cair por causa do sino", () => {
  it("banco fora do ar devolve vazio em vez de derrubar todas as páginas", async () => {
    const erro = vi.spyOn(console, "error").mockImplementation(() => {});
    h.falhaNaLeitura = new Error("connection terminated");
    await expect(getAnnouncementsForBell(h.ctx)).resolves.toEqual({ items: [], naoLidos: 0 });
    expect(erro).toHaveBeenCalled();
    erro.mockRestore();
  });
});
