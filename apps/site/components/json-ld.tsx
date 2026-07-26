import { PLANS, PLAN_IDS, type PlanId } from "@repo/contracts";
import { SITE_URL } from "@/lib/app-url";
import type { PlanPriceCents } from "@/lib/plan-pricing";

/**
 * Dados estruturados (Épico 26, Bloco 2).
 *
 * ─────────────────────────────────────────────────────────────────────────
 * A REGRA QUE MAIS IMPORTA AQUI
 *
 * **Não prometer no schema.org o que a tabela de planos não promete.** O
 * Épico 21 removeu "API e multiunidade" da página justamente porque o produto
 * não entrega — deixar isso ressuscitar num `featureList` invisível seria
 * pior que na tabela: ninguém revisa dado estruturado, e o Google mostra.
 *
 * Por isso o preço é RECEBIDO POR PROP (`pricing`), a MESMA fonte que a tabela
 * e os cards visíveis usam — desde o D9.3, o `getSitePricing()` do Server
 * Component pai (rota pública do web, `PlanPricing`; fallback para `PLANS` se a
 * rota cair). Se o dado estruturado tirasse o preço de outra fonte que a tela,
 * o rich snippet divergiria do visível — e um preço errado num resultado de
 * busca é problema de CDC (art. 30: a publicidade vincula o fornecedor), não só
 * de marketing. Capacidade/nome continua de `PLANS`; só o PREÇO vem por prop.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * COMO É INJETADO
 *
 * `<script type="application/ld+json">` com `dangerouslySetInnerHTML` é o jeito
 * documentado pelo Next para JSON-LD. Não há injeção possível: o conteúdo é
 * `JSON.stringify` de objeto montado no servidor a partir de constantes do
 * próprio código — nada vem de request nem de usuário.
 */

function Script({ data }: { data: object }) {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(data) }}
    />
  );
}

const ORGANIZATION = {
  "@type": "Organization",
  "@id": `${SITE_URL}/#organizacao`,
  name: "Zyma",
  url: SITE_URL,
  logo: `${SITE_URL}/brand/zyma-logo.svg`,
  description:
    "Prontuário assistido por IA para clínicas e consultórios, com autoria sempre do profissional de saúde.",
  areaServed: { "@type": "Country", name: "Brasil" },
} as const;

/**
 * Home: quem é a empresa e o que é o software.
 *
 * `SoftwareApplication` com `applicationCategory: HealthApplication` — é a
 * categoria que descreve o produto de verdade. `offers` aponta a faixa de
 * preço a partir do plano mais barato, derivada do mapa `pricing` (D9.3).
 */
export function HomeJsonLd({ pricing }: { pricing: Record<PlanId, PlanPriceCents> }) {
  const maisBarato = Math.min(...PLAN_IDS.map((id) => pricing[id].monthlyCents));
  return (
    <Script
      data={{
        "@context": "https://schema.org",
        "@graph": [
          ORGANIZATION,
          {
            "@type": "WebSite",
            "@id": `${SITE_URL}/#site`,
            url: SITE_URL,
            name: "Zyma",
            inLanguage: "pt-BR",
            publisher: { "@id": `${SITE_URL}/#organizacao` },
          },
          {
            "@type": "SoftwareApplication",
            "@id": `${SITE_URL}/#software`,
            name: "Zyma",
            applicationCategory: "HealthApplication",
            operatingSystem: "Web",
            inLanguage: "pt-BR",
            description:
              "A consulta é gravada, transcrita e vira prontuário estruturado, com receita e atestado prontos. O profissional revisa e aprova; o áudio é descartado depois do processamento.",
            publisher: { "@id": `${SITE_URL}/#organizacao` },
            offers: {
              "@type": "Offer",
              priceCurrency: "BRL",
              price: (maisBarato / 100).toFixed(2),
              url: `${SITE_URL}/planos`,
              availability: "https://schema.org/InStock",
            },
          },
        ],
      }}
    />
  );
}

/**
 * Planos: um `Product` com `Offer` por plano. Nome/categoria de `PLANS`; o
 * PREÇO vem do mapa `pricing` (D9.3), a mesma fonte da tabela visível.
 *
 * Sem `aggregateRating` nem `review`: não há avaliação real, e inventar isso
 * é a fraude mais comum de rich snippet — além de render penalidade quando o
 * Google descobre.
 */
export function PlanosJsonLd({ pricing }: { pricing: Record<PlanId, PlanPriceCents> }) {
  return (
    <Script
      data={{
        "@context": "https://schema.org",
        "@type": "ItemList",
        name: "Planos da Zyma",
        itemListElement: PLAN_IDS.map((id: PlanId, i) => {
          const plano = PLANS[id];
          const monthlyBRL = (pricing[id].monthlyCents / 100).toFixed(2);
          return {
            "@type": "ListItem",
            position: i + 1,
            item: {
              "@type": "Product",
              name: `Zyma ${plano.name}`,
              category: "Software de gestão clínica",
              brand: { "@type": "Brand", name: "Zyma" },
              offers: {
                "@type": "Offer",
                priceCurrency: "BRL",
                price: monthlyBRL,
                url: `${SITE_URL}/planos`,
                availability: "https://schema.org/InStock",
                // Assinatura mensal — o anual existe e tem preço próprio, mas
                // declarar dois preços no mesmo Offer confunde o parser.
                priceSpecification: {
                  "@type": "UnitPriceSpecification",
                  priceCurrency: "BRL",
                  price: monthlyBRL,
                  billingDuration: 1,
                  billingIncrement: 1,
                  unitCode: "MON",
                },
              },
            },
          };
        }),
      }}
    />
  );
}

/** FAQ da home. As perguntas vêm da própria página, para não divergirem. */
export function FaqJsonLd({ itens }: { itens: { q: string; a: string }[] }) {
  return (
    <Script
      data={{
        "@context": "https://schema.org",
        "@type": "FAQPage",
        inLanguage: "pt-BR",
        mainEntity: itens.map((item) => ({
          "@type": "Question",
          name: item.q,
          acceptedAnswer: { "@type": "Answer", text: item.a },
        })),
      }}
    />
  );
}

/** Trilha de navegação. Só onde ela existe de verdade na tela. */
export function BreadcrumbJsonLd({
  itens,
}: {
  itens: { nome: string; caminho: string }[];
}) {
  return (
    <Script
      data={{
        "@context": "https://schema.org",
        "@type": "BreadcrumbList",
        itemListElement: itens.map((item, i) => ({
          "@type": "ListItem",
          position: i + 1,
          name: item.nome,
          item: `${SITE_URL}${item.caminho}`,
        })),
      }}
    />
  );
}
