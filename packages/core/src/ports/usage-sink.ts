import {
  TETO_DE_CONTAGEM_DE_TOKENS,
  montarConsumoDeChamada,
  raciocinioForaDeFaixa,
  type AiUsageKind,
  type NovoConsumoDeIa,
  type PrecoDeModelo,
  type TokensDaChamada,
} from "@repo/contracts";
import { createLogger } from "../observability";

/**
 * UsageSinkPort — para onde vai o consumo de IA medido (D110).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * PAPEL
 *
 * O `packages/core` chama provedores de IA e sabe quantos tokens gastou; ele
 * não sabe — e não pode saber — o que é Prisma. O port é essa fronteira: o
 * adapter entrega uma linha PRONTA (custo já carimbado pela aritmética de
 * `@repo/contracts/ai-usage`) e alguém do lado do app a grava.
 *
 * ⚠️ O sink NÃO calcula custo e NÃO escolhe preço. Se ele calculasse, o número
 * dependeria de qual implementação está pendurada — e o custo do mês passaria a
 * variar por injeção de dependência. A conta é pura, mora em `contracts`, e o
 * sink só persiste o resultado dela.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ ESTE PORT É `void` DE PROPÓSITO
 *
 * Ninguém espera resposta do sink para seguir: a chamada de IA já terminou. Não
 * há `id` de retorno, não há confirmação, e quem quiser saber se gravou olha o
 * log — porque qualquer valor devolvido aqui viraria, mais cedo ou mais tarde,
 * uma decisão de fluxo tomada em cima de uma gravação de telemetria.
 */
export interface UsageSinkPort {
  record(consumo: NovoConsumoDeIa): Promise<void>;
}

const log = createLogger("ai-usage");

/**
 * Grava o consumo SEM PODER derrubar quem chamou (AC-2.2.4).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ A EXCEÇÃO MORRE AQUI, E ESSA É A FUNÇÃO INTEIRA
 *
 * A chamada de IA já aconteceu e já custou dinheiro. Derrubar a resposta depois
 * do fato não devolve o dinheiro, não apaga a linha na fatura do provedor e
 * ainda perde o trabalho que o usuário estava esperando — troca-se um prejuízo
 * por dois. Banco fora do ar, tabela sem grant, constraint nova: tudo isso vira
 * uma linha de log e a vida segue.
 *
 * ⚠️ E A PERDA É REGISTRADA, NÃO ENGOLIDA. Um `catch` mudo aqui faria o painel
 * de custo mentir para baixo em silêncio — que é exatamente o defeito que a
 * SPEC-ASSISTENTE-IA existe para fechar. O log carrega os campos que permitem
 * reconstruir a linha à mão a partir da fatura do provedor.
 *
 * O `await` está DENTRO do `try` de propósito: sem ele, um sink que devolve
 * promessa rejeitada escapa como rejeição não tratada. O `try` também cobre o
 * sink que lança de forma SÍNCRONA, antes de devolver promessa nenhuma.
 *
 * Sink ausente é caminho legítimo, não erro: em teste e no stub não há banco, e
 * exigir um sink obrigatório só faria cada ponto de chamada inventar o seu
 * próprio `if`.
 *
 * @param onErro substitui o log padrão — existe para o teste provar que a falha
 *   foi VISTA, em vez de conferir saída de console.
 */
export async function reportarConsumo(
  sink: UsageSinkPort | null | undefined,
  consumo: NovoConsumoDeIa,
  opcoes?: { onErro?: (erro: unknown) => void },
): Promise<void> {
  if (!sink) return;
  try {
    await sink.record(consumo);
  } catch (erro) {
    if (opcoes?.onErro) {
      opcoes.onErro(erro);
      return;
    }
    /*
     * A linha existia, estava certa, e a gravação recusou. Isto é PERDA, e o
     * contador é quem a registra — ele emite o `log.error` com os mesmos campos
     * que este bloco emitia antes, mais o `tipo` que a torna alertável.
     */
    contarPerda(
      "linha_nao_gravada",
      {
        kind: consumo.kind,
        provider: consumo.provider,
        model: consumo.model,
        period: consumo.period,
        costMicros: consumo.costMicros,
        inputTokens: consumo.inputTokens,
        outputTokens: consumo.outputTokens,
      },
      erro,
    );
  }
}

/* ── O contador de perdas (escopo acrescentado no fechamento do sprint 2) ─ */

