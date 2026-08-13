import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * `getSupportThread` — O CAMINHO DE LEITURA (SPEC 4.2).
 *
 * ─────────────────────────────────────────────────────────────────────────
 * POR QUE ESTE ARQUIVO EXISTE
 *
 * `support-actions.test.ts` cobre a ESCRITA (`replySupportTicket`) e prova que
 * quem não vê não responde. Mas o acceptance criterion da 4.2 é literalmente
 * sobre LEITURA — "ticket de outro tenant → 404, nem por URL direta" — e a URL
 * direta não passa por `replySupportTicket`: passa por `getSupportThread`, que
 * é o que a página `/suporte/[ticketId]` chama.
 *
 * O gate de segurança percorreu este caminho com sondagens temporárias e as
 * apagou. Sondagem que some não protege ninguém na terça-feira seguinte: quem
 * trocar o `null` por um `throw` tipado, ou acrescentar um `include` de
 * mensagens antes do gate, não encontra nada vermelho. Agora encontra.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * O QUE UM 404 PRECISA SER PARA VALER
 *
 * Não basta os três casos devolverem `null`. Um 404 que MENTE devolvendo a
 * mesma coisa mas fazendo trabalho diferente ainda é um oráculo:
 *
 *   • se o caso negado buscasse as mensagens antes de decidir, a thread alheia
 *     atravessaria o processo — e um erro de serialização, uma métrica ou um
 *     log de query a exporia;
 *   • se o caso negado custasse duas queries e o inexistente uma, a diferença
 *     de tempo diria "este chamado existe" para quem cronometra.
 *
 * Por isso o dublê CONTA as chamadas: as asserções são sobre o trabalho feito,
 * não só sobre o valor devolvido.
 */

interface ChamadoFalso {
  id: string;
  status: "ABERTO" | "EM_ANDAMENTO" | "RESPONDIDO" | "FECHADO";
  category: string;
  subject: string;
  openedByUserId: string;
  lastMessageAt: Date;
  createdAt: Date;
}

interface MensagemFalsa {
  id: string;
  ticketId: string;
  authorType: "USUARIO" | "ADMIN";
  authorId: string;
  body: string;
  createdAt: Date;
}

const h = vi.hoisted(() => ({
  ctx: {
    userId: "u_medico",
    tenantId: "org_1",
    memberRole: "MEDICO",
    role: "MEDICO",
  },
  opcoesDoContexto: [] as unknown[],
  /** Tudo que o dublê de banco recebeu — a base das asserções de trabalho. */
  chamadas: [] as { modelo: string; metodo: string; args: unknown }[],
  chamados: [] as ChamadoFalso[],
  mensagens: [] as MensagemFalsa[],
  /** Sabotagem: a gravação da trilha falha (hiccup do banco, disco cheio). */
  falhaAoAuditar: null as Error | null,
}));

vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ after: (fn: () => Promise<unknown>) => void fn() }));

vi.mock("@/lib/app-context", () => ({
  requireAppContext: async (opcoes?: unknown) => {
    h.opcoesDoContexto.push(opcoes);
    return h.ctx;
  },
}));

vi.mock("@/lib/email", () => ({ sendEmail: async () => {} }));
vi.mock("@/lib/observability", () => ({
  captureIssue: async () => {},
  log: { suporte: { info: () => {}, error: () => {} } },
}));

