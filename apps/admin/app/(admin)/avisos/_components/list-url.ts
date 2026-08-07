import {
  AnnouncementKindSchema,
  AnnouncementSortSchema,
  AnnouncementStateSchema,
  ANNOUNCEMENT_SEARCH_MAX,
  type AnnouncementKind,
  type AnnouncementSort,
  type AnnouncementState,
} from "@repo/contracts";
import { criarNavegacaoEmVoo, type LeitorDeParams } from "@/lib/navegacao-em-voo";

/**
 * Estado da lista de avisos — e ele mora na URL, não em React.
 *
 * Mesmo desenho da lista de clientes, pelas mesmas razões: o back do navegador
 * funciona, o recorte é compartilhável por link e a lista (server component)
 * revalida sozinha. São quatro dimensões (estado, tipo, busca, ordenação) mais a
 * página, e cada controle precisa preservar as outras.
 *
 * O MECANISMO de navegação em voo é o do sprint 1, importado de
 * `lib/navegacao-em-voo.ts` — não uma segunda implementação. Ler o porquê lá
 * antes de mexer em qualquer coisa aqui: a tentação de escrever
 * `<Link href={...}>` direto é grande, e é exatamente o bug que custou três
 * rodadas de correção naquele sprint.
 */
export type AnnouncementsListState = {
  state: AnnouncementState | null;
  kind: AnnouncementKind | null;
  q: string;
  ord: AnnouncementSort;
  page: number;
};

export const DEFAULT_ORD: AnnouncementSort = "recentes";

/**
 * Teto de página. Mesma razão do teto da lista de clientes: `?p=99999999999999`
 * viraria um `skip` grande demais para um inteiro de 64 bits e o Prisma
 * estouraria — banner de erro por URL digitada à mão.
 */
export const MAX_PAGE = 100_000;

/**
 * Lê o estado da lista de uma fonte de parâmetros — os `searchParams` do server
 * component OU o `useSearchParams()` do cliente.
 *
 * Existir para os DOIS lados não é conveniência: o cliente precisa navegar a
 * partir da URL CORRENTE, não do estado que o servidor entregou no último
 * render. Todo valor inválido cai no padrão em vez de virar erro — a URL é
 * digitada à mão, colada de link velho e adulterada por bot.
 */
export function parseAnnouncementsState(get: LeitorDeParams): AnnouncementsListState {
  // `?q=a&q=b` chega como ARRAY. Um array atravessando o `safeParse` viraria
  // erro de validação, ou seja, banner de erro no lugar da lista.
  const primeiro = (chave: string): string | undefined => {
    const v = get(chave);
    if (v === null || v === undefined) return undefined;
    return Array.isArray(v) ? v[0] : v;
  };

  const state = AnnouncementStateSchema.safeParse(primeiro("estado"));
  const kind = AnnouncementKindSchema.safeParse(primeiro("tipo"));
  const ord = AnnouncementSortSchema.safeParse(primeiro("ord"));
  const pagina = Number.parseInt(primeiro("p") ?? "1", 10);

  return {
    state: state.success ? state.data : null,
    kind: kind.success ? kind.data : null,
    // Trunca em vez de recusar: um `?q=` acima do teto vem de link colado ou URL
    // editada à mão, e um banner de erro seria pior que buscar pelos primeiros
    // caracteres. O teto do schema segue valendo para a action.
    q: (primeiro("q") ?? "").slice(0, ANNOUNCEMENT_SEARCH_MAX),
    ord: ord.success ? ord.data : DEFAULT_ORD,
    page: Number.isFinite(pagina) && pagina >= 1 ? Math.min(pagina, MAX_PAGE) : 1,
  };
}

/**
 * Monta o href preservando o que não mudou. Só o que difere do padrão entra na
 * querystring — `/avisos` continua sendo a URL da lista sem recorte.
 */
export function buildAnnouncementsHref(state: Partial<AnnouncementsListState>): string {
  const params = new URLSearchParams();
  if (state.state) params.set("estado", state.state);
  if (state.kind) params.set("tipo", state.kind);
  if (state.q) params.set("q", state.q);
  if (state.ord && state.ord !== DEFAULT_ORD) params.set("ord", state.ord);
  if (state.page && state.page > 1) params.set("p", String(state.page));
  const query = params.toString();
  return query ? `/avisos?${query}` : "/avisos";
}

/* ── Navegação em voo (o mecanismo do sprint 1, reusado) ───────────────── */

const nav = criarNavegacaoEmVoo<AnnouncementsListState>({
  parse: parseAnnouncementsState,
  build: buildAnnouncementsHref,
});

/** Estado a partir da URL do NAVEGADOR, lido no instante da chamada. */
export function estadoDaUrlAgora(): AnnouncementsListState {
  return nav.estadoDaUrlAgora();
}

/** Estado incluindo o que está em voo. Use em handler, para montar o destino. */
export function estadoAtualDaLista(): AnnouncementsListState {
  return nav.estadoAtual();
}

/** Registra a intenção e devolve o href. TODO controle da lista navega por aqui. */
export function proximoHref(patch: Partial<AnnouncementsListState>): string {
  return nav.proximoHref(patch);
}

/** Reavalia a intenção pendente — consome no commit. */
export function sincronizarNavegacaoPendente(): void {
  nav.sincronizar();
}

/** Zera a intenção. Ao MONTAR a lista, e pelos testes entre casos. */
export function limparNavegacaoPendente(): void {
  nav.limpar();
}
