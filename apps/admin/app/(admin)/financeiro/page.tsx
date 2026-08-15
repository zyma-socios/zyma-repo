import { CircleAlert } from "lucide-react";
import { PeriodoSchema } from "@repo/contracts";
import { Alert, AlertDescription, AlertTitle } from "@repo/ui/alert";
import { getPainelFinanceiro } from "@/lib/actions/finance";
import { currentPeriodSaoPaulo } from "@/lib/period";
import { PageHeader } from "../_components/page-header";
import { RetryButton } from "../clientes/_components/retry-button";
import { FinanceiroAcoes } from "./_components/acoes";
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
      {/*
        ⚠️ AS AÇÕES MORAM NO `PageHeader`, e não numa faixa solta.

        A primeira versão pendurou os dois diálogos num `<div>` ao lado da
        navegação de mês: o cabeçalho ficava só com título, e a linha de baixo
        acumulava NAVEGAR e AGIR — dois gestos diferentes disputando a mesma
        faixa. O `PageHeader` tem slot `actions` desde o sprint 5, e as outras
        cinco telas do painel usam; esta era a exceção (achado do gate).

        As três estão num componente próprio (`_components/acoes.tsx`) porque
        esta página é um server component `async` que exige sessão — intestável
        em jsdom. A trava que impede a busca de receita de virar código morto de
        novo precisa RENDERIZAR as ações, e é ele que dá o alvo.
      */}
      <PageHeader
        title="Financeiro"
        description="Quanto entrou, quanto saiu e quanto sobrou — da Zyma, não das clínicas."
        actions={<FinanceiroAcoes />}
      />

      {resultado.ok ? (
        <Painel dados={resultado.data} periodoCorrente={currentPeriodSaoPaulo()} />
      ) : (
        <Alert variant="destructive">
          <CircleAlert aria-hidden />
          <AlertTitle as="h2">Não foi possível montar o financeiro</AlertTitle>
          <AlertDescription>{resultado.error}</AlertDescription>
          <div className="mt-3">
            <RetryButton />
          </div>
        </Alert>
      )}
    </div>
  );
}
