import type { StockMovementKind, StockMovementReason } from "@repo/contracts";

/**
 * Domínio do ESTOQUE (Épico 31, Fase 1) — funções puras.
 *
 * O saldo mora aqui e não numa coluna. Todo lugar que precisa saber "quanto
 * tem" faz a mesma soma sobre os mesmos movimentos, então não existe a
 * pergunta "qual dos dois números está certo".
 */

export interface StockMovementLike {
  kind: StockMovementKind;
  quantity: number;
}

/**
 * Saldo = entradas − saídas.
 *
 * `quantity` é sempre positiva no banco e quem dá o sinal é `kind`, então esta
 * função é a única que sabe traduzir direção em sinal — e é trivial de
 * conferir a olho, que é metade do motivo de ela existir.
 */
export function stockBalance(movements: readonly StockMovementLike[]): number {
  return movements.reduce(
    (saldo, m) => saldo + (m.kind === "ENTRADA" ? m.quantity : -m.quantity),
    0,
  );
}

export interface WithdrawalCheck {
  allowed: boolean;
  /** Saldo que sobraria. Negativo quando a baixa não cabe. */
  resulting: number;
  error?: string;
}

/**
 * A baixa cabe no saldo?
 *
 * ⚠️ Saldo negativo é BLOQUEADO (item do DoD). Um estoque que aceita ficar
 * negativo não está registrando consumo, está registrando que alguém errou —
 * e o erro some dentro de um número que ninguém mais consegue explicar. O
 * caminho para "consumi mais do que tinha cadastrado" é lançar a entrada que
 * faltou, não deixar o saldo furar.
 *
 * Zerar o estoque é permitido: saldo exatamente 0 é um estado normal.
 */
export function canWithdraw(balance: number, quantity: number): WithdrawalCheck {
  if (quantity <= 0) {
    return { allowed: false, resulting: balance, error: "Informe uma quantidade." };
  }
  const resulting = balance - quantity;
  if (resulting < 0) {
    return {
      allowed: false,
      resulting,
      error: `Saldo insuficiente: há ${balance} em estoque e a baixa é de ${quantity}. Lance a entrada que faltou antes de dar a baixa.`,
    };
  }
  return { allowed: true, resulting };
}

/** Custo total de um movimento, em centavos. */
export function movementCostCents(quantity: number, unitCostCents: number): number {
  return Math.max(0, Math.round(quantity * unitCostCents));
}

/**
 * O saldo está abaixo do mínimo?
 *
 * `min <= 0` desliga o aviso — nem toda clínica quer ser lembrada, e o Épico 31
 * é explícito em não forçar o estoque em quem não o usa.
 */
export function isLowStock(balance: number, minQuantity: number): boolean {
  return minQuantity > 0 && balance <= minQuantity;
}

/**
 * O movimento vira despesa no financeiro?
 *
 * Só SAÍDA por CONSUMO, PERDA ou VENCIMENTO é custo: o insumo deixou de existir
 * e o dinheiro dele foi embora. ENTRADA por compra também é dinheiro saindo,
 * mas quem decide se ela vira lançamento é quem registra (a compra pode já ter
 * sido lançada como despesa no financeiro, e lançar de novo dobraria o gasto).
 * AJUSTE_INVENTARIO nunca vira custo — corrigir a contagem não gastou nada.
 */
export function movementIsCost(
  kind: StockMovementKind,
  reason: StockMovementReason,
): boolean {
  if (kind !== "SAIDA") return false;
  return reason === "CONSUMO" || reason === "PERDA" || reason === "VENCIMENTO";
}
