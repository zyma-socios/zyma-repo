import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * O CAMINHO DO PAINEL, DA AÇÃO ATÉ O RESEND — gate `testar-sistema:falhas` do
 * sprint 3.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * O BURACO QUE ESTE ARQUIVO FECHA
 *
 * Até aqui, "o painel responde chamado e avisa a clínica" não tinha UM teste que
 * o exercitasse. Havia dois, e nenhum cobria isto:
 *
 *   • `apps/web/test/support-*.test.ts` provam a fiação do WEB — o `sendEmail`
 *     do web, o `after()` do web, o Sentry do web. Nada ali diz que o painel
 *     ligou as portas dele;
 *   • `apps/admin/test/suporte-acoes.test.ts` DUBLA `recordAdminSupportReply`
 *     inteiro. É o teste certo para a action (400 × 422, `novoStatus`, trilha),
 *     e é exatamente por dublar a transação que ele não vê e-mail nenhum.
 *
 * Resultado: `PORTAS_DE_EMAIL_DO_ADMIN` — quatro linhas que decidem se a clínica
 * é avisada — nasceram sem cobertura. Um `enviarEmail` esquecido, um `reason`
 * traduzido para português (o scrub o apagaria) ou um `after()` não injetado
 * passariam pelos dois arquivos acima e pelos três gates.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * O QUE É DUBLADO, E O QUE NÃO É
 *
 * Dublado: só o BANCO (`@repo/db/client`, `@repo/db/tenant`) e o SDK do Resend.
 * REAL: `writeSupportReply` → `recordAdminSupportReply` (a transação
 * compartilhada de `@repo/db/support-reply`) → `PORTAS_DE_EMAIL_DO_ADMIN` → o
 * `lib/email.ts` do painel → o template de `@repo/core/email`. É a cadeia
 * inteira, e é a única forma de a pergunta "o painel manda O MESMO e-mail que o
 * web?" ter uma resposta que não seja a leitura do diff.
 *
 * A INVARIANTE, igual à do web: a `SupportMessage` e a `Notification` do sino
 * caem na MESMA transação e sobrevivem a qualquer coisa que o provedor faça.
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
}

const h = vi.hoisted(() => ({
  ticket: null as null | {
    id: string;
    tenantId: string;
    status: string;
    category: string;
    openedByUserId: string;
    lastMessageAt: Date;
  },
  mensagens: [] as { authorType: string; authorId: string; body: string }[],
  notificacoes: [] as LinhaNotificacao[],
  auditoriaDoTenant: [] as { action: string; metadata: unknown }[],
  auditoriaDoPainel: [] as { action: string; metadata: unknown }[],
  /** Cada chamada ao SDK do Resend. O tamanho é o número de TENTATIVAS. */
  tentativasNoResend: [] as { from: string; to: string[]; subject: string; text: string; html?: string }[],
  /** Resposta do SDK por tentativa (a última se repete). */
  respostasDoResend: [] as { data: { id: string } | null; error: { name: string; message: string } | null }[],
  capturas: [] as { mensagem: string; erro: unknown; campos: Record<string, unknown> }[],
  infos: [] as { mensagem: string; campos: Record<string, unknown> }[],
  membroExiste: true,
  /**
   * O que o `after()` recebeu, AINDA NÃO EXECUTADO.
   *
   * Guardar a função e não a promessa é o que torna o dublê fiel: o `after()` do
   * Next roda depois da resposta HTTP, então nada do e-mail pode ter começado
   * quando a server action devolve. Um dublê que faz `push(fn())` dispara o
   * envio na hora e apaga justamente a diferença que este arquivo mede.
   */
  agendadas: [] as (() => Promise<unknown>)[],
  /** Liga o modo "fora de contexto de request": o `after()` LANÇA. */
  afterLanca: false,
  seq: 0,
}));

vi.mock("next/server", () => ({
  after: (fn: () => Promise<unknown>) => {
    if (h.afterLanca) {
      throw new Error("`after` was called outside a request scope.");
    }
    h.agendadas.push(fn);
  },
}));

