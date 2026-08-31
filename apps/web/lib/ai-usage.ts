import "server-only";
import {
  NovoConsumoDeIaSchema,
  tetoMensalEmCentavos,
  type AiUsageKind,
  type NovoConsumoDeIa,
  type PrecoDeModelo,
} from "@repo/contracts";
import type { AiCallContext, UsageSinkPort } from "@repo/core";
import { prisma, withTenant } from "@repo/db";
import { avisarSeCruzouOTeto } from "@/lib/ai-spend-alert";
import { log } from "@/lib/observability";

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
 * ⚠️ O TETO GLOBAL PASSOU A MORAR AQUI NO SPRINT 4, e este bloco dizia o
 * contrário até 21/08/2026.
 *
 * O texto anterior mandava procurá-lo no **sprint 5** — "o teto sem o
 * desligamento que ele comanda é um número que ninguém lê". A previsão estava
 * errada em duas pontas: o sprint 5 é sobre PROPOSTAS de escrita e não menciona
 * teto nenhum, e o desligamento que ele comanda nasceu no 4, no `AC-4.2.1`, como
 * o SEGUNDO gate da porta do assistente. Fica registrado porque comentário que
 * aponta para o sprint errado manda a próxima pessoa procurar no lugar errado.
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
/**
 * ORÇAMENTO DE TEMPO da gravação do consumo (achado 🟡 F4 do gate
 * `testar-sistema:falhas` do sprint 2, fechado no sprint 4).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ O TIMEOUT DO PRISMA NÃO CORTA ISTO, E FOI MEDIDO
 *
 * Com o banco travado, a gravação levou **8.295 ms** — e o timeout de 5 s do
 * Prisma não a interrompeu, porque ele conta o tempo da QUERY, não o da espera
 * por uma conexão do pool. No worker do scribe isso diluía: o job já demora
 * minutos e ninguém está olhando.
 *
 * ⚠️ NUMA ROTA DE STREAMING NÃO DILUI. O `reportarChamadaDeIa` roda a cada
 * iteração do laço (AC-4.2.3), DENTRO do turno, com o usuário olhando o cursor
 * piscar. Oito segundos por iteração, seis iterações: quase um minuto de
 * silêncio numa conversa. A medição é importante; ela não é mais importante que
 * a conversa.
 *
 * O valor: 2 s. Generoso para um `INSERT` de uma linha (o normal é dezenas de
 * milissegundos) e curto o bastante para não ser sentido.
 *
 * ⚠️ ESTOURAR O PRAZO É PERDA, NÃO ERRO — e é por isso que este `reject` é a
 * forma certa: `reportarConsumo` já captura o que o sink rejeita e chama
 * `contarPerda("linha_nao_gravada", …)`, que emite o `log.error` com nome de
 * evento estável e torna a perda ALERTÁVEL. Engolir aqui em silêncio faria o
 * total do mês ficar menor que a fatura sem ninguém saber.
 */
export const ORCAMENTO_DE_GRAVACAO_MS = 2_000;

/** Rejeita se a promessa não resolver dentro do prazo. */
async function comPrazo<T>(promessa: Promise<T>, ms: number, oQue: string): Promise<T> {
  let id: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promessa,
      new Promise<never>((_ok, falha) => {
        id = setTimeout(
          () => falha(new Error(`${oQue}: passou de ${ms}ms`)),
          ms,
        );
      }),
    ]);
  } finally {
    /*
     * ⚠️ Limpar o timer SEMPRE. Sem isto, cada gravação bem-sucedida deixaria um
     * timer de 2 s pendurado — e em serverless o processo pode ficar de pé
     * esperando por eles, pagando tempo de execução por nada.
     */
    if (id) clearTimeout(id);
  }
}

