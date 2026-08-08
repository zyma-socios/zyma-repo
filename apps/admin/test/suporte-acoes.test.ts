import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * SABOTAGEM DAS SERVER ACTIONS DO SUPORTE (SPEC-ADMIN-OPERACAO Sprint 3, 3.1).
 *
 * ─────────────────────────────────────────────────────────────────────────
 * O QUE ESTE ARQUIVO EXISTE PARA PROVAR
 *
 * Os acceptance criteria da 3.1 são todos de COMPORTAMENTO no limite, e nenhum
 * deles se prova lendo o código: "a fila volta ordenada por `lastMessageAt`
 * ascendente entre os não respondidos", "a paginação usa skip/take no BANCO,
 * não `.slice()` em memória", "auditoria que falha IMPEDE a leitura", "corpo de
 * 5.001 caracteres → 400", "falha de e-mail mantém a `SupportMessage` gravada".
 * Conferidos à mão, os cinco passam hoje e ninguém sabe deles na terça seguinte.
 *
 * Técnica igual à de `avisos-acoes.test.ts`: `server-only` vira módulo vazio e
 * `@repo/db` vira dublê. NENHUM banco é tocado.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * O DUBLÊ REGISTRA OS ARGUMENTOS, E ISSO É O PONTO
 *
 * Um dublê que só devolvesse linhas provaria que a tela renderiza — não que a
 * QUERY está certa. Aqui cada `findMany` guarda o `orderBy`, o `skip` e o
 * `take` que recebeu, e é sobre eles que os testes de paginação e ordenação
 * afirmam. É a única forma de o critério "skip/take no banco, não slice" virar
 * uma trava: um `.slice()` em memória passaria num teste que só olhasse o
 * resultado.
 */

interface TicketFalso {
  id: string;
  tenantId: string;
  category: string;
  subject: string;
  searchKey: string | null;
  status: "ABERTO" | "EM_ANDAMENTO" | "RESPONDIDO" | "FECHADO";
  assignedAdminId: string | null;
  lastMessageAt: Date;
  createdAt: Date;
}

interface ChamadaDeBusca {
  where: unknown;
  orderBy: unknown;
  skip: unknown;
  take: unknown;
}

const h = vi.hoisted(() => ({
  tickets: [] as TicketFalso[],
  mensagens: [] as { id: string; ticketId: string; authorType: string; authorId: string; body: string; createdAt: Date }[],
  auditoria: [] as { adminUserId: string; action: string; targetTenantId?: string | null; metadata?: unknown }[],
  /** Toda chamada a `supportTicket.findMany`, com os argumentos crus. */
  buscas: [] as ChamadaDeBusca[],
  /** Sabotagem: a gravação da trilha explode. */
  falhaAuditoria: null as Error | null,
  /** O que `recordAdminSupportReply` (o módulo compartilhado) devolve. */
  respostaDoModulo: null as unknown,
  /** As chamadas ao módulo compartilhado — prova que ele é REUSADO, não copiado. */
  chamadasDeResposta: [] as unknown[],
  seq: 0,
}));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/server", () => ({ after: (fn: () => unknown) => void fn() }));
vi.mock("@/lib/admin-context", () => ({
  requireAdminContext: async () => ({
    adminUserId: "adm_1",
    adminUser: { id: "adm_1", email: "op@zyma.app", name: "Op", twoFactorEnabled: true },
  }),
}));
vi.mock("@/lib/email", () => ({ sendEmail: async () => {} }));

