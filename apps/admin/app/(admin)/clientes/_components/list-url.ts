import type { ClientSortBy, SortDirection, SubscriptionStatus } from "@repo/contracts";

/**
 * Estado da lista de clientes — e ele mora na URL, não em React.
 *
 * É o que faz o back do navegador funcionar, o recorte ser compartilhável por
 * link e a lista (server component) revalidar sozinha. O preço de ter quatro
 * dimensões (status, busca, ordenação, página) é que cada controle precisa
 * preservar as outras três: antes deste helper, trocar o status montava uma
 * URLSearchParams vazia e apagava tudo o mais em silêncio.
 */
export type ClientsListState = {
  status: SubscriptionStatus | null;
  search: string;
  sortBy: ClientSortBy;
  sortDir: SortDirection;
  page: number;
};

/** Ordenação padrão: mais recente primeiro, o comportamento que a tela já tinha. */
export const DEFAULT_SORT_BY: ClientSortBy = "createdAt";
export const DEFAULT_SORT_DIR: SortDirection = "desc";

/**
 * Monta o href preservando o que não mudou. Só o que difere do padrão entra na
 * querystring — `/clientes` continua sendo a URL da lista sem recorte, e não
 * `/clientes?sortBy=createdAt&sortDir=desc&p=1`.
 */
export function buildClientsHref(state: Partial<ClientsListState>): string {
  const params = new URLSearchParams();
  if (state.status) params.set("status", state.status);
  if (state.search) params.set("q", state.search);
  if (state.sortBy && state.sortBy !== DEFAULT_SORT_BY) params.set("sort", state.sortBy);
  if (state.sortDir && state.sortDir !== DEFAULT_SORT_DIR) params.set("dir", state.sortDir);
  if (state.page && state.page > 1) params.set("p", String(state.page));
  const query = params.toString();
  return query ? `/clientes?${query}` : "/clientes";
}

/**
 * Href do cabeçalho de uma coluna ordenável.
 *
 * Clicar na coluna ATIVA inverte a direção; clicar numa nova coluna começa pela
 * direção mais útil dela: nome em A→Z, data pela mais recente. Ordenar por
 * "cadastro crescente" no primeiro clique mostraria as clínicas mais antigas,
 * que é o oposto do que alguém procura ao abrir a lista.
 *
 * Sempre volta para a página 1 — manter `?p=7` depois de reordenar cai numa
 * fatia que não tem relação nenhuma com o que a pessoa acabou de pedir.
 */
export function buildSortHref(state: ClientsListState, coluna: ClientSortBy): string {
  const ativa = state.sortBy === coluna;
  const direcaoInicial: SortDirection = coluna === "name" ? "asc" : "desc";
  const sortDir: SortDirection = ativa
    ? state.sortDir === "asc"
      ? "desc"
      : "asc"
    : direcaoInicial;
  return buildClientsHref({ ...state, sortBy: coluna, sortDir, page: 1 });
}

/** Direção a anunciar no `aria-sort` da coluna: `undefined` = não é a ativa. */
export function sortDirectionOf(
  state: ClientsListState,
  coluna: ClientSortBy,
): SortDirection | "none" {
  return state.sortBy === coluna ? state.sortDir : "none";
}
