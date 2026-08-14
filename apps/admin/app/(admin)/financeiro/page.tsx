import { CircleAlert } from "lucide-react";
import { PeriodoSchema } from "@repo/contracts";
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
   * ⚠️ O COMENTÁRIO PROMETIA UMA COISA E O CÓDIGO FAZIA OUTRA.
   *
   * A versão anterior dizia aqui que período inválido "cai no mês corrente", e
   * repassava a string crua: quem colasse `/financeiro?periodo=agosto` levava um
   * cartão de erro vermelho — a validação está na action, e ela recusa, como
   * deve. O comentário descrevia a intenção; o código entregava o contrário.
   *
   * Agora a queda para o mês corrente acontece de verdade, AQUI, antes da
   * action. É a mesma disciplina dos parâmetros de lista do painel: o pior
   * desfecho de uma URL torta é ver o mês de hoje, que é o que a pessoa
   * provavelmente queria — não uma tela de erro por causa de um link velho.
   *
   * A action continua validando por conta própria: ela é chamável de outros
   * lugares, e uma borda não delega a sua guarda para quem a chama (B133).
   */
  const daUrl = typeof qs.periodo === "string" ? qs.periodo : null;
  const periodo =
    daUrl !== null && PeriodoSchema.safeParse(daUrl).success ? daUrl : currentPeriodSaoPaulo();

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