vi.mock("@repo/db", async () => {
  // O normalizador de busca é PURO e mora num módulo sem Prisma — importá-lo de
  // verdade é o que faz o teste de acento provar alguma coisa. Um dublê dele
  // provaria que o dublê funciona.
  const { searchTermVariants } = await import("@repo/db/search-key");

  const cliente = {
    supportTicket: {
      count: async ({ where }: { where?: unknown } = {}) => filtrar(where).length,
      findMany: async (args: ChamadaDeBusca) => {
        h.buscas.push(args);
        const filtradas = ordenar(filtrar(args.where), args.orderBy);
        const skip = typeof args.skip === "number" ? args.skip : 0;
        const take = typeof args.take === "number" ? args.take : filtradas.length;
        return filtradas.slice(skip, skip + take).map((t) => ({ ...t }));
      },
      findUnique: async ({ where }: { where: { id: string } }) =>
        h.tickets.find((t) => t.id === where.id) ?? null,
      update: async ({ where, data }: { where: { id: string }; data: Partial<TicketFalso> }) => {
        const alvo = h.tickets.find((t) => t.id === where.id);
        if (!alvo) throw new Error("não encontrado");
        Object.assign(alvo, data);
        return alvo;
      },
    },
    supportMessage: {
      groupBy: async ({ where }: { where: { ticketId: { in: string[] } } }) => {
        const ids = new Set(where.ticketId.in);
        const contagem = new Map<string, number>();
        for (const m of h.mensagens) {
          if (ids.has(m.ticketId)) contagem.set(m.ticketId, (contagem.get(m.ticketId) ?? 0) + 1);
        }
        return [...contagem].map(([ticketId, n]) => ({ ticketId, _count: { _all: n } }));
      },
      findMany: async ({ where }: { where: { ticketId: string } }) =>
        h.mensagens
          .filter((m) => m.ticketId === where.ticketId)
          // O dublê ORDENA porque o código pede `createdAt asc, id asc` — sem
          // isto o teste da thread cronológica passaria pela ordem de inserção
          // no array, provando nada sobre a query.
          .sort(
            (a, b) =>
              a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id),
          )
          .map((m) => ({ ...m })),
    },
    organization: {
      findMany: async ({ where }: { where: { id: { in: string[] } } }) =>
        ORGS.filter((o) => where.id.in.includes(o.id)).map((o) => ({ ...o })),
      findUnique: async ({ where }: { where: { id: string } }) =>
        ORGS.find((o) => o.id === where.id) ?? null,
    },
    subscription: {
      findMany: async ({ where }: { where: { tenantId: { in: string[] } } }) =>
        SUBS.filter((s) => where.tenantId.in.includes(s.tenantId)).map((s) => ({ ...s })),
      findFirst: async ({ where }: { where: { tenantId: string } }) =>
        SUBS.find((s) => s.tenantId === where.tenantId) ?? null,
    },
    adminUser: {
      findMany: async () => ADMINS.map((a) => ({ ...a })),
      findUnique: async ({ where }: { where: { id: string } }) =>
        ADMINS.find((a) => a.id === where.id) ?? null,
    },
    adminAuditLog: {
      create: async ({ data }: { data: (typeof h.auditoria)[number] }) => {
        if (h.falhaAuditoria) throw h.falhaAuditoria;
        h.auditoria.push({ ...data });
        return data;
      },
    },
  };

  /** O `where` que o código monta, aplicado em memória. */
  function filtrar(where: unknown): TicketFalso[] {
    const w = (where ?? {}) as Record<string, unknown>;
    return h.tickets.filter((t) => {
      if (!casa(t, w)) return false;
      return true;
    });
  }

  function casa(t: TicketFalso, w: Record<string, unknown>): boolean {
    for (const [chave, valor] of Object.entries(w)) {
      if (chave === "AND") {
        const partes = valor as Record<string, unknown>[];
        if (!partes.every((p) => casa(t, p))) return false;
        continue;
      }
      if (chave === "OR") {
        const partes = valor as Record<string, unknown>[];
        if (!partes.some((p) => casa(t, p))) return false;
        continue;
      }
      if (chave === "status") {
        const v = valor as string | { in: string[] };
        if (typeof v === "string") {
          if (t.status !== v) return false;
        } else if (!v.in.includes(t.status)) return false;
        continue;
      }
      if (chave === "category") {
        if (t.category !== valor) return false;
        continue;
      }
      if (chave === "searchKey") {
        if (valor === null) {
          if (t.searchKey !== null) return false;
          continue;
        }
        const alvo = (valor as { contains: string }).contains;
        // O `contains` do Prisma trata `\%` e `\_` como literais — o dublê
        // desfaz o escape para comparar, que é o que o banco faria.
        const literal = alvo.replace(/\\([%_\\])/g, "$1");
        if (!(t.searchKey ?? "").includes(literal)) return false;
        continue;
      }
      if (chave === "subject") {
        const alvo = (valor as { contains: string }).contains;
        const literal = alvo.replace(/\\([%_\\])/g, "$1");
        if (!t.subject.toLowerCase().includes(literal.toLowerCase())) return false;
        continue;
      }
    }
    return true;
  }

  /** Aplica o `orderBy` do Prisma — inclusive a ordem de DECLARAÇÃO do enum. */
  function ordenar(linhas: TicketFalso[], orderBy: unknown): TicketFalso[] {
    const regras = (orderBy ?? []) as Record<string, "asc" | "desc">[];
    const PRIORIDADE = ["ABERTO", "EM_ANDAMENTO", "RESPONDIDO", "FECHADO"];
    return [...linhas].sort((a, b) => {
      for (const regra of regras) {
        const [campo, dir] = Object.entries(regra)[0] as [keyof TicketFalso, "asc" | "desc"];
        let x: number | string;
        let y: number | string;
        if (campo === "status") {
          // O Postgres ordena enum pela ordem de DECLARAÇÃO, não pelo alfabeto.
          // O dublê imita isso — sem imitar, o teste da fila provaria o oposto.
          x = PRIORIDADE.indexOf(a.status);
          y = PRIORIDADE.indexOf(b.status);
        } else if (campo === "lastMessageAt" || campo === "createdAt") {
          x = (a[campo] as Date).getTime();
          y = (b[campo] as Date).getTime();
        } else {
          x = String(a[campo]);
          y = String(b[campo]);
        }
        if (x < y) return dir === "asc" ? -1 : 1;
        if (x > y) return dir === "asc" ? 1 : -1;
      }
      return 0;
    });
  }

  const ORGS = [
    { id: "org_1", name: "Clínica Aurora", slug: "aurora", createdAt: new Date("2026-01-10") },
    { id: "org_2", name: "Clínica Boreal", slug: "boreal", createdAt: new Date("2026-02-20") },
  ];
  const SUBS = [
    { tenantId: "org_1", plan: "SOLO", status: "ACTIVE" },
    { tenantId: "org_2", plan: "PRO", status: "CANCELED" },
  ];
  const ADMINS = [
    { id: "adm_1", name: "Op" },
    { id: "adm_2", name: "Yan" },
  ];

  return {
    Prisma: {},
    searchTermVariants,
    prisma: {
      ...cliente,
      $transaction: async <T,>(fn: (tx: typeof cliente) => Promise<T>) => fn(cliente),
    },
    recordAdminSupportReply: async (input: unknown) => {
      h.chamadasDeResposta.push(input);
      return (
        h.respostaDoModulo ?? {
          ok: true,
          data: {
            messageId: `msg_${++h.seq}`,
            status: "RESPONDIDO",
            avisoCriado: true,
            avisoJaPendente: false,
          },
        }
      );
    },
  };
});

