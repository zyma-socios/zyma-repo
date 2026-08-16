import { beforeEach, describe, expect, it, vi } from "vitest";

import { SUPPORT_BODY_MAX, SUPPORT_PAGE_SIZE } from "@repo/contracts";

/**
 * SERVER ACTIONS DO SUPORTE sob teste (sprint 4, `api_spec`).
 *
 * O alvo é o que a `api_spec` promete e um gate de segurança vai cobrar:
 *
 *   • o filtro de D45 está no `where` da QUERY (o teste inspeciona o argumento
 *     que chega ao Prisma — é a diferença entre esconder no cliente e não
 *     buscar), com o `escopo` certo na resposta;
 *   • os três casos de 404 devolvem a MESMA coisa, texto e código — 403 (ou uma
 *     frase diferente) confirmaria que o recurso existe;
 *   • o teto de 5.000 caracteres e os limites de assunto valem no SERVIDOR;
 *   • chamado FECHADO devolve 422 e só reabre quando pedem.
 *
 * O banco é dublê: RLS de verdade tem suíte própria em `packages/db/test`. O que
 * se prova aqui é a camada de APLICAÇÃO por cima dele — a que o RLS não cobre,
 * porque para o Postgres a secretária e o médico da mesma clínica são o mesmo
 * tenant.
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

const h = vi.hoisted(() => ({
  ctx: {
    userId: "u_medico",
    userName: "Dra. Ana",
    userEmail: "ana@clinica.test",
    tenantId: "org_1",
    clinicName: "Clínica Bem Viver",
    role: "MEDICO",
    memberRole: "MEDICO",
  },
  opcoesDoContexto: [] as unknown[],
  permitirRate: true,
  chamados: [] as ChamadoFalso[],
  mensagens: [] as { ticketId: string; authorType: string; authorId: string; body: string }[],
  auditoria: [] as { action: string; metadata: Record<string, unknown> }[],
  /** Todo `where` que chegou ao Prisma — o coração do teste de D45. */
  wheres: [] as Record<string, unknown>[],
  /** Todo e-mail que saiu — o coração do teste de "PHI não atravessa". */
  emails: [] as { to: string; subject: string; text: string; html?: string }[],
  argsDaBusca: [] as Record<string, unknown>[],
  seq: 0,
}));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/server", () => ({ after: (fn: () => Promise<unknown>) => void fn() }));

vi.mock("@/lib/app-context", () => ({
  requireAppContext: async (opcoes?: unknown) => {
    h.opcoesDoContexto.push(opcoes);
    return h.ctx;
  },
}));

vi.mock("@/lib/rate-limit", () => ({
  rateLimit: () => h.permitirRate,
}));