vi.mock("@repo/db", () => {
  const registrar = (modelo: string, metodo: string, args: unknown) => {
    h.chamadas.push({ modelo, metodo, args });
  };
  const tx = {
    supportTicket: {
      findUnique: async (args: { where: { id: string } }) => {
        registrar("supportTicket", "findUnique", args);
        /*
         * O RLS é o que torna o chamado de OUTRA clínica invisível: para o
         * `apps/web`, que conecta como `zyma_app` com RLS forçada, a linha
         * simplesmente não existe. O dublê reproduz isso não tendo a linha —
         * e é por isso que "outro tenant" e "inexistente" são, no código, o
         * MESMO caminho.
         */
        return h.chamados.find((t) => t.id === args.where.id) ?? null;
      },
    },
    supportMessage: {
      findMany: async (args: { where: { ticketId: string } }) => {
        registrar("supportMessage", "findMany", args);
        return h.mensagens
          .filter((m) => m.ticketId === args.where.ticketId)
          .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
      },
    },
    auditLog: {
      create: async (args: unknown) => {
        registrar("auditLog", "create", args);
        if (h.falhaAoAuditar) throw h.falhaAoAuditar;
        return {};
      },
    },
    notification: { findUnique: async () => null, delete: async () => {}, create: async () => ({}) },
  };
  return {
    withTenant: async <T,>(_tenantId: string, fn: (t: typeof tx) => Promise<T>) => fn(tx),
    prisma: { user: { findMany: async () => [] } },
  };
});

const { getSupportThread } = await import("@/lib/support-service");

const T0 = new Date("2026-08-01T09:00:00.000Z");

function semearChamado(over: Partial<ChamadoFalso> = {}): ChamadoFalso {
  const linha: ChamadoFalso = {
    id: "t_do_medico",
    status: "RESPONDIDO",
    category: "PROBLEMA",
    subject: "A agenda some depois de salvar",
    openedByUserId: "u_medico",
    lastMessageAt: new Date("2026-08-03T12:00:00.000Z"),
    createdAt: T0,
    ...over,
  };
  h.chamados.push(linha);
  return linha;
}

function semearMensagem(over: Partial<MensagemFalsa> & { ticketId: string }): MensagemFalsa {
  const linha: MensagemFalsa = {
    id: `m_${h.mensagens.length + 1}`,
    authorType: "USUARIO",
    authorId: "u_medico",
    body: "texto",
    createdAt: T0,
    ...over,
  };
  h.mensagens.push(linha);
  return linha;
}

/** Quantas vezes o banco foi tocado, por modelo. */
function contar(modelo: string): number {
  return h.chamadas.filter((c) => c.modelo === modelo).length;
}

beforeEach(() => {
  h.ctx = { userId: "u_medico", tenantId: "org_1", memberRole: "MEDICO", role: "MEDICO" };
  h.opcoesDoContexto = [];
  h.chamadas = [];
  h.chamados = [];
  h.mensagens = [];
  h.falhaAoAuditar = null;
});

/* ── Os três 404 ──────────────────────────────────────────────────────────── */

describe("getSupportThread — os três casos de 404 são o MESMO 404", () => {
  it("chamado inexistente: null", async () => {
    expect(await getSupportThread("t_que_nunca_existiu")).toBeNull();
  });

  it("chamado de OUTRA clínica (invisível pelo RLS): null, e não erro", async () => {
    // Nada semeado = o RLS não devolve a linha. O importante é não explodir:
    // um 500 aqui também confirmaria que alguma coisa aconteceu.
    await expect(getSupportThread("t_de_outra_clinica")).resolves.toBeNull();
  });

  /**
   * IDOR DE PAPEL (D45), o caso que o RLS NÃO cobre: mesmo tenant, chamado da
   * secretária, papel MEDICO. Para o Postgres os dois são a mesma clínica.
   */
  it("chamado da SECRETARIA do mesmo tenant, lido por MEDICO: null", async () => {
    semearChamado({ id: "t_da_recepcao", openedByUserId: "u_recepcao" });
    expect(await getSupportThread("t_da_recepcao")).toBeNull();
  });

  it("os três devolvem exatamente o mesmo valor", async () => {
    semearChamado({ id: "t_da_recepcao", openedByUserId: "u_recepcao" });
    const inexistente = await getSupportThread("t_que_nunca_existiu");
    const outroTenant = await getSupportThread("t_de_outra_clinica");
    const semVisibilidade = await getSupportThread("t_da_recepcao");
    expect(inexistente).toEqual(outroTenant);
    expect(outroTenant).toEqual(semVisibilidade);
  });

  /**
   * MESMO CUSTO. Uma query a mais no caso negado é um cronômetro dizendo "este
   * chamado existe" — o 404 idêntico só vale enquanto o trabalho também for.
   */
  it("os três custam o mesmo: uma leitura de chamado e nenhuma de mensagem", async () => {
    semearChamado({ id: "t_da_recepcao", openedByUserId: "u_recepcao" });
    semearMensagem({ ticketId: "t_da_recepcao", body: "conteúdo da recepção" });

    for (const id of ["t_que_nunca_existiu", "t_de_outra_clinica", "t_da_recepcao"]) {
      h.chamadas = [];
      await getSupportThread(id);
      expect(contar("supportTicket")).toBe(1);
      expect(contar("supportMessage")).toBe(0);
    }
  });

  /**
   * A thread negada NÃO é buscada. Mais forte do que "não é devolvida": o corpo
   * alheio nunca chega a existir no processo, então não há como vazar por log,
   * erro de serialização ou payload do RSC.
   */
  it("nenhum corpo de mensagem alheia é lido no caminho negado", async () => {
    semearChamado({ id: "t_da_recepcao", openedByUserId: "u_recepcao" });
    semearMensagem({ ticketId: "t_da_recepcao", body: "o paciente da sala 2 reclamou" });

    await getSupportThread("t_da_recepcao");
    expect(JSON.stringify(h.chamadas)).not.toContain("sala 2");
  });
});