vi.mock("resend", () => ({
  Resend: class {
    emails = {
      send: async (m: (typeof h.tentativasNoResend)[number]) => {
        const i = h.tentativasNoResend.length;
        h.tentativasNoResend.push(m);
        return (
          h.respostasDoResend[i] ??
          h.respostasDoResend.at(-1) ?? { data: { id: `re_${i}` }, error: null }
        );
      },
    };
  },
}));

vi.mock("@/lib/observability", () => ({
  capturarFalha: async (mensagem: string, erro: unknown, campos: Record<string, unknown>) => {
    h.capturas.push({ mensagem, erro, campos });
  },
  log: {
    suporte: {
      info: (mensagem: string, campos: Record<string, unknown>) =>
        h.infos.push({ mensagem, campos }),
      error: () => {},
    },
  },
}));

vi.mock("@/lib/admin-audit", () => ({
  recordAdminAudit: async (entrada: { action: string; metadata: unknown }) => {
    h.auditoriaDoPainel.push(entrada);
  },
}));

/**
 * O DUBLÊ DO BANCO em três especificadores, como nas suítes do web.
 *
 * `business-data-access.ts` importa do índice `@repo/db`; a transação importa
 * `./client` e `./tenant` de dentro do pacote. Mockar só o índice deixaria o
 * `PrismaClient` real subir e a suíte iria falar com o Postgres — o que a régua
 * do projeto proíbe no runner padrão.
 */
const db = vi.hoisted(() => {
  const proximoId = (p: string) => `${p}_${(h.seq += 1)}`;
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
       * correção da corrida DIV4). O dublê honra o `lt`: "nenhuma linha casou" é
       * o desfecho normal quando a mensagem chega fora de ordem, não um erro.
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
        return { id: proximoId("msg"), ...data, createdAt: new Date("2026-08-07T12:00:00.000Z") };
      },
    },
    notification: {
      findUnique: async ({
        where,
      }: {
        where: { tenantId_userId_dedupeKey: { userId: string; dedupeKey: string } };
      }) => {
        const k = where.tenantId_userId_dedupeKey;
        return h.notificacoes.find((n) => n.userId === k.userId && n.dedupeKey === k.dedupeKey) ?? null;
      },
      delete: async ({ where }: { where: { id: string } }) => {
        h.notificacoes = h.notificacoes.filter((n) => n.id !== where.id);
      },
      create: async ({ data }: { data: Omit<LinhaNotificacao, "id" | "readAt"> }) => {
        const linha: LinhaNotificacao = { ...data, id: proximoId("ntf"), readAt: null };
        h.notificacoes.push(linha);
        return linha;
      },
    },
    auditLog: {
      create: async ({ data }: { data: (typeof h.auditoriaDoTenant)[number] }) => {
        h.auditoriaDoTenant.push(data);
        return data;
      },
    },
  };
  return {
    withTenant: async <T,>(_t: string, fn: (t: typeof tx) => Promise<T>) => fn(tx),
    prisma: {
      supportTicket: {
        findUnique: async () =>
          h.ticket ? { id: h.ticket.id, tenantId: h.ticket.tenantId, status: h.ticket.status } : null,
        update: async ({ data }: { data: Record<string, unknown> }) => {
          if (h.ticket) h.ticket = { ...h.ticket, ...(data as Partial<NonNullable<typeof h.ticket>>) };
          return h.ticket;
        },
      },
      member: { findFirst: async () => (h.membroExiste ? { id: "member_1" } : null) },
      organization: { findUnique: async () => ({ name: "Clínica Bem Viver" }) },
      /*
       * O e-mail do destinatário vem da VIEW `support_reply_recipient`, não da
       * tabela `user` — decisão do dono de 07/08/2026, para o painel não ganhar
       * `SELECT` na tabela inteira (que traz `name`, `crm` e
       * `acceptedTermsVersion` de todo médico de todas as clínicas).
       *
       * Como a view não existe no cliente tipado do Prisma, a leitura é
       * `$queryRaw` — e é por isso que o dublê precisa dela. Devolve `[]` quando
       * o vínculo não existe, que é o que a view faz de verdade: ela filtra por
       * `EXISTS (member)`.
       */
      $queryRaw: async () => (h.membroExiste ? [{ email: "medico@clinica.test" }] : []),
    },
  };
});