// CAPTURA em vez de descartar: é o que permite assertar que o assunto e o
// corpo do chamado NÃO atravessam para a caixa da Zyma.
vi.mock("@/lib/email", () => ({
  sendEmail: async (m: { to: string; subject: string; text: string; html?: string }) => {
    h.emails.push(m);
  },
}));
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
        h.wheres.push(args.where);
        h.argsDaBusca.push(args);
        const filtrados = h.chamados.filter((t) => casa(t, args.where));
        const skip = Number(args.skip ?? 0);
        const take = Number(args.take ?? filtrados.length);
        return filtrados
          .slice(skip, skip + take)
          .map((t) => ({ ...t, _count: { messages: 1 } }));
      },
      count: async ({ where }: { where: Record<string, unknown> }) => {
        h.wheres.push(where);
        return h.chamados.filter((t) => casa(t, where)).length;
      },
      update: async ({ where, data }: { where: { id: string }; data: Partial<ChamadoFalso> }) => {
        const i = h.chamados.findIndex((t) => t.id === where.id);
        if (i >= 0) h.chamados[i] = { ...h.chamados[i]!, ...data };
        return h.chamados[i];
      },
      /*
       * B65: o carimbo da thread passou a ser escrito por `avancarLastMessageAt`
       * (`@repo/db/support-reply`), que compara NO BANCO —
       * `updateMany({ where: { id, lastMessageAt: { lt } } })`. O dublê precisa
       * honrar a condição, senão ele "conserta" a corrida por conta própria e a
       * suíte para de medir o que existe. A corrida em si é medida em
       * `support-corrida-lastmessageat.test.ts`.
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
      create: async ({ data }: { data: (typeof h.mensagens)[number] }) => {
        h.mensagens.push(data);
        return { id: `m_${(h.seq += 1)}`, ...data, createdAt: new Date("2026-08-03T12:30:00.000Z") };
      },
      findMany: async () => [],
    },
    auditLog: {
      create: async ({ data }: { data: (typeof h.auditoria)[number] }) => {
        h.auditoria.push(data);
        return data;
      },
    },
    notification: {
      findUnique: async () => null,
      delete: async () => {},
      create: async () => ({}),
    },
  };
  return {
    withTenant: async <T,>(_tenantId: string, fn: (t: typeof tx) => Promise<T>) => fn(tx),
    prisma: {
      user: {
        findMany: async ({ where }: { where: { id: { in: string[] } } }) =>
          where.id.in.map((id) => ({ id, name: id === "u_medico" ? "Dra. Ana" : "Recepção" })),
      },
      // O aviso interno de abertura resolve o nome da clínica pelo cliente
      // BASE: `organization` é da camada de auth, fora do RLS de domínio.
      organization: {
        findUnique: async () => ({ name: "Clínica Bem Viver" }),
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
  h.ctx = {
    userId: "u_medico",
    userName: "Dra. Ana",
    userEmail: "ana@clinica.test",
    tenantId: "org_1",
    clinicName: "Clínica Bem Viver",
    role: "MEDICO",
    memberRole: "MEDICO",
  };
  h.opcoesDoContexto = [];
  h.permitirRate = true;
  h.chamados = [];
  h.mensagens = [];
  h.auditoria = [];
  h.wheres = [];
  h.argsDaBusca = [];
  h.emails = [];
  h.seq = 0;
  // A caixa da Zyma configurada: sem ela o aviso de abertura é PULADO, e os
  // testes de "o que o e-mail carrega" não teriam e-mail nenhum para inspecionar.
  process.env.SUPPORT_INBOX_EMAIL = "suporte@zyma.test";
});

/**
 * O AVISO INTERNO DE ABERTURA — testado PELA ACTION, não pelo template.
 *
 * O `support-abertura-aviso.test.ts` cobre a unidade. Aqui é o caminho inteiro,
 * e a diferença importa: o teste de unidade chama a função com um objeto que
 * nem tem `subject`, então um vazamento futuro passaria batido por ele. Este
 * entrega à action o assunto e o corpo REAIS, com nome de paciente dentro, e
 * inspeciona o que saiu no e-mail. É o teste que pega alguém acrescentando "um
 * trechinho da mensagem para dar contexto ao plantão".
 */
describe("aviso interno de chamado aberto", () => {
  const COM_PHI = {
    category: "PROBLEMA" as const,
    subject: "Erro ao abrir o prontuário de Maria Aparecida",
    body: "A paciente Maria Aparecida da Silva, CPF 123.456.789-00, não abre.",
  };

  it("sai um e-mail para a caixa da Zyma", async () => {
    await createSupportTicket(COM_PHI);
    expect(h.emails).toHaveLength(1);
    expect(h.emails[0]?.to).toBe("suporte@zyma.test");
  });

  it("nem o assunto, nem o corpo, nem o nome do paciente atravessam", async () => {
    await createSupportTicket(COM_PHI);
    const [m] = h.emails;
    for (const parte of [m?.subject, m?.text, m?.html]) {
      expect(parte).not.toContain(COM_PHI.subject);
      expect(parte).not.toContain(COM_PHI.body);
      expect(parte).not.toContain("Maria Aparecida");
      expect(parte).not.toContain("123.456.789-00");
    }
  });

  it("leva o que é enum fechado e identificador: categoria, clínica e id", async () => {
    const r = await createSupportTicket(COM_PHI);
    expect(r.ok).toBe(true);
    if (!r.ok) return; // estreita o union; o expect acima é quem falha de verdade
    const [m] = h.emails;
    expect(m?.subject).toContain("problema");
    expect(m?.subject).toContain("Clínica Bem Viver");
    // `data` é opcional no `ActionResult` mesmo com `ok: true`. O `not.toBe("")`
    // é o que impede o `?? ""` de transformar a asserção num no-op.
    const ticketId = r.data?.ticketId ?? "";
    expect(ticketId).not.toBe("");
    expect(m?.text).toContain(ticketId);
  });

  it("sem a caixa configurada, o chamado é aberto do mesmo jeito", async () => {
    delete process.env.SUPPORT_INBOX_EMAIL;
    const r = await createSupportTicket(CHAMADO_VALIDO);
    expect(r.ok).toBe(true);
    expect(h.chamados).toHaveLength(1);
    expect(h.emails).toHaveLength(0);
  });
});

