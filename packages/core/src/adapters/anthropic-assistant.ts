import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import {
  toStrictJsonSchema,
  type AssistantMessage,
  type AssistantToolCall,
  type AssistantTurn,
  type ToolDefinition,
} from "@repo/contracts";
import type { AssistantPort, AssistantTurnRequest } from "../ports/assistant";
import { AssistantError } from "../errors";
import { ehContextoEstourado } from "../assistant/contexto-estourado";
import { serializeToolResult, validateToolCall } from "../assistant/tool-call";

/**
 * AnthropicAssistantAdapter — o assistente no Claude (D114).
 *
 * PAPEL: implementa o `AssistantPort` com tool-use livre (`tool_choice: auto`),
 * schemas em strict mode e cache de prompt no prefixo congelado (D107).
 *
 * CUIDADO: três particularidades do `claude-haiku-4-5` que NÃO valem para os
 * modelos maiores e que este arquivo respeita de propósito:
 * - `effort` não é aceito por ele (a chamada ERRA), e não é enviado;
 * - pensamento estendido fica DESLIGADO: o assistente responde pergunta
 *   operacional e chama ferramenta, e token gasto em raciocínio não paga;
 * - `cache_control` vai no ÚLTIMO bloco do system, que é onde o prefixo
 *   cacheável termina. Prefixo abaixo de 4.096 tokens simplesmente não cacheia,
 *   sem erro nenhum — some só o desconto.
 *
 * ⚠️ `maxRetries: 0` no cliente: a política de retry é NOSSA (uma repetição, só
 * para corpo malformado). Deixar o SDK repetir sozinho um 429 gastaria tempo do
 * usuário para chegar ao mesmo lugar, e um erro tipado é o que o laço quer.
 */

/** O modelo pago mais barato com tool-use confiável (D114). */
export const ANTHROPIC_ASSISTANT_DEFAULT_MODEL = "claude-haiku-4-5";

const DEFAULT_MAX_TOKENS = 1024;
/** Timeout explícito, nunca o default do SDK (10 min — mais que a rota vive). */
const DEFAULT_TIMEOUT_MS = 60_000;

export interface AnthropicAssistantOptions {
  /** Lida de ANTHROPIC_API_KEY quando omitida. */
  apiKey?: string;
  model?: string;
  maxTokens?: number;
  timeoutMs?: number;
  /** Injetado pelo teste para inspecionar o payload SEM tocar a rede. */
  fetch?: typeof fetch;
}

export class AnthropicAssistantAdapter implements AssistantPort {
  private readonly client: Anthropic;
  private readonly model: string;
  private readonly maxTokens: number;

  constructor(options: AnthropicAssistantOptions = {}) {
    const apiKey = (options.apiKey ?? process.env.ANTHROPIC_API_KEY ?? "").trim();
    if (!apiKey) {
      throw new AssistantError(
        "unconfigured",
        "AnthropicAssistantAdapter: sem chave (opções ou ANTHROPIC_API_KEY).",
      );
    }
    this.client = new Anthropic({
      apiKey,
      timeout: options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
      maxRetries: 0,
      ...(options.fetch ? { fetch: options.fetch } : {}),
    });
    this.model = options.model ?? process.env.ASSISTANT_ANTHROPIC_MODEL ?? ANTHROPIC_ASSISTANT_DEFAULT_MODEL;
    this.maxTokens = options.maxTokens ?? DEFAULT_MAX_TOKENS;
  }

  /**
   * Quantos tokens de ENTRADA esta requisição custaria — sem gerar resposta e
   * SEM COBRAR (AC-8.1.2).
   *
   * ☠️ EXISTE PARA QUE O PISO DA D107 SEJA MEDIDO PELO CONTADOR DO PROVEDOR, e
   * não estimado. O piso de 4.096 tokens não é escolha nossa: é a régua de
   * cache do `claude-haiku-4-5`, e **abaixo dela o cache não acontece e não dá
   * erro** — `cache_creation_input_tokens` volta 0, a resposta vem certa, e
   * ninguém investiga. Um número estimado aqui não distinguiria "passou raspando"
   * de "não passou".
   *
   * ⚠️ MONTA O CORPO PELO MESMO CAMINHO DO `callOnce` — `systemBlocks` e
   * `toAnthropicTool`, no mesmo cliente e no mesmo modelo. Uma segunda montagem
   * escrita à parte mediria uma requisição que ninguém envia, que é a classe de
   * erro dominante nesta base.
   *
   * ⛔ `count_tokens` é gratuito na Anthropic. Se um dia deixar de ser, este
   * docblock é o lugar onde a mudança tem de ser anotada — há script de gate
   * chamando isto em laço.
   */
  async contarTokensDeEntrada(request: AssistantTurnRequest): Promise<number> {
    try {
      const r = await this.client.messages.countTokens({
        model: this.model,
        system: systemBlocks(request.system),
        tools: request.tools.map(toAnthropicTool),
        messages: toAnthropicMessages(request.messages),
      });
      return r.input_tokens;
    } catch (error) {
      throw toAssistantError(error);
    }
  }

