/**
 * adapter-choice.ts — qual provedor o assistente usa, e em que ORDEM. Puro.
 *
 * PAPEL: no molde do `scribe/adapter-choice.ts` (a regressão do B7), com uma
 * diferença: aqui a resposta é uma ORDEM DE PREFERÊNCIA, não uma escolha única
 * (D128). `ASSISTANT_ADAPTER` define a CABEÇA da fila, nunca a fila inteira.
 *
 * CUIDADO: a função não instancia nada e não lê `process.env` — recebe flags
 * prontas. É por isso que ela é testável, e é onde a precedência do kill-switch
 * fica visível: `anthropicUsable`/`geminiUsable` JÁ embutem `ASSISTANT_DISABLED`
 * (ver `assistantEnvFlags` em `build.ts`).
 *
 * ⚠️ A QUEDA AUTOMÁTICA em runtime (tentar o segundo da fila quando o primeiro
 * devolve 429) NÃO existe na v1 (D128). A ordem é composição, não retry — e
 * quando a queda for construída, "o provedor caiu" DEVE trocar de adapter e "o
 * teto de gasto foi cruzado" (D113) DEVE parar tudo. Misturar os dois fura a
 * única rede de segurança do caixa, que é a forma do B7 só que mais cara.
 */

/**
 * Os provedores possíveis. 🔴 `deepseek` NÃO está aqui e não entra (D129).
 *
 * O motivo não é custo: o `IntentPort` manda uma frase curta do paciente; o
 * assistente mandaria nome, agenda e vínculo paciente↔médico, que já é dado de
 * saúde pelo art. 5º, II da LGPD. O adapter da DeepSeek existe no repositório e
 * está a um import de distância — por isso a trava também é de TESTE, varrendo
 * os valores de env, e não só a boa vontade deste tipo.
 */
export type AssistantChoice = "gemini" | "anthropic" | "stub";

/** Os valores que `ASSISTANT_ADAPTER` aceita. Qualquer outro é ignorado. */
export const ASSISTANT_ADAPTER_VALUES: readonly AssistantChoice[] = [
  "gemini",
  "anthropic",
  "stub",
];

export type AssistantChoiceResult =
  | { order: AssistantChoice[] }
  | { throwInProd: true };

export interface AssistantChoiceEnv {
  /** `ASSISTANT_ADAPTER`. Valor desconhecido é tratado como ausente. */
  assistantAdapter: string | undefined;
  /**
   * Ausente = NÃO utilizável.
   *
   * Opcionais e fail-closed de propósito: quem esquece de passar a flag perde o
   * provedor, nunca ganha um provedor fantasma. É o que deixa o teste da
   * regressão do B7 citar só o provedor que está em jogo.
   */
  anthropicUsable?: boolean;
  geminiUsable?: boolean;
  isProd: boolean;
  /** Aviso de env digitada errada. Sem sink, o aviso não acontece — e só isso. */
  onWarn?: (message: string) => void;
}

/**
 * A ordem de preferência de provedores do assistente.
 *
 * Regras, nesta ordem:
 * 1. `ASSISTANT_ADAPTER=stub` tem provedor próprio (não precisa de chave).
 * 2. Provedor NÃO utilizável nunca entra na ordem — nem quando a env o nomeia.
 *    Era exatamente esse o furo do B7: o despacho por env vinha ANTES da
 *    checagem de credencial e devolvia um adapter sem crédito.
 * 3. O padrão é `gemini` na frente (D114 — chave gratuita enquanto não há
 *    crédito), e `ASSISTANT_ADAPTER` só move a cabeça da fila.
 * 4. Ordem vazia: em produção é fail-closed (`throwInProd`), em dev cai no stub
 *    para o fluxo rodar sem credencial nenhuma.
 */
export function resolveAssistantChoice(env: AssistantChoiceEnv): AssistantChoiceResult {
  const head = normalizeAdapter(env.assistantAdapter, env.onWarn);

  if (head === "stub") return { order: ["stub"] };

  // A ordem padrão da D114: Gemini primeiro, Anthropic depois.
  const order: AssistantChoice[] = [];
  if (env.geminiUsable) order.push("gemini");
  if (env.anthropicUsable) order.push("anthropic");

  if (head && order.includes(head)) {
    order.splice(order.indexOf(head), 1);
    order.unshift(head);
  }

  if (order.length > 0) return { order };
  if (env.isProd) return { throwInProd: true };
  return { order: ["stub"] };
}

/**
 * `ASSISTANT_ADAPTER` → escolha conhecida, ou `undefined`.
 *
 * Env digitada errada ("gemeni", "claude") não escolhe provedor por acidente:
 * vira ausente e avisa. Silenciar aqui faria uma clínica rodar meses no
 * provedor errado sem ninguém perceber.
 */
function normalizeAdapter(
  raw: string | undefined,
  onWarn?: (message: string) => void,
): AssistantChoice | undefined {
  const value = raw?.trim();
  if (!value) return undefined;
  if ((ASSISTANT_ADAPTER_VALUES as readonly string[]).includes(value)) {
    return value as AssistantChoice;
  }
  onWarn?.(
    `ASSISTANT_ADAPTER="${value}" não é um provedor conhecido (${ASSISTANT_ADAPTER_VALUES.join(
      " | ",
    )}). Tratando como ausente.`,
  );
  return undefined;
}
