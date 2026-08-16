import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * A PORTA DO PAINEL ADMIN (`recordAdminSupportReply`) sob teste — feature 4.3.
 *
 * O que está sendo verificado é a COSTURA, não a regra: a regra (agrupar, tentar
 * de novo, desistir) já é testada sem mock nenhum em
 * `packages/core/src/support/reply-delivery.test.ts`. Aqui a pergunta é outra —
 * a resposta e o aviso in-app caem na MESMA transação? O e-mail sai DEPOIS dela?
 * Uma falha de e-mail leva a notificação junto?
 *
 * Por isso o banco é um dublê em memória: a transação real tem RLS e roda em
 * `packages/db/test` atrás do gate `RUN_DB_TESTS=1`. O que precisa ser provado
 * aqui é a ORDEM das operações e o que sobra quando o provedor falha — e isso
 * um Postgres não prova melhor do que um dublê que registra as chamadas.
 */

interface LinhaNotificacao {
  id: string;
  tenantId: string;
  userId: string;
  type: string;
  title: string;
  body: string;
  href: string | null;
  dedupeKey: string;
  readAt: Date | null;
  criadaEm: number;
}

const h = vi.hoisted(() => {
  const estado = {
    ticket: null as null | {
      id: string;
      tenantId: string;
      status: "ABERTO" | "EM_ANDAMENTO" | "RESPONDIDO" | "FECHADO";
      category: string;
      openedByUserId: string;
      lastMessageAt: Date;
    },
    /** Relógio da mensagem nova — controlado para testar `avancarLastMessageAt`. */
    proximoCreatedAt: new Date("2026-08-03T12:00:00.000Z"),
    mensagens: [] as { ticketId: string; authorType: string; authorId: string; body: string }[],
    notificacoes: [] as LinhaNotificacao[],
    auditoria: [] as { action: string; userId?: string | null; metadata: unknown }[],
    emails: [] as { to: string; subject: string; text: string; html?: string }[],
    capturas: [] as { mensagem: string; contexto: unknown }[],
    infos: [] as { mensagem: string; campos: unknown }[],
    /** Erro que o provedor de e-mail deve lançar (null = envia normalmente). */
    falhaDoEmail: null as Error | null,
    /** O autor ainda é membro da clínica? */
    membroExiste: true,
    /** Promessas agendadas pelo `after()` do Next — o teste as aguarda. */
    agendadas: [] as Promise<unknown>[],
    seq: 0,
  };
  return estado;
});

vi.mock("server-only", () => ({}));

/** `after()` roda depois da resposta HTTP; no teste, guardamos a promessa. */
vi.mock("next/server", () => ({
  after: (fn: () => Promise<unknown>) => {
    h.agendadas.push(fn());
  },
}));

vi.mock("@/lib/app-context", () => ({
  requireAppContext: vi.fn(),
}));

vi.mock("@/lib/email", () => ({
  sendEmail: async (mensagem: { to: string; subject: string; text: string; html?: string }) => {
    if (h.falhaDoEmail) throw h.falhaDoEmail;
    h.emails.push(mensagem);
  },
}));

vi.mock("@/lib/observability", () => ({
  captureIssue: async (_logger: unknown, mensagem: string, _erro: unknown, contexto: unknown) => {
    h.capturas.push({ mensagem, contexto });
  },
  log: {
    suporte: {
      info: (mensagem: string, campos: unknown) => h.infos.push({ mensagem, campos }),
      error: () => {},
    },
  },
}));

/**
 * O DUBLÊ DO BANCO, registrado em TRÊS especificadores.
 *
 * A transação da resposta mudou de casa no sprint 3 do painel admin: ela mora em
 * `@repo/db/support-reply`, que importa `prisma` de `@repo/db/client` e
 * `withTenant` de `@repo/db/tenant` — os módulos REAIS do pacote, não o índice.
 * Mockar só `@repo/db` deixaria o `PrismaClient` de verdade subir e a suíte
 * tentaria falar com o Postgres. O índice continua mockado porque
 * `support-service.ts` lê `withTenant` de lá para o RESTO do arquivo
 * (`getSupportThread`, `carregarChamadoVisivel`).
 */