  async converse(request: AssistantTurnRequest): Promise<AssistantTurn> {
    try {
      return await this.callOnce(request);
    } catch (error) {
      // UM retry, e só para resposta ilegível — 429 e indisponibilidade sobem
      // na hora. Repetir um 429 aqui gastaria o tempo do usuário para chegar ao
      // mesmo lugar; quem decide esperar é o laço, que fala com ele.
      if (error instanceof AssistantError && error.reason === "invalid_response") {
        return await this.callOnce(request);
      }
      throw error;
    }
  }

  private async callOnce(request: AssistantTurnRequest): Promise<AssistantTurn> {
    let message: Anthropic.Messages.Message;
    try {
      message = await this.client.messages.create({
        model: this.model,
        max_tokens: request.maxOutputTokens ?? this.maxTokens,
        system: systemBlocks(request.system),
        tools: request.tools.map(toAnthropicTool),
        tool_choice: { type: "auto" },
        messages: toAnthropicMessages(request.messages),
      });
    } catch (error) {
      throw toAssistantError(error);
    }

    // Resposta sem bloco nenhum não é turno — vira `invalid_response` para
    // cair no retry acima, em vez de virar uma mensagem vazia para o usuário.
    if (!Array.isArray(message.content) || message.content.length === 0) {
      throw new AssistantError("invalid_response", "O provedor devolveu um turno vazio.");
    }

    const text = message.content
      .filter((block): block is Anthropic.Messages.TextBlock => block.type === "text")
      .map((block) => block.text)
      .join("");

    // Argumento do modelo REVALIDADO contra o Zod do catálogo antes de sair
    // daqui: inválido vira erro de ferramenta, não exceção (AC-1.3.4).
    const toolCalls: AssistantToolCall[] = message.content
      .filter((block): block is Anthropic.Messages.ToolUseBlock => block.type === "tool_use")
      .map((block) =>
        validateToolCall({ id: block.id, name: block.name, args: block.input }, request.tools),
      );

    return {
      text,
      toolCalls,
      stopReason:
        message.stop_reason === "tool_use"
          ? "tool_use"
          : message.stop_reason === "max_tokens"
            ? "max_tokens"
            : "end",
      usage: {
        provider: "anthropic",
        model: this.model,
        inputTokens: message.usage.input_tokens,
        /*
         * ☠️ NÃO SOMAR NADA AQUI — a polaridade é OPOSTA à do Gemini (B389).
         *
         * `output_tokens` da Anthropic já é o total INCLUSIVO e autoritativo
         * para cobrança: o raciocínio está DENTRO dele. O `.d.ts` instalado
         * (`@anthropic-ai/sdk@0.104.2`, `resources/messages/messages.d.ts`,
         * `OutputTokensDetails`) diz literalmente que
         * `output_tokens - thinking_tokens` aproxima a saída não-raciocínio.
         * No `gemini-assistant.ts` é preciso SOMAR; aqui, somar contaria duas
         * vezes. Os dois arquivos chegam ao mesmo significado por caminhos
         * inversos, e isso está escrito nos dois de propósito.
         */
        outputTokens: message.usage.output_tokens,
        cacheWriteTokens: message.usage.cache_creation_input_tokens ?? 0,
        cacheReadTokens: message.usage.cache_read_input_tokens ?? 0,
        /*
         * O que faltava deste lado é só a DISCRIMINAÇÃO, não o custo (B389): sem
         * ela o relatório do assistente ficaria MEIO CEGO — respondendo "quanto
         * custou" e não "quanto disso foi pensamento", que é a pergunta que
         * decide trocar de modelo. `output_tokens_details` é nulável no SDK;
         * ausente continua ausente, e não vira zero.
         */
        ...(message.usage.output_tokens_details
          ? { thinkingTokens: message.usage.output_tokens_details.thinking_tokens }
          : {}),
      },
    };
  }
}

