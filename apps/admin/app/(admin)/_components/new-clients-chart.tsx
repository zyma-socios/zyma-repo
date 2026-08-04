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
 * "A base está crescendo?" — a série de novos clientes por mês (D55).
 *
 * Trocou o MOTOR, não a visualização: eram doze `<div>` com `height` em
 * porcentagem calculada em React, são as mesmas doze barras no Recharts. O
 * que muda para quem usa é o tooltip com o valor exato e o eixo legível.
 *
 * Client component porque o Recharts mede o DOM. Recebe os dados já
 * formatados: a página continua sendo server component e nenhum helper de
 * data atravessa a fronteira.
 */
export type NewClientsPoint = {
  /** Rótulo curto do eixo ("jan"). */
  label: string;
  /** Rótulo completo do tooltip ("janeiro de 2026"). */
  fullLabel: string;
  count: number;
};

const CONFIG = {
  count: { label: "Novas clínicas", color: "var(--chart-1)" },
} satisfies ChartConfig;

export function NewClientsChart({ data }: { data: NewClientsPoint[] }) {
  return (
    <ChartContainer
      config={CONFIG}
      className="h-56"
      srFallback={
        <ul>
          {data.map((point) => (
            <li key={point.fullLabel}>
              {point.fullLabel}: {point.count}{" "}
              {point.count === 1 ? "nova clínica" : "novas clínicas"}
            </li>
          ))}
        </ul>
      }
    >
      {/* O `srFallback` acima é a rota acessível: quem usa leitor de tela lê a
          lista, e quem enxerga tem o valor impresso na própria barra — nada
          fica só no tooltip. O `accessibilityLayer` do Recharts é desligado
          pelo ChartContainer, não aqui. */}
      <BarChart data={data} margin={{ top: 20, right: 4, bottom: 0, left: 4 }}>
        <XAxis
          dataKey="label"
          tickLine={false}
          axisLine={false}
          // `preserveStartEnd` é o que troca o scroll horizontal do mobile por
          // rótulos que cabem: em 375px o Recharts descarta os que colidiriam,
          // no desktop mostra os doze.
          interval="preserveStartEnd"
          // `fill` vai por prop, não por classe: o Recharts escreve o próprio
          // `fill="#666"` no `<text>`, e utilitário do Tailwind que não existir
          // some em silêncio — o rótulo volta ao cinza de fábrica sem avisar.
          // O tamanho continua vindo do token de tipografia.
          tick={{ fill: "var(--chart-axis)", className: "text-overline" }}
        />
        {/* Eixo Y escondido: o valor de cada barra vai em cima dela, como já
            era antes — a régua lateral não acrescentaria leitura nenhuma. */}
        <YAxis hide allowDecimals={false} />
        <ChartTooltip labelKey="fullLabel" />
        <Bar
          dataKey="count"
          fill="var(--color-count)"
          radius={[4, 4, 0, 0]}
          maxBarSize={36}
          // Sem animação de entrada, por dois motivos. O Recharts anima em JS
          // (`requestAnimationFrame`), então o `prefers-reduced-motion` global
          // do theme.css — que é CSS — não o alcança: quem pediu menos
          // movimento receberia as barras crescendo mesmo assim. E as barras
          // que este gráfico substituiu nunca animaram; painel de dado não
          // ganha nada com isso.
          isAnimationActive={false}
        >
          <LabelList
            dataKey="count"
            position="top"
            fill="var(--text-2)"
            className="text-overline tabular-nums"
          />
        </Bar>
      </BarChart>
    </ChartContainer>
  );
}