const db = vi.hoisted(() => {
  const proximoId = (prefixo: string) => `${prefixo}_${(h.seq += 1)}`;
  const tx = {
    supportTicket: {
      findUnique: async () => (h.ticket ? { ...h.ticket } : null),
      update: async ({ data }: { data: Record<string, unknown> }) => {
        if (!h.ticket) return null;
        h.ticket = { ...h.ticket, ...(data as Partial<NonNullable<typeof h.ticket>>) };
        return h.ticket;
      },
      /*
       * `avancarLastMessageAt` usa `updateMany` com a comparação NO `where` (a
       * correção da corrida DIV4): quem compara é o Postgres, no instante da
       * escrita, e "não casou nenhuma linha" é o desfecho NORMAL quando a
       * mensagem chega fora de ordem. O dublê honra o `lt` — escrever cego aqui
       * faria o teste de "não retrocede" passar por acidente.
       */
      updateMany: async ({
        where,
        data,
      }: {
        where: { id: string; lastMessageAt?: { lt: Date } };
        data: { lastMessageAt: Date };
      }) => {
        if (!h.ticket || h.ticket.id !== where.id) return { count: 0 };
        const limite = where.lastMessageAt?.lt;
        if (limite && !(h.ticket.lastMessageAt < limite)) return { count: 0 };
        h.ticket = { ...h.ticket, ...data };
        return { count: 1 };
      },
    },
    supportMessage: {
      create: async ({ data }: { data: (typeof h.mensagens)[number] }) => {
        h.mensagens.push(data);
        return { id: proximoId("msg"), ...data, createdAt: h.proximoCreatedAt };
      },
    },
    notification: {
      findUnique: async ({
        where,
      }: {
        where: { tenantId_userId_dedupeKey: { userId: string; dedupeKey: string } };
      }) => {
        const chave = where.tenantId_userId_dedupeKey;
        return (
          h.notificacoes.find(
            (n) => n.userId === chave.userId && n.dedupeKey === chave.dedupeKey,
          ) ?? null
        );
      },
      delete: async ({ where }: { where: { id: string } }) => {
        h.notificacoes = h.notificacoes.filter((n) => n.id !== where.id);
      },
      create: async ({ data }: { data: Omit<LinhaNotificacao, "id" | "readAt" | "criadaEm"> }) => {
        const linha: LinhaNotificacao = {
          ...data,
          id: proximoId("ntf"),
          readAt: null,
          criadaEm: (h.seq += 1),
        };
        h.notificacoes.push(linha);
        return linha;
      },
    },
    auditLog: {
      create: async ({ data }: { data: (typeof h.auditoria)[number] }) => {
        h.auditoria.push(data);
        return data;
      },
    },
  };
  return {
    withTenant: async <T,>(_tenantId: string, fn: (t: typeof tx) => Promise<T>) => fn(tx),
    prisma: {
      member: {
        findFirst: async () => (h.membroExiste ? { id: "member_1" } : null),
      },
      /*
       * A VIEW `support_reply_recipient`, lida por `$queryRaw` — a tabela `user`
       * não é mais tocada por este caminho (decisão do dono, 07/08/2026). Note
       * que a view só tem `id` e `email`: `name` deixou de estar disponível
       * aqui, e é esse o ponto dela.
       */
      $queryRaw: async () => [{ email: "medico@clinica.test" }],
      organization: {
        findUnique: async () => ({ name: "Clínica Bem Viver" }),
      },
    },
  };
});

vi.mock("@repo/db", () => ({ withTenant: db.withTenant, prisma: db.prisma }));
vi.mock("@repo/db/tenant", () => ({ withTenant: db.withTenant }));
vi.mock("@repo/db/client", () => ({ prisma: db.prisma }));

const { recordAdminSupportReply } = await import("@/lib/support-service");

const RESPOSTA_DO_ADMIN =
  "Corrigimos a emissão de receita hoje de manhã; pode tentar de novo por favor.";

const entrada = (body = RESPOSTA_DO_ADMIN) => ({
  tenantId: "org_1",
  ticketId: "t1",
  adminUserId: "adm_1",
  body,
});

/** Simula a pessoa abrindo o sino: marca o aviso como lido. */
function lerOSino(): void {
  h.notificacoes = h.notificacoes.map((n) => ({ ...n, readAt: new Date() }));
}

