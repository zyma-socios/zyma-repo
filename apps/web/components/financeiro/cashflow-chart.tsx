"use client";

import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { brl, type DailyPointDTO, type MonthlyPointDTO } from "./types";

/**
 * Gráficos do fluxo de caixa em SVG próprio (sem lib de chart): barras de
 * entrada/saída (realizado sólido, previsto translúcido) + linha do saldo
 * realizado acumulado. Cores dos tokens do DS (primary/danger/text).
 */

const W = 720;
const H = 220;
const PAD = { top: 12, right: 8, bottom: 22, left: 8 };

export function DailyCashflowChart({ points }: { points: DailyPointDTO[] }) {
  if (points.length === 0) return null;

  const innerW = W - PAD.left - PAD.right;
  const innerH = H - PAD.top - PAD.bottom;
  const maxBar = Math.max(
    1,
    ...points.map((p) =>
      Math.max(
        p.realizadoInCents + p.previstoInCents,
        p.realizadoOutCents + p.previstoOutCents,
      ),
    ),
  );
  const accValues = points.map((p) => p.accumulatedCents);
  const accMin = Math.min(0, ...accValues);
  const accMax = Math.max(1, ...accValues);
  const slot = innerW / points.length;
  const barW = Math.max(2, Math.min(10, slot * 0.32));

  const yBar = (v: number) => PAD.top + innerH - (v / maxBar) * innerH;
  const yAcc = (v: number) =>
    PAD.top + innerH - ((v - accMin) / (accMax - accMin)) * innerH;

  const accPath = points
    .map((p, i) => {
      const x = PAD.left + slot * i + slot / 2;
      return `${i === 0 ? "M" : "L"}${x.toFixed(1)},${yAcc(p.accumulatedCents).toFixed(1)}`;
    })
    .join(" ");

  const firstLabel = format(new Date(`${points[0]!.date}T12:00:00`), "d MMM", {
    locale: ptBR,
  });
  const lastLabel = format(
    new Date(`${points[points.length - 1]!.date}T12:00:00`),
    "d MMM",
    { locale: ptBR },
  );

  return (
    <figure className="flex flex-col gap-2">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label="Fluxo de caixa diário do período: entradas, saídas e saldo acumulado"
        className="w-full"
      >
        {/* linha de base */}
        <line
          x1={PAD.left}
          y1={PAD.top + innerH}
          x2={W - PAD.right}
          y2={PAD.top + innerH}
          stroke="var(--border)"
          strokeWidth="1"
        />
        {points.map((p, i) => {
          const cx = PAD.left + slot * i + slot / 2;
          const inTotal = p.realizadoInCents + p.previstoInCents;
          const outTotal = p.realizadoOutCents + p.previstoOutCents;
          return (
            <g key={p.date}>
              <title>
                {`${format(new Date(`${p.date}T12:00:00`), "dd/MM")}: entradas ${brl(p.realizadoInCents)} (previsto ${brl(p.previstoInCents)}), saídas ${brl(p.realizadoOutCents)} (previsto ${brl(p.previstoOutCents)}), saldo ${brl(p.accumulatedCents)}`}
              </title>
              {/* entradas: previsto (fundo translúcido) + realizado (sólido) */}
              {inTotal > 0 ? (
                <rect
                  x={cx - barW - 1}
                  y={yBar(inTotal)}
                  width={barW}
                  height={PAD.top + innerH - yBar(inTotal)}
                  fill="var(--primary)"
                  opacity="0.25"
                  rx="1.5"
                />
              ) : null}
              {p.realizadoInCents > 0 ? (
                <rect
                  x={cx - barW - 1}
                  y={yBar(p.realizadoInCents)}
                  width={barW}
                  height={PAD.top + innerH - yBar(p.realizadoInCents)}
                  fill="var(--primary)"
                  rx="1.5"
                />
              ) : null}
              {/* saídas */}
              {outTotal > 0 ? (
                <rect
                  x={cx + 1}
                  y={yBar(outTotal)}
                  width={barW}
                  height={PAD.top + innerH - yBar(outTotal)}
                  fill="var(--danger)"
                  opacity="0.25"
                  rx="1.5"
                />
              ) : null}
              {p.realizadoOutCents > 0 ? (
                <rect
                  x={cx + 1}
                  y={yBar(p.realizadoOutCents)}
                  width={barW}
                  height={PAD.top + innerH - yBar(p.realizadoOutCents)}
                  fill="var(--danger)"
                  rx="1.5"
                />
              ) : null}
            </g>
          );
        })}
        {/* saldo acumulado */}
        <path
          d={accPath}
          fill="none"
          stroke="var(--text)"
          strokeWidth="1.5"
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        <text
          x={PAD.left}
          y={H - 6}
          fontSize="10"
          fill="var(--muted)"
        >
          {firstLabel}
        </text>
        <text
          x={W - PAD.right}
          y={H - 6}
          fontSize="10"
          fill="var(--muted)"
          textAnchor="end"
        >
          {lastLabel}
        </text>
      </svg>
      <figcaption className="flex flex-wrap items-center gap-4 text-xs text-text-2">
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden className="inline-block size-2.5 rounded-[3px] bg-primary" />
          Entradas
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden className="inline-block size-2.5 rounded-[3px] bg-danger" />
          Saídas
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden className="inline-block size-2.5 rounded-[3px] bg-primary/25" />
          Previsto
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span
            aria-hidden
            className="inline-block h-0.5 w-4 rounded-full bg-text"
          />
          Saldo acumulado
        </span>
      </figcaption>
    </figure>
  );
}

