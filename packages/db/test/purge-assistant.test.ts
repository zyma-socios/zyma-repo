import { describe, expect, it } from "vitest";
import {
  ASSISTANT_RETENTION_DAYS,
  assistantPurgeCutoff,
  descreverPurga,
  deveApagar,
} from "../src/purge-assistant";

/**
 * A BORDA DA PURGA (Sprint 4, feature 4.1 — D115), com relógio DUBLADO.
 *
 * ⚠️ O relógio é fixo de propósito. Um teste de borda que use `new Date()` real
 * mede o instante em que rodou, e "29, 30 e 31 dias" calculados a partir de um
 * alvo móvel é a mesma família do teste de prefixo congelado do sprint 3, que
 * ficava verde comparando duas chamadas dentro do mesmo milissegundo.
 */

/** Um instante qualquer, fixo. Nada aqui depende de qual é. */
const AGORA = new Date("2026-08-21T15:00:00.000Z");
const DIA = 24 * 60 * 60 * 1000;

/** Uma conversa criada há exatamente `dias` dias. */
const criadaHa = (dias: number) => new Date(AGORA.getTime() - dias * DIA);

describe("purga do assistente — a borda de 30 dias", () => {
  const cutoff = assistantPurgeCutoff(AGORA);

  it("@spec:AC-4.1.9 29 dias FICA, 30 dias FICA, 31 dias SAI", () => {
    /*
     * ☠️ OS TRÊS JUNTOS, E É O DO MEIO QUE VALE. Com 29 e 31 só, um `<=` no
     * lugar do `<` passaria — os dois extremos concordam nas duas leituras. É
     * exatamente o que a D115 chama de "'mais de 30' e '30 ou mais' apagam
     * conjuntos diferentes": o único ponto onde discordam é o 30.
     */
    expect(deveApagar(criadaHa(29), cutoff)).toBe(false);
    expect(deveApagar(criadaHa(30), cutoff)).toBe(false);
    expect(deveApagar(criadaHa(31), cutoff)).toBe(true);
  });

  it("@spec:AC-4.1.9 um milissegundo além dos 30 dias já sai", () => {
    // A fronteira é de instante, não de data: não há zona cinzenta de um dia.
    expect(deveApagar(new Date(criadaHa(30).getTime() - 1), cutoff)).toBe(true);
    expect(deveApagar(criadaHa(30), cutoff)).toBe(false);
  });

  it("@spec:AC-4.1.9 o corte é 30 dias antes de agora, e a janela é a da D115", () => {
    expect(ASSISTANT_RETENTION_DAYS).toBe(30);
    expect(AGORA.getTime() - cutoff.getTime()).toBe(30 * DIA);
  });

  it("@spec:AC-4.1.9 a conversa de hoje nunca entra na purga", () => {
    expect(deveApagar(AGORA, cutoff)).toBe(false);
    expect(deveApagar(criadaHa(0.5), cutoff)).toBe(false);
  });

  it("@spec:AC-4.1.9 o resumo diz, em letras, que NÃO apagou — o padrão é dry-run", () => {
    /*
     * O texto é a trava aqui: quem roda a rotina noturna lê a linha do log, não
     * o código. Um dry-run que imprime a mesma frase de uma execução real é um
     * dry-run que ninguém percebe não ter rodado — e o contrário, pior, é uma
     * execução real que se anuncia como ensaio.
     */
    const base = { cutoff, mensagens: 7, conversasVazias: 2 };
    expect(descreverPurga({ ...base, aplicado: false })).toContain(
      "dry-run (nada foi apagado)",
    );
    expect(descreverPurga({ ...base, aplicado: true })).toContain("APLICADO");
    expect(descreverPurga({ ...base, aplicado: true })).not.toContain("dry-run");
    // E os números aparecem, senão a linha não serve de registro.
    expect(descreverPurga({ ...base, aplicado: true })).toContain("7 mensagem");
    expect(descreverPurga({ ...base, aplicado: true })).toContain("2 conversa");
  });
});
