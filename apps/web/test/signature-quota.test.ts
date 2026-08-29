// @vitest-environment node
/**
 * A FRANQUIA DE ASSINATURAS DO PLANO — o corpo REAL de `lib/signature-quota.ts`.
 *
 * Sprint 4 da `SPEC-ICP-CERTILLION`, feature 4.3. Conserto do achado **T2** do
 * gate `testar-sistema:discriminacao` de 29/08/2026.
 *
 * 🔴 **B424 — CONFIRA POR ARQUIVO**: a tag `@spec:` não tem namespace. As deste
 * arquivo são todas da `SPEC-ICP-CERTILLION`.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ O ARQUIVO TINHA EXECUÇÃO ZERO, E TRÊS SUÍTES PARECIAM COBRI-LO
 *
 * O sensor de discriminação plantou `throw new Error("ANCORA-A5")` dentro de
 * `podeAssinar` — a única função exportada do módulo — e **a suíte inteira
 * ficou VERDE**. Uma função que lança a cada chamada e não derruba nada é uma
 * função que ninguém chama.
 *
 * O mecanismo estava nos três arquivos que a mencionam
 * (`assinatura-lote.test.tsx`, `gate-a11y-lote-scratch.test.tsx`,
 * `icp-s4-bancada.gate.test.tsx`): **todos** fazem
 * `vi.doMock("@/lib/signature-quota", …)`. Eles provam o AC-4.3.10, que é sobre
 * a ORDEM (a franquia é consultada antes da primeira assinatura) — e para isso
 * o dublê é o instrumento certo. O que ninguém provava era a outra metade, que
 * a SPEC também enuncia: *"na 4.3 ela devolve sempre `{ ok: true, restante:
 * null }`"*.
 *
 * ⛔ Consequência medida (mutação M31): trocar o corpo por
 * `{ ok: false, restante: 0 }` faz o painel recusar TODO lote para TODO médico,
 * com o toast de franquia esgotada — e **nada acende**. A feature 4.3 inteira
 * morre em silêncio. E o risco cresce: a 5.1 escreve o corpo de verdade neste
 * mesmo arquivo.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ A ÂNCORA ANTI-VÁCUO DESTE ARQUIVO É ELE NÃO DUBLAR NADA
 *
 * Não há `vi.doMock` aqui, de propósito. A asserção lê o objeto que a função de
 * verdade construiu: um corpo que lance, que devolva outra coisa ou que suma
 * reprova. É exatamente a mutação que sobreviveu no gate.
 */
import { describe, expect, it } from "vitest";
import { podeAssinar } from "@/lib/signature-quota";

/**
 * O DOMÍNIO, e não uma fixture.
 *
 * ⚠️ *"Devolve sempre"* é uma afirmação sobre TODO `n`, e um caso com `n = 4`
 * prova um ponto. A varredura cobre o lote mínimo que existe na tela (1), o
 * máximo previsto pelo produto (4 artefatos por consulta), o teto de segurança
 * vizinho (20, o `rateLimit` da 4.2) e valores que só um laço produz — porque é
 * de um laço que a 5.1 vai precisar se defender.
 */
const TAMANHOS_DE_LOTE = [0, 1, 2, 3, 4, 5, 20, 21, 1_000];

describe("a franquia de assinaturas do plano (4.3)", () => {
  for (const n of TAMANHOS_DE_LOTE) {
    it(`@spec:AC-4.3.10 libera um lote de ${n} — o teto por plano é a 5.1, não esta feature`, async () => {
      const r = await podeAssinar(n);
      expect(r.ok, "a 4.3 recusou um lote: teto inventado antes da Q2").toBe(true);
      /*
       * ⚠️ `null` e NÃO `0`, `Infinity` ou um número grande: `restante` é o que
       * a tela exibiria ao médico, e anunciar folga inventada é pior que não
       * anunciar nada. O tipo obriga quem exibir a tratar "ainda não sabemos".
       */
      expect(r.restante, "inventou um saldo que ninguém decidiu").toBeNull();
    });
  }

  it("@spec:AC-4.3.10 não inventa copy de franquia enquanto o teto não existe (Q2)", async () => {
    /*
     * A `mensagem` fala de dinheiro e de plano, e nenhum dos dois foi decidido
     * — a Q2 é decisão comercial do dono. Uma frase escrita aqui viraria regra
     * de cobrança por acidente, e ela apareceria na tela de um médico real.
     *
     * ⛔ Asserção sobre as CHAVES e não sobre o valor: `mensagem: undefined`
     * passaria por um `toBeUndefined()` e ainda assim seria uma chave presente
     * atravessando a serialização da server action.
     */
    for (const n of TAMANHOS_DE_LOTE) {
      expect(Object.keys(await podeAssinar(n)).sort(), `n=${n}`).toEqual([
        "ok",
        "restante",
      ]);
    }
  });
});