describe("createSupportTicket", () => {
  it("cria o chamado e a PRIMEIRA mensagem na mesma transação", async () => {
    const r = await createSupportTicket(CHAMADO_VALIDO);

    expect(r.ok).toBe(true);
    expect(h.chamados).toHaveLength(1);
    expect(h.mensagens).toHaveLength(1);
    expect(h.mensagens[0]).toMatchObject({ authorType: "USUARIO", authorId: "u_medico" });
    // lastMessageAt acompanha a mensagem (comparação, não sobrescrita cega).
    expect(h.chamados[0]?.lastMessageAt).toEqual(new Date("2026-08-03T12:30:00.000Z"));
  });

  /**
   * As DUAS saídas do guard, e é a porta que decide as duas: assinatura inativa
   * (SPEC 4.2) e assento pausado (BAIXA-3 — "removeram meu acesso" é dos motivos
   * mais comuns de abrir chamado, D45). `toEqual` e não `toMatchObject` de
   * propósito: uma opção a MAIS aqui também precisa ser uma decisão consciente.
   */
  it("pula o gate de cobrança e aceita assento pausado", async () => {
    await createSupportTicket(CHAMADO_VALIDO);
    expect(h.opcoesDoContexto[0]).toEqual({
      skipBillingGate: true,
      allowInactiveSeat: true,
      // Sprint 8 (D65): o chamado é como a clínica CONTESTA uma suspensão
      // errada — a porta continua aberta com a clínica suspensa.
      allowSuspendedTenant: true,
    });
  });

  it("a auditoria não leva assunto nem corpo (texto livre do usuário)", async () => {
    await createSupportTicket(CHAMADO_VALIDO);
    const registro = JSON.stringify(h.auditoria[0]);
    expect(h.auditoria[0]?.action).toBe("support.ticket_created");
    expect(registro).not.toContain("receita");
    expect(registro).not.toContain("carregando");
  });

  it("400 quando assunto ou corpo saem dos limites — no SERVIDOR", async () => {
    const curto = await createSupportTicket({ ...CHAMADO_VALIDO, body: "travou" });
    expect(curto).toMatchObject({ ok: false, code: "INVALIDO" });

    const longo = await createSupportTicket({
      ...CHAMADO_VALIDO,
      body: "x".repeat(SUPPORT_BODY_MAX + 1),
    });
    expect(longo).toMatchObject({ ok: false, code: "INVALIDO" });

    const assunto = await createSupportTicket({ ...CHAMADO_VALIDO, subject: "ab" });
    expect(assunto).toMatchObject({ ok: false, code: "INVALIDO" });

    expect(h.chamados).toHaveLength(0);
  });

  it("429 quando o teto por usuário estoura, sem gravar nada", async () => {
    h.permitirRate = false;
    const r = await createSupportTicket(CHAMADO_VALIDO);
    expect(r).toMatchObject({ ok: false, code: "LIMITE" });
    expect(h.chamados).toHaveLength(0);
  });

  it("todo papel abre chamado (SECRETARIA inclusive)", async () => {
    h.ctx = { ...h.ctx, memberRole: "SECRETARIA", role: "SECRETARIA" };
    const r = await createSupportTicket(CHAMADO_VALIDO);
    expect(r.ok).toBe(true);
  });
});

