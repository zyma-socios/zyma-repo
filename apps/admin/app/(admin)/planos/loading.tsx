import { Skeleton } from "@repo/ui/skeleton";

/**
 * Carregando o catálogo de planos: skeleton, não spinner de tela cheia.
 *
 * Fecha a assimetria que os outros `loading.tsx` do painel apontavam pelo nome
 * ("a exceção é /planos") desde o sprint 2 — Início, Clientes, detalhe do
 * cliente, avisos e suporte já tinham o seu.
 *
 * A estrutura espelha a real (cabeçalho e os TRÊS cards de plano, cada um com o
 * bloco de preços e o de capacidades) para o layout não "pular" quando o dado
 * chega. `PlanosPage` é `force-dynamic`, então este estado aparece a cada
 * navegação até o server resolver `getPlanCatalog()`.
 *
 * ⚠️ NÃO inclui a seção de cupons (sprint 4). Ela lê o Stripe, que é uma rede
 * externa lenta e que pode estar fora — por isso tem `<Suspense>` PRÓPRIA
 * dentro da página, com o próprio skeleton. Se o esqueleto dela morasse aqui,
 * a página inteira ficaria refém da latência do Stripe, que é exatamente o que
 * o caso alternativo "o resto da página de planos continua funcionando" proíbe.
 */
export default function PlanosLoading() {
  return (
    <div className="flex flex-col gap-6" aria-busy>
      <span className="sr-only" role="status">
        Carregando planos…
      </span>

      <div className="flex flex-col gap-2">
        <Skeleton className="h-8 w-32" />
        <Skeleton className="h-4 w-[32rem] max-w-full" />
      </div>

      <div className="flex flex-col gap-6">
        {Array.from({ length: 3 }).map((_, i) => (
          <div
            key={i}
            className="flex flex-col gap-6 rounded-lg border border-border bg-surface p-6 shadow-soft"
          >
            {/* Cabeçalho do card: nome do plano + badge do id */}
            <div className="flex items-center justify-between gap-4">
              <Skeleton className="h-6 w-40" />
              <Skeleton className="h-5 w-20 rounded-full" />
            </div>

            {/* Preços: duas linhas (mensal e anual) */}
            <div className="flex flex-col gap-3">
              <Skeleton className="h-3 w-16" />
              <div className="flex flex-col divide-y divide-border rounded-md border border-border">
                {Array.from({ length: 2 }).map((__, j) => (
                  <div
                    key={j}
                    className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                  >
                    <div className="flex min-w-0 flex-col gap-2">
                      <Skeleton className="h-5 w-56 max-w-full" />
                      <Skeleton className="h-3 w-72 max-w-full" />
                    </div>
                    <Skeleton className="h-9 w-28" />
                  </div>
                ))}
              </div>
            </div>

            {/* Capacidades: quatro linhas */}
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between gap-4">
                <Skeleton className="h-3 w-24" />
                <Skeleton className="h-9 w-32" />
              </div>
              <div className="flex flex-col divide-y divide-border rounded-md border border-border">
                {Array.from({ length: 4 }).map((__, j) => (
                  <div
                    key={j}
                    className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5"
                  >
                    <Skeleton className="h-4 w-48 max-w-full" />
                    <Skeleton className="h-4 w-16" />
                  </div>
                ))}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
