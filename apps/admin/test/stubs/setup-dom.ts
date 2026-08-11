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

/**
 * A API de PONTEIRO que o `Select` do Radix usa e o jsdom não implementa.
 *
 * O `SelectTrigger` chama `hasPointerCapture` no `pointerdown` para decidir se
 * segue o arrasto. Sem isto, abrir um select num teste estoura com
 * `target.hasPointerCapture is not a function` — e o erro aparece longe da
 * causa, dentro do react-dom, o que faz parecer bug do componente.
 *
 * Foi o que segurou `suspensao-confirmacao.test.tsx` (B88): o fluxo real da
 * tela passa pelo select de motivo, e desviar dele para o teste rodar seria
 * testar um caminho que ninguém percorre.
 *
 * Inertes, pela mesma razão do `ResizeObserver` acima: nenhum teste desta suíte
 * afirma sobre captura de ponteiro ou rolagem. `hasPointerCapture` devolve
 * `false` porque é a resposta HONESTA de um ambiente sem ponteiro de verdade —
 * `true` faria o Radix acreditar num arrasto que não existe.
 */
if (typeof Element !== "undefined") {
  const proto = Element.prototype as unknown as Record<string, unknown>;
  proto.hasPointerCapture ??= () => false;
  proto.setPointerCapture ??= () => {};
  proto.releasePointerCapture ??= () => {};
  proto.scrollIntoView ??= () => {};
}
