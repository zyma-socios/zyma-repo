"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { ChartNoAxesColumn, TrendingUp } from "lucide-react";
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

/* ── gráfico diário ────────────────────────────────────────────────────── */

export function DailyCashflowChart({ points }: { points: DailyPointDTO[] }) {
  const { ref, width } = useContainerWidth(720);
  const reducedMotion = usePrefersReducedMotion();
  const [active, setActive] = useState<number | null>(null);
  const uid = useId();

  const narrow = width < 480;
  const font = narrow ? AXIS_FONT_NARROW : AXIS_FONT;
  // Altura mínima legível: por aspect-ratio o gráfico encolhia para ~114px.
  const H = narrow ? 240 : 300;
  const W = Math.max(width, 280);
  const PAD = {
    top: 14,
    right: narrow ? 48 : 62,
    bottom: 34,
    left: narrow ? 48 : 62,
  };
  const innerW = Math.max(W - PAD.left - PAD.right, 10);
  const innerH = H - PAD.top - PAD.bottom;

  const hasMovement = points.some(
    (p) =>
      p.realizadoInCents !== 0 ||
      p.realizadoOutCents !== 0 ||
      p.previstoInCents !== 0 ||
      p.previstoOutCents !== 0,
  );

  // O empty state precisa olhar MOVIMENTO, não quantidade de pontos:
  // `aggregateDaily` devolve um ponto por dia do intervalo mesmo zerado, então
  // `points.length === 0` nunca acontecia e sobrava um retângulo em branco.
  if (points.length === 0 || !hasMovement) {
    return (
      <EmptyState
        icon={<TrendingUp />}
        title="Sem movimento no período"
        description="Nenhuma entrada ou saída foi lançada nas datas selecionadas. Ajuste o período ou registre um lançamento."
      />
    );
  }

  const maxBar = Math.max(
    ...points.map((p) =>
      Math.max(
        p.realizadoInCents + p.previstoInCents,
        p.realizadoOutCents + p.previstoOutCents,
      ),
    ),
  );
  const accValues = points.map((p) => p.accumulatedCents);
  const barDomain = alignedDomain(0, maxBar, 4);
  const accDomain = alignedDomain(Math.min(...accValues), Math.max(...accValues), 4);

  const slot = innerW / points.length;
  const barW = Math.max(2, Math.min(10, slot * 0.34));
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

  const describe = (p: DailyPointDTO) =>
    `${dayLabel(p.date, "d 'de' MMMM")}: entradas ${brl(p.realizadoInCents)}, previsto a receber ${brl(p.previstoInCents)}, saídas ${brl(p.realizadoOutCents)}, previsto a pagar ${brl(p.previstoOutCents)}, saldo acumulado ${brl(p.accumulatedCents)}`;

  return (
    <figure className="flex flex-col gap-2">
      {/* Duas escalas exigem rótulo explícito: barras e linha NÃO são
          comparáveis entre si. */}
      <div className="flex items-baseline justify-between gap-2 text-overline uppercase text-muted">
        <span>Esq.: movimento do dia</span>
        <span>Dir.: saldo acumulado</span>
      </div>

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
                  strokeOpacity={i === 0 ? 0.9 : 0.18}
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
                <text
                  x={W - PAD.right + 8}
                  y={y + font / 3}
                  fontSize={font}
                  fill="var(--muted)"
                  textAnchor="start"
                >
                  {brlCompact(accTick)}
                </text>
              </g>
            );
          })}

          {/* zero do saldo, quando o domínio cruza o zero */}
          {accDomain.min < 0 && accDomain.max > 0 && (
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
            const inTotal = p.realizadoInCents + p.previstoInCents;
            const outTotal = p.realizadoOutCents + p.previstoOutCents;
            return (
              <g key={p.date} opacity={active === null || isActive ? 1 : 0.55}>
                {/* entradas: realizado sólido + previsto hachurado empilhado */}
                {p.realizadoInCents > 0 && (
                  <rect
                    x={cx - barW - 1}
                    y={yBar(p.realizadoInCents)}
                    width={barW}
                    height={Math.max(baseY - yBar(p.realizadoInCents), 1)}
                    fill="var(--primary)"
                    rx="1.5"
                  />
                )}
                {p.previstoInCents > 0 && (
                  <rect
                    x={cx - barW - 1}
                    y={yBar(inTotal)}
                    width={barW}
                    height={Math.max(yBar(p.realizadoInCents) - yBar(inTotal), 1)}
                    fill={`url(#${uid}-in)`}
                    stroke="var(--primary)"
                    strokeWidth="1"
                    rx="1.5"
                  />
                )}
                {/* saídas */}
                {p.realizadoOutCents > 0 && (
                  <rect
                    x={cx + 1}
                    y={yBar(p.realizadoOutCents)}
                    width={barW}
                    height={Math.max(baseY - yBar(p.realizadoOutCents), 1)}
                    fill="var(--danger)"
                    rx="1.5"
                  />
                )}
                {p.previstoOutCents > 0 && (
                  <rect
                    x={cx + 1}
                    y={yBar(outTotal)}
                    width={barW}
                    height={Math.max(yBar(p.realizadoOutCents) - yBar(outTotal), 1)}
                    fill={`url(#${uid}-out)`}
                    stroke="var(--danger)"
                    strokeWidth="1"
                    rx="1.5"
                  />
                )}
              </g>
            );
          })}

          {/* saldo acumulado (eixo direito) */}
          <path
            d={accPath}
            fill="none"
            stroke="var(--text)"
            strokeWidth="2"
            strokeLinejoin="round"
            strokeLinecap="round"
          />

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
              <circle
                cx={cxOf(active)}
                cy={yAcc(point.accumulatedCents)}
                r="4"
                fill="var(--surface)"
                stroke="var(--text)"
                strokeWidth="2"
              />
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
                {dayLabel(p.date, narrow ? "d/MM" : "d MMM")}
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
            title={dayLabel(point.date, "d 'de' MMM")}
            x={cxOf(active!)}
            containerWidth={W}
            reducedMotion={reducedMotion}
            rows={[
              { label: "Entradas", value: brl(point.realizadoInCents), tone: "in" },
              { label: "A receber", value: brl(point.previstoInCents), tone: "in" },
              { label: "Saídas", value: brl(point.realizadoOutCents), tone: "out" },
              { label: "A pagar", value: brl(point.previstoOutCents), tone: "out" },
              { label: "Saldo", value: brl(point.accumulatedCents) },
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
        <LegendItem
          swatch={
            <svg aria-hidden viewBox="0 0 10 10" className="size-2.5">
              <defs>
                <HatchPattern id={`${uid}-legend`} color="var(--primary)" />
              </defs>
              <rect
                x="0.5"
                y="0.5"
                width="9"
                height="9"
                rx="1.5"
                fill={`url(#${uid}-legend)`}
                stroke="var(--primary)"
                strokeWidth="1"
              />
            </svg>
          }
        >
          Previsto (hachurado)
        </LegendItem>
        <LegendItem
          swatch={<span aria-hidden className="inline-block h-0.5 w-4 rounded-full bg-text" />}
        >
          Saldo acumulado (eixo direito)
        </LegendItem>
      </figcaption>

      {/* Alternativa textual real: leitores de tela navegam a tabela, não o SVG. */}
      <div className="sr-only">
        <table>
          <caption>Fluxo de caixa diário do período</caption>
          <thead>
            <tr>
              <th scope="col">Data</th>
              <th scope="col">Entradas realizadas</th>
              <th scope="col">Entradas previstas</th>
              <th scope="col">Saídas realizadas</th>
              <th scope="col">Saídas previstas</th>
              <th scope="col">Saldo acumulado</th>
            </tr>
          </thead>
          <tbody>
            {points.map((p) => (
              <tr key={`row-${p.date}`}>
                <th scope="row">{dayLabel(p.date, "dd/MM/yyyy")}</th>
                <td>{brl(p.realizadoInCents)}</td>
                <td>{brl(p.previstoInCents)}</td>
                <td>{brl(p.realizadoOutCents)}</td>
                <td>{brl(p.previstoOutCents)}</td>
                <td>{brl(p.accumulatedCents)}</td>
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
  const domain = alignedDomain(0, max, 4);
  const slot = innerW / points.length;
  const barW = Math.max(4, Math.min(18, slot * 0.32));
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
                strokeOpacity={i === 0 ? 0.9 : 0.18}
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
                  rx="2"
                />
                <rect
                  x={cx + 1}
                  y={y(p.realizadoOutCents)}
                  width={barW}
                  height={Math.max(baseY - y(p.realizadoOutCents), 0)}
                  fill="var(--danger)"
                  rx="2"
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
