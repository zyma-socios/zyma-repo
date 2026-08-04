import { z } from "zod";
import { can } from "./permissions";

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
 * Teto do termo de busca. Igual ao do assunto — a busca é SOBRE o assunto, e
 * procurar por mais caracteres do que cabe num assunto não pode achar nada.
 * Mora aqui (e não só na UI) porque o servidor cobra o mesmo número: um
 * `contains` de 4 KB montado na mão é trabalho gratuito para o banco.
 */
export const SUPPORT_SEARCH_MAX = SUPPORT_SUBJECT_MAX;

/**
 * Ordenações oferecidas na listagem. A chave vai crua na URL (`?ord=`) e chega
 * à server action — por isso o enum é do CONTRATO, e não da toolbar: quem
 * traduz chave em `orderBy` é o servidor, e ele não aceita chave que não
 * conhece.
 */
export const SUPPORT_SORTS = ["recentes", "antigos", "abertura"] as const;
export const SupportSortSchema = z.enum(SUPPORT_SORTS);
export type SupportSort = z.infer<typeof SupportSortSchema>;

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
  /**
   * Reabrir um chamado FECHADO junto com esta resposta.
   *
   * A `api_spec` diz duas coisas sobre chamado fechado — 422 "usar reabrir" e
   * "resposta do usuário reabre automaticamente". As duas valem, em ordem: sem
   * este flag a action responde 422 com `code: "FECHADO"` (a UI oferece
   * "Reabrir e enviar"), e com ele a mesma chamada reabre e volta para a fila do
   * admin. Reabrir por acidente, sem a pessoa saber, seria pior do que o 422:
   * ela acha que mandou uma última palavra e o chamado ressuscita.
   */
  reabrir: z.boolean().optional().default(false),
});
export type ReplySupportTicketInput = z.infer<typeof ReplySupportTicketSchema>;

/**
 * Filtro da listagem — o baseline inteiro de `tipo_ui=listagem`: busca textual,
 * filtros do domínio (status e categoria), ordenação e página.
 *
 * Campo NULO = "sem filtro". O filtro vem da URL (searchParams), e "sem filtro"
 * precisa ser um valor explícito, não um campo ausente.
 *
 * A visibilidade por papel (D45) NÃO entra aqui, e isso não é omissão: ela não é
 * escolha do usuário. Quem decide é o `where` da query no servidor, a partir de
 * `can(role, 'support', 'read_all')` — aceitar `openedByUserId` como filtro de
 * entrada seria oferecer ao cliente o parâmetro que a regra existe para negar.
 *
 * ⚠️ A BUSCA É SOBRE O `subject`, NUNCA sobre o corpo das mensagens. O corpo
 * pode conter dado de paciente digitado apesar do aviso da tela; varrê-lo com
 * `contains` espalharia esse dado por mais um caminho (plano de query, log lento
 * do banco, futuro índice de texto) e o produto se comprometeu a nunca tocar
 * nesse conteúdo fora da thread. Quem precisa achar pelo que foi escrito abre o
 * chamado e lê — autenticado, com a regra de papel valendo.
 */
