import { describe, expect, it } from "vitest";
import {
  CreateSupportTicketSchema,
  ListSupportTicketsSchema,
  ReplySupportTicketSchema,
  SUPPORT_BODY_MAX,
  SUPPORT_SUBJECT_MAX,
  nextLastMessageAt,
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
