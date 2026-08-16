import { describe, expect, it } from "vitest";
import {
  ADMIN_SUPPORT_PAGE_SIZE,
  AdminReplySupportTicketSchema,
  AssignSupportTicketSchema,
  CreateSupportTicketSchema,
  ListAdminSupportTicketsSchema,
  ListSupportTicketsSchema,
  ReplySupportTicketSchema,
  ReplyToTicketSchema,
  SUPPORT_BODY_MAX,
  SUPPORT_CATEGORY_LABEL,
  SUPPORT_QUEUE_PRIORITY,
  SUPPORT_SEARCH_MAX,
  SUPPORT_SORTS,
  SUPPORT_STATUS_BADGE,
  SUPPORT_STATUS_LABEL,
  SUPPORT_SUBJECT_MAX,
  SupportCategorySchema,
  SupportStatusSchema,
  aceitaRespostaDoUsuario,
  aguardandoRespostaDaZyma,
  chamadoEsquecido,
  nextStatusAfterAdminReply,
  nextStatusAfterUserReply,
  podeVerChamado,
  supportVisibility,
} from "./support";

describe("CreateSupportTicketSchema", () => {
  const valido = {
    category: "PROBLEMA" as const,
    subject: "Não consigo emitir receita",
    body: "Ao clicar em emitir, a tela fica carregando para sempre.",
  };

  it("aceita um chamado dentro dos limites", () => {
    expect(CreateSupportTicketSchema.safeParse(valido).success).toBe(true);
  });

  it("recusa assunto curto demais e corpo curto demais", () => {
    expect(CreateSupportTicketSchema.safeParse({ ...valido, subject: "ab" }).success).toBe(false);
    expect(CreateSupportTicketSchema.safeParse({ ...valido, body: "travou" }).success).toBe(false);
  });

  /**
   * O teto de caracteres é uma das duas mitigações de PHI acidental (a outra é
   * o aviso na tela). Se ele valesse só no cliente, seria decoração — por isso
   * o schema mora aqui e o servidor cobra o mesmo número.
   */
  it("recusa corpo acima do teto e assunto acima do teto", () => {
    expect(
      CreateSupportTicketSchema.safeParse({ ...valido, body: "x".repeat(SUPPORT_BODY_MAX + 1) })
        .success,
    ).toBe(false);
    expect(
      CreateSupportTicketSchema.safeParse({
        ...valido,
        subject: "x".repeat(SUPPORT_SUBJECT_MAX + 1),
      }).success,
    ).toBe(false);
  });

  it("recusa categoria fora do enum", () => {
    expect(CreateSupportTicketSchema.safeParse({ ...valido, category: "OUTRO" }).success).toBe(
      false,
    );
  });

  it("apara espaços em volta (assunto só de espaços não passa)", () => {
    const r = CreateSupportTicketSchema.safeParse({ ...valido, subject: "   Cobrança   " });
    expect(r.success && r.data.subject).toBe("Cobrança");
    expect(CreateSupportTicketSchema.safeParse({ ...valido, subject: "     " }).success).toBe(false);
  });
});

describe("ReplySupportTicketSchema", () => {
  it('aceita resposta de 1 caractere ("ok" é resposta legítima)', () => {
    expect(ReplySupportTicketSchema.safeParse({ ticketId: "t1", body: "ok" }).success).toBe(true);
  });

  it("recusa corpo vazio e acima do teto", () => {
    expect(ReplySupportTicketSchema.safeParse({ ticketId: "t1", body: "   " }).success).toBe(false);
    expect(
      ReplySupportTicketSchema.safeParse({ ticketId: "t1", body: "x".repeat(SUPPORT_BODY_MAX + 1) })
        .success,
    ).toBe(false);
  });
});

