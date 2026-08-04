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
 * 1. **Captura no `onOpenAutoFocus`** (= `onMountAutoFocus` do `FocusScope`),
 *    que dispara ANTES de o foco entrar no conteúdo — nesse instante
 *    `document.activeElement` ainda é quem abriu. Capturar num `useEffect` do
 *    wrapper seria tarde demais: o efeito do `FocusScope` (componente-filho)
 *    roda primeiro e o foco já teria migrado para dentro do diálogo.
 * 2. **Restaura no `onCloseAutoFocus`**, mas deixando o caller decidir PRIMEIRO
 *    (se ele chamar `preventDefault`, respeitamos e saímos). O handler do
 *    wrapper é passado como `props.onCloseAutoFocus`, então roda antes do
 *    handler interno do Radix; ao chamar `preventDefault()` nós o neutralizamos
 *    (o `composeEventHandlers` pula o próximo quando o default já foi barrado) e
 *    assumimos o foco. Quando HÁ um `<DialogTrigger>`, o elemento ativo na
 *    montagem É o próprio gatilho — então restaurar o `activeElement` coincide
 *    com o comportamento nativo, sem regressão.
 * 3. **Só age com um alvo real**: `document.contains` evita focar um nó que já
 *    saiu do DOM (diálogo aberto a partir de um item que a ação apaga/arquiva —
 *    aí o destino certo é decisão da tela, e cair no default do Radix é o
 *    aceitável). O `<body>` também é descartado: se nada estava focado, não há a
 *    quem devolver.
 */
export function useRestoreFocusOnClose() {
  const gatilho = React.useRef<HTMLElement | null>(null);

  const onOpenAutoFocusCapture = React.useCallback(() => {
    gatilho.current = document.activeElement as HTMLElement | null;
  }, []);

  const onCloseAutoFocusRestore = React.useCallback((evento: Event) => {
    if (evento.defaultPrevented) return;
    const alvo = gatilho.current;
    if (alvo && alvo !== document.body && document.contains(alvo)) {
      evento.preventDefault();
      alvo.focus();
    }
  }, []);

  return { onOpenAutoFocusCapture, onCloseAutoFocusRestore };
}
