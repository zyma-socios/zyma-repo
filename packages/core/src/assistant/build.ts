import type { AssistantPort } from "../ports/assistant";
import { AnthropicAssistantAdapter } from "../adapters/anthropic-assistant";
import { GeminiAssistantAdapter } from "../adapters/gemini-assistant";
import { StubAssistantAdapter } from "../adapters/stub-assistant";
import {
  resolveAssistantChoice,
  type AssistantChoice,
  type AssistantChoiceEnv,
  type AssistantChoiceResult,
} from "./adapter-choice";

/**
 * build.ts — o composition root do assistente: env → adapter.
 *
 * PAPEL: `buildAssistant()` devolve um adapter utilizável em qualquer máquina.
 * Sem chave nenhuma, em dev, cai no stub e o fluxo roda; em produção, faltar
 * provedor é fail-closed. Mora em `@repo/core` (e não em `apps/web`) porque
 * precisa rodar em TESTE, sem `server-only` e sem rede — o `service.ts` do app
 * será a casca fina que traz o teto de gasto do banco.
 *
 * CUIDADO: a ORDEM das checagens aqui é a invariante 7, e ela nasceu do B7:
 * kill-switch → teto de gasto → escolha de provedor. As duas primeiras não
 * consultam a ordem e não instanciam adapter nenhum. Inverter isso significaria
 * criar (e pagar) um cliente para descobrir depois que o assistente estava
 * desligado — que é literalmente a forma do bug antigo, só que mais cara.
 *
 * ⚠️ `budgetExceeded` NÃO é lido de env: ele vem da soma de `AiCallUsage` do mês
 * (D113), que só existe a partir do sprint 2. O default `false` deste sprint
 * significa "ainda não há teto medido", não "não há teto".
 */

export type AssistantBuildRefusal = "disabled" | "budget_exceeded" | "no_provider_in_prod";

export type AssistantBuild =
  | {
      ok: true;
      /** O provedor efetivamente instanciado — a cabeça da ordem. */
      choice: AssistantChoice;
      /** A ordem de preferência inteira (D128), para log e para o futuro. */
      order: AssistantChoice[];
      adapter: AssistantPort;
    }
  | { ok: false; reason: AssistantBuildRefusal };

export interface AssistantEnvFlags {
  assistantAdapter: string | undefined;
  anthropicUsable: boolean;
  geminiUsable: boolean;
  isProd: boolean;
  /** `ASSISTANT_DISABLED=1` (D113) — precedência sobre tudo. */
  disabled: boolean;
}

export interface AssistantBuildInput extends AssistantEnvFlags {
  /** Teto global de gasto da Zyma cruzado no mês corrente (D113). */
  budgetExceeded: boolean;
  onWarn?: (message: string) => void;
}

export interface AssistantBuildDeps {
  resolve: (env: AssistantChoiceEnv) => AssistantChoiceResult;
  factories: Record<AssistantChoice, () => AssistantPort>;
}

/**
 * Lê as envs do assistente.
 *
 * ⚠️ `ASSISTANT_DISABLED=1` derruba os DOIS `usable` além de marcar `disabled`.
 * É o mesmo desenho do `scribeProviders.llm`, e é o que faz o kill-switch valer
 * mesmo para quem chamar só o resolvedor puro.
 */
export function assistantEnvFlags(env: NodeJS.ProcessEnv = process.env): AssistantEnvFlags {
  const disabled = env.ASSISTANT_DISABLED === "1";
  return {
    assistantAdapter: env.ASSISTANT_ADAPTER,
    anthropicUsable: !disabled && !!env.ANTHROPIC_API_KEY?.trim(),
    /*
     * ☠️ CHAVE **E** MODELO — o Gemini só é utilizável com os dois (B389).
     *
     * O default `gemini-2.0-flash` foi removido em 20/08/2026 porque estava
     * MORTO (404 medido). Sem esta linha, faltar `ASSISTANT_GEMINI_MODEL` poria
     * o Gemini na CABEÇA da fila e o construtor lançaria — transformando em 500
     * o que este módulo promete tratar como recusa de produto.
     *
     * Não é regra nova: o `docs/ENVS-POR-APP.md` já dizia *"provedor não
     * utilizável nunca entra na ordem"* (D128) e já registrava que a env era
     * *"obrigatória na prática"*. Isto só move a obrigação de "na prática" para
     * "no código", que é a diferença entre uma nota e uma garantia.
     */
    geminiUsable: !disabled && !!env.GEMINI_API_KEYS?.trim() && !!env.ASSISTANT_GEMINI_MODEL?.trim(),
    isProd: env.NODE_ENV === "production",
    disabled,
  };
}

/** As fábricas reais. Cada uma só é chamada se o provedor ganhar a fila. */
export const defaultAssistantDeps: AssistantBuildDeps = {
  resolve: resolveAssistantChoice,
  factories: {
    gemini: () => new GeminiAssistantAdapter(),
    anthropic: () => new AnthropicAssistantAdapter(),
    stub: () => new StubAssistantAdapter(),
  },
};

function defaultInput(): AssistantBuildInput {
  return {
    ...assistantEnvFlags(),
    budgetExceeded: false,
    onWarn: (message) => console.warn(`[assistant] ${message}`),
  };
}

/**
 * env → adapter, com a precedência da D113 aplicada ANTES de qualquer despacho.
 *
 * Recusa é estado de PRODUTO, não erro: a rota traduz cada `reason` em um texto
 * próprio (503 com "o assistente está desligado" ≠ "o assistente volta no dia
 * 1º"). Por isso nada aqui lança.
 */
export function buildAssistant(
  input: AssistantBuildInput = defaultInput(),
  deps: AssistantBuildDeps = defaultAssistantDeps,
): AssistantBuild {
  // 1. Kill-switch. Nem consulta a ordem, nem instancia adapter (D122).
  if (input.disabled) return { ok: false, reason: "disabled" };

  // 2. Teto global de gasto. Idem — e é a trava que nasce ANTES da feature de
  //    queda em runtime que poderia atropelá-la (D128).
  if (input.budgetExceeded) return { ok: false, reason: "budget_exceeded" };

  const resolved = deps.resolve({
    assistantAdapter: input.assistantAdapter,
    anthropicUsable: input.anthropicUsable,
    geminiUsable: input.geminiUsable,
    isProd: input.isProd,
    onWarn: input.onWarn,
  });

  if ("throwInProd" in resolved) return { ok: false, reason: "no_provider_in_prod" };

  const order = resolved.order;
  const choice = order[0]!;
  // Só a CABEÇA vira instância: o resto da fila é preferência declarada, e a
  // queda automática em runtime é outra feature, com sprint próprio (D128).
  return { ok: true, choice, order, adapter: deps.factories[choice]() };
}
