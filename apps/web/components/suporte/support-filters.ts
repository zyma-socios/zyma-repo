import {
  SUPPORT_SEARCH_MAX,
  SUPPORT_SORTS,
  SupportCategorySchema,
  SupportStatusSchema,
  type SupportCategory,
  type SupportSort,
  type SupportStatus,
} from "@repo/contracts";

/*
 * `SUPPORT_SORTS` e `SUPPORT_SEARCH_MAX` vêm do CONTRATO e são reexportados
 * daqui para os componentes que já os importavam.
 *
 * Eles mudaram de casa quando a listagem passou a ser servida pela server action
 * `listSupportTickets`: a chave de ordenação viaja na URL e chega ao servidor,
 * que a traduz em `orderBy`, e o teto da busca é cobrado no `where`. Um enum que
 * o servidor valida não pode ser definido na toolbar — seria a UI decidindo o
 * que a API aceita.
 */
export { SUPPORT_SEARCH_MAX, SUPPORT_SORTS };
export type { SupportSort };

/**
 * ESTADO DA LISTAGEM DE /suporte, que mora inteiro na URL (SPEC 4.2).
 *
 * Espelha `app/(app)/encontros/page.tsx`: filtro em `searchParams`, não em
 * `useState`. A consequência não é estética — é que o link é compartilhável, o
 * botão voltar do navegador funciona, o RSC refaz a query com o filtro novo e a
 * paginação continua no SERVIDOR. Filtro em estado de cliente obrigaria carregar
 * tudo para filtrar depois, que é o oposto do que a D45 exige.
 *
 * Este módulo é PURO e não importa nada de `next/*`: a página (servidor) usa
 * `parseSupportFilters` para montar o `where`, a toolbar (cliente) usa
 * `supportHref` para navegar, e o teste usa os dois sem DOM nem banco.
 */

/** Rótulo de cada ordenação — copy da toolbar, esta sim é da UI. */
export const SUPPORT_SORT_LABEL: Record<SupportSort, string> = {
  recentes: "Mensagem mais recente",
  antigos: "Mensagem mais antiga",
  abertura: "Abertura mais recente",
};

/**
 * Debounce da busca textual, em ms. O baseline de `tipo_ui=listagem` pede
 * ≥300 ms; o número mora aqui (e não literal no componente) porque o teste
 * afirma sobre ele — número repetido é número que diverge.
 */
export const SUPPORT_SEARCH_DEBOUNCE_MS = 320;

export interface SupportFilters {
  /** Termo de busca já normalizado (trim + teto). Vazio = sem busca. */
  q: string;
  status: SupportStatus | null;
  category: SupportCategory | null;
  ord: SupportSort;
  /** Página 1-based. Valor inválido cai em 1 — URL na mão nunca dá 500. */
  page: number;
}

export const SUPPORT_FILTERS_VAZIO: SupportFilters = {
  q: "",
  status: null,
  category: null,
  ord: "recentes",
  page: 1,
};

/** Parâmetros crus de `searchParams` (todos opcionais, todos suspeitos). */
export interface SupportSearchParams {
  q?: string;
  status?: string;
  cat?: string;
  ord?: string;
  p?: string;
}

/**
 * Normaliza a URL em filtros confiáveis.
 *
 * Fail-safe por desenho: valor desconhecido em `status`, `cat` ou `ord` é
 * IGNORADO (vira "sem filtro"), nunca propagado para o `where`. Uma listagem que
 * explode porque alguém digitou `?status=FECHADOO` é uma listagem que o usuário
 * não consegue destravar sem editar a URL.
 */
export function parseSupportFilters(raw: SupportSearchParams): SupportFilters {
  const status = SupportStatusSchema.safeParse(raw.status);
  const category = SupportCategorySchema.safeParse(raw.cat);
  const ord = SUPPORT_SORTS.find((s) => s === raw.ord) ?? "recentes";
  const pagina = Number.parseInt(raw.p ?? "1", 10);

  return {
    q: (raw.q ?? "").trim().slice(0, SUPPORT_SEARCH_MAX),
    status: status.success ? status.data : null,
    category: category.success ? category.data : null,
    ord,
    page: Number.isFinite(pagina) && pagina >= 1 ? pagina : 1,
  };
}

/** Há algum filtro ativo? Decide qual estado vazio a lista mostra. */
export function temFiltroAtivo(f: SupportFilters): boolean {
  return f.q !== "" || f.status !== null || f.category !== null;
}

/**
 * Href de /suporte para um conjunto de filtros.
 *
 * Só o que difere do padrão entra na query: `/suporte` limpo é uma URL melhor do
 * que `/suporte?q=&status=&ord=recentes&p=1`, e é a que o item do menu compara
 * para marcar `aria-current`.
 */
export function supportHref(f: SupportFilters): string {
  const params = new URLSearchParams();
  if (f.q) params.set("q", f.q);
  if (f.status) params.set("status", f.status);
  if (f.category) params.set("cat", f.category);
  if (f.ord !== "recentes") params.set("ord", f.ord);
  if (f.page > 1) params.set("p", String(f.page));
  const qs = params.toString();
  return qs ? `/suporte?${qs}` : "/suporte";
}

/**
 * Href com alguns campos trocados. Qualquer mudança de FILTRO volta para a
 * página 1: manter `p=7` ao trocar o status leva a uma página que provavelmente
 * não existe mais no novo recorte — e a lista aparece vazia sem explicação.
 */
export function supportHrefCom(
  base: SupportFilters,
  patch: Partial<SupportFilters>,
): string {
  const mudouFiltro =
    ("q" in patch && patch.q !== base.q) ||
    ("status" in patch && patch.status !== base.status) ||
    ("category" in patch && patch.category !== base.category) ||
    ("ord" in patch && patch.ord !== base.ord);
  return supportHref({
    ...base,
    ...patch,
    page: "page" in patch ? (patch.page ?? 1) : mudouFiltro ? 1 : base.page,
  });
}
