import type { AssistantToolCall, AssistantTurn } from "@repo/contracts";
import type { AssistantPort, AssistantTurnRequest } from "../ports/assistant";

/**
 * StubAssistantAdapter — o assistente determinístico e ROTEIRÁVEL.
 *
 * PAPEL: a bancada. Sem rede, sem chave, sem custo: dado um roteiro, produz
 * exatamente aquela sequência de turnos. É o que permite testar o laço, o
 * registry, as propostas e a interface (sprints 3-6) sem depender de o modelo
 * resolver chamar a ferramenta certa naquele dia.
 *
 * CUIDADO: um passo do roteiro é consumido por CHAMADA de `converse`, não por
 * mensagem do usuário — um turno com ferramenta gasta dois passos (o pedido e a
 * resposta depois do resultado), que é como o laço de verdade funciona.
 *
 * ⚠️ Roteiro que nomeia ferramenta ausente do payload LANÇA, e isso é
 * deliberado: o stub existe para provar caminho, e um teste que pede
 * `resumo_financeiro` a uma SECRETARIA precisa falhar barulhento em vez de
 * fabricar uma chamada que o filtro por papel jamais permitiria.
 */

/** Um passo do roteiro: pedir ferramenta, responder texto, ou os dois. */
export type StubAssistantStep = {
  /** Nome da ferramenta a chamar. Precisa existir no `tools` do request. */
  readonly tool?: string;
  /** Argumentos da chamada. NÃO são validados aqui — o laço é quem valida. */
  readonly args?: unknown;
  /** Texto do turno. Único quando não há `tool`. */
  readonly text?: string;
};

export interface StubAssistantOptions {
  readonly script?: readonly StubAssistantStep[];
  /** Resposta quando o roteiro acaba (ou não existe). Determinística. */
  readonly fallbackText?: string;
}

const DEFAULT_FALLBACK =
  "Não tenho o que acrescentar aqui. (Resposta do assistente de desenvolvimento.)";

export class StubAssistantAdapter implements AssistantPort {
  private readonly script: readonly StubAssistantStep[];
  private readonly fallbackText: string;
  private cursor = 0;

  constructor(options: StubAssistantOptions = {}) {
    this.script = options.script ?? [];
    this.fallbackText = options.fallbackText ?? DEFAULT_FALLBACK;
  }

  /** Quantos passos já foram consumidos — o teste do teto de passos usa. */
  get consumedSteps(): number {
    return this.cursor;
  }

  async converse(request: AssistantTurnRequest): Promise<AssistantTurn> {
    const step = this.script[this.cursor];
    this.cursor += 1;

    if (!step) {
      return turn({ text: this.fallbackText, stopReason: "end" });
    }

    if (step.tool) {
      const conhecida = request.tools.some((tool) => tool.name === step.tool);
      if (!conhecida) {
        throw new Error(
          `StubAssistantAdapter: o roteiro pede "${step.tool}", que não está no payload deste papel. ` +
            `Ferramentas oferecidas: ${request.tools.map((t) => t.name).join(", ") || "(nenhuma)"}.`,
        );
      }
      const call: AssistantToolCall = {
        // Id estável e legível: o teste que casa resultado com chamada fica
        // legível na falha, e nada aqui precisa ser aleatório.
        id: `stub-call-${this.cursor}`,
        name: step.tool,
        args: step.args ?? {},
        error: null,
      };
      return turn({ text: step.text ?? "", toolCalls: [call], stopReason: "tool_use" });
    }

    return turn({ text: step.text ?? this.fallbackText, stopReason: "end" });
  }
}

function turn(partial: {
  text: string;
  toolCalls?: AssistantToolCall[];
  stopReason: AssistantTurn["stopReason"];
}): AssistantTurn {
  return {
    text: partial.text,
    toolCalls: partial.toolCalls ?? [],
    stopReason: partial.stopReason,
    // Zeros e não números inventados: o sprint 2 soma custo a partir daqui, e
    // um consumo fictício do stub entraria na conta como se fosse gasto real.
    usage: {
      provider: "stub",
      model: "stub",
      inputTokens: 0,
      outputTokens: 0,
      cacheWriteTokens: 0,
      cacheReadTokens: 0,
    },
  };
}
