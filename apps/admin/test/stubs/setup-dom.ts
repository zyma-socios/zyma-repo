/**
 * O que o jsdom não tem e o Radix precisa.
 *
 * `ResizeObserver` não existe no jsdom, e o `@radix-ui/react-use-size` — que o
 * `Checkbox` e outros primitivos usam para medir o indicador — o chama no
 * layout effect. Sem este stub, montar qualquer componente que carregue um
 * Checkbox estoura com `ResizeObserver is not defined` ANTES de o teste chegar
 * a afirmar coisa alguma.
 *
 * É um stub inerte de propósito: ele não mede nada e nunca dispara o callback.
 * Nenhum teste desta suíte afirma sobre TAMANHO — o que se testa é
 * comportamento (o que a action recebeu, o que sobrou no campo depois do erro),
 * e um observer que reportasse zeros falsos seria pior que um que não reporta.
 * O dia em que um teste precisar de medida real, ele precisa de um observer de
 * verdade, não deste.
 */
class ResizeObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

if (!("ResizeObserver" in globalThis)) {
  (globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver = ResizeObserverStub;
}
