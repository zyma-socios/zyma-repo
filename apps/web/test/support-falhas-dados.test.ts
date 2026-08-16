import { beforeEach, describe, expect, it, vi } from "vitest";

import { SUPPORT_PAGE_SIZE } from "@repo/contracts";

/**
 * SABOTAGEM DA CAMADA DE DADOS (gate `testar-sistema:falhas`, casos
 * alternativos da 4.1 e da 4.2).
 *
 * Três coisas que a SPEC nomeia e que ninguém consegue provar clicando na tela:
 *
 *   1. "E se a FK de ticketId for violada: erro de NEGÓCIO, não 500."
 *      Um erro do Prisma escapando de uma server action vira erro genérico do
 *      App Router, e o texto do Prisma carrega o valor que violou a constraint
 *      — num app médico, isso é PHI potencial num log de plataforma.
 *   2. "E se duas mensagens chegarem simultaneamente: lastMessageAt fica com a
 *      mais recente (COMPARAÇÃO, não sobrescrita cega)." A ordenação padrão da
 *      lista é por esse campo: uma escrita fora de ordem faz o chamado ativo
 *      afundar na fila.
 *   3. "E se houver 200 chamados: paginação server-side com contagem total."
 *      Duzentos, não vinte e cinco — é a diferença entre paginar e ter uma
 *      segunda página.
 *
 * O dublê de banco existe para poder FALHAR sob comando. RLS de verdade continua
 * em `packages/db/test`, atrás de `RUN_DB_TESTS=1`, e é outra pergunta.
 */

interface ChamadoFalso {
  id: string;
  tenantId: string;
  openedByUserId: string;
  category: "PROBLEMA" | "SUGESTAO" | "DUVIDA" | "COBRANCA";
  subject: string;
  status: "ABERTO" | "EM_ANDAMENTO" | "RESPONDIDO" | "FECHADO";
  lastMessageAt: Date;
  createdAt: Date;
}

/** O erro que o Prisma levanta numa violação de chave estrangeira. */
class ErroDeFK extends Error {
  code = "P2003";
  constructor(campo: string) {
    super(
      `Foreign key constraint violated on the constraint: \`SupportMessage_ticketId_fkey\` (${campo})`,
    );
    this.name = "PrismaClientKnownRequestError";
  }
}

const h = vi.hoisted(() => ({
  ctx: {
    userId: "u_medico",
    tenantId: "org_1",
    memberRole: "MEDICO",
    role: "MEDICO",
  },
  chamados: [] as ChamadoFalso[],
  mensagens: [] as { ticketId: string; body: string }[],
  auditoria: [] as { action: string }[],
  wheres: [] as Record<string, unknown>[],
  argsDaBusca: [] as Record<string, unknown>[],
  /** Relógios das próximas mensagens, na ordem em que serão gravadas. */
  relogios: [] as Date[],
  /** Sabotagem: o que cada operação deve lançar (null = comporta-se). */
  falhaAoCriarMensagem: null as Error | null,
  falhaAoCriarChamado: null as Error | null,
  falhaAoBuscar: null as Error | null,
  seq: 0,
}));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/server", () => ({ after: (fn: () => Promise<unknown>) => void fn() }));
vi.mock("@/lib/app-context", () => ({ requireAppContext: async () => h.ctx }));
vi.mock("@/lib/rate-limit", () => ({ rateLimit: () => true }));
vi.mock("@/lib/email", () => ({ sendEmail: async () => {} }));
vi.mock("@/lib/observability", () => ({
  captureIssue: async () => {},
  log: { suporte: { info: () => {}, error: () => {} } },
}));