vi.mock("@repo/db/client", () => ({ prisma: db.prisma }));
vi.mock("@repo/db/tenant", () => ({ withTenant: db.withTenant }));

/**
 * O índice `@repo/db` é dublado, MAS o `recordAdminSupportReply` que ele devolve
 * é o DE VERDADE — importado do módulo real, que por sua vez usa o banco dublado
 * acima. É o que faz este arquivo testar a transação compartilhada em vez de uma
 * imitação dela.
 */
vi.mock("@repo/db", async () => {
  const real = await import("@repo/db/support-reply");
  return {
    prisma: db.prisma,
    Prisma: {},
    searchTermVariants: (termo: string) => [termo],
    recordAdminSupportReply: real.recordAdminSupportReply,
  };
});

const { writeSupportReply } = await import("@/lib/business-data-access");
const { supportReplyEmail } = await import("@repo/core/email");
const { SUPPORT_EMAIL_TENTATIVAS, SUPPORT_EMAIL_TIMEOUT_MS, SUPPORT_EMAIL_BACKOFF_BASE_MS } =
  await import("@repo/core");

const RESPOSTA =
  "Corrigimos a emissão de receita hoje de manhã; pode tentar de novo por favor.";

const entrada = (body = RESPOSTA) => ({
  adminUserId: "adm_1",
  ticketId: "t1",
  body,
  novoStatus: null,
});

const envAnterior = { key: process.env.RESEND_API_KEY, node: process.env.NODE_ENV };

function definirNodeEnv(valor: string | undefined): void {
  if (valor === undefined) delete (process.env as Record<string, string | undefined>).NODE_ENV;
  else (process.env as Record<string, string | undefined>).NODE_ENV = valor;
}

/** Simula a pessoa abrindo o sino. */
function lerOSino(): void {
  h.notificacoes = h.notificacoes.map((n) => ({ ...n, readAt: new Date() }));
}

/**
 * Destrava o `after()` e deixa o backoff vencer.
 *
 * RELÓGIO FALSO, como na suíte irmã do web: o backoff real soma 1,5 s e o prazo
 * do provedor é 8 s por tentativa. Uma suíte que dorme 25 s para provar um
 * timeout é uma suíte que alguém desliga.
 */
async function aguardarEnvios(): Promise<void> {
  const pendentes = h.agendadas.map((fn) => fn());
  h.agendadas = [];
  await vi.advanceTimersByTimeAsync(
    SUPPORT_EMAIL_TENTATIVAS * SUPPORT_EMAIL_TIMEOUT_MS +
      SUPPORT_EMAIL_BACKOFF_BASE_MS * 2 ** SUPPORT_EMAIL_TENTATIVAS +
      1_000,
  );
  await Promise.all(pendentes);
}

beforeEach(() => {
  vi.useFakeTimers();
  h.ticket = {
    id: "t1",
    tenantId: "org_1",
    status: "ABERTO",
    category: "PROBLEMA",
    openedByUserId: "u1",
    lastMessageAt: new Date("2026-08-07T10:00:00.000Z"),
  };
  h.mensagens = [];
  h.notificacoes = [];
  h.auditoriaDoTenant = [];
  h.auditoriaDoPainel = [];
  h.tentativasNoResend = [];
  h.respostasDoResend = [];
  h.capturas = [];
  h.infos = [];
  h.membroExiste = true;
  h.agendadas = [];
  h.afterLanca = false;
  h.seq = 0;
  // Produção com key: o caminho que a clínica realmente vê.
  definirNodeEnv("production");
  process.env.RESEND_API_KEY = "re_key_de_teste";
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  definirNodeEnv(envAnterior.node);
  if (envAnterior.key === undefined) delete process.env.RESEND_API_KEY;
  else process.env.RESEND_API_KEY = envAnterior.key;
});

