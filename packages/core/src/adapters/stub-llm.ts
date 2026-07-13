import { StructuredProntuarioSchema, type LLMStructureResult } from "@repo/contracts";
import type { LLMPort } from "../ports/llm";

/**
 * LLM determinístico para dev/teste — sem rede, sem chave. Ignora o request
 * (inclusive `mode`/`hints`); a seleção de prompt é responsabilidade dos
 * adapters reais e é coberta pelos testes de prompt.
 */
export class StubLLMAdapter implements LLMPort {
  async structure(): Promise<LLMStructureResult> {
    return StructuredProntuarioSchema.parse({
      queixaPrincipal: "[STUB] Cefaleia há ~5 dias com tontura ocasional.",
      historiaDoencaAtual:
        "[STUB] Cefaleia em aperto há 5 dias, pior no fim do dia; tontura ao levantar.",
      evolucao: "",
      antecedentes: "[STUB] Hipertenso; nega cirurgias prévias.",
      medicacoesEmUso: ["[STUB] Losartana 50 mg 1x/dia (uso irregular)"],
      alergias: ["[STUB] Dipirona"],
      sinaisVitais: "[STUB] PA 15x9,5; FC 82 bpm.",
      exameFisico: "[STUB] Ausculta cardíaca e pulmonar sem alterações.",
      resultados: "",
      hipotesesDiagnosticas: [
        "[STUB] Cefaleia tensional",
        "[STUB] Hipertensão descompensada (adesão irregular)",
      ],
      conduta: "[STUB] Reforçar adesão à losartana; retorno em 30 dias com PA anotada.",
      prescricoes: ["[STUB] Paracetamol 750 mg se dor, até 3x/dia"],
      observacoes: "",
    });
  }
}
