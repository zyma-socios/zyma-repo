import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { scrubContext } from "@repo/core";
import {
  SUPPORT_EMAIL_TENTATIVAS,
  SUPPORT_EMAIL_TIMEOUT_MS,
  SUPPORT_EMAIL_BACKOFF_BASE_MS,
} from "@repo/core";

/**
 * SABOTAGEM DO PROVEDOR DE E-MAIL, NA FIAÇÃO DE VERDADE (gate
 * `testar-sistema:falhas`, casos alternativos da 4.3).
 *
 * ─────────────────────────────────────────────────────────────────────────
 * POR QUE ISTO NÃO É REDUNDANTE COM O TESTE DO DOMÍNIO
 *
 * `packages/core/src/support/reply-delivery.test.ts` prova a REGRA com
 * dependências injetadas na mão: dado um `enviar` que rejeita com 429, o
 * algoritmo tenta de novo. Ótimo — e não diz nada sobre o produto, porque nada
 * garante que o `apps/web` ligou o algoritmo no `sendEmail` real, com o prazo
 * real e o Sentry real. Um `entregarAvisoDeResposta` chamado com `tentativas: 1`
 * por engano passaria naquele arquivo inteiro.
 *
 * Aqui a sabotagem entra pela porta que a produção usa — `recordAdminSupportReply`,
 * a mesma função que o painel admin vai chamar — e o único dublê no caminho do
 * e-mail é o PROVEDOR. Prazo, número de tentativas e backoff são os de verdade.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * A INVARIANTE QUE TODOS OS CASOS COMPARTILHAM
 *
 * A `Notification` in-app é a GARANTIA; o e-mail é best-effort. Não importa o
 * que o provedor faça — cair, recusar, demorar para sempre — a resposta do admin
 * e o aviso no sino têm que sobreviver intactos, e o admin não pode esperar.
 * Toda seção deste arquivo reafirma isso, de propósito: é a única coisa que não
 * pode regredir.
 *
 * Relógio FALSO: o backoff real soma 1,5 s e o prazo do provedor, 8 s por
 * tentativa. Uma suíte que dorme 25 s para provar um timeout é uma suíte que
 * alguém desliga.
 */

interface LinhaNotificacao {
  id: string;
  userId: string;
  type: string;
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
  mensagens: [] as { authorType: string; body: string }[],
  notificacoes: [] as LinhaNotificacao[],
  auditoria: [] as { action: string }[],
  /** Cada chamada ao provedor. O tamanho é o número de TENTATIVAS. */
  tentativasDeEnvio: [] as { to: string; subject: string }[],
  emailsEntregues: [] as { to: string }[],
  capturas: [] as { mensagem: string; erro: unknown; contexto: unknown }[],
  infos: [] as { mensagem: string; campos: Record<string, unknown> }[],
  /** Comportamento do provedor: uma função por tentativa (a última se repete). */
  comportamentoDoProvedor: [] as (() => Promise<void>)[],
  membroExiste: true,
  /**
   * O BANCO NEGA a leitura do destinatário (`permission denied`).
   *
   * O cenário nasceu real: até 07/08/2026 o `grant-admin-write.sql` não concedia
   * acesso nenhum ao e-mail do autor, e em produção isto aconteceria em 100% das
   * respostas do painel. O dono resolveu criando a view
   * `support_reply_recipient` e concedendo SELECT só nela — a tabela `user`
   * segue negada, e é isso que se quer.
   *
   * O caso CONTINUA no arquivo porque a negação é uma classe, não um episódio:
   * um `REVOKE` numa migration futura, um papel provisionado pela metade, um
   * corte para outro banco. O que este teste trava é o COMPORTAMENTO da negação
   * — ela LANÇA, não devolve vazio, e por isso o sinal sai como alerta no Sentry
   * com `attempt: 0` em vez do `info` com `reason`. Ver B60.
   */
  bancoNegaLeituraDoUsuario: false,
  agendadas: [] as Promise<unknown>[],
  /**
   * Liga o modo "fora de contexto de request": o `after()` do Next LANÇA.
   *
   * Não é hipótese — é o que ele faz num job, num script ou numa chamada sem
   * escopo de request. A porta `agendar` promete tratar isso, e a promessa
   * precisa de prova.
   */
  afterLanca: false,
  seq: 0,
}));

vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({
  after: (fn: () => Promise<unknown>) => {
    if (h.afterLanca) throw new Error("`after` was called outside a request scope.");
    h.agendadas.push(fn());
  },
}));
vi.mock("@/lib/app-context", () => ({ requireAppContext: vi.fn() }));

vi.mock("@/lib/email", () => ({
  sendEmail: async (mensagem: { to: string; subject: string }) => {
    const i = h.tentativasDeEnvio.length;
    h.tentativasDeEnvio.push({ to: mensagem.to, subject: mensagem.subject });
    const passo =
      h.comportamentoDoProvedor[i] ?? h.comportamentoDoProvedor.at(-1);
    if (passo) {
      await passo();
      return;
    }
    h.emailsEntregues.push({ to: mensagem.to });
  },
}));

vi.mock("@/lib/observability", () => ({
  captureIssue: async (_l: unknown, mensagem: string, erro: unknown, contexto: unknown) => {
    h.capturas.push({ mensagem, erro, contexto });
  },
  log: {
    suporte: {
      info: (mensagem: string, campos: Record<string, unknown>) =>
        h.infos.push({ mensagem, campos }),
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
 * Mockar só `@repo/db` deixaria o `PrismaClient` de verdade subir, e a sabotagem
 * do PROVEDOR viraria uma suíte tentando falar com o Postgres.
 */
const db = vi.hoisted(() => {
  const tx = {
    supportTicket: {
      findUnique: async () => (h.ticket ? { ...h.ticket } : null),
      update: async ({ data }: { data: Record<string, unknown> }) => {
        if (h.ticket) {
          h.ticket = { ...h.ticket, ...(data as Partial<NonNullable<typeof h.ticket>>) };
        }
        return h.ticket;
      },
      /*
       * `avancarLastMessageAt` usa `updateMany` com a comparação NO `where` (a
       * correção da corrida DIV4): sob READ COMMITTED quem compara é o Postgres,
       * na hora da escrita. O dublê honra o `lt` em vez de escrever cego — sem
       * isso, "a thread não anda para trás" passaria aqui por acidente.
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
      create: async ({ data }: { data: { authorType: string; body: string } }) => {
        h.mensagens.push(data);
        return { id: `m_${(h.seq += 1)}`, ...data, createdAt: new Date("2026-08-03T12:00:00.000Z") };
      },
    },
    notification: {
      findUnique: async ({
        where,
      }: {
        where: { tenantId_userId_dedupeKey: { userId: string; dedupeKey: string } };
      }) =>
        h.notificacoes.find(
          (n) =>
            n.userId === where.tenantId_userId_dedupeKey.userId &&
            n.dedupeKey === where.tenantId_userId_dedupeKey.dedupeKey,
        ) ?? null,
      delete: async ({ where }: { where: { id: string } }) => {
        h.notificacoes = h.notificacoes.filter((n) => n.id !== where.id);
      },
      create: async ({ data }: { data: Omit<LinhaNotificacao, "id" | "readAt"> }) => {
        const linha = { ...data, id: `n_${(h.seq += 1)}`, readAt: null };
        h.notificacoes.push(linha);
        return linha;
      },
    },
    auditLog: {
      create: async ({ data }: { data: { action: string } }) => {
        h.auditoria.push(data);
        return data;
      },
    },
  };
  return {
    withTenant: async <T,>(_t: string, fn: (t: typeof tx) => Promise<T>) => fn(tx),
    prisma: {
      member: { findFirst: async () => (h.membroExiste ? { id: "member_1" } : null) },
      /*
       * O e-mail vem da VIEW `support_reply_recipient` por `$queryRaw`, não de
       * `prisma.user` (decisão do dono, 07/08/2026 — o painel não ganha SELECT
       * na tabela `user`). A sabotagem continua sendo a mesma: negação de
       * privilégio LANÇA, não devolve vazio. Só mudou o objeto negado.
       */
      $queryRaw: async () => {
        if (h.bancoNegaLeituraDoUsuario) {
          throw new Error('permission denied for view "support_reply_recipient"');
        }
        return [{ email: "medico@clinica.test" }];
      },
      organization: { findUnique: async () => ({ name: "Clínica Bem Viver" }) },
    },
  };
});

vi.mock("@repo/db", () => ({ withTenant: db.withTenant, prisma: db.prisma }));
vi.mock("@repo/db/tenant", () => ({ withTenant: db.withTenant }));
vi.mock("@repo/db/client", () => ({ prisma: db.prisma }));

const { recordAdminSupportReply } = await import("@/lib/support-service");

const ENTRADA = {
  tenantId: "org_1",
  ticketId: "t1",
  adminUserId: "adm_1",
  body: "Corrigimos a emissão hoje de manhã; pode tentar de novo por favor.",
};

/* ── Formas de falha do provedor, com o texto que ele realmente produz ─────── */

/** Provedor FORA DO AR: a conexão nem se estabelece. */
const quedaTotal = () => {
  throw new Error("connect ECONNREFUSED 52.1.2.3:443");
};
/** 429 do Resend: o embrulho do `sendEmail` põe o nome do erro na mensagem. */
const rateLimit429 = () => {
  throw new Error("[email:resend] falha rate_limit_exceeded → 429 Too Many Requests");
};
/** Provedor LENTO: a promessa nunca assenta. Quem desiste é o prazo. */
const nuncaResponde = () => new Promise<void>(() => {});
/** 4xx DEFINITIVO: o Resend recusou o destinatário. Reenviar dá o mesmo erro. */
const recusaDefinitiva = () => {
  throw new Error("[email:resend] falha validation_error → 422: `to` é inválido");
};

function provedor(...passos: (() => Promise<void> | never)[]) {
  h.comportamentoDoProvedor = passos.map((p) => async () => {
    await p();
  });
}

/**
 * Avança o relógio falso o suficiente para o backoff e os prazos vencerem, e
 * aguarda tudo que o `after()` agendou.
 */
async function deixarOEnvioTerminar(): Promise<void> {
  const teto =
    SUPPORT_EMAIL_TENTATIVAS * SUPPORT_EMAIL_TIMEOUT_MS +
    SUPPORT_EMAIL_BACKOFF_BASE_MS * 2 ** SUPPORT_EMAIL_TENTATIVAS;
  await vi.advanceTimersByTimeAsync(teto + 1_000);
  await Promise.all(h.agendadas);
}

beforeEach(() => {
  vi.useFakeTimers();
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
  h.mensagens = [];
  h.notificacoes = [];
  h.auditoria = [];
  h.tentativasDeEnvio = [];
  h.emailsEntregues = [];
  h.capturas = [];
  h.infos = [];
  h.comportamentoDoProvedor = [];
  h.membroExiste = true;
  h.bancoNegaLeituraDoUsuario = false;
  h.agendadas = [];
  h.afterLanca = false;
  h.seq = 0;
});

afterEach(() => {
  vi.useRealTimers();
});

/* ── 1. Provedor fora do ar ───────────────────────────────────────────────── */

describe("provedor de e-mail fora do ar", () => {
  it("o chamado NÃO some e o aviso no sino continua valendo", async () => {
    provedor(quedaTotal);

    const r = await recordAdminSupportReply(ENTRADA);
    await deixarOEnvioTerminar();

    expect(r.ok).toBe(true);
    expect(h.mensagens).toHaveLength(1);
    expect(h.ticket?.status).toBe("RESPONDIDO");
    expect(h.notificacoes).toHaveLength(1);
    expect(h.notificacoes[0]).toMatchObject({ type: "suporte_respondido", readAt: null });
    expect(h.auditoria[0]?.action).toBe("support.admin_replied");
    expect(h.emailsEntregues).toHaveLength(0);
  });

  it("a falha vai para o Sentry uma vez, com o número de tentativas", async () => {
    provedor(quedaTotal);

    await recordAdminSupportReply(ENTRADA);
    await deixarOEnvioTerminar();

    // Queda de rede é transitória: tenta o total do contrato antes de desistir.
    expect(h.tentativasDeEnvio).toHaveLength(SUPPORT_EMAIL_TENTATIVAS);
    expect(h.capturas).toHaveLength(1);
    expect(h.capturas[0]?.mensagem).toMatch(/não foi entregue/i);
    expect(h.capturas[0]?.contexto).toMatchObject({
      ticketId: "t1",
      tenantId: "org_1",
      attempt: SUPPORT_EMAIL_TENTATIVAS,
    });
  });

  it("nem o corpo da resposta nem o e-mail do destinatário vão no evento", async () => {
    provedor(quedaTotal);

    await recordAdminSupportReply(ENTRADA);
    await deixarOEnvioTerminar();

    const registrado = JSON.stringify(h.capturas[0]?.contexto);
    expect(registrado).not.toContain("emissão");
    expect(registrado).not.toContain("medico@clinica.test");
  });
});

/* ── 2. 429 do Resend ─────────────────────────────────────────────────────── */

describe("Resend respondendo 429", () => {
  it("tenta de novo com backoff e entrega na tentativa seguinte", async () => {
    provedor(rateLimit429, async () => {
      h.emailsEntregues.push({ to: "medico@clinica.test" });
    });

    await recordAdminSupportReply(ENTRADA);
    await deixarOEnvioTerminar();

    expect(h.tentativasDeEnvio).toHaveLength(2);
    expect(h.emailsEntregues).toHaveLength(1);
    // Deu certo: nada de ruído no Sentry por uma falha que se resolveu sozinha.
    expect(h.capturas).toHaveLength(0);
  });

  /**
   * O RETRY ESPERA DE VERDADE. Sem avançar o relógio, a segunda tentativa não
   * acontece — que é a prova de que existe backoff, e não um laço imediato que
   * só multiplica recusas no painel do provedor.
   */
  it("o reenvio não é imediato — sem passar o tempo, ele não acontece", async () => {
    provedor(rateLimit429, async () => {
      h.emailsEntregues.push({ to: "medico@clinica.test" });
    });

    await recordAdminSupportReply(ENTRADA);
    await vi.advanceTimersByTimeAsync(SUPPORT_EMAIL_BACKOFF_BASE_MS - 1);

    expect(h.tentativasDeEnvio).toHaveLength(1);
    expect(h.emailsEntregues).toHaveLength(0);

    await deixarOEnvioTerminar();
    expect(h.emailsEntregues).toHaveLength(1);
  });

  /**
   * "A NOTIFICAÇÃO IN-APP NÃO ESPERA O E-MAIL", literalmente: no instante em que
   * `recordAdminSupportReply` devolve, o aviso JÁ está gravado e o e-mail ainda
   * está no meio do backoff. Se um dia o envio for movido para dentro da
   * transação, este teste é o que vai vermelho.
   */
  it("o aviso no sino já existe enquanto o e-mail ainda está tentando", async () => {
    provedor(rateLimit429, async () => {
      h.emailsEntregues.push({ to: "medico@clinica.test" });
    });

    await recordAdminSupportReply(ENTRADA);

    expect(h.notificacoes).toHaveLength(1);
    expect(h.emailsEntregues).toHaveLength(0);
  });
});

/* ── 3. Provedor lento ────────────────────────────────────────────────────── */

describe("provedor lento", () => {
  /**
   * O e-mail é agendado com o `after()` do Next — roda DEPOIS da resposta HTTP.
   * Com o provedor pendurado para sempre, `recordAdminSupportReply` ainda assim
   * resolve: quem responde o chamado é a pessoa do suporte, e ela não pode ficar
   * olhando um spinner enquanto o Resend decide o que fazer.
   */
  it("não bloqueia a resposta do admin", async () => {
    provedor(nuncaResponde);

    const r = await recordAdminSupportReply(ENTRADA);

    expect(r.ok).toBe(true);
    expect(r.data?.avisoCriado).toBe(true);
    expect(h.notificacoes).toHaveLength(1);
    /*
     * O admin já foi respondido e o provedor NEM COMEÇOU a ser chamado: o
     * `after()` só destrava depois. É o sinal mais forte possível de que o
     * e-mail está fora do caminho crítico.
     */
    expect(h.tentativasDeEnvio).toHaveLength(0);
    expect(h.emailsEntregues).toHaveLength(0);

    // Deixando o `after()` andar, o envio começa — e fica pendurado para
    // sempre, sem que isso mude nada do que já foi devolvido.
    await vi.advanceTimersByTimeAsync(SUPPORT_EMAIL_TIMEOUT_MS - 1);
    expect(h.tentativasDeEnvio).toHaveLength(1);
    expect(h.emailsEntregues).toHaveLength(0);
    expect(h.capturas).toHaveLength(0);
  });

  it("o prazo explícito desiste em vez de segurar o processo para sempre", async () => {
    provedor(nuncaResponde);

    await recordAdminSupportReply(ENTRADA);
    await deixarOEnvioTerminar();

    expect(h.tentativasDeEnvio).toHaveLength(SUPPORT_EMAIL_TENTATIVAS);
    expect(h.capturas).toHaveLength(1);
    expect((h.capturas[0]?.erro as Error)?.name).toBe("SupportEmailTimeoutError");
    expect(h.notificacoes).toHaveLength(1);
  });
});

/* ── 4. Autor removido da clínica, e o motivo sobrevivendo ao scrub ───────── */

describe("autor removido da clínica", () => {
  it("não envia, e o motivo fica registrado", async () => {
    h.membroExiste = false;

    const r = await recordAdminSupportReply(ENTRADA);
    await deixarOEnvioTerminar();

    expect(r.ok).toBe(true);
    expect(h.tentativasDeEnvio).toHaveLength(0);
    expect(h.capturas).toHaveLength(0);
    // O chamado PERMANECE: o histórico é da conta, não do vínculo.
    expect(h.mensagens).toHaveLength(1);
    expect(h.notificacoes).toHaveLength(1);
    expect(h.infos.at(-1)?.campos).toMatchObject({ reason: "autor_fora_da_clinica" });
  });

  /**
   * O CONSERTO DE `c1e80bc`, VIRADO EM TESTE PERMANENTE.
   *
   * "Registrar o motivo" não é escrever o motivo no objeto de log: é ele
   * CHEGAR do outro lado. O scrub de PHI é uma ALLOWLIST (`SAFE_CONTEXT_KEYS`),
   * então uma chave em português — `motivo` — sai como `[removido]` e o log
   * vira "não enviei, e não digo por quê". O acceptance criterion passaria na
   * revisão do código e falharia na investigação de verdade.
   *
   * Este teste passa os campos LOGADOS pelo scrub de verdade e cobra que o
   * porquê sobreviva. O contraste com `motivo` está aqui para explicar o
   * porquê da chave inglesa a quem for renomear.
   */
  it("a chave `reason` atravessa o scrub de PHI — `motivo` não atravessaria", async () => {
    h.membroExiste = false;

    await recordAdminSupportReply(ENTRADA);
    await deixarOEnvioTerminar();

    const campos = h.infos.at(-1)?.campos ?? {};
    const depoisDoScrub = scrubContext(campos) as Record<string, unknown>;

    expect(depoisDoScrub.reason).toBe("autor_fora_da_clinica");
    expect(depoisDoScrub.ticketId).toBe("t1");

    // A versão em português seria apagada — é o bug que `c1e80bc` corrigiu.
    const comChaveEmPortugues = scrubContext({ motivo: "autor_fora_da_clinica" }) as Record<
      string,
      unknown
    >;
    expect(comChaveEmPortugues.motivo).toBe("[removido]");
  });

  it("`attempt` também sobrevive ao scrub (o Sentry precisa dele)", async () => {
    provedor(quedaTotal);

    await recordAdminSupportReply(ENTRADA);
    await deixarOEnvioTerminar();

    const depoisDoScrub = scrubContext(h.capturas[0]?.contexto) as Record<string, unknown>;
    expect(depoisDoScrub.attempt).toBe(SUPPORT_EMAIL_TENTATIVAS);
  });
});

/* ── 5. 4xx definitivo: uma tentativa, um evento ──────────────────────────── */

describe("recusa definitiva do provedor (4xx)", () => {
  /**
   * O CONTRASTE COM A QUEDA DE REDE, e o motivo de ele existir.
   *
   * Um 422 de destinatário inválido reenviado três vezes gasta o prazo para dar
   * o mesmo erro e enche o Sentry com o mesmo caso três vezes — ruído que treina
   * o time a ignorar o alerta. A distinção mora em `ehFalhaTransitoria`, no
   * domínio; o que se cobra AQUI é que a fiação do web esteja usando essa
   * distinção de verdade, e não um laço de retry cego.
   */
  it("não reenvia, escala uma vez e não espera nada", async () => {
    provedor(recusaDefinitiva);

    const r = await recordAdminSupportReply(ENTRADA);
    await deixarOEnvioTerminar();

    expect(r.ok).toBe(true);
    expect(h.tentativasDeEnvio).toHaveLength(1);
    expect(h.capturas).toHaveLength(1);
    expect(h.capturas[0]?.contexto).toMatchObject({ attempt: 1 });
    // A invariante de sempre: a recusa do provedor não desfaz o que foi gravado.
    expect(h.mensagens).toHaveLength(1);
    expect(h.notificacoes).toHaveLength(1);
    expect(h.ticket?.status).toBe("RESPONDIDO");
  });

  /**
   * Sem passar o tempo, a única tentativa JÁ aconteceu — o espelho do teste de
   * backoff do 429. Lá o segundo envio exige o relógio andar; aqui não há
   * segundo envio para esperar.
   */
  it("a decisão é imediata: não há backoff a cumprir", async () => {
    provedor(recusaDefinitiva);

    await recordAdminSupportReply(ENTRADA);
    await Promise.all(h.agendadas);

    expect(h.tentativasDeEnvio).toHaveLength(1);
    expect(h.capturas).toHaveLength(1);
  });
});

/* ── 6. Sem contexto de request: o `after()` LANÇA ────────────────────────── */

describe("fora de contexto de request", () => {
  /**
   * O `after()` do Next não é opcional-silencioso: fora de um request ele
   * LANÇA. Acontece em job, script, seed e em qualquer chamada que não venha de
   * uma rota — e a porta `agendar` promete, por escrito, que nesse caso a
   * entrega é AGUARDADA inline.
   *
   * O que NÃO pode existir é o meio-termo — `void fn()` solto. Em serverless a
   * função congela quando a resposta sai e o aviso morre sem rastro: um defeito
   * que não deixa log, não deixa erro e só aparece como "o suporte respondeu e
   * a clínica não soube".
   */
  it("a entrega acontece inline, antes de a função devolver", async () => {
    h.afterLanca = true;

    const r = await recordAdminSupportReply(ENTRADA);

    // Sem avançar relógio e sem aguardar promessa nenhuma: o e-mail JÁ saiu.
    expect(h.agendadas).toHaveLength(0);
    expect(h.tentativasDeEnvio).toHaveLength(1);
    expect(h.emailsEntregues).toHaveLength(1);
    expect(r.ok).toBe(true);
    expect(h.notificacoes).toHaveLength(1);
  });

  /**
   * NENHUMA PROMESSA SOLTA: a entrega inline é AGUARDADA, e a prova é o
   * provedor lento. Se o envio fosse disparado sem `await`, a função devolveria
   * na hora com o provedor pendurado — exatamente o vazamento que o comentário
   * da porta diz não existir.
   */
  it("com provedor lento, a função só devolve depois do prazo — não vaza promessa", async () => {
    h.afterLanca = true;
    provedor(nuncaResponde);

    let devolveu = false;
    const chamada = recordAdminSupportReply(ENTRADA).then((r) => {
      devolveu = true;
      return r;
    });

    // O provedor já foi chamado (inline) e a função AINDA não devolveu.
    await vi.advanceTimersByTimeAsync(SUPPORT_EMAIL_TIMEOUT_MS - 1);
    expect(h.tentativasDeEnvio).toHaveLength(1);
    expect(devolveu).toBe(false);

    await deixarOEnvioTerminar();
    const r = await chamada;

    expect(r.ok).toBe(true);
    expect(h.tentativasDeEnvio).toHaveLength(SUPPORT_EMAIL_TENTATIVAS);
    expect(h.capturas).toHaveLength(1);
    // A resposta e o aviso continuam de pé, como em todos os outros casos.
    expect(h.mensagens).toHaveLength(1);
    expect(h.notificacoes).toHaveLength(1);
  });

  /** O `after()` que lança não vira erro para quem respondeu, em caso nenhum. */
  it("`after()` lançando + provedor recusando: ainda assim `ok: true`", async () => {
    h.afterLanca = true;
    provedor(recusaDefinitiva);

    const r = await recordAdminSupportReply(ENTRADA);

    expect(r.ok).toBe(true);
    expect(r.data?.avisoCriado).toBe(true);
    expect(h.capturas).toHaveLength(1);
  });
});

/* ── 7. O banco NEGA a leitura do destinatário ────────────────────────────── */

describe("sem permissão para ler o destinatário", () => {
  /**
   * O CENÁRIO DE PRODUÇÃO QUE NENHUMA MÁQUINA DE DEV REPRODUZ.
   *
   * `resolverDestinatario` lê `user.email` com o cliente BASE. No `apps/web`
   * isso roda como `zyma_app` e funciona. No painel, a MESMA função roda sob a
   * conexão do `zyma_admin` — e `grant-admin-write.sql` não concede
   * `SELECT ON "user"`: está lá como pendência aberta, esperando decisão do
   * dono entre uma view de destinatário e o GRANT amplo.
   *
   * ⚠️ O QUE ESTE TESTE CORRIGE NO ENTENDIMENTO DO CASO. É natural supor que a
   * negação caia no caminho "autor fora da clínica" — `resolverDestinatario`
   * devolve `null` quando não acha o usuário, e `null` vira
   * `autor_fora_da_clinica`. Não é o que acontece: um GRANT negado não devolve
   * vazio, LANÇA. O `Promise.all` rejeita, a exceção passa por fora de
   * `entregarAvisoDeResposta` (que nunca chega a ser chamado) e é apanhada pelo
   * `try/catch` de `agendarEnvioDoAviso`.
   *
   * A diferença importa numa investigação: não há `info` com
   * `reason: autor_fora_da_clinica`, e sim um evento de FALHA no Sentry com
   * `attempt: 0` — "nem cheguei a tentar enviar". Procurar no lugar errado custa
   * a primeira hora de qualquer incidente.
   */
  it("a resposta sobrevive e a falha é ESCALADA, não registrada como pulo", async () => {
    h.bancoNegaLeituraDoUsuario = true;

    const r = await recordAdminSupportReply(ENTRADA);
    await deixarOEnvioTerminar();

    // A invariante de sempre, agora contra uma falha de PERMISSÃO.
    expect(r.ok).toBe(true);
    expect(h.mensagens).toHaveLength(1);
    expect(h.notificacoes).toHaveLength(1);
    expect(h.ticket?.status).toBe("RESPONDIDO");

    // O provedor nem foi procurado, e o evento diz exatamente isso.
    expect(h.tentativasDeEnvio).toHaveLength(0);
    expect(h.capturas).toHaveLength(1);
    expect(h.capturas[0]?.contexto).toMatchObject({
      ticketId: "t1",
      tenantId: "org_1",
      attempt: 0,
    });
    expect((h.capturas[0]?.erro as Error)?.message).toMatch(/permission denied/i);
  });

  /** E NÃO existe o `info` de pulo — é o outro lado da mesma afirmação. */
  it("não há log de `autor_fora_da_clinica` para uma negação de GRANT", async () => {
    h.bancoNegaLeituraDoUsuario = true;

    await recordAdminSupportReply(ENTRADA);
    await deixarOEnvioTerminar();

    expect(h.infos.filter((i) => i.campos.reason === "autor_fora_da_clinica")).toHaveLength(0);
  });

  /** `attempt: 0` precisa atravessar o scrub, senão o evento perde o que o distingue. */
  it("`attempt: 0` sobrevive ao scrub de PHI", async () => {
    h.bancoNegaLeituraDoUsuario = true;

    await recordAdminSupportReply(ENTRADA);
    await deixarOEnvioTerminar();

    const depoisDoScrub = scrubContext(h.capturas[0]?.contexto) as Record<string, unknown>;
    expect(depoisDoScrub.attempt).toBe(0);
    expect(depoisDoScrub.ticketId).toBe("t1");
  });
});