/* ── 1. O painel dispara O MESMO e-mail, com O MESMO template ─────────────── */

describe("o painel avisa a clínica", () => {
  it("grava a resposta, o aviso no sino e as duas trilhas", async () => {
    const r = await writeSupportReply(entrada());
    await aguardarEnvios();

    expect(r.status).toBe("RESPONDIDO");
    expect(r.avisoCriado).toBe(true);
    expect(h.mensagens).toHaveLength(1);
    expect(h.mensagens[0]).toMatchObject({ authorType: "ADMIN", authorId: "adm_1" });
    expect(h.notificacoes).toHaveLength(1);
    expect(h.notificacoes[0]).toMatchObject({
      userId: "u1",
      type: "suporte_respondido",
      dedupeKey: "suporte_respondido|t1",
      readAt: null,
    });
    // Duas trilhas, de propósito: a do TENANT (o que aconteceu nesta clínica) e
    // a do PAINEL (o que a Zyma fez).
    expect(h.auditoriaDoTenant[0]?.action).toBe("support.admin_replied");
    expect(h.auditoriaDoPainel[0]?.action).toBe("support.replied");
  });

  /**
   * A PERGUNTA CENTRAL: é o mesmo e-mail que o web manda?
   *
   * A conferência é contra o template compartilhado montado aqui na mão — se
   * alguém der ao painel um assunto ou um corpo "só um pouco diferentes", este
   * teste fica vermelho antes de a clínica receber dois e-mails distintos
   * conforme quem respondeu.
   */
  it("dispara o template compartilhado, idêntico ao do web", async () => {
    await writeSupportReply(entrada());
    await aguardarEnvios();

    const esperado = supportReplyEmail({
      ticketId: "t1",
      category: "PROBLEMA",
      clinicName: "Clínica Bem Viver",
    });

    expect(h.tentativasNoResend).toHaveLength(1);
    expect(h.tentativasNoResend[0]).toMatchObject({
      to: ["medico@clinica.test"],
      subject: esperado.subject,
      text: esperado.text,
      html: esperado.html,
    });
  });

  it("nem o sino nem o e-mail transportam o corpo da resposta", async () => {
    await writeSupportReply(entrada());
    await aguardarEnvios();

    const aviso = h.notificacoes[0];
    expect(`${aviso?.title} ${aviso?.body}`).not.toContain("receita");
    const email = h.tentativasNoResend[0];
    expect(email?.text).not.toContain("receita");
    expect(email?.html).not.toContain("receita");
    // A trilha do painel também não: ela é append-only e vive para sempre.
    expect(JSON.stringify(h.auditoriaDoPainel[0]?.metadata)).not.toContain("receita");
  });

  it("o e-mail sai DEPOIS da resposta, nunca dentro dela", async () => {
    await writeSupportReply(entrada());

    // O `after()` ainda não rodou: a resposta já voltou e o provedor nem foi
    // procurado. É o sinal de que o e-mail está fora do caminho crítico.
    expect(h.notificacoes).toHaveLength(1);
    expect(h.tentativasNoResend).toHaveLength(0);

    await aguardarEnvios();
    expect(h.tentativasNoResend).toHaveLength(1);
  });
});

/* ── 2. Sabotagem do provedor pelo caminho do painel ──────────────────────── */