/* ── Quem PODE ler ────────────────────────────────────────────────────────── */

describe("getSupportThread — quem pode ler, lê", () => {
  beforeEach(() => {
    semearChamado({ id: "t_da_recepcao", openedByUserId: "u_recepcao" });
    semearMensagem({
      ticketId: "t_da_recepcao",
      authorId: "u_recepcao",
      body: "primeira",
      createdAt: new Date("2026-08-01T09:00:00.000Z"),
    });
    semearMensagem({
      ticketId: "t_da_recepcao",
      authorType: "ADMIN",
      authorId: "adm_1",
      body: "segunda",
      createdAt: new Date("2026-08-02T09:00:00.000Z"),
    });
  });

  it("o autor lê o próprio chamado", async () => {
    h.ctx = { ...h.ctx, userId: "u_recepcao", memberRole: "SECRETARIA", role: "SECRETARIA" };
    const thread = await getSupportThread("t_da_recepcao");
    expect(thread?.id).toBe("t_da_recepcao");
    expect(thread?.abertoPorVoce).toBe(true);
    expect(thread?.viewerUserId).toBe("u_recepcao");
  });

  it("ADMIN lê o chamado de qualquer pessoa do tenant (read_all)", async () => {
    h.ctx = { ...h.ctx, userId: "u_admin", memberRole: "ADMIN", role: "ADMIN" };
    const thread = await getSupportThread("t_da_recepcao");
    expect(thread?.subject).toBe("A agenda some depois de salvar");
    // Ler não é ter aberto: o rótulo "Você" não pode aparecer nas mensagens.
    expect(thread?.abertoPorVoce).toBe(false);
  });

  /** Pela UNIÃO de papéis (`parseMemberRoles`) — sem caso especial em lugar nenhum. */
  it('"ADMIN,MEDICO" lê pela união de papéis', async () => {
    h.ctx = { ...h.ctx, userId: "u_dono", memberRole: "ADMIN,MEDICO", role: "ADMIN,MEDICO" };
    const thread = await getSupportThread("t_da_recepcao");
    expect(thread).not.toBeNull();
    expect(thread?.podeResponder).toBe(true);
  });

  /** Papel vazio (vínculo quebrado, sessão antiga) NEGA — fail-closed. */
  it("papel vazio ou desconhecido não lê nem o chamado dos outros", async () => {
    for (const papel of ["", "   ", "VISITANTE"]) {
      h.ctx = { ...h.ctx, userId: "u_qualquer", memberRole: papel, role: papel };
      expect(await getSupportThread("t_da_recepcao")).toBeNull();
    }
  });

  /**
   * Papel vazio lendo o PRÓPRIO chamado também nega: `podeVerChamado` exige
   * `read_own`, e não "ser o autor". Ser autor não é permissão.
   */
  it("papel vazio não lê nem o que ele mesmo abriu", async () => {
    h.ctx = { ...h.ctx, userId: "u_recepcao", memberRole: "", role: "" };
    expect(await getSupportThread("t_da_recepcao")).toBeNull();
  });

  it("a thread sai em ordem cronológica, com datas em ISO (sem Date cru no RSC)", async () => {
    h.ctx = { ...h.ctx, userId: "u_admin", memberRole: "ADMIN", role: "ADMIN" };
    const thread = await getSupportThread("t_da_recepcao");

    expect(h.chamadas.find((c) => c.modelo === "supportMessage")?.args).toMatchObject({
      orderBy: { createdAt: "asc" },
    });
    expect(thread?.mensagens.map((m) => m.body)).toEqual(["primeira", "segunda"]);
    expect(thread?.mensagens[0]?.createdAtISO).toBe("2026-08-01T09:00:00.000Z");
    expect(typeof thread?.createdAtISO).toBe("string");
    expect(typeof thread?.lastMessageAtISO).toBe("string");
  });

  /**
   * As mensagens buscadas são as DESTE chamado. `findMany` sem `where` (ou com
   * o where errado) devolveria a caixa de entrada da clínica inteira, e a tela
   * não notaria — ela renderiza o que recebe.
   */
  it("busca só as mensagens do chamado pedido", async () => {
    h.ctx = { ...h.ctx, userId: "u_admin", memberRole: "ADMIN", role: "ADMIN" };
    await getSupportThread("t_da_recepcao");
    expect(h.chamadas.find((c) => c.modelo === "supportMessage")?.args).toMatchObject({
      where: { ticketId: "t_da_recepcao" },
    });
  });

  /**
   * As duas saídas do guard valem na thread também: a lista abrir e o chamado
   * não seria pior do que não ter suporte nenhum — em cobrança vencida (SPEC
   * 4.2) e em assento pausado (BAIXA-3).
   */
  it("pula o gate de cobrança e aceita assento pausado", async () => {
    h.ctx = { ...h.ctx, userId: "u_recepcao", memberRole: "SECRETARIA", role: "SECRETARIA" };
    await getSupportThread("t_da_recepcao");
    expect(h.opcoesDoContexto[0]).toEqual({
      skipBillingGate: true,
      allowInactiveSeat: true,
      // Sprint 8 (D65): o chamado é como a clínica CONTESTA uma suspensão
      // errada — a porta continua aberta com a clínica suspensa.
      allowSuspendedTenant: true,
    });
  });

  /**
   * `podeResponder` é resolvido AQUI, não na página: uma segunda resolução de
   * sessão no mesmo request são duas chances de discordar sobre quem é o
   * usuário — e a que decide autorização não pode ser a segunda.
   */
  it("devolve podeResponder já decidido, junto da thread", async () => {
    h.ctx = { ...h.ctx, userId: "u_recepcao", memberRole: "SECRETARIA", role: "SECRETARIA" };
    const thread = await getSupportThread("t_da_recepcao");
    expect(thread?.podeResponder).toBe(true);
    expect(thread?.viewerUserId).toBe("u_recepcao");
  });

  /** Chamado FECHADO continua LEGÍVEL — o bloqueio é de resposta, não de leitura. */
  it("chamado FECHADO continua legível", async () => {
    h.chamados[0]!.status = "FECHADO";
    h.ctx = { ...h.ctx, userId: "u_recepcao", memberRole: "SECRETARIA", role: "SECRETARIA" };
    const thread = await getSupportThread("t_da_recepcao");
    expect(thread?.status).toBe("FECHADO");
    expect(thread?.mensagens).toHaveLength(2);
  });
});