export const ListSupportTicketsSchema = z.object({
  q: z
    .string()
    .trim()
    .max(SUPPORT_SEARCH_MAX, `Busca até ${SUPPORT_SEARCH_MAX} caracteres.`)
    .nullish()
    .transform((v) => v ?? ""),
  status: SupportStatusSchema.nullish().transform((v) => v ?? null),
  category: SupportCategorySchema.nullish().transform((v) => v ?? null),
  ord: SupportSortSchema.nullish().transform((v) => v ?? "recentes"),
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

/**
 * Códigos de erro das server actions de suporte.
 *
 * As actions devolvem `{ ok:false, error, code }` em vez de só a frase: a
 * `api_spec` distingue 400, 404, 422 e 429, e a UI precisa reagir diferente a
 * cada um (mostrar erro no campo, mandar para a lista, oferecer "reabrir",
 * pedir para esperar). Comparar o TEXTO da mensagem para descobrir isso seria
 * amarrar comportamento à copy — e a copy muda.
 */
export type SupportErrorCode =
  /** 400 — entrada fora do contrato. */
  | "INVALIDO"
  /** 403 — papel sem a permissão (nenhum hoje: todo papel abre e lê o próprio). */
  | "SEM_PERMISSAO"
  /** 404 — não existe, é de outra clínica, OU o papel não pode vê-lo (D45). */
  | "NAO_ENCONTRADO"
  /** 422 — chamado FECHADO: reenvie com `reabrir: true`. */
  | "FECHADO"
  /** 429 — rate limit. */
  | "LIMITE"
  /** 500 — falha interna já registrada. */
  | "FALHA";

/**
 * As duas frases de FALHA do suporte — a copy do `code: "FALHA"`.
 *
 * Moram no contrato porque são ditas por DOIS lados, e a falha tem duas formas
 * (B35):
 *
 *   • erro de NEGÓCIO — a action rodou no servidor e resolveu `{ ok:false }`.
 *     A frase vem de lá, no campo `error`.
 *   • falha de TRANSPORTE — offline, túnel da server action fora, deploy que
 *     trocou o id da action. A promessa REJEITA: não existe `resultado` para ler
 *     `error`, e quem precisa dizer a mesma coisa é o `catch` no CLIENTE.
 *
 * Duas cópias do mesmo texto divergiriam na primeira revisão de copy, e a pessoa
 * veria uma frase para "a rede caiu" e outra para "o banco caiu" — sendo que,
 * para ela, é o mesmo acontecimento: não foi, e o texto continua aqui.
 *
 * A promessa "o texto continua aqui" é literal: nenhum caminho de falha limpa os
 * campos, nos dois componentes.
 */
export const SUPPORT_FALHA_ABERTURA =
  "Não foi possível abrir o chamado. Tente de novo em instantes.";
export const SUPPORT_FALHA_RESPOSTA =
  "Não foi possível enviar a sua resposta. O texto continua aqui — tente de novo.";

/** Uma linha da listagem, pronta para a UI (sem `Date` cru atravessando RSC). */
export interface SupportTicketRow {
  id: string;
  category: SupportCategory;
  subject: string;
  status: SupportStatus;
  /** Quem abriu foi você? Rotula a linha quando o escopo é da clínica. */
  abertoPorVoce: boolean;
  /** Nome de quem abriu — só preenchido no escopo `clinica` (D45). */
  abertoPor: string | null;
  mensagens: number;
  createdAtISO: string;
  lastMessageAtISO: string;
}

export interface ListSupportTicketsResult {
  rows: SupportTicketRow[];
  /** Total FILTRADO (mesmo `where` das linhas) — base da paginação. */
  total: number;
  /**
   * Página EFETIVA, já limitada ao total. Pedir a página 9 de uma lista com 2
   * devolve a última em vez de uma tela vazia sem explicação — e quem renderiza
   * a paginação precisa saber em qual página realmente está.
   */
  page: number;
  pageSize: number;
  totalPages: number;
  /** O que esta lista está mostrando (D45) — a UI rotula, não recalcula. */
  escopo: SupportScope;
  /**
   * `can(role, 'support', 'create')` já resolvido.
   *
   * Vem junto para a página não precisar de uma segunda resolução de sessão só
   * para decidir se mostra "Novo chamado": a action já abriu a sessão, já tem o
   * papel e já aplicou a matriz. Duas resoluções por request são duas chances de
   * divergir, além do custo.
   */
  podeAbrir: boolean;
}

/** Teto de chamados abertos por usuário por hora — não vira canal de flood. */
export const SUPPORT_CREATE_RATE_LIMIT = { max: 5, windowMs: 60 * 60 * 1000 } as const;

/**
 * Teto de RESPOSTAS por usuário. Mais folgado que o de abertura de propósito: a
 * conversa é o caminho desejado do produto (quanto mais contexto o suporte
 * recebe, menos ida e volta), e o custo de uma mensagem numa thread que já
 * existe é uma linha. O piso existe só contra laço automatizado.
 */
export const SUPPORT_REPLY_RATE_LIMIT = { max: 20, windowMs: 5 * 60 * 1000 } as const;

/**
 * Teto de LEITURA da listagem. A `api_spec` prevê 429 aqui também: a listagem é
 * uma server action, ou seja, um endpoint HTTP como qualquer outro — sessão
 * roubada não pagina a tabela inteira em laço. O número é alto porque navegar
 * entre páginas e filtros é uso normal.
 */
export const SUPPORT_LIST_RATE_LIMIT = { max: 120, windowMs: 60 * 1000 } as const;

/**
 * Entrada da resposta do ADMIN da Zyma (feature 4.3 / SPEC-ADMIN-OPERACAO
 * sprint 3). Fica aqui, e não no painel, porque quem valida é o serviço do
 * `apps/web` que recebe a chamada — o painel é só o chamador.
 *
 * `tenantId` é EXIGIDO em vez de deduzido: o `apps/web` conecta como `zyma_app`,
 * que tem RLS FORÇADA, então ele não consegue descobrir sozinho de que clínica é
 * um `ticketId`. O admin conecta com papel BYPASSRLS e já tem esse dado na fila.
 */
export const AdminReplySupportTicketSchema = z.object({
  tenantId: z.string().min(1),
  ticketId: z.string().min(1),
  /** AdminUser.id — vai para `SupportMessage.authorId` com authorType ADMIN. */
  adminUserId: z.string().min(1),
  body: z
    .string()
    .trim()
    .min(1, "Escreva a resposta.")
    .max(SUPPORT_BODY_MAX, `Mensagem até ${SUPPORT_BODY_MAX} caracteres.`),
});
export type AdminReplySupportTicketInput = z.infer<typeof AdminReplySupportTicketSchema>;

/**
 * Visibilidade da listagem por papel (D45), pronta para ir DIRETO ao `where` da
 * query — nunca a um `.filter()` de componente.
 *
 * Devolve as duas coisas juntas de propósito: o pedaço do `where` e o `escopo`
 * que a UI usa para ROTULAR o que está mostrando ("Seus chamados" × "Chamados da
 * clínica"). Separar as duas seria convidar o cliente a recalcular a regra para
 * escolher o rótulo — e regra recalculada é regra que diverge.
 *
 * Pura: a matriz de papéis é testável sem banco, e o teste de D45 não precisa de
 * cinco tickets num Postgres para valer.
 */
export interface SupportVisibility {
  escopo: SupportScope;
  /** Espalhe no `where`: `{ tenantId, ...filtroDoWhere }`. */
  filtroDoWhere: { openedByUserId?: string };
}

export function supportVisibility(memberRole: string, userId: string): SupportVisibility {
  const podeVerTudo = can(memberRole, "support", "read_all");
  return podeVerTudo
    ? { escopo: "clinica", filtroDoWhere: {} }
    : { escopo: "proprio", filtroDoWhere: { openedByUserId: userId } };
}

/**
 * A MESMA regra de leitura aplicada a UM chamado — quem não vê, não lê e não
 * responde.
 *
 * O RLS já garante o tenant; isto é a camada de papel por cima. Quem não passa
 * aqui recebe 404 IDÊNTICO ao de chamado inexistente: 403 confirmaria que o
 * recurso existe, que é exatamente o que um teste de IDOR procura.
 */
export function podeVerChamado(input: {
  memberRole: string;
  userId: string;
  openedByUserId: string;
}): boolean {
  if (can(input.memberRole, "support", "read_all")) return true;
  return (
    can(input.memberRole, "support", "read_own") && input.openedByUserId === input.userId
  );
}

/**
 * Estado do chamado depois de uma resposta DO USUÁRIO.
 *
 * FECHADO reabre (a SPEC manda: resposta do usuário em chamado fechado volta
 * para a fila do admin) e RESPONDIDO volta a pendente — a bola está com o
 * suporte de novo. ABERTO e EM_ANDAMENTO não mudam: já estão na fila, e mexer
 * neles só embaralharia a ordenação por `lastMessageAt`.
 */
export function nextStatusAfterUserReply(atual: SupportStatus): SupportStatus {
  if (atual === "FECHADO") return "ABERTO";
  if (atual === "RESPONDIDO") return "EM_ANDAMENTO";
  return atual;
}

/**
 * Estado do chamado depois de uma resposta DO ADMIN: sempre RESPONDIDO,
 * inclusive quando estava FECHADO — responder depois de fechar reabre a thread
 * para o usuário, senão a resposta chegaria por e-mail e a tela mostraria um
 * chamado encerrado sem ela.
 *
 * Sem parâmetro de propósito: hoje não há caso em que o estado anterior mude o
 * resultado, e receber um argumento que não é lido sugeriria que existe.
 */
export function nextStatusAfterAdminReply(): SupportStatus {
  return "RESPONDIDO";
}

/** O chamado aceita resposta do usuário sem reabrir? (FECHADO → 422 + reabrir.) */
export function aceitaRespostaDoUsuario(atual: SupportStatus): boolean {
  return atual !== "FECHADO";
}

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
