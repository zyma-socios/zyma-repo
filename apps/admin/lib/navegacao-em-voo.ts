/**
 * NAVEGAÇÃO EM VOO — o mecanismo que o sprint 1 pagou caro para acertar, agora
 * servindo mais de uma lista.
 *
 * Nasceu em `clientes/_components/list-url.ts` e saiu de lá quando a tela de
 * avisos passou a precisar da mesma coisa. A extração é o ponto: escrever um
 * SEGUNDO mecanismo com a mesma intenção é como as duas telas começariam a
 * divergir no detalhe que ninguém testa.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * O PROBLEMA
 *
 * No Next 16 o `push`/`replace` roda dentro de um `startTransition`, e quem
 * escreve em `window.history` é um `useInsertionEffect` que só dispara no
 * COMMIT da transição (`app-router.js`, `HistoryUpdater`). Entre disparar e
 * commitar existe o round-trip inteiro do servidor — piso medido de ~255ms no
 * painel, sendo 149ms só o INSERT de auditoria.
 *
 * Nessa janela, `window.location` ainda é a URL ANTIGA. Quem montar um destino
 * a partir dela descarta o que o usuário acabou de pedir. E o caso que o gate
 * do sprint 1 provou nem é corrida: digitar, sair do campo (o blur despacha a
 * busca) e clicar no cabeçalho de ordenação perde o termo SEMPRE, porque os
 * ~100ms entre `mousedown` e `click` cabem inteiros dentro do round-trip.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * A SOLUÇÃO, E POR QUE SÃO TRÊS GUARDAS
 *
 * A última intenção de navegação fica registrada aqui até commitar, e cada
 * controle monta o próximo destino a partir dela. As três guardas fecham
 * caminhos que as outras não alcançam — a primeira versão tinha só a de URL de
 * origem, e a intenção virava IMORTAL: ordenar, voltar à lista pelo menu, e a
 * ordenação abandonada ressuscitava sozinha num `replace`, sem nem criar
 * entrada no histórico para desfazer.
 *
 *   1. consumo no destino  — chegou onde pediu: a intenção cumpriu o papel;
 *   2. listener de popstate — voltar/avançar mata na hora (texto de URL não é
 *      identidade de navegação: "ainda não commitou" e "voltei para cá" têm o
 *      mesmo texto);
 *   3. TTL de 10s          — backstop, para o caso de nenhuma das duas ver nada.
 *
 * Cada lista chama `criarNavegacaoEmVoo` uma vez e ganha o seu próprio estado —
 * a intenção da tela de clientes não pode contaminar a de avisos.
 */

/** Fonte de parâmetros: os `searchParams` do servidor ou o `useSearchParams`. */
export type LeitorDeParams = (chave: string) => string | string[] | undefined | null;

export interface NavegacaoEmVoo<S> {
  /** Estado a partir da URL do NAVEGADOR, lido no instante da chamada. */
  estadoDaUrlAgora(): S;
  /** Estado incluindo o que está em voo. Use para montar o PRÓXIMO destino. */
  estadoAtual(): S;
  /** Registra a intenção e devolve o href. Todo controle navega por aqui. */
  proximoHref(patch: Partial<S>): string;
  /** Reavalia a intenção. Chame quando a URL mudar (`useSincroniza*`). */
  sincronizar(): void;
  /** Zera a intenção. Ao MONTAR a lista, e pelos testes entre casos. */
  limpar(): void;
}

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
 * guardas, e as duas rodam a partir de QUALQUER controle da lista montado. O
 * teto só existe para o caso em que nenhuma delas viu nada acontecer — e aí é
 * melhor ser largo o bastante para não atropelar uma navegação lenta legítima.
 */
const TTL_MS = 10_000;

function urlAtual(): string {
  return `${window.location.pathname}${window.location.search}`;
}

export function criarNavegacaoEmVoo<S>(opts: {
  /** Lê o estado de uma fonte de parâmetros. Valor inválido cai no padrão. */
  parse: (get: LeitorDeParams) => S;
  /** Monta o href a partir do estado. Só o que difere do padrão entra na query. */
  build: (state: S) => string;
}): NavegacaoEmVoo<S> {
  type Pendente = {
    /** URL de onde a navegação partiu. */
    origemUrl: string;
    /** URL que ela pediu — chegar nela significa que commitou. */
    destinoUrl: string;
    state: S;
    criadoEm: number;
  };

  let pendente: Pendente | null = null;
  let observadorInstalado = false;

  /**
   * Voltar/avançar do navegador mata a intenção na hora. O listener é global e
   * instalado uma vez; não depende de componente montado nem de re-render, que
   * era a fragilidade das outras duas defesas.
   */
  function instalarObservadorDeHistorico(): void {
    if (observadorInstalado || typeof window === "undefined") return;
    observadorInstalado = true;
    window.addEventListener("popstate", () => {
      pendente = null;
    });
  }

  /** A intenção ainda está em voo? São três saídas, e cada uma mata um caminho. */
  function emVoo(): boolean {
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

  function estadoDaUrlAgora(): S {
    const params = new URLSearchParams(window.location.search);
    return opts.parse((chave) => params.get(chave));
  }

  function estadoAtual(): S {
    return emVoo() && pendente ? pendente.state : estadoDaUrlAgora();
  }

  return {
    estadoDaUrlAgora,
    estadoAtual,
    proximoHref(patch) {
      const state = { ...estadoAtual(), ...patch };
      const destinoUrl = opts.build(state);
      instalarObservadorDeHistorico();
      pendente = { origemUrl: urlAtual(), destinoUrl, state, criadoEm: Date.now() };
      return destinoUrl;
    },
    sincronizar() {
      emVoo();
    },
    limpar() {
      pendente = null;
    },
  };
}
