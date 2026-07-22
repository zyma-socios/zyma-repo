import { PLANS, PLAN_IDS, type PlanId } from "@repo/contracts";
import { SITE_URL } from "@/lib/app-url";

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
 * Por isso o preço vem de `PLANS` (@repo/contracts), a mesma fonte da tabela
 * e do checkout. Se o preço mudar no contrato, o rich snippet acompanha — e
 * um preço errado num resultado de busca é problema de CDC (art. 30: a
 * publicidade vincula o fornecedor), não só de marketing.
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
 * preço a partir do plano mais barato, derivada de `PLANS`.
 */
export function HomeJsonLd() {
  const maisBarato = Math.min(...PLAN_IDS.map((id) => PLANS[id].monthlyCents));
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
 * Planos: um `Product` com `Offer` por plano, preço de `PLANS`.
 *
 * Sem `aggregateRating` nem `review`: não há avaliação real, e inventar isso
 * é a fraude mais comum de rich snippet — além de render penalidade quando o
 * Google descobre.
 */
export function PlanosJsonLd() {
  return (
    <Script
      data={{
        "@context": "https://schema.org",
        "@type": "ItemList",
        name: "Planos da Zyma",
        itemListElement: PLAN_IDS.map((id: PlanId, i) => {
          const plano = PLANS[id];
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
                price: (plano.monthlyCents / 100).toFixed(2),
                url: `${SITE_URL}/planos`,
                availability: "https://schema.org/InStock",
                // Assinatura mensal — o anual existe e tem preço próprio, mas
                // declarar dois preços no mesmo Offer confunde o parser.
                priceSpecification: {
                  "@type": "UnitPriceSpecification",
                  priceCurrency: "BRL",
                  price: (plano.monthlyCents / 100).toFixed(2),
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