/**
 * O system como blocos, com `cache_control` no ÚLTIMO.
 *
 * Um bloco só hoje — e a marcação é posicional mesmo assim, para que acrescentar
 * um bloco amanhã mova o ponto de corte junto em vez de deixar o cache parado
 * num pedaço do meio.
 *
 * ⚠️ Os `pedacos` variádicos existem para a TRAVA, e a razão está no achado 4 do
 * evaluator do sprint 1: com um bloco só, "primeiro" e "último" são o mesmo
 * objeto, e um teste com um bloco aprova as duas regras. O primeiro é exigido
 * pelo tipo para que "nenhum bloco" não exista — a produção passa um.
 */
export function systemBlocks(
  system: string,
  ...pedacos: string[]
): Anthropic.Messages.TextBlockParam[] {
  const blocos: Anthropic.Messages.TextBlockParam[] = [system, ...pedacos].map((text) => ({
    type: "text",
    text,
  }));
  const ultimo = blocos[blocos.length - 1]!;
  blocos[blocos.length - 1] = { ...ultimo, cache_control: { type: "ephemeral" } };
  return blocos;
}

/** Uma ferramenta do catálogo → a forma que o Claude aceita, em strict mode. */
export function toAnthropicTool(tool: ToolDefinition): Anthropic.Messages.Tool {
  return {
    name: tool.name,
    description: tool.descricao,
    input_schema: toStrictJsonSchema(
      z.toJSONSchema(tool.input),
    ) as Anthropic.Messages.Tool.InputSchema,
    /*
     * ☠️ `strict` SÓ NAS DE LEITURA — D157, e a razão foi MEDIDA contra a API,
     * não deduzida (B421).
     *
     * Com `strict: true` em todas as 17 ferramentas do papel ADMIN, a Anthropic
     * recusa a requisição inteira:
     *
     *     HTTP 400 · invalid_request_error · "Schema is too complex."
     *
     * Medido em 24/08/2026 contra `claude-haiku-4-5`: 0 ferramentas ✅ · 10 (só
     * leitura) ✅ · 14 ✅ · **15, 16 e 17 ⛔**. Não é contagem — 15 passam se
     * forem outras 15. É orçamento de COMPLEXIDADE agregada, e as duas maiores
     * (`agendar_consulta`, `cadastrar_paciente`) sozinhas já decidem: tirar
     * qualquer uma das duas faz as outras 16 passarem. ⚠️ E não é limite do
     * Haiku: o `claude-sonnet-4-5` recusa o mesmo payload.
     *
     * ⛔ **O EFEITO EM PRODUÇÃO SERIA TOTAL PARA GESTÃO**: `buildRegistry`
     * entrega 17 ferramentas a `ADMIN` e a `ADMIN,MEDICO` — toda mensagem
     * desses dois papéis viraria 400 no modelo pago. `MEDICO` (12) e
     * `SECRETARIA` (10) passariam. Um rollout por clínica acertaria umas e
     * quebraria outras conforme o cargo de quem perguntasse.
     *
     * ✅ **Por que a escrita pode abrir mão disto, e a leitura não**: ferramenta
     * de escrita NÃO EXECUTA quando o modelo a chama — ela vira `AssistantProposal`
     * e espera clique humano (D104) —, e o argumento é REVALIDADO contra o Zod do
     * catálogo em `validateToolCall` antes de sair do adapter (AC-1.3.4). O
     * `strict` ali era defesa em profundidade, não a única parede. Nas de leitura
     * ele fica, porque são elas que rodam sozinhas dentro do laço.
     *
     * ⚠️ **O que se perde, escrito para ninguém redescobrir**: sem `strict` o
     * provedor pode devolver um argumento fora do schema, e a recusa passa a
     * acontecer do NOSSO lado — vira `erro de ferramenta` para o modelo em vez
     * de nunca ter sido gerado. Custa uma iteração do laço quando acontece.
     *
     * ⚠️ **Gatilho de reabertura**: se o catálogo de leitura crescer, este mesmo
     * teto volta a morder — agora pelas 10 de leitura. A trava que mede isso é
     * `anthropic-limite-de-schema.test.ts`, e ela conta o orçamento em vez de
     * confiar neste comentário.
     */
    ...(tool.risco === "leitura" ? { strict: true } : {}),
  };
}

