import { criarNavegacaoEmVoo, type LeitorDeParams } from "@/lib/navegacao-em-voo";

/**
 * Estado da seção de cupons na URL — e a diferença que importa: PAGINAÇÃO POR
 * CURSOR, não por número de página.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * POR QUE UMA TRILHA DE CURSORES, E NÃO UM `?p=3`
 *
 * O Stripe pagina por `starting_after` (ver `listStripeCoupons`), e a nossa
 * action expõe exatamente isso: `{ cursor }` entra, `{ hasMore, nextCursor }`
 * sai. Não existe "quantas páginas há" nem "pule para a terceira" — a única
 * pergunta que a API responde é "o que vem DEPOIS deste item".
 *
 * Duas saídas erradas foram descartadas:
 *
 *   1. Simular offset (`?p=3` → pedir 3 páginas em sequência) reintroduz o
 *      número de página mentindo: some com o barateamento do cursor, faz 3
 *      requests para mostrar 1 página e ainda quebra quando alguém cria um
 *      cupom no meio da navegação.
 *   2. Guardar só o cursor CORRENTE (`?cc=promo_x`) tira o "anterior": a action
 *      não aceita `ending_before`, então voltar seria impossível — sobraria o
 *      botão do navegador, que ninguém encontra dentro de uma seção.
 *
 * A trilha resolve as duas: `?cc=a,b,c` é o CAMINHO percorrido. Avançar
 * empilha o `nextCursor`; voltar desempilha. O cursor em vigor é o último
 * elemento, e `trilha.length + 1` é a posição — um RÓTULO ("Página 3"), nunca
 * um destino: não há href para uma página que a trilha não visitou.
 *
 * Efeito colateral bom: a URL continua compartilhável e o back do navegador
 * continua funcionando, que é a razão de todo o estado das listas do painel
 * morar na URL.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * ⚠️ FILTRO E ORDENAÇÃO VALEM PARA A PÁGINA CARREGADA
 *
 * A action não filtra nem ordena — `promotionCodes.list` do Stripe não aceita
 * nem uma coisa nem outra sobre estes campos. Filtrar "no servidor" exigiria
 * varrer a conta inteira a cada troca de seletor (o que a reconciliação faz, com
 * teto de 25 páginas e rate limit próprio, justamente porque é caro).
 *
 * Então os dois recortes acontecem sobre as ~20 linhas da página corrente, e a
 * TELA DIZ ISSO em vez de deixar a pessoa concluir que "1 cupom ativo" é o total
 * da conta. Silenciar seria a mesma mentira que `varreduraCompleta: false`
 * existe para não contar na reconciliação.
 *
 * O prefixo `c` em todos os parâmetros (`cest`, `cval`, `cord`, `cc`) é porque
 * eles dividem a querystring com o resto de `/planos` — a seção é hóspede de
 * uma rota que não é dela (a SPEC crava: "nova seção, não nova rota").
 */

/* ── Domínios ─────────────────────────────────────────────────────────────── */

export type CouponEstadoFiltro = "todos" | "ativos" | "inativos";
export type CouponValidadeFiltro = "todas" | "vigentes" | "expirados" | "sem-prazo";
export type CouponsOrd = "recentes" | "codigo" | "resgates" | "validade";

export const COUPON_ESTADO_LABEL: Record<CouponEstadoFiltro, string> = {
  todos: "Todos os estados",
  ativos: "Só os ativos",
  inativos: "Só os desativados",
};

export const COUPON_VALIDADE_LABEL: Record<CouponValidadeFiltro, string> = {
  todas: "Qualquer validade",
  vigentes: "Ainda no prazo",
  expirados: "Prazo vencido",
  "sem-prazo": "Sem prazo",
};

/**
 * `recentes` é o padrão porque é a ORDEM QUE O STRIPE JÁ DEVOLVE (mais novo
 * primeiro). Escolher outro padrão obrigaria a reordenar toda página sem
 * ganho — e faria a primeira linha da tela não ser o cupom recém-criado, que é
 * exatamente o que a pessoa acabou de fazer e quer conferir.
 */
export const DEFAULT_ORD: CouponsOrd = "recentes";

export const COUPON_ORD_LABEL: Record<CouponsOrd, string> = {
  recentes: "Mais recentes (ordem do Stripe)",
  codigo: "Código (A–Z)",
  resgates: "Mais resgatados",
  validade: "Vence antes",
};

const ESTADOS: readonly CouponEstadoFiltro[] = ["todos", "ativos", "inativos"];
const VALIDADES: readonly CouponValidadeFiltro[] = [
  "todas",
  "vigentes",
  "expirados",
  "sem-prazo",
];
const ORDS: readonly CouponsOrd[] = ["recentes", "codigo", "resgates", "validade"];

/**
 * Teto da trilha. Não é limite de navegação real (100 páginas × 20 = 2.000
 * cupons); é limite de URL adulterada — `?cc=` com dez mil segmentos viraria uma
 * querystring que servidor nenhum aceita, e o desfecho seria erro de request em
 * vez de lista.
 */
export const MAX_TRILHA = 100;

