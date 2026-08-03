import { describe, expect, it } from "vitest";
import {
  AdminReplySupportTicketSchema,
  CreateSupportTicketSchema,
  ListSupportTicketsSchema,
  ReplySupportTicketSchema,
  SUPPORT_BODY_MAX,
  SUPPORT_SEARCH_MAX,
  SUPPORT_SORTS,
  SUPPORT_SUBJECT_MAX,
  aceitaRespostaDoUsuario,
  nextLastMessageAt,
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

/**
 * `lastMessageAt` é COMPARAÇÃO, nunca sobrescrita cega: duas mensagens quase
 * simultâneas podem ser gravadas fora de ordem, e a thread não pode andar para
 * trás na fila do admin.
 */
describe("nextLastMessageAt", () => {
  const antes = new Date("2026-08-03T10:00:00.000Z");
  const depois = new Date("2026-08-03T10:00:05.000Z");

  it("avança quando a mensagem nova é mais recente", () => {
    expect(nextLastMessageAt(antes, depois)).toEqual(depois);
  });

  it("NÃO retrocede quando a mensagem nova é mais antiga (escrita fora de ordem)", () => {
    expect(nextLastMessageAt(depois, antes)).toEqual(depois);
  });

  it("empate mantém o valor atual (idempotente)", () => {
    expect(nextLastMessageAt(antes, new Date(antes.getTime()))).toEqual(antes);
  });
});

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
