import Link from "next/link";
import { TriangleAlert } from "lucide-react";
import { Alert, AlertDescription } from "@repo/ui/alert";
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

/**
 * ⚠️ B244 — DE ONDE VEIO O NÚMERO, e é a pergunta que originou o sprint 12.
 *
 * `custoDeConsultaNoPeriodo` sempre devolveu `{ centavos, daEnv }`, com um
 * docblock que obriga quem exibe a declarar a origem: número sem origem visível
 * é indistinguível de número configurado. Esta tela descartava o flag — mostrava
 * "R$ 0,85" sem dizer se veio da regra do banco ou do `.env`, deixando a
 * pergunta do dono sem resposta na tela onde ele a fez.
 *
 * Lê do MESMO resultado de onde saiu o `avgCostFrom`: os dois períodos podem ter
 * origens diferentes (regra criada no meio do caminho), e misturar as duas
 * respostas diria uma coisa sobre um número que é de outra.
 */
function vemDaEnvFrom(...results: AdminActionResult<EstimatedApiCost>[]): boolean {
  for (const r of results) {
    if (r.ok && r.data.available) return r.data.avgCostVemDaEnv;
  }
  return false;
}

export function ApiCostBlock({
  current,
  previous,
}: {
  current: AdminActionResult<EstimatedApiCost>;
  previous: AdminActionResult<EstimatedApiCost>;
}) {
  const avgCostCents = avgCostFrom(current, previous);
  const vemDaEnv = vemDaEnvFrom(current, previous);
  // "Indisponível" só quando a leitura teve SUCESSO mas a constante não está setada.
  const unconfigured =
    (current.ok && !current.data.available) || (previous.ok && !previous.data.available);

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle as="h2" className="text-h3">
          Custo estimado de API
        </CardTitle>
      </CardHeader>
      <CardContent>
        <p className="-mt-1 mb-4 text-small text-text-2">
          Estimativa de custo de IA (ASR + LLM) — <strong className="font-medium">não é valor medido</strong>.
          {avgCostCents !== null ? (
            <>
              {" "}
              Base: {formatBRL(avgCostCents)} por consulta × consultas do período.
            </>
          ) : null}
        </p>

        {/*
          ⚠️ ERA UMA CAIXA À MÃO — `border-warning/40 bg-warning/10` com o ícone
          em `text-warning` puro. O design system tem `Alert variant="warning"`
          desde o B61, e a diferença não é de estilo: o `--warning` puro sobre o
          fundo tingido dá 2,94:1 e reprova a 1.4.11 (é a aritmética do B122), o
          que a variante já resolve usando o `-strong`.

          `role="note"`, e não o `role="alert"` que o primitivo traz por padrão
          (B268): isto vem do servidor e está presente desde o load. Região viva
          anuncia MUDANÇA; conteúdo que já estava lá interromperia a leitura da
          página sem motivo.
        */}
        {unconfigured ? (
          <Alert variant="warning" role="note" className="mb-4">
            <TriangleAlert aria-hidden />
            <AlertDescription>
              Estimativa indisponível: o custo médio por consulta não está
              configurado. Defina uma regra em{" "}
              <Link href="/financeiro/custos" className="underline underline-offset-2">
                Financeiro › Custos
              </Link>{" "}
              para habilitar o cálculo. Nenhum valor é estimado até lá.
            </AlertDescription>
          </Alert>
        ) : null}

        {/*
          ☠️ B244 — O NÚMERO DIZ DE ONDE VEIO.

          Sem esta linha, "R$ 0,85" vindo do `.env` e "R$ 0,85" vindo de uma
          regra do banco são a MESMA tela — e a diferença entre as duas é
          exatamente a pergunta que abriu o sprint 12. Quem lê aqui precisa saber
          se mexer na aba de custos muda este número ou não.
        */}
        {vemDaEnv ? (
          <Alert variant="warning" role="note" className="mb-4">
            <TriangleAlert aria-hidden />
            <AlertDescription>
              Este custo ainda vem da configuração do servidor, não de uma regra.
              Definir uma em{" "}
              <Link href="/financeiro/custos" className="underline underline-offset-2">
                Financeiro › Custos
              </Link>{" "}
              passa a mandar aqui também.
            </AlertDescription>
          </Alert>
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
      <p className="text-overline uppercase text-text-2">{label}</p>
      <PeriodBody result={result} />
    </div>
  );
}

function PeriodBody({ result }: { result: AdminActionResult<EstimatedApiCost> }) {
  if (!result.ok) {
    // not_found aqui é improvável (a página já confirmou a clínica); trata como erro brando.
    return (
      <p className="mt-1 text-small text-text-2">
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
        <p className="mt-1 text-h3 text-text-2">Indisponível</p>
        <p className="mt-0.5 text-small text-muted">
          {formatPeriodLabel(data.period)} · {consultsLabel} registrada
          {data.aiConsultsCount === 1 ? "" : "s"}
        </p>
      </>
    );
  }

  return (
    <>
      <p className="mt-1 text-h2 tabular-nums text-text">
        {formatBRL(data.estimatedTotalCents)}
      </p>
      <p className="mt-0.5 text-xs text-muted">
        {formatPeriodLabel(data.period)} · {consultsLabel} ×{" "}
        {formatBRL(data.avgCostCentsPerConsult)}
      </p>
    </>
  );
}