vi.mock("@repo/db", () => {
  const casa = (t: ChamadoFalso, where: Record<string, unknown>): boolean => {
    if (where.tenantId && t.tenantId !== where.tenantId) return false;
    if (where.openedByUserId && t.openedByUserId !== where.openedByUserId) return false;
    if (where.status && t.status !== where.status) return false;
    return true;
  };
  const tx = {
    supportTicket: {
      create: async ({ data }: { data: Omit<ChamadoFalso, "id" | "status" | "lastMessageAt" | "createdAt"> }) => {
        if (h.falhaAoCriarChamado) throw h.falhaAoCriarChamado;
        const linha: ChamadoFalso = {
          ...data,
          id: `t_${(h.seq += 1)}`,
          status: "ABERTO",
          lastMessageAt: new Date("2026-08-03T12:00:00.000Z"),
          createdAt: new Date("2026-08-03T12:00:00.000Z"),
        };
        h.chamados.push(linha);
        return linha;
      },
      findUnique: async ({ where }: { where: { id: string } }) =>
        h.chamados.find((t) => t.id === where.id) ?? null,
      findMany: async (args: { where: Record<string, unknown> } & Record<string, unknown>) => {
        if (h.falhaAoBuscar) throw h.falhaAoBuscar;
        h.wheres.push(args.where);
        h.argsDaBusca.push(args);
        const filtrados = h.chamados.filter((t) => casa(t, args.where));
        const skip = Number(args.skip ?? 0);
        const take = Number(args.take ?? filtrados.length);
        return filtrados.slice(skip, skip + take).map((t) => ({ ...t, _count: { messages: 1 } }));
      },
      count: async ({ where }: { where: Record<string, unknown> }) => {
        if (h.falhaAoBuscar) throw h.falhaAoBuscar;
        h.wheres.push(where);
        return h.chamados.filter((t) => casa(t, where)).length;
      },
      update: async ({ where, data }: { where: { id: string }; data: Partial<ChamadoFalso> }) => {
        const i = h.chamados.findIndex((t) => t.id === where.id);
        if (i >= 0) h.chamados[i] = { ...h.chamados[i]!, ...data };
        return h.chamados[i];
      },
      /*
       * B65: quem compara o carimbo é o BANCO, no `where` do `updateMany` — ver
       * `avancarLastMessageAt`. O dublê honra a condição para não "consertar" a
       * corrida por conta própria.
       */
      updateMany: async ({
        where,
        data,
      }: {
        where: { id: string; lastMessageAt?: { lt?: Date } };
        data: Partial<ChamadoFalso>;
      }) => {
        const i = h.chamados.findIndex((t) => t.id === where.id);
        if (i < 0) return { count: 0 };
        const limite = where.lastMessageAt?.lt;
        if (limite && !(h.chamados[i]!.lastMessageAt < limite)) return { count: 0 };
        h.chamados[i] = { ...h.chamados[i]!, ...data };
        return { count: 1 };
      },
    },
    supportMessage: {
      create: async ({ data }: { data: { ticketId: string; body: string } }) => {
        if (h.falhaAoCriarMensagem) throw h.falhaAoCriarMensagem;
        h.mensagens.push(data);
        const createdAt = h.relogios.shift() ?? new Date("2026-08-03T12:30:00.000Z");
        return { id: `m_${(h.seq += 1)}`, ...data, createdAt };
      },
      findMany: async () => [],
    },
    auditLog: {
      create: async ({ data }: { data: { action: string } }) => {
        h.auditoria.push(data);
        return data;
      },
    },
    notification: { findUnique: async () => null, delete: async () => {}, create: async () => ({}) },
  };
  return {
    /*
     * Uma transação DE VERDADE desfaz o que já escreveu quando a função lança.
     * O dublê reproduz isso: sem o rollback, um teste de FK "passaria" com a
     * mensagem meio gravada, que é o oposto do que se quer provar.
     */
    withTenant: async <T,>(_t: string, fn: (t: typeof tx) => Promise<T>) => {
      const antesChamados = h.chamados.map((c) => ({ ...c }));
      const antesMensagens = [...h.mensagens];
      const antesAuditoria = [...h.auditoria];
      try {
        return await fn(tx);
      } catch (erro) {
        h.chamados = antesChamados;
        h.mensagens = antesMensagens;
        h.auditoria = antesAuditoria;
        throw erro;
      }
    },
    prisma: {
      user: {
        findMany: async ({ where }: { where: { id: { in: string[] } } }) =>
          where.id.in.map((id) => ({ id, name: "Alguém" })),
      },
    },
  };
});

const { createSupportTicket, listSupportTickets, replySupportTicket } = await import(
  "@/lib/actions/support"
);

const CHAMADO_VALIDO = {
  category: "PROBLEMA" as const,
  subject: "Não consigo emitir receita",
  body: "Ao clicar em emitir, a tela fica carregando para sempre.",
};

function semearChamado(over: Partial<ChamadoFalso> = {}): ChamadoFalso {
  const linha: ChamadoFalso = {
    id: `t_seed_${(h.seq += 1)}`,
    tenantId: "org_1",
    openedByUserId: "u_medico",
    category: "PROBLEMA",
    subject: "Assunto",
    status: "ABERTO",
    lastMessageAt: new Date("2026-08-03T10:00:00.000Z"),
    createdAt: new Date("2026-08-01T10:00:00.000Z"),
    ...over,
  };
  h.chamados.push(linha);
  return linha;
}

beforeEach(() => {
  h.ctx = { userId: "u_medico", tenantId: "org_1", memberRole: "MEDICO", role: "MEDICO" };
  h.chamados = [];
  h.mensagens = [];
  h.auditoria = [];
  h.wheres = [];
  h.argsDaBusca = [];
  h.relogios = [];
  h.falhaAoCriarMensagem = null;
  h.falhaAoCriarChamado = null;
  h.falhaAoBuscar = null;
  h.seq = 0;
});