describe("provedor sabotado, pelo painel", () => {
  /** Provedor fora do ar: o SDK devolve `error` de rede. */
  it("ECONNREFUSED: a resposta fica de pé e a falha vai para o Sentry", async () => {
    h.respostasDoResend = [
      { data: null, error: { name: "application_error", message: "connect ECONNREFUSED 52.1.2.3:443" } },
    ];

    const r = await writeSupportReply(entrada());
    await aguardarEnvios();

    expect(r.status).toBe("RESPONDIDO");
    expect(h.mensagens).toHaveLength(1);
    expect(h.notificacoes).toHaveLength(1);
    expect(h.auditoriaDoTenant).toHaveLength(1);
    // Queda de rede é transitória: o retry do domínio roda também pelo painel.
    expect(h.tentativasNoResend).toHaveLength(SUPPORT_EMAIL_TENTATIVAS);
    expect(h.capturas).toHaveLength(1);
    expect(h.capturas[0]?.mensagem).toMatch(/não foi entregue/i);
  });

  it("429: reenvia com backoff e entrega na tentativa seguinte", async () => {
    h.respostasDoResend = [
      { data: null, error: { name: "rate_limit_exceeded", message: "429 Too Many Requests" } },
      { data: { id: "re_ok" }, error: null },
    ];

    await writeSupportReply(entrada());
    await aguardarEnvios();

    expect(h.tentativasNoResend).toHaveLength(2);
    // Deu certo na segunda: nada de ruído no Sentry.
    expect(h.capturas).toHaveLength(0);
  });

  /** 4xx definitivo: UMA tentativa, um evento. Reenviar daria o mesmo erro. */
  it("4xx definitivo não é reenviado três vezes", async () => {
    h.respostasDoResend = [
      { data: null, error: { name: "validation_error", message: "to é inválido" } },
    ];

    const r = await writeSupportReply(entrada());
    await aguardarEnvios();

    expect(r.status).toBe("RESPONDIDO");
    expect(h.tentativasNoResend).toHaveLength(1);
    expect(h.capturas).toHaveLength(1);
    expect(h.capturas[0]?.campos).toMatchObject({ ticketId: "t1", tenantId: "org_1", attempt: 1 });
    expect(h.notificacoes).toHaveLength(1);
  });

  /**
   * SEM `RESEND_API_KEY` EM PRODUÇÃO: o `lib/email.ts` LANÇA — e o `throw` não
   * chega a quem respondeu.
   *
   * É a metade que `test/email-provedor.test.ts` não consegue provar sozinho:
   * lá o `throw` é o comportamento esperado; aqui o que se cobra é que ele morra
   * na porta de e-mail, com a resposta e o sino intactos e o admin recebendo
   * `RESPONDIDO`.
   */
  it("sem RESEND_API_KEY em produção, o throw morre na porta e a resposta vive", async () => {
    delete process.env.RESEND_API_KEY;

    const r = await writeSupportReply(entrada());
    await aguardarEnvios();

    expect(r.status).toBe("RESPONDIDO");
    expect(r.avisoCriado).toBe(true);
    expect(h.mensagens).toHaveLength(1);
    expect(h.notificacoes).toHaveLength(1);
    expect(h.tentativasNoResend).toHaveLength(0);
    // Dois alertas, e os dois querem existir: o `lib/email.ts` diz "a env está
    // faltando" (a causa) e a porta diz "o aviso não foi entregue" (o efeito).
    expect(h.capturas.map((c) => c.mensagem)).toEqual([
      expect.stringMatching(/RESEND_API_KEY ausente/i),
      expect.stringMatching(/não foi entregue/i),
    ]);
  });

  /**
   * FORA DE CONTEXTO DE REQUEST o `after()` do Next LANÇA (job, script, uma
   * server action chamada de um lugar sem escopo). A entrega então é AGUARDADA
   * inline — e é isso que a porta promete no comentário dela.
   *
   * O que NÃO pode acontecer é o meio-termo: `void fn()` solto. Em serverless a
   * função congela e o aviso some sem rastro, e nenhum teste o pegaria depois.
   */
  it("`after()` fora de contexto de request: a entrega acontece inline", async () => {
    h.afterLanca = true;

    const r = await writeSupportReply(entrada());

    // Sem aguardar nada: o e-mail JÁ saiu quando a função devolveu.
    expect(h.agendadas).toHaveLength(0);
    expect(h.tentativasNoResend).toHaveLength(1);
    expect(r.status).toBe("RESPONDIDO");
    expect(h.notificacoes).toHaveLength(1);
  });

  it("`after()` que lança + provedor que recusa: nem assim a resposta cai", async () => {
    h.afterLanca = true;
    h.respostasDoResend = [
      { data: null, error: { name: "validation_error", message: "to é inválido" } },
    ];

    const r = await writeSupportReply(entrada());

    expect(r.status).toBe("RESPONDIDO");
    expect(h.notificacoes).toHaveLength(1);
    expect(h.capturas).toHaveLength(1);
  });
});

