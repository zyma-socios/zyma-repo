import type {
  ASRRequest,
  ASRResult,
  LLMStructureRequest,
  LLMStructureResult,
  WhatsAppInbound,
  WhatsAppOutbound,
  WhatsAppSendResult,
} from "@repo/contracts";
import { DEMO_MARKER } from "@repo/contracts";
import type { ASRPort } from "../ports/asr";
import type { LLMPort } from "../ports/llm";
import type { WhatsAppPort } from "../ports/whatsapp";
import { LLMError, WhatsAppError } from "../errors";

/**
 * WhatsApp placeholder — dev sem credencial da Meta.
 *
 * Loga o que SERIA enviado (inclusive o nome do template e os parâmetros, que
 * é o que interessa revisar antes de a conta existir) e devolve um wamid
 * sintético, para o resto do fluxo poder persistir e correlacionar.
 *
 * `parseInbound` recusa sempre: sem app secret não há assinatura para
 * verificar, e aceitar payload não verificado — mesmo em dev — criaria um
 * caminho de escrita no banco a partir de request anônima.
 */
export class NoopWhatsAppAdapter implements WhatsAppPort {
  async send(message: WhatsAppOutbound): Promise<WhatsAppSendResult> {
    const preview =
      message.kind === "template"
        ? `template ${message.templateName} [${message.params.join(" | ")}]`
        : message.body;
    console.info(`[whatsapp:noop] → ${message.to}: ${preview}`);

    return { messageId: `noop_${Date.now().toString(36)}` };
  }

  async parseInbound(input: {
    rawBody: string;
    signature: string | null;
  }): Promise<WhatsAppInbound> {
    void input; // sem app secret não há assinatura a conferir
    throw new WhatsAppError("WhatsApp não configurado: webhook não pode ser verificado.");
  }
}

/**
 * ASR placeholder — dev sem DEEPGRAM_API_KEY. Devolve uma consulta demo
 * plausível em pt-BR para o pipeline inteiro rodar de ponta a ponta.
 */
export class PlaceholderASRAdapter implements ASRPort {
  async transcribe(request: ASRRequest): Promise<ASRResult> {
    void request; // o áudio real é ignorado no modo demonstração
    return {
      transcript:
        `${DEMO_MARKER} ` +
        "Médico: Bom dia, o que trouxe você aqui hoje? Paciente: Doutor, estou com " +
        "dor de cabeça forte há três dias, principalmente do lado direito, e um pouco " +
        "de enjoo. Médico: Alguma febre? Paciente: Não medi, mas acho que não. Médico: " +
        "Você usa algum remédio contínuo? Paciente: Só losartana cinquenta miligramas " +
        "de manhã, para pressão. Médico: Alguma alergia? Paciente: Dipirona me dá " +
        "reação. Médico: Sua pressão hoje está treze por oito, frequência setenta e " +
        "oito. Vou examinar. Sem rigidez de nuca, pupilas normais. Parece uma cefaleia " +
        "tensional com componente migranoso. Vou prescrever paracetamol setecentos e " +
        "cinquenta, um comprimido de oito em oito horas se dor, e quero que você " +
        "reduza cafeína e durma melhor. Se piorar, ou vier febre, volte imediatamente. " +
        "Retorno em quinze dias para reavaliar.",
      confidence: 0.94,
      language: "pt-BR",
      durationSeconds: 180,
    };
  }
}

/**
 * LLM placeholder — dev sem crédito na API. Estrutura por heurística simples
 * a partir da transcrição (o suficiente para exercitar revisão/aprovação).
 */
export class PlaceholderLLMAdapter implements LLMPort {
  async structure(request: LLMStructureRequest): Promise<LLMStructureResult> {
    // Extração por imagem (D43) exige provedor de visão real: erro explícito na
    // fronteira, nunca silêncio (SPEC 2.1). O modo demonstração não a suporta.
    if (request.kind === "imagem") {
      throw new LLMError(
        "Extração por imagem exige um provedor de visão (Gemini/Claude); o modo demonstração não a suporta.",
      );
    }
    const t = request.transcript;
    const has = (s: string) => t.toLowerCase().includes(s);
    // Todo campo carrega o prefixo de demonstração (B8): sem isso o prontuário
    // fictício saía plausível e sem aviso — igual ao [STUB] do stub-llm.ts.
    const d = (s: string) => `${DEMO_MARKER} ${s}`;
    return {
      queixaPrincipal: d(
        has("dor de cabeça")
          ? "Cefaleia há 3 dias, predominância à direita, associada a náusea"
          : t.slice(0, 120),
      ),
      historiaDoencaAtual: d(
        "Paciente relata quadro com início há 3 dias, sem febre aferida. Nega outros sintomas associados.",
      ),
      antecedentes: has("pressão") ? d("Hipertensão arterial em tratamento.") : undefined,
      medicacoesEmUso: has("losartana") ? [d("Losartana 50 mg 1x/dia")] : [],
      alergias: has("dipirona") ? [d("Dipirona")] : [],
      sinaisVitais: has("treze por oito") ? d("PA 130x80 mmHg · FC 78 bpm") : undefined,
      exameFisico: has("rigidez")
        ? d("Sem rigidez de nuca; pupilas isocóricas e fotorreagentes.")
        : undefined,
      hipotesesDiagnosticas: has("cefaleia")
        ? [d("Cefaleia tensional com componente migranoso")]
        : [],
      conduta: d(
        "Analgesia condicional, higiene do sono e redução de cafeína. Orientado retorno imediato se piora ou febre. Reavaliação em 15 dias.",
      ),
      prescricoes: has("paracetamol")
        ? [d("Paracetamol 750 mg — 1 comprimido VO 8/8h se dor")]
        : [],
      observacoes: d("Rascunho gerado em modo demonstração (sem provedor de IA configurado)."),
    };
  }
}
