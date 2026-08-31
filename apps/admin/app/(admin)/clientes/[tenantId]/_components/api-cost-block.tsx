import Link from "next/link";
import { TriangleAlert } from "lucide-react";
import { Alert, AlertDescription } from "@repo/ui/alert";
import { Card, CardContent, CardHeader, CardTitle } from "@repo/ui/card";
import { estadoDoCusto, formatBRL, type QuebraDeConsumo } from "@repo/contracts";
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
  medido,
}: {
  current: AdminActionResult<EstimatedApiCost>;
  previous: AdminActionResult<EstimatedApiCost>;
  /**
   * O consumo MEDIDO POR CHAMADA do mês corrente (sprint 7, D116).
   *
   * ⚠️ Obrigatório, não opcional. Um `medido?` faria a coluna sumir em silêncio
   * no dia em que alguém esquecesse de passá-la — e a informação que a D116
   * existe para dar é justamente a DIFERENÇA entre as duas, que só se lê com as
   * duas na tela.
   */
  medido: QuebraDeConsumo;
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
          <PeriodCost label="Estimado — período atual" result={current} />
          <PeriodCost label="Estimado — período anterior" result={previous} />
        </div>

        {/*
          ☠️ O MEDIDO ENTRA AO LADO DO ESTIMADO, E OS DOIS FICAM (D116).

          ⛔ Trocar a estimativa pelo medido apagaria exatamente a informação que
          esta tela existe para dar. A doutrina é do `company-cost.ts` e é
          anterior a este sprint: *"a DIFERENÇA entre eles é que diz se a
          estimativa ainda serve"*. Até agora a frase era aspiracional, porque só
          existia um dos dois lados.

          ⚠️ E o aviso do B244, logo acima, NÃO sai por "agora temos o medido".
          Ele diz de onde vem o número ESTIMADO, e é ele que torna a diferença
          interpretável: sem saber se a estimativa vem de uma regra ou do `.env`,
          uma diferença de 40% não diz se a régua está errada ou se o mês foi
          atípico.
        */}
        <div className="mt-4 rounded-lg border border-border px-4 py-3">
          <p className="text-overline uppercase text-text-2">Medido por chamada — mês corrente</p>
          <MedidoPorChamada medido={medido} estimado={current} />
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

/**
 * O MEDIDO POR CHAMADA, e a diferença contra o estimado (AC-7.2.1 / AC-7.2.3).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * (1) A DIFERENÇA APARECE COM O SINAL, inclusive quando é NEGATIVA.
 *
 * Esconder o sinal — mostrar módulo, ou só destacar quando o medido passa do
 * estimado — é o jeito de a estimativa nunca ser corrigida. Medido ABAIXO do
 * estimado significa que a régua está cara, e isso vale dinheiro exatamente
 * igual ao caso contrário; a única razão de alguém preferir esconder é que o
 * número "para baixo" parece boa notícia. Está no critério de propósito.
 *
 * (2) TRÊS AUSÊNCIAS, NÃO UMA. E confundi-las é o defeito desta família:
 *
 *   · clínica SEM CHAMADA no período → "sem medição no período". ⛔ Nunca
 *     "R$ 0,00", que afirmaria que a IA desta clínica foi de graça.
 *   · chamadas SEM PREÇO cadastrado → "custo indisponível", com os tokens
 *     continuando medidos. É o `estadoDoCusto` decidindo, não um `if` local.
 *   · ESTIMATIVA indisponível (a env não configurada) → há medido, mas não há
 *     contra o que comparar. A diferença some; o medido fica.
 *
 * (3) A COMPARAÇÃO É FEITA EM MICROS, dos dois lados.
 *
 * O estimado vem em CENTAVOS (`estimatedTotalCents`) e o medido em MICROS. 1
 * centavo = 10.000 micros. Comparar os dois crus dá um erro de quatro ordens de
 * grandeza que NÃO parece erro: uma diferença de 0,004% onde a verdadeira é de
 * 40%.
 */
function MedidoPorChamada({
  medido,
  estimado,
}: {
  medido: QuebraDeConsumo;
  estimado: AdminActionResult<EstimatedApiCost>;
}) {
  const estado = estadoDoCusto(medido);

  if (estado === "sem_consumo") {
    return (
      <>
        <p className="mt-1 text-h3 text-text-2">Sem medição no período</p>
        <p className="mt-0.5 text-small text-muted">
          Nenhuma chamada a modelo de linguagem foi registrada para esta clínica no mês corrente.
        </p>
      </>
    );
  }

  if (estado === "indisponivel") {
    return (
      <>
        <p className="mt-1 text-h3 text-text-2">Indisponível</p>
        <p className="mt-0.5 text-small text-muted">
          {medido.chamadas} {medido.chamadas === 1 ? "chamada medida" : "chamadas medidas"}, nenhuma
          com preço cadastrado para o modelo. Os tokens estão registrados; o custo delas, não.
        </p>
      </>
    );
  }

  /*
   * A estimativa só serve de comparação quando ela EXISTE e é do mesmo período.
   * `current` é o período atual, que é o mesmo mês do medido — a `getClientDetail`
   * usa `currentPeriodSaoPaulo()` para os dois.
   */
  const estimadoCents =
    estimado.ok && estimado.data.available ? estimado.data.estimatedTotalCents : null;
  const diferencaMicros =
    estimadoCents === null ? null : medido.custoMicros - estimadoCents * 10_000;

  return (
    <>
      <p className="mt-1 text-h2 tabular-nums text-text">{reaisDeMicros(medido.custoMicros)}</p>
      <p className="mt-0.5 text-xs text-muted">
        {medido.chamadas} {medido.chamadas === 1 ? "chamada" : "chamadas"} ao modelo
        {estado === "parcial"
          ? ` · piso: ${medido.chamadasSemPreco} sem preço cadastrado`
          : ""}
      </p>
      {diferencaMicros === null ? (
        <p className="mt-2 text-small text-text-2">
          Sem estimativa configurada para comparar — a diferença entre as duas é a informação, e ela
          precisa das duas.
        </p>
      ) : (
        <p className="mt-2 text-small text-text-2">
          Diferença contra o estimado:{" "}
          <span className="tabular-nums font-medium text-text">
            {diferencaMicros >= 0 ? "+" : "−"}
            {reaisDeMicros(Math.abs(diferencaMicros))}
          </span>{" "}
          {diferencaMicros >= 0
            ? "— o medido está acima da régua."
            : "— o medido está abaixo da régua."}
        </p>
      )}
    </>
  );
}

/**
 * Micros → texto de moeda, com o mesmo cuidado do painel de IA.
 *
 * ☠️ "R$ 0,00" É RESERVADO PARA ZERO. Um gasto real de 1.994 micros
 * (R$ 0,001994 — o valor medido no banco de dev em 21/08/2026) formatado em
 * reais imprime `R$ 0,00`, que é o mesmo texto de "não gastou". Esta tela existe
 * para separar as duas coisas; deixar o formatador refundi-las por arredondamento
 * reabriria a mesma classe pela porta de trás.
 *
 * ⚠️ Duplicado de propósito com `financeiro/ia/_components/formato.ts` — os dois
 * são formatação de tela e moram na tela. Se um terceiro consumidor aparecer, aí
 * sim vale um lugar comum; antes disso, o compartilhamento custa mais que a
 * cópia. (A cópia carrega o docblock junto, que é o que impede a lição de morrer
 * numa delas.)
 */
const BRL_MICROS = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
function reaisDeMicros(micros: number): string {
  if (micros === 0) return BRL_MICROS.format(0);
  if (micros > 0 && micros < 5_000) return `menos de ${BRL_MICROS.format(0.01)}`;
  return BRL_MICROS.format(micros / 1_000_000);
}
