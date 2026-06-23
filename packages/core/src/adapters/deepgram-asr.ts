import { DeepgramClient, DeepgramError } from "@deepgram/sdk";
import { ASRResultSchema, type ASRRequest, type ASRResult } from "@repo/contracts";
import type { ASRPort } from "../ports/asr";
import { ASRError } from "../errors";

export interface DeepgramASROptions {
  /** Lido de DEEPGRAM_API_KEY se omitido. */
  apiKey?: string;
  /** Modelo padrão (nova-3 = flagship atual; nova-2 = fallback). */
  defaultModel?: string;
}

/**
 * Adapter Deepgram do ASRPort (SDK v5: `new DeepgramClient` + `listen.v1.media`).
 * Nenhum tipo do Deepgram escapa da fronteira — entra ASRRequest, sai ASRResult.
 */
export class DeepgramASRAdapter implements ASRPort {
  private readonly client: DeepgramClient;
  private readonly defaultModel: string;

  constructor(options: DeepgramASROptions = {}) {
    this.client = new DeepgramClient(options.apiKey ? { apiKey: options.apiKey } : {});
    this.defaultModel = options.defaultModel ?? "nova-3";
  }

  async transcribe(request: ASRRequest): Promise<ASRResult> {
    try {
      // No SDK v5 todas as opções vão no PRIMEIRO argumento (junto com a url).
      const response = await this.client.listen.v1.media.transcribeUrl({
        url: request.audioUrl,
        model: request.model ?? this.defaultModel, // nova-3 (ou nova-2 / nova-3-medical)
        language: request.language,
        smart_format: true,
      });

      // A resposta é uma união: ListenV1Response (síncrona) | ListenV1AcceptedResponse
      // (assíncrona, via callback). Sem callback, esperamos a síncrona.
      if (!("results" in response)) {
        throw new ASRError("Deepgram retornou resposta assíncrona inesperada (sem callback).");
      }

      const alternative = response.results.channels?.[0]?.alternatives?.[0];
      return ASRResultSchema.parse({
        transcript: alternative?.transcript ?? "",
        confidence: alternative?.confidence,
        language: request.language,
        durationSeconds: response.metadata.duration,
      });
    } catch (error) {
      if (error instanceof ASRError) throw error;
      if (error instanceof DeepgramError) {
        throw new ASRError(`Deepgram falhou: ${error.message}`, { cause: error });
      }
      throw error;
    }
  }
}
