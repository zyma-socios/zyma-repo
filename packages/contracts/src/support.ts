import { z } from "zod";

/**
 * Contratos do CANAL DE SUPORTE dentro do app (SPEC-WEB-SITE Sprint 4, D44/D45).
 *
 * Mora em @repo/contracts, e não no app, porque o MESMO schema valida os dois
 * lados: o cliente para dar erro por campo e contar caracteres, e a server
 * action para decidir se grava. Validação só no cliente é decoração — o teto de
 * 5.000 caracteres é uma das mitigações de PHI acidental (a outra é o aviso na
 * tela), então precisa valer no servidor.
 *
 * Nada de anexo por D44: o ticket aceita só texto. O `apps/admin` consome estas
 * tabelas e tem guard que reprova o lint ao tocar dado clínico — aceitar arquivo
 * faria o painel hospedar PHI por outra porta.
 */

/** Categorias do chamado — espelha o enum SupportCategory do Prisma. */
export const SupportCategorySchema = z.enum([
  "PROBLEMA",
  "SUGESTAO",
  "DUVIDA",
  "COBRANCA",
]);
export type SupportCategory = z.infer<typeof SupportCategorySchema>;

/** Estados do chamado — espelha o enum SupportStatus do Prisma. */
export const SupportStatusSchema = z.enum([
  "ABERTO",
  "EM_ANDAMENTO",
  "RESPONDIDO",
  "FECHADO",
]);
export type SupportStatus = z.infer<typeof SupportStatusSchema>;

/** Autor de uma mensagem: usuário da clínica ou admin da Zyma. */
export const SupportAuthorTypeSchema = z.enum(["USUARIO", "ADMIN"]);
export type SupportAuthorType = z.infer<typeof SupportAuthorTypeSchema>;

/**
 * Teto do corpo de qualquer mensagem de suporte. Exportado para o contador de
 * caracteres da UI ler DAQUI em vez de repetir o número — número repetido é
 * número que diverge (a lição do formulário do site).
 */
export const SUPPORT_BODY_MAX = 5000;
/** Teto do assunto — cabe numa linha da lista sem truncar no meio da frase. */
export const SUPPORT_SUBJECT_MAX = 120;

/** Chamados por página na listagem — server-side, com contagem total. */
export const SUPPORT_PAGE_SIZE = 20;

/**
 * Abertura de chamado. O corpo pede no mínimo 10 caracteres: menos que isso não
 * é chamado, é ruído que o suporte devolve pedindo contexto.
 */
export const CreateSupportTicketSchema = z.object({
  category: SupportCategorySchema,
  subject: z
    .string()
    .trim()
    .min(3, "Descreva o assunto em pelo menos 3 caracteres.")
    .max(SUPPORT_SUBJECT_MAX, `Assunto até ${SUPPORT_SUBJECT_MAX} caracteres.`),
  body: z
    .string()
    .trim()
    .min(10, "Conte um pouco mais: pelo menos 10 caracteres.")
    .max(SUPPORT_BODY_MAX, `Mensagem até ${SUPPORT_BODY_MAX} caracteres.`),
});
export type CreateSupportTicketInput = z.infer<typeof CreateSupportTicketSchema>;

/**
 * Resposta do usuário numa thread existente. Mínimo de 1 caractere (um "ok" é
 * resposta legítima), teto igual ao da abertura.
 */
export const ReplySupportTicketSchema = z.object({
  ticketId: z.string().min(1),
  body: z
    .string()
    .trim()
    .min(1, "Escreva a sua resposta.")
    .max(SUPPORT_BODY_MAX, `Mensagem até ${SUPPORT_BODY_MAX} caracteres.`),
});
export type ReplySupportTicketInput = z.infer<typeof ReplySupportTicketSchema>;

/**
 * Filtro da listagem. `status` NULO = todos — o filtro vem da URL
 * (searchParams), e "sem filtro" precisa ser um valor explícito, não um campo
 * ausente. A visibilidade por papel (D45) NÃO entra aqui: quem decide é o
 * `where` da query no servidor, a partir de `can(role, 'support', 'read_all')`.
 */
export const ListSupportTicketsSchema = z.object({
  status: SupportStatusSchema.nullish().transform((v) => v ?? null),
  page: z.coerce.number().int().min(1).default(1),
});
export type ListSupportTicketsInput = z.infer<typeof ListSupportTicketsSchema>;

/**
 * Rótulo do que a listagem está mostrando (D45). Vem do SERVIDOR junto com as
 * linhas para a UI dizer "Seus chamados" × "Chamados da clínica" sem recalcular
 * a regra de papel no cliente.
 */
export const SupportScopeSchema = z.enum(["proprio", "clinica"]);
export type SupportScope = z.infer<typeof SupportScopeSchema>;

/** Teto de chamados abertos por usuário por hora — não vira canal de flood. */
export const SUPPORT_CREATE_RATE_LIMIT = { max: 5, windowMs: 60 * 60 * 1000 } as const;

/**
 * Próximo valor de `SupportTicket.lastMessageAt` — COMPARAÇÃO, nunca
 * sobrescrita cega.
 *
 * Duas mensagens que chegam quase juntas podem ser gravadas fora de ordem (o
 * relógio do banco não é o da aplicação, e a transação mais lenta escreve por
 * último). Atribuir `lastMessageAt = createdAt da minha mensagem` faria a thread
 * ANDAR PARA TRÁS na fila do admin — o chamado com resposta mais recente
 * apareceria como o mais parado. Fica sempre a data mais recente das duas.
 *
 * Puro de propósito: a regra é testável sem banco, e as features 4.2/4.3
 * aplicam o resultado dentro da MESMA transação da mensagem nova.
 */
export function nextLastMessageAt(atual: Date, mensagemNova: Date): Date {
  return mensagemNova.getTime() > atual.getTime() ? mensagemNova : atual;
}
