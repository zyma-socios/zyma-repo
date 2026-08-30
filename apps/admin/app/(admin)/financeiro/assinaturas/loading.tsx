import { Skeleton } from "@repo/ui/skeleton";

/**
 * Carregando o consumo de assinaturas: skeleton POR REGIÃO, não spinner de
 * tela cheia — um bloco por widget (cabeçalho, grade de KPIs, tabela por
 * tenant), na MESMA ordem e com a MESMA grade responsiva da tela real, para o
 * esqueleto reflowar nos mesmos pontos (a lição do `ia/loading.tsx`).
 *
 * ⚠️ AS ALTURAS ABAIXO NÃO FORAM MEDIDAS — são aproximadas pela tabela medida
 * do irmão `/financeiro/ia` (cabeçalho 134px, cartão de KPI ~188px), que usa os
 * MESMOS componentes (`PageHeader`, `KpiCard`, `Card`+`Table`). Quando a
 * bancada do gate de design medir esta tela, os números entram aqui com a
 * tabela — não escrever "medido" antes de medir é a regra da casa.
 *
 * ☠️ `h-[…px]` explícito, nunca `min-h-*` num `<div>` vazio: sem filho não há o
 * que esticar e `min-height` vira a altura (lição do `financeiro/loading.tsx`).
 */
export default function AssinaturasLoading() {
  return (
    <div className="flex flex-col gap-6" aria-busy>
      {/* Cabeçalho: breadcrumb, título, descrição e o seletor de período. */}
      <Skeleton className="h-[134px] w-full" />

      {/* A grade de KPIs — mesmas classes da `KpiGrid columns={4}` de produção. */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Skeleton className="h-[188px] w-full" />
        <Skeleton className="h-[188px] w-full" />
        <Skeleton className="h-[188px] w-full" />
        <Skeleton className="h-[188px] w-full" />
      </div>

      {/* O detalhe por tenant (card + tabela). */}
      <Skeleton className="h-[360px] w-full" />
    </div>
  );
}
