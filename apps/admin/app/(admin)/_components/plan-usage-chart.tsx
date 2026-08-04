"use client";

import {
  Bar,
  BarChart,
  ChartContainer,
  ChartTooltip,
  LabelList,
  XAxis,
  YAxis,
  type ChartConfig,
} from "@repo/ui/chart";

/**
 * "Quais planos sustentam a base?" — assinaturas ativas por plano (D55).
 *
 * Mesma leitura de antes (barras horizontais, contagem e participação), outro
 * motor: eram `<li>` com uma `<div>` de largura em porcentagem. A participação
 * continua ao lado da barra, porque é ela que responde a pergunta — a
 * contagem sozinha não diz se o plano carrega a base.
 */
export type PlanUsagePoint = {
  /** Nome do plano, já resolvido pelo servidor. */
  name: string;
  activeCount: number;
  /** Participação no total de ativas, em % inteiro. */
  share: number;
};

const CONFIG = {
  activeCount: { label: "Assinaturas ativas", color: "var(--chart-1)" },
} satisfies ChartConfig;

const NUM_FMT = new Intl.NumberFormat("pt-BR");

export function PlanUsageChart({ data }: { data: PlanUsagePoint[] }) {
  const pontos = data.map((p) => ({
    ...p,
    rotulo: `${NUM_FMT.format(p.activeCount)} (${p.share}%)`,
  }));

  return (
    <ChartContainer
      config={CONFIG}
      className="w-full"
      // Altura POR LINHA, não fixa: a barra horizontal precisa de espaço
      // vertical proporcional ao número de planos — altura fixa gruda três e
      // espreme dez. 44px é o alvo de toque mínimo (WCAG 2.5.8).
      style={{ height: data.length * 44 + 8 }}
      srFallback={
        <ul>
          {data.map((point) => (
            <li key={point.name}>
              {point.name}: {point.activeCount}{" "}
              {point.activeCount === 1 ? "assinatura ativa" : "assinaturas ativas"} (
              {point.share}%)
            </li>
          ))}
        </ul>
      }
    >
      {/* Rota acessível pelo `srFallback` acima; o `accessibilityLayer` do
          Recharts é desligado pelo ChartContainer. */}
      <BarChart
        layout="vertical"
        data={pontos}
        margin={{ top: 4, right: 76, bottom: 0, left: 4 }}
      >
        <XAxis type="number" hide allowDecimals={false} />
        <YAxis
          type="category"
          dataKey="name"
          width={88}
          tickLine={false}
          axisLine={false}
          // Cor por prop e tamanho por classe: ver a nota em new-clients-chart.
          tick={{ fill: "var(--chart-axis)", className: "text-overline" }}
        />
        <ChartTooltip />
        <Bar
          dataKey="activeCount"
          fill="var(--color-activeCount)"
          radius={[0, 4, 4, 0]}
          maxBarSize={24}
          // Animação em JS não respeita `prefers-reduced-motion` — mesma
          // decisão do outro gráfico.
          isAnimationActive={false}
        >
          {/* Contagem E participação, como no layout que este gráfico
              substituiu. Só o "%" seria pior que o antes: com 18 assinaturas
              no total, "44%" são 8 clínicas, e a porcentagem sozinha aparenta
              uma precisão que este volume não sustenta (DESIGN-ADMIN §4). A
              pergunta do card é quais planos SUSTENTAM a base — sustentar é
              volume. Deixar o número só no tooltip o tornaria informação de
              mouse: o teclado não tem rota até ele. */}
          <LabelList
            dataKey="rotulo"
            position="right"
            fill="var(--text-2)"
            className="text-overline tabular-nums"
          />
        </Bar>
      </BarChart>
    </ChartContainer>
  );
}
