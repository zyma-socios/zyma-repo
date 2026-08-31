import { z } from "zod";
import type { SubscriptionStatus } from "./billing";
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

/* ── Rótulos em pt-BR (AGENTS: identificador em inglês, copy em português) ─── */

/**
 * Os rótulos moram no CONTRATO, e não no app, desde o sprint 3 do painel.
 *
 * Nasceram em `apps/web/components/suporte/support-labels.ts`, quando só o web
 * mostrava chamado. Com a fila do admin são DUAS interfaces lendo os mesmos
 * enums — e o `apps/admin` não pode importar de `apps/web`. Duplicar significaria
 * duas listas que divergem no dia em que uma categoria nova entrar, e a pessoa
 * lendo "Cobrança" numa tela e "Financeiro" na outra sobre o mesmo chamado.
 *
 * Aqui é o lugar certo pelo mesmo motivo do `SUBSCRIPTION_STATUS_LABEL` e do
 * `ANNOUNCEMENT_STATE_LABEL`: quem define o enum define como ele se chama em
 * português. `Record<Enum, string>` (e não `Partial`) é de propósito — acrescentar
 * um valor ao enum sem dar rótulo vira erro de compilação, não string vazia na
 * tela.
 */
export const SUPPORT_CATEGORY_LABEL: Record<SupportCategory, string> = {
  PROBLEMA: "Problema",
  SUGESTAO: "Sugestão",
  DUVIDA: "Dúvida",
  COBRANCA: "Cobrança",
};

export const SUPPORT_STATUS_LABEL: Record<SupportStatus, string> = {
  ABERTO: "Aberto",
  EM_ANDAMENTO: "Em andamento",
  RESPONDIDO: "Respondido",
  FECHADO: "Fechado",
};

/** As variantes do `Badge` do design system, para o tipo não virar `string`. */
export type SupportBadgeVariant =
  | "neutral"
  | "primary"
  | "success"
  | "warning"
  | "info"
  | "danger";

/**
 * Variante do Badge por status, DO PONTO DE VISTA DE QUEM ABRIU O CHAMADO.
 *
 * `RESPONDIDO` é `success` de propósito: para a clínica, a boa notícia é ter
 * resposta para ler — a bola está com ela, e é isso que o verde chama.
 * `FECHADO` é neutro: encerrado não é erro nem conquista.
 *
 * ⚠️ O PAINEL ADMIN LÊ A MESMA TABELA, e a leitura dele é a INVERSA: um chamado
 * `RESPONDIDO` é trabalho FEITO, e um `ABERTO` é o que exige ação. A cor
 * continua a mesma nas duas telas de propósito — ela nomeia o ESTADO, não a
 * urgência de quem olha. Quem sinaliza urgência na fila do admin é o destaque de
 * SLA (>48h sem resposta), que é um eixo à parte e não briga com o badge.
 */
export const SUPPORT_STATUS_BADGE: Record<SupportStatus, SupportBadgeVariant> = {
  ABERTO: "info",
  EM_ANDAMENTO: "warning",
  RESPONDIDO: "success",
  FECHADO: "neutral",
};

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

/**
 * Teto de chamados abertos por usuário por hora — não vira canal de flood.
 * `kind: "write"` (rate-limit sobre Upstash, 31/08/2026): cada chamado
 * aberto entra na fila do suporte; um laço automatizado não pode continuar
 * enfileirando por causa de um Upstash fora do ar.
 */
export const SUPPORT_CREATE_RATE_LIMIT = {
  max: 5,
  windowMs: 60 * 60 * 1000,
  kind: "write",
} as const;

/**
 * Teto de RESPOSTAS por usuário. Mais folgado que o de abertura de propósito: a
 * conversa é o caminho desejado do produto (quanto mais contexto o suporte
 * recebe, menos ida e volta), e o custo de uma mensagem numa thread que já
 * existe é uma linha. O piso existe só contra laço automatizado.
 * `kind: "write"`: cada resposta manda e-mail para a clínica — o mesmo
 * motivo que torna `ADMIN_SUPPORT_REPLY_LIMIT` fail-closed no painel.
 */
