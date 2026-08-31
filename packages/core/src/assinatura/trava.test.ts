import { describe, expect, it } from "vitest";
import { travaDaAssinatura } from "./trava";

/**
 * A TRAVA DA CORRIDA do prontuário (lacuna L1, feature 4.2) — a decisão pura.
 *
 * ☠️ A trava mora no pacote DONO. O consumidor (`editEntryWithinWindow`, no
 * `apps/web`) tem guarda própria e ela é ADIÇÃO, nunca substituição: quem roda
 * só `@repo/core` precisa ser avisado se trocar a semântica daqui.
 *
 * ⚠️ Sem tag `@spec:`: os criteria que esta função sustenta (AC-4.2.2 a
 * AC-4.2.4) são afirmados na ACTION exportada, que é a superfície de teste da
 * 4.2. Taggear aqui contaria cobertura no lugar errado (B424).
 */

const TETO = 120_000;
const T0 = new Date("2026-08-29T12:00:00.000Z");
const em = (ms: number) => new Date(T0.getTime() + ms);

describe("travaDaAssinatura", () => {
  it("sem carimbo, nada trava — e nada expirou", () => {
    /* ÂNCORA: o estado de repouso. Uma função que travasse sempre passaria em
       todos os casos de recusa e transformaria todo prontuário em imutável. */
    for (const vazio of [null, undefined]) {
      const t = travaDaAssinatura({ signingStartedAt: vazio, now: T0, timeoutMs: TETO });
      expect(t).toEqual({ travada: false, expirada: false, decorridoMs: 0 });
    }
  });

  it("carimbo recém-escrito TRAVA", () => {
    const t = travaDaAssinatura({ signingStartedAt: T0, now: em(1_000), timeoutMs: TETO });
    expect(t.travada).toBe(true);
    expect(t.expirada).toBe(false);
    expect(t.decorridoMs).toBe(1_000);
  });

  it("a BORDA: no milissegundo anterior ao teto ainda trava; NO teto, não", () => {
    /*
     * ⚠️ A borda é a metade que decide, e ela tem de ser fechada de um lado
     * só. `>=` no teto, como a janela de 30 min do `prontuarioLock` — prazo de
     * processo se resolve a favor de destravar, senão a entry fica presa por
     * um milissegundo de diferença de relógio.
     */
    expect(
      travaDaAssinatura({ signingStartedAt: T0, now: em(TETO - 1), timeoutMs: TETO }).travada,
    ).toBe(true);

    const noTeto = travaDaAssinatura({ signingStartedAt: T0, now: em(TETO), timeoutMs: TETO });
    expect(noTeto.travada).toBe(false);
    expect(noTeto.expirada).toBe(true);
  });

  it("☠️ carimbo VELHO é entry ABANDONADA, não entry travada", () => {
    /*
     * 🔴 A propriedade que impede o pior desfecho: o processo que gravou o
     * carimbo morreu (deploy, lambda derrubada) e ninguém vai limpá-lo. Um
     * predicado que só olhasse a PRESENÇA do campo deixaria o prontuário do
     * médico preso para sempre, e o sintoma — *"não consigo mais corrigir a
     * nota"* — não teria log nem erro.
     *
     * É a mesma classe do predicado do saneamento da sessão (sprint 2 do ICP),
     * que errou duas vezes em direções opostas antes de alguém medir.
     */
    const t = travaDaAssinatura({
      signingStartedAt: T0,
      now: em(24 * 3_600_000),
      timeoutMs: TETO,
    });
    expect(t.travada).toBe(false);
    expect(t.expirada).toBe(true);
  });

  it("relógio adiantado em outra instância NÃO expira a trava — fail-closed", () => {
    /*
     * ⚠️ Decorrido negativo significa "o carimbo é do futuro", e a app roda em
     * várias instâncias serverless com relógios que não são o mesmo. Sem o
     * `Math.max(0, …)`, `-3000 >= 120000` é falso e daria certo por acidente;
     * mas o `decorridoMs` negativo vazaria para quem lê o número. Na dúvida,
     * travado.
     */
    const t = travaDaAssinatura({ signingStartedAt: em(5_000), now: T0, timeoutMs: TETO });
    expect(t.travada).toBe(true);
    expect(t.expirada).toBe(false);
    expect(t.decorridoMs).toBe(0);
  });

  it("o teto é PARÂMETRO — a função não conhece o número de ninguém", () => {
    /*
     * ⛔ Se a constante fosse lida aqui dentro, esta camada passaria a ter uma
     * SEGUNDA opinião sobre quanto tempo a assinatura espera — e duas cópias de
     * um prazo divergem na primeira vez que alguém edita uma. O número vem de
     * `SIGNATURE_TIMEOUT_MS`, e ele é TETO CHUTADO (120 s), não medição
     * (CHECKLIST-LANCAMENTO A6 / D78).
     */
    expect(
      travaDaAssinatura({ signingStartedAt: T0, now: em(5_000), timeoutMs: 1_000 }).expirada,
    ).toBe(true);
    expect(
      travaDaAssinatura({ signingStartedAt: T0, now: em(5_000), timeoutMs: 60_000 }).expirada,
    ).toBe(false);
  });
});