describe("ListSupportTicketsSchema", () => {
  it("status ausente ou nulo vira null explícito (= todos)", () => {
    const semNada = ListSupportTicketsSchema.parse({});
    expect(semNada.status).toBeNull();
    expect(semNada.page).toBe(1);
    expect(ListSupportTicketsSchema.parse({ status: null }).status).toBeNull();
  });

  it("aceita status do enum e page vindo como string da URL", () => {
    const r = ListSupportTicketsSchema.parse({ status: "ABERTO", page: "3" });
    expect(r.status).toBe("ABERTO");
    expect(r.page).toBe(3);
  });

  it("recusa page fora do range e status desconhecido", () => {
    expect(ListSupportTicketsSchema.safeParse({ page: 0 }).success).toBe(false);
    expect(ListSupportTicketsSchema.safeParse({ page: 1.5 }).success).toBe(false);
    expect(ListSupportTicketsSchema.safeParse({ status: "ARQUIVADO" }).success).toBe(false);
  });

  /* Baseline `tipo_ui=listagem`: busca, categoria e ordenação também são contrato. */

  it("sem filtro nenhum: busca vazia, categoria nula e ordenação padrão", () => {
    const vazio = ListSupportTicketsSchema.parse({});
    expect(vazio).toEqual({ q: "", status: null, category: null, ord: "recentes", page: 1 });
  });

  it("apara o termo de busca e recusa acima do teto", () => {
    expect(ListSupportTicketsSchema.parse({ q: "  nota fiscal  " }).q).toBe("nota fiscal");
    expect(
      ListSupportTicketsSchema.safeParse({ q: "x".repeat(SUPPORT_SEARCH_MAX + 1) }).success,
    ).toBe(false);
  });

  /**
   * Chave de ordenação inventada é 400, e não "cai no padrão": o servidor
   * traduz a chave em `orderBy`, e traduzir silenciosamente o desconhecido
   * esconderia um filtro quebrado atrás de uma lista que parece certa.
   */
  it("aceita as ordenações do contrato e recusa qualquer outra", () => {
    for (const ord of SUPPORT_SORTS) {
      expect(ListSupportTicketsSchema.parse({ ord }).ord).toBe(ord);
    }
    expect(ListSupportTicketsSchema.safeParse({ ord: "aleatorio" }).success).toBe(false);
  });

  it("aceita categoria do enum e recusa fora dele", () => {
    expect(ListSupportTicketsSchema.parse({ category: "COBRANCA" }).category).toBe("COBRANCA");
    expect(ListSupportTicketsSchema.safeParse({ category: "URGENTE" }).success).toBe(false);
  });

  /**
   * `openedByUserId` NÃO é filtro de entrada: a visibilidade é decidida pelo
   * papel no servidor (D45). Aceitá-lo aqui seria oferecer ao cliente exatamente
   * o parâmetro que a regra existe para negar — o schema o descarta.
   */
  it("ignora openedByUserId vindo do cliente", () => {
    const r = ListSupportTicketsSchema.parse({ openedByUserId: "u_outro" });
    expect(r).not.toHaveProperty("openedByUserId");
  });
});

/*
 * ☠️ OS TRÊS TESTES DE `nextLastMessageAt` FORAM APAGADOS COM ELA — B65,
 * sprint 1 da SPEC-PRE-PENTEST. Ver a lápide em `support.ts`.
 *
 * ⚠️ E o motivo de eles saírem INTEIROS, em vez de serem reapontados para a
 * função nova, é a lição do próprio bug: eles provavam a comparação em MEMÓRIA,
 * e passavam com o defeito de pé. A regra que sobrou não é testável sem um
 * banco ou sem entrelaçar duas transações — comparação que o Postgres faz não
 * se prova com `expect(f(a, b))`. As provas vivas hoje são:
 *
 *   • `apps/web/test/support-corrida-lastmessageat.test.ts` — as duas
 *     transações entrelaçadas, com a segunda rodando INTEIRA entre a leitura e
 *     a escrita da primeira (critério 1 do sprint);
 *   • `packages/db/test/support-last-message-race.test.ts` — a mesma corrida
 *     contra o Postgres de verdade, atrás de `RUN_DB_TESTS=1`.
 *
 * Um teste sequencial aqui daria verde nos dois códigos, e é exatamente por
 * isso que o defeito sobreviveu a uma suíte inteira.
 */

/**
 * D45 no `where` da query — os quatro papéis do acceptance criterion da 4.2.
 *
 * O teste vive aqui, e não num banco com cinco tickets, porque a regra é sobre
 * a MATRIZ DE PAPÉIS: o que a query faz com o filtro é responsabilidade do
 * Prisma; o que o filtro DEVE ser é responsabilidade desta função.
 */