/* ── 3. Agrupamento e autor removido, pelo caminho do painel ──────────────── */

describe("agrupamento, pelo painel", () => {
  it("5 respostas seguidas = 1 e-mail, 1 aviso no sino, 5 mensagens", async () => {
    for (let i = 0; i < 5; i += 1) {
      await writeSupportReply(entrada(`resposta número ${i}`));
      await aguardarEnvios();
    }

    expect(h.mensagens).toHaveLength(5);
    expect(h.notificacoes).toHaveLength(1);
    expect(h.tentativasNoResend).toHaveLength(1);
    expect(
      h.infos.filter((i) => i.campos.reason === "aviso_ja_pendente"),
    ).toHaveLength(4);
  });

  it("depois de ler o sino, o próximo e-mail volta a sair", async () => {
    await writeSupportReply(entrada());
    await aguardarEnvios();
    lerOSino();

    await writeSupportReply(entrada("segunda resposta"));
    await aguardarEnvios();

    expect(h.tentativasNoResend).toHaveLength(2);
    expect(h.notificacoes).toHaveLength(1);
    expect(h.notificacoes[0]?.readAt).toBeNull();
  });
});

describe("autor removido da clínica, pelo painel", () => {
  it("nada sai, e o motivo fica NOMEADO no log em inglês", async () => {
    h.membroExiste = false;

    const r = await writeSupportReply(entrada());
    await aguardarEnvios();

    expect(r.status).toBe("RESPONDIDO");
    // O chamado PERMANECE: o histórico é da conta, não do vínculo.
    expect(h.mensagens).toHaveLength(1);
    expect(h.notificacoes).toHaveLength(1);
    expect(h.tentativasNoResend).toHaveLength(0);
    expect(h.capturas).toHaveLength(0);
    expect(h.infos.at(-1)?.campos).toMatchObject({
      ticketId: "t1",
      tenantId: "org_1",
      reason: "autor_fora_da_clinica",
    });
  });

  /**
   * `reason`, e não `motivo`: o scrub de PHI do `@repo/core` é uma ALLOWLIST, e
   * a chave em português sairia como "[removido]" — o log dizendo "não enviei, e
   * não digo por quê". A mesma pegadinha já tem teste do lado do web; o painel
   * tem a própria cópia da porta, então precisa da própria trava.
   */
  it("o `reason` do painel atravessa o scrub de PHI", async () => {
    const { scrubContext } = await import("@repo/core/observability");
    h.membroExiste = false;

    await writeSupportReply(entrada());
    await aguardarEnvios();

    const depois = scrubContext(h.infos.at(-1)?.campos) as Record<string, unknown>;
    expect(depois.reason).toBe("autor_fora_da_clinica");
    expect(depois.ticketId).toBe("t1");
  });

  it("o `attempt` do painel também atravessa o scrub", async () => {
    const { scrubContext } = await import("@repo/core/observability");
    h.respostasDoResend = [
      { data: null, error: { name: "validation_error", message: "to é inválido" } },
    ];

    await writeSupportReply(entrada());
    await aguardarEnvios();

    const depois = scrubContext(h.capturas[0]?.campos) as Record<string, unknown>;
    expect(depois.attempt).toBe(1);
    expect(depois.ticketId).toBe("t1");
  });
});
