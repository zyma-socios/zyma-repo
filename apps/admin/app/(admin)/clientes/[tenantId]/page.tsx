import { CircleAlert, FileQuestion } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@repo/ui/alert";
import {
  getClientDetail,
  getClientTimeline,
  getEstimatedApiCost,
  getTenantCharges,
} from "@/lib/actions/clients";
import { currentPeriodSaoPaulo, previousPeriod } from "@/lib/period";
import { PageHeader } from "../../_components/page-header";
import { ClientDetail } from "./_components/client-detail";
import { RetryButton } from "../_components/retry-button";

/**
 * Detalhe do cliente (US3, Feature 4.4).
 *
 * Server component: chama `getClientDetail(tenantId)` e cobre os estados que a
 * SPEC separa — dado, 404 ("registro não existe mais", distinto de erro
 * genérico), erro (com "tentar de novo") e carregando (skeleton, `loading.tsx`).
 *
 * A auditoria `client.viewed` (US4) é gravada dentro da ação/camada de dados no
 * carregamento — a tela não audita. O título fica estático de propósito: buscar
 * o nome da clínica no `generateMetadata` dispararia uma SEGUNDA leitura
 * auditada por acesso, duplicando a trilha.
 */
export const dynamic = "force-dynamic";
export const metadata = { title: "Cliente" };

export default async function ClienteDetalhePage({
  params,
  searchParams,
}: {
  params: Promise<{ tenantId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { tenantId } = await params;
  /*
   * `ate` é o cursor da linha do tempo (Sprint 10) — a data do evento mais
   * antigo da página anterior. Paginação por DATA e não por número de página:
   * a lista cresce por cima (evento novo entra no topo a qualquer momento), e
   * "página 3" apontaria para um recorte diferente a cada visita.
   *
   * Vem da URL, então é entrada de usuário; a validação mora na action, e data
   * inválida cai no começo da lista em vez de derrubar a página.
   */
  const qs = await searchParams;
  const ate = typeof qs.ate === "string" ? qs.ate : undefined;
  const current = currentPeriodSaoPaulo();
  const previous = previousPeriod(current);

  // Detalhe + custo estimado (atual e anterior) em paralelo (US6). Passar o
  // período atual explícito garante que o rótulo bata com o `previous` derivado
  // dele — sem depender de o "hoje" ser recomputado duas vezes.
  const [result, costCurrent, costPrevious, timeline, cobrancas] = await Promise.all([
    getClientDetail(tenantId),
    getEstimatedApiCost(tenantId, current),
    getEstimatedApiCost(tenantId, previous),
    getClientTimeline(tenantId, ate),
    /*
     * O histórico de cobrança (Sprint 14). Sem paginação por cursor, ao
     * contrário da linha do tempo: a leitura é POR FATURA e agrupada, e paginar
     * no meio de um grupo partiria a única coisa que a tela existe para mostrar
     * junta — "uma cobrança e N tentativas". O teto está declarado em
     * `COBRANCAS_TETO` e a tela diz quando ele corta.
     */
    getTenantCharges(tenantId),
  ]);

  if (result.ok) {
    return (
      <ClientDetail
        data={result.data}
        apiCostCurrent={costCurrent}
        apiCostPrevious={costPrevious}
        // A linha do tempo falhando NÃO derruba a ficha: ela é uma aba, e o
        // resto da tela responde perguntas que não dependem dela.
        timeline={timeline.ok ? timeline.data : null}
        timelineCursor={ate ?? null}
        // Mesma disciplina da linha do tempo: a leitura de cobrança falhando não
        // derruba a ficha — o bloco diz que não carregou, em vez de mostrar uma
        // lista vazia, que aqui seria lida como "nunca foi cobrado".
        cobrancas={cobrancas.ok ? cobrancas.data : null}
      />
    );
  }

  if (result.code === "not_found") {
    return (
      <StatePage title="Cliente não encontrado">
        <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-border px-6 py-16 text-center">
          <FileQuestion aria-hidden className="size-8 text-muted" strokeWidth={1.5} />
          <p className="text-small text-text-2">
            Este registro não existe mais — a clínica pode ter sido excluída ou
            anonimizada.
          </p>
        </div>
      </StatePage>
    );
  }

  return (
    <StatePage title="Erro ao carregar o cliente">
      <Alert variant="destructive">
        <CircleAlert aria-hidden />
        <AlertTitle as="h2">Não foi possível carregar este cliente</AlertTitle>
        <AlertDescription>{result.error}</AlertDescription>
        <div className="mt-3">
          <RetryButton />
        </div>
      </Alert>
    </StatePage>
  );
}

/**
 * Casca dos estados sem dado (404/erro).
 *
 * O caminho de volta é o BREADCRUMB do `PageHeader`, não o link "Voltar para
 * clientes" com `ArrowLeft` que estava escrito à mão aqui E em
 * `client-detail.tsx`, com as classes copiadas entre os dois — a diferença (7)
 * da crítica do dono. Um lugar só, com `aria-current` de graça.
 */
function StatePage({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        breadcrumb={[{ label: "Clientes", href: "/clientes" }, { label: title }]}
        title={title}
      />
      {children}
    </div>
  );
}
