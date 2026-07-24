"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { ChartNoAxesColumn, TrendingUp } from "lucide-react";
import { rollupCashflow } from "@repo/core";
import { EmptyState } from "@/components/dashboard/empty-state";
import { brl, type DailyPointDTO, type MonthlyPointDTO } from "./types";

/**
 * Gráficos do fluxo de caixa em SVG próprio (decisão do projeto: sem lib de
 * chart, para ter controle total de tokens, contraste e acessibilidade).
 *
 * Princípios aplicados aqui:
 * - O SVG é decorativo (`aria-hidden`); quem lê tela consome a TABELA sr-only.
 *   `role="img"` fazia o leitor anunciar "imagem" e engolir os <title> internos.
 * - O SVG é desenhado em pixels reais (viewBox = tamanho medido do container),
 *   então `fontSize` 11/12 é 11/12px de verdade em qualquer largura. Com
 *   viewBox fixo + `w-full`, 10px viravam ~5px no celular.
 * - Cor só por token. Eixo/rótulo em `var(--muted)` (nunca `var(--border)`,
 *   que é divisória e tem ~1,3:1 no escuro).
 * - "Previsto" é HACHURA + contorno, não opacidade: opacidade 0.25 dava ~1,4:1.
 *
 * Épico 28 — MODOS DE VISUALIZAÇÃO. O gráfico deixou de desenhar sempre a
 * mesma coisa: a pessoa escolhe entre fluxo de caixa, só receitas, só despesas
 * e receita × despesa. Isso não é enfeite, é o que engrossa a barra — em modo
 * de série única cabe UMA barra por dia em vez de duas, e a mesma largura de
 * tela vira barra do dobro do tamanho. Nos modos sem a linha de saldo o eixo
 * da direita também some, devolvendo ~50px de área de desenho.
 */

/* ── formatação ────────────────────────────────────────────────────────── */

/** "R$ 1,2 mil" / "R$ 3,4 mi" / "R$ 850": rótulo curto para eixo Y. */
function brlCompact(cents: number): string {
  const value = cents / 100;
  const abs = Math.abs(value);
  const sign = value < 0 ? "-" : "";
  if (abs >= 1_000_000) {
    return `${sign}R$ ${(abs / 1_000_000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mi`;
  }
  if (abs >= 1_000) {
    return `${sign}R$ ${(abs / 1_000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mil`;
  }
  return `${sign}R$ ${abs.toLocaleString("pt-BR", { maximumFractionDigits: 0 })}`;
}

const dayLabel = (date: string, pattern = "d MMM") =>
  format(new Date(`${date}T12:00:00`), pattern, { locale: ptBR });

/**
 * Rótulo de um ponto, que pode ser um dia ou um BLOCO de dias (ver
 * `rollupCashflow`). "8 a 14 jul" em vez de "8 jul": um bloco rotulado com a
 * data de início mente sobre o que a barra soma.
 */
const pointLabel = (
  p: { date: string; endDate?: string },
  pattern = "d MMM",
  /* Início abreviado ("1 a 7 jul") economiza espaço no eixo, mas numa tabela
     lida em voz alta "1 a 07/07/2026" soa truncado: lá as duas pontas vêm
     completas. */
  startPattern = "d",
) =>
  p.endDate
    ? `${dayLabel(p.date, startPattern)} a ${dayLabel(p.endDate, pattern)}`
    : dayLabel(p.date, pattern);

const monthLabel = (month: string, pattern = "MMM") =>
  format(new Date(`${month}-15T12:00:00`), pattern, { locale: ptBR });

/* ── escalas ───────────────────────────────────────────────────────────── */

/** Próximo passo "redondo" (1, 2, 5 × 10^n) maior ou igual ao valor bruto. */
function niceStep(raw: number): number {
  const safe = raw > 0 ? raw : 1;
  const magnitude = 10 ** Math.floor(Math.log10(safe));
  const normalized = safe / magnitude;
  const factor = normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 5 ? 5 : 10;
  return factor * magnitude;
}

interface Domain {
  min: number;
  max: number;
  ticks: number[];
}

/**
 * Domínio com número FIXO de intervalos, para que os dois eixos Y (barras à
 * esquerda, saldo à direita) compartilhem exatamente as mesmas gridlines.
 *
 * Trata o caso degenerado (min === max, ex.: saldo zerado ou constante em todo
 * o período) abrindo folga em volta do valor. Sem isso a linha do saldo cai
 * sobre a baseline ou cola no topo, sugerindo um dado que não existe.
 */
