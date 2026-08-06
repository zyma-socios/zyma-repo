"use client";

import * as React from "react";
import { ResponsiveContainer, Tooltip } from "recharts";
import { cn } from "./cn";

/**
 * Wrapper de gráfico do design system (D55) — camada fina sobre o Recharts,
 * no mesmo espírito do padrão de chart do shadcn: quem compõe o gráfico é o
 * call-site, e o que mora aqui é o que não pode variar por tela.
 *
 * ## O critério inegociável: cor de série vem de TOKEN
 *
 * O tipo de `ChartSeries["color"]` é `` `var(--${string})` ``. Isso não é
 * convenção nem comentário pedindo boa vontade: um literal hexadecimal **não
 * compila**. As séries vivem no `theme.css` (`--chart-1` … `--chart-5`, com
 * par claro/escuro), e é por isso que o dark mode não precisa de código —
 * troca a variável, o SVG acompanha.
 *
 * O container publica cada série como `--color-<chave>`, e o call-site escreve
 * `fill="var(--color-novos)"`. O SVG não lê classe do Tailwind; variável CSS
 * ele lê.
 *
 * ## Acessibilidade
 *
 * Gráfico é imagem: sem ajuda, um `<svg>` de barras é um buraco para quem usa
 * leitor de tela. Passe `srFallback` com os mesmos números em texto (uma lista
 * serve) — quando ele existe, o desenho vira `aria-hidden` e o fallback é a
 * única versão anunciada, sem leitura em dobro. Sem `srFallback`, o container
 * cai para `role="img"` + `aria-label`, que é o piso.
 *
 * A rota acessível é sempre TEXTO, nunca navegação de ponto no SVG: o
 * container desliga o `accessibilityLayer` do Recharts (ver o porquê no
 * `cloneElement` abaixo), e o call-site não precisa saber disso. Se o número
 * importa para quem enxerga, ele não pode viver só no tooltip — tooltip é
 * informação de mouse.
 */

export type ChartSeries = {
  /** Nome legível da série — vai para a legenda e para o tooltip. */
  label: string;
  /**
   * SÓ token. O tipo recusa hex, rgb e nome de cor em tempo de compilação.
   * Ex.: `"var(--chart-1)"`.
   */
  color: `var(--${string})`;
};

/** Mapa `dataKey` → série. A chave vira `--color-<chave>` no container. */
export type ChartConfig = Record<string, ChartSeries>;

const ChartContext = React.createContext<ChartConfig | null>(null);

/**
 * Em desenvolvimento, grita quando a série aponta para uma variável que o
 * theme.css não declara.
 *
 * O tipo garante a FORMA (`var(--algo)`), não a EXISTÊNCIA: `var(--chart-42)`
 * compila, o navegador não resolve, e o SVG cai no preto — que sobre o card
 * escuro dá 1,06:1 e simplesmente some. Falha silenciosa em cor é a mais cara
 * de achar depois, porque ninguém suspeita do token.
 */
function useAvisaTokenInexistente(config: ChartConfig) {
  React.useEffect(() => {
    if (process.env.NODE_ENV === "production" || typeof window === "undefined") return;
    const raiz = getComputedStyle(document.documentElement);
    // Sonda: em jsdom (e em qualquer ambiente sem o theme.css aplicado) NENHUM
    // token resolve, e o aviso viraria ruído em toda suíte que renderize um
    // gráfico. Sem o tema carregado, não há o que fiscalizar.
    if (!raiz.getPropertyValue("--surface").trim()) return;
    for (const [chave, serie] of Object.entries(config)) {
      const nome = serie.color.slice(4, -1).trim(); // var(--x) → --x
      if (!raiz.getPropertyValue(nome).trim()) {
        console.warn(
          `[ChartContainer] a série "${chave}" aponta para ${serie.color}, que não existe no theme.css. ` +
            `O SVG vai renderizar preto. Declare o token (light e dark) ou use uma das séries --chart-1..5.`,
        );
      }
    }
  }, [config]);
}

function useChartConfig(config?: ChartConfig): ChartConfig {
  const doContexto = React.useContext(ChartContext);
  const resolvido = config ?? doContexto;
  if (!resolvido) {
    throw new Error("Componente de gráfico usado fora de <ChartContainer>.");
  }
  return resolvido;
}