/**
 * O histórico do port → mensagens do Claude.
 *
 * ⚠️ Resultados de ferramenta CONSECUTIVOS entram numa mensagem só. A API exige
 * que todos os `tool_result` de um mesmo turno do assistente venham juntos —
 * mandar um por mensagem devolve 400, e só com chamada paralela (que o laço já
 * permite), o que faria a falha aparecer tarde e de forma intermitente.
 */
export function toAnthropicMessages(
  messages: readonly AssistantMessage[],
): Anthropic.Messages.MessageParam[] {
  const out: Anthropic.Messages.MessageParam[] = [];

  for (const message of messages) {
    if (message.role === "user") {
      out.push({ role: "user", content: message.content });
      continue;
    }

    if (message.role === "assistant") {
      const content: Anthropic.Messages.ContentBlockParam[] = [];
      // Bloco de texto vazio é recusado pela API — o turno que só chamou
      // ferramenta não tem texto, e isso é normal.
      if (message.content.trim()) content.push({ type: "text", text: message.content });
      /*
       * ☠️ CHAMADA REJEITADA TAMBÉM VIRA BLOCO — e o `continue` que estava aqui
       * MATAVA A CONVERSA (B411).
       *
       * Quando o adapter reprova os argumentos (fora do Zod do catálogo, ou
       * ferramenta que não existe), ele marca `call.error` — e o LAÇO EXECUTA
       * ASSIM MESMO, devolvendo o erro ao modelo para ele corrigir. É o
       * AC-1.3.4, e é o desenho certo.
       *
       * Só que pular o bloco aqui quebrava o protocolo: o `tool_result` daquela
       * chamada ia junto, sem o `tool_use` correspondente, e a API recusa a
       * conversa inteira:
       *
       *   400 · "unexpected `tool_use_id` found in `tool_result` blocks. Each
       *   `tool_result` block must have a corresponding `tool_use` block in the
       *   previous message."
       *
       * ⚠️ E o efeito era pior do que parece: com a trava de servidor da 4.4, o
       * turno que pede ferramenta não tem TEXTO — então, com o único bloco
       * pulado, a mensagem do assistente ficava VAZIA e sumia inteira. O request
       * saía com três `user` seguidos e nenhum `assistant`. Medido: a pergunta
       * "Como está o mês?" morria SEMPRE, nos dois cargos que a fazem, enquanto
       * "Como está o financeiro da semana?" — mesma ferramenta, outro formato de
       * período — passava. O que separava as duas era a validação do argumento.
       *
       * ⛔ Não filtre esta lista. O que o modelo pediu tem de aparecer no
       * histórico exatamente como ele pediu, senão o resultado que volta não
       * tem a quem pertencer.
       */
      for (const call of message.toolCalls ?? []) {
        content.push({
          type: "tool_use",
          id: call.id,
          name: call.name,
          /* `input` tem de ser objeto. Argumento reprovado pode ser qualquer
             coisa — string, número, `null` —, e mandá-lo cru trocaria um 400
             por outro. */
          input:
            call.args && typeof call.args === "object" && !Array.isArray(call.args)
              ? (call.args as Record<string, unknown>)
              : {},
        });
      }
      if (content.length > 0) out.push({ role: "assistant", content });
      continue;
    }

    const bloco: Anthropic.Messages.ToolResultBlockParam = {
      type: "tool_result",
      tool_use_id: message.toolCallId,
      content: serializeToolResult(message.name, message.result),
      is_error: !message.result.ok,
    };
    const anterior = out[out.length - 1];
    if (anterior && anterior.role === "user" && Array.isArray(anterior.content)) {
      (anterior.content as Anthropic.Messages.ContentBlockParam[]).push(bloco);
    } else {
      out.push({ role: "user", content: [bloco] });
    }
  }

  return out;
}

/**
 * Erro do provedor → erro TIPADO que o laço sabe transformar em mensagem.
 *
 * Nenhum deles derruba o processo: 429 vira `rate_limited` (o laço diz "tente
 * de novo em instantes"), corpo quebrado vira `invalid_response`, e o resto vira
 * `unavailable`. Sem isso o laço teria que ler a mensagem do erro para decidir.
 */