function alignedDomain(rawMin: number, rawMax: number, intervals: number): Domain {
  let min = Math.min(rawMin, rawMax);
  let max = Math.max(rawMin, rawMax);

  if (min === max) {
    const slack = Math.abs(min) > 0 ? Math.abs(min) * 0.5 : 1_000; // R$ 10,00
    min -= slack;
    max += slack;
  }

  let step = niceStep((max - min) / intervals);
  let start = Math.floor(min / step) * step;
  // Arredondar o início para baixo pode fazer o topo não cobrir o máximo:
  // sobe o passo até caber (guarda de iterações para nunca travar).
  for (let guard = 0; start + step * intervals < max && guard < 12; guard++) {
    step = niceStep(step * 1.5);
    start = Math.floor(min / step) * step;
  }

  const ticks = Array.from({ length: intervals + 1 }, (_, i) => start + step * i);
  return { min: start, max: start + step * intervals, ticks };
}

/* ── hooks de layout ───────────────────────────────────────────────────── */

/** Largura real do container: permite desenhar o SVG em pixels 1:1. */
function useContainerWidth(fallback: number) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(fallback);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const observer = new ResizeObserver((entries) => {
      const next = entries[0]?.contentRect.width ?? 0;
      if (next > 0) setWidth(Math.round(next));
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return { ref, width };
}

function usePrefersReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReduced(query.matches);
    sync();
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, []);
  return reduced;
}

/* ── peças compartilhadas ──────────────────────────────────────────────── */

const AXIS_FONT = 12;
const AXIS_FONT_NARROW = 11;

/** Hachura diagonal usada nas barras de "previsto" (substitui opacidade). */
function HatchPattern({ id, color }: { id: string; color: string }) {
  return (
    <pattern
      id={id}
      width="6"
      height="6"
      patternUnits="userSpaceOnUse"
      patternTransform="rotate(45)"
    >
      <rect width="6" height="6" fill="var(--surface)" />
      <line x1="0" y1="0" x2="0" y2="6" stroke={color} strokeWidth="3" />
    </pattern>
  );
}

interface TooltipRow {
  label: string;
  value: string;
  tone?: "in" | "out" | "neutral";
}