/* ── Rastro de quem leu chamado alheio ────────────────────────────────────── */

/**
 * ACHADO MÉDIA-4 do gate de segurança. A D45 DECIDE que o ADMIN lê os chamados
 * que MEDICO e SECRETARIA abriram, e aceita a consequência por escrito — o
 * acesso é legítimo. O que faltava era o rastro: numa consulta da ANPD, "quem
 * leu o quê" sem resposta é o problema, não o acesso.
 *
 * Estes testes existem porque a linha de auditoria é INVISÍVEL na tela: nada
 * quebra se ela sumir num refactor, e ninguém percebe até o dia em que ela é
 * pedida. É a categoria de código que só um teste segura.
 */
describe("getSupportThread — AuditLog de leitura de chamado alheio", () => {
  function linhasDeAuditoria() {
    return h.chamadas
      .filter((c) => c.modelo === "auditLog")
      .map((c) => (c.args as { data: Record<string, unknown> }).data);
  }

  beforeEach(() => {
    semearChamado({ id: "t_da_recepcao", openedByUserId: "u_recepcao" });
    semearMensagem({
      ticketId: "t_da_recepcao",
      authorId: "u_recepcao",
      body: "o paciente da sala 2 reclamou do agendamento",
    });
  });

  it("ADMIN lendo o chamado da secretária grava quem leu, o quê e em qual clínica", async () => {
    h.ctx = { ...h.ctx, userId: "u_admin", memberRole: "ADMIN", role: "ADMIN" };
    await getSupportThread("t_da_recepcao");

    expect(linhasDeAuditoria()).toEqual([
      {
        tenantId: "org_1",
        userId: "u_admin",
        action: "support.ticket_read",
        metadata: { ticketId: "t_da_recepcao" },
      },
    ]);
  });

  /**
   * Auditar a pessoa lendo o que ela mesma escreveu não informa ninguém e
   * transforma a trilha em ruído — e trilha barulhenta é trilha que ninguém lê.
   */
  it("quem abriu o chamado lê o próprio sem gerar linha nenhuma", async () => {
    h.ctx = { ...h.ctx, userId: "u_recepcao", memberRole: "SECRETARIA", role: "SECRETARIA" };
    const thread = await getSupportThread("t_da_recepcao");

    expect(thread?.abertoPorVoce).toBe(true);
    expect(linhasDeAuditoria()).toEqual([]);
  });

  /** Pela união de papéis, como o resto da D45 — sem caso especial. */
  it('"ADMIN,MEDICO" lendo chamado alheio também deixa rastro', async () => {
    h.ctx = { ...h.ctx, userId: "u_dono", memberRole: "ADMIN,MEDICO", role: "ADMIN,MEDICO" };
    await getSupportThread("t_da_recepcao");

    expect(linhasDeAuditoria()).toHaveLength(1);
    expect(linhasDeAuditoria()[0]).toMatchObject({ userId: "u_dono" });
  });

  /**
   * O metadata leva SÓ o id opaco. Assunto e corpo são texto livre e podem
   * carregar dado de paciente apesar do aviso na tela — a trilha de auditoria
   * não pode virar a segunda cópia do PHI.
   */
  it("o metadata não carrega assunto nem corpo", async () => {
    h.ctx = { ...h.ctx, userId: "u_admin", memberRole: "ADMIN", role: "ADMIN" };
    await getSupportThread("t_da_recepcao");

    const serializada = JSON.stringify(linhasDeAuditoria());
    expect(serializada).not.toContain("sala 2");
    expect(serializada).not.toContain("A agenda some");
    expect(Object.keys(linhasDeAuditoria()[0]?.metadata as object)).toEqual(["ticketId"]);
  });

  /**
   * O caminho NEGADO não audita. Uma linha de "leitura" para quem recebeu 404
   * afirmaria um acesso que não houve — e a trilha existe para ser confiável no
   * dia em que alguém a lê contra a empresa.
   */
  it("os três casos de 404 não geram linha de leitura", async () => {
    h.ctx = { ...h.ctx, userId: "u_medico", memberRole: "MEDICO", role: "MEDICO" };
    for (const id of ["t_que_nunca_existiu", "t_de_outra_clinica", "t_da_recepcao"]) {
      expect(await getSupportThread(id)).toBeNull();
    }
    expect(linhasDeAuditoria()).toEqual([]);
  });
});

