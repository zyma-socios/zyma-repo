import * as React from "react";

/**
 * DEVOLVER O FOCO A QUEM ABRIU um diálogo aberto por ESTADO (B36 — sistêmico).
 *
 * Vale para `Dialog` E `AlertDialog`: os dois montam sobre a mesma raiz do
 * Radix, e o `DialogContentModal` compõe um `onCloseAutoFocus` que faz
 * `event.preventDefault(); context.triggerRef.current?.focus()`. Esse
 * `triggerRef` só é preenchido por um `<DialogTrigger>`/`<AlertDialogTrigger>`
 * — e quase todo diálogo do app abre por `open={estado}`, sem gatilho
 * registrado. Aí `triggerRef` é `null`, o `?.` engole silenciosamente, mas o
 * `preventDefault()` já cancelou a restauração automática do `FocusScope`: o
 * foco cai no `<body>` e quem navega por teclado ou usa leitor de tela volta ao
 * topo do documento (viola WCAG 2.4.3, Focus Order).
 *
 * A correção mora no primitivo, uma vez, cobrindo as 26+ telas afetadas:
 *
 * 1. **Captura no RENDER do conteúdo** (ver `CapturaDoGatilho`), que acontece
 *    antes de QUALQUER commit daquela abertura — inclusive antes do `autoFocus`
 *    de um campo lá dentro.
 * 2. **Restaura no `onCloseAutoFocus`**, mas deixando o caller decidir PRIMEIRO
 *    (se ele chamar `preventDefault`, respeitamos e saímos). O handler do
 *    wrapper é passado como `props.onCloseAutoFocus`, então roda antes do
 *    handler interno do Radix; ao chamar `preventDefault()` nós o neutralizamos
 *    (o `composeEventHandlers` pula o próximo quando o default já foi barrado) e
 *    assumimos o foco. Quando HÁ um `<DialogTrigger>`, o elemento ativo na
 *    abertura É o próprio gatilho — então restaurar o que foi capturado coincide
 *    com o comportamento nativo, sem regressão.
 * 3. **Só age com um alvo real**: `document.contains` evita focar um nó que já
 *    saiu do DOM (diálogo aberto a partir de um item que a ação apaga/arquiva —
 *    aí o destino certo é decisão da tela, e cair no default do Radix é o
 *    aceitável). O `<body>` também é descartado: se nada estava focado, não há a
 *    quem devolver.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * B75 — POR QUE A CAPTURA MIGROU DO `onOpenAutoFocus` PARA O RENDER
 *
 * A captura original lia o `document.activeElement` dentro do `onOpenAutoFocus`
 * (= `onMountAutoFocus` do `FocusScope`). Isso funciona enquanto ninguém dentro
 * do diálogo tiver `autoFocus` — e QUEBRA silenciosamente quando alguém tem:
 *
 *   - o `autoFocus` do React é aplicado no COMMIT, e o commit visita os filhos
 *     antes dos pais: quando o efeito de montagem do `FocusScope` (um ancestral)
 *     roda, o foco já está dentro do conteúdo;
 *   - o `FocusScope` então detecta `container.contains(document.activeElement)`
 *     e PULA o bloco inteiro — o evento `onOpenAutoFocus` nunca chega a ser
 *     disparado. Não é "capturou o elemento errado": não capturou nada;
 *   - ao fechar, o hook não tem alvo, o handler interno do Radix dá
 *     `preventDefault()` mirando um `DialogTrigger` inexistente, e o foco morre
 *     no `<body>` — exatamente o defeito que o B36 fechou.
 *
 * Não existe ponto do ciclo de vida de um ANCESTRAL que rode antes do
 * `autoFocus` de um descendente: efeitos de layout e callbacks de `ref` também
 * são de baixo para cima. O único instante garantidamente anterior a todo o
 * commit é a fase de RENDER — e é onde a captura passou a morar.
 *
 * A leitura é feita por um componente que só existe enquanto o diálogo está
 * aberto (fica dentro do `Portal`, que o Radix monta e desmonta pelo `open`).
 * É isso que dá a semântica certa a custo zero: montar = abrir, então "capturar
 * uma vez por montagem" é a mesma coisa que "capturar uma vez por abertura",
 * sem depender de o wrapper `DialogContent` remontar (ele NÃO remonta quando a
 * tela usa `open={estado}` — só o conteúdo remonta).
 */

/**
 * Guarda quem estava focado no instante em que o conteúdo do diálogo começou a
 * renderizar. Renderiza `null`: existe pela ordem em que roda, não pelo que
 * desenha.
 *
 * A leitura acontece no corpo do render de propósito (é o que dá a garantia do
 * B75, ver acima). É segura porque:
 *
 *   - grava num ref do próprio componente, não em estado externo — render
 *     descartado por render concorrente leva a escrita junto;
 *   - `jaCapturou` trava na PRIMEIRA renderização desta montagem: re-renderizar
 *     com o diálogo aberto (digitar num campo, por exemplo) não sobrescreve o
 *     gatilho com um elemento de dentro do próprio diálogo;
 *   - o foco não se move entre o render e o commit, então ler cedo devolve o
 *     mesmo elemento que o `onOpenAutoFocus` devolvia nos diálogos sem
 *     `autoFocus` — o comportamento deles não muda.
 */
function CapturaDoGatilho({
  destino,
}: {
  destino: React.RefObject<HTMLElement | null>;
}) {
  const jaCapturou = React.useRef(false);
  if (!jaCapturou.current) {
    jaCapturou.current = true;
    destino.current =
      typeof document === "undefined"
        ? null
        : (document.activeElement as HTMLElement | null);
  }
  return null;
}

export function useRestoreFocusOnClose() {
  const gatilho = React.useRef<HTMLElement | null>(null);

  const onCloseAutoFocusRestore = React.useCallback((evento: Event) => {
    if (evento.defaultPrevented) return;
    const alvo = gatilho.current;
    if (alvo && alvo !== document.body && document.contains(alvo)) {
      evento.preventDefault();
      alvo.focus();
    }
  }, []);

  return {
    /**
     * Renderize DENTRO do conteúdo do diálogo (o que o Radix monta só quando
     * `open`). Fora dali a captura acontece cedo demais — na montagem da tela,
     * com o diálogo ainda fechado — e o gatilho guardado é lixo.
     */
    capturaDoGatilho: React.createElement(CapturaDoGatilho, { destino: gatilho }),
    onCloseAutoFocusRestore,
  };
}