/** Tooltip real (HTML), posicionado sobre o gráfico. Sem delay, com estilo. */
function ChartTooltip({
  title,
  rows,
  x,
  containerWidth,
  reducedMotion,
}: {
  title: string;
  rows: TooltipRow[];
  x: number;
  containerWidth: number;
  reducedMotion: boolean;
}) {
  const width = 200;
  const left = Math.min(Math.max(x - width / 2, 0), Math.max(containerWidth - width, 0));
  return (
    <div
      aria-hidden
      style={{ left, width }}
      className={[
        "pointer-events-none absolute top-0 z-10 rounded-md border border-border bg-surface px-3 py-2 shadow-lg",
        reducedMotion ? "" : "transition-[left] duration-150 ease-out",
      ].join(" ")}
    >
      <p className="text-label text-text">{title}</p>
      <dl className="mt-1 flex flex-col gap-0.5">
        {rows.map((row) => (
          <div key={row.label} className="flex items-baseline justify-between gap-2">
            <dt className="text-overline uppercase text-muted">{row.label}</dt>
            <dd
              className={[
                "text-small font-semibold tabular-nums",
                row.tone === "in"
                  ? "text-primary"
                  : row.tone === "out"
                    ? "text-danger"
                    : "text-text",
              ].join(" ")}
            >
              {row.value}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/**
 * Camada de alvos de foco/hover: um botão por ponto, sobreposto ao SVG.
 * Roving tabindex — 90 dias não podem virar 90 paradas de tabulação; entra-se
 * uma vez e navega-se com as setas.
 */
function FocusLayer({
  count,
  slot,
  offsetLeft,
  top,
  height,
  labelOf,
  active,
  onActive,
}: {
  count: number;
  slot: number;
  offsetLeft: number;
  top: number;
  height: number;
  labelOf: (index: number) => string;
  active: number | null;
  onActive: (index: number | null) => void;
}) {
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);

  const move = useCallback(
    (from: number, delta: number) => {
      const next = Math.min(Math.max(from + delta, 0), count - 1);
      onActive(next);
      buttons.current[next]?.focus();
    },
    [count, onActive],
  );

  return (
    <div className="absolute inset-0" style={{ pointerEvents: "none" }}>
      {Array.from({ length: count }, (_, i) => (
        <button
          key={i}
          type="button"
          ref={(node) => {
            buttons.current[i] = node;
          }}
          tabIndex={active === null ? (i === 0 ? 0 : -1) : active === i ? 0 : -1}
          aria-label={labelOf(i)}
          onFocus={() => onActive(i)}
          onBlur={() => onActive(null)}
          onMouseEnter={() => onActive(i)}
          onMouseLeave={() => onActive(null)}
          onKeyDown={(event) => {
            if (event.key === "ArrowRight") {
              event.preventDefault();
              move(i, 1);
            } else if (event.key === "ArrowLeft") {
              event.preventDefault();
              move(i, -1);
            } else if (event.key === "Home") {
              event.preventDefault();
              move(i, -count);
            } else if (event.key === "End") {
              event.preventDefault();
              move(i, count);
            } else if (event.key === "Escape") {
              onActive(null);
              event.currentTarget.blur();
            }
          }}
          style={{
            position: "absolute",
            left: offsetLeft + slot * i,
            top,
            width: slot,
            height,
            pointerEvents: "auto",
          }}
          className="rounded-sm focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
        />
      ))}
    </div>
  );
}

function LegendItem({ children, swatch }: { children: React.ReactNode; swatch: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      {swatch}
      {children}
    </span>
  );
}

/* ── modos de visualização ─────────────────────────────────────────────── */

export type CashflowMode = "fluxo" | "receitas" | "despesas" | "comparativo";

/**
 * Estado de UI, não contrato: o servidor manda a série completa e o modo só
 * escolhe o que desenhar dela. Trocar de modo não vai ao servidor, então a
 * resposta é instantânea — que é metade do motivo de o seletor existir.
 */
export const CASHFLOW_MODES: {
  value: CashflowMode;
  label: string;
  /** Frase curta sob o título: o que ESTE modo responde. */
  caption: string;
  showIn: boolean;
  showOut: boolean;
  /** Linha de saldo acumulado (e, com ela, o segundo eixo à direita). */
  showBalance: boolean;
}[] = [
  {
    value: "fluxo",
    label: "Fluxo de caixa",
    caption: "Entradas e saídas por dia, com o saldo acumulado.",
    showIn: true,
    showOut: true,
    showBalance: true,
  },
  {
    value: "receitas",
    label: "Receitas",
    caption: "Só o que entrou e o que ainda está previsto entrar.",
    showIn: true,
    showOut: false,
    showBalance: false,
  },
  {
    value: "despesas",
    label: "Despesas",
    caption: "Só o que saiu e o que ainda está previsto sair.",
    showIn: false,
    showOut: true,
    showBalance: false,
  },
  {
    value: "comparativo",
    label: "Receita × despesa",
    caption: "As duas lado a lado, sem a linha de saldo atrapalhar.",
    showIn: true,
    showOut: true,
    showBalance: false,
  },
];

export const cashflowMode = (value: CashflowMode) =>
  CASHFLOW_MODES.find((m) => m.value === value) ?? CASHFLOW_MODES[0]!;

/**
 * Seletor de modo em rádios NATIVOS escondidos sob os rótulos.
 *
 * Poderia ser um `role="radiogroup"` com botões e `aria-checked`, mas aí eu
 * teria que reimplementar navegação por setas, `roving tabindex` e o
 * anúncio de "2 de 4" — tudo isso o rádio nativo já faz, em qualquer leitor
 * de tela, de graça. O input fica com `sr-only` e o visual mora no `<label>`,
 * que continua sendo um alvo de toque de 44px.
 */
export function CashflowModePicker({
  value,
  onChange,
  idPrefix,
}: {
  value: CashflowMode;
  onChange: (mode: CashflowMode) => void;
  idPrefix: string;
}) {
  return (
    <fieldset className="min-w-0">
      <legend className="sr-only">Forma de visualização do gráfico</legend>
      {/* Rola de lado só se não couber; em 375px os quatro quebram em duas
          linhas em vez de virar carrossel escondido. */}
      <div className="flex flex-wrap gap-1 rounded-md border border-border bg-surface-2 p-1">
        {CASHFLOW_MODES.map((mode) => {
          const checked = mode.value === value;
          return (
            <label
              key={mode.value}
              htmlFor={`${idPrefix}-${mode.value}`}
              className={[
                "inline-flex min-h-11 cursor-pointer items-center justify-center rounded-sm px-3 text-label transition-colors",
                "has-[:focus-visible]:outline-none has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring",
                checked
                  ? "bg-primary text-on-primary"
                  : "text-text-2 hover:bg-surface hover:text-text",
              ].join(" ")}
            >
              <input
                id={`${idPrefix}-${mode.value}`}
                type="radio"
                name={`${idPrefix}-modo`}
                value={mode.value}
                checked={checked}
                onChange={() => onChange(mode.value)}
                className="sr-only"
              />
              {mode.label}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

/* ── gráfico diário ────────────────────────────────────────────────────── */

export function DailyCashflowChart({
  points: dailyPoints,
  mode = "fluxo",
}: {
  points: DailyPointDTO[];
  mode?: CashflowMode;
}) {
  const { ref, width } = useContainerWidth(720);
  const reducedMotion = usePrefersReducedMotion();
  const [active, setActive] = useState<number | null>(null);
  const uid = useId();

  const spec = cashflowMode(mode);
  const singleSeries = spec.showIn !== spec.showOut;

  const narrow = width < 480;

  /*
   * AGRUPAMENTO NO CELULAR — a outra metade de "barras mais grossas".
   *
   * Um mês inteiro num aparelho de 375px deixa ~213px de área de desenho:
   * 6,9px por dia, para DUAS barras. Nenhum fator de largura conserta isso —
   * não existe pixel para distribuir. Engrossar de verdade exige mostrar
   * menos pontos, e é o que o bloco semanal faz: cinco barras de ~20px no
   * lugar de trinta e uma de 2,9px.
   *
   * O corte é por LARGURA DISPONÍVEL, não por "é celular": um tablet estreito
   * ou uma janela espremida têm o mesmo problema. E o agrupamento não muda
   * nenhum total — `rollupCashflow` é somatório de fluxo com saldo do último
   * dia, provado em cashflow.test.ts.
   */
  const { points, blockDays } = useMemo(() => {
    /*
     * O gatilho é a barra ficar FINA DEMAIS (menos de 6px), não "é celular".
     * Assim o desktop com um mês continua diário — 8px por barra é legível e é
     * exatamente o que a reunião viu — e só agrupa quem realmente não tem
     * pixel: o telefone, ou uma janela espremida, ou um período de 12 meses.
     */
    const seriesPerSlot = singleSeries ? 1 : 2;
    const minSlot = seriesPerSlot * 6 + 3;
    const drawable = Math.max(width - (narrow ? 96 : 124), 120);
    const maxPoints = Math.max(4, Math.floor(drawable / minSlot));
    if (dailyPoints.length <= maxPoints) {
      return { points: dailyPoints, blockDays: 1 };
    }

    /*
     * Agrupa em SEMANAS, não em "o menor bloco que couber". Um bloco de 3 dias
     * não quer dizer nada para quem administra consultório; uma semana quer, e
     * o eixo passa a se ler como calendário. Só passa de 7 quando nem a semana
     * cabe (o caso de um período de um ano).
     */
    const size =
      Math.ceil(dailyPoints.length / 7) <= maxPoints
        ? 7
        : Math.ceil(dailyPoints.length / maxPoints / 7) * 7;
    return { points: rollupCashflow(dailyPoints, size), blockDays: size };
  }, [dailyPoints, narrow, singleSeries, width]);

  const grouped = blockDays > 1;
  const font = narrow ? AXIS_FONT_NARROW : AXIS_FONT;
  // Altura mínima legível: por aspect-ratio o gráfico encolhia para ~114px.
  // Épico 28: o gráfico virou o topo do painel, então ganhou altura — a queixa
  // era justamente "barra fina", e barra fina e baixa some duas vezes.
  const H = narrow ? 260 : 340;
  const W = Math.max(width, 280);
  const PAD = {
    top: 14,
    // Sem linha de saldo não existe segundo eixo: ~50px voltam para o desenho.
    right: spec.showBalance ? (narrow ? 48 : 62) : 14,
    bottom: 34,
    left: narrow ? 48 : 62,
  };
  const innerW = Math.max(W - PAD.left - PAD.right, 10);
  const innerH = H - PAD.top - PAD.bottom;

  const inOf = (p: DailyPointDTO) => p.realizadoInCents + p.previstoInCents;
  const outOf = (p: DailyPointDTO) => p.realizadoOutCents + p.previstoOutCents;

  // Movimento DO MODO, não do período: em "Despesas", um mês só de receitas
  // tem movimento e mesmo assim não há nada para desenhar. Sem este recorte a
  // tela mostraria eixos vazios e deixaria a pessoa procurando a barra.
  const hasMovement = points.some(
    (p) => (spec.showIn && inOf(p) !== 0) || (spec.showOut && outOf(p) !== 0),
  );

  // O empty state precisa olhar MOVIMENTO, não quantidade de pontos:
  // `aggregateDaily` devolve um ponto por dia do intervalo mesmo zerado, então
  // `points.length === 0` nunca acontecia e sobrava um retângulo em branco.
  if (points.length === 0 || !hasMovement) {
    return (
      <EmptyState
        icon={<TrendingUp />}
        title={
          spec.showIn && spec.showOut
            ? "Sem movimento no período"
            : spec.showIn
              ? "Nenhuma receita no período"
              : "Nenhuma despesa no período"
        }
        description={
          spec.showIn && spec.showOut
            ? "Nenhuma entrada ou saída foi lançada nas datas selecionadas. Ajuste o período ou registre um lançamento."
            : "Ajuste o período, troque a forma de visualização ou registre um lançamento."
        }
      />
    );
  }

  const maxBar = Math.max(
    ...points.map((p) =>
      Math.max(spec.showIn ? inOf(p) : 0, spec.showOut ? outOf(p) : 0),
    ),
  );
  const accValues = points.map((p) => p.accumulatedCents);
  // Menos gridlines que o Épico 16 (4 → 3): o pedido foi "menos cara de
  // planilha", e linha horizontal é exatamente o que faz gráfico parecer
  // tabela. Três intervalos ainda dão referência para ler altura.
  const INTERVALS = 3;
  const barDomain = alignedDomain(0, maxBar, INTERVALS);
  const accDomain = alignedDomain(
    Math.min(...accValues),
    Math.max(...accValues),
    INTERVALS,
  );

  const slot = innerW / points.length;
  /*
   * A queixa da reunião: "as barras são finas". Eram — `slot * 0.34` com teto
   * de 10px, com DUAS barras disputando o mesmo slot.
   *
   * Agora a largura depende de quantas séries o modo desenha. Série única
   * ocupa o slot quase inteiro (0,62 com teto de 34px); duas séries dividem
   * (0,42 cada, teto 22px) e ainda assim ficam bem mais grossas que antes,
   * porque o teto subiu e o fator também.
   */
  const barW = singleSeries
    ? Math.max(3, Math.min(34, slot * 0.62))
    : Math.max(2, Math.min(22, slot * 0.42));
  const baseY = PAD.top + innerH;

  const yBar = (v: number) =>
    baseY - ((v - barDomain.min) / (barDomain.max - barDomain.min)) * innerH;
  const yAcc = (v: number) =>
    baseY - ((v - accDomain.min) / (accDomain.max - accDomain.min)) * innerH;
  const cxOf = (i: number) => PAD.left + slot * i + slot / 2;

  const accPath = points
    .map((p, i) => `${i === 0 ? "M" : "L"}${cxOf(i).toFixed(1)},${yAcc(p.accumulatedCents).toFixed(1)}`)
    .join(" ");

  // Menos rótulos no eixo X quando não cabem, mas nunca só as pontas.
  const labelEvery = Math.max(1, Math.ceil(points.length / Math.max(3, Math.floor(innerW / 58))));

  const point = active !== null ? points[active] : undefined;

  /**
   * Descrição por dia para o leitor de tela. Segue o MODO: anunciar saída em
   * "Receitas" descreveria um desenho que não está na tela.
   */
  const describe = (p: DailyPointDTO) => {
    const parts = [pointLabel(p, "d 'de' MMMM", "d 'de' MMMM")];
    if (spec.showIn) {
      parts.push(
        `entradas ${brl(p.realizadoInCents)}`,
        `previsto a receber ${brl(p.previstoInCents)}`,
      );
    }
    if (spec.showOut) {
      parts.push(
        `saídas ${brl(p.realizadoOutCents)}`,
        `previsto a pagar ${brl(p.previstoOutCents)}`,
      );
    }
    if (spec.showBalance) parts.push(`saldo acumulado ${brl(p.accumulatedCents)}`);
    return `${parts[0]}: ${parts.slice(1).join(", ")}`;
  };

  /** Área sob a linha de saldo: fecha na baseline e volta ao começo. */
  const accArea = spec.showBalance
    ? `${points
        .map(
          (p, i) =>
            `${i === 0 ? "M" : "L"}${cxOf(i).toFixed(1)},${yAcc(p.accumulatedCents).toFixed(1)}`,
        )
        .join(" ")} L${cxOf(points.length - 1).toFixed(1)},${baseY} L${cxOf(0).toFixed(1)},${baseY} Z`
    : "";

  return (
    <figure className="flex flex-col gap-2">
      {/* Duas escalas exigem rótulo explícito: barras e linha NÃO são
          comparáveis entre si. Sem a linha de saldo não há segunda escala, e
          a legenda de eixo vira ruído — some junto. */}
      {spec.showBalance && (
        <div className="flex items-baseline justify-between gap-2 text-overline uppercase text-muted">
          <span>Esq.: movimento do dia</span>
          <span>Dir.: saldo acumulado</span>
        </div>
      )}

      <div ref={ref} className="relative w-full">
        <svg
          aria-hidden
          width={W}
          height={H}
          viewBox={`0 0 ${W} ${H}`}
          className="block w-full"
        >
          <defs>
            <HatchPattern id={`${uid}-in`} color="var(--primary)" />
            <HatchPattern id={`${uid}-out`} color="var(--danger)" />
            {/* Preenchimento da área do saldo: some ao chegar na baseline. */}
            <linearGradient id={`${uid}-acc`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--text)" stopOpacity="0.1" />
              <stop offset="100%" stopColor="var(--text)" stopOpacity="0" />
            </linearGradient>
          </defs>

          {/* gridlines + eixo esquerdo (movimento) e direito (saldo) */}
          {barDomain.ticks.map((tick, i) => {
            const y = yBar(tick);
            const accTick = accDomain.ticks[i] ?? 0;
            return (
              <g key={tick}>
                <line
                  x1={PAD.left}
                  y1={y}
                  x2={W - PAD.right}
                  y2={y}
                  stroke="var(--muted)"
                  strokeOpacity={i === 0 ? 0.9 : 0.14}
                  strokeWidth="1"
                />
                <text
                  x={PAD.left - 8}
                  y={y + font / 3}
                  fontSize={font}
                  fill="var(--muted)"
                  textAnchor="end"
                >
                  {brlCompact(tick)}
                </text>
                {spec.showBalance && (
                  <text
                    x={W - PAD.right + 8}
                    y={y + font / 3}
                    fontSize={font}
                    fill="var(--muted)"
                    textAnchor="start"
                  >
                    {brlCompact(accTick)}
                  </text>
                )}
              </g>
            );
          })}

          {/* A área vem ANTES das barras: fica atrás delas e não rouba
              contraste de nada — o Épico 16 brigou justamente por isso. */}
          {spec.showBalance && (
            <path d={accArea} fill={`url(#${uid}-acc)`} stroke="none" />
          )}

          {/* zero do saldo, quando o domínio cruza o zero */}
          {spec.showBalance && accDomain.min < 0 && accDomain.max > 0 && (
            <line
              x1={PAD.left}
              y1={yAcc(0)}
              x2={W - PAD.right}
              y2={yAcc(0)}
              stroke="var(--muted)"
              strokeDasharray="2 4"
              strokeWidth="1"
            />
          )}

          {points.map((p, i) => {
            const cx = cxOf(i);
            const isActive = active === i;
            const inTotal = inOf(p);
            const outTotal = outOf(p);
            /*
             * Série única fica CENTRADA no slot; duas séries se encostam nos
             * lados do centro. Sem isso, o modo "Receitas" desenharia a barra
             * grossa deslocada para a esquerda, desalinhada do rótulo do dia.
             */
            const xIn = singleSeries ? cx - barW / 2 : cx - barW - 1;
            const xOut = singleSeries ? cx - barW / 2 : cx + 1;
            // Topo arredondado proporcional à barra: 1,5px numa barra de 30px
            // é canto vivo, e canto vivo é metade da "cara de planilha".
            const rx = Math.min(4, barW / 3);
            return (
              <g key={p.date} opacity={active === null || isActive ? 1 : 0.55}>
                {/* entradas: realizado sólido + previsto hachurado empilhado */}
                {spec.showIn && p.realizadoInCents > 0 && (
                  <rect
                    x={xIn}
                    y={yBar(p.realizadoInCents)}
                    width={barW}
                    height={Math.max(baseY - yBar(p.realizadoInCents), 1)}
                    fill="var(--primary)"
                    rx={rx}
                  />
                )}
                {spec.showIn && p.previstoInCents > 0 && (
                  <rect
                    x={xIn}
                    y={yBar(inTotal)}
                    width={barW}
                    height={Math.max(yBar(p.realizadoInCents) - yBar(inTotal), 1)}
                    fill={`url(#${uid}-in)`}
                    stroke="var(--primary)"
                    strokeWidth="1"
                    rx={rx}
                  />
                )}
                {/* saídas */}
                {spec.showOut && p.realizadoOutCents > 0 && (
                  <rect
                    x={xOut}
                    y={yBar(p.realizadoOutCents)}
                    width={barW}
                    height={Math.max(baseY - yBar(p.realizadoOutCents), 1)}
                    fill="var(--danger)"
                    rx={rx}
                  />
                )}
                {spec.showOut && p.previstoOutCents > 0 && (
                  <rect
                    x={xOut}
                    y={yBar(outTotal)}
                    width={barW}
                    height={Math.max(yBar(p.realizadoOutCents) - yBar(outTotal), 1)}
                    fill={`url(#${uid}-out)`}
                    stroke="var(--danger)"
                    strokeWidth="1"
                    rx={rx}
                  />
                )}
              </g>
            );
          })}

          {/* saldo acumulado (eixo direito) */}
          {spec.showBalance && (
            <path
              d={accPath}
              fill="none"
              stroke="var(--text)"
              strokeWidth="2.5"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          )}

          {active !== null && point && (
            <>
              <line
                x1={cxOf(active)}
                y1={PAD.top}
                x2={cxOf(active)}
                y2={baseY}
                stroke="var(--muted)"
                strokeWidth="1"
              />
              {spec.showBalance && (
                <circle
                  cx={cxOf(active)}
                  cy={yAcc(point.accumulatedCents)}
                  r="4"
                  fill="var(--surface)"
                  stroke="var(--text)"
                  strokeWidth="2"
                />
              )}
            </>
          )}

          {/* eixo X */}
          {points.map((p, i) =>
            i % labelEvery === 0 ? (
              <text
                key={`x-${p.date}`}
                x={cxOf(i)}
                y={H - 12}
                fontSize={font}
                fill="var(--muted)"
                textAnchor="middle"
              >
                {pointLabel(p, narrow ? "d/MM" : "d MMM")}
              </text>
            ) : null,
          )}
        </svg>

        <FocusLayer
          count={points.length}
          slot={slot}
          offsetLeft={PAD.left}
          top={PAD.top}
          height={innerH}
          labelOf={(i) => describe(points[i]!)}
          active={active}
          onActive={setActive}
        />

        {point && (
          <ChartTooltip
            title={pointLabel(point, "d 'de' MMM")}
            x={cxOf(active!)}
            containerWidth={W}
            reducedMotion={reducedMotion}
            rows={[
              ...(spec.showIn
                ? ([
                    { label: "Entradas", value: brl(point.realizadoInCents), tone: "in" },
                    { label: "A receber", value: brl(point.previstoInCents), tone: "in" },
                  ] as TooltipRow[])
                : []),
              ...(spec.showOut
                ? ([
                    { label: "Saídas", value: brl(point.realizadoOutCents), tone: "out" },
                    { label: "A pagar", value: brl(point.previstoOutCents), tone: "out" },
                  ] as TooltipRow[])
                : []),
              ...(spec.showBalance
                ? ([{ label: "Saldo", value: brl(point.accumulatedCents) }] as TooltipRow[])
                : []),
            ]}
          />
        )}
      </div>

      <figcaption className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-small text-text-2">
        {spec.showIn && (
          <LegendItem
            swatch={<span aria-hidden className="inline-block size-2.5 rounded-[3px] bg-primary" />}
          >
            Entradas realizadas
          </LegendItem>
        )}
        {spec.showOut && (
          <LegendItem
            swatch={<span aria-hidden className="inline-block size-2.5 rounded-[3px] bg-danger" />}
          >
            Saídas realizadas
          </LegendItem>
        )}
        <LegendItem
          swatch={
            <svg aria-hidden viewBox="0 0 10 10" className="size-2.5">
              <defs>
                <HatchPattern
                  id={`${uid}-legend`}
                  color={spec.showIn ? "var(--primary)" : "var(--danger)"}
                />
              </defs>
              <rect
                x="0.5"
                y="0.5"
                width="9"
                height="9"
                rx="1.5"
                fill={`url(#${uid}-legend)`}
                stroke={spec.showIn ? "var(--primary)" : "var(--danger)"}
                strokeWidth="1"
              />
            </svg>
          }
        >
          Previsto (hachurado)
        </LegendItem>
        {spec.showBalance && (
          <LegendItem
            swatch={<span aria-hidden className="inline-block h-0.5 w-4 rounded-full bg-text" />}
          >
            Saldo acumulado (eixo direito)
          </LegendItem>
        )}
        {/* Avisar que a barra soma vários dias não é detalhe: sem isso a
            pessoa lê a altura como sendo de um dia e conclui que o movimento
            foi sete vezes maior do que foi. */}
        {grouped && (
          <span className="text-muted">
            Cada barra soma {blockDays === 7 ? "uma semana" : `${blockDays} dias`}{" "}
            (a tela não comporta um dia por barra).
          </span>
        )}
      </figcaption>

      {/* Alternativa textual real: leitores de tela navegam a tabela, não o
          SVG. As colunas seguem o MODO — a tabela é a alternativa DESTE
          desenho, não um dump do payload. */}
      <div className="sr-only">
        <table>
          <caption>
            {spec.label} {grouped ? "por bloco de dias" : "por dia"} no período
          </caption>
          <thead>
            <tr>
              <th scope="col">{grouped ? "Período" : "Data"}</th>
              {spec.showIn && <th scope="col">Entradas realizadas</th>}
              {spec.showIn && <th scope="col">Entradas previstas</th>}
              {spec.showOut && <th scope="col">Saídas realizadas</th>}
              {spec.showOut && <th scope="col">Saídas previstas</th>}
              {spec.showBalance && <th scope="col">Saldo acumulado</th>}
            </tr>
          </thead>
          <tbody>
            {points.map((p) => (
              <tr key={`row-${p.date}`}>
                <th scope="row">{pointLabel(p, "dd/MM/yyyy", "dd/MM/yyyy")}</th>
                {spec.showIn && <td>{brl(p.realizadoInCents)}</td>}
                {spec.showIn && <td>{brl(p.previstoInCents)}</td>}
                {spec.showOut && <td>{brl(p.realizadoOutCents)}</td>}
                {spec.showOut && <td>{brl(p.previstoOutCents)}</td>}
                {spec.showBalance && <td>{brl(p.accumulatedCents)}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  );
}

/* ── comparativo mensal ────────────────────────────────────────────────── */

export function MonthlyComparisonChart({ points }: { points: MonthlyPointDTO[] }) {
  const { ref, width } = useContainerWidth(720);
  const reducedMotion = usePrefersReducedMotion();
  const [active, setActive] = useState<number | null>(null);

  const narrow = width < 480;
  const font = narrow ? AXIS_FONT_NARROW : AXIS_FONT;
  const H = narrow ? 240 : 300;
  const W = Math.max(width, 280);
  const PAD = { top: 14, right: 12, bottom: 34, left: narrow ? 52 : 66 };
  const innerW = Math.max(W - PAD.left - PAD.right, 10);
  const innerH = H - PAD.top - PAD.bottom;

  const hasMovement = points.some(
    (p) => p.realizadoInCents !== 0 || p.realizadoOutCents !== 0,
  );

  if (points.length === 0 || !hasMovement) {
    return (
      <EmptyState
        icon={<ChartNoAxesColumn />}
        title="Sem histórico para comparar"
        description="Ainda não há entradas ou saídas realizadas nos últimos 12 meses."
      />
    );
  }

  const max = Math.max(
    ...points.map((p) => Math.max(p.realizadoInCents, p.realizadoOutCents)),
  );
  // Mesma régua do gráfico diário (Épico 28): três intervalos e barra mais
  // grossa. Dois gráficos na mesma tela com pesos de traço diferentes é o que
  // faz um parecer "o de verdade" e o outro, rascunho.
  const domain = alignedDomain(0, max, 3);
  const slot = innerW / points.length;
  const barW = Math.max(4, Math.min(26, slot * 0.42));
  const baseY = PAD.top + innerH;
  const y = (v: number) => baseY - ((v - domain.min) / (domain.max - domain.min)) * innerH;
  const cxOf = (i: number) => PAD.left + slot * i + slot / 2;

  const labelEvery = Math.max(1, Math.ceil(points.length / Math.max(3, Math.floor(innerW / 44))));
  const point = active !== null ? points[active] : undefined;

  const describe = (p: MonthlyPointDTO) =>
    `${monthLabel(p.month, "MMMM 'de' yyyy")}: entradas ${brl(p.realizadoInCents)}, saídas ${brl(p.realizadoOutCents)}, resultado ${brl(p.resultCents)}`;

  return (
    <figure className="flex flex-col gap-2">
      <div className="text-overline uppercase text-muted">Valores realizados por mês</div>

      <div ref={ref} className="relative w-full">
        <svg
          aria-hidden
          width={W}
          height={H}
          viewBox={`0 0 ${W} ${H}`}
          className="block w-full"
        >
          {domain.ticks.map((tick, i) => (
            <g key={tick}>
              <line
                x1={PAD.left}
                y1={y(tick)}
                x2={W - PAD.right}
                y2={y(tick)}
                stroke="var(--muted)"
                strokeOpacity={i === 0 ? 0.9 : 0.14}
                strokeWidth="1"
              />
              <text
                x={PAD.left - 8}
                y={y(tick) + font / 3}
                fontSize={font}
                fill="var(--muted)"
                textAnchor="end"
              >
                {brlCompact(tick)}
              </text>
            </g>
          ))}

          {points.map((p, i) => {
            const cx = cxOf(i);
            const isActive = active === i;
            return (
              <g key={p.month} opacity={active === null || isActive ? 1 : 0.55}>
                <rect
                  x={cx - barW - 1}
                  y={y(p.realizadoInCents)}
                  width={barW}
                  height={Math.max(baseY - y(p.realizadoInCents), 0)}
                  fill="var(--primary)"
                  rx={Math.min(4, barW / 3)}
                />
                <rect
                  x={cx + 1}
                  y={y(p.realizadoOutCents)}
                  width={barW}
                  height={Math.max(baseY - y(p.realizadoOutCents), 0)}
                  fill="var(--danger)"
                  rx={Math.min(4, barW / 3)}
                />
              </g>
            );
          })}

          {points.map((p, i) =>
            i % labelEvery === 0 ? (
              <text
                key={`x-${p.month}`}
                x={cxOf(i)}
                y={H - 12}
                fontSize={font}
                fill="var(--muted)"
                textAnchor="middle"
              >
                {monthLabel(p.month)}
              </text>
            ) : null,
          )}
        </svg>

        <FocusLayer
          count={points.length}
          slot={slot}
          offsetLeft={PAD.left}
          top={PAD.top}
          height={innerH}
          labelOf={(i) => describe(points[i]!)}
          active={active}
          onActive={setActive}
        />

        {point && (
          <ChartTooltip
            title={monthLabel(point.month, "MMMM 'de' yyyy")}
            x={cxOf(active!)}
            containerWidth={W}
            reducedMotion={reducedMotion}
            rows={[
              { label: "Entradas", value: brl(point.realizadoInCents), tone: "in" },
              { label: "Saídas", value: brl(point.realizadoOutCents), tone: "out" },
              { label: "Resultado", value: brl(point.resultCents) },
            ]}
          />
        )}
      </div>

      <figcaption className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-small text-text-2">
        <LegendItem
          swatch={<span aria-hidden className="inline-block size-2.5 rounded-[3px] bg-primary" />}
        >
          Entradas realizadas
        </LegendItem>
        <LegendItem
          swatch={<span aria-hidden className="inline-block size-2.5 rounded-[3px] bg-danger" />}
        >
          Saídas realizadas
        </LegendItem>
      </figcaption>

      <div className="sr-only">
        <table>
          <caption>Comparativo mensal dos últimos 12 meses</caption>
          <thead>
            <tr>
              <th scope="col">Mês</th>
              <th scope="col">Entradas realizadas</th>
              <th scope="col">Saídas realizadas</th>
              <th scope="col">Resultado</th>
            </tr>
          </thead>
          <tbody>
            {points.map((p) => (
              <tr key={`row-${p.month}`}>
                <th scope="row">{monthLabel(p.month, "MMMM 'de' yyyy")}</th>
                <td>{brl(p.realizadoInCents)}</td>
                <td>{brl(p.realizadoOutCents)}</td>
                <td>{brl(p.resultCents)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  );
}
