import { z } from "zod";
import { ApptTypeSchema } from "./enums";

/**
 * Financeiro v1 (Épico 6) — honorários por consulta. Sem gateway de
 * pagamento do paciente, sem NFS-e, sem convênio/TISS (fora do escopo).
 * Valores SEMPRE em centavos (Int), BRL only.
 */

export const PaymentStatusSchema = z.enum(["PENDENTE", "PAGO", "ISENTO"]);
export type PaymentStatus = z.infer<typeof PaymentStatusSchema>;

export const PAYMENT_STATUS_LABEL: Record<PaymentStatus, string> = {
  PENDENTE: "Pendente",
  PAGO: "Pago",
  ISENTO: "Isento",
};

export const PaymentMethodSchema = z.enum([
  "DINHEIRO",
  "PIX",
  "CARTAO",
  "CONVENIO",
  "OUTRO",
]);
export type PaymentMethod = z.infer<typeof PaymentMethodSchema>;

export const PAYMENT_METHOD_LABEL: Record<PaymentMethod, string> = {
  DINHEIRO: "Dinheiro",
  PIX: "Pix",
  CARTAO: "Cartão",
  CONVENIO: "Convênio",
  OUTRO: "Outro",
};

/** Preços default por tipo de consulta (Ajustes, ADMIN). null = desligar. */
export const SetClinicPricingSchema = z.object({
  prices: z
    .array(
      z.object({
        apptType: ApptTypeSchema,
        priceCents: z
          .number()
          .int()
          .min(0, "Valor não pode ser negativo.")
          .max(10_000_000, "Valor alto demais.")
          .nullable(),
      }),
    )
    .min(1),
});
export type SetClinicPricingInput = z.infer<typeof SetClinicPricingSchema>;

/**
 * Lançamento/edição do honorário de uma consulta.
 * Coerências: PAGO exige método (paidAt default = agora); ISENTO zera valor
 * e método; PENDENTE limpa paidAt.
 */
export const RecordPaymentSchema = z
  .object({
    appointmentId: z.string().min(1),
    status: PaymentStatusSchema,
    method: PaymentMethodSchema.optional(),
    priceCents: z.number().int().min(0).max(10_000_000).optional(),
    paidAtISO: z
      .string()
      .refine((v) => !Number.isNaN(Date.parse(v)), "Data inválida.")
      .optional(),
    notes: z.string().trim().max(300).optional(),
  })
  .refine((d) => d.status !== "PAGO" || !!d.method, {
    path: ["method"],
    message: "Informe como foi pago.",
  });
export type RecordPaymentInput = z.infer<typeof RecordPaymentSchema>;

/** Filtros da página /financeiro (estado na URL; default = mês corrente). */
export const FinanceFilterSchema = z.object({
  de: z.string().optional(),
  ate: z.string().optional(),
  medico: z.string().optional(),
  status: PaymentStatusSchema.optional(),
  metodo: PaymentMethodSchema.optional(),
});
export type FinanceFilterInput = z.infer<typeof FinanceFilterSchema>;

/* ═══════════════════════ Financeiro v2 (Épico 12) ═══════════════════════ */
/*
 * Ledger único FinanceTransaction (§5.2): RECEITA|DESPESA|TRANSFERENCIA,
 * PREVISTO|REALIZADO, conta, categoria, parcelas x/N via groupId, recorrência
 * mensal, vínculos opcionais a consulta/profissional/paciente. Percentuais em
 * basis points (Int) para não usar Decimal; valores SEMPRE em centavos.
 */

export const FinanceTypeSchema = z.enum(["RECEITA", "DESPESA", "TRANSFERENCIA"]);
export type FinanceType = z.infer<typeof FinanceTypeSchema>;

export const FINANCE_TYPE_LABEL: Record<FinanceType, string> = {
  RECEITA: "Receita",
  DESPESA: "Despesa",
  TRANSFERENCIA: "Transferência",
};

export const FinanceStatusSchema = z.enum(["PREVISTO", "REALIZADO"]);
export type FinanceStatus = z.infer<typeof FinanceStatusSchema>;

export const FINANCE_STATUS_LABEL: Record<FinanceStatus, string> = {
  PREVISTO: "Previsto",
  REALIZADO: "Realizado",
};

export const AccountKindSchema = z.enum(["CAIXA", "BANCO", "MAQUININHA"]);
export type AccountKind = z.infer<typeof AccountKindSchema>;

export const ACCOUNT_KIND_LABEL: Record<AccountKind, string> = {
  CAIXA: "Caixa",
  BANCO: "Banco",
  MAQUININHA: "Maquininha",
};

export const PayoutModeSchema = z.enum(["PERCENTUAL", "FIXO"]);
export type PayoutMode = z.infer<typeof PayoutModeSchema>;

export const PAYOUT_MODE_LABEL: Record<PayoutMode, string> = {
  PERCENTUAL: "Percentual da receita",
  FIXO: "Valor fixo por consulta",
};

export const PayoutBaseSchema = z.enum(["BRUTO", "LIQUIDO"]);
export type PayoutBase = z.infer<typeof PayoutBaseSchema>;