const {
  assignSupportTicket,
  changeSupportStatus,
  getSupportTicket,
  listSupportTickets,
  replyToTicket,
} = await import("@/lib/actions/support");

/* ── Fixtures ─────────────────────────────────────────────────────────────── */

const T0 = new Date("2026-08-07T12:00:00.000Z");
const horasAtras = (n: number) => new Date(T0.getTime() - n * 3600_000);

function semear(over: Partial<TicketFalso> = {}): TicketFalso {
  const t: TicketFalso = {
    id: `tk_${++h.seq}`,
    tenantId: "org_1",
    category: "PROBLEMA",
    subject: "Erro ao emitir receita",
    searchKey: "erro ao emitir receita",
    status: "ABERTO",
    assignedAdminId: null,
    lastMessageAt: horasAtras(1),
    createdAt: horasAtras(1),
    ...over,
  };
  h.tickets.push(t);
  return t;
}

beforeEach(() => {
  h.tickets = [];
  h.mensagens = [];
  h.auditoria = [];
  h.buscas = [];
  h.falhaAuditoria = null;
  h.respostaDoModulo = null;
  h.chamadasDeResposta = [];
  h.seq = 0;
});

/* ── A ordem da fila ──────────────────────────────────────────────────────── */

describe("listSupportTickets — a fila abre pelo mais antigo SEM RESPOSTA", () => {
  it("entre os não respondidos, o mais antigo vem primeiro", async () => {
    const recente = semear({ status: "ABERTO", lastMessageAt: horasAtras(2) });
    const antigo = semear({ status: "ABERTO", lastMessageAt: horasAtras(100) });
    const meio = semear({ status: "EM_ANDAMENTO", lastMessageAt: horasAtras(50) });

    const r = await listSupportTickets({});
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    // ABERTO antes de EM_ANDAMENTO (prioridade do enum), e dentro de cada um o
    // mais antigo primeiro.
    expect(r.data.rows.map((x) => x.id)).toEqual([antigo.id, recente.id, meio.id]);
  });

  it("respondido e fechado vão para o FIM, não somem", async () => {
    // Nada é escondido: um chamado fechado continua consultável na mesma fila.
    // O que muda é a ordem — quem exige ação sobe.
    const fechado = semear({ status: "FECHADO", lastMessageAt: horasAtras(500) });
    const respondido = semear({ status: "RESPONDIDO", lastMessageAt: horasAtras(400) });
    const aberto = semear({ status: "ABERTO", lastMessageAt: horasAtras(1) });

    const r = await listSupportTickets({});
    if (!r.ok) throw new Error("esperava ok");
    expect(r.data.rows.map((x) => x.id)).toEqual([aberto.id, respondido.id, fechado.id]);
  });

  it("`ord=recentes` ignora o estado e ordena só por lastMessageAt", async () => {
    const fechadoRecente = semear({ status: "FECHADO", lastMessageAt: horasAtras(1) });
    const abertoAntigo = semear({ status: "ABERTO", lastMessageAt: horasAtras(200) });

    const r = await listSupportTickets({ ord: "recentes" });
    if (!r.ok) throw new Error("esperava ok");
    expect(r.data.rows.map((x) => x.id)).toEqual([fechadoRecente.id, abertoAntigo.id]);
  });

  it("SEMPRE desempata por id — sem isso o LIMIT/OFFSET perde linha entre páginas", async () => {
    // Herança do sprint 1: 25 de 80 rodadas medidas perdiam ou duplicavam
    // cliente sem o desempate. A mesma armadilha vale aqui.
    await listSupportTickets({});
    for (const busca of h.buscas) {
      const regras = busca.orderBy as Record<string, string>[];
      expect(regras.at(-1)).toEqual({ id: "asc" });
    }
  });
});