describe("listSupportTickets — D45 no `where` da query", () => {
  beforeEach(() => {
    // 5 chamados no tenant: 1 do médico, 4 da recepção.
    semearChamado({ openedByUserId: "u_medico" });
    for (let i = 0; i < 4; i += 1) semearChamado({ openedByUserId: "u_recepcao" });
  });

  it("MEDICO: where filtra por openedByUserId e o escopo é `proprio`", async () => {
    const r = await listSupportTickets({});
    expect(r.ok).toBe(true);
    if (!r.ok || !r.data) throw new Error("esperava sucesso");

    expect(h.wheres[0]).toMatchObject({ tenantId: "org_1", openedByUserId: "u_medico" });
    expect(r.data.escopo).toBe("proprio");
    expect(r.data.rows).toHaveLength(1);
    expect(r.data.total).toBe(1);
    // Sem nome de terceiros vazando na listagem restrita.
    expect(r.data.rows[0]?.abertoPor).toBeNull();
  });

  it("SECRETARIA: mesma restrição", async () => {
    h.ctx = { ...h.ctx, memberRole: "SECRETARIA", userId: "u_recepcao" };
    const r = await listSupportTickets({});
    if (!r.ok || !r.data) throw new Error("esperava sucesso");
    expect(h.wheres[0]).toMatchObject({ openedByUserId: "u_recepcao" });
    expect(r.data.rows).toHaveLength(4);
  });

  it("ADMIN: o where NÃO tem openedByUserId e o escopo é `clinica`", async () => {
    h.ctx = { ...h.ctx, memberRole: "ADMIN", userId: "u_admin" };
    const r = await listSupportTickets({});
    if (!r.ok || !r.data) throw new Error("esperava sucesso");

    expect(h.wheres[0]).not.toHaveProperty("openedByUserId");
    expect(r.data.escopo).toBe("clinica");
    expect(r.data.rows).toHaveLength(5);
    // No escopo da clínica a UI precisa dizer de quem é cada chamado.
    expect(r.data.rows[0]?.abertoPor).toBeTruthy();
  });

  it('"ADMIN,MEDICO" enxerga os 5 pela união de papéis', async () => {
    h.ctx = { ...h.ctx, memberRole: "ADMIN,MEDICO", userId: "u_dono" };
    const r = await listSupportTickets({});
    if (!r.ok || !r.data) throw new Error("esperava sucesso");
    expect(r.data.escopo).toBe("clinica");
    expect(r.data.total).toBe(5);
  });

  it("pagina no servidor e conta o total com o MESMO where", async () => {
    h.ctx = { ...h.ctx, memberRole: "ADMIN", userId: "u_admin" };
    // 25 no total (5 do beforeEach + 20) → duas páginas de verdade.
    for (let i = 0; i < 20; i += 1) semearChamado({ openedByUserId: "u_recepcao" });

    const r = await listSupportTickets({ page: 2 });
    if (!r.ok) throw new Error("esperava sucesso");

    expect(h.argsDaBusca[0]).toMatchObject({ skip: SUPPORT_PAGE_SIZE, take: SUPPORT_PAGE_SIZE });
    expect(r.data.page).toBe(2);
    expect(r.data.pageSize).toBe(SUPPORT_PAGE_SIZE);
    expect(r.data.totalPages).toBe(2);
    // O total é do filtro inteiro, não da página.
    expect(r.data.total).toBe(25);
    expect(r.data.rows).toHaveLength(5);
    // Contagem e busca enxergam exatamente o mesmo recorte.
    expect(h.wheres[0]).toEqual(h.wheres[1]);
  });

  /**
   * `?p=9` num filtro com uma página só devolve a ÚLTIMA, não uma tela vazia:
   * lista vazia com filtro aplicado é indistinguível de "não há chamados", e a
   * pessoa não tem como saber que o problema era a página.
   */
  it("página além do fim volta para a última em vez de lista vazia", async () => {
    h.ctx = { ...h.ctx, memberRole: "ADMIN", userId: "u_admin" };
    const r = await listSupportTickets({ page: 9 });
    if (!r.ok) throw new Error("esperava sucesso");

    expect(r.data.page).toBe(1);
    expect(r.data.totalPages).toBe(1);
    expect(r.data.rows).toHaveLength(5);
    expect(h.argsDaBusca[0]).toMatchObject({ skip: 0 });
  });

  it("devolve `podeAbrir` resolvido (a página não reabre a sessão para isso)", async () => {
    const r = await listSupportTickets({});
    if (!r.ok) throw new Error("esperava sucesso");
    expect(r.data.podeAbrir).toBe(true);
  });

  it("o filtro de status entra no where (não em .filter() depois)", async () => {
    h.ctx = { ...h.ctx, memberRole: "ADMIN", userId: "u_admin" };
    await listSupportTickets({ status: "FECHADO" });
    expect(h.wheres[0]).toMatchObject({ status: "FECHADO" });
  });

  it("400 em page fora do range", async () => {
    const r = await listSupportTickets({ page: 0 });
    expect(r).toMatchObject({ ok: false, code: "INVALIDO" });
  });
});