export const PAYOUT_BASE_LABEL: Record<PayoutBase, string> = {
  BRUTO: "Sobre o valor bruto",
  LIQUIDO: "Sobre o líquido (desconta taxa de cartão)",
};

/**
 * Plano de contas seed (system: true, não deletável). Criado lazy na primeira
 * visita ao financeiro e pela migração v1→ledger.
 */
export const FINANCE_SEED_CATEGORIES: Record<
  Extract<FinanceType, "RECEITA" | "DESPESA">,
  readonly string[]
> = {
  RECEITA: ["Consultas", "Procedimentos", "Outras receitas"],
  DESPESA: [
    "Aluguel",
    "Pessoal",
    "Insumos",
    "Repasse",
    "Impostos",
    "Taxas de cartão",
    "Outras despesas",
  ],
};

/**
 * Categorias SUGERIDAS de despesa (Épico 28) — típicas de consultório.
 *
 * Diferença que importa em relação a `FINANCE_SEED_CATEGORIES`: estas nascem
 * `system: false`. São sugestão, não imposição — a clínica renomeia ou apaga
 * qualquer uma sem que nada quebre, porque nenhum lançamento automático
 * depende delas (o de consulta usa "Consultas", o de repasse usa "Repasse", e
 * esses continuam sendo system).
 *
 * O pedido da reunião de 23/07 foi "filtrar gasto por categoria", e o plano de
 * contas de sete linhas não dava recorte nenhum: remédio, material e
 * equipamento caíam todos em "Insumos". Sem separar medicamento de
 * equipamento não dá para responder "quanto gastei com remédio este mês?", que
 * é a pergunta que a clínica faz.
 *
 * ⚠️ Só são semeadas na CONFIGURAÇÃO INICIAL (ver `ensureFinanceDefaults`).
 * Semear a cada visita ressuscitaria toda categoria que a clínica apagou —
 * seria uma lista fixa disfarçada de sugestão.
 */
export const FINANCE_SUGGESTED_EXPENSE_CATEGORIES: readonly string[] = [
  "Medicamentos",
  "Equipamentos",
  "Material de consumo",
  "Manutenção e limpeza",
  "Contabilidade",
  "Marketing",
  "Software e assinaturas",
  "Água, luz e internet",
];

const moneyCents = z.number().int().min(1, "Informe um valor.").max(100_000_000, "Valor alto demais.");
const isoDate = z
  .string()
  .refine((v) => !Number.isNaN(Date.parse(v)), "Data inválida.");

/**
 * Lançamento avulso (receita ou despesa). Parcelado: installments > 1 gera N
 * transações PREVISTAS mensais (a última absorve o resto da divisão).
 * Recorrente: recurringMonths gera a série mensal PREVISTA. Exclusivos.
 */
export const CreateTransactionSchema = z
  .object({
    type: z.enum(["RECEITA", "DESPESA"]),
    description: z.string().trim().min(1, "Descreva o lançamento.").max(140),
    amountCents: moneyCents,
    dueDateISO: isoDate,
    categoryId: z.string().min(1).optional(),
    accountId: z.string().min(1).optional(),
    patientId: z.string().min(1).optional(),
    professionalId: z.string().min(1).optional(),
    notes: z.string().trim().max(300).optional(),
    installments: z.number().int().min(1).max(48).optional(),
    recurringMonths: z.number().int().min(2).max(24).optional(),
  })
  .refine((d) => !(d.installments && d.installments > 1 && d.recurringMonths), {
    path: ["recurringMonths"],
    message: "Escolha parcelamento ou recorrência, não os dois.",
  });
export type CreateTransactionInput = z.infer<typeof CreateTransactionSchema>;

/**
 * Baixa de um lançamento PREVISTO. paidAmountCents menor que o valor da
 * parcela = baixa parcial (o restante vira novo PREVISTO no mesmo grupo).
 * Método CARTAO em conta com taxa registra feeCents na transação.
 */
export const SettleTransactionSchema = z.object({
  id: z.string().min(1),
  accountId: z.string().min(1, "Escolha a conta."),
  method: PaymentMethodSchema,
  paidAtISO: isoDate.optional(),
  paidAmountCents: moneyCents.optional(),
});
export type SettleTransactionInput = z.infer<typeof SettleTransactionSchema>;

/**
 * Edição de lançamento PREVISTO (realizado só estorna, não edita valor).
 * scope "futuras" aplica descrição/valor/categoria/conta a esta e às próximas
 * ocorrências do grupo recorrente; vencimento muda só a atual.
 */
export const UpdateTransactionSchema = z.object({
  id: z.string().min(1),
  description: z.string().trim().min(1).max(140).optional(),
  amountCents: moneyCents.optional(),
  dueDateISO: isoDate.optional(),
  categoryId: z.string().min(1).nullable().optional(),
  accountId: z.string().min(1).nullable().optional(),
  notes: z.string().trim().max(300).nullable().optional(),
  scope: z.enum(["uma", "futuras"]).default("uma"),
});
export type UpdateTransactionInput = z.infer<typeof UpdateTransactionSchema>;

