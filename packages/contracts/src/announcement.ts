import { z } from "zod";
import { PlanIdSchema, SubscriptionStatusSchema, type PlanId, type SubscriptionStatus } from "./billing";

/**
 * Contratos dos AVISOS DE PLATAFORMA (SPEC-ADMIN-OPERACAO Sprint 2, D50/D56).
 *
 * Mora em @repo/contracts, e não no painel, porque os DOIS lados dependem das
 * mesmas regras e eles vivem em apps diferentes: o `apps/admin` valida a
 * escrita, e o `apps/web` resolve na leitura quais avisos valem para o tenant.
 * Segmentação implementada duas vezes é segmentação que diverge — e divergir
 * aqui significa mandar aviso de manutenção para quem não é afetado, ou não
 * mandar para quem é.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * O CORPO É TEXTO PURO (D56) — E ESSA É UMA REGRA DE SEGURANÇA
 *
 * `body` nunca é markdown nem HTML. Ele é renderizado no app de TODA a base de
 * clientes, o que faz dele o vetor de XSS armazenado de maior alcance do
 * produto. A defesa é a RENDERIZAÇÃO por JSX (que escapa), nunca a sanitização
 * na entrada: sanitizar corrompe o que a pessoa escreveu e ainda deixa passar o
 * que não foi previsto. Por isso NÃO existe schema aqui tentando "limpar" o
 * corpo — ele passa inteiro, e quem renderiza é que não pode usar
 * `dangerouslySetInnerHTML`.
 *
 * O caso legítimo de link (aviso de manutenção apontando para a página de
 * status) tem campos PRÓPRIOS, `linkLabel` + `linkUrl`, e a URL nunca atravessa
 * um renderizador: ela vira o `href` de um `<a>` montado pelo código, depois de
 * passar por `parseHttpsUrl` abaixo.
 */

/* ── Enums (espelham o Prisma) ────────────────────────────────────────── */

/** Tipo do aviso — muda o ícone e o tom, não o comportamento. */
export const AnnouncementKindSchema = z.enum(["NOVIDADE", "MANUTENCAO", "AVISO"]);
export type AnnouncementKind = z.infer<typeof AnnouncementKindSchema>;

export const ANNOUNCEMENT_KIND_LABEL: Record<AnnouncementKind, string> = {
  NOVIDADE: "Novidade",
  MANUTENCAO: "Manutenção",
  AVISO: "Aviso",
};

/** Estado do aviso no ciclo de vida: rascunho → publicado → arquivado. */
export const AnnouncementStateSchema = z.enum(["RASCUNHO", "PUBLICADO", "ARQUIVADO"]);
export type AnnouncementState = z.infer<typeof AnnouncementStateSchema>;

export const ANNOUNCEMENT_STATE_LABEL: Record<AnnouncementState, string> = {
  RASCUNHO: "Rascunho",
  PUBLICADO: "Publicado",
  ARQUIVADO: "Arquivado",
};

/* ── Tetos ────────────────────────────────────────────────────────────── */

export const ANNOUNCEMENT_TITLE_MIN = 3;
export const ANNOUNCEMENT_TITLE_MAX = 120;
export const ANNOUNCEMENT_BODY_MIN = 10;
export const ANNOUNCEMENT_BODY_MAX = 2000;

/**
 * Teto curto do rótulo do link, e o número tem motivo: ele vive DENTRO de um
 * item de notificação de 320px, não numa página. Rótulo longo quebra o item em
 * três linhas e empurra as notificações da clínica para fora da vista.
 */
export const ANNOUNCEMENT_LINK_LABEL_MAX = 40;