/* ── Paginação REAL ───────────────────────────────────────────────────────── */

describe("listSupportTickets — paginação no BANCO, nunca `.slice()` em memória", () => {
  beforeEach(() => {
    for (let i = 0; i < 45; i += 1) {
      semear({ subject: `Chamado ${i}`, lastMessageAt: horasAtras(200 - i) });
    }
  });

  it("a query pede skip/take, e o take é o pageSize", async () => {
    const r = await listSupportTickets({ page: 3, pageSize: 10 });
    if (!r.ok) throw new Error("esperava ok");
    const busca = h.buscas.at(-1);
    expect(busca?.skip).toBe(20);
    expect(busca?.take).toBe(10);
    expect(r.data.rows).toHaveLength(10);
  });

  it("a página 1 também pede skip explícito (0), não omite o recorte", async () => {
    await listSupportTickets({ page: 1, pageSize: 20 });
    expect(h.buscas.at(-1)?.skip).toBe(0);
  });

  it("página além do fim volta a ÚLTIMA, não uma tela vazia sem explicação", async () => {
    const r = await listSupportTickets({ page: 99, pageSize: 20 });
    if (!r.ok) throw new Error("esperava ok");
    expect(r.data.page).toBe(3);
    expect(r.data.totalPages).toBe(3);
    expect(r.data.rows.length).toBeGreaterThan(0);
  });

  it("o total é do RECORTE inteiro, não da página", async () => {
    const r = await listSupportTickets({ page: 1, pageSize: 10 });
    if (!r.ok) throw new Error("esperava ok");
    expect(r.data.total).toBe(45);
  });
});

/* ── A busca por assunto: o B48 que não se repetiu ────────────────────────── */