export const SUPPORT_REPLY_RATE_LIMIT = {
  max: 20,
  windowMs: 5 * 60 * 1000,
  kind: "write",
} as const;

/**
 * Teto de LEITURA da listagem. A `api_spec` prevê 429 aqui também: a listagem é
 * uma server action, ou seja, um endpoint HTTP como qualquer outro — sessão
 * roubada não pagina a tabela inteira em laço. O número é alto porque navegar
 * entre páginas e filtros é uso normal.
 * `kind: "read"`: é listagem — se o Upstash cair, degradar (sem teto por
 * alguns minutos) é preferível a travar a tela de chamados do usuário.
 */
export const SUPPORT_LIST_RATE_LIMIT = {
  max: 120,
  windowMs: 60 * 1000,
  kind: "read",
} as const;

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

/*
 * ☠️ AQUI MORAVA `nextLastMessageAt`, E ELA FOI APAGADA — B65, sprint 1 da
 * SPEC-PRE-PENTEST (17/08/2026). Se você veio procurar a regra de
 * `SupportTicket.lastMessageAt`, ela existe: mudou de camada, não sumiu.
 *
 * A regra continua a mesma — o carimbo NUNCA retrocede, porque a fila do painel
 * ordena por ele e um chamado que anda para trás volta a parecer o mais parado
 * (e chega a disparar o destaque de SLA de 48h sem ter esperado).
 *
 * O QUE MUDOU É QUEM COMPARA. `nextLastMessageAt` era um `Math.max` em memória:
 * ler, comparar em JS, escrever. Isso só vale para escritas SEQUENCIAIS. Com
 * duas transações sobrepostas — a clínica respondendo enquanto o admin responde
 * — as duas leem o mesmo valor antigo antes de qualquer uma escrever, e a última
 * a commitar grava o máximo calculado sobre a leitura obsoleta: a comparação
 * vira exatamente a sobrescrita cega que ela existia para impedir. Medido contra
 * o banco de dev em `packages/db/test/support-last-message-race.test.ts`.
 *
 * Hoje quem compara é o Postgres, no instante da escrita:
 * `avancarLastMessageAt` (`packages/db/src/support-reply.ts`) faz
 * `updateMany({ where: { id, lastMessageAt: { lt: carimbo } } })`. Ler o
 * docblock DE LÁ é o caminho — ele explica a mecânica sob READ COMMITTED e por
 * que é `updateMany` e não `update`.
 *
 * ⚠️ POR QUE APAGADA E NÃO "RESTRITA A ONDE NÃO HÁ CONCORRÊNCIA" (a outra saída
 * que o critério 3 do sprint permitia): sobrou UM ponto sem concorrência — a
 * abertura do chamado, onde a linha nasce dentro da própria transação — e ele
 * passou a chamar `avancarLastMessageAt` como todo mundo. Manter uma segunda
 * forma viva para um único call-site é o resíduo que faz a próxima pessoa
 * copiar a versão em memória para um lugar onde ela não vale. Uma forma só.
 *
 * Este comentário é a lápide, e ela fica: função exportada que some sem deixar
 * endereço é como o defeito volta com outro nome.
 */

/* ═══════════════════════════════════════════════════════════════════════════
 * A FILA DO PAINEL ADMIN (SPEC-ADMIN-OPERACAO sprint 3)
 *
 * O bloco acima é o canal visto pela CLÍNICA. Daqui para baixo é o mesmo domínio
 * visto do outro lado do balcão, e as duas leituras não são simétricas:
 *
 *   • a clínica vê os chamados DELA, filtrados por papel (D45); o admin vê a
 *     base inteira, sem RBAC (DIV1) — todo AdminUser enxerga tudo;
 *   • para a clínica, `RESPONDIDO` é boa notícia; para o admin, é trabalho
 *     feito. O que sinaliza urgência aqui é o SLA, não o status;
 *   • a clínica ordena por conversa recente; o admin ordena pelo chamado
 *     ESQUECIDO, que é o que dói.
 *
 * Mora no MESMO arquivo, e não num `support-admin.ts`, porque o vocabulário é um
 * só: os enums, o teto de 5.000 caracteres e as regras de transição são
 * compartilhados, e separá-los é como duas listas de rótulos nascem.
 * ═══════════════════════════════════════════════════════════════════════════ */