export function MonthlyComparisonChart({ points }: { points: MonthlyPointDTO[] }) {
  if (points.length === 0) return null;

  const innerW = W - PAD.left - PAD.right;
  const innerH = H - PAD.top - PAD.bottom;
  const max = Math.max(
    1,
    ...points.map((p) => Math.max(p.realizadoInCents, p.realizadoOutCents)),
  );
  const slot = innerW / points.length;
  const barW = Math.max(4, Math.min(16, slot * 0.3));
  const y = (v: number) => PAD.top + innerH - (v / max) * innerH;

  const monthLabel = (m: string) =>
    format(new Date(`${m}-15T12:00:00`), "MMM", { locale: ptBR });

  return (
    <figure className="flex flex-col gap-2">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label="Comparativo mensal dos últimos 12 meses: entradas e saídas realizadas"
        className="w-full"
      >
        <line
          x1={PAD.left}
          y1={PAD.top + innerH}
          x2={W - PAD.right}
          y2={PAD.top + innerH}
          stroke="var(--border)"
          strokeWidth="1"
        />
        {points.map((p, i) => {
          const cx = PAD.left + slot * i + slot / 2;
          return (
            <g key={p.month}>
              <title>
                {`${monthLabel(p.month)}: entradas ${brl(p.realizadoInCents)}, saídas ${brl(p.realizadoOutCents)}, resultado ${brl(p.resultCents)}`}
              </title>
              <rect
                x={cx - barW - 1}
                y={y(p.realizadoInCents)}
                width={barW}
                height={PAD.top + innerH - y(p.realizadoInCents)}
                fill="var(--primary)"
                rx="2"
              />
              <rect
                x={cx + 1}
                y={y(p.realizadoOutCents)}
                width={barW}
                height={PAD.top + innerH - y(p.realizadoOutCents)}
                fill="var(--danger)"
                rx="2"
              />
              <text
                x={cx}
                y={H - 6}
                fontSize="9.5"
                fill="var(--muted)"
                textAnchor="middle"
              >
                {monthLabel(p.month)}
              </text>
            </g>
          );
        })}
      </svg>
      <figcaption className="flex flex-wrap items-center gap-4 text-xs text-text-2">
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden className="inline-block size-2.5 rounded-[3px] bg-primary" />
          Entradas realizadas
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden className="inline-block size-2.5 rounded-[3px] bg-danger" />
          Saídas realizadas
        </span>
      </figcaption>
    </figure>
  );
}
