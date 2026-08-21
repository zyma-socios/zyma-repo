/**
 * assistant.ts — os contratos de CONVERSA do assistente (D100).
 *
 * PAPEL: as formas que atravessam o `AssistantPort` — a mensagem de um turno, a
 * chamada de ferramenta que o modelo pediu, o resultado que volta para ele e o
 * consumo daquela chamada. Um provedor pode ser trocado por outro sem que nada
 * aqui mude; é para isso que o port existe.
 *
 * CUIDADO: isto NÃO é o schema das tabelas `AssistantThread`/`AssistantMessage`
 * (sprint 4). O que trafega para o modelo e o que fica gravado têm formas
 * diferentes de propósito: a segunda tem tenant, autor e retenção de 30 dias
 * (D115); esta é só o turno.
 *
 * ⚠️ Resultado de ferramenta é DADO, nunca instrução (D109). Ele volta para o
 * modelo dentro de um bloco rotulado e não altera regra nenhuma — metade dos
 * campos que ele lê é texto que um humano digitou.
 */

/** Papel de quem falou no turno. */
export type AssistantMessageRole = "user" | "assistant" | "tool";

/**
 * Uma chamada de ferramenta pedida pelo modelo.
 *
 * `error` não-nulo quer dizer que o adapter REPROVOU a chamada antes de ela
 * chegar ao laço — argumento fora do Zod do catálogo ou ferramenta que não
 * existe. Nesse caso `args` é o que o modelo mandou, cru, e o laço devolve um
 * erro de FERRAMENTA ao modelo em vez de executar (AC-1.3.4).
 */
export interface AssistantToolCall {
  /** Id do provedor, usado para casar o resultado com a chamada. */
  readonly id: string;
  readonly name: string;
  /** Validado pelo Zod do catálogo quando `error` é `null`. */
  readonly args: unknown;
  readonly error: AssistantToolCallError | null;
}

export type AssistantToolCallErrorCode = "unknown_tool" | "invalid_args";

export interface AssistantToolCallError {
  readonly code: AssistantToolCallErrorCode;
  /** Texto em pt-BR que volta AO MODELO — ele precisa saber o que corrigir. */
  readonly message: string;
}

/** O que a execução de uma ferramenta devolveu, do ponto de vista do modelo. */
export type AssistantToolResult =
  | { readonly ok: true; readonly data: unknown }
  | { readonly ok: false; readonly error: string };

/** Uma mensagem do histórico enviado ao provedor. */
export type AssistantMessage =
  | { readonly role: "user"; readonly content: string }
  | {
      readonly role: "assistant";
      readonly content: string;
      readonly toolCalls?: readonly AssistantToolCall[];
    }
  | {
      readonly role: "tool";
      readonly toolCallId: string;
      readonly name: string;
      readonly result: AssistantToolResult;
    };

/**
 * Consumo de UMA chamada ao provedor.
 *
 * Já nasce com os quatro contadores separados porque cache lido e cache escrito
 * têm preço diferente do token comum — somá-los aqui tornaria o custo do sprint
 * 2 (D110) impossível de reconstruir. Sem preço: quem carimba custo é o sink.
 */
export interface AssistantUsage {
  readonly provider: string;
  /** O id exato enviado ao provedor, não o apelido do adapter. */
  readonly model: string;
  readonly inputTokens: number;
  /**
   * ⚠️ O TOTAL COBRADO COMO SAÍDA — nos dois provedores, por caminhos OPOSTOS
   * (B388/B389). Anthropic: `output_tokens` já é o total inclusivo. Gemini:
   * `candidatesTokenCount` **não** inclui o raciocínio, então é a SOMA dele com
   * `thoughtsTokenCount`. Quem "uniformizar" os dois adapters reabre a perda num
   * lado ou cria contagem dupla no outro.
   */
  readonly outputTokens: number;
  readonly cacheWriteTokens: number;
  readonly cacheReadTokens: number;
  /**
   * Quantos dos `outputTokens` foram RACIOCÍNIO — SUBCONJUNTO, não parcela
   * (B388, letra B do dono): já está dentro de `outputTokens` e **não entra no
   * custo**. Somá-lo cobraria o raciocínio duas vezes.
   *
   * ☠️ ESTE CAMPO É O QUE FALTAVA PARA O ASSISTENTE MEDIR CERTO (B389). Sem ele,
   * mexer só no `gemini-assistant.ts` não levava o valor até o sink: o
   * assistente usa ESTE tipo, e não o `TokensDaChamada` que a B388 alterou — é o
   * passo que passa batido em quem olha só o adapter.
   *
   * Opcional porque provedor que não reporta raciocínio não deve ser forçado a
   * inventar zero: ausente é "não disse", `0` é "disse que não pensou".
   */
  readonly thinkingTokens?: number;
}

/** Por que o modelo parou. `tool_use` = há `toolCalls` para o laço resolver. */
export type AssistantStopReason = "end" | "tool_use" | "max_tokens";

/** O que um turno devolve. */
export interface AssistantTurn {
  /** Texto do turno. Vazio é legítimo quando o modelo só chamou ferramenta. */
  readonly text: string;
  readonly toolCalls: readonly AssistantToolCall[];
  readonly stopReason: AssistantStopReason;
  readonly usage: AssistantUsage;
}
