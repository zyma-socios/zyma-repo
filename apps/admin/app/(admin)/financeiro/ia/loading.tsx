import { Skeleton } from "@repo/ui/skeleton";

/**
 * Carregando o custo de IA: skeleton, não spinner de tela cheia.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ✅ AS ALTURAS ABAIXO FORAM MEDIDAS. Estes são os números, não estimativas.
 *
 * Bancada do gate `conserta-design-ruim` do sprint 7: dev server de pé, folha
 * COMPILADA do `apps/admin` baixada dele, marcação REAL dos componentes
 * (`test/ia-bancada.gate.test.tsx`), `getBoundingClientRect()` no navegador.
 *
 * | bloco                     | 375px   | 640px   |
 * |---------------------------|---------|---------|
 * | cabeçalho + seletor       | 133,5   | 112,5   |
 * | aviso do Deepgram         | 117,0   |  71,5   |
 * | grade de KPIs (3 cartões) | 616,4   | 486,6   |
 * |   · cartão 1 e 2          | 187,8   |    —    |
 * |   · cartão 3 (nota longa) | 208,8   |    —    |
 * | quebra, SEM o aviso       | 409,2   | 264,8   |
 * | quebra, COM o aviso       | 610,4   | 375,0   |
 * | tabela de preços          | 529,2   | 305,8   |
 *
 * ⚠️ CALIBRADO PARA **375px**, e a escolha tem razão: é a largura em que o salto
 * é maior em termos absolutos, e a página é `force-dynamic` — este estado
 * reaparece a CADA troca de mês, que é o gesto principal da tela. Em 640px os
 * blocos são mais baixos que o esqueleto, o que produz um encolhimento em vez de
 * um salto. ⛔ Não "conserte" isso com uma média: média erra nas duas pontas.
 *
 * ⚠️ A QUEBRA É CALIBRADA PELO CASO **SEM** O AVISO (409,2), que é o comum. O
 * aviso de "chamadas sem preço" só aparece quando falta preço cadastrado, e
 * dimensionar por ele deixaria a tela normal com 200px de buraco.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ `min-h-*` NUM `<div>` VAZIO É IDÊNTICO A `h-*` — e o irmão
 * `financeiro/loading.tsx` já pagou por isso.
 *
 * Sem filho, não há o que esticar: `min-height` VIRA a altura. O conserto
 * anterior daquele arquivo trocou uma coisa pela outra achando que resolvia, e o
 * gate mediu a diferença que continuava lá (−24,5 / −73,4 / −67,6 px). É por
 * isso que aqui os valores são `h-[…px]` explícitos, medidos.
 */
export default function IaLoading() {
  return (
    <div className="flex flex-col gap-6" aria-busy>
      {/* Cabeçalho: breadcrumb, título, descrição de duas linhas e o seletor. */}
      <Skeleton className="h-[134px] w-full" />

      {/* O aviso do Deepgram — ele existe em TODOS os estados desta página. */}
      <Skeleton className="h-[117px] w-full" />

      {/*
        ⚠️ A GRADE MANTÉM AS CLASSES DA `KpiGrid` DE PRODUÇÃO, e isso não é
        cosmético: é o que faz o esqueleto reflowar nos mesmos pontos que a tela
        real (1 coluna, 2 a partir de `sm`, 3 a partir de `xl`). Um bloco sólido
        com altura fixa acertaria 375px e erraria todo o resto.

        O terceiro cartão é mais alto porque a nota dele quebra numa linha a mais
        ("o laço de ferramenta conta várias por pergunta") — 208,8 contra 187,8.
      */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <Skeleton className="h-[188px] w-full" />
        <Skeleton className="h-[188px] w-full" />
        <Skeleton className="h-[209px] w-full" />
      </div>

      {/* As duas quebras (por tipo e por modelo) e a tabela de preços. */}
      <Skeleton className="h-[409px] w-full" />
      <Skeleton className="h-[409px] w-full" />
      <Skeleton className="h-[529px] w-full" />
    </div>
  );
}
