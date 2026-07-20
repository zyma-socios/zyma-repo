/**
 * Cálculo de repasse por profissional (Financeiro v2, §5.2).
 * Regra: PERCENTUAL (basis points sobre a base BRUTA ou LÍQUIDA de taxa de
 * cartão) ou FIXO (centavos por consulta recebida no período).
 */

export interface PayoutItem {
  /** Valor bruto recebido (centavos). */
  amountCents: number;
  /** Taxa retida na baixa (cartão), em centavos. */
  feeCents: number;
}

export interface PayoutRuleSpec {
  mode: "PERCENTUAL" | "FIXO";
  /** PERCENTUAL: basis points (6000 = 60%). */
  percentBps?: number | null;
  /** FIXO: centavos por consulta. */
  fixedCents?: number | null;
  base: "BRUTO" | "LIQUIDO";
}

export interface PayoutResult {
  count: number;
  grossCents: number;
  netCents: number;
  /** Base efetiva usada no cálculo (bruto ou líquido). */
  baseCents: number;
  payoutCents: number;
}

export function computePayout(
  rule: PayoutRuleSpec,
  items: readonly PayoutItem[],
): PayoutResult {
  const grossCents = items.reduce((sum, i) => sum + i.amountCents, 0);
  const netCents = items.reduce(
    (sum, i) => sum + i.amountCents - (i.feeCents ?? 0),
    0,
  );
  const baseCents = rule.base === "LIQUIDO" ? netCents : grossCents;

  let payoutCents: number;
  if (rule.mode === "PERCENTUAL") {
    const bps = rule.percentBps ?? 0;
    if (bps <= 0) throw new Error("Regra percentual sem percentual definido.");
    payoutCents = Math.round((baseCents * bps) / 10_000);
  } else {
    const fixed = rule.fixedCents ?? 0;
    if (fixed <= 0) throw new Error("Regra fixa sem valor definido.");
    payoutCents = fixed * items.length;
  }

  return { count: items.length, grossCents, netCents, baseCents, payoutCents };
}