/**
 * As duas perdas silenciosas da medição de IA.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ POR QUE ISTO EXISTE: O MODO DE FALHA MAIS CARO DESTE DESENHO NÃO FAZ BARULHO
 *
 * Se o provedor parar de mandar o bloco de uso numa atualização de API, o custo
 * medido cai para perto de zero, **nada quebra, nenhum alerta dispara**, e o
 * número que a D110 promete como base factual vira ficção otimista. O gate de
 * falhas do sprint 2 mediu as duas metades (achados 🟡 F4/F5 e 🔵 N6):
 *
 * | Caso | Antes | Agora |
 * |---|---|---|
 * | `usageMetadata` presente e VAZIO | avisava (`warn`) | conta e avisa |
 * | `usageMetadata` AUSENTE | **silêncio total** | conta e avisa |
 * | INSERT revogado / banco fora | logava a linha | conta e avisa |
 *
 * ⚠️ A DEFESA ESTAVA NO LUGAR MENOS PROVÁVEL. O caminho que não avisava nada era
 * justamente "o provedor parou de mandar o bloco", que é o modo de falha
 * realista de uma atualização de API; o que avisava era o bloco presente e
 * vazio, que é o caso raro.
 *
 * ⚠️ LIMITE DECLARADO, E ELE É REAL: o contador é DE PROCESSO. Em serverless
 * cada instância tem o seu, e ninguém soma os de todas. Ele não é um painel —
 * é o que torna a perda ALERTÁVEL, porque toda perda passa a emitir `log.error`
 * com nome de evento estável em vez de sumir. Somar de verdade é trabalho de
 * quem tiver o painel de custo na frente (sprint 7), e o caminho é a linha de
 * log, não esta variável.
 */
export type TipoDePerda =
  /** A chamada aconteceu e o provedor não disse quanto custou. */
  | "chamada_nao_medida"
  /** A linha existia, estava certa, e a gravação recusou. */
  | "linha_nao_gravada";

export interface PerdasDeMedicao {
  readonly chamada_nao_medida: number;
  readonly linha_nao_gravada: number;
}

const perdas: { chamada_nao_medida: number; linha_nao_gravada: number } = {
  chamada_nao_medida: 0,
  linha_nao_gravada: 0,
};

/**
 * Registra uma perda: incrementa E faz barulho.
 *
 * ⚠️ `log.error`, não `warn`. A perda de medição não é um aviso de rotina: ela
 * corrompe uma série histórica APPEND-ONLY (D111, mais o muro de UPDATE/DELETE
 * da B385), e linha que não entrou não se corrige depois, só se explica.
 */
export function contarPerda(
  tipo: TipoDePerda,
  contexto: Record<string, unknown>,
  erro?: unknown,
): void {
  perdas[tipo] += 1;
  /*
   * ⚠️ UM EVENTO, UMA LINHA. O contador é o ÚNICO log da perda: quem chama não
   * loga por fora. Dois registros do mesmo fato inflam qualquer contagem feita
   * em cima do log e fazem um alerta disparar em dobro, que é o caminho curto
   * para o alerta ser desligado.
   *
   * ⚠️ O `contexto` vai inteiro para o log de propósito: são os campos que
   * permitem reconstruir a linha À MÃO a partir da fatura do provedor. Perder
   * o custo e as contagens aqui transformaria "sei o que perdi" em "sei que
   * perdi alguma coisa".
   */
  log.error(`perda de medicao de IA: ${tipo}`, erro, {
    tipo,
    ocorrencias: perdas[tipo],
    ...contexto,
  });
}

/** Quantas perdas este processo viu. Leitura, para teste e para diagnóstico. */
export function lerPerdas(): PerdasDeMedicao {
  return { ...perdas };
}

/** Zera o contador. Existe para teste; produção nunca chama. */
export function zerarPerdas(): void {
  perdas.chamada_nao_medida = 0;
  perdas.linha_nao_gravada = 0;
}

/* ── O contexto de chamada (feature 2.3) ──────────────────────────────── */

/**
 * QUEM está pagando esta chamada, e por causa de QUÊ (D110).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ O PROBLEMA QUE ESTE TIPO RESOLVE, E POR QUE ELE NÃO PODE SER DEDUZIDO
 *
 * O adapter de LLM sabe `provider`, `model` e `tokens`. Ele NÃO sabe — e não tem
 * como saber — de qual rascunho veio a transcrição que acabou de estruturar. E o
 * AC-2.3.1 exige `refId = draftId`: sem isso a linha de consumo não casa com o
 * `AiUsageEvent` da franquia, e a pergunta que dá sentido a esta SPEC ("quanto
 * custa a consulta que a clínica não paga a mais para fazer") fica sem resposta.
 *
 * A identidade desce de quem SABE (o worker, a action) para quem MEDE (o
 * adapter), por injeção na construção do adapter.
 *
 * ⚠️ POR QUE NA CONSTRUÇÃO E NÃO NO REQUEST: `LLMStructureRequest` é um contrato
 * Zod, validado e serializável — sink e função de preço não cabem lá dentro. A
 * alternativa seria um segundo parâmetro em `LLMPort.structure`, que obrigaria
 * `ProntuarioService` a repassar contexto em quatro métodos e mudaria a
 * assinatura do port para todos os adapters, inclusive os que nada medem.
 *
 * ☠️ E O PREÇO DESSA ESCOLHA, ESCRITO PARA QUEM VIER DEPOIS: o contexto fica
 * preso à INSTÂNCIA. Hoje todo ponto de chamada constrói um adapter novo por job
 * (`buildLLM`/`buildScribeService` em `apps/web/lib/scribe-services.ts`), então
 * cada instância serve a um `refId` só. **Quem memoizar `buildLLM()` — uma
 * "otimização" plausível — passa a carimbar TODAS as linhas com o `refId` do
 * primeiro job**, e nada quebra: as somas por mês continuam certas e a
 * atribuição por rascunho fica silenciosamente errada. Se isso for preciso um
 * dia, o caminho é o parâmetro por chamada, não o cache.
 */
