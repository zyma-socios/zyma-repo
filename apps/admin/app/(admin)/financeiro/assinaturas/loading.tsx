import { Skeleton } from "@repo/ui/skeleton";

/**
 * Carregando o consumo de assinaturas: skeleton POR REGIÃO, não spinner de
 * tela cheia — um bloco por widget (cabeçalho, grade de KPIs, tabela por
 * tenant), na MESMA ordem e com a MESMA grade responsiva da tela real, para o
 * esqueleto reflowar nos mesmos pontos (a lição do `ia/loading.tsx`).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ✅ AS ALTURAS ABAIXO FORAM MEDIDAS (30/08/2026, gate de design do sprint 5).
 *
 * Bancada `test/assinaturas-bancada.gate.test.tsx` (cenário `pagina-comum`),
 * folha COMPILADA do `apps/admin`, `getBoundingClientRect()` no navegador:
 *
 * | bloco                        | 375px   | 640px   |
 * |------------------------------|---------|---------|
 * | cabeçalho + seletor          | 224,5   | 133,5   |
 * | grade de KPIs (4 cartões)    | 869,2   | 486,6   |
 * |   · Assinaturas no período   | 229,8   | 245,8   |
 * |   · Custo estimado           | 201,8   | 245,8   |
 * |   · Faixa de preço           | 208,8   | 224,8   |
 * |   · Transferência            | 180,8   | 224,8   |
 * | card + tabela (3 clínicas)   | 636,8   | 317,8   |
 *
 * ⚠️ CALIBRADO PARA **375px**, pela mesma razão do irmão da IA: é onde o salto
 * absoluto é maior, a página é `force-dynamic` e este estado reaparece a CADA
 * troca de período. Em 640px os blocos encolhem em vez de saltar — ⛔ não
 * "conserte" com uma média: média erra nas duas pontas.
 *
 * ⚠️ O cabeçalho é mais alto que o da IA (224,5 × 133,5) porque esta tela tem
 * breadcrumb + descrição de 4 linhas + o seletor de período empilhado a 375px.
 *
 * ⚠️ A TABELA foi medida com TRÊS clínicas — o número de linhas varia com a
 * base, então este bloco é o único cuja altura é retrato de uma fixture, não
 * da tela. Três é o piso plausível de linhas com consumo; melhor errar por
 * baixo (a página cresce) do que deixar um buraco.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ `h-[…px]` explícito, nunca `min-h-*` num `<div>` vazio: sem filho não há o
 * que esticar e `min-height` vira a altura (lição do `financeiro/loading.tsx`).
 */
export default function AssinaturasLoading() {
  return (
    <div className="flex flex-col gap-6" aria-busy>
      {/* Cabeçalho: breadcrumb, título, descrição e o seletor de período. */}
      <Skeleton className="h-[225px] w-full" />

      {/* A grade de KPIs — mesmas classes da `KpiGrid columns={4}` de produção.
          As alturas individuais vêm da tabela acima: os hints têm comprimentos
          diferentes, e quatro blocos iguais anunciariam o pulo no reflow. */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Skeleton className="h-[230px] w-full" />
        <Skeleton className="h-[202px] w-full" />
        <Skeleton className="h-[209px] w-full" />
        <Skeleton className="h-[181px] w-full" />
      </div>

      {/* O detalhe por tenant (card + tabela, medido com 3 clínicas). */}
      <Skeleton className="h-[637px] w-full" />
    </div>
  );
}
