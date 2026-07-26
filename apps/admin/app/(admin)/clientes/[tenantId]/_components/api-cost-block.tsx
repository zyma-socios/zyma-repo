import { TriangleAlert } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@repo/ui/card";
import { formatBRL } from "@repo/contracts";
import { formatPeriodLabel } from "@/lib/period";
import type { AdminActionResult, EstimatedApiCost } from "@/lib/actions/clients";

/**
 * Custo estimado de API por cliente (US6, Feature 7.2).
 *
 * Mostra a estimativa do período ATUAL e do ANTERIOR, lado a lado. Três verdades
 * que a US6/D2 cravam e o bloco honra:
 *   - é ESTIMATIVA (não medido — D2): o rótulo diz isso e cita a constante usada,
 *     nunca deixa o número passar por custo real;
 *   - constante NÃO configurada → aviso explícito ("indisponível"), o bloco NÃO
 *     some nem mostra R$ 0 enganoso — e ainda assim exibe as consultas reais;
 *   - "sem uso no período" → R$ 0,00 sobre 0 consultas (a linha aparece), distinto
 *     de indisponível.
 *
 * Server component: recebe os dois resultados já resolvidos pela página. A
 * auditoria (`usage.viewed`) foi gravada na camada de dados no carregamento.
 */

/** Constante em uso (centavos), lida de qualquer período que a traga. `null` = indisponível. */
function avgCostFrom(
  ...results: AdminActionResult<EstimatedApiCost>[]
): number | null {
  for (const r of results) {
    if (r.ok && r.data.available) return r.data.avgCostCentsPerConsult;
  }
  return null;
}

export function ApiCostBlock({
  current,
  previous,
}: {
  current: AdminActionResult<EstimatedApiCost>;
  previous: AdminActionResult<EstimatedApiCost>;
}) {
  const avgCostCents = avgCostFrom(current, previous);
  // "Indisponível" só quando a leitura teve SUCESSO mas a constante não está setada.
  const unconfigured =
    (current.ok && !current.data.available) || (previous.ok && !previous.data.available);

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle as="h2" className="text-lg">
          Custo estimado de API
        </CardTitle>
      </CardHeader>
      <CardContent>
        <p className="-mt-1 mb-4 text-sm text-text-2">
          Estimativa de custo de IA (ASR + LLM) — <strong className="font-medium">não é valor medido</strong>.
          {avgCostCents !== null ? (
            <>
              {" "}
              Base: {formatBRL(avgCostCents)} por consulta × consultas do período.
            </>
          ) : null}
        </p>

        {unconfigured ? (
          <div
            className="mb-4 flex items-start gap-2.5 rounded-md border border-warning/40 bg-warning/10 px-3 py-2.5"
          >
            <TriangleAlert
              aria-hidden
              className="mt-0.5 size-4 shrink-0 text-warning"
              strokeWidth={1.5}
            />
            <p className="text-sm text-text-2">
              Estimativa indisponível: a constante de custo médio por consulta não
              está configurada. Defina{" "}
              <code className="rounded bg-surface-2 px-1 py-0.5 font-mono text-xs text-text">
                ADMIN_AVG_COST_CENTS_PER_CONSULT
              </code>{" "}
              (em centavos) para habilitar o cálculo. Nenhum valor é estimado até lá.
            </p>
          </div>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-2">
          <PeriodCost label="Período atual" result={current} />
          <PeriodCost label="Período anterior" result={previous} />
        </div>
      </CardContent>
    </Card>
  );
}

/** Uma coluna de período: valor estimado, indisponível ou erro brando. */
function PeriodCost({
  label,
  result,
}: {
  label: string;
  result: AdminActionResult<EstimatedApiCost>;
}) {
  return (
    <div className="rounded-lg border border-border px-4 py-3">
      <p className="text-xs uppercase tracking-wide text-muted">{label}</p>
      <PeriodBody result={result} />
    </div>
  );
}

function PeriodBody({ result }: { result: AdminActionResult<EstimatedApiCost> }) {
  if (!result.ok) {
    // not_found aqui é improvável (a página já confirmou a clínica); trata como erro brando.
    return (
      <p className="mt-1 text-sm text-text-2">
        Não foi possível estimar o custo deste período.
      </p>
    );
  }

  const data = result.data;
  const consultsLabel = `${data.aiConsultsCount} ${
    data.aiConsultsCount === 1 ? "consulta" : "consultas"
  }`;

  if (!data.available) {
    return (
      <>
        <p className="mt-1 text-lg font-semibold text-text-2">Indisponível</p>
        <p className="mt-0.5 text-xs text-muted">
          {formatPeriodLabel(data.period)} · {consultsLabel} registrada
          {data.aiConsultsCount === 1 ? "" : "s"}
        </p>
      </>
    );
  }

  return (
    <>
      <p className="mt-1 text-3xl font-semibold tabular-nums text-text">
        {formatBRL(data.estimatedTotalCents)}
      </p>
      <p className="mt-0.5 text-xs text-muted">
        {formatPeriodLabel(data.period)} · {consultsLabel} ×{" "}
        {formatBRL(data.avgCostCentsPerConsult)}
      </p>
    </>
  );
}