/**
 * Cancela um lançamento: PREVISTO é excluído (scope "futuras" exclui também as
 * próximas do grupo recorrente); REALIZADO é estornado (volta a PREVISTO,
 * limpando pagamento e taxa). Transferência remove o par.
 */
export const CancelTransactionSchema = z.object({
  id: z.string().min(1),
  scope: z.enum(["uma", "futuras"]).default("uma"),
});
export type CancelTransactionInput = z.infer<typeof CancelTransactionSchema>;

/** Transferência entre contas: par de transações atômicas (mesmo groupId). */
export const CreateTransferSchema = z
  .object({
    fromAccountId: z.string().min(1, "Escolha a conta de origem."),
    toAccountId: z.string().min(1, "Escolha a conta de destino."),
    amountCents: moneyCents,
    dateISO: isoDate,
    notes: z.string().trim().max(300).optional(),
  })
  .refine((d) => d.fromAccountId !== d.toAccountId, {
    path: ["toAccountId"],
    message: "Origem e destino precisam ser contas diferentes.",
  });
export type CreateTransferInput = z.infer<typeof CreateTransferSchema>;

/** CRUD de contas (Ajustes). cardFeeBps: taxa de cartão em basis points. */
export const UpsertFinanceAccountSchema = z.object({
  id: z.string().min(1).optional(),
  name: z.string().trim().min(1, "Dê um nome à conta.").max(60),
  kind: AccountKindSchema,
  initialCents: z.number().int().min(-100_000_000).max(100_000_000).default(0),
  cardFeeBps: z.number().int().min(0).max(3000).nullable().optional(),
});
export type UpsertFinanceAccountInput = z.infer<typeof UpsertFinanceAccountSchema>;

export const ArchiveFinanceAccountSchema = z.object({
  id: z.string().min(1),
  archived: z.boolean(),
});
export type ArchiveFinanceAccountInput = z.infer<typeof ArchiveFinanceAccountSchema>;

/** CRUD de categorias. Seed system: true não pode ser excluída. */
export const UpsertFinanceCategorySchema = z.object({
  id: z.string().min(1).optional(),
  name: z.string().trim().min(1, "Dê um nome à categoria.").max(60),
  type: z.enum(["RECEITA", "DESPESA"]),
});
export type UpsertFinanceCategoryInput = z.infer<typeof UpsertFinanceCategorySchema>;

export const DeleteFinanceCategorySchema = z.object({ id: z.string().min(1) });
export type DeleteFinanceCategoryInput = z.infer<typeof DeleteFinanceCategorySchema>;

/** Regra de repasse por profissional (% em bps ou fixo por consulta). */
export const UpsertPayoutRuleSchema = z
  .object({
    professionalId: z.string().min(1, "Escolha quem recebe o repasse."),
    mode: PayoutModeSchema,
    percentBps: z.number().int().min(1).max(10_000).nullable().optional(),
    fixedCents: moneyCents.nullable().optional(),
    base: PayoutBaseSchema.default("BRUTO"),
    active: z.boolean().default(true),
  })
  .refine((d) => (d.mode === "PERCENTUAL" ? !!d.percentBps : !!d.fixedCents), {
    path: ["percentBps"],
    message: "Informe o percentual ou o valor fixo da regra.",
  });
export type UpsertPayoutRuleInput = z.infer<typeof UpsertPayoutRuleSchema>;

export const DeletePayoutRuleSchema = z.object({
  professionalId: z.string().min(1),
});
export type DeletePayoutRuleInput = z.infer<typeof DeletePayoutRuleSchema>;

/** Fechamento de repasse: período yyyy-MM (mês do RECEBIMENTO das receitas). */
export const PayoutPeriodSchema = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Período inválido (use ano e mês).");

export const ClosePayoutSchema = z.object({
  period: PayoutPeriodSchema,
  professionalId: z.string().min(1).optional(),
});
export type ClosePayoutInput = z.infer<typeof ClosePayoutSchema>;

/** Filtros v2 da página /financeiro (estado na URL). */
export const FinanceFilterV2Schema = z.object({
  tab: z.enum(["visao", "receber", "pagar", "repasses"]).optional(),
  de: z.string().optional(),
  ate: z.string().optional(),
  conta: z.string().optional(),
  categoria: z.string().optional(),
  situacao: FinanceStatusSchema.optional(),
  profissional: z.string().optional(),
});
export type FinanceFilterV2Input = z.infer<typeof FinanceFilterV2Schema>;

/**
 * Exportação do extrato (Épico 20, Bloco 3). É o MESMO filtro da tela mais o
 * tipo da aba ativa — a exportação tem que levar o filtro inteiro, nunca a
 * página visível, e tem que corresponder à aba que a pessoa está olhando.
 */
export const ExportFinanceLedgerSchema = FinanceFilterV2Schema.extend({
  tipo: z.enum(["RECEITA", "DESPESA", "TRANSFERENCIA", "TODOS"]).optional(),
});
export type ExportFinanceLedgerInput = z.infer<typeof ExportFinanceLedgerSchema>;
