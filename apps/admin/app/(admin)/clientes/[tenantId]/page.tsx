import { CircleAlert, FileQuestion } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@repo/ui/alert";
import { getClientDetail, getEstimatedApiCost } from "@/lib/actions/clients";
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
}: {
  params: Promise<{ tenantId: string }>;
}) {
  const { tenantId } = await params;
  const current = currentPeriodSaoPaulo();
  const previous = previousPeriod(current);

  // Detalhe + custo estimado (atual e anterior) em paralelo (US6). Passar o
  // período atual explícito garante que o rótulo bata com o `previous` derivado
  // dele — sem depender de o "hoje" ser recomputado duas vezes.
  const [result, costCurrent, costPrevious] = await Promise.all([
    getClientDetail(tenantId),
    getEstimatedApiCost(tenantId, current),
    getEstimatedApiCost(tenantId, previous),
  ]);

  if (result.ok) {
    return (
      <ClientDetail
        data={result.data}
        apiCostCurrent={costCurrent}
        apiCostPrevious={costPrevious}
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
        <AlertTitle>Não foi possível carregar este cliente</AlertTitle>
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
