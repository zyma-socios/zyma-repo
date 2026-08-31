import { lerHardCapDeAssinaturas } from "@repo/contracts";
import {
  getConsumoDeAssinaturasPorTenant,
  getKpisDeAssinaturas,
} from "@/lib/actions/signatures";
import {
  currentPeriodSaoPaulo,
  formatPeriodLabel,
  normalizaPeriodo,
  periodosDisponiveis,
} from "@/lib/period";
import { PageHeader } from "../../_components/page-header";
import { PeriodSelect } from "../../_components/period-select";
import { DetalhePorTenant } from "./_components/detalhe-por-tenant";
import { KpisDeConsumo } from "./_components/kpis-de-consumo";

/**
 * Consumo de assinaturas ICP-Brasil (SPEC-ICP-CERTILLION, sprint 5, feature
 * 5.2) — a PRIMEIRA tela que lê `SignatureAttempt`.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * A HIERARQUIA É O CONTRATO (AC-5.2.1): filtro de período no cabeçalho, KPIs
 * do mês (consumo, custo estimado, faixa, transferência) ANTES do detalhe por
 * tenant — quem abre responde "quanto já consumi e quanto vai custar?" sem
 * rolar. A ordem dos blocos abaixo é este criterion em JSX.
 *
 * ⚠️ UM período para TODOS os widgets (AC-5.2.2): o `periodo` normalizado é
 * calculado UMA vez e passado às duas leituras — não existe caminho em que um
 * widget fique congelado num período e o vizinho noutro.
 *
 * ⚠️ DUAS leituras independentes, EM SÉRIE (a razão é a auditoria, como no
 * `getPainelDeIa`): cada uma grava a própria linha fail-closed, e em paralelo
 * uma falha de auditoria na segunda deixaria a primeira já lida num estado que
 * ninguém interpreta depois. Cada resultado vai para o SEU widget, que resolve
 * os próprios estados — a falha de um não derruba o outro (AC-5.2.3).
 *
 * ⚠️ O hard cap é lido pela MESMA função que o `podeAssinar` usa
 * (`lerHardCapDeAssinaturas`, fail-closed no default 200 da credencial, D57) —
 * um segundo `Number(process.env…)` aqui afirmaria "80% do teto" sobre um teto
 * diferente do que recusa assinatura. ⚠️ A env é a DESTE deploy (o admin é um
 * projeto Vercel próprio): se o web subir o cap por env e o admin não, o banner
 * de 80% fala do valor local — mesma limitação que a aba de IA já aceita com
 * `ASSISTANT_MONTHLY_BUDGET_CENTS`.
 *
 * SUB-ROTA DO FINANCEIRO, como `/financeiro/ia` e `/financeiro/custos` e pela
 * mesma razão: o menu principal já tem seis itens de uso semanal. ⚠️ A entrada
 * na fileira de atalhos do `/financeiro` NÃO foi adicionada: aquela fileira tem
 * um ⛔ escrito ("quem acrescentar um TERCEIRO controle mede a 375px antes") e
 * a medição de bancada é passo do gate de design, não deste commit.
 */
export const dynamic = "force-dynamic";
export const metadata = { title: "Assinaturas digitais" };

export default async function AssinaturasPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const periodo = normalizaPeriodo(params.periodo);
  const opcoesDePeriodo = periodosDisponiveis().map((valor) => ({
    valor,
    rotulo: formatPeriodLabel(valor),
  }));
  const periodoLabel = formatPeriodLabel(periodo);
  const ehPeriodoCorrente = periodo === currentPeriodSaoPaulo();

  const kpis = await getKpisDeAssinaturas(periodo);
  const porTenant = await getConsumoDeAssinaturasPorTenant(periodo);

  const { cap: hardCap } = lerHardCapDeAssinaturas(process.env.SIGNATURE_MONTHLY_HARD_CAP);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        breadcrumb={[
          { label: "Financeiro", href: "/financeiro" },
          { label: "Assinaturas digitais" },
        ]}
        title="Assinaturas digitais"
        description="Quantas assinaturas ICP-Brasil a base consumiu no período, quanto isso deve custar na fatura da Certillion, e quem está perto do próprio teto."
        actions={
          <PeriodSelect
            periodo={periodo}
            opcoes={opcoesDePeriodo}
            base="/financeiro/assinaturas"
          />
        }
      />

      <KpisDeConsumo
        resultado={kpis}
        periodoLabel={periodoLabel}
        ehPeriodoCorrente={ehPeriodoCorrente}
        hardCap={hardCap}
      />

      <section aria-label={`Consumo por cliente em ${periodoLabel}`}>
        <DetalhePorTenant
          resultado={porTenant}
          periodoLabel={periodoLabel}
          ehPeriodoCorrente={ehPeriodoCorrente}
        />
      </section>
    </div>
  );
}
