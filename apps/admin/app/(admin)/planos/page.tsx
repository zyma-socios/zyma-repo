import { Suspense } from "react";
import { CircleAlert } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@repo/ui/alert";
import { Badge } from "@repo/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@repo/ui/card";
import { ENTITLEMENTS, formatBRL, type BillingInterval } from "@repo/contracts";
import { getPlanCatalog, type PlanCatalogData } from "@/lib/actions/plans";
import { getStripeMode } from "@/lib/stripe-admin";
import { PageHeader } from "../_components/page-header";
import { RetryButton } from "./_components/retry-button";
import { PlanPriceEditor } from "./_components/plan-price-editor";
import { PlanEntitlementEditor } from "./_components/plan-entitlement-editor";
import {
  CouponsSection,
  CouponsSectionSkeleton,
} from "./_components/coupons-section";
import { parseCouponsListState } from "./_components/coupons-list-url";
import { CouponsAnuncio } from "./_components/coupons-anuncio";
import { CouponsOrfaos } from "./_components/coupons-orfaos";
import { PlanosTabs } from "./_components/planos-tabs";

/**
 * Tela de planos (US7, Feature 6.5) — e, desde o sprint 4, a casa da seção de
 * CUPONS (Feature 4.2).
 *
 * Server component: chama `getPlanCatalog()` e renderiza os 3 planos com preço
 * atual (de `PlanPricing active`, ou fallback do `PLANS` hardcoded — D9),
 * capacidades e a referência do Stripe (`priceId`/`lookupKey`). A edição vive em
 * client components isolados (preço e capacidade), no mesmo molde do editor de
 * exceção do detalhe do cliente.
 *
 * A leitura é auditada (`plans.viewed`, US4/G2) dentro da ação/camada de dados —
 * a tela não audita. `dynamic = "force-dynamic"`: preço e sincronização mudam,
 * nunca servir cache.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * OS CUPONS SÃO SEÇÃO, NÃO ROTA — E TÊM `<Suspense>` PRÓPRIA
 *
 * "Nova seção, não nova rota", como o dono pediu e a SPEC crava. E ela entra
 * atrás de uma fronteira de suspense própria porque lê o STRIPE: rede externa,
 * lenta, que pode estar fora. O `await getPlanCatalog()` acima fala com o nosso
 * banco e não espera por ela; um timeout do Stripe vira erro DENTRO da seção,
 * com o catálogo de planos inteiro funcionando acima — que é literalmente o caso
 * alternativo da 4.2.
 *
 * É pelo mesmo motivo que o `loading.tsx` desta rota NÃO desenha o esqueleto dos
 * cupons: o dele é o estado da página, o dos cupons é `CouponsSectionSkeleton`.
 */
export const dynamic = "force-dynamic";
export const metadata = { title: "Planos" };

const INTERVAL_LABEL: Record<BillingInterval, string> = {
  month: "Mensal",
  year: "Anual",
};