describe("listSupportTickets — busca por assunto", () => {
  it("'manutenção' e 'manutencao' devolvem o MESMO conjunto", async () => {
    const alvo = semear({
      subject: "Manutenção do agendamento",
      searchKey: "manutencao do agendamento",
    });
    semear({ subject: "Outra coisa", searchKey: "outra coisa" });

    const comAcento = await listSupportTickets({ q: "manutenção" });
    const semAcento = await listSupportTickets({ q: "manutencao" });
    if (!comAcento.ok || !semAcento.ok) throw new Error("esperava ok");

    expect(comAcento.data.rows.map((r) => r.id)).toEqual([alvo.id]);
    expect(semAcento.data.rows.map((r) => r.id)).toEqual(
      comAcento.data.rows.map((r) => r.id),
    );
  });

  it("`?q=%` não devolve a base inteira — o curinga é escapado", async () => {
    semear({ subject: "Qualquer coisa", searchKey: "qualquer coisa" });
    const r = await listSupportTickets({ q: "%" });
    if (!r.ok) throw new Error("esperava ok");
    expect(r.data.rows).toHaveLength(0);
  });

  it("linha com searchKey NULA continua achável pelo assunto cru (a rede da janela de deploy)", async () => {
    // Entre aplicar a migration e subir o código, um chamado novo nasce sem
    // chave. Sumir da busca é o pior desfecho: o operador conclui que ele não
    // existe.
    const legado = semear({ subject: "Chamado Legado", searchKey: null });
    const r = await listSupportTickets({ q: "legado" });
    if (!r.ok) throw new Error("esperava ok");
    expect(r.data.rows.map((x) => x.id)).toEqual([legado.id]);
  });
});

/* ── Auditoria fail-closed ────────────────────────────────────────────────── */

describe("auditoria fail-closed — sem trilha, sem dado", () => {
  it("a trilha é gravada ANTES da query, não depois", async () => {
    semear();
    await listSupportTickets({});
    // Se a auditoria viesse depois, um erro na query deixaria a leitura sem
    // rastro. A ordem é observável: com a trilha explodindo, a busca nem roda.
    h.buscas = [];
    h.falhaAuditoria = new Error("trilha indisponível");
    await listSupportTickets({});
    expect(h.buscas).toHaveLength(0);
  });

  it("auditoria que falha IMPEDE a leitura da fila — nada de dado vaza", async () => {
    semear();
    h.falhaAuditoria = new Error("trilha indisponível");
    const r = await listSupportTickets({});
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.code).toBe("internal");
    // A mensagem não vaza o erro interno.
    expect(r.error).not.toContain("trilha indisponível");
  });

  it("auditoria que falha IMPEDE a leitura de um chamado", async () => {
    const t = semear();
    h.falhaAuditoria = new Error("trilha indisponível");
    const r = await getSupportTicket(t.id);
    expect(r.ok).toBe(false);
  });

  it("a trilha da fila registra o RECORTE, sem assunto nem corpo", async () => {
    semear({ subject: "Assunto com dado sensível", searchKey: "assunto com dado sensivel" });
    await listSupportTickets({ q: "assunto", status: "ABERTO", category: "PROBLEMA" });
    const linha = h.auditoria.find((a) => a.action === "support.queue_listed");
    expect(linha).toBeDefined();
    const meta = linha?.metadata as Record<string, unknown>;
    // O termo BUSCADO entra (é o que o operador digitou); o assunto do chamado,
    // não. A `AdminAuditLog` é append-only e vive para sempre.
    expect(meta.search).toBe("assunto");
    expect(JSON.stringify(meta)).not.toContain("dado sensível");
  });
});

/* ── Responder ────────────────────────────────────────────────────────────── */