/**
 * Avisos por página na listagem do painel.
 *
 * 10, e não 20, desde 10/08/2026: alinha com `CLIENTS_PAGE_SIZE` pelo mesmo
 * motivo da D58 — "não ficar rolando" — e resolve o que o dono notou na
 * conferência do sprint 5 ("não vejo uma paginação ativa"). Com 20 por página e
 * uma base pequena, a `<Pagination>` nunca renderizava: ela se esconde com uma
 * página só, comportamento correto do componente, que não se mexe.
 *
 * ⚠️ NÃO é performance. Página menor não acelera nada — o banco varre o recorte
 * inteiro de qualquer jeito e o LIMIT só reduz o que trafega.
 *
 * ⚠️ E NÃO vale para a fila de suporte. Lá o 20 é decisão ARGUMENTADA contra o
 * 10 (ver `ADMIN_SUPPORT_PAGE_SIZE`): fila é lista de TRABALHO, e quem a abre
 * quer ver o tamanho do que tem pela frente. Aviso é catálogo, não fila.
 */
export const ANNOUNCEMENT_PAGE_SIZE = 10;

/** Teto do termo de busca — igual ao do título, que é o campo buscado. */
export const ANNOUNCEMENT_SEARCH_MAX = ANNOUNCEMENT_TITLE_MAX;

/**
 * Quantos avisos o sino mostra de uma vez.
 *
 * Baixo de propósito: o caso alternativo da SPEC é explícito em que dez avisos
 * ativos NÃO podem empurrar as notificações do tenant para fora — a notificação
 * da clínica ("você tem 4 consultas hoje") é mais urgente que a novidade do
 * produto. Três é o que cabe acima da dobra do menu sem disputar espaço.
 */
export const ANNOUNCEMENT_BELL_LIMIT = 3;

/* ── URL do link: só https, e a checagem é de PROTOCOLO ───────────────── */

/**
 * Interpreta `linkUrl` e devolve a URL absoluta, ou `null` se ela não presta.
 *
 * A checagem é de PROTOCOLO, e é aí que está a segurança: `new URL()` recusa
 * string que não é URL absoluta, e exigir `https:` barra `javascript:`, `data:`
 * e `file:` de uma vez — as três formas de transformar um `href` em execução ou
 * em exfiltração. Uma regex de "começa com http" deixaria passar
 * `https:javascript:...` e variações que o parser resolve diferente do olho.
 *
 * O DOMÍNIO não é restrito à Zyma, de propósito: o caso de uso principal é
 * apontar para a página de status, que costuma morar em serviço de terceiro.
 *
 * A mesma função serve os dois lados — o Zod na escrita e o renderizador na
 * leitura. O renderizador REVALIDA em vez de confiar na linha do banco: uma
 * linha gravada antes desta regra existir, ou por um caminho que não passou por
 * aqui, não pode virar `href` só porque está no banco.
 */
