import { describe, expect, it } from "vitest";
import {
  canWithdraw,
  isLowStock,
  movementCostCents,
  movementIsCost,
  stockBalance,
} from "./stock";

const ent = (quantity: number) => ({ kind: "ENTRADA" as const, quantity });
const sai = (quantity: number) => ({ kind: "SAIDA" as const, quantity });

describe("stockBalance — saldo DERIVADO dos movimentos", () => {
  it("entradas menos saídas", () => {
    expect(stockBalance([ent(100), sai(30), ent(20), sai(5)])).toBe(85);
  });

  it("sem movimento, saldo zero", () => {
    expect(stockBalance([])).toBe(0);
  });

  it("a ordem dos movimentos não muda o saldo", () => {
    /*
     * Confirma que o saldo é função do CONJUNTO, não de uma sequência de
     * incrementos. É por isso que ele pode ser recalculado a qualquer momento
     * e nunca "desbate".
     */
    const movs = [ent(50), sai(10), ent(7), sai(2)];
    const invertido = [...movs].reverse();
    expect(stockBalance(invertido)).toBe(stockBalance(movs));
  });

  it("saída maior que entrada resulta em negativo — a função NÃO mente", () => {
    // Quem impede o negativo é `canWithdraw`, na hora de gravar. Se um negativo
    // existir no banco, o saldo tem que mostrá-lo, não escondê-lo com Math.max.
    expect(stockBalance([ent(5), sai(8)])).toBe(-3);
  });
});

describe("canWithdraw — baixa negativa é bloqueada", () => {
  it("baixa que cabe é permitida", () => {
    expect(canWithdraw(10, 4)).toMatchObject({ allowed: true, resulting: 6 });
  });

  it("baixa que ZERA o estoque é permitida", () => {
    // Zero é estado normal; bloquear aqui obrigaria a sobrar sempre um item.
    expect(canWithdraw(7, 7)).toMatchObject({ allowed: true, resulting: 0 });
  });

  it("baixa que passaria do saldo é bloqueada, e a mensagem diz o que fazer", () => {
    const r = canWithdraw(3, 5);
    expect(r.allowed).toBe(false);
    expect(r.resulting).toBe(-2);
    expect(r.error).toMatch(/Saldo insuficiente/);
    // A mensagem aponta a saída em vez de só recusar.
    expect(r.error).toMatch(/lance a entrada que faltou/i);
  });

  it("saldo zero recusa qualquer baixa", () => {
    expect(canWithdraw(0, 1).allowed).toBe(false);
  });

  it("quantidade zero ou negativa é recusada", () => {
    expect(canWithdraw(10, 0).allowed).toBe(false);
    expect(canWithdraw(10, -3).allowed).toBe(false);
  });
});

describe("movementCostCents", () => {
  it("multiplica quantidade pelo custo unitário", () => {
    expect(movementCostCents(3, 1_250)).toBe(3_750);
  });

  it("custo zero é válido — nem toda clínica controla custo", () => {
    expect(movementCostCents(10, 0)).toBe(0);
  });

  it("nunca devolve negativo", () => {
    expect(movementCostCents(-5, 100)).toBe(0);
  });
});

describe("isLowStock", () => {
  it("avisa quando o saldo bate ou fica abaixo do mínimo", () => {
    expect(isLowStock(3, 5)).toBe(true);
    expect(isLowStock(5, 5)).toBe(true);
    expect(isLowStock(6, 5)).toBe(false);
  });

  it("mínimo zero DESLIGA o aviso", () => {
    // O épico é explícito: não forçar o estoque em quem não usa.
    expect(isLowStock(0, 0)).toBe(false);
  });
});

describe("movementIsCost — o que vira despesa no financeiro", () => {
  it("saída por consumo, perda e vencimento é custo", () => {
    for (const r of ["CONSUMO", "PERDA", "VENCIMENTO"] as const) {
      expect(movementIsCost("SAIDA", r)).toBe(true);
    }
  });

  it("ajuste de inventário NUNCA é custo", () => {
    // Corrigir a contagem não gastou dinheiro nenhum.
    expect(movementIsCost("SAIDA", "AJUSTE_INVENTARIO")).toBe(false);
    expect(movementIsCost("ENTRADA", "AJUSTE_INVENTARIO")).toBe(false);
  });

  it("entrada nunca é custo automático", () => {
    // A compra pode já ter sido lançada como despesa; lançar de novo dobraria
    // o gasto. Quem decide é quem registra.
    expect(movementIsCost("ENTRADA", "COMPRA")).toBe(false);
    expect(movementIsCost("ENTRADA", "DEVOLUCAO")).toBe(false);
  });
});
