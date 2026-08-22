import "server-only";
import { usagePeriod } from "@repo/contracts";
import {
  assistantEnvFlags,
  buildAssistant,
  type AssistantBuild,
  type AssistantBuildDeps,
} from "@repo/core";
import { contextoDeConsumo, tetoGlobalCruzado } from "@/lib/ai-usage";

/**
 * O composition root do assistente no app (SPEC-ASSISTENTE-IA Sprint 4).
 *
 * PAPEL: a casca fina que traz do BANCO o que o `buildAssistant` do
 * `@repo/core` não tem como saber — o teto de gasto do mês — e monta o contexto
 * de consumo de cada mensagem. Espelha `scribe-services.ts`.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ POR QUE OS DOIS PRIMEIROS GATES SÃO FUNÇÕES SEPARADAS DO `buildAssistant`
 *
 * O `buildAssistant` já checa kill-switch e teto ANTES de instanciar (é a
 * invariante 7, nascida do B7). Bastaria chamá-lo. **Mas ele instancia o adapter
 * quando passa** — e a ordem do `AC-4.2.1` põe o modelo por ÚLTIMO, depois do
 * rate limit, do assento, da suspensão e da franquia.
 *
 * Chamá-lo primeiro construiria um adapter para uma requisição que ainda pode
 * ser recusada por qualquer um desses cinco. Não é caro em CPU, e não é esse o
 * ponto: o ponto é que "criar o cliente antes de saber se ele pode ser usado" é
 * literalmente a forma do B7, e a ordem existe para que essa forma não volte.
 *
 * Então: `recusaDaPorta()` responde os dois primeiros gates SEM instanciar nada,
 * e `construirAssistente()` fica para o fim. Os dois usam a MESMA fonte de
 * verdade (`assistantEnvFlags` + `tetoGlobalCruzado`), então não há como eles
 * discordarem — e o `buildAssistant` continua reconferindo os dois por dentro,
 * como defesa em profundidade para quem o chamar direto.
 */

/** O que faz a porta recusar antes mesmo de olhar quem está batendo. */
export type RecusaDaPorta = "disabled" | "budget_exceeded";

/**
 * Os dois primeiros gates: kill-switch e teto global (D113).
 *
 * ⚠️ NADA AQUI INSTANCIA ADAPTER, e é o que o spy do `AC-4.2.1` prova.
 *
 * @param periodo o mês corrente no fuso do NEGÓCIO — quem chama passa, para o
 *   recorte ser o mesmo da gravação. Calcular aqui com o fuso do processo é o
 *   defeito do B352, e ele já custou uma franquia debitada do mês errado.
 */
export async function recusaDaPorta(
  periodo: string = usagePeriod(),
): Promise<RecusaDaPorta | null> {
  // 1. Kill-switch. Precedência sobre tudo, inclusive sobre olhar o banco.
  if (assistantEnvFlags().disabled) return "disabled";
  // 2. Teto global do mês. Lê a view `ai_monthly_spend`, com cache de 60s.
  if (await tetoGlobalCruzado(periodo)) return "budget_exceeded";
  return null;
}

/**
 * O ÚLTIMO gate: escolhe o provedor e instancia (D128).
 *
 * ⚠️ Recebe `budgetExceeded` já resolvido em vez de reler: reler abriria uma
 * janela entre o gate e o uso, e — pior — pagaria uma segunda agregação por
 * mensagem, que é justamente o que o cache de 60s existe para evitar.
 *
 * `deps` é injetável para o teste do `AC-4.2.1` conseguir espionar as fábricas.
 * Em produção nunca é passado.
 */
export function construirAssistente(
  opcoes: { budgetExceeded: boolean } = { budgetExceeded: false },
  deps?: AssistantBuildDeps,
): AssistantBuild {
  return buildAssistant(
    {
      ...assistantEnvFlags(),
      budgetExceeded: opcoes.budgetExceeded,
      onWarn: () => {},
    },
    deps,
  );
}

/**
 * O contexto de consumo de UMA mensagem (`refId = messageId`).
 *
 * ☠️ CRIADO POR MENSAGEM, SEMPRE. Não memoize, não guarde em módulo, não passe
 * adiante entre requisições: um contexto reusado carimba TODAS as linhas
 * seguintes com o `refId` da primeira mensagem do processo. E não quebra nada —
 * as somas do mês seguem certas, nenhum teste fica vermelho, só a atribuição por
 * conversa fica errada. Está no "Não repetir" do AGENTS.md, com o irmão dele no
 * `scribe-services.ts`.
 */
export function consumoDaMensagem(tenantId: string, messageId: string) {
  return contextoDeConsumo({ kind: "assistant", tenantId, refId: messageId });
}
