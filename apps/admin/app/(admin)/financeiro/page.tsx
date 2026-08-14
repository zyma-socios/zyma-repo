import { CircleAlert } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@repo/ui/alert";
import { getPainelFinanceiro } from "@/lib/actions/finance";
import { currentPeriodSaoPaulo } from "@/lib/period";
import { PageHeader } from "../_components/page-header";
import { RetryButton } from "../clientes/_components/retry-button";
import { Painel } from "./_components/painel-financeiro";

/**
 * Financeiro da Zyma (Sprint 9, D68).
 *
 * ⚠️ DA EMPRESA, não da clínica. O financeiro do cliente existe, chama-se
 * `FinanceTransaction` e irmãos, é por tenant e vive sob RLS no `apps/web`.
 * Aqui é quanto a Zyma gastou, quanto entrou e quanto sobrou — sem tenant
 * nenhum.
 *
 * Server component: a leitura é auditada dentro da camada de dados
 * (`finance.viewed`), como toda leitura do painel. O período vem da URL para um
 * mês específico ser compartilhável entre os sócios — que é o propósito da aba.
 */
export const dynamic = "force-dynamic";
export const metadata = { title: "Financeiro" };

export default async function FinanceiroPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const qs = await searchParams;
  /*
   * Período inválido na URL cai no mês corrente em vez de derrubar a página —
   * mesma disciplina dos parâmetros de lista do painel. O pior desfecho é ver o
   * mês de hoje, que é o que a pessoa provavelmente queria.
   */
  const periodo = typeof qs.periodo === "string" ? qs.periodo : currentPeriodSaoPaulo();

  const resultado = await getPainelFinanceiro(periodo);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Financeiro"
        description="Quanto entrou, quanto saiu e quanto sobrou — da Zyma, não das clínicas."
      />

      {resultado.ok ? (
        <Painel dados={resultado.data} />
      ) : (
        <Alert variant="destructive">
          <CircleAlert aria-hidden />
          <AlertTitle>Não foi possível montar o financeiro</AlertTitle>
          <AlertDescription>{resultado.error}</AlertDescription>
          <div className="mt-3">
            <RetryButton />
          </div>
        </Alert>
      )}
    </div>
  );
}