/**
 * Chamados por página na fila do admin.
 *
 * ⚠️ DIVERGE DA `api_spec`, que registra "1-200, default 50". O teto continua
 * 200; o DEFAULT cai para 20, pelo motivo que o dono deu no sprint 7 ao baixar a
 * lista de clientes de 50 para 10 (D58): não ficar rolando. NÃO é performance —
 * página menor não acelera a busca, porque o banco varre o recorte inteiro de
 * qualquer jeito e o LIMIT só reduz o que trafega.
 *
 * 20, e não 10, porque a fila de suporte é uma lista de TRABALHO: quem a abre
 * quer ver o tamanho do que tem pela frente, e 10 esconderia isso atrás da
 * paginação. É o mesmo número da listagem do lado da clínica
 * (`SUPPORT_PAGE_SIZE`), e ter os dois iguais é de propósito.
 */
export const ADMIN_SUPPORT_PAGE_SIZE = SUPPORT_PAGE_SIZE;
/** Teto de `pageSize` aceito pela action — o da `api_spec`. */
export const ADMIN_SUPPORT_PAGE_SIZE_MAX = 200;

/**
 * A ORDEM DA FILA — e a decisão que ela codifica.
 *
 * `fila` (padrão): mais ANTIGO SEM RESPOSTA primeiro. Não é o mais recente — o
 * que dói é o ticket esquecido, e uma fila ordenada por novidade enterra
 * exatamente o chamado que já esperou demais.
 *
 * `recentes` e `antigos` existem para o outro uso da tela: conferir o que acabou
 * de chegar, ou auditar o histórico. Ordenam por `lastMessageAt` puro, sem o
 * agrupamento por estado.
 */
export const ADMIN_SUPPORT_SORTS = ["fila", "recentes", "antigos"] as const;
export const AdminSupportSortSchema = z.enum(ADMIN_SUPPORT_SORTS);
export type AdminSupportSort = z.infer<typeof AdminSupportSortSchema>;

/**
 * A PRIORIDADE DA FILA, escrita por extenso — e por que ela existe como dado.
 *
 * A ordenação `fila` é `ORDER BY status ASC, "lastMessageAt" ASC`, e isso
 * funciona por uma coincidência que NÃO é coincidência: o enum `SupportStatus`
 * foi declarado em ordem de urgência (`ABERTO`, `EM_ANDAMENTO`, `RESPONDIDO`,
 * `FECHADO`), e o Postgres ordena enum pela ordem de DECLARAÇÃO, não pelo
 * alfabeto. O índice `@@index([status, lastMessageAt])` cobre essa consulta
 * exatamente.
 *
 * ⚠️ ISTO É UMA AMARRA, NÃO UM DETALHE: acrescentar um estado NO MEIO do enum
 * reordena a fila do painel em silêncio, sem nenhum código mudar. Esta constante
 * é a declaração explícita da intenção, e `support.test.ts` compara as duas —
 * quem mexer no enum sem pensar na fila descobre no teste, não em produção.
 */
export const SUPPORT_QUEUE_PRIORITY = [
  "ABERTO",
  "EM_ANDAMENTO",
  "RESPONDIDO",
  "FECHADO",
] as const satisfies readonly SupportStatus[];

/**
 * Filtro da fila do admin. Campo nulo = sem filtro, como na listagem do web: o
 * estado vem da URL, e "sem filtro" precisa ser um valor explícito.
 *
 * ⚠️ A busca é sobre o `subject`, NUNCA sobre o corpo — a mesma regra da
 * listagem da clínica, e pelo mesmo motivo (o corpo pode ter dado de paciente).
 * A comparação acontece contra `SupportTicket.searchKey`, a coluna derivada:
 * `contains` sobre o assunto CRU traria de volta o acento do B48.
 */