beforeEach(() => {
  h.ticket = {
    id: "t1",
    /**
     * `tenantId` na linha do dublê, e não só na entrada.
     *
     * `recordAdminSupportReply` confere `ticket.tenantId !== tenantId` DENTRO da
     * transação (correção do gate `verificar-seguranca:full` do sprint 3): sob
     * `BYPASSRLS` — que é como o painel conecta — o RLS não filtra nada, e o par
     * chamado×clínica precisa ser conferido pelo código. Sem este campo o dublê
     * devolveria uma linha sem dono e TODA resposta viraria `nao_encontrado`.
     */
    tenantId: "org_1",
    status: "ABERTO",
    category: "PROBLEMA",
    openedByUserId: "u1",
    lastMessageAt: new Date("2026-08-03T10:00:00.000Z"),
  };
  h.proximoCreatedAt = new Date("2026-08-03T12:00:00.000Z");
  h.mensagens = [];
  h.notificacoes = [];
  h.auditoria = [];
  h.emails = [];
  h.capturas = [];
  h.infos = [];
  h.falhaDoEmail = null;
  h.membroExiste = true;
  h.agendadas = [];
  h.seq = 0;
});

/** O `after()` do Next só roda depois da resposta — o teste espera por ele. */
async function aguardarEnvios(): Promise<void> {
  await Promise.all(h.agendadas);
}

