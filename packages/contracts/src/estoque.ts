import { z } from "zod";
import { IdSchema } from "./common";

/**
 * ESTOQUE DE INSUMOS (Épico 31, Fase 1) — cadastro e baixa MANUAL.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * DUAS DECISÕES QUE DEFINEM O RESTO:
 *
 * 1. **Saldo é DERIVADO dos movimentos, nunca um campo mutável.** É o mesmo
 *    princípio do saldo de conta do financeiro (Épico 12). Guardar saldo como
 *    número que se incrementa é a origem clássica de estoque que "desbate":
 *    basta uma escrita perdida, uma transação revertida ou dois pedidos
 *    simultâneos, e o número deixa de corresponder à história — sem que
 *    ninguém consiga dizer quando parou de bater.
 *
 * 2. **Quantidade é INTEIRO na unidade declarada.** Nada de fração: a unidade
 *    diz o que o número significa ("ml", "ampola", "caixa"), e quem consome
 *    meia caixa na verdade consome 15 unidades. O repo já evita `Decimal`
 *    (percentuais em basis points, dinheiro em centavos) e por bons motivos —
 *    ponto flutuante em quantidade acumula erro exatamente como em dinheiro.
 * ─────────────────────────────────────────────────────────────────────────
 */

export const StockUnitSchema = z.enum([
  "UNIDADE",
  "CAIXA",
  "FRASCO",
  "AMPOLA",
  "ML",
  "MG",
  "G",
  "PAR",
  "METRO",
]);
export type StockUnit = z.infer<typeof StockUnitSchema>;

export const STOCK_UNIT_LABEL: Record<StockUnit, string> = {
  UNIDADE: "unidade",
  CAIXA: "caixa",
  FRASCO: "frasco",
  AMPOLA: "ampola",
  ML: "ml",
  MG: "mg",
  G: "g",
  PAR: "par",
  METRO: "metro",
};

/** Plural para a UI não escrever "3 unidade". */
export const STOCK_UNIT_PLURAL: Record<StockUnit, string> = {
  UNIDADE: "unidades",
  CAIXA: "caixas",
  FRASCO: "frascos",
  AMPOLA: "ampolas",
  ML: "ml",
  MG: "mg",
  G: "g",
  PAR: "pares",
  METRO: "metros",
};

export const formatQuantity = (quantity: number, unit: StockUnit): string =>
  `${quantity} ${quantity === 1 ? STOCK_UNIT_LABEL[unit] : STOCK_UNIT_PLURAL[unit]}`;

/**
 * Só ENTRADA e SAIDA, de propósito.
 *
 * Um terceiro tipo "AJUSTE" com sinal embutido tornaria a soma do saldo
 * ambígua (o mesmo registro somando ou subtraindo conforme um campo à parte).
 * Correção de inventário é uma ENTRADA ou uma SAIDA com o MOTIVO
 * `AJUSTE_INVENTARIO` — a intenção fica no motivo, e o saldo continua sendo
 * uma subtração trivial que qualquer pessoa confere de cabeça.
 */
export const StockMovementKindSchema = z.enum(["ENTRADA", "SAIDA"]);
export type StockMovementKind = z.infer<typeof StockMovementKindSchema>;

export const StockMovementReasonSchema = z.enum([
  "COMPRA",
  "CONSUMO",
  "PERDA",
  "VENCIMENTO",
  "DEVOLUCAO",
  "AJUSTE_INVENTARIO",
]);
export type StockMovementReason = z.infer<typeof StockMovementReasonSchema>;

export const STOCK_REASON_LABEL: Record<StockMovementReason, string> = {
  COMPRA: "Compra",
  CONSUMO: "Consumo no atendimento",
  PERDA: "Perda ou quebra",
  VENCIMENTO: "Vencimento",
  DEVOLUCAO: "Devolução ao fornecedor",
  AJUSTE_INVENTARIO: "Ajuste de inventário",
};

/** Motivos que fazem sentido em cada direção — a UI não oferece o que não cabe. */
export const STOCK_REASONS_BY_KIND: Record<StockMovementKind, StockMovementReason[]> = {
  ENTRADA: ["COMPRA", "DEVOLUCAO", "AJUSTE_INVENTARIO"],
  SAIDA: ["CONSUMO", "PERDA", "VENCIMENTO", "AJUSTE_INVENTARIO"],
};

/* ── Insumo ───────────────────────────────────────────────────────────── */

const quantity = z
  .number()
  .int("Quantidade tem que ser um número inteiro.")
  .min(1, "Informe uma quantidade.")
  .max(1_000_000, "Quantidade alta demais.");

export const SaveInsumoSchema = z.object({
  /** Ausente = criar. */
  id: IdSchema.optional(),
  name: z.string().trim().min(1, "Dê um nome ao insumo.").max(80),
  unit: StockUnitSchema,
  /**
   * Custo unitário em centavos. Pode ser zero: nem toda clínica controla custo,
   * e obrigar um valor faria alguém digitar "1" só para passar.
   */
  unitCostCents: z
    .number()
    .int()
    .min(0, "Custo não pode ser negativo.")
    .max(100_000_000, "Custo alto demais."),
  /** Abaixo disto, a tela avisa. Zero desliga o aviso. */
  minQuantity: z.number().int().min(0).max(1_000_000).default(0),
  /** Categoria de despesa do financeiro usada na baixa (Épico 28). */
  categoryId: IdSchema.optional(),
});
export type SaveInsumoInput = z.infer<typeof SaveInsumoSchema>;

export const ArchiveInsumoSchema = z.object({
  id: IdSchema,
  archived: z.boolean(),
});

/* ── Movimento ────────────────────────────────────────────────────────── */

export const RegisterMovementSchema = z
  .object({
    insumoId: IdSchema,
    kind: StockMovementKindSchema,
    reason: StockMovementReasonSchema,
    quantity,
    /**
     * Custo unitário DESTE movimento, em centavos. Ausente = usa o do cadastro.
     *
     * Existe porque o preço de compra muda: gravar o custo do momento é o que
     * permite o financeiro contar a história certa depois, mesmo que o cadastro
     * mude amanhã.
     */
    unitCostCents: z.number().int().min(0).max(100_000_000).optional(),
    note: z.string().trim().max(300).optional(),
    /** Vínculo opcional com o encontro que consumiu (Fase 2 usa mais). */
    sessionId: IdSchema.optional(),
    /** Lança a despesa correspondente no financeiro. */
    postToFinance: z.boolean().default(false),
  })
  .refine(
    (d) => STOCK_REASONS_BY_KIND[d.kind].includes(d.reason),
    { path: ["reason"], message: "Este motivo não cabe nesse tipo de movimento." },
  );
export type RegisterMovementInput = z.infer<typeof RegisterMovementSchema>;

/**
 * Categoria de despesa sugerida para um insumo, pelo nome.
 *
 * Reusa o que o Épico 28 semeou ("Medicamentos", "Equipamentos", "Material de
 * consumo") em vez de criar plano de contas próprio — o prompt é explícito em
 * não erguer um segundo sistema financeiro ao lado do ledger v2.
 */
export const INSUMO_DEFAULT_CATEGORY = "Material de consumo";
