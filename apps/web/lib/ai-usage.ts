import "server-only";
import {
  NovoConsumoDeIaSchema,
  type AiUsageKind,
  type NovoConsumoDeIa,
  type PrecoDeModelo,
} from "@repo/contracts";
import type { AiCallContext, UsageSinkPort } from "@repo/core";
import { prisma, withTenant } from "@repo/db";

/**
 * A GRAVAÇÃO do consumo de IA medido (SPEC-ASSISTENTE-IA, feature 2.3 / D110).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * O QUE ESTE ARQUIVO É
 *
 * O `packages/core` chama os provedores e sabe quantos tokens gastou; ele não
 * conhece Prisma. Aqui mora o outro lado: a implementação do `UsageSinkPort` que
 * transforma a linha pronta em `INSERT`, e o carregador de preço que o adapter
 * usa para carimbar o custo.
 *
 * ⚠️ A ARITMÉTICA NÃO MORA AQUI e não pode passar a morar. Ela é pura, vive em
 * `@repo/contracts/ai-usage` e roda dentro do `reportarChamadaDeIa` do core. Este
 * arquivo escolhe QUAIS preços entregar (uma consulta) e PERSISTE o resultado —
 * nada mais. Se ele calculasse, o custo do mês passaria a depender de qual app
 * fez a chamada.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⛔ O QUE **NÃO** ESTÁ AQUI, DE PROPÓSITO
 *
 * A leitura do TETO GLOBAL de gasto e o cache de 60s dela (D113) — que o
 * `file_structure` da SPEC menciona neste mesmo caminho — são do **sprint 5**.
 * Construí-los agora seria entregar meia rede de segurança: o teto sem o
 * desligamento que ele comanda é um número que ninguém lê. Quem chegar aqui pelo
 * `file_structure` procurando por eles não está enganado — está adiantado.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ RLS: LINHA SEM TENANT NÃO SE ESCREVE POR AQUI
 *
 * `AiCallUsage` tem policy por `tenantId` e o `zyma_app` é NOBYPASSRLS. Uma
 * linha de `tenantId` NULO — chamada que não é de clínica — é INVISÍVEL à
 * policy (`NULL = 'x'` é NULL, nunca TRUE) e nem o `INSERT` passa. Isso não é
 * furo: é o mesmo desenho do `CompanyLedgerEntry`, e as duas fontes de gasto
 * deste sprint (scribe e importação) SEMPRE têm clínica. Quem trouxer a
 * primeira chamada sem tenant (o assistente da Zyma sobre a própria empresa,
 * por exemplo) precisa decidir o papel que escreve — não contornar por aqui.
 */

/** Colunas do preço que a aritmética lê — nada de cotação nem de autoria. */
const COLUNAS_DE_PRECO = {
  id: true,
  provider: true,
  model: true,
  inputMicrosPerMTok: true,
  outputMicrosPerMTok: true,
  cacheWriteMicrosPerMTok: true,
  cacheReadMicrosPerMTok: true,
  effectiveFrom: true,
} as const;

/**
 * Os preços cadastrados de UM par `provider`+`model`.
 *
 * ⚠️ Devolve TODAS as vigências do par, não "a atual": quem escolhe é
 * `precoVigenteEm`, que compara com o instante da CHAMADA. Filtrar aqui por
 * `effectiveFrom <= agora` pareceria equivalente e não é — o "agora" da consulta
 * é depois do "agora" da chamada, e a diferença aparece uma vez por vigência.
 *
 * ⚠️ O `where` por `provider`+`model` existe para a consulta bater no
 * `@@index([provider, model, effectiveFrom])`. Sem ele seria varredura de tabela
 * a cada chamada de IA — barata hoje, com uma dezena de linhas, e crescendo com
 * o número de modelos que a Zyma já usou na vida, que só aumenta.
 *
 * ⚠️ SEM `withTenant`: `AiModelPrice` é dado da EMPRESA e não tem RLS (D111). O
 * `zyma_app` tem SELECT e teve o INSERT/UPDATE/DELETE revogados na migration
 * `20260820130100` — ler daqui é o uso previsto.
 */
export async function precosVigentes(
  provider: string,
  model: string,
): Promise<PrecoDeModelo[]> {
  return prisma.aiModelPrice.findMany({
    where: { provider, model },
    select: COLUNAS_DE_PRECO,
    orderBy: { effectiveFrom: "asc" },
  });
}

/**
 * O sink de produção: uma linha de `AiCallUsage` por chamada ao provedor.
 *
 * ⚠️ REVALIDA COM O SCHEMA ANTES DE ESCREVER. A linha chega pronta de uma função
 * pura que promete não produzir `NaN` — e é justamente por a promessa existir que
 * ninguém repararia se ela deixasse de valer. `NaN` gravado como custo não dá
 * erro em lugar nenhum: só faz o total do mês sumir. O `parse` é o que transforma
 * essa falha silenciosa em uma linha de log e uma medição perdida.
 *
 * ⚠️ NÃO ENGOLE EXCEÇÃO. Quem engole é `reportarConsumo`, no core, num lugar só
 * (AC-2.2.4) — um `try/catch` aqui dentro faria a falha ser tratada duas vezes e
 * apagaria os campos que aquele log carrega para reconstruir a linha à mão.
 */
export const prismaUsageSink: UsageSinkPort = {
  async record(consumo: NovoConsumoDeIa): Promise<void> {
    const dados = NovoConsumoDeIaSchema.parse(consumo);
    if (!dados.tenantId) {
      throw new Error(
        "consumo de IA sem tenantId não pode ser gravado pelo runtime da clínica " +
          "(a RLS de AiCallUsage exige contexto de tenant) — ver o cabeçalho de lib/ai-usage.ts",
      );
    }
    await withTenant(dados.tenantId, (tx) =>
      tx.aiCallUsage.create({
        data: {
          tenantId: dados.tenantId,
          kind: dados.kind,
          provider: dados.provider,
          model: dados.model,
          refId: dados.refId,
          inputTokens: dados.inputTokens,
          outputTokens: dados.outputTokens,
          cacheWriteTokens: dados.cacheWriteTokens,
          cacheReadTokens: dados.cacheReadTokens,
          /* Subconjunto de `outputTokens`, não parcela de custo (B388) — a
             coluna é `NOT NULL DEFAULT 0`, e a linha chega com o campo já
             normalizado por `montarConsumoDeChamada`. */
          thinkingTokens: dados.thinkingTokens,
          costMicros: dados.costMicros,
          priceRuleId: dados.priceRuleId,
          period: dados.period,
        },
        select: { id: true },
      }),
    );
  },
};

/**
 * O contexto que desce até o adapter de IA — a única forma de o `refId` chegar
 * lá (AC-2.3.1).
 *
 * Uma função e não um objeto literal em cada ponto de chamada: são três campos
 * fáceis de esquecer e um deles (`sink`) é o que liga a medição. Ponto de chamada
 * que montasse o contexto à mão e esquecesse o sink ficaria silenciosamente sem
 * medir — sem erro, sem log, só uma linha a menos no fim do mês.
 *
 * @param kind  de onde vem o gasto — o MESMO vocabulário do `UsageCounter`.
 * @param refId `draftId` ou `importedRecordId`; é ele que casa esta linha com o
 *   `AiUsageEvent` da franquia.
 */
export function contextoDeConsumo(params: {
  kind: AiUsageKind;
  tenantId: string;
  refId: string;
}): AiCallContext {
  return {
    kind: params.kind,
    tenantId: params.tenantId,
    refId: params.refId,
    sink: prismaUsageSink,
    precos: precosVigentes,
  };
}