export const ListAdminSupportTicketsSchema = z.object({
  q: z
    .string()
    .trim()
    .max(SUPPORT_SEARCH_MAX, `Busca até ${SUPPORT_SEARCH_MAX} caracteres.`)
    .nullish()
    .transform((v) => v ?? ""),
  status: SupportStatusSchema.nullish().transform((v) => v ?? null),
  category: SupportCategorySchema.nullish().transform((v) => v ?? null),
  ord: AdminSupportSortSchema.nullish().transform((v) => v ?? "fila"),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce
    .number()
    .int()
    .min(1)
    .max(ADMIN_SUPPORT_PAGE_SIZE_MAX)
    .default(ADMIN_SUPPORT_PAGE_SIZE),
});
export type ListAdminSupportTicketsInput = z.infer<typeof ListAdminSupportTicketsSchema>;

/**
 * O chamado ainda está com a bola do lado da ZYMA?
 *
 * `ABERTO` e `EM_ANDAMENTO` sim; `RESPONDIDO` não (a bola voltou para a clínica)
 * e `FECHADO` também não. É o eixo do destaque de SLA — sem ele, um chamado
 * respondido há três dias apareceria "atrasado" por estar parado, quando parado
 * ali é o desfecho normal.
 *
 * Pura: a regra vale na tela, no teste e em qualquer relatório futuro, sem banco.
 */
export const SUPPORT_STATUS_AGUARDANDO = [
  "ABERTO",
  "EM_ANDAMENTO",
] as const satisfies readonly SupportStatus[];

export function aguardandoRespostaDaZyma(status: SupportStatus): boolean {
  return (SUPPORT_STATUS_AGUARDANDO as readonly SupportStatus[]).includes(status);
}

/**
 * Horas sem resposta a partir das quais a fila DESTACA o chamado.
 *
 * Não é SLA contratual — não existe um. É o sinal que evita o esquecimento, que
 * é o defeito que esta tela nasceu para corrigir.
 */
export const SUPPORT_SLA_HORAS = 48;

/**
 * O chamado passou do sinal de esquecimento?
 *
 * Recebe `agora` em vez de chamar `Date.now()`: a função é renderizada no
 * servidor e testada com relógio congelado, e um relógio implícito aqui faria o
 * teste depender do horário de execução.
 */
export function chamadoEsquecido(
  input: { status: SupportStatus; lastMessageAtISO: string },
  agora: Date,
  limiteHoras: number = SUPPORT_SLA_HORAS,
): boolean {
  if (!aguardandoRespostaDaZyma(input.status)) return false;
  const desde = new Date(input.lastMessageAtISO).getTime();
  if (Number.isNaN(desde)) return false;
  return agora.getTime() - desde >= limiteHoras * 60 * 60 * 1000;
}

/**
 * Uma linha da fila, pronta para a UI — sem `Date` cru atravessando RSC e sem
 * NADA de clínico. O painel não vê dado de paciente (AGENTS, invariante 7).
 */
export interface AdminSupportTicketRow {
  id: string;
  tenantId: string;
  /** Nome da clínica; `null` se a organização sumiu (chamado órfão). */
  clinicaNome: string | null;
  category: SupportCategory;
  subject: string;
  status: SupportStatus;
  lastMessageAtISO: string;
  createdAtISO: string;
  /** `AdminUser.id` de quem pegou o chamado. Sem lock (DIV4) — é informativo. */
  assignedAdminId: string | null;
  /** Nome de quem pegou, resolvido no servidor para a UI não fazer N+1. */
  assignedAdminNome: string | null;
  /**
   * Status da assinatura da clínica — o eixo do selo da P22.
   *
   * `CANCELED` ganha selo na fila, e o chamado CONTINUA nela: quem cancelou pode
   * ter cancelado POR CAUSA do problema do chamado, e mandar para arquivo
   * esconderia exatamente o caso que mais importa entender. O selo calibra o TOM
   * da resposta, nunca a prioridade.
   *
   * O status vem CRU, e não um booleano `clinicaInativa`: "cancelada" e
   * "pagamento pendente" pedem tons diferentes, e achatar os dois num "inativa"
   * jogaria fora a distinção justamente na tela em que ela importa. `null` =
   * clínica sem assinatura (onboarding).
   */
  statusAssinatura: SubscriptionStatus | null;
  /** Mensagens na thread — a coluna que diz se já houve conversa. */
  mensagens: number;
}