/**
 * Baseline `tipo_ui=listagem`: busca textual, filtro por categoria e ordenação.
 * Tudo tem que chegar à QUERY — filtro que a action aceita e ignora é pior do
 * que filtro que não existe: a tela mostra o chip ativo e a lista não muda.
 */
describe("listSupportTickets — busca, categoria e ordenação", () => {
  beforeEach(() => {
    h.ctx = { ...h.ctx, memberRole: "ADMIN", userId: "u_admin" };
    semearChamado({ subject: "Não consigo emitir receita", category: "PROBLEMA" });
    semearChamado({ subject: "Cobrança duplicada no cartão", category: "COBRANCA" });
  });

  /**
   * A busca é sobre o ASSUNTO. O corpo pode conter dado de paciente digitado
   * apesar do aviso, e o produto não o varre — mudar isto é decisão de produto,
   * não de implementação, e este teste é o lembrete.
   */
  it("a busca vai ao `where`, sobre o subject e sem diferenciar maiúscula", async () => {
    const r = await listSupportTickets({ q: "RECEITA" });
    if (!r.ok) throw new Error("esperava sucesso");

    expect(h.wheres[0]).toMatchObject({
      subject: { contains: "RECEITA", mode: "insensitive" },
    });
    // Nada de `body` no filtro: o corpo das mensagens não é varrido.
    expect(JSON.stringify(h.wheres[0])).not.toContain("body");
  });

  it("busca vazia não vira `contains: \"\"` (que casaria com tudo)", async () => {
    await listSupportTickets({ q: "   " });
    expect(h.wheres[0]).not.toHaveProperty("subject");
  });

  it("a categoria entra no where", async () => {
    const r = await listSupportTickets({ category: "COBRANCA" });
    if (!r.ok) throw new Error("esperava sucesso");
    expect(h.wheres[0]).toMatchObject({ category: "COBRANCA" });
  });

  it("busca e filtros se COMBINAM com a visibilidade da D45", async () => {
    h.ctx = { ...h.ctx, memberRole: "MEDICO", userId: "u_medico" };
    await listSupportTickets({ q: "receita", status: "ABERTO", category: "PROBLEMA" });
    expect(h.wheres[0]).toMatchObject({
      tenantId: "org_1",
      openedByUserId: "u_medico",
      status: "ABERTO",
      category: "PROBLEMA",
      subject: { contains: "receita", mode: "insensitive" },
    });
  });

  /** Sem desempate por `id`, dois chamados no mesmo segundo trocam de página. */
  it("cada ordenação vira um orderBy com desempate por id", async () => {
    await listSupportTickets({ ord: "recentes" });
    expect(h.argsDaBusca[0]?.orderBy).toEqual([{ lastMessageAt: "desc" }, { id: "desc" }]);

    h.argsDaBusca = [];
    await listSupportTickets({ ord: "antigos" });
    expect(h.argsDaBusca[0]?.orderBy).toEqual([{ lastMessageAt: "asc" }, { id: "asc" }]);

    h.argsDaBusca = [];
    await listSupportTickets({ ord: "abertura" });
    expect(h.argsDaBusca[0]?.orderBy).toEqual([{ createdAt: "desc" }, { id: "desc" }]);
  });

  it("sem `ord` a lista sai pela mensagem mais recente", async () => {
    await listSupportTickets({});
    expect(h.argsDaBusca[0]?.orderBy).toEqual([{ lastMessageAt: "desc" }, { id: "desc" }]);
  });

  /** Chave de ordenação inventada é 400 — o servidor não adivinha `orderBy`. */
  it("400 em ordenação, categoria ou busca fora do contrato", async () => {
    expect(await listSupportTickets({ ord: "aleatorio" })).toMatchObject({
      ok: false,
      code: "INVALIDO",
    });
    expect(await listSupportTickets({ category: "URGENTE" })).toMatchObject({
      ok: false,
      code: "INVALIDO",
    });
    expect(await listSupportTickets({ q: "x".repeat(500) })).toMatchObject({
      ok: false,
      code: "INVALIDO",
    });
  });
});