export function ChartContainer({
  config,
  children,
  className,
  style,
  ariaLabel,
  srFallback,
}: {
  config: ChartConfig;
  /** Um único gráfico do Recharts — o `ResponsiveContainer` já está aqui. */
  children: React.ReactElement;
  /** Altura é obrigatória em algum lugar: o Recharts mede o pai. Ex.: `"h-56"`. */
  className?: string;
  /** Para altura que depende do número de séries (barra horizontal). */
  style?: React.CSSProperties;
  /** Descrição do gráfico. Usado quando não há `srFallback`. */
  ariaLabel?: string;
  /** Os mesmos dados em texto, para leitor de tela. Preferível ao `ariaLabel`. */
  srFallback?: React.ReactNode;
}) {
  const styleVars = React.useMemo(() => {
    const vars: Record<string, string> = {};
    for (const [key, series] of Object.entries(config)) {
      vars[`--color-${key}`] = series.color;
    }
    return vars;
  }, [config]);

  useAvisaTokenInexistente(config);

  /*
   * `accessibilityLayer: false` FORÇADO, e forçado aqui.
   *
   * No Recharts 3 ele vem LIGADO por padrão (`CartesianChart.js:24`) e põe
   * `tabIndex={0}` + `role="application"` na `<svg>`. Dentro de um wrapper
   * `aria-hidden` isso é foco fantasma: o Tab para num elemento que o leitor
   * de tela não anuncia (WCAG 4.1.2). E dentro de `role="img"` não é melhor —
   * um elemento focável dentro de uma imagem.
   *
   * Não adianta pedir ao call-site que não passe a prop: o default já a
   * liga. Por isso o container sobrescreve, e a rota acessível é sempre a
   * textual (`srFallback`, ou `ariaLabel` no mínimo).
   */
  const grafico = React.cloneElement(
    children as React.ReactElement<{ accessibilityLayer?: boolean }>,
    { accessibilityLayer: false },
  );

  return (
    <ChartContext.Provider value={config}>
      {/* `styleVars` vem DEPOIS de `style`: assim o call-site não consegue
          redefinir `--color-<serie>` com um literal e furar por fora o
          critério de token que o TIPO garante por dentro. */}
      <div className={cn("w-full", className)} style={{ ...style, ...styleVars }}>
        <div
          className="size-full"
          {...(srFallback
            ? { "aria-hidden": true }
            : { role: "img", "aria-label": ariaLabel })}
        >
          <ResponsiveContainer width="100%" height="100%">
            {grafico}
          </ResponsiveContainer>
        </div>
        {srFallback ? <div className="sr-only">{srFallback}</div> : null}
      </div>
    </ChartContext.Provider>
  );
}

/**
 * Tooltip com o cursor já ajustado ao tema. O conteúdo padrão do Recharts traz
 * a caixa branca dele, que ignora o dark mode — por isso o `content` é sempre
 * o nosso.
 */
export function ChartTooltip({
  labelKey,
  formatValue,
  ...props
}: Omit<React.ComponentProps<typeof Tooltip>, "content"> & {
  /**
   * Campo do ponto a usar como título do tooltip, quando o rótulo do eixo é
   * abreviado. Ex.: eixo mostra "jan", tooltip mostra "janeiro de 2026".
   */
  labelKey?: string;
  formatValue?: (value: number | string | undefined) => string;
}) {
  return (
    <Tooltip
      cursor={{ fill: "var(--table-row-hover)" }}
      content={<ChartTooltipContent labelKey={labelKey} formatValue={formatValue} />}
      {...props}
    />
  );
}

/** Uma fatia do payload que o Recharts injeta no `content` do tooltip. */
type TooltipEntry = {
  dataKey?: string | number;
  name?: string | number;
  value?: number | string;
  /** O ponto inteiro da série — de onde sai o `labelKey`. */
  payload?: Record<string, unknown>;
};

const NUMBER_FMT = new Intl.NumberFormat("pt-BR");

export function ChartTooltipContent({
  active,
  payload,
  label,
  labelKey,
  config: configProp,
  formatValue = (value) =>
    typeof value === "number" ? NUMBER_FMT.format(value) : String(value ?? "—"),
}: {
  active?: boolean;
  payload?: TooltipEntry[];
  label?: string | number;
  labelKey?: string;
  /** Dispensa o contexto — usado pelos testes, que não montam o container. */
  config?: ChartConfig;
  /** Valor EXATO, formatado no locale — o gráfico aproxima, o tooltip não. */
  formatValue?: (value: number | string | undefined) => string;
}) {
  const config = useChartConfig(configProp);

  if (!active || !payload?.length) return null;

  const raw = labelKey ? payload[0]?.payload?.[labelKey] : label;
  const title = typeof raw === "string" || typeof raw === "number" ? raw : label;

  return (
    <div className="rounded-md border border-border bg-surface px-3 py-2 shadow-lift">
      {title !== undefined ? (
        <p className="mb-1 text-overline uppercase text-muted">{title}</p>
      ) : null}
      <ul className="flex flex-col gap-0.5">
        {payload.map((entry, index) => {
          const key = String(entry.dataKey ?? entry.name ?? index);
          const series = config[key];
          return (
            <li key={key} className="flex items-center gap-2 text-small text-text">
              <span
                aria-hidden
                className="size-2.5 shrink-0 rounded-full"
                style={{ background: `var(--color-${key})` }}
              />
              <span className="text-text-2">{series?.label ?? entry.name}</span>
              <span className="ml-auto font-medium tabular-nums">
                {formatValue(entry.value)}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/**
 * Reexporte o que o call-site compõe, para a tela não precisar importar
 * `recharts` direto — assim a lib fica trocável a partir de um arquivo só.
 */
export {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  Line,
  LineChart,
  XAxis,
  YAxis,
} from "recharts";
