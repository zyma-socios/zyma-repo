// @vitest-environment node
import { describe, expect, it } from "vitest";
import { scrubText } from "@repo/core/observability";
import {
  buildVerificationUrl,
  generateVerificationProtocol,
  TAMANHO_DO_PROTOCOLO,
} from "@/lib/pdf-medical";

/**
 * O GERADOR DE PROTOCOLO E O SCRUBBER CONCORDAM — achado **V5** do gate
 * `verificar-seguranca:full`, 4ª rodada.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ O VÍNCULO ENTRE OS DOIS É LITERAL DUPLICADO, E NÃO PODE DEIXAR DE SER
 *
 * Quem PRODUZ o protocolo é `apps/web/lib/pdf-medical.ts` (alfabeto Crockford,
 * 26 caracteres). Quem o REDIGE antes de sair para o Sentry é o padrão de
 * `packages/core/src/observability/scrub.ts`. Os dois carregam a mesma forma
 * escrita à mão, em pacotes diferentes, **e não há import que os ligue** — nem
 * pode haver: `@repo/core` não importa de `apps/web`, e inverter a seta quebra
 * a fronteira de módulo do `docs/arquitetura-mvp.md`.
 *
 * 🔴 A consequência que o gate mediu: quem mudar o formato do protocolo deixa o
 * `scrub.ts` para trás, **~95% dos protocolos deixam de ser redigidos**, e o
 * B430 reabre em silêncio — a suíte de `@repo/core` continua verde porque a
 * fixture de lá é um literal que concorda com o padrão de lá.
 *
 * ✅ Este arquivo é a ponte, e ele mora do lado que PODE importar os dois. A
 * asserção não descreve a forma do protocolo em lugar nenhum: ela pega o que o
 * gerador REAL devolve e pergunta se o scrubber REAL o apaga. Mudar o alfabeto,
 * o comprimento ou o gerador inteiro é legítimo — e passa a exigir que
 * `scrub.ts` acompanhe, que é exatamente a regra que faltava.
 */

/**
 * Amostra grande de propósito. Um único protocolo já reprovaria a maioria das
 * divergências, mas não todas: trocar o alfabeto por um que só acrescenta
 * letras (Crockford + `I`, `L`, `O`, `U`) quebra apenas os sorteios que caem
 * nas novas — e aí uma amostra de um passa quatro vezes em cinco.
 */
const AMOSTRA = 500;

describe("o que o gerador produz, o scrubber apaga", () => {
  it("🔴 nenhuma das 500 saídas do gerador REAL sobrevive ao `scrubText`", () => {
    const sobreviventes: string[] = [];
    for (let i = 0; i < AMOSTRA; i += 1) {
      const protocolo = generateVerificationProtocol();
      const varrido = scrubText(`GET /verificar/${protocolo}`);
      if (varrido.includes(protocolo)) sobreviventes.push(protocolo);
    }
    expect(
      sobreviventes.slice(0, 5),
      `${sobreviventes.length} de ${AMOSTRA} protocolos do gerador REAL não foram redigidos`,
    ).toEqual([]);
  });

  it("🔴 e o rótulo entra no lugar — redigido, não apenas ausente", () => {
    /*
     * O contra-caso do contra-caso. `not.toContain(protocolo)` também é
     * satisfeito por um `scrubText` que devolvesse string vazia, e aí a trava
     * aprovaria uma observabilidade que não registra nada.
     */
    const protocolo = generateVerificationProtocol();
    expect(protocolo).toHaveLength(TAMANHO_DO_PROTOCOLO);
    expect(scrubText(`GET /verificar/${protocolo}`)).toBe("GET /verificar/[protocolo]");
  });

  it("🔴 na URL inteira também — é assim que ele chega em `request.url` e `transaction`", () => {
    const protocolo = generateVerificationProtocol();
    const url = buildVerificationUrl(protocolo);
    expect(url, "a URL do QR parou de conter o protocolo").toContain(protocolo);
    expect(scrubText(url)).not.toContain(protocolo);
  });
});
