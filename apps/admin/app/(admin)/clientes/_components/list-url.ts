import {
  ClientSortBySchema,
  SortDirectionSchema,
  SubscriptionStatusSchema,
  type ClientSortBy,
  type SortDirection,
  type SubscriptionStatus,
} from "@repo/contracts";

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
    search: (primeiro("q") ?? "").slice(0, MAX_SEARCH),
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
  const params = new URLSearchParams(window.location.search);
  return parseClientsState((chave) => params.get(chave));
}

/* ── Navegação em voo ──────────────────────────────────────────────────── */

/**
 * A ÚLTIMA intenção de navegação, enquanto ela ainda não commitou.
 *
 * Por que isto existe: no Next 16 o `push`/`replace` roda dentro de um
 * `startTransition`, e quem escreve em `window.history` é um
 * `useInsertionEffect` que só dispara no COMMIT da transição
 * (`app-router.js`, `HistoryUpdater`). Entre disparar e commitar existe o
 * round-trip inteiro do servidor — piso medido de ~255ms nesta tela, sendo
 * 149ms só o INSERT de auditoria.
 *
 * Nessa janela, `window.location` ainda é a URL ANTIGA. Quem montar um destino
 * a partir dela descarta o que o usuário acabou de pedir — e o caso que o gate
 * provou não é sequer uma corrida: digitar, sair do campo (o blur despacha a
 * busca) e clicar no cabeçalho de ordenação perde o termo SEMPRE, porque os
 * ~100ms entre `mousedown` e `click` cabem inteiros dentro do round-trip.
 *
 * `origemUrl` é o que torna isto seguro: se a URL do navegador ainda é aquela
 * de onde a navegação partiu, ela está em voo e o pendente vale. Se mudou —
 * porque commitou, ou porque o usuário usou voltar/avançar — o pendente virou
 * passado e é descartado.
 */
type NavegacaoPendente = {
  /** URL de onde a navegação partiu. */
  origemUrl: string;
  /** URL que ela pediu — chegar nela significa que commitou. */
  destinoUrl: string;
  state: ClientsListState;
  criadoEm: number;
};

let pendente: NavegacaoPendente | null = null;

/**
 * Teto de vida da intenção — e ele é BACKSTOP, não a guarda principal.
 *
 * Começou em 1,5s, calibrado contra o piso medido do round-trip (~255ms). O
 * gate mostrou que piso não diz nada sobre cauda: este painel roda contra um
 * Neon que suspende conexão por inatividade, e cada leitura carrega um INSERT
 * de auditoria (149ms medidos). A primeira busca da sessão — conexão fria,
 * função fria — é a candidata natural a passar de 1,5s, e é a primeira coisa
 * que alguém faz ao abrir a tela. Com o teto curto, o termo digitado era
 * descartado exatamente quando a tela demorava, que é quando a pessoa mais
 * mexe em outro controle.
 *
 * Dez segundos porque quem realmente descarta a intenção são as outras duas
 * guardas — consumo no destino e `popstate` —, e as duas agora rodam a partir
 * de QUALQUER controle da lista montado (`useSincronizaListaUrl`). O teto só
 * existe para o caso em que nenhuma delas viu nada acontecer, e aí é melhor
 * ele ser largo o bastante para não atropelar uma navegação lenta legítima.
 */
const TTL_MS = 10_000;

function urlAtual(): string {
  return `${window.location.pathname}${window.location.search}`;
}

/**
 * Voltar/avançar do navegador mata a intenção na hora.
 *
 * Sem isto, a guarda por URL não distingue "ainda não commitou" de "voltei
 * para cá" — as duas situações têm o mesmo texto de URL. O listener é global e
 * instalado uma vez; não depende de componente montado nem de re-render, que
 * era a fragilidade das outras duas defesas.
 */
let observadorInstalado = false;

function instalarObservadorDeHistorico(): void {
  if (observadorInstalado || typeof window === "undefined") return;
  observadorInstalado = true;
  window.addEventListener("popstate", () => {
    pendente = null;
  });
}

/**
 * A intenção ainda está em voo?
 *
 * Comparar só `origemUrl === urlAtual()` NÃO basta, e essa foi a falha que o
 * gate provou: texto de URL não é identidade de navegação. Sem consumir a
 * intenção no commit, ela vira imortal — ordenar, voltar para a lista pelo
 * menu ou pelo detalhe, e a ordenação abandonada ressuscitava sozinha num
 * `replace`, sem nem criar entrada no histórico para desfazer.
 *
 * São três saídas, e cada uma mata um caminho:
 */
function pendenteEmVoo(): boolean {
  if (!pendente) return false;

  // 1. Expirou: nenhuma navegação real demora isto.
  if (Date.now() - pendente.criadoEm > TTL_MS) {
    pendente = null;
    return false;
  }

  const url = urlAtual();

  // 2. Chegou ao destino: a intenção cumpriu o papel e morre aqui. É o que
  //    impede a ressurreição quando o usuário volta à URL de origem depois.
  if (url === pendente.destinoUrl) {
    pendente = null;
    return false;
  }

  // 3. Saiu da origem sem ser para o destino: voltar/avançar, outra rota,
  //    redirect. A intenção não vale para um recorte que não é o dela.
  if (url !== pendente.origemUrl) {
    pendente = null;
    return false;
  }

  return true;
}

/**
 * Estado que os controles devem usar para montar o PRÓXIMO destino: o que está
 * em voo, se houver, senão o da URL. Sempre no cliente, sempre em handler.
 */
export function estadoAtualDaLista(): ClientsListState {
  return pendenteEmVoo() && pendente ? pendente.state : estadoDaUrlAgora();
}

/**
 * Registra a intenção e devolve o href. Todo controle da lista navega por
 * aqui — é o que faz o próximo controle enxergar a escolha do anterior antes
 * de o servidor responder.
 */
export function proximoHref(patch: Partial<ClientsListState>): string {
  const state = { ...estadoAtualDaLista(), ...patch };
  const destinoUrl = buildClientsHref(state);
  instalarObservadorDeHistorico();
  pendente = { origemUrl: urlAtual(), destinoUrl, state, criadoEm: Date.now() };
  return destinoUrl;
}

/**
 * Reavalia a intenção pendente. Chame quando a URL mudar: é o que consome a
 * intenção no commit, em vez de esperar o próximo controle tropeçar nela.
 */
export function sincronizarNavegacaoPendente(): void {
  pendenteEmVoo();
}

/**
 * Zera a intenção. Chamada ao MONTAR a lista — uma visita nova à tela nunca
 * herda o que ficou pendurado da visita anterior — e pelos testes entre casos.
 */
export function limparNavegacaoPendente(): void {
  pendente = null;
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