/* ── Sabotagem da trilha: e quando a gravação da auditoria falha? ─────────── */

/**
 * A trilha `support.ticket_read` é gravada DENTRO da mesma transação da leitura.
 * Isso não é detalhe de implementação: define o que acontece quando o banco
 * soluça na hora exata de gravá-la, e são só dois desfechos possíveis.
 *
 *   • FAIL-OPEN — a trilha falha, a leitura segue. A pessoa vê a conversa de
 *     outra e NÃO fica registro nenhum. É o pior dos mundos numa consulta da
 *     ANPD: o acesso aconteceu e a empresa não consegue provar quem foi.
 *   • FAIL-CLOSED — sem trilha, sem dado. A leitura falha junto, a tela cai no
 *     `error.tsx` do /suporte (que tem retry), e o chamado não é exibido.
 *
 * O projeto já escolheu, e a escolha está escrita: a invariante 8 do AGENTS diz
 * "auditoria é fail-closed: sem recordAdminAudit, sem dado", e a 5 diz que a
 * trilha não pode afirmar um ato que não houve. A transação única implementa as
 * duas. Estes testes existem para que a escolha não seja desfeita por acidente —
 * mover o `auditLog.create` para fora do `withTenant`, ou embrulhá-lo num
 * `try {} catch {}` "defensivo", troca fail-closed por fail-open sem que
 * nenhuma tela mude de aparência.
 */