export interface ListAdminSupportTicketsResult {
  rows: AdminSupportTicketRow[];
  /** Total FILTRADO (mesmo `where` das linhas) — base da paginação. */
  total: number;
  /** Abertos + em andamento no RECORTE, para o cabeçalho da tela. */
  aguardando: number;
  /**
   * Página EFETIVA, já limitada ao total. Pedir a página 9 de uma lista com 2
   * devolve a última em vez de uma tela vazia sem explicação.
   */
  page: number;
  pageSize: number;
  totalPages: number;
}

/** Uma mensagem da thread vista pelo painel. */
export interface AdminSupportThreadMessage {
  id: string;
  authorType: SupportAuthorType;
  authorId: string;
  /**
   * Nome de quem escreveu — SÓ para `ADMIN`, e a assimetria é a invariante 7 do
   * AGENTS, não economia.
   *
   * `user` não está no `MODELS_PERMITIDOS` do guard do painel: o admin lê o
   * NEGÓCIO das clínicas, não as pessoas delas nominalmente. Para uma mensagem
   * de `USUARIO` isto vem `null` e a UI rotula com o nome da CLÍNICA — que é a
   * informação de que o suporte precisa ("quem é o cliente"), sem passar a
   * saber quem, dentro dela, digitou.
   */
  autorNome: string | null;
  body: string;
  createdAtISO: string;
}

/**
 * O CONTEXTO COMERCIAL da clínica ao lado da thread.
 *
 * Plano, status e cadastro — nada mais. NENHUM dado clínico, nem metadado dele:
 * o painel não conta pacientes nem consultas nesta tela, e o guard reprova o
 * lint se alguém tentar. Quem precisa do resto abre `/clientes/[tenantId]`.
 */
export interface AdminSupportClinicContext {
  tenantId: string;
  nome: string;
  slug: string;
  /** `null` = clínica sem assinatura (onboarding). */
  plano: string | null;
  statusAssinatura: SubscriptionStatus | null;
  criadaEmISO: string;
}

export interface AdminSupportTicketDetail extends AdminSupportTicketRow {
  thread: AdminSupportThreadMessage[];
  /** `null` quando o contexto não carrega — responder importa mais que o contexto. */
  clinica: AdminSupportClinicContext | null;
}

/**
 * Resposta do admin pela UI do painel.
 *
 * SEM `tenantId`: quem responde escolheu um chamado numa fila, não uma clínica.
 * O servidor resolve o tenant a partir do `ticketId` — aceitar o tenant do
 * cliente seria oferecer um parâmetro que só serve para errar.
 *
 * `novoStatus` opcional: responder já leva a RESPONDIDO por
 * `nextStatusAfterAdminReply()`. O campo existe para o caso de responder E
 * fechar no mesmo ato, que é o desfecho mais comum de uma dúvida simples.
 */
export const ReplyToTicketSchema = z.object({
  ticketId: z.string().min(1),
  body: z
    .string()
    .trim()
    .min(1, "Escreva a resposta.")
    .max(SUPPORT_BODY_MAX, `Mensagem até ${SUPPORT_BODY_MAX} caracteres.`),
  novoStatus: SupportStatusSchema.nullish().transform((v) => v ?? null),
});
export type ReplyToTicketInput = z.infer<typeof ReplyToTicketSchema>;

/** Mudar o estado sem responder — fechar um chamado resolvido por telefone, por exemplo. */
export const ChangeSupportStatusSchema = z.object({
  ticketId: z.string().min(1),
  status: SupportStatusSchema,
});
export type ChangeSupportStatusInput = z.infer<typeof ChangeSupportStatusSchema>;

/**
 * Atribuir (ou soltar) o chamado. `adminUserId` nulo = ninguém está com ele.
 *
 * A UI mostra quem está atribuído e NÃO promete exclusividade (DIV4): não há
 * lock, e dois admins podem responder o mesmo chamado — as duas mensagens entram
 * na thread, em ordem. Prometer exclusividade sem ter seria pior que não ter.
 */
export const AssignSupportTicketSchema = z.object({
  ticketId: z.string().min(1),
  adminUserId: z
    .string()
    .min(1)
    .nullish()
    .transform((v) => v ?? null),
});
export type AssignSupportTicketInput = z.infer<typeof AssignSupportTicketSchema>;
