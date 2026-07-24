import type {
  AccountKind,
  FinanceStatus,
  FinanceType,
  PaymentMethod,
} from "@repo/contracts";

/** Linha serializada do ledger para os componentes client (datas em ISO). */
export interface FinanceTxRow {
  id: string;
  type: FinanceType;
  status: FinanceStatus;
  description: string;
  amountCents: number;
  feeCents: number;
  method: PaymentMethod | null;
  accountId: string | null;
  accountName: string | null;
  categoryId: string | null;
  categoryName: string | null;
  dueDateISO: string;
  paidAtISO: string | null;
  installmentIndex: number | null;
  installmentCount: number | null;
  recurring: boolean;
  groupId: string | null;
  appointmentId: string | null;
  professionalId: string | null;
  professionalName: string | null;
  patientId: string | null;
  patientName: string | null;
  hasReceipt: boolean;
  hasAttachment: boolean;
  notes: string | null;
}

export interface AccountOption {
  id: string;
  name: string;
  kind: AccountKind;
  cardFeeBps: number | null;
  archived: boolean;
  initialCents: number;
  balanceCents: number;
}

export interface CategoryOption {
  id: string;
  name: string;
  type: FinanceType;
  system: boolean;
  archived: boolean;
}

export interface ProfessionalOption {
  id: string;
  name: string;
}

export interface DailyPointDTO {
  date: string;
  realizadoInCents: number;
  realizadoOutCents: number;
  previstoInCents: number;
  previstoOutCents: number;
  accumulatedCents: number;
  /** Último dia do bloco quando a série é agrupada no celular (Épico 28). */
  endDate?: string;
}

export interface MonthlyPointDTO {
  month: string;
  realizadoInCents: number;
  realizadoOutCents: number;
  previstoInCents: number;
  previstoOutCents: number;
  resultCents: number;
}

/** Totais do período (Épico 28): a manchete acima do gráfico. */
export interface CashflowTotalsDTO {
  realizadoInCents: number;
  realizadoOutCents: number;
  previstoInCents: number;
  previstoOutCents: number;
  resultCents: number;
  projectedResultCents: number;
  closingCents: number;
}

export interface OverviewData {
  consolidatedCents: number;
  recebidoCents: number;
  aReceberCents: number;
  pagoCents: number;
  aPagarCents: number;
  daily: DailyPointDTO[];
  monthly: MonthlyPointDTO[];
  totals: CashflowTotalsDTO;
}

/**
 * Camada de gestão (Épico 18). Só vai no payload de quem tem `read_all`:
 * ponto de equilíbrio, custo fixo e resultado do mês são informação sensível
 * de negócio, e o Épico 14 já mostrou o custo de mandar agregado para todo
 * papel. O profissional tem a própria visão em `PersonalProjection`.
 */
export interface ManagementData {
  /** Data de referência da projeção (é estimativa, não promessa). */
  referenceISO: string;
  projectedRevenueCents: number;
  projectedExpenseCents: number;
  projectedPayoutCents: number;
  projectedClosingCents: number;
  estimatedTaxCents: number;
  /** Consultas sem preço configurado: contadas, nunca estimadas. */
  withoutPriceCount: number;
  noShowCount: number;
  fixedCostCents: number;
  /** Ponto de equilíbrio. `needed` null quando não dá para calcular. */
  breakEven: { needed: number | null; done: number; remaining: number; covered: boolean };
  averageTicketCents: number;
  aging: {
    bucket: string;
    label: string;
    count: number;
    totalCents: number;
  }[];
  agingOverdueCents: number;
  /** Variação contra o mês anterior, em centavos e percentual (null se base 0). */
  variation: {
    revenue: { deltaCents: number; percent: number | null };
    expense: { deltaCents: number; percent: number | null };
  };
}

/** Visão do profissional: só o que é dele (`read_own`). */
export interface PersonalProjection {
  projectedRevenueCents: number;
  projectedPayoutCents: number;
  countedAppointments: number;
}

/** Papel efetivo da pessoa na tela (deriva o que cada tab mostra). */
export interface FinancePermissions {
  readAll: boolean;
  readOwn: boolean;
  recordIncome: boolean;
  manageExpenses: boolean;
  manageSettings: boolean;
  issueReceipt: boolean;
}

export const brl = (cents: number) =>
  (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** "350,00" | "1.234,56" | "350" → centavos (null = inválido). */
export function parseMoneyInput(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const normalized = trimmed.replace(/\./g, "").replace(",", ".");
  const value = Number(normalized);
  if (Number.isNaN(value) || value < 0) return null;
  return Math.round(value * 100);
}

export function isOverdue(row: FinanceTxRow): boolean {
  if (row.status !== "PREVISTO") return false;
  const due = new Date(row.dueDateISO);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return due < today;
}
