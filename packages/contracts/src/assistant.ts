import { z } from "zod";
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

/* ── O protocolo do stream (Sprint 4, feature 4.2) ────────────────────── */

/**
 * Por que a conversa parou, quando ela para mal.
 *
 * ⚠️ CÓDIGO, NUNCA FRASE. É o que a interface lê para escolher qual dos seis
 * estados renderizar (AC-4.3.1) — e para distinguir os DOIS 429, que precisam
 * de textos diferentes (AC-4.2.4). Um 429 mudo faz o usuário repetir a ação que
 * acabou de ser barrada; um que diz "a clínica toda atingiu o limite" faz ele
 * esperar, que é a coisa certa.
 *
 * ⚠️ E nenhum deles carrega detalhe do provedor. O que atravessa o SSE chega ao
 * navegador — é a última fronteira antes do usuário (invariante 5).
 */
export const ASSISTANT_STREAM_ERROR_CODES = [
  /** `ASSISTANT_DISABLED=1` — o assistente está desligado (D113). */
  "disabled",
  /** O teto de gasto da EMPRESA no mês foi cruzado (D113). */
  "budget_exceeded",
  /** 11ª mensagem DESTE usuário em 60s. */
  "rate_limited_user",
  /** 41ª mensagem DESTA clínica em 60s. */
  "rate_limited_tenant",
  /** A franquia de mensagens do mês acabou (D112). */
  "quota_exhausted",
  /** Sem assinatura ativa, ou plano não resolvido — capacidade zero. */
  "no_entitlement",
  /** O provedor falhou. A mensagem parcial foi persistida (AC-4.2.6). */
  "provider",
  /** A conversa ficou longa demais para o provedor (`P6`). */
  "context_too_long",
  /** Qualquer outra coisa. Nunca leva detalhe junto. */
  "internal",
] as const;
export type AssistantStreamErrorCode = (typeof ASSISTANT_STREAM_ERROR_CODES)[number];

/**
 * Um evento do SSE do assistente.
 *
 * ⚠️ Os nomes são CURTOS de propósito (`t`, e não `tipo`): o campo vai em toda
 * linha do stream, e o stream é o caminho quente da feature.
 */
export const AssistantStreamEventSchema = z.discriminatedUnion("t", [
  /** A conversa começou; o id serve para a interface casar o que já mostrou. */
  z.object({ t: z.literal("inicio"), threadId: z.string(), messageId: z.string() }),
  /** O modelo pediu uma ferramenta — é o "passo de ferramenta" visível na tela. */
  z.object({ t: z.literal("passo"), passo: z.number().int().min(1), ferramenta: z.string() }),
  /** Um pedaço de texto da resposta. */
  z.object({ t: z.literal("texto"), texto: z.string() }),
  /**
   * Fim do turno.
   *
   * `incompleta` é a marca do AC-4.2.6: a resposta parou no meio e o que o
   * usuário leu FOI persistido. A interface a mostra como tarja, não apaga.
   */
  z.object({
    t: z.literal("fim"),
    /**
     * `null` quando a gravação falhou — ver `guardada`. A resposta existe na
     * tela e não tem linha no banco, então não tem id.
     */
    messageId: z.string().nullable(),
    incompleta: z.boolean(),
    passos: z.number().int().min(0),
    /**
     * ☠️ `false` quando o BANCO caiu ao gravar a resposta que a pessoa já leu
     * (B404). Ausente no caminho feliz, de propósito: um campo sempre presente
     * convidaria a interface a mostrar "guardada ✓", que é ruído.
     *
     * ⚠️ NÃO confundir com `incompleta`, que é o provedor caindo NO MEIO — ali
     * o texto é parcial e **foi** persistido. Aqui o texto é inteiro e **não**
     * foi. Os dois avisam a pessoa, por motivos opostos.
     */
    guardada: z.literal(false).optional(),
    /**
     * ☠️ Horários que a resposta citou e que NÃO estavam no dado lido (B409).
     *
     * Ausente no caso normal. A assistente inventou `9h30` sobre uma agenda de
     * 9h em três rodadas medidas, sempre o mesmo minuto — e hora de consulta é
     * o que faz o paciente aparecer na porta.
     *
     * ⚠️ **A marca não corrige o texto**: adivinhar qual horário do dado ela
     * quis dizer é pior que o defeito, porque some o rastro. Ela AVISA.
     */
    horariosSuspeitos: z.array(z.string()).optional(),
    /**
     * ☠️ As PROPOSTAS de escrita nascidas no turno (Sprint 5, D104). Ausentes no
     * caso normal — a maioria das perguntas só lê.
     *
     * Cada uma vira um cartão que a pessoa confirma ou rejeita. ⚠️ O prazo vai
     * em ISO, e é a ÚNICA saída do assistente em que isso acontece: a régua da
     * B402/D134 é sobre o que o MODELO lê (hora de parede, um relógio só), e
     * isto aqui não passa pelo modelo — é a interface contando o tempo contra o
     * relógio de quem está olhando.
     */
    propostas: z
      .array(
        z.object({
          propostaId: z.string(),
          tool: z.string(),
          /** O que vai acontecer, com NOME e não com id (D140). */
          resumo: z.string(),
          expiraEmISO: z.string(),
          /** O aviso de dado de paciente, quando a ferramenta pede (AC-5.2.6). */
          aviso: z.string().nullable(),
          /**
           * ☠️ O que o CARTÃO mostra e o MODELO não vê (achado do gate de
           * segurança): nome inteiro, telefone e documento de um cadastro. Vem
           * dos `args` da proposta, que nunca viajam ao provedor — enquanto o
           * `resumo`, que viaja, leva só o primeiro nome (D132).
           */
          detalhe: z.string().nullable(),
        }),
      )
      .optional(),
  }),
  z.object({ t: z.literal("erro"), codigo: z.enum(ASSISTANT_STREAM_ERROR_CODES) }),
]);
export type AssistantStreamEvent = z.infer<typeof AssistantStreamEventSchema>;

/** Corpo do `POST /api/assistant/stream`. */
export const AssistantStreamRequestSchema = z.object({
  /** Ausente = conversa nova. */
  threadId: z.string().min(1).nullable().default(null),
  /**
   * A pergunta. Teto generoso, mas FINITO: sem ele, um cliente pode empurrar
   * megabytes para dentro do prefixo do provedor — que cobra por token e cujo
   * 400 de contexto estourado a gente paga para descobrir.
   */
  mensagem: z.string().min(1).max(4_000),
  /** A superfície de onde a pessoa perguntou (D108). Só o ID, nunca o dado. */
  superficie: z.string().min(1).nullable().default(null),
});
export type AssistantStreamRequest = z.infer<typeof AssistantStreamRequestSchema>;
