import { describe, expect, it } from "vitest";
import {
  BYTES_POR_ASSINATURA_EXTRA,
  DATA_DA_PROPOSTA_CERTILLION,
  FAIXAS_DE_PRECO_CERTILLION,
  TRANSFERENCIA_INCLUSA_POR_ASSINATURA_BYTES,
  assinaturasEquivalentes,
  assinaturasExtrasPorTransferencia,
  custoEstimadoCentavos,
  faixaDoVolume,
  proximaFaixa,
} from "./certillion-preco";

/**
 * A aritmética da tabela de preço da Certillion (feature 5.2 do ICP).
 *
 * ⚠️ OS VALORES ESPERADOS SÃO LITERAIS COPIADOS DA SPEC (regra da fixture
 * independente, B388/B402): `contexto_do_fornecedor.preco` da
 * `SPEC-ICP-CERTILLION.json`, calculados à mão — nunca chamando a função sob
 * teste para produzir o esperado.
 *
 * ⚠️ A varredura de faixa é GRADE sobre as BORDAS declaradas na proposta
 * (regra da grade, B442): cada fronteira dos dois lados, não um ponto do meio.
 */

describe("a tabela de faixas é a da proposta, num lugar só", () => {
  it("@spec:icp-certillion:AC-5.2.5 as quatro faixas têm exatamente os números da proposta (fonte: SPEC)", () => {
    // Copiado da string da SPEC, em centavos — mudar a constante sem mudar a
    // proposta reprova aqui; mudar a proposta atualiza os DOIS lados.
    expect(FAIXAS_DE_PRECO_CERTILLION).toEqual([
      { nome: "Flex", de: 0, ate: 999, precoCentavos: 33, franquiaCentavos: null },
      { nome: "Essencial", de: 1_000, ate: 4_999, precoCentavos: 22, franquiaCentavos: 32_500 },
      { nome: "Profissional", de: 5_000, ate: 24_999, precoCentavos: 15, franquiaCentavos: 119_167 },
      { nome: "Empresarial", de: 25_000, ate: 49_999, precoCentavos: 10, franquiaCentavos: 408_056 },
    ]);
    // A data existe e não é vazia — é ela que o AC-5.2.6 põe ao lado do custo.
    expect(DATA_DA_PROPOSTA_CERTILLION.length).toBeGreaterThan(0);
  });

  /**
   * A GRADE das bordas: os dois lados de cada fronteira da proposta. Um `<` no
   * lugar de `<=` na busca da faixa muda pelo menos uma destas linhas.
   */
  const bordas: Array<[number, string]> = [
    [0, "Flex"],
    [999, "Flex"],
    [1_000, "Essencial"],
    [4_999, "Essencial"],
    [5_000, "Profissional"],
    [24_999, "Profissional"],
    [25_000, "Empresarial"],
    [49_999, "Empresarial"],
    // Acima do topo da tabela: fica na última (extrapolação declarada).
    [50_000, "Empresarial"],
  ];
  for (const [volume, nome] of bordas) {
    it(`@spec:icp-certillion:AC-5.2.5 volume ${volume} cai na faixa ${nome}`, () => {
      expect(faixaDoVolume(volume).nome).toBe(nome);
    });
  }

  it("@spec:icp-certillion:AC-5.2.5 a distância para a próxima faixa é o que falta até o piso dela", () => {
    // 0 → faltam 1.000 para a Essencial; 999 → falta 1.
    expect(proximaFaixa(0)).toEqual({ faixa: FAIXAS_DE_PRECO_CERTILLION[1], faltam: 1_000 });
    expect(proximaFaixa(999)?.faltam).toBe(1);
    expect(proximaFaixa(999)?.faixa.nome).toBe("Essencial");
    // 4.999 → falta 1 para a Profissional.
    expect(proximaFaixa(4_999)).toEqual({ faixa: FAIXAS_DE_PRECO_CERTILLION[2], faltam: 1 });
    // Na última faixa não existe próxima — e a função DIZ isso, em vez de inventar.
    expect(proximaFaixa(25_000)).toBeNull();
    expect(proximaFaixa(60_000)).toBeNull();
  });
});

describe("o excedente de transferência vira assinatura na fatura", () => {
  it("dentro da franquia (200 KB × assinaturas) não há excedente", () => {
    // 3 assinaturas × 204.800 bytes = 614.400 — exatamente a franquia.
    expect(assinaturasExtrasPorTransferencia(3, 3 * 204_800)).toBe(0);
    expect(assinaturasEquivalentes(3, 3 * 204_800)).toBe(3);
  });

  it("1 byte além da franquia já é 1 assinatura extra (MB iniciado, estimativa para cima)", () => {
    expect(assinaturasExtrasPorTransferencia(3, 3 * 204_800 + 1)).toBe(1);
  });

  it("cada 1 MB extra é mais uma assinatura — a borda exata e a seguinte", () => {
    const franquia = 2 * TRANSFERENCIA_INCLUSA_POR_ASSINATURA_BYTES;
    // Exatamente 1 MB de excedente: 1 extra. 1 MB + 1 byte: 2 extras.
    expect(assinaturasExtrasPorTransferencia(2, franquia + BYTES_POR_ASSINATURA_EXTRA)).toBe(1);
    expect(assinaturasExtrasPorTransferencia(2, franquia + BYTES_POR_ASSINATURA_EXTRA + 1)).toBe(2);
  });

  it("o volume EQUIVALENTE decide a faixa — excedente pode empurrar para a faixa seguinte", () => {
    // 998 atos cobrados + 2 MB de excedente = 1.000 equivalentes → Essencial.
    const bytes = 998 * TRANSFERENCIA_INCLUSA_POR_ASSINATURA_BYTES + 2 * BYTES_POR_ASSINATURA_EXTRA;
    expect(assinaturasEquivalentes(998, bytes)).toBe(1_000);
    expect(faixaDoVolume(assinaturasEquivalentes(998, bytes)).nome).toBe("Essencial");
  });

  it("sem transferência medida (0 bytes), o equivalente é a contagem crua", () => {
    expect(assinaturasEquivalentes(42, 0)).toBe(42);
  });
});

describe("o custo estimado é volume × preço da faixa (pós-pago, sem franquia mínima)", () => {
  it("os quatro pontos, um por faixa, calculados à mão a partir da proposta", () => {
    // 100 × R$0,33 = R$33,00 → 3.300 centavos.
    expect(custoEstimadoCentavos(100)).toBe(3_300);
    // 1.000 × R$0,22 = R$220,00.
    expect(custoEstimadoCentavos(1_000)).toBe(22_000);
    // 5.000 × R$0,15 = R$750,00.
    expect(custoEstimadoCentavos(5_000)).toBe(75_000);
    // 25.000 × R$0,10 = R$2.500,00.
    expect(custoEstimadoCentavos(25_000)).toBe(250_000);
  });

  it("mês sem consumo custa zero — a verdade, não um placeholder", () => {
    expect(custoEstimadoCentavos(0)).toBe(0);
  });

  it("a franquia da proposta NÃO entra na soma — interpretação declarada no módulo", () => {
    // Se alguém somar a franquia da Essencial (R$325), 1.000 assinaturas dariam
    // 54.500 centavos em vez de 22.000 — este caso morre.
    expect(custoEstimadoCentavos(1_000)).toBe(22_000);
  });
});