export interface AiCallContext {
  /** `scribe` | `ai_import` | `assistant` — o mesmo vocabulário do `UsageCounter`. */
  readonly kind: AiUsageKind;
  /** A clínica que motivou o gasto. `null` só em chamada que não é de clínica. */
  readonly tenantId?: string | null;
  /** `draftId`, `importedRecordId` ou `messageId`. */
  readonly refId?: string | null;
  /** Para onde vai a linha. Ausente = não medir (comportamento antigo, AC-2.3.3). */
  readonly sink?: UsageSinkPort | null;
  /**
   * Os preços do par `provider`+`model`, carregados SOB DEMANDA.
   *
   * Função e não lista: carregar preço antes de saber se houve token seria uma
   * consulta ao banco por chamada de IA que pode não gerar linha nenhuma — e o
   * Neon deste projeto é cobrado por hora de compute acordado. O filtro por
   * `provider`+`model` desce junto para a consulta usar o índice
   * `@@index([provider, model, effectiveFrom])` em vez de varrer a tabela.
   */
  readonly precos?: (provider: string, model: string) => Promise<readonly PrecoDeModelo[]>;
}

/**
 * O que o adapter mediu de uma chamada que JÁ voltou do provedor.
 *
 * ⚠️ Os quatro campos de token são OPCIONAIS aqui — e são obrigatórios em
 * `TokensDaChamada`, que é o argumento da conta. A diferença é o ponto: aqui
 * `undefined` significa "o provedor não disse", e é essa a informação que decide
 * entre gravar e não gravar. Depois de decidido, ausente vira 0 e entra na conta.
 */
export interface MedidaDaChamada extends Partial<TokensDaChamada> {
  readonly provider: string;
  /** O id EXATO enviado ao provedor — é ele que casa com `AiModelPrice.model`. */
  readonly model: string;
  /** O instante da chamada (não o da gravação): é ele que escolhe o preço. */
  readonly em: Date;
}

/**
 * Mede uma chamada de IA que aconteceu: escolhe o preço, carimba o custo e grava.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ TRÊS SAÍDAS SEM GRAVAR, E CADA UMA É UMA DECISÃO
 *
 * 1. **Sem contexto ou sem sink** — comportamento antigo preservado (AC-2.3.3).
 *    É o que permite o retrofit entrar sem big-bang: todo adapter construído sem
 *    contexto continua exatamente como era, e nenhuma suíte existente muda.
 * 2. **Sem contagem de token nenhuma** (`undefined` nos quatro campos) — a
 *    chamada falhou antes de o provedor dizer quanto gastou, ou a resposta veio
 *    sem `usage`. Linha de consumo SEM consumo suja a soma e é pior que a
 *    ausência: ela some no total do mês parecendo uma chamada barata, e não há
 *    como distinguir depois. ⚠️ Zero EXPLÍCITO é diferente de ausente — zero
 *    medido é medição, e grava.
 * 3. Nunca a terceira: qualquer erro daqui para baixo é logado, não propagado.
 *
 * ☠️ ESTA FUNÇÃO NÃO PODE LANÇAR. A chamada de IA já aconteceu e já custou; o
 * `reportarConsumo` abaixo garante isso para a gravação, e o `try` aqui cobre o
 * resto (carregar preço, montar a linha). Ver o comentário dele.
 *
 * ⚠️ FALHA AO CARREGAR PREÇO NÃO CANCELA A MEDIÇÃO: a linha vai com
 * `costMicros = 0` e `priceRuleId = null` — a mesma forma do "não havia preço
 * cadastrado" (AC-2.2.3) — e o log diz que foi falha, não ausência. Perder os
 * TOKENS por causa do derivado seria trocar o dado pelo cálculo dele; os dois
 * casos se distinguem no log, não na linha.
 */