describe("replySupportTicket — 404 idêntico e IDOR de papel", () => {
  it("MEDICO responde no chamado que ele abriu", async () => {
    const t = semearChamado({ openedByUserId: "u_medico" });
    const r = await replySupportTicket({ ticketId: t.id, body: "ainda acontece" });
    expect(r.ok).toBe(true);
    expect(h.mensagens).toHaveLength(1);
    expect(h.auditoria[0]?.action).toBe("support.ticket_replied");
  });

  /**
   * IDOR DE PAPEL: mesmo tenant, chamado da recepção, papel MEDICO. O RLS não
   * ajuda aqui — para o Postgres os dois são a mesma clínica.
   */
  it("MEDICO não responde chamado da SECRETARIA do mesmo tenant: 404", async () => {
    const t = semearChamado({ openedByUserId: "u_recepcao" });
    const r = await replySupportTicket({ ticketId: t.id, body: "deixa eu ver isso" });
    expect(r).toMatchObject({ ok: false, code: "NAO_ENCONTRADO" });
    expect(h.mensagens).toHaveLength(0);
  });

  /** O 404 do chamado invisível é IDÊNTICO ao do inexistente — texto e código. */
  it("chamado inexistente/de outro tenant devolve exatamente a mesma resposta", async () => {
    const alheio = semearChamado({ openedByUserId: "u_recepcao" });
    const invisivel = await replySupportTicket({ ticketId: alheio.id, body: "oi" });
    const inexistente = await replySupportTicket({ ticketId: "t_de_outra_clinica", body: "oi" });
    expect(inexistente).toEqual(invisivel);
  });

  it("ADMIN responde chamado de qualquer pessoa do tenant (read_all)", async () => {
    h.ctx = { ...h.ctx, memberRole: "ADMIN", userId: "u_admin" };
    const t = semearChamado({ openedByUserId: "u_recepcao" });
    const r = await replySupportTicket({ ticketId: t.id, body: "vou verificar" });
    expect(r.ok).toBe(true);
  });
});

describe("replySupportTicket — chamado fechado e limites", () => {
  it("FECHADO devolve 422 com código próprio, sem gravar", async () => {
    const t = semearChamado({ status: "FECHADO" });
    const r = await replySupportTicket({ ticketId: t.id, body: "voltou a acontecer" });
    expect(r).toMatchObject({ ok: false, code: "FECHADO" });
    expect(h.mensagens).toHaveLength(0);
    expect(h.chamados[0]?.status).toBe("FECHADO");
  });

  it("com `reabrir` o mesmo envio reabre e devolve o chamado para a fila", async () => {
    const t = semearChamado({ status: "FECHADO" });
    const r = await replySupportTicket({
      ticketId: t.id,
      body: "voltou a acontecer",
      reabrir: true,
    });

    expect(r).toMatchObject({ ok: true, data: { status: "ABERTO", reaberto: true } });
    expect(h.chamados[0]?.status).toBe("ABERTO");
    expect(h.auditoria[0]?.action).toBe("support.ticket_reopened");
  });

  it("resposta em chamado RESPONDIDO devolve a bola ao suporte", async () => {
    const t = semearChamado({ status: "RESPONDIDO" });
    await replySupportTicket({ ticketId: t.id, body: "obrigada, mas continua" });
    expect(h.chamados[0]?.status).toBe("EM_ANDAMENTO");
  });

  it("o teto de 5.000 caracteres vale no servidor", async () => {
    const t = semearChamado();
    const r = await replySupportTicket({ ticketId: t.id, body: "x".repeat(SUPPORT_BODY_MAX + 1) });
    expect(r).toMatchObject({ ok: false, code: "INVALIDO" });
    expect(h.mensagens).toHaveLength(0);
  });

  it("429 no teto de respostas, sem gravar", async () => {
    const t = semearChamado();
    h.permitirRate = false;
    const r = await replySupportTicket({ ticketId: t.id, body: "oi" });
    expect(r).toMatchObject({ ok: false, code: "LIMITE" });
    expect(h.mensagens).toHaveLength(0);
  });
});