export default async function PlanosPage({
  searchParams,
}: {
  // Assinatura aberta de propósito, como em `suporte/page.tsx`: quem conhece as
  // chaves é o parser, e listá-las aqui só duplicaria a lista num segundo lugar.
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  // O MESMO parser que os controles do cliente usam. Dois lugares lendo a URL
  // com regras próprias é como o filtro e a paginação começam a discordar.
  const cupons = parseCouponsListState((chave) => params[chave]);

  const result = await getPlanCatalog();

  /*
   * A aba inicial vem do SERVIDOR: link com recorte de cupons abre nos cupons.
   * `trilha` (a pilha de cursores da paginação) conta — é o parâmetro que
   * sobrevive a um "Próxima" sem filtro nenhum.
   */
  const temRecorteDeCupons =
    cupons.estado !== "todos" ||
    cupons.validade !== "todas" ||
    cupons.trilha.length > 0;

  return (
    <div className="flex flex-col gap-6">
      {/*
        Sem contagem no cabeçalho, e é decisão, não esquecimento.

        As outras três listagens do painel mostram o total do recorte. Aqui o
        total NÃO EXISTE para ser mostrado: a lista de cupons é paginada por
        cursor sobre o Stripe, que não devolve contagem — sabê-la exigiria varrer
        a conta inteira, que é justamente o que a reconciliação faz, com teto de
        páginas e rate limit disputado com o checkout dos clientes pagantes. A
        `NotaDeRecorte` da seção já diz quantos estão visíveis e de quantos na
        página, que é a verdade disponível. Ver o caso alternativo da SPEC:
        contagem que exige leitura nova não é deste sprint.
      */}
      <PageHeader
        title="Planos"
        description="Catálogo comercial da Zyma e os cupons de desconto do Stripe. Editar o preço cria um Price novo no Stripe (ação irreversível) e sincroniza a nossa cópia — assinaturas ativas continuam no preço antigo."
      />

      <PlanosTabs
        abaInicial={temRecorteDeCupons ? "cupons" : "catalogo"}
        catalogo={
          !result.ok ? (
            <ErrorState message={result.error} />
          ) : (
            <div className="flex flex-col gap-6">
              {result.data.map((entry) => (
                <PlanCard key={entry.plan} entry={entry} />
              ))}
            </div>
          )
        }
        cupons={
          <div className="flex flex-col gap-6">
            {/*
              A região viva ENVOLVE o `<Suspense>` em vez de ser irmã dele, e a
              diferença é o que faz o desfecho ser anunciado.

              Ela continua fora da `key` (o requisito de sempre: uma região viva
              que nasce junto com o próprio texto não anuncia nada). O que mudou
              é que ela também é o PROVEDOR do canal por onde a seção publica o
              resultado — "Página 2: 12 cupons nesta página" — de dentro da
              fronteira para fora dela. Ver o docblock de `CouponsAnuncio`.

              A `key` amarra a fronteira ao recorte: sem ela, trocar de filtro ou
              de página reusaria a árvore suspensa e a tabela antiga ficaria na
              tela sem skeleton nenhum enquanto o Stripe responde — parada,
              parecendo já ter respondido. Com ela, cada recorte novo mostra o
              próprio carregando.
            */}
            <CouponsAnuncio>
              <Suspense
                key={`${cupons.estado}|${cupons.validade}|${cupons.ord}|${cupons.trilha.join(",")}`}
                fallback={<CouponsSectionSkeleton />}
              >
                <CouponsSection state={cupons} />
              </Suspense>
            </CouponsAnuncio>

            {/*
              ⚠️ A RECONCILIAÇÃO FICA FORA DA `key`, E ISSO É CUSTO, NÃO
              ARRUMAÇÃO.

              Ela morava aninhada dentro de `CouponsSection`, ou seja, dentro da
              fronteira acima. Cada clique de "Próxima", cada troca de filtro e
              cada `router.refresh()` mudava a key, remontava a árvore e
              disparava uma varredura NOVA na conta do Stripe — a mesma cota de
              rate limit que o checkout dos clientes pagantes usa, gasta para
              responder de novo uma pergunta que não mudou.

              Aqui ela é um componente de cliente em posição fixa: o React nunca
              o remonta, então a varredura acontece uma vez por carga de página.
              E ela continua APARECENDO sozinha, sem botão de "procurar" — a
              mitigação de D51 é a tela MOSTRAR o órfão.

              ⚠️ É por isto também que a aba usa `forceMount` (ver
              `planos-tabs.tsx`): aba que desmonta o painel inativo dispararia
              uma varredura nova a cada clique, desfazendo esta decisão em
              silêncio.

              ⚠️ `getStripeMode()` aqui é uma DÍVIDA DE CONTRATO, e está
              reportada. `listCoupons()` devolve `modo` na resposta;
              `listOrphanCoupons()` não — então o único jeito de o bloco saber
              para qual dashboard apontar (`/test` × produção) sem voltar para
              dentro da fronteira é a página ler o modo. É leitura de
              CONFIGURAÇÃO (derivada do prefixo da chave, sem
              rede, sem auditoria, sem rate limit), não acesso a dado. Quando `modo`
              entrar em `ListOrphanCouponsResult`, este import sai.
            */}
            <CouponsOrfaos modo={getStripeMode()} />
          </div>
        }
      />
    </div>
  );
}

function PlanCard({ entry }: { entry: PlanCatalogData[number] }) {
  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between gap-4">
        <CardTitle as="h2" className="text-h3">{entry.name}</CardTitle>
        <Badge variant="neutral" className="font-mono text-xs">
          {entry.plan}
        </Badge>
      </CardHeader>

      <CardContent className="flex flex-col gap-6">
        {/* ── Preços ────────────────────────────────────────────────────── */}
        <section className="flex flex-col gap-3">
          <h3 className="text-label text-text-2">Preço</h3>
          <div className="flex flex-col divide-y divide-border rounded-md border border-border">
            {entry.prices.map((price) => (
              <div
                key={price.interval}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
              >
                <div className="flex min-w-0 flex-col gap-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-small font-medium text-text">
                      {INTERVAL_LABEL[price.interval]}
                    </span>
                    <span className="text-body font-semibold tabular-nums text-text">
                      {formatBRL(price.unitAmountCents)}
                    </span>
                    <SyncBadge synced={price.source === "db"} />
                  </div>
                  <dl className="flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-text-2">
                    <div className="flex gap-1">
                      <dt className="text-muted">lookup_key:</dt>
                      <dd className="font-mono">{price.lookupKey}</dd>
                    </div>
                    <div className="flex gap-1">
                      <dt className="text-muted">price_id:</dt>
                      <dd className="font-mono">
                        {price.stripePriceId ?? "não sincronizado"}
                      </dd>
                    </div>
                  </dl>
                </div>
                <PlanPriceEditor
                  plan={entry.plan}
                  planName={entry.name}
                  interval={price.interval}
                  intervalLabel={INTERVAL_LABEL[price.interval]}
                  currentUnitAmountCents={price.unitAmountCents}
                  currentSource={price.source}
                />
              </div>
            ))}
          </div>
        </section>

        {/* ── Capacidades ───────────────────────────────────────────────── */}
        <section className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-4">
            <h3 className="text-label text-text-2">Capacidades</h3>
            <PlanEntitlementEditor
              plan={entry.plan}
              planName={entry.name}
              entitlements={entry.entitlements}
            />
          </div>
          <dl className="flex flex-col divide-y divide-border rounded-md border border-border">
            {entry.entitlements.map((ent) => (
              <div
                key={ent.key}
                className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5"
              >
                <dt className="flex items-center gap-2 text-small text-text-2">
                  {ENTITLEMENTS[ent.key].label}
                  {ent.source === "fallback" && (
                    <Badge variant="neutral" className="text-overline uppercase">
                      padrão
                    </Badge>
                  )}
                </dt>
                <dd className="text-small font-medium text-text">
                  {ENTITLEMENTS[ent.key].format(ent.value)}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      </CardContent>
    </Card>
  );
}

/**
 * Distingue "sincronizado com o Stripe" (linha PlanPricing) de "fallback PLANS".
 *
 * `text-overline` (12px) e não `text-[10px]`: 12px é o PISO da escala do DS, e
 * 10px em caixa alta é o pior caso de legibilidade num público que o §4.1
 * descreve como "médico de 50+, alguns com baixa visão". A decisão já tinha sido
 * tomada uma vez — há um comentário em `coupons-section.tsx:495` dizendo
 * exatamente isto — mas não voltou para estes selos, que são de um sprint
 * anterior. Achado do gate `conserta-design-ruim` do sprint 5.
 */
function SyncBadge({ synced }: { synced: boolean }) {
  return synced ? (
    <Badge variant="success" className="text-overline uppercase">
      sincronizado
    </Badge>
  ) : (
    <Badge variant="neutral" className="text-overline uppercase">
      não sincronizado
    </Badge>
  );
}

function ErrorState({ message }: { message: string }) {
  return (
    <Alert variant="destructive">
      <CircleAlert aria-hidden />
      <AlertTitle as="h2">Não foi possível carregar os planos</AlertTitle>
      <AlertDescription>{message}</AlertDescription>
      <div className="mt-3">
        <RetryButton />
      </div>
    </Alert>
  );
}