describe("recordAdminSupportReply", () => {
  it("grava a resposta, o aviso in-app e a auditoria na mesma transação", async () => {
    const r = await recordAdminSupportReply(entrada());
    await aguardarEnvios();

    expect(r.ok).toBe(true);
    expect(r.data?.status).toBe("RESPONDIDO");
    expect(h.mensagens).toHaveLength(1);
    expect(h.mensagens[0]).toMatchObject({ authorType: "ADMIN", authorId: "adm_1" });
    expect(h.ticket?.status).toBe("RESPONDIDO");
    // lastMessageAt avança para a mensagem nova (mais recente das duas).
    expect(h.ticket?.lastMessageAt).toEqual(new Date("2026-08-03T12:00:00.000Z"));

    expect(h.notificacoes).toHaveLength(1);
    expect(h.notificacoes[0]).toMatchObject({
      userId: "u1",
      type: "suporte_respondido",
      href: "/suporte/t1",
      dedupeKey: "suporte_respondido|t1",
      readAt: null,
    });
    expect(h.auditoria[0]?.action).toBe("support.admin_replied");
  });

  /** Nem o sino nem o e-mail carregam o texto da resposta. */
  it("nem a notificação nem o e-mail transportam o corpo da resposta", async () => {
    await recordAdminSupportReply(entrada());
    await aguardarEnvios();

    const aviso = h.notificacoes[0];
    expect(`${aviso?.title} ${aviso?.body}`).not.toContain("receita");
    expect(h.emails).toHaveLength(1);
    expect(h.emails[0]?.text).not.toContain("receita");
    expect(h.emails[0]?.html).not.toContain("receita");
    expect(h.emails[0]?.to).toBe("medico@clinica.test");
    expect(h.emails[0]?.text).toContain("/suporte/t1");
  });

  /** `lastMessageAt` é comparação: escrita fora de ordem não puxa a thread para trás. */
  it("não retrocede o lastMessageAt quando a mensagem chega fora de ordem", async () => {
    h.proximoCreatedAt = new Date("2026-08-03T09:00:00.000Z");
    await recordAdminSupportReply(entrada());
    await aguardarEnvios();
    expect(h.ticket?.lastMessageAt).toEqual(new Date("2026-08-03T10:00:00.000Z"));
  });

  /** AC: "5 respostas em sequência geram 1 e-mail agrupado". */
  it("5 respostas seguidas: 1 e-mail, 1 aviso no sino, 5 mensagens na thread", async () => {
    for (let i = 0; i < 5; i += 1) {
      await recordAdminSupportReply(entrada(`resposta ${i}`));
      await aguardarEnvios();
      h.agendadas = [];
    }

    expect(h.mensagens).toHaveLength(5);
    // Um aviso por chamado, recriado — nunca cinco linhas iguais no sino.
    expect(h.notificacoes).toHaveLength(1);
    expect(h.emails).toHaveLength(1);
    // A chave é `reason`, não `motivo`: o scrub de PHI é uma allowlist e
    // apagaria a versão em português antes de o log chegar a qualquer lugar.
    expect(h.infos.filter((i) => (i.campos as { reason?: string }).reason === "aviso_ja_pendente"))
      .toHaveLength(4);
  });

  it("volta a mandar e-mail depois que a pessoa lê o aviso anterior", async () => {
    await recordAdminSupportReply(entrada());
    await aguardarEnvios();
    lerOSino();
    h.agendadas = [];

    await recordAdminSupportReply(entrada("segunda resposta"));
    await aguardarEnvios();

    expect(h.emails).toHaveLength(2);
    expect(h.notificacoes).toHaveLength(1);
    expect(h.notificacoes[0]?.readAt).toBeNull();
  });

  /** AC: "falha de e-mail não impede a Notification e é capturada no Sentry". */
  it("falha do provedor: a resposta e o aviso ficam de pé, e o Sentry recebe", async () => {
    h.falhaDoEmail = new Error("validation_error: destinatário recusado");

    const r = await recordAdminSupportReply(entrada());
    await aguardarEnvios();

    expect(r.ok).toBe(true);
    expect(h.mensagens).toHaveLength(1);
    expect(h.notificacoes).toHaveLength(1);
    expect(h.emails).toHaveLength(0);
    expect(h.capturas).toHaveLength(1);
    expect(h.capturas[0]?.mensagem).toContain("não foi entregue");
    // O contexto do Sentry leva ids, nunca corpo de mensagem.
    expect(JSON.stringify(h.capturas[0]?.contexto)).not.toContain("receita");
  });

  /** Caso alternativo: "autor removido da clínica → não envia e registra o motivo". */
  it("autor fora da clínica: aviso gravado, e-mail não enviado, motivo registrado", async () => {
    h.membroExiste = false;

    const r = await recordAdminSupportReply(entrada());
    await aguardarEnvios();

    expect(r.ok).toBe(true);
    expect(h.notificacoes).toHaveLength(1);
    expect(h.emails).toHaveLength(0);
    expect(h.capturas).toHaveLength(0);
    expect(h.infos.at(-1)?.campos).toMatchObject({ reason: "autor_fora_da_clinica" });
  });

  /** Chamado invisível para o RLS (outra clínica) ou inexistente: mesma resposta. */
  it("chamado inexistente ou de outra clínica devolve nao_encontrado, sem efeito nenhum", async () => {
    h.ticket = null;

    const r = await recordAdminSupportReply(entrada());
    await aguardarEnvios();

    expect(r).toEqual({ ok: false, error: "nao_encontrado" });
    expect(h.mensagens).toHaveLength(0);
    expect(h.notificacoes).toHaveLength(0);
    expect(h.emails).toHaveLength(0);
  });

  it("entrada fora do contrato não chega ao banco", async () => {
    const r = await recordAdminSupportReply({ ticketId: "t1", body: "oi" });
    expect(r).toEqual({ ok: false, error: "entrada_invalida" });
    expect(h.mensagens).toHaveLength(0);
  });

  /*
   * O PAR CHAMADO×CLÍNICA É CONFERIDO PELO CÓDIGO — o RLS não faz isso aqui.
   *
   * Uma versão anterior do doc-comment desta função dizia que passar o tenant
   * errado "não é brecha, porque o RLS não acha o chamado". Vale para o
   * `apps/web` (que conecta como `zyma_app`) e é FALSO para o painel: o
   * `zyma_admin` tem `BYPASSRLS`, que vence o FORCE RLS das tabelas, e o
   * `withTenant` vira um `set_config` que policy nenhuma lê.
   *
   * Achado pelo gate `verificar-seguranca:full` do sprint 3. Não era explorável
   * (quem chama resolve o tenant lendo do banco) — o risco era o próximo
   * chamador acreditar no comentário.
   */
  it("tenant que não é o dono do chamado: nada é escrito, e o erro é o MESMO do inexistente", async () => {
    const r = await recordAdminSupportReply({
      ...entrada(),
      tenantId: "org_de_outra_clinica",
    });

    // `nao_encontrado` idêntico ao de chamado que não existe, de propósito:
    // distinguir confirmaria que o recurso existe, que é o que um teste de IDOR
    // procura.
    expect(r).toEqual({ ok: false, error: "nao_encontrado" });
    expect(h.mensagens).toHaveLength(0);
    expect(h.notificacoes).toHaveLength(0);
    expect(h.auditoria).toHaveLength(0);
    expect(h.emails).toHaveLength(0);
    // E o chamado da outra clínica fica intacto — nem o status nem o carimbo.
    expect(h.ticket?.status).toBe("ABERTO");
  });

  /** Responder um chamado FECHADO reabre para o usuário (senão a resposta some). */
  it("responder chamado FECHADO deixa o chamado em RESPONDIDO", async () => {
    h.ticket = { ...h.ticket!, status: "FECHADO" };
    await recordAdminSupportReply(entrada());
    await aguardarEnvios();
    expect(h.ticket?.status).toBe("RESPONDIDO");
  });
});
