"use client";

import { useState } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@repo/ui/tabs";

/**
 * Separa o catálogo de planos da seção de cupons (sprint 5, pedido do dono).
 *
 * A tela empilhava as duas coisas numa página só e ficou longa demais: três
 * cards de plano com preço e capacidades, e logo abaixo uma segunda ferramenta
 * inteira — filtros, tabela, paginação e o bloco de reconciliação de órfãos. São
 * dois trabalhos diferentes ("quanto custa o plano X" e "este cupom está
 * valendo"), e nada sinalizava a fronteira entre eles.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * DUAS DECISÕES QUE NÃO SÃO ÓBVIAS
 *
 * 1. **`forceMount` nos dois painéis.** Por padrão o Radix DESMONTA o conteúdo
 *    da aba inativa — e aqui isso custaria dinheiro, não só re-render: o
 *    `CouponsOrfaos` varre a conta do Stripe ao montar, com teto de páginas e
 *    rate limit disputado com o checkout dos clientes pagantes. Desmontar e
 *    remontar a cada clique de aba dispararia uma varredura nova por clique.
 *    O sprint 4 tirou esse bloco de dentro da fronteira de `<Suspense>`
 *    exatamente para que a varredura acontecesse UMA vez por carga de página;
 *    uma aba sem `forceMount` desfaria essa decisão em silêncio.
 *
 *    Com `forceMount`, o Radix mantém o painel no DOM e aplica o atributo
 *    `hidden` — que tira o conteúdo da ordem de tabulação e da árvore de
 *    acessibilidade. Ninguém tabula para dentro de uma aba fechada.
 *
 * 2. **Estado local, não `?tab=` na URL** — ao contrário do detalhe do cliente.
 *    O motivo é concreto: `buildCouponsHref` monta um `URLSearchParams` NOVO a
 *    cada destino (`coupons-list-url.ts:173`), então um `?tab=` seria descartado
 *    a cada filtro, ordenação e clique de "Próxima" — e o operador cairia de
 *    volta no catálogo no meio do trabalho com cupons. Preservar o parâmetro
 *    exigiria mexer num módulo de URL que tem teste próprio, para resolver um
 *    problema de layout.
 *
 *    O estado local sobrevive a navegação de mesma rota (o App Router não
 *    remonta a árvore de cliente quando só os `searchParams` mudam) e ao
 *    `router.refresh()` que os editores disparam. O que ele não faz é
 *    sobreviver a F5 nem ser compartilhável — e é por isso que a aba inicial
 *    vem do SERVIDOR: se a URL já traz recorte de cupons, o link abre nos
 *    cupons.
 */
export function PlanosTabs({
  abaInicial,
  catalogo,
  cupons,
}: {
  /** `"cupons"` quando a URL já carrega recorte de cupons. */
  abaInicial: "catalogo" | "cupons";
  catalogo: React.ReactNode;
  cupons: React.ReactNode;
}) {
  const [aba, setAba] = useState<"catalogo" | "cupons">(abaInicial);

  return (
    <Tabs value={aba} onValueChange={(v) => setAba(v as "catalogo" | "cupons")}>
      <TabsList className="w-full justify-start overflow-x-auto sm:w-auto">
        <TabsTrigger value="catalogo">Catálogo</TabsTrigger>
        <TabsTrigger value="cupons">Cupons</TabsTrigger>
      </TabsList>
      <TabsContent value="catalogo" forceMount hidden={aba !== "catalogo"}>
        {catalogo}
      </TabsContent>
      <TabsContent value="cupons" forceMount hidden={aba !== "cupons"}>
        {cupons}
      </TabsContent>
    </Tabs>
  );
}