export const prismaUsageSink: UsageSinkPort = {
  async record(consumo: NovoConsumoDeIa): Promise<void> {
    const dados = NovoConsumoDeIaSchema.parse(consumo);
    if (!dados.tenantId) {
      throw new Error(
        "consumo de IA sem tenantId não pode ser gravado pelo runtime da clínica " +
          "(a RLS de AiCallUsage exige contexto de tenant) — ver o cabeçalho de lib/ai-usage.ts",
      );
    }
    await comPrazo(
      withTenant(dados.tenantId, (tx) =>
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
      ),
      ORCAMENTO_DE_GRAVACAO_MS,
      "gravação do consumo de IA",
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

/* ── Teto global de gasto (D113) ──────────────────────────────────────── */

/**
 * O teto de gasto da EMPRESA no mês, em centavos. Ausente = sem teto.
 *
 * ⚠️ Lido a cada chamada, e não uma vez no módulo: em serverless o módulo vive
 * entre requisições, então uma constante de topo congelaria o valor da primeira
 * invocação daquela instância. Mudar a env e ver o efeito exigiria um deploy —
 * o que é exatamente o oposto de um freio de emergência.
 */
function tetoDoMesEmCentavos(): number | null {
  /*
   * ⚠️ A REGRA SAIU DAQUI NO SPRINT 7, e a mudança é de ENDEREÇO, não de
   * comportamento. Ela vive agora em `@repo/contracts/ai-usage`
   * (`tetoMensalEmCentavos`) porque o painel do admin passou a MOSTRAR o mesmo
   * teto e o percentual consumido — e uma segunda leitura da mesma env, escrita
   * do outro lado, teria a mesma cara e não a mesma regra. O sintoma seria o
   * painel afirmando "62% do teto" sobre um teto diferente do que decide
   * derrubar o produto, sem nada acender.
   *
   * ⚠️ UMA COISA MUDOU DE VERDADE, e ela é uma correção: a versão daqui aceitava
   * `0` (`n < 0`), e um teto de ZERO está sempre cruzado — a env com `"0"`
   * desligava o assistente para todo mundo, que é exatamente o que o comentário
   * original dizia querer impedir. A função do contrato recusa `<= 0`.
   *
   * A função continua existindo, e não foi substituída pela importação nos
   * pontos de uso, porque é ela que sabe QUAL env carrega o teto — o contrato é
   * puro e não lê `process.env`, que é o que o mantém testável de mesa.
   */
  return tetoMensalEmCentavos(process.env.ASSISTANT_MONTHLY_BUDGET_CENTS);
}

/** Memória curta do gasto do mês. Ver `tetoGlobalCruzado`. */
let cacheDoGasto: { periodo: string; micros: number; em: number } | null = null;

/** Janela do cache (D113). */
export const CACHE_DO_TETO_MS = 60_000;

/** Só para teste: zera a memória curta entre casos. */
export function _resetCacheDoTeto(): void {
  cacheDoGasto = null;
}

/**
 * Quanto a Zyma gastou de IA no mês corrente, em micros.
 *
 * ☠️ LÊ A VIEW `ai_monthly_spend`, NUNCA A TABELA, e a diferença é o gate
 * inteiro. `AiCallUsage` tem RLS por tenant e o runtime é NOBYPASSRLS: uma soma
 * feita na tabela devolve a fatia da própria clínica, ou ZERO sem erro nenhum
 * quando não há `app.current_tenant`. Medido em 21/08/2026 no banco de dev: pela
 * tabela o `zyma_app` via **0 linhas**; pela view, os mesmos 1994 micros que o
 * owner via.
 *
 * ⚠️ Um teto que lê zero está SEMPRE ABERTO — o assistente seguiria atendendo
 * com o orçamento estourado, sem log e sem alarme, até a fatura. Por isso a view
 * (migration `20260821140000`), e por isso este parágrafo.
 */
export async function gastoDoMesEmMicros(periodo: string): Promise<number> {
  const linhas = await prisma.$queryRaw<{ total_micros: bigint }[]>`
    SELECT total_micros FROM ai_monthly_spend WHERE "period" = ${periodo}
  `;
  return Number(linhas[0]?.total_micros ?? 0);
}

/**
 * O teto global do mês foi cruzado? — o SEGUNDO gate da porta (AC-4.2.1).
 *
 * ⚠️ CACHE DE 60s, e ele é sobre CUSTO DE LEITURA, não sobre precisão: sem
 * cache, toda mensagem de todo usuário de toda clínica vira uma agregação no
 * Neon, que cobra hora de compute acordado. A janela custa, no pior caso, um
 * minuto de gasto além do teto — irrelevante contra um teto mensal, e o preço
 * de não transformar o freio numa despesa.
 *
 * ⚠️ O cache é por PERÍODO: na virada do mês a chave muda e a memória velha não
 * é reusada. Sem isso, a primeira hora de todo mês responderia com o gasto do
 * mês anterior — e o assistente nasceria desligado em todo dia 1º.
 *
 * ⚠️ FALHA AO LER NÃO FECHA O PRODUTO. Banco fora do ar devolve `false` (não
 * cruzado) e loga: fechar por indisponibilidade transformaria um problema de
 * infraestrutura numa parada de produto, e o teto tem a franquia por clínica
 * como segunda rede. É a única saída fail-OPEN desta porta, e está declarada.
 */
export async function tetoGlobalCruzado(
  periodo: string,
  agora: number = Date.now(),
): Promise<boolean> {
  const teto = tetoDoMesEmCentavos();
  if (teto === null) return false;

  if (
    !cacheDoGasto ||
    cacheDoGasto.periodo !== periodo ||
    agora - cacheDoGasto.em >= CACHE_DO_TETO_MS
  ) {
    try {
      const micros = await gastoDoMesEmMicros(periodo);
      cacheDoGasto = { periodo, micros, em: agora };
      /*
       * ☠️ O ALERTA DA D130 MORA AQUI DENTRO, e o lugar é a decisão.
       *
       * Este é o ÚNICO ponto do produto em que o gasto do mês é lido de verdade
       * — tudo o mais lê o cache de 60s. Pendurar o aviso fora daqui daria uma
       * de duas coisas: ou ele rodaria a cada mensagem sobre um número velho, ou
       * precisaria de um segundo caminho de leitura, e aí a D113 e a D130
       * passariam a olhar somas diferentes do mesmo mês.
       *
       * ⚠️ CONSEQUÊNCIA ACEITA E ESCRITA: o alerta sai no primeiro RECÁLCULO,
       * não no instante da travessia. Com a janela de 60s do cache, o atraso
       * máximo é de um minuto — irrelevante contra um teto mensal, e está no
       * caso alternativo do `AC-7.4.1` de propósito.
       *
       * ☠️ E ELE TEM `try/catch` PRÓPRIO — o achado do `evaluator` na 1ª rodada.
       *
       * A primeira versão deixava o `await` solto dentro do `try` que protege a
       * LEITURA do gasto. `avisarSeCruzouOTeto` não lança hoje, e era esse o
       * argumento — mas ele subordina o KILL-SWITCH a um caminho de
       * observabilidade: bastaria o aviso passar a lançar (ou uma dependência
       * dele) para o `catch` de baixo devolver `false`, o teto deixar de ser
       * aplicado, e o log culpar *"não consegui ler o gasto do mês"* — sobre uma
       * leitura que funcionou.
       *
       * ⛔ O invariante 7 é claro: o teto tem precedência sobre qualquer outra
       * checagem. Nada que exista para AVISAR pode decidir se ele vale.
       */
      try {
        await avisarSeCruzouOTeto(periodo, micros, teto);
      } catch (erroDoAviso) {
        /*
         * Engolido de propósito, e é o único lugar do arquivo que engole: o
         * alerta é observabilidade (D130) e o teto é freio (D113). O gasto já
         * está no cache — a porta segue decidindo com o número certo.
         */
        log.assistant.error(
          "o alerta de teto de IA falhou — o TETO segue valendo",
          erroDoAviso,
        );
      }
    } catch (erro) {
      /*
       * ☠️ ESTE LOG É O ÚNICO SINAL DE QUE O FREIO NÃO FOI APLICADO — e até
       * 24/08/2026 ele não dizia nada (B422).
       *
       * A assinatura é `error(mensagem, erro, campos)`, e a chamada passava o
       * objeto de CAMPOS na posição do ERRO. O `scrubError` de um objeto comum
       * devolve `{ errorName: "NaoErro", message: "[object Object]" }`, e o
       * slot de campos ficava vazio — então o período também sumia.
       *
       * ⛔ O resultado era a pior combinação possível: a linha que anuncia
       * "o teto global NÃO foi aplicado" chegava ao Sentry sem NOME DE ERRO,
       * sem MENSAGEM e sem PERÍODO. Quem fosse investigar por que a conta
       * estourou não teria por onde começar.
       *
       * ⚠️ E o vizinho dez linhas acima (o alerta da D130) sempre esteve certo,
       * o que é o de sempre: dois call-sites da mesma função, um certo e um
       * errado, e nada acende.
       */
      log.assistant.error(
        "não consegui ler o gasto do mês — o teto global NÃO foi aplicado",
        erro,
        { periodo },
      );
      return false;
    }
  }

  // 1 centavo = 10_000 micros. A conta é inteira de propósito: comparar em
  // ponto flutuante um número que decide desligar o produto é convite a borda.
  return cacheDoGasto.micros >= teto * 10_000;
}
