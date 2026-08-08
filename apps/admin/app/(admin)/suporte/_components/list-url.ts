import {
  AdminSupportSortSchema,
  SupportCategorySchema,
  SupportStatusSchema,
  SUPPORT_SEARCH_MAX,
  type AdminSupportSort,
  type SupportCategory,
  type SupportStatus,
} from "@repo/contracts";
import { criarNavegacaoEmVoo, type LeitorDeParams } from "@/lib/navegacao-em-voo";

/**
 * Estado da fila de suporte — e ele mora na URL, não em React.
 *
 * Mesmo desenho das listas de clientes e de avisos, pelas mesmas razões: o back
 * do navegador funciona, o recorte é compartilhável por link e a lista (server
 * component) revalida sozinha. São três dimensões (status, categoria, busca)
 * mais a ordenação e a página, e cada controle precisa preservar as outras.
 *
 * O MECANISMO de navegação em voo é o do sprint 1, importado de
 * `lib/navegacao-em-voo.ts` — não uma terceira implementação. Ler o porquê lá
 * antes de mexer em qualquer coisa aqui: a tentação de escrever
 * `<Link href={...}>` direto é grande, e é exatamente o bug que custou três
 * rodadas de correção naquele sprint.
 */
export type SupportListState = {
  status: SupportStatus | null;
  category: SupportCategory | null;
  q: string;
  ord: AdminSupportSort;
  page: number;
};

/** A fila abre pelo mais antigo sem resposta — o que dói é o chamado esquecido. */
export const DEFAULT_ORD: AdminSupportSort = "fila";

/**
 * Teto de página. Mesma razão das outras duas listas: `?p=99999999999999`
 * viraria um `skip` grande demais para um inteiro de 64 bits e o Prisma
 * estouraria — banner de erro por URL digitada à mão.
 */
export const MAX_PAGE = 100_000;

/**
 * Lê o estado da fila de uma fonte de parâmetros — os `searchParams` do server
 * component OU o `useSearchParams()` do cliente.
 *
 * Existir para os DOIS lados não é conveniência: o cliente precisa navegar a
 * partir da URL CORRENTE, não do estado que o servidor entregou no último
 * render. Todo valor inválido cai no padrão em vez de virar erro — a URL é
 * digitada à mão, colada de link velho e adulterada por bot.
 */
export function parseSupportListState(get: LeitorDeParams): SupportListState {
  // `?q=a&q=b` chega como ARRAY. Um array atravessando o `safeParse` viraria
  // erro de validação, ou seja, banner de erro no lugar da lista.
  const primeiro = (chave: string): string | undefined => {
    const v = get(chave);
    if (v === null || v === undefined) return undefined;
    return Array.isArray(v) ? v[0] : v;
  };

  const status = SupportStatusSchema.safeParse(primeiro("status"));
  const category = SupportCategorySchema.safeParse(primeiro("cat"));
  const ord = AdminSupportSortSchema.safeParse(primeiro("ord"));
  const pagina = Number.parseInt(primeiro("p") ?? "1", 10);

  return {
    status: status.success ? status.data : null,
    category: category.success ? category.data : null,
    // Trunca em vez de recusar: um `?q=` acima do teto vem de link colado ou URL
    // editada à mão, e um banner de erro seria pior que buscar pelos primeiros
    // caracteres. O teto do schema segue valendo para a action.
    q: (primeiro("q") ?? "").slice(0, SUPPORT_SEARCH_MAX),
    ord: ord.success ? ord.data : DEFAULT_ORD,
    page: Number.isFinite(pagina) && pagina >= 1 ? Math.min(pagina, MAX_PAGE) : 1,
  };
}

/**
 * Monta o href preservando o que não mudou. Só o que difere do padrão entra na
 * querystring — `/suporte` continua sendo a URL da fila sem recorte.
 */
export function buildSupportHref(state: Partial<SupportListState>): string {
  const params = new URLSearchParams();
  if (state.status) params.set("status", state.status);
  if (state.category) params.set("cat", state.category);
  if (state.q) params.set("q", state.q);
  if (state.ord && state.ord !== DEFAULT_ORD) params.set("ord", state.ord);
  if (state.page && state.page > 1) params.set("p", String(state.page));
  const query = params.toString();
  return query ? `/suporte?${query}` : "/suporte";
}

/* ── Navegação em voo (o mecanismo do sprint 1, reusado) ───────────────── */

const nav = criarNavegacaoEmVoo<SupportListState>({
  parse: parseSupportListState,
  build: buildSupportHref,
});

/** Estado a partir da URL do NAVEGADOR, lido no instante da chamada. */
export function estadoDaUrlAgora(): SupportListState {
  return nav.estadoDaUrlAgora();
}

/** Estado incluindo o que está em voo. Use em handler, para montar o destino. */
export function estadoAtualDaLista(): SupportListState {
  return nav.estadoAtual();
}

/** Registra a intenção e devolve o href. TODO controle da lista navega por aqui. */
export function proximoHref(patch: Partial<SupportListState>): string {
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