export async function reportarChamadaDeIa(
  contexto: AiCallContext | null | undefined,
  medida: MedidaDaChamada,
): Promise<void> {
  if (!contexto?.sink) return;
  if (!temContagem(medida)) {
    contarPerda("chamada_nao_medida", {
      kind: contexto.kind,
      provider: medida.provider,
      model: medida.model,
    });
    return;
  }

  let precos: readonly PrecoDeModelo[] = [];
  try {
    precos = (await contexto.precos?.(medida.provider, medida.model)) ?? [];
  } catch (erro) {
    log.error("falha ao carregar o preço vigente — o consumo é gravado sem custo", erro, {
      provider: medida.provider,
      model: medida.model,
    });
  }

  /*
   * ☠️ B395 — O DESCARTE DO RACIOCÍNIO NÃO PODE SER SILENCIOSO.
   *
   * `montarConsumoDeChamada` zera um `thinkingTokens` acima do teto do schema
   * para que o acessório não derrube a linha inteira. Isso é o certo, e tem um
   * custo: o `0` da coluna passa a ter TRÊS leituras — "não pensou", "não medido"
   * (linha anterior à migration, B396) e agora "veio implausível e foi
   * descartado". Este log é a ÚNICA coisa que distingue a terceira das outras
   * duas, e é por isso que ele mora aqui, antes da montagem: depois dela o valor
   * original já não existe.
   */
  if (raciocinioForaDeFaixa(medida.thinkingTokens)) {
    log.warn("raciocínio implausível descartado — a linha de consumo foi gravada sem ele", {
      kind: contexto.kind,
      provider: medida.provider,
      model: medida.model,
      thinkingTokensInformado: medida.thinkingTokens,
      teto: TETO_DE_CONTAGEM_DE_TOKENS,
    });
  }

  try {
    const consumo: NovoConsumoDeIa = montarConsumoDeChamada(
      {
        tenantId: contexto.tenantId ?? null,
        kind: contexto.kind,
        refId: contexto.refId ?? null,
        provider: medida.provider,
        model: medida.model,
        em: medida.em,
        /* Ausente vira 0 SÓ AQUI, depois de `temContagem` já ter decidido que
           houve medição — a distinção "não disse" × "disse zero" morre nesta
           linha, e não antes dela. */
        inputTokens: medida.inputTokens ?? 0,
        outputTokens: medida.outputTokens ?? 0,
        cacheWriteTokens: medida.cacheWriteTokens ?? 0,
        cacheReadTokens: medida.cacheReadTokens ?? 0,
        /* Subconjunto de `outputTokens`, não parcela de custo (B388). Ausente
           vira 0 porque modelo que não pensa não reporta o campo. Fora de faixa
           TAMBÉM vira 0, dentro de `montarConsumoDeChamada` — e o aviso disso
           saiu logo acima, porque aqui a informação já se perdeu (B395). */
        thinkingTokens: medida.thinkingTokens ?? 0,
      },
      precos,
    );
    await reportarConsumo(contexto.sink, consumo);
  } catch (erro) {
    /* `montarConsumoDeChamada` é declaradamente à prova de exceção; este `catch`
       existe para que essa promessa, se um dia deixar de valer, não derrube uma
       consulta médica já processada. */
    log.error("falha ao montar o consumo de IA — a chamada seguiu", erro, {
      kind: contexto.kind,
      provider: medida.provider,
      model: medida.model,
    });
  }
}

/**
 * Houve ALGUMA contagem? Ausente nos quatro campos = o provedor não disse nada.
 *
 * ⚠️ `thinkingTokens` NÃO entra nesta pergunta, de propósito (B388). Ele é
 * subconjunto de `outputTokens`: uma resposta que trouxesse raciocínio e nenhum
 * dos quatro seria incoerente, e aceitá-la aqui gravaria uma linha cujo total de
 * saída é 0 com pensamento positivo — quebrando a própria invariante
 * `thinkingTokens <= outputTokens` que os adapters mantêm.
 */
function temContagem(tokens: Partial<TokensDaChamada>): boolean {
  return (
    tokens.inputTokens !== undefined ||
    tokens.outputTokens !== undefined ||
    tokens.cacheWriteTokens !== undefined ||
    tokens.cacheReadTokens !== undefined
  );
}

/**
 * Um sink que não grava em lugar nenhum.
 *
 * É o padrão de onde ainda não há banco (stub, teste, script) e existe para que
 * "não medir" seja uma ESCOLHA escrita num lugar só, em vez de um `if (sink)`
 * repetido em cada adapter — que é como um deles acaba esquecido.
 */
export const noopUsageSink: UsageSinkPort = {
  record: () => Promise.resolve(),
};
