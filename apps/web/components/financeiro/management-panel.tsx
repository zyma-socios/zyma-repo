"use client";

import Link from "next/link";
import { AlertTriangle, Target, TrendingUp } from "lucide-react";
import { Card } from "@repo/ui/card";
import { InfoHint } from "@/components/dashboard/info-hint";
import { MetricCard, MetricGrid } from "@/components/dashboard/metric-card";
import { brl, type ManagementData } from "./types";

/**
 * Camada de gestão (Épico 18): responde as quatro perguntas que o dono de
 * clínica faz e que o livro-caixa não respondia.
 *
 * Só é renderizado para quem tem `read_all` — e o dado nem chega no payload
 * dos demais papéis, porque a página só CALCULA sob esse gate.
 */
export function ManagementPanel({ data }: { data: ManagementData }) {
  const ref = new Date(data.referenceISO);
  const pct = (v: number | null) =>
    v === null ? null : `${v > 0 ? "+" : ""}${v.toFixed(0)}%`;

  return (
    <section aria-labelledby="gestao-titulo" className="flex flex-col gap-4">
      <div>
        <h2 id="gestao-titulo" className="flex items-center gap-1.5 text-h2">
          Projeção do mês
          <InfoHint label="Como a projeção é calculada">
            Soma as consultas marcadas no período pelo preço do tipo, tira o que
            já virou lançamento e desconta despesas e repasses previstos. É
            estimativa, não promessa: muda quando a agenda muda.
          </InfoHint>
        </h2>
        <p className="mt-1 text-small text-text-2">
          Estimativa com base na agenda em{" "}
          {ref.toLocaleDateString("pt-BR", { day: "2-digit", month: "long" })}.
        </p>
      </div>

      <MetricGrid columns={4}>
        <MetricCard
          label="Receita projetada"
          value={brl(data.projectedRevenueCents)}
          icon={<TrendingUp strokeWidth={1.5} />}
        />
        <MetricCard
          label="Despesa prevista"
          value={brl(data.projectedExpenseCents)}
        />
        <MetricCard
          label="Repasse projetado"
          value={brl(data.projectedPayoutCents)}
          hint={
            <InfoHint label="Como o repasse projetado é estimado">
              Aplica a regra ativa de cada profissional sobre a receita
              projetada dele. Usa sempre a base bruta, porque a taxa de cartão
              só se conhece na baixa: o valor real tende a ser um pouco menor.
            </InfoHint>
          }
        />
        <MetricCard
          label="Sobra projetada"
          value={brl(data.projectedClosingCents)}
          hint={
            <InfoHint label="O que entra na sobra projetada">
              Saldo das contas, mais a receita projetada, menos despesa, repasse
              e imposto. O imposto entra como percentual que você configura, e
              nasce zerado: confirme a alíquota com seu contador.
            </InfoHint>
          }
        />
      </MetricGrid>

      {(data.withoutPriceCount > 0 || data.noShowCount > 0) && (
        <Card className="flex flex-wrap items-center gap-x-6 gap-y-2 border-warning/40 bg-surface-warning p-4 text-small">
          <AlertTriangle
            aria-hidden
            className="size-4 shrink-0 text-warning"
            strokeWidth={1.5}
          />
          {data.withoutPriceCount > 0 && (
            <span>
              <strong>{data.withoutPriceCount}</strong>{" "}
              {data.withoutPriceCount === 1 ? "consulta" : "consultas"} sem
              preço definido, fora da projeção.{" "}
              <Link
                href="/ajustes/financeiro"
                className="rounded-sm font-semibold text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                Definir preços
              </Link>
            </span>
          )}
          {data.noShowCount > 0 && (
            <span>
              <strong>{data.noShowCount}</strong>{" "}
              {data.noShowCount === 1 ? "falta" : "faltas"} no período, fora da
              projeção.
            </span>
          )}
        </Card>
      )}

      {/*
        PONTO DE EQUILÍBRIO — rebaixado a informação secundária (Épico 28).

        Ele era um Card inteiro, com ícone colorido, título de nível 3, número
        em `text-h2` e uma barra de progresso verde atravessando a largura da
        tela. Disputava atenção de igual para igual com o fluxo de caixa, e o
        pedido do Victor na reunião de 23/07 foi o contrário: fluxo de caixa é
        o que tem que saltar aos olhos.

        Não foi REMOVIDO — continua sendo o indicador mais útil para
        consultório pequeno, e some da tela seria perder informação que alguém
        já usa. Virou uma linha de texto: mesma informação, peso de nota de
        rodapé. Sem ícone colorido, sem título, sem barra de progresso.
      */}
      <p className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5 text-small text-text-2">
        <Target aria-hidden className="size-4 self-center text-muted" strokeWidth={1.5} />
        {data.breakEven.needed === null ? (
          <span>
            Ponto de equilíbrio: cadastre as despesas recorrentes e registre um
            recebimento no período para calcular.
          </span>
        ) : (
          <span>
            Ponto de equilíbrio:{" "}
            <strong className="font-semibold tabular-nums text-text">
              {data.breakEven.needed}
            </strong>{" "}
            {data.breakEven.needed === 1 ? "consulta cobre" : "consultas cobrem"} o
            custo fixo de {brl(data.fixedCostCents)}
            {data.breakEven.covered ? (
              <> — já coberto com {data.breakEven.done} realizadas.</>
            ) : (
              <>
                {" "}
                — {data.breakEven.done} realizadas, faltam{" "}
                <strong className="font-semibold tabular-nums text-text">
                  {data.breakEven.remaining}
                </strong>
                .
              </>
            )}
          </span>
        )}
        <InfoHint label="O que é ponto de equilíbrio">
          Quantas consultas, no seu ticket médio atual, cobrem o custo fixo do
          mês. O repasse aos profissionais já está descontado, porque dinheiro
          repassado não paga o aluguel.
        </InfoHint>
      </p>

      {/* Aging: onde mora dinheiro parado. */}
      <Card className="flex flex-col gap-3 p-6">
        <h3 className="flex items-center gap-1.5 text-h3">
          Recebimentos em atraso
          <InfoHint label="Como as faixas de atraso são contadas">
            Agrupa o que está previsto por quanto tempo passou do vencimento.
            Quanto mais antiga a faixa, mais difícil de receber.
          </InfoHint>
        </h3>
        <ul className="flex flex-col divide-y divide-border">
          {data.aging.map((b) => (
            <li
              key={b.bucket}
              className="flex items-center justify-between gap-4 py-2"
            >
              <span className="text-small text-text-2">{b.label}</span>
              <span className="flex items-baseline gap-2">
                <span className="text-label text-muted">
                  {b.count} {b.count === 1 ? "lançamento" : "lançamentos"}
                </span>
                <span className="font-semibold tabular-nums">
                  {brl(b.totalCents)}
                </span>
              </span>
            </li>
          ))}
        </ul>
        {data.agingOverdueCents > 0 && (
          <p className="text-small text-text-2">
            Total vencido:{" "}
            <strong className="tabular-nums text-danger">
              {brl(data.agingOverdueCents)}
            </strong>
          </p>
        )}
      </Card>

      {/* Comparação: número sozinho não informa, variação informa. */}
      <MetricGrid columns={3}>
        <MetricCard label="Ticket médio" value={brl(data.averageTicketCents)} />
        <MetricCard
          label="Receita vs mês anterior"
          value={
            pct(data.variation.revenue.percent) ??
            brl(data.variation.revenue.deltaCents)
          }
        />
        <MetricCard
          label="Despesa vs mês anterior"
          value={
            pct(data.variation.expense.percent) ??
            brl(data.variation.expense.deltaCents)
          }
        />
      </MetricGrid>

      {/*
        Linguagem: isto é RESUMO, nunca DRE, balanço ou contabilidade.
        Prometer contabilidade cria exposição que o jurídico não revisou, e o
        produto já usa esse mesmo cuidado nos recibos ("não substituem NFS-e").
      */}
      <p className="text-small text-muted">
        Resumo gerencial para acompanhar o mês. Não é documento contábil e não
        substitui a sua contabilidade.
      </p>
    </section>
  );
}