describe("replyToTicket", () => {
  it("corpo de 5.001 caracteres → 400, antes de tocar o banco", async () => {
    const t = semear();
    const r = await replyToTicket({ ticketId: t.id, body: "a".repeat(5001) });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.code).toBe("validation");
    expect(h.chamadasDeResposta).toHaveLength(0);
  });

  it("5.000 caracteres passam", async () => {
    const t = semear();
    const r = await replyToTicket({ ticketId: t.id, body: "a".repeat(5000) });
    expect(r.ok).toBe(true);
  });

  it("REUSA o módulo compartilhado, com o tenant resolvido do chamado", async () => {
    // A transação não é copiada no painel: é a MESMA de `@repo/db/support-reply`
    // que o `apps/web` chama. E o `tenantId` sai do ticket, nunca do cliente.
    const t = semear({ tenantId: "org_2" });
    await replyToTicket({ ticketId: t.id, body: "Corrigido, pode tentar de novo." });
    expect(h.chamadasDeResposta).toHaveLength(1);
    expect(h.chamadasDeResposta[0]).toMatchObject({
      tenantId: "org_2",
      ticketId: t.id,
      adminUserId: "adm_1",
    });
  });

  it("chamado inexistente → 404, e o módulo nem é chamado", async () => {
    const r = await replyToTicket({ ticketId: "tk_fantasma", body: "oi" });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.code).toBe("not_found");
    expect(h.chamadasDeResposta).toHaveLength(0);
  });

  it("a trilha do painel NÃO carrega o corpo da resposta", async () => {
    const t = semear();
    await replyToTicket({ ticketId: t.id, body: "Texto que não pode ir para a trilha." });
    const linha = h.auditoria.find((a) => a.action === "support.replied");
    expect(linha).toBeDefined();
    expect(JSON.stringify(linha?.metadata)).not.toContain("não pode ir");
    // O TAMANHO entra: responde "houve resposta de verdade?" sem uma letra do
    // conteúdo.
    expect((linha?.metadata as Record<string, unknown>).caracteres).toBe(36);
  });

  it("responder com `novoStatus` gera DUAS linhas de trilha — responder e mudar estado", async () => {
    // "Respondi" e "respondi e fechei" são fatos diferentes para quem audita.
    const t = semear();
    await replyToTicket({ ticketId: t.id, body: "Resolvido.", novoStatus: "FECHADO" });
    const acoes = h.auditoria.map((a) => a.action);
    expect(acoes).toContain("support.replied");
    expect(acoes).toContain("support.status_changed");
    expect(h.tickets.find((x) => x.id === t.id)?.status).toBe("FECHADO");
  });

  it("responder SEM `novoStatus` não gera linha de mudança de estado", async () => {
    const t = semear();
    await replyToTicket({ ticketId: t.id, body: "Estamos vendo." });
    expect(h.auditoria.map((a) => a.action)).not.toContain("support.status_changed");
  });

  it("o módulo devolvendo `nao_encontrado` vira 404, não 500", async () => {
    const t = semear();
    h.respostaDoModulo = { ok: false, error: "nao_encontrado" };
    const r = await replyToTicket({ ticketId: t.id, body: "oi" });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.code).toBe("not_found");
  });
});

/* ── Estado e atribuição ──────────────────────────────────────────────────── */

describe("changeSupportStatus", () => {
  it("muda o estado e deixa trilha", async () => {
    const t = semear({ status: "ABERTO" });
    const r = await changeSupportStatus({ ticketId: t.id, status: "EM_ANDAMENTO" });
    expect(r.ok).toBe(true);
    expect(h.tickets.find((x) => x.id === t.id)?.status).toBe("EM_ANDAMENTO");
    expect(h.auditoria.map((a) => a.action)).toContain("support.status_changed");
  });

  it("pedir o estado que JÁ vale é no-op — não polui a trilha", async () => {
    const t = semear({ status: "FECHADO" });
    const r = await changeSupportStatus({ ticketId: t.id, status: "FECHADO" });
    expect(r.ok).toBe(true);
    expect(h.auditoria).toHaveLength(0);
  });

  it("chamado inexistente → 404", async () => {
    const r = await changeSupportStatus({ ticketId: "tk_fantasma", status: "FECHADO" });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.code).toBe("not_found");
  });
});

describe("assignSupportTicket", () => {
  it("atribui e devolve o nome resolvido", async () => {
    const t = semear();
    const r = await assignSupportTicket({ ticketId: t.id, adminUserId: "adm_2" });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data).toEqual({ assignedAdminId: "adm_2", assignedAdminNome: "Yan" });
    expect(h.auditoria.map((a) => a.action)).toContain("support.assigned");
  });

  it("soltar o chamado é atribuir a ninguém", async () => {
    const t = semear({ assignedAdminId: "adm_2" });
    const r = await assignSupportTicket({ ticketId: t.id });
    expect(r.ok).toBe(true);
    expect(h.tickets.find((x) => x.id === t.id)?.assignedAdminId).toBeNull();
  });

  it("admin inexistente → 400, e o chamado NÃO fica com dono fantasma", async () => {
    // O campo não tem FK de propósito (o domínio de auth do backoffice é
    // isolado), então quem checa é o código — senão a coluna ficaria com um id
    // que não resolve nome nenhum, sem nada dizendo por quê.
    const t = semear();
    const r = await assignSupportTicket({ ticketId: t.id, adminUserId: "adm_fantasma" });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.code).toBe("validation");
    expect(h.tickets.find((x) => x.id === t.id)?.assignedAdminId).toBeNull();
  });
});

/* ── O detalhe ────────────────────────────────────────────────────────────── */