describe("supportVisibility (D45)", () => {
  it("MEDICO vê só o que abriu — o filtro carrega o próprio userId", () => {
    expect(supportVisibility("MEDICO", "u1")).toEqual({
      escopo: "proprio",
      filtroDoWhere: { openedByUserId: "u1" },
    });
  });

  it("SECRETARIA idem", () => {
    expect(supportVisibility("SECRETARIA", "u2")).toEqual({
      escopo: "proprio",
      filtroDoWhere: { openedByUserId: "u2" },
    });
  });

  it("ADMIN vê todos do tenant — filtro vazio, escopo da clínica", () => {
    expect(supportVisibility("ADMIN", "u3")).toEqual({
      escopo: "clinica",
      filtroDoWhere: {},
    });
  });

  /** Pela UNIÃO de papéis do `can()`, sem caso especial em lugar nenhum. */
  it('"ADMIN,MEDICO" herda read_all e enxerga a clínica inteira', () => {
    expect(supportVisibility("ADMIN,MEDICO", "u4")).toEqual({
      escopo: "clinica",
      filtroDoWhere: {},
    });
    expect(supportVisibility("MEDICO, ADMIN", "u4").escopo).toBe("clinica");
  });

  /** Papel desconhecido não vira gestor por acidente: cai no menor privilégio. */
  it("papel vazio ou desconhecido fica restrito ao próprio", () => {
    expect(supportVisibility("", "u5").escopo).toBe("proprio");
    expect(supportVisibility("SUPERADMIN", "u5").escopo).toBe("proprio");
  });
});

/**
 * A MESMA regra aplicada a UM chamado — é o gate do 404 idêntico na resposta
 * (teste de IDOR de papel do acceptance criterion).
 */
describe("podeVerChamado (D45 / IDOR de papel)", () => {
  it("MEDICO vê o chamado que ele abriu", () => {
    expect(podeVerChamado({ memberRole: "MEDICO", userId: "u1", openedByUserId: "u1" })).toBe(
      true,
    );
  });

  it("MEDICO NÃO vê o chamado que a SECRETARIA abriu no MESMO tenant", () => {
    expect(podeVerChamado({ memberRole: "MEDICO", userId: "u1", openedByUserId: "u9" })).toBe(
      false,
    );
  });

  it("ADMIN e ADMIN,MEDICO veem chamado de qualquer pessoa do tenant", () => {
    expect(podeVerChamado({ memberRole: "ADMIN", userId: "u3", openedByUserId: "u9" })).toBe(true);
    expect(
      podeVerChamado({ memberRole: "ADMIN,MEDICO", userId: "u4", openedByUserId: "u9" }),
    ).toBe(true);
  });

  it("papel sem permissão nenhuma não vê nem o próprio", () => {
    expect(podeVerChamado({ memberRole: "", userId: "u1", openedByUserId: "u1" })).toBe(false);
  });
});

describe("transições de status", () => {
  it("resposta do usuário reabre o chamado FECHADO (volta para a fila)", () => {
    expect(nextStatusAfterUserReply("FECHADO")).toBe("ABERTO");
  });

  it("resposta do usuário em chamado RESPONDIDO devolve a bola ao suporte", () => {
    expect(nextStatusAfterUserReply("RESPONDIDO")).toBe("EM_ANDAMENTO");
  });

  it("chamado já na fila não muda de estado (não embaralha a ordenação)", () => {
    expect(nextStatusAfterUserReply("ABERTO")).toBe("ABERTO");
    expect(nextStatusAfterUserReply("EM_ANDAMENTO")).toBe("EM_ANDAMENTO");
  });

  it("resposta do admin sempre deixa o chamado como RESPONDIDO", () => {
    expect(nextStatusAfterAdminReply()).toBe("RESPONDIDO");
  });

  it("só FECHADO recusa resposta direta do usuário (422 + reabrir)", () => {
    expect(aceitaRespostaDoUsuario("FECHADO")).toBe(false);
    expect(aceitaRespostaDoUsuario("ABERTO")).toBe(true);
    expect(aceitaRespostaDoUsuario("EM_ANDAMENTO")).toBe(true);
    expect(aceitaRespostaDoUsuario("RESPONDIDO")).toBe(true);
  });
});

describe("ReplySupportTicketSchema — reabertura", () => {
  it("reabrir é opcional e nasce false (não reabre por acidente)", () => {
    const r = ReplySupportTicketSchema.parse({ ticketId: "t1", body: "ok" });
    expect(r.reabrir).toBe(false);
  });

  it("aceita reabrir explícito", () => {
    expect(
      ReplySupportTicketSchema.parse({ ticketId: "t1", body: "voltou a falhar", reabrir: true })
        .reabrir,
    ).toBe(true);
  });
});

