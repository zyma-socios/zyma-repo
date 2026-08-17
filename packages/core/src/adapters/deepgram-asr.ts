import { DeepgramClient, DeepgramError } from "@deepgram/sdk";
import { ASRResultSchema, type ASRRequest, type ASRResult } from "@repo/contracts";
import type { ASRPort } from "../ports/asr";
import { ASRError } from "../errors";

export interface DeepgramASROptions {
  /** Lido de DEEPGRAM_API_KEY se omitido. */
  apiKey?: string;
  /** Modelo padrão (nova-3 = flagship atual; nova-2 = fallback). */
  defaultModel?: string;
  /** Teto de parede de UMA chamada, em segundos. Ver `ASR_TIMEOUT_SECONDS`. */
  timeoutSeconds?: number;
  /** Retentativas DO SDK. Ver `ASR_SDK_RETRIES` — o padrão daqui é 0, não 2. */
  maxRetries?: number;
}

/**
 * Teto de parede de UMA transcrição, em segundos.
 *
 * A REST `transcribeUrl` é muito mais rápida que tempo real (uma consulta de 30
 * min volta em dezenas de segundos), então 90s é folga generosa e não
 * expectativa. O que ele existe para impedir é a chamada SEM TETO: o worker do
 * scribe tem `maxDuration = 300`, e uma requisição que pendura indefinidamente
 * consome o orçamento inteiro do job — inclusive o tempo reservado para
 * descartar o áudio.
 *
 * ────────────────────────────────────────────────────────────────────────────
 * ⚠️ POR QUE 90 E NÃO MAIS — 150 FOI CONSIDERADO E REVERTIDO (dono, 17/08/2026)
 *
 * O orçamento do pipeline no worker é 280s (`maxDuration` 300 menos a reserva de
 * 20s do `finally`), e ele **não inicia** tentativa que não caiba. Isso liga o
 * teto de UMA chamada ao número de tentativas que sobram, medido:
 *
 * - com **90s**: 3 × 90 + 1,5 = 271,5 ≤ 280 → as **3 tentativas** acontecem,
 *   mesmo quando cada falha queima o timeout inteiro;
 * - com **150s**: 2 × 150 + 0,5 = 300,5 > 280 → a 2ª tentativa **não inicia**,
 *   e uma falha lenta fica **sem retry nenhum**.
 *
 * Subir o teto compra folga para consulta longa e paga com o retry justamente no
 * caso mais lento. Ficou em 90 para o retry valer em todas as falhas.
 *
 * ⚠️ ESTE NÚMERO NÃO FOI MEDIDO EM PRODUÇÃO. É escolha informada, não observação:
 * ninguém cronometrou uma transcrição real de 30-40 min. Se o número real passar
 * de 90s, consultas longas passam a FALHAR onde antes só demoravam — e o conserto
 * é subir esta constante, aceitando a troca descrita acima.
 *
 * ✅ Recalibrar custa UMA LINHA e nenhum teste: o teste do adapter afirma que o
 * teto EXISTE e é finito, **nunca o valor**. Isso foi exercido de verdade — o
 * valor foi a 150 e voltou a 90 no mesmo dia, sem uma linha de teste tocada.
 */
export const ASR_TIMEOUT_SECONDS = 90;

/**
 * ☠️ RETENTATIVAS DO SDK: ZERO, E É DE PROPÓSITO.
 *
 * O `@deepgram/sdk` v5 retenta **2 vezes** por conta própria (conferido no
 * `requestWithRetries.js` INSTALADO: `DEFAULT_MAX_RETRIES = 2`, em 408/429 e
 * ≥500, com `Retry-After` honrado até 60s). Como o worker do scribe também
 * retenta, os dois se MULTIPLICAM: 3 tentativas de cima × 3 requisições de baixo
 * = até 9 chamadas pagas, com UM débito de franquia — e ~360s de parede contra um
 * `maxDuration` de 300.
 *
 * Deixando em 0, "3 tentativas" no worker significa 3 requisições. Quem decide
 * retentar é a camada que conhece o orçamento de tempo do job e o custo por
 * chamada; o SDK não conhece nenhum dos dois. Retry aninhado invisível é o tipo
 * de multiplicador que só aparece na fatura.
 */
export const ASR_SDK_RETRIES = 0;

/**
 * Adapter Deepgram do ASRPort (SDK v5: `new DeepgramClient` + `listen.v1.media`).
 * Nenhum tipo do Deepgram escapa da fronteira — entra ASRRequest, sai ASRResult.
 */
export class DeepgramASRAdapter implements ASRPort {
  private readonly client: DeepgramClient;
  private readonly defaultModel: string;
  private readonly timeoutSeconds: number;
  private readonly maxRetries: number;

  constructor(options: DeepgramASROptions = {}) {
    this.client = new DeepgramClient(options.apiKey ? { apiKey: options.apiKey } : {});
    this.defaultModel = options.defaultModel ?? "nova-3";
    this.timeoutSeconds = options.timeoutSeconds ?? ASR_TIMEOUT_SECONDS;
    this.maxRetries = options.maxRetries ?? ASR_SDK_RETRIES;
  }

  async transcribe(request: ASRRequest): Promise<ASRResult> {
    try {
      // No SDK v5 as opções de TRANSCRIÇÃO vão no primeiro argumento (junto com a
      // url); as de REQUISIÇÃO (timeout, retry, abort) vão no SEGUNDO —
      // `BaseRequestOptions` do `BaseClient.d.ts` instalado.
      const response = await this.client.listen.v1.media.transcribeUrl(
        {
          url: request.audioUrl,
          model: request.model ?? this.defaultModel, // nova-3 (ou nova-2 / nova-3-medical)
          language: request.language,
          smart_format: true,
        },
        { timeoutInSeconds: this.timeoutSeconds, maxRetries: this.maxRetries },
      );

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