describe("getSupportTicket", () => {
  it("devolve a thread em ordem cronológica e o contexto comercial da clínica", async () => {
    const t = semear({ tenantId: "org_2" });
    h.mensagens.push(
      {
        id: "m2",
        ticketId: t.id,
        authorType: "ADMIN",
        authorId: "adm_2",
        body: "Segunda",
        createdAt: horasAtras(1),
      },
      {
        id: "m1",
        ticketId: t.id,
        authorType: "USUARIO",
        authorId: "user_1",
        body: "Primeira",
        createdAt: horasAtras(5),
      },
    );

    const r = await getSupportTicket(t.id);
    if (!r.ok) throw new Error("esperava ok");
    expect(r.data.thread.map((m) => m.body)).toEqual(["Primeira", "Segunda"]);
    expect(r.data.clinica).toMatchObject({
      tenantId: "org_2",
      nome: "Clínica Boreal",
      plano: "PRO",
      statusAssinatura: "CANCELED",
    });
  });

  it("mensagem da CLÍNICA não traz nome de pessoa; a da Zyma traz o do admin", async () => {
    // Invariante 7 do AGENTS: `user` está fora do allowlist do painel. A UI
    // rotula a mensagem da clínica com o nome da CLÍNICA.
    const t = semear();
    h.mensagens.push(
      {
        id: "m1",
        ticketId: t.id,
        authorType: "USUARIO",
        authorId: "user_1",
        body: "oi",
        createdAt: horasAtras(2),
      },
      {
        id: "m2",
        ticketId: t.id,
        authorType: "ADMIN",
        authorId: "adm_2",
        body: "olá",
        createdAt: horasAtras(1),
      },
    );
    const r = await getSupportTicket(t.id);
    if (!r.ok) throw new Error("esperava ok");
    expect(r.data.thread[0]?.autorNome).toBeNull();
    expect(r.data.thread[1]?.autorNome).toBe("Yan");
  });

  it("chamado de clínica CANCELADA continua acessível, com o status para o selo (P22)", async () => {
    const t = semear({ tenantId: "org_2" });
    const r = await getSupportTicket(t.id);
    if (!r.ok) throw new Error("esperava ok");
    expect(r.data.statusAssinatura).toBe("CANCELED");
  });

  it("id inexistente → 404 amigável, nunca 500", async () => {
    const r = await getSupportTicket("tk_fantasma");
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.code).toBe("not_found");
  });

  it("id vazio é recusado na borda", async () => {
    const r = await getSupportTicket("");
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.code).toBe("validation");
  });
});

/* ── A P22 na fila ────────────────────────────────────────────────────────── */

describe("P22 — chamado de clínica cancelada CONTINUA na fila", () => {
  it("aparece na listagem, com o status da assinatura para o selo", async () => {
    // Quem cancelou pode ter cancelado POR CAUSA do problema do chamado. O selo
    // calibra o tom da resposta, não despriorizada — e a ordem prova isso: ele
    // continua sujeito à mesma regra de "mais antigo primeiro".
    const cancelada = semear({ tenantId: "org_2", lastMessageAt: horasAtras(100) });
    const ativa = semear({ tenantId: "org_1", lastMessageAt: horasAtras(10) });

    const r = await listSupportTickets({});
    if (!r.ok) throw new Error("esperava ok");
    expect(r.data.rows.map((x) => x.id)).toEqual([cancelada.id, ativa.id]);
    expect(r.data.rows[0]?.statusAssinatura).toBe("CANCELED");
  });
});

/* ── A contagem do cabeçalho ──────────────────────────────────────────────── */

describe("o número que abre a tela", () => {
  it("`aguardando` conta só ABERTO e EM_ANDAMENTO, dentro do recorte", async () => {
    semear({ status: "ABERTO" });
    semear({ status: "EM_ANDAMENTO" });
    semear({ status: "RESPONDIDO" });
    semear({ status: "FECHADO" });

    const r = await listSupportTickets({});
    if (!r.ok) throw new Error("esperava ok");
    expect(r.data.total).toBe(4);
    expect(r.data.aguardando).toBe(2);
  });

  it("com filtro, `aguardando` respeita o MESMO recorte", async () => {
    semear({ status: "ABERTO", category: "PROBLEMA" });
    semear({ status: "ABERTO", category: "DUVIDA" });
    const r = await listSupportTickets({ category: "DUVIDA" });
    if (!r.ok) throw new Error("esperava ok");
    expect(r.data.total).toBe(1);
    expect(r.data.aguardando).toBe(1);
  });
});
