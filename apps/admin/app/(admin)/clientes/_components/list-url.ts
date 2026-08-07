import {
  ClientSortBySchema,
  SortDirectionSchema,
  SubscriptionStatusSchema,
  type ClientSortBy,
  type SortDirection,
  type SubscriptionStatus,
} from "@repo/contracts";
import { criarNavegacaoEmVoo } from "@/lib/navegacao-em-voo";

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

/** Teto de página. Ver a razão em `parseClientsState`. */
export const MAX_PAGE = 100_000;

/** Teto do termo. O schema recusa acima disso; a URL trunca (ver o parser). */
export const MAX_SEARCH = 100;

/**
 * Corta o termo por PONTO DE CÓDIGO, respeitando o teto em unidades UTF-16.
 *
 * `.slice(MAX_SEARCH)` cru conta unidades UTF-16, não pontos de código: um `?q=`
 * longo terminando em emoji na fronteira dos 100 é partido no MEIO do par
 * substituto. Meia metade de emoji não é entrada hostil — é alguém colando
 * texto — e mesmo assim o driver do Prisma a recusa antes de virar query
 * (`InvalidArg: unexpected end of hex escape`), justamente no INSERT de
 * auditoria, que é a primeira consulta da leitura: a lista inteira vira banner
 * de erro, sem dado e sem trilha.
 *
 * O teto continua em UNIDADES porque é o que o `.max(100)` do schema conta —
 * cortar por ponto de código sem olhar o comprimento deixaria passar 200
 * unidades e o contrato recusaria na action, que é o que este corte existe para
 * evitar.
 *
 * O contrato também limpa (`CONTROLE_OU_SURROGATE_SOLTO`), porque `listClients`
 * é Server Action e aceita payload sem passar por aqui. As duas metades são
 * necessárias: esta impede que o parser FABRIQUE o defeito, a de lá impede que
 * ele chegue por outra porta. Gate `verificar-seguranca:piso` do sprint 7, F2.
 */
function cortarTermo(bruto: string): string {
  if (bruto.length <= MAX_SEARCH) return bruto;
  let saida = "";
  for (const ponto of bruto) {
    if (saida.length + ponto.length > MAX_SEARCH) break;
    saida += ponto;
  }
  return saida;
}

/**
 * Lê o estado da lista de uma fonte de parâmetros — os `searchParams` do
 * server component OU o `useSearchParams()` do cliente.
 *
 * Existir para os DOIS lados não é conveniência: o cliente precisa navegar a
 * partir da URL CORRENTE, e não do estado que o servidor entregou no último
 * render. A diferença aparece numa corrida real — digitar e ordenar dentro dos
 * 350ms do debounce. O estado do servidor só chega depois de um round-trip
 * (medido: piso de ~255ms nesta tela, sendo 149ms só o INSERT de auditoria),
 * então quem reconstrói a URL a partir dele reescreve por cima de uma escolha
 * que o usuário já fez. A URL do navegador, não.
 *
 * Todo valor inválido cai no padrão em vez de virar erro: a URL é digitada à
 * mão, colada de link velho e adulterada por bot.
 */
export function parseClientsState(
  get: (chave: string) => string | string[] | undefined | null,
): ClientsListState {
  // `?q=a&q=b` chega como ARRAY. Um array atravessando o `safeParse` viraria
  // erro de validação, ou seja, banner de erro no lugar da lista.
  const primeiro = (chave: string): string | undefined => {
    const v = get(chave);
    if (v === null || v === undefined) return undefined;
    return Array.isArray(v) ? v[0] : v;
  };

  const status = SubscriptionStatusSchema.safeParse(primeiro("status"));
  const sort = ClientSortBySchema.safeParse(primeiro("sort"));
  const dir = SortDirectionSchema.safeParse(primeiro("dir"));

  const pagina = Number.parseInt(primeiro("p") ?? "1", 10);

  return {
    status: status.success ? status.data : null,
    // Trunca em vez de recusar: um `?q=` com 101 caracteres vem de link colado
    // ou URL editada à mão, e um banner de erro seria pior que buscar pelos
    // 100 primeiros. O teto do schema segue valendo para a action.
    search: cortarTermo(primeiro("q") ?? ""),
    sortBy: sort.success ? sort.data : DEFAULT_SORT_BY,
    sortDir: dir.success ? dir.data : DEFAULT_SORT_DIR,
    // Teto além do piso: `?p=99999999999999999999` viraria um `skip` grande
    // demais para um inteiro de 64 bits e o Prisma estouraria — banner de erro
    // por URL digitada. Com 200 por página, 100 mil páginas cobrem 20 milhões
    // de clínicas.
    page: Number.isFinite(pagina) && pagina >= 1 ? Math.min(pagina, MAX_PAGE) : 1,
  };
}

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
 * Estado a partir da URL do NAVEGADOR, lido no instante da chamada.
 *
 * Use dentro de handlers, nunca no corpo do render (não existe no servidor).
 */
export function estadoDaUrlAgora(): ClientsListState {
  return nav.estadoDaUrlAgora();
}

/* ── Navegação em voo ──────────────────────────────────────────────────── */

/**
 * A intenção de navegação em voo desta lista.
 *
 * O mecanismo (as três guardas, o TTL, o listener de `popstate` e a razão de
 * cada um) mora em `lib/navegacao-em-voo.ts` — ele saiu daqui quando a tela de
 * avisos passou a precisar do mesmo comportamento, e um SEGUNDO mecanismo com a
 * mesma intenção é como as duas telas divergiriam no detalhe que ninguém testa.
 *
 * O que fica aqui é só o que é DESTA lista: como ler a URL dela e como montar
 * o href dela. As funções exportadas abaixo mantêm os nomes originais porque
 * são a superfície que os controles e os testes de regressão conhecem.
 */
const nav = criarNavegacaoEmVoo<ClientsListState>({
  parse: parseClientsState,
  build: buildClientsHref,
});

/**
 * Estado que os controles devem usar para montar o PRÓXIMO destino: o que está
 * em voo, se houver, senão o da URL. Sempre no cliente, sempre em handler.
 */
export function estadoAtualDaLista(): ClientsListState {
  return nav.estadoAtual();
}

/**
 * Registra a intenção e devolve o href. Todo controle da lista navega por
 * aqui — é o que faz o próximo controle enxergar a escolha do anterior antes
 * de o servidor responder.
 */
export function proximoHref(patch: Partial<ClientsListState>): string {
  return nav.proximoHref(patch);
}

/**
 * Reavalia a intenção pendente. Chame quando a URL mudar: é o que consome a
 * intenção no commit, em vez de esperar o próximo controle tropeçar nela.
 */
export function sincronizarNavegacaoPendente(): void {
  nav.sincronizar();
}

/**
 * Zera a intenção. Chamada ao MONTAR a lista — uma visita nova à tela nunca
 * herda o que ficou pendurado da visita anterior — e pelos testes entre casos.
 */
export function limparNavegacaoPendente(): void {
  nav.limpar();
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
