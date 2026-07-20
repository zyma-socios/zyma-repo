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
}

export interface MonthlyPointDTO {
  month: string;
  realizadoInCents: number;
  realizadoOutCents: number;
  previstoInCents: number;
  previstoOutCents: number;
  resultCents: number;
}

export interface OverviewData {
  consolidatedCents: number;
  recebidoCents: number;
  aReceberCents: number;
  pagoCents: number;
  aPagarCents: number;
  daily: DailyPointDTO[];
  monthly: MonthlyPointDTO[];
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