describe("getSupportThread — a trilha falhando", () => {
  beforeEach(() => {
    semearChamado({ id: "t_da_recepcao", openedByUserId: "u_recepcao" });
    semearMensagem({
      ticketId: "t_da_recepcao",
      authorId: "u_recepcao",
      body: "o paciente da sala 2 reclamou do agendamento",
    });
    h.ctx = { ...h.ctx, userId: "u_admin", memberRole: "ADMIN", role: "ADMIN" };
    h.falhaAoAuditar = new Error("could not serialize access due to concurrent update");
  });

  it("sem trilha, sem thread: a leitura de chamado alheio NÃO segue em frente", async () => {
    await expect(getSupportThread("t_da_recepcao")).rejects.toThrow();
  });

  /**
   * Falhar não pode virar vazamento pelo outro lado: a mensagem do erro sobe
   * para o `error.tsx` e para o Sentry, e o corpo do chamado não pode estar
   * dentro dela.
   */
  it("o erro que sobe não carrega corpo nem assunto do chamado", async () => {
    const erro = await getSupportThread("t_da_recepcao").catch((e: unknown) => e);

    const texto = `${(erro as Error).name} ${(erro as Error).message} ${(erro as Error).stack ?? ""}`;
    expect(texto).not.toContain("sala 2");
    expect(texto).not.toContain("A agenda some");
  });

  /**
   * E o inverso: quem lê o PRÓPRIO chamado não passa pela trilha, então um banco
   * com problema para gravar auditoria não derruba a leitura de quem só quer ver
   * o que ele mesmo escreveu. Sem isto, um soluço de escrita tiraria o suporte
   * inteiro do ar para todo mundo.
   */
  it("quem lê o próprio chamado não é afetado pela falha da trilha", async () => {
    h.ctx = { ...h.ctx, userId: "u_recepcao", memberRole: "SECRETARIA", role: "SECRETARIA" };

    const thread = await getSupportThread("t_da_recepcao");

    expect(thread?.mensagens).toHaveLength(1);
    expect(h.chamadas.filter((c) => c.modelo === "auditLog")).toHaveLength(0);
  });

  /**
   * A trilha é gravada DEPOIS de a leitura ter acontecido — nunca antes. Uma
   * linha escrita à frente do trabalho afirmaria um acesso que um erro adiante
   * desfaria (AGENTS, invariante 5).
   */
  it("a trilha vem depois da leitura, nunca antes", async () => {
    h.falhaAoAuditar = null;
    await getSupportThread("t_da_recepcao");

    const ordem = h.chamadas.map((c) => c.modelo);
    expect(ordem.indexOf("auditLog")).toBeGreaterThan(ordem.indexOf("supportMessage"));
  });
});