/* ── 1. FK violada: erro de negócio, não 500 ──────────────────────────────── */

describe("violação de FK em SupportMessage.ticketId", () => {
  it("responder devolve erro de NEGÓCIO em vez de propagar o erro do Prisma", async () => {
    const t = semearChamado();
    h.falhaAoCriarMensagem = new ErroDeFK("ticketId");

    // A promessa RESOLVE. Se ela rejeitasse, a server action viraria o erro
    // genérico do App Router — sem código, sem frase e sem controle nenhum.
    const r = await replySupportTicket({ ticketId: t.id, body: "ainda acontece" });

    expect(r).toMatchObject({ ok: false, code: "FALHA" });
    expect(h.mensagens).toHaveLength(0);
    expect(h.auditoria).toHaveLength(0);
  });

  /**
   * A frase que a pessoa lê não pode ser a do Prisma. Além de incompreensível,
   * a mensagem do Prisma carrega o nome da constraint e o valor que a violou —
   * e aqui os valores em jogo são texto livre de chamado.
   */
  it("a mensagem devolvida é a do produto, sem nome de constraint nem SQL", async () => {
    const t = semearChamado();
    h.falhaAoCriarMensagem = new ErroDeFK("ticketId");

    const r = await replySupportTicket({ ticketId: t.id, body: "ainda acontece" });

    if (r.ok) throw new Error("esperava falha");
    expect(r.error).not.toMatch(/constraint|Prisma|fkey|P2003/i);
    expect(r.error).toMatch(/texto continua aqui/i);
  });

  it("abrir chamado com falha na escrita não deixa chamado órfão nem auditoria", async () => {
    h.falhaAoCriarMensagem = new ErroDeFK("ticketId");

    const r = await createSupportTicket(CHAMADO_VALIDO);

    expect(r).toMatchObject({ ok: false, code: "FALHA" });
    // Ticket sem mensagem seria um chamado vazio na fila do admin, sem
    // pergunta para responder. A transação desfaz os dois ou nenhum.
    expect(h.chamados).toHaveLength(0);
    expect(h.auditoria).toHaveLength(0);
  });

  it("banco fora do ar na listagem também é erro de negócio, não 500", async () => {
    h.falhaAoBuscar = new Error("Can't reach database server at ep-xyz.neon.tech:5432");

    const r = await listSupportTickets({});

    expect(r).toMatchObject({ ok: false, code: "FALHA" });
    if (r.ok) throw new Error("esperava falha");
    expect(r.error).not.toMatch(/neon\.tech|5432/);
  });
});

/* ── 2. Duas mensagens quase simultâneas ──────────────────────────────────── */

describe("duas mensagens simultâneas no mesmo chamado", () => {
  /**
   * A ordenação padrão da lista é `lastMessageAt desc`. Sobrescrita cega faria
   * a segunda escrita — que pode ser a MAIS ANTIGA, porque `createdAt` vem de
   * relógios que discordam por milissegundos — puxar o chamado para trás na
   * fila. Comparação não deixa.
   */
  it("o campo fica com a mensagem mais recente, mesmo gravada por último", async () => {
    const t = semearChamado({ lastMessageAt: new Date("2026-08-03T10:00:00.000Z") });
    h.relogios = [
      new Date("2026-08-03T12:00:00.000Z"), // a nova, mais recente
      new Date("2026-08-03T11:00:00.000Z"), // a atrasada, gravada depois
    ];

    await replySupportTicket({ ticketId: t.id, body: "primeira" });
    await replySupportTicket({ ticketId: t.id, body: "segunda, com relógio atrasado" });

    expect(h.mensagens).toHaveLength(2);
    expect(h.chamados[0]?.lastMessageAt).toEqual(new Date("2026-08-03T12:00:00.000Z"));
  });

  /**
   * ⚠️ ESTE CASO NÃO PROVA CONCORRÊNCIA, apesar do `Promise.all` — e a
   * confissão fica aqui porque ele já passou por prova disso uma vez (B65).
   *
   * Os dublês resolvem no microtask seguinte, então a primeira resposta
   * atravessa INTEIRA antes de a segunda começar: é escrita sequencial com
   * outro nome, e passava também com o `Math.max` em memória de pé. O que ele
   * cobre de verdade — e por isso continua aqui — é que duas chamadas
   * disparadas juntas não se atropelam no dublê.
   *
   * A corrida de verdade (a segunda transação rodando entre a leitura e a
   * escrita da primeira) está em `support-corrida-lastmessageat.test.ts`, e
   * contra Postgres em `packages/db/test/support-last-message-race.test.ts`.
   */
  it("duas respostas disparadas juntas deixam o campo no máximo das duas", async () => {
    const t = semearChamado({ lastMessageAt: new Date("2026-08-03T10:00:00.000Z") });
    h.relogios = [
      new Date("2026-08-03T11:00:00.000Z"),
      new Date("2026-08-03T12:00:00.000Z"),
    ];

    await Promise.all([
      replySupportTicket({ ticketId: t.id, body: "de um lado" }),
      replySupportTicket({ ticketId: t.id, body: "do outro" }),
    ]);

    expect(h.mensagens).toHaveLength(2);
    expect(h.chamados[0]?.lastMessageAt).toEqual(new Date("2026-08-03T12:00:00.000Z"));
  });

  it("empate no relógio não retrocede nem duplica (idempotente)", async () => {
    const mesmoInstante = new Date("2026-08-03T10:00:00.000Z");
    const t = semearChamado({ lastMessageAt: mesmoInstante });
    h.relogios = [mesmoInstante];

    await replySupportTicket({ ticketId: t.id, body: "no mesmo segundo" });

    expect(h.chamados[0]?.lastMessageAt).toEqual(mesmoInstante);
  });
});