describe("AdminReplySupportTicketSchema", () => {
  const valido = {
    tenantId: "org_1",
    ticketId: "t1",
    adminUserId: "admin_1",
    body: "Já corrigimos aqui, pode tentar de novo.",
  };

  it("aceita a resposta do admin dentro do teto", () => {
    expect(AdminReplySupportTicketSchema.safeParse(valido).success).toBe(true);
  });

  /** tenantId é obrigatório: o apps/web tem RLS forçada e não descobre sozinho. */
  it("recusa sem tenantId, sem adminUserId ou com corpo vazio", () => {
    expect(AdminReplySupportTicketSchema.safeParse({ ...valido, tenantId: "" }).success).toBe(
      false,
    );
    expect(AdminReplySupportTicketSchema.safeParse({ ...valido, adminUserId: "" }).success).toBe(
      false,
    );
    expect(AdminReplySupportTicketSchema.safeParse({ ...valido, body: "   " }).success).toBe(
      false,
    );
  });

  it("cobra o mesmo teto de 5.000 caracteres do lado do usuário", () => {
    expect(
      AdminReplySupportTicketSchema.safeParse({ ...valido, body: "x".repeat(SUPPORT_BODY_MAX + 1) })
        .success,
    ).toBe(false);
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
 * A FILA DO PAINEL ADMIN (SPEC-ADMIN-OPERACAO sprint 3)
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("SUPPORT_QUEUE_PRIORITY — a amarra com a ordem do enum", () => {
  /*
   * A ordenação `fila` é `ORDER BY status ASC`, e o Postgres ordena enum pela
   * ordem de DECLARAÇÃO. Quer dizer: a ordem em que os valores foram escritos no
   * `CREATE TYPE` É a prioridade da fila do painel. Acrescentar um estado no
   * MEIO do enum reordena a tela em silêncio, sem uma linha de código mudar.
   *
   * Estes dois testes são o alarme. O primeiro trava a intenção; o segundo
   * garante que ninguém acrescente um estado e esqueça a fila.
   */
  it("declara a prioridade que a query assume: aberto → em andamento → respondido → fechado", () => {
    expect([...SUPPORT_QUEUE_PRIORITY]).toEqual([
      "ABERTO",
      "EM_ANDAMENTO",
      "RESPONDIDO",
      "FECHADO",
    ]);
  });

  it("cobre TODOS os status — status novo sem lugar na fila falha aqui", () => {
    expect([...SUPPORT_QUEUE_PRIORITY].sort()).toEqual([...SupportStatusSchema.options].sort());
  });
});

describe("aguardandoRespostaDaZyma — o eixo do destaque de SLA", () => {
  it("ABERTO e EM_ANDAMENTO estão com a bola do lado da Zyma", () => {
    expect(aguardandoRespostaDaZyma("ABERTO")).toBe(true);
    expect(aguardandoRespostaDaZyma("EM_ANDAMENTO")).toBe(true);
  });

  it("RESPONDIDO e FECHADO não — a bola voltou para a clínica", () => {
    // Sem isto, um chamado respondido há três dias apareceria "atrasado" por
    // estar parado, quando parado ali é o desfecho normal.
    expect(aguardandoRespostaDaZyma("RESPONDIDO")).toBe(false);
    expect(aguardandoRespostaDaZyma("FECHADO")).toBe(false);
  });
});

describe("chamadoEsquecido — o sinal que evita o ticket esquecido", () => {
  const AGORA = new Date("2026-08-07T12:00:00.000Z");
  const horasAtras = (h: number) =>
    new Date(AGORA.getTime() - h * 60 * 60 * 1000).toISOString();

  it("48h em ponto JÁ conta — a fronteira é inclusiva", () => {
    expect(
      chamadoEsquecido({ status: "ABERTO", lastMessageAtISO: horasAtras(48) }, AGORA),
    ).toBe(true);
  });

  it("47h59 ainda não", () => {
    expect(
      chamadoEsquecido({ status: "ABERTO", lastMessageAtISO: horasAtras(47.9) }, AGORA),
    ).toBe(false);
  });

  it("chamado RESPONDIDO há uma semana não é esquecido", () => {
    expect(
      chamadoEsquecido({ status: "RESPONDIDO", lastMessageAtISO: horasAtras(168) }, AGORA),
    ).toBe(false);
  });

  it("chamado FECHADO há um ano não é esquecido", () => {
    expect(
      chamadoEsquecido({ status: "FECHADO", lastMessageAtISO: horasAtras(8760) }, AGORA),
    ).toBe(false);
  });

  it("data ilegível não vira destaque — falha para o lado silencioso", () => {
    // Um `lastMessageAt` corrompido não pode pintar a fila inteira de âmbar: o
    // destaque perderia o significado exatamente quando o dado está ruim.
    expect(chamadoEsquecido({ status: "ABERTO", lastMessageAtISO: "isto-não-é-data" }, AGORA)).toBe(
      false,
    );
  });

  it("aceita um limite próprio (o teste do limite, não do número mágico)", () => {
    expect(
      chamadoEsquecido({ status: "ABERTO", lastMessageAtISO: horasAtras(3) }, AGORA, 2),
    ).toBe(true);
  });
});

describe("ListAdminSupportTicketsSchema", () => {
  it("sem nada: fila, página 1, sem filtro, e o pageSize do contrato", () => {
    const r = ListAdminSupportTicketsSchema.parse({});
    expect(r).toEqual({
      q: "",
      status: null,
      category: null,
      ord: "fila",
      page: 1,
      pageSize: ADMIN_SUPPORT_PAGE_SIZE,
    });
  });

  it("valor inválido de ordenação é RECUSADO na action (a URL é quem cai no padrão)", () => {
    // A tolerância mora no `parseSupportListState`, que lê a URL. Aqui, no
    // contrato da action, chave desconhecida é erro — senão um cliente
    // adulterado escolheria uma ordenação que o servidor não conhece.
    expect(ListAdminSupportTicketsSchema.safeParse({ ord: "aleatorio" }).success).toBe(false);
  });

  it("recusa pageSize acima do teto da api_spec", () => {
    expect(ListAdminSupportTicketsSchema.safeParse({ pageSize: 201 }).success).toBe(false);
    expect(ListAdminSupportTicketsSchema.safeParse({ pageSize: 200 }).success).toBe(true);
  });
});

describe("ReplyToTicketSchema — o teto de 5.000 é do SERVIDOR", () => {
  it("5.000 caracteres passam", () => {
    const r = ReplyToTicketSchema.safeParse({ ticketId: "t1", body: "a".repeat(5000) });
    expect(r.success).toBe(true);
  });

  it("5.001 caracteres NÃO passam — é o acceptance criterion do sprint", () => {
    const r = ReplyToTicketSchema.safeParse({ ticketId: "t1", body: "a".repeat(5001) });
    expect(r.success).toBe(false);
  });

  it("corpo só de espaço é vazio depois do trim, e vazio não é resposta", () => {
    expect(ReplyToTicketSchema.safeParse({ ticketId: "t1", body: "   " }).success).toBe(false);
  });

  it("`novoStatus` ausente vira null — responder sozinho não muda o estado além de RESPONDIDO", () => {
    const r = ReplyToTicketSchema.parse({ ticketId: "t1", body: "ok" });
    expect(r.novoStatus).toBeNull();
  });
});

describe("AssignSupportTicketSchema", () => {
  it("`adminUserId` ausente = soltar o chamado", () => {
    expect(AssignSupportTicketSchema.parse({ ticketId: "t1" }).adminUserId).toBeNull();
  });

  it("string vazia é recusada — 'ninguém' se diz com null, não com ''", () => {
    expect(
      AssignSupportTicketSchema.safeParse({ ticketId: "t1", adminUserId: "" }).success,
    ).toBe(false);
  });
});

describe("os rótulos que os DOIS apps leem", () => {
  it("cobrem todo status e toda categoria — enum novo sem rótulo não compila, mas o teste também pega", () => {
    for (const s of SupportStatusSchema.options) {
      expect(SUPPORT_STATUS_LABEL[s]).toBeTruthy();
      expect(SUPPORT_STATUS_BADGE[s]).toBeTruthy();
    }
    for (const c of SupportCategorySchema.options) {
      expect(SUPPORT_CATEGORY_LABEL[c]).toBeTruthy();
    }
  });

  it("RESPONDIDO é `success` — a leitura é a de quem ABRIU o chamado", () => {
    // O painel lê a mesma tabela com a intenção inversa (respondido = trabalho
    // feito), e a cor continua a mesma de propósito: ela nomeia o ESTADO, não a
    // urgência de quem olha. Quem sinaliza urgência na fila é o SLA.
    expect(SUPPORT_STATUS_BADGE.RESPONDIDO).toBe("success");
  });
});