function toAssistantError(error: unknown): AssistantError {
  if (error instanceof AssistantError) return error;

  /*
   * ☠️ ANTES do `APIError`, e a ordem é o conserto: no SDK 0.104.2
   * `APIConnectionTimeoutError extends APIConnectionError extends APIError`,
   * então o ramo genérico capturava o timeout primeiro e este aqui era código
   * morto — `status` vinha `undefined`, não batia o 429, e um timeout saía como
   * `unavailable` ("tente de novo"), que a queda automática da D128 leria como
   * provedor caído.
   *
   * As outras subclasses de `APIError` no `.d.ts` instalado — `BadRequest`(400),
   * `Authentication`(401), `PermissionDenied`(403), `NotFound`(404),
   * `Conflict`(409), `UnprocessableEntity`(422), `RateLimit`(429),
   * `InternalServer` — todas têm `status` concreto e são decididas pelo status
   * abaixo, então a ordem entre elas não importa. As duas SEM status são
   * `APIConnectionError` e `APIUserAbortError`, e ambas já caem no `unavailable`
   * que é o destino certo delas.
   */
  if (error instanceof Anthropic.APIConnectionTimeoutError) {
    return new AssistantError("timeout", "O provedor demorou além do limite.", { cause: error });
  }

  if (error instanceof Anthropic.APIError) {
    if (error.status === 429) {
      return new AssistantError("rate_limited", "O provedor recusou por excesso de chamadas.", {
        cause: error,
      });
    }
    /*
     * ☠️ ESTE PAYLOAD É GRANDE DEMAIS ≠ O PROVEDOR CAIU (`P6`, decidido pelo dono
     * em 20/08/2026). Os dois chegam como 400 e o `type` é `invalid_request_error`
     * nos dois — o único sinal é a FRASE.
     *
     * ⚠️ INSPECIONAR NÃO É PROPAGAR. `ehContextoEstourado` lê a mensagem para
     * decidir uma classe e o texto morre lá dentro; nada dele entra na mensagem,
     * no `cause`, no log ou no Sentry. A regra que continua valendo, inteira, é a
     * do parágrafo abaixo.
     */
    if (ehContextoEstourado(error.message)) {
      return new AssistantError(
        "context_too_long",
        "A conversa ficou longa demais para o provedor.",
      );
    }
    /*
     * ☠️ 400 É PERMANENTE ATÉ PROVA EM CONTRÁRIO (D158) — a inversão do default.
     *
     * Até 24/08/2026 todo 400 que não casasse as frases de contexto caía no
     * `unavailable` de baixo, que significa "tente de novo". A B421 mostrou o
     * custo disso: `"Schema is too complex."` é um 400 que **nenhuma tentativa
     * conserta**, e o produto convidava a pessoa a insistir para sempre.
     *
     * ⚠️ Perseguir frase por frase não escala — ninguém enumera de antemão o que
     * um provedor vai inventar. O STATUS, sim: `400` quer dizer "seu pedido está
     * errado". A exceção conhecida (`context_too_long`) fica ACIMA desta linha,
     * porque ela é a única com conserto automático.
     *
     * ⛔ E `401` continua caindo no `unavailable` de baixo, **de propósito**:
     * chave ruim num provedor é o caso em que cair para o segundo É a coisa
     * certa, porque lá a chave é outra.
     */
    if (error.status === 400) {
      return new AssistantError("pedido_invalido", "Anthropic HTTP 400.");
    }

    /*
     * ☠️ Nem a mensagem NEM o `cause` (invariante 5). A mensagem de um 400 da
     * Anthropic pode citar o conteúdo do request, e o assistente trafega nome de
     * paciente — medido no gate `testar-sistema:falhas` do sprint 1.
     *
     * O `cause` sai junto de propósito, e é a parte que quase passou batido: o
     * Sentry SERIALIZA a cadeia de `cause`, então preservar o erro original aqui
     * reabriria a mesma porta por dentro. As outras construções deste arquivo
     * mantêm `cause` porque ali ele é um erro LOCAL (timeout, parse), sem corpo
     * de provedor dentro.
     */
    return new AssistantError("unavailable", `Anthropic HTTP ${error.status ?? "?"}.`);
  }

  // Corpo vazio ou JSON quebrado chega aqui como erro de parse do SDK.
  if (error instanceof SyntaxError) {
    return new AssistantError("invalid_response", "O provedor devolveu uma resposta ilegível.", {
      cause: error,
    });
  }

  return new AssistantError("unavailable", "Falha ao falar com o provedor do assistente.", {
    cause: error,
  });
}