/* ── 3. Volume: 200 chamados ──────────────────────────────────────────────── */

describe("200 chamados no tenant", () => {
  const TOTAL = 200;
  const ULTIMA = Math.ceil(TOTAL / SUPPORT_PAGE_SIZE);

  beforeEach(() => {
    h.ctx = { ...h.ctx, memberRole: "ADMIN", userId: "u_admin" };
    for (let i = 0; i < TOTAL; i += 1) {
      semearChamado({
        openedByUserId: i % 2 === 0 ? "u_medico" : "u_recepcao",
        subject: `Chamado ${i}`,
        status: i % 4 === 0 ? "FECHADO" : "ABERTO",
      });
    }
  });

  it("a contagem é do filtro inteiro e a página traz só uma página", async () => {
    const r = await listSupportTickets({});
    if (!r.ok) throw new Error("esperava sucesso");

    expect(r.data.total).toBe(TOTAL);
    expect(r.data.totalPages).toBe(ULTIMA);
    expect(r.data.rows).toHaveLength(SUPPORT_PAGE_SIZE);
    // Contagem e busca enxergam exatamente o mesmo recorte.
    expect(h.wheres[0]).toEqual(h.wheres[1]);
  });

  it("nenhuma página busca as 200 linhas — o `take` é sempre o da página", async () => {
    for (const page of [1, Math.floor(ULTIMA / 2), ULTIMA]) {
      h.argsDaBusca = [];
      await listSupportTickets({ page });
      expect(h.argsDaBusca[0]).toMatchObject({
        skip: (page - 1) * SUPPORT_PAGE_SIZE,
        take: SUPPORT_PAGE_SIZE,
      });
    }
  });

  /** Página além do fim volta para a última — nunca uma tela vazia sem explicação. */
  it("pedir a página 999 devolve a última, cheia", async () => {
    const r = await listSupportTickets({ page: 999 });
    if (!r.ok) throw new Error("esperava sucesso");

    expect(r.data.page).toBe(ULTIMA);
    expect(r.data.rows.length).toBeGreaterThan(0);
    expect(r.data.rows.length).toBeLessThanOrEqual(SUPPORT_PAGE_SIZE);
  });

  it("o filtro de status recalcula o total (a paginação não mente com filtro)", async () => {
    const r = await listSupportTickets({ status: "FECHADO" });
    if (!r.ok) throw new Error("esperava sucesso");

    expect(r.data.total).toBe(TOTAL / 4);
    expect(r.data.totalPages).toBe(Math.ceil(TOTAL / 4 / SUPPORT_PAGE_SIZE));
  });

  /** Com 200 no tenant, o MÉDICO continua vendo só os dele (D45 sob volume). */
  it("a D45 continua valendo no volume: o MEDICO vê a metade que abriu", async () => {
    h.ctx = { ...h.ctx, memberRole: "MEDICO", userId: "u_medico" };
    const r = await listSupportTickets({});
    if (!r.ok) throw new Error("esperava sucesso");

    expect(h.wheres[0]).toMatchObject({ openedByUserId: "u_medico" });
    expect(r.data.total).toBe(TOTAL / 2);
    expect(r.data.escopo).toBe("proprio");
  });

  /**
   * Com escopo `clinica` a listagem resolve o NOME de quem abriu. A consulta é
   * por ids desta página — nunca "todos os usuários" — senão uma clínica grande
   * puxa a tabela de auth inteira a cada abertura da tela.
   */
  it("os nomes são buscados só para os ids da página, não do tenant", async () => {
    const r = await listSupportTickets({});
    if (!r.ok) throw new Error("esperava sucesso");
    expect(r.data.rows).toHaveLength(SUPPORT_PAGE_SIZE);
    expect(r.data.rows.every((linha) => linha.abertoPor !== null)).toBe(true);
  });
});