export function parseHttpsUrl(bruta: string): URL | null {
  let url: URL;
  try {
    url = new URL(bruta.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:") return null;

  /*
   * Credencial embutida (`https://zyma.com.br@site-falso.com`) é recusada, e por
   * dois motivos que se somam:
   *
   *   1. É o primitivo clássico de spoofing de URL. O `toString()` PRESERVA o
   *      userinfo, então essa string exata vira o rótulo que a pessoa vê passar
   *      o mouse por cima — parecendo apontar para a Zyma quando o host é outro.
   *   2. Ela vai INTEIRA para o `metadata` do `AdminAuditLog` (o link é gravado
   *      cru, de propósito, porque é o campo que uma investigação procura
   *      primeiro). Aquela tabela é append-only e não tem GRANT de DELETE: um
   *      token colado dentro de uma URL assinada ficaria lá para sempre, sem
   *      caminho de remoção.
   *
   * Não existe uso legítimo de userinfo num link público de aviso. Como a
   * revalidação também roda na LEITURA, esta recusa neutraliza retroativamente
   * qualquer linha já gravada antes desta regra.
   */
  if (url.username !== "" || url.password !== "") return null;

  return url;
}

/* ── Segmentação (audience) ───────────────────────────────────────────── */

/**
 * Para quem o aviso vale. Union DISCRIMINADA por `tipo`: um objeto que não casa
 * com nenhum dos três é recusado inteiro, em vez de virar "audiência vazia" —
 * audiência que falha em silêncio não manda o aviso para ninguém e ninguém
 * descobre.
 *
 * Os arrays exigem ao menos um item pelo mesmo motivo: `{ tipo: 'PLANO',
 * planos: [] }` alcançaria zero clínicas com cara de segmentação legítima.
 * Quem quer todo mundo escolhe `TODOS`.
 */
export const AnnouncementAudienceSchema = z.discriminatedUnion("tipo", [
  z.object({ tipo: z.literal("TODOS") }),
  z.object({
    tipo: z.literal("PLANO"),
    planos: z.array(PlanIdSchema).min(1, "Escolha ao menos um plano."),
  }),
  z.object({
    tipo: z.literal("STATUS_ASSINATURA"),
    status: z.array(SubscriptionStatusSchema).min(1, "Escolha ao menos um status."),
  }),
]);
export type AnnouncementAudience = z.infer<typeof AnnouncementAudienceSchema>;

export const ANNOUNCEMENT_AUDIENCE_LABEL: Record<AnnouncementAudience["tipo"], string> = {
  TODOS: "Todas as clínicas",
  PLANO: "Por plano",
  STATUS_ASSINATURA: "Por status de assinatura",
};

/** O par (plano, status) de uma clínica — o mínimo para decidir a segmentação. */
export interface ClinicaSegmento {
  plan: PlanId | null;
  status: SubscriptionStatus | null;
}

/**
 * A clínica está no segmento?
 *
 * Pura e única: é a MESMA função que conta as clínicas alcançadas na
 * confirmação do painel e que decide se o aviso entra no sino do usuário. Ter
 * duas implementações faria a contagem prometer uma coisa e a entrega fazer
 * outra — e a contagem antes de confirmar existe justamente porque ninguém
 * confere segmentação depois de publicada.
 *
 * Clínica ainda em onboarding tem `plan`/`status` nulos e só é alcançada por
 * `TODOS`: segmentar por plano é escolher um plano, e "nenhum" não é um deles.
 */
export function clinicaNoSegmento(
  audience: AnnouncementAudience,
  clinica: ClinicaSegmento,
): boolean {
  switch (audience.tipo) {
    case "TODOS":
      return true;
    case "PLANO":
      return clinica.plan !== null && audience.planos.includes(clinica.plan);
    case "STATUS_ASSINATURA":
      return clinica.status !== null && audience.status.includes(clinica.status);
  }
}

/**
 * Lê a coluna `audience` (que é `Json` no Prisma, ou seja, `unknown` de fato) e
 * devolve a audiência, ou `null` se a linha não casa com o contrato.
 *
 * Existe porque `Json` não tem tipo em runtime: uma linha gravada por outra
 * versão do código, ou editada à mão no banco, chega aqui como qualquer coisa.
 * Devolver `null` deixa o chamador decidir — e no sino a decisão é NÃO MOSTRAR,
 * que é o desfecho seguro: aviso com segmentação ilegível não é aviso para
 * todo mundo.
 */
export function parseAudience(bruta: unknown): AnnouncementAudience | null {
  const r = AnnouncementAudienceSchema.safeParse(bruta);
  return r.success ? r.data : null;
}

/* ── Janela de validade ───────────────────────────────────────────────── */

/**
 * O aviso está no ar AGORA? Estado publicado E dentro da janela.
 *
 * `endsAt` nulo = vale indefinidamente a partir de `startsAt`. A comparação de
 * fim é EXCLUSIVA (`< endsAt`): a data de fim é o instante em que ele para,
 * não o último instante em que aparece.
 */
export function avisoNoAr(
  aviso: { state: AnnouncementState; startsAt: Date; endsAt: Date | null },
  agora: Date,
): boolean {
  if (aviso.state !== "PUBLICADO") return false;
  if (aviso.startsAt.getTime() > agora.getTime()) return false;
  if (aviso.endsAt !== null && aviso.endsAt.getTime() <= agora.getTime()) return false;
  return true;
}

/* ── Escrita ──────────────────────────────────────────────────────────── */

/**
 * Criar ou editar um aviso. `id` nulo = criar.
 *
 * O par de link é validado COMO PAR (`superRefine`), e não campo a campo: URL
 * sem rótulo renderizaria um link cru e feio dentro do item de notificação;
 * rótulo sem URL é texto morto que parece clicável. Os dois erros são de forma,
 * então são 400 — a UI mostra por campo.
 *
 * `endsAt < startsAt` NÃO é validado aqui, de propósito: a `api_spec` reserva
 * 422 para esse caso, e ele é semanticamente diferente. A forma está certa
 * (duas datas válidas); o que não fecha é a relação entre elas. Quem recusa é a
 * server action, no mesmo molde do range de entitlements.
 *
 * As datas entram como ISO 8601 e saem como `Date`: quem chama é um formulário
 * (string) e quem grava é o Prisma (Date). Converter num canto só evita a
 * classe inteira de bug de "a data chegou como string na query".
 */
export const SaveAnnouncementSchema = z
  .object({
    id: z.string().min(1).nullish().transform((v) => v ?? null),
    title: z
      .string()
      .trim()
      .min(ANNOUNCEMENT_TITLE_MIN, `Título com pelo menos ${ANNOUNCEMENT_TITLE_MIN} caracteres.`)
      .max(ANNOUNCEMENT_TITLE_MAX, `Título até ${ANNOUNCEMENT_TITLE_MAX} caracteres.`),
    body: z
      .string()
      .trim()
      .min(ANNOUNCEMENT_BODY_MIN, `Escreva pelo menos ${ANNOUNCEMENT_BODY_MIN} caracteres.`)
      .max(ANNOUNCEMENT_BODY_MAX, `Corpo até ${ANNOUNCEMENT_BODY_MAX} caracteres.`),
    // Campo vazio no formulário chega como "" — normalizado para null aqui,
    // senão o par ficaria "preenchido" com string vazia e o refine passaria.
    linkLabel: z
      .string()
      .trim()
      .max(ANNOUNCEMENT_LINK_LABEL_MAX, `Rótulo do link até ${ANNOUNCEMENT_LINK_LABEL_MAX} caracteres.`)
      .nullish()
      .transform((v) => (v ? v : null)),
    linkUrl: z
      .string()
      .trim()
      .nullish()
      .transform((v) => (v ? v : null)),
    kind: AnnouncementKindSchema,
    audience: AnnouncementAudienceSchema,
    startsAt: z.coerce.date(),
    endsAt: z.coerce.date().nullish().transform((v) => v ?? null),
  })
  .superRefine((v, ctx) => {
    if (v.linkUrl !== null && v.linkLabel === null) {
      ctx.addIssue({
        code: "custom",
        path: ["linkLabel"],
        message: "Dê um rótulo ao link — sem ele o endereço apareceria cru.",
      });
    }
    if (v.linkLabel !== null && v.linkUrl === null) {
      ctx.addIssue({
        code: "custom",
        path: ["linkUrl"],
        message: "Informe o endereço do link, senão o rótulo não leva a lugar nenhum.",
      });
    }
    if (v.linkUrl !== null && parseHttpsUrl(v.linkUrl) === null) {
      ctx.addIssue({
        code: "custom",
        path: ["linkUrl"],
        message: "O endereço precisa começar com https://.",
      });
    }
  });
export type SaveAnnouncementInput = z.infer<typeof SaveAnnouncementSchema>;

export const PublishAnnouncementSchema = z.object({ id: z.string().min(1) });
export type PublishAnnouncementInput = z.infer<typeof PublishAnnouncementSchema>;

export const ArchiveAnnouncementSchema = z.object({ id: z.string().min(1) });
export type ArchiveAnnouncementInput = z.infer<typeof ArchiveAnnouncementSchema>;

/* ── Leitura ──────────────────────────────────────────────────────────── */

/**
 * Ordenações da listagem do painel. A chave vai crua na URL (`?ord=`) e chega à
 * server action — por isso o enum é do CONTRATO: quem traduz chave em `orderBy`
 * é o servidor, e ele não aceita chave que não conhece.
 */
export const ANNOUNCEMENT_SORTS = ["recentes", "antigos", "inicio"] as const;
export const AnnouncementSortSchema = z.enum(ANNOUNCEMENT_SORTS);
export type AnnouncementSort = z.infer<typeof AnnouncementSortSchema>;

/** Filtro da listagem. Campo nulo = sem filtro (vem da URL, então é explícito). */
export const ListAnnouncementsSchema = z.object({
  q: z
    .string()
    .trim()
    .max(ANNOUNCEMENT_SEARCH_MAX, `Busca até ${ANNOUNCEMENT_SEARCH_MAX} caracteres.`)
    .nullish()
    .transform((v) => v ?? ""),
  state: AnnouncementStateSchema.nullish().transform((v) => v ?? null),
  kind: AnnouncementKindSchema.nullish().transform((v) => v ?? null),
  ord: AnnouncementSortSchema.nullish().transform((v) => v ?? "recentes"),
  page: z.coerce.number().int().min(1).default(1),
});
export type ListAnnouncementsInput = z.infer<typeof ListAnnouncementsSchema>;

/** Uma linha da listagem do painel (sem `Date` cru atravessando RSC). */
export interface AnnouncementRow {
  id: string;
  title: string;
  body: string;
  linkLabel: string | null;
  linkUrl: string | null;
  kind: AnnouncementKind;
  state: AnnouncementState;
  audience: AnnouncementAudience | null;
  startsAtISO: string;
  endsAtISO: string | null;
  /** Quantas clínicas o segmento alcança HOJE — recalculado a cada leitura. */
  clinicasAlcancadas: number;
  /** Quantas pessoas já dispensaram (agregado, nunca a lista de quem). */
  leituras: number;
  /** O aviso está visível no sino neste instante? Derivado de `avisoNoAr`. */
  noAr: boolean;
}

export interface ListAnnouncementsResult {
  rows: AnnouncementRow[];
  /** Total FILTRADO (mesmo `where` das linhas) — base da paginação. */
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

/**
 * Um aviso pronto para o sino do usuário (feature 2.3).
 *
 * `linkUrl` já passou por `parseHttpsUrl` na resolução: o que chega ao
 * componente ou é uma URL https válida ou é `null`. O componente não decide
 * segurança — ele renderiza.
 */
export interface AnnouncementForBell {
  id: string;
  title: string;
  body: string;
  linkLabel: string | null;
  linkUrl: string | null;
  kind: AnnouncementKind;
  /**
   * Quando o aviso passou a valer para o usuário — o INÍCIO DA JANELA, não a
   * criação.
   *
   * A distinção não é preciosismo: um aviso redigido em 06/08 e agendado para
   * 20/08 aparece no sino no dia 20, e carimbá-lo com a data de criação diria
   * "há 14 dias" para algo que a pessoa está vendo pela primeira vez. Do ponto
   * de vista de quem recebe, o aviso nasce quando a janela abre.
   *
   * O `startsAt` também é sempre <= agora quando o aviso chega aqui (é o filtro
   * da resolução), então o tempo relativo nunca fica negativo.
   */
  entregueEmISO: string;
  /** Já dispensado por este usuário nesta clínica (AnnouncementRead, P21). */
  dispensado: boolean;
}

/**
 * Códigos de erro das server actions de aviso — mesma razão do suporte: a UI
 * reage diferente a cada um, e comparar o TEXTO da mensagem amarraria
 * comportamento à copy.
 */
export type AnnouncementErrorCode =
  /** 400 — entrada fora do contrato (Zod). */
  | "INVALIDO"
  /** 404 — o aviso não existe. */
  | "NAO_ENCONTRADO"
  /** 422 — forma certa, relação impossível: `endsAt` antes de `startsAt`, ou publicar o que já saiu do rascunho. */
  | "IMPOSSIVEL"
  /** 500 — falha interna já registrada. */
  | "FALHA";