/**
 * Forma de um id de cursor do Stripe (`promo_1AbC...`). Serve de saneamento: o
 * valor vai direto para `starting_after`, e um segmento com vírgula quebraria a
 * própria serialização da trilha.
 */
const CURSOR_RE = /^[A-Za-z0-9_]{1,255}$/;

export type CouponsListState = {
  estado: CouponEstadoFiltro;
  validade: CouponValidadeFiltro;
  ord: CouponsOrd;
  /** Cursores JÁ percorridos. Vazio = primeira página. O último está em vigor. */
  trilha: string[];
};

export const ESTADO_INICIAL: CouponsListState = {
  estado: "todos",
  validade: "todas",
  ord: DEFAULT_ORD,
  trilha: [],
};

/**
 * Lê o estado da seção de uma fonte de parâmetros — os `searchParams` do server
 * component OU o `useSearchParams()` do cliente.
 *
 * Todo valor inválido cai no padrão em vez de virar erro: a URL é digitada à
 * mão, colada de link velho e adulterada. Um `?cord=inexistente` reordena a
 * lista; nunca derruba a página de planos inteira.
 */
export function parseCouponsListState(get: LeitorDeParams): CouponsListState {
  // `?cest=a&cest=b` chega como ARRAY — o primeiro vale, o resto é ruído.
  const primeiro = (chave: string): string | undefined => {
    const v = get(chave);
    if (v === null || v === undefined) return undefined;
    return Array.isArray(v) ? v[0] : v;
  };

  const estado = primeiro("cest");
  const validade = primeiro("cval");
  const ord = primeiro("cord");

  const trilha = (primeiro("cc") ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter((s) => CURSOR_RE.test(s))
    .slice(0, MAX_TRILHA);

  return {
    estado: ESTADOS.includes(estado as CouponEstadoFiltro)
      ? (estado as CouponEstadoFiltro)
      : "todos",
    validade: VALIDADES.includes(validade as CouponValidadeFiltro)
      ? (validade as CouponValidadeFiltro)
      : "todas",
    ord: ORDS.includes(ord as CouponsOrd) ? (ord as CouponsOrd) : DEFAULT_ORD,
    trilha,
  };
}

/** O cursor em vigor: o último da trilha, ou `null` na primeira página. */
export function cursorEmVigor(state: CouponsListState): string | null {
  return state.trilha.length > 0 ? (state.trilha[state.trilha.length - 1] ?? null) : null;
}

/**
 * Monta o href preservando o que não mudou. Só o que difere do padrão entra na
 * querystring — `/planos` continua sendo a URL da página sem recorte de cupom.
 */
export function buildCouponsHref(state: Partial<CouponsListState>): string {
  const params = new URLSearchParams();
  if (state.estado && state.estado !== "todos") params.set("cest", state.estado);
  if (state.validade && state.validade !== "todas") params.set("cval", state.validade);
  if (state.ord && state.ord !== DEFAULT_ORD) params.set("cord", state.ord);
  if (state.trilha && state.trilha.length > 0) params.set("cc", state.trilha.join(","));
  const query = params.toString();
  return query ? `/planos?${query}` : "/planos";
}

/* ── Navegação em voo (o mecanismo do sprint 1, reusado) ──────────────────── */

const nav = criarNavegacaoEmVoo<CouponsListState>({
  parse: parseCouponsListState,
  build: buildCouponsHref,
});

/** Estado a partir da URL do NAVEGADOR, lido no instante da chamada. */
export function estadoDaUrlAgora(): CouponsListState {
  return nav.estadoDaUrlAgora();
}

/** Estado incluindo o que está em voo. Use em handler, para montar o destino. */
export function estadoAtualDosCupons(): CouponsListState {
  return nav.estadoAtual();
}

/**
 * Registra a intenção e devolve o href. TODO controle da seção navega por aqui.
 *
 * Aqui a guarda vale ainda mais que nas outras listas: a seção espera o Stripe
 * (rede externa, medida em segundos, não em milissegundos), então a janela entre
 * clicar num seletor e a URL commitar é LARGA. Montar o próximo destino a partir
 * de `window.location` nessa janela descartaria o filtro que a pessoa acabou de
 * escolher — e, no caso da trilha, mandaria um cursor errado para o Stripe.
 */
export function proximoHref(patch: Partial<CouponsListState>): string {
  return nav.proximoHref(patch);
}

/** Reavalia a intenção pendente — consome no commit. */
export function sincronizarNavegacaoPendente(): void {
  nav.sincronizar();
}

/** Zera a intenção. Usado pelos testes entre casos. */
export function limparNavegacaoPendente(): void {
  nav.limpar();
}

/**
 * Trocar filtro ou ordenação VOLTA PARA A PRIMEIRA PÁGINA — a trilha é zerada.
 *
 * Não é simetria com o `page: 1` das outras listas: é correção. Um cursor é a
 * posição de um item DENTRO de um recorte; carregá-lo para outro recorte pede ao
 * Stripe "o que vem depois de um item que talvez não esteja mais nesta lista", e
 * a resposta é uma página que não corresponde a nada que a pessoa pediu.
 */
export function hrefDoRecorte(patch: Partial<CouponsListState>): string {
  return proximoHref({ ...patch, trilha: [] });
}
