import "server-only";
import type { AssistantMessage, AssistantToolCall, ToolDefinition } from "@repo/contracts";
import {
  AssistantError,
  horariosForaDoDado,
  normalizarTravessao,
  trechosComTraco,
  type AssistantFailure,
} from "@repo/core";
import {
  reportarChamadaDeIa,
  type AiCallContext,
  type AssistantPort,
} from "@repo/core/ports";
import { executarFerramenta } from "./registry";
import { isWriteTool } from "@repo/contracts";
import type { ContextoDaFerramenta } from "./tipos";

/**
 * O LAÇO de tool-use (SPEC-ASSISTENTE-IA Sprint 4, feature 4.2 — D120/D107).
 *
 * PAPEL: pega um turno do usuário e conduz a conversa até uma resposta —
 * chamando o port, executando as ferramentas que o modelo pedir, devolvendo os
 * resultados e parando no teto. O port faz UM turno e não tem laço (D100); é
 * aqui que mora a contagem de passos, a medição por iteração e o truncamento.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ O TETO MORRE NO SERVIDOR, NUNCA NO PROMPT (D120)
 *
 * Seis iterações de ferramenta por turno. A razão é dinheiro e é composta: cada
 * iteração REENVIA o histórico inteiro, então o custo de um laço cresce mais que
 * linearmente — um laço sem teto é conta aberta com o fornecedor. Seis cobre o
 * caso mais fundo previsto (buscar paciente → ler ficha → ver agenda → propor)
 * com folga de dois.
 *
 * E o teto vive aqui e não numa instrução do prompt pela razão de sempre nesta
 * casa: condição que depende do modelo obedecer não é condição.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ UMA LINHA DE `AiCallUsage` POR ITERAÇÃO, NUNCA POR TURNO (AC-4.2.3)
 *
 * Por turno esconderia exatamente o comportamento que se quer vigiar: um turno
 * que gastou seis chamadas e um que gastou uma sairiam iguais na série. É a
 * consequência escrita na própria D120.
 *
 * ⚠️ NÃO CONFUNDIR COM A FRANQUIA. A franquia do cliente debita UM por MENSAGEM
 * (`consumeAssistantMessage`); esta série mede o que a ZYMA paga ao provedor, e
 * um turno paga várias vezes. Quem cruzar os dois números vai concluir que o
 * laço "cobra a mais do cliente", que é justamente o que ele não faz.
 *
 * ⚠️ E o contexto de consumo é criado POR MENSAGEM, fora daqui, e passado. Não
 * memoize: o `refId` de um contexto reusado carimba todas as linhas seguintes
 * com o id da primeira mensagem do processo — está no "Não repetir" do
 * AGENTS.md, e não quebra nada nem acende teste nenhum.
 */

/** Teto de iterações de ferramenta por turno (D120). */
export const TETO_DE_PASSOS = 6;

/**
 * Orçamento de HISTÓRICO, em caracteres (D107).
 *
 * ⚠️ CARACTERES E NÃO TOKENS, e o proxy é declarado em vez de escondido: contar
 * token de verdade exigiria o tokenizador de CADA provedor, e eles discordam
 * entre si. O que se quer aqui não é precisão — é um teto que impeça o
 * histórico de crescer sem limite. Um proxy grosseiro com folga faz isso; um
 * número exato do provedor errado não faria melhor.
 *
 * ⚠️ NÃO INCLUI O PREFIXO CONGELADO. Ele é o `system`, tem regra própria (D107:
 * acima de 4.096 tokens para casar o cache) e **nunca** é truncado — truncar o
 * prefixo invalidaria o cache de todas as conversas de uma vez, que é o oposto
 * do que ele existe para fazer.
 */
export const ORCAMENTO_DE_HISTORICO = 24_000;

export type EventoDoLaco =
  /** O modelo pediu uma ferramenta; ela vai rodar agora. */
  | { readonly tipo: "ferramenta"; readonly passo: number; readonly nome: string }
  /** A ferramenta respondeu. `ok: false` inclui negado, não encontrado e erro. */
  | { readonly tipo: "resultado"; readonly passo: number; readonly nome: string; readonly ok: boolean }
  /** Um pedaço de texto do assistente. */
  | { readonly tipo: "texto"; readonly texto: string }
  /** O teto de passos foi atingido — a resposta vem com aviso. */
  | { readonly tipo: "teto"; readonly passos: number }
  /** A conversa terminou mal. O texto acumulado até aqui é o que se salva. */
  | { readonly tipo: "erro"; readonly reason: MotivoDeFalha };

/** `desconhecido` é o que não veio como `AssistantError` — nunca vaza detalhe. */
export type MotivoDeFalha = AssistantFailure | "desconhecido";

export interface ResultadoDoLaco {
  /** Tudo que o assistente disse neste turno, já concatenado. */
  readonly texto: string;
  /** Quantas ferramentas foram de fato EXECUTADAS. */
  readonly passos: number;
  /**
   * A resposta parou no meio (erro do provedor ou de execução).
   *
   * ⚠️ É o que vira a marca de incompleta na `AssistantMessage` (AC-4.2.6). A
   * mensagem parcial NUNCA some: sumir com o que o usuário já leu na tela é
   * pior que o erro, porque ele fica sem saber se o que leu valia.
   */
  readonly incompleta: boolean;
  readonly tetoAtingido: boolean;
  readonly erro: MotivoDeFalha | null;
  /**
   * ☠️ A RESPOSTA CITA UM HORÁRIO QUE NÃO ESTAVA NO DADO (B409).
   *
   * Lista dos horários inventados, em `"HH:MM"`. Vazia no caso normal.
   *
   * ⚠️ **A marca NÃO corrige o texto, e isso é escolha.** Reescrever a resposta
   * do modelo para "consertar" a hora colocaria o produto adivinhando qual dos
   * horários do dado a assistente quis dizer — e errar essa adivinhação é pior
   * que o defeito, porque some o rastro. O que se faz é AVISAR: a pessoa vê a
   * resposta e vê que aquele horário precisa ser conferido na agenda.
   */
  readonly horariosSuspeitos: readonly string[];

  /**
   * Os ids das propostas de escrita criadas neste turno (D104). Vazio no caso
   * normal — a maioria das perguntas só lê.
   *
   * ⚠️ IDs, não cartões: quem monta o cartão é a rota, lendo do BANCO. É a mesma
   * disciplina do `AC-5.2.3` — o que a interface mostra vem da linha, não do que
   * passou pela conversa.
   */
  readonly propostasCriadas: readonly string[];
}

/** O aviso que acompanha a resposta quando o teto é atingido (D120). */
export const AVISO_DE_TETO =
  "Parei por aqui: essa pergunta precisou de muitas consultas seguidas. " +
  "Se faltou alguma coisa, me pergunte de novo de um jeito mais específico.";

/** O que se responde quando nem a chamada de fechamento funcionou. */
const FECHAMENTO_SEM_MODELO =
  "Consultei o que consegui, mas não fechei uma resposta boa para essa pergunta.";

/* ── Truncamento do histórico (D107) ──────────────────────────────────── */

/** Tamanho aproximado de uma mensagem, no mesmo proxy do orçamento. */
function tamanho(m: AssistantMessage): number {
  if (m.role === "tool") return JSON.stringify(m.result).length + m.name.length;
  if (m.role === "assistant") {
    return m.content.length + (m.toolCalls ? JSON.stringify(m.toolCalls).length : 0);
  }
  return m.content.length;
}

/**
 * Corta o histórico pelas mensagens MAIS ANTIGAS, preservando o prefixo
 * congelado — que não passa por aqui porque não é histórico (D107).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ CORTAR NO LUGAR ERRADO PRODUZ UM 400, NÃO UMA CONVERSA MENOR
 *
 * Uma mensagem `tool` só faz sentido depois do `assistant` que pediu aquela
 * ferramenta: os dois provedores casam `toolCallId` e RECUSAM um resultado
 * órfão. Um corte ingênuo ("fique com as últimas N") tem chance real de deixar
 * um `tool` na frente — e o sintoma seria a conversa quebrar justamente quando
 * fica longa, que é quando ninguém está olhando.
 *
 * Por isso o corte tem duas etapas: derruba do começo até caber, e depois
 * CONSERTA a borda, derrubando o que ficou órfão. O resultado sempre começa
 * numa mensagem do usuário.
 *
 * ⚠️ A ÚLTIMA MENSAGEM DO USUÁRIO NUNCA É CORTADA, nem quando ela sozinha
 * estoura o orçamento. Sem ela não há pergunta a responder, e devolver
 * "histórico vazio" para o provedor troca um erro de tamanho por um de forma.
 * Quando isso acontece, quem reclama é o provedor — e agora com `reason`
 * próprio (`context_too_long`, o `P6`), que é a outra metade deste assunto.
 */
export function truncarHistorico(
  historico: readonly AssistantMessage[],
  orcamento: number = ORCAMENTO_DE_HISTORICO,
): AssistantMessage[] {
  if (historico.length === 0) return [];

  let total = historico.reduce((soma, m) => soma + tamanho(m), 0);
  let inicio = 0;
  // Derruba do começo enquanto estourar — mas nunca a última mensagem.
  while (total > orcamento && inicio < historico.length - 1) {
    total -= tamanho(historico[inicio]!);
    inicio += 1;
  }

  /*
   * Conserta a borda: um `tool` na frente perdeu o `assistant` que o pediu, e um
   * `assistant` com `toolCalls` na frente perdeu os resultados que viriam
   * depois dele. Os dois deixam o payload inválido para o provedor.
   */
  const abreMal = (m: AssistantMessage): boolean =>
    m.role === "tool" || (m.role === "assistant" && !!m.toolCalls?.length);

  while (inicio < historico.length - 1 && abreMal(historico[inicio]!)) {
    inicio += 1;
  }

  return historico.slice(inicio) as AssistantMessage[];
}

/* ── O laço ───────────────────────────────────────────────────────────── */

export interface EntradaDoLaco {
  readonly adapter: AssistantPort;
  /** O prefixo CONGELADO. Nunca truncado, nunca alterado aqui (D107). */
  readonly system: string;
  /** Histórico do turno, do mais antigo ao mais novo, já com a pergunta atual. */
  readonly historico: readonly AssistantMessage[];
  /** O catálogo JÁ filtrado por `can()` (D102). */
  readonly tools: readonly ToolDefinition[];
  readonly ctxFerramenta: ContextoDaFerramenta;
  /**
   * Para onde vai a linha de consumo de CADA iteração. Criado por MENSAGEM
   * (`refId = messageId`) — ver o aviso de memoização no cabeçalho.
   */
  readonly consumo: AiCallContext;
  readonly onEvento: (evento: EventoDoLaco) => void | Promise<void>;
  /** Injetável para o teste medir o instante da chamada sem relógio real. */
  readonly agora?: () => Date;
  readonly orcamentoDeHistorico?: number;
}

export async function executarLaco(entrada: EntradaDoLaco): Promise<ResultadoDoLaco> {
  const agora = entrada.agora ?? (() => new Date());
  const mensagens: AssistantMessage[] = [...entrada.historico];
  const pedacos: string[] = [];
  /** O JSON de cada resultado de ferramenta deste turno — a régua da B409. */
  const dadoRecebido: string[] = [];
  /** Os ids das propostas de escrita nascidas neste turno (Sprint 5, D104). */
  const propostasCriadas: string[] = [];
  const suspeitos = () => horariosForaDoDado(pedacos.join(""), dadoRecebido.join(" "));
  let passos = 0;

  const emitir = async (evento: EventoDoLaco) => {
    await entrada.onEvento(evento);
  };

  /**
   * Acrescenta um pedaço de fala ao turno.
   *
   * ☠️ O SEPARADOR NÃO É ENFEITE — SEM ELE AS FRASES COLAM.
   *
   * O modelo fala em MOMENTOS: uma vez antes de pedir a ferramenta ("vou puxar
   * a agenda de 20 de agosto"), outra depois do resultado ("nenhuma consulta
   * ontem"). Cada momento é um `converse` e chega aqui inteiro.
   *
   * Juntá-los com `join("")` produz `"...de 20 de agosto.Nenhuma consulta
   * ontem."` — sem espaço, na cara do usuário. Foi medido nas canárias da
   * feature 4.4: **seis das quarenta** respostas saíram assim, e nenhum teste
   * unitário pegaria, porque cada pedaço isolado está perfeito.
   *
   * ⚠️ O QUE É EMITIDO É O QUE É PERSISTIDO. As duas coisas saem daqui juntas
   * de propósito: texto que aparece na tela e some ao recarregar é pior que
   * texto que nunca apareceu.
   *
   * ─────────────────────────────────────────────────────────────────────────
   * ☠️ AQUI HAVIA UM SEPARADOR, E A TRAVA DE SERVIDOR O TORNOU INALCANÇÁVEL.
   *
   * O primeiro conserto do defeito acima foi um espaço condicional neste ponto.
   * Com a trava (ver o laço), o texto de ANTES da consulta não chega mais aqui:
   * sobra um pedaço por turno, e o separador deixou de ter caminho.
   *
   * Foi REMOVIDO em vez de mantido "por garantia". Código declarado e
   * inalcançável foi achado 🟡 do gate do sprint 3 desta mesma SPEC, e guarda
   * que nunca roda é guarda que ninguém sabe se funciona. Se um dia voltar a
   * haver dois pedaços num turno, o defeito volta junto — e aí é mudança nova,
   * com revisão própria.
   */
  const acrescentarTexto = async (bruto: string) => {
    if (!bruto) return;
    /*
     * ☠️ O TRAVESSÃO SAI AQUI, ANTES DE QUALQUER OLHO VER (AC-4.4.1, D139).
     *
     * Endurecer o `voz.md` levou de 4 para 0 numa rodada e depois voltou a 2 com
     * o MESMO arquivo: reduzir não é eliminar, e é a doutrina que este sprint
     * aplicou aos horários (B409/D138) e tinha deixado de fora justamente do
     * critério marcado 🔴 na SPEC.
     *
     * ⚠️ Normaliza ANTES de emitir, não depois: o que a pessoa lê na tela e o
     * que fica gravado têm de ser o MESMO texto. Normalizar só na gravação
     * mostraria o travessão por um instante e o esconderia do registro — o que
     * é pior que não normalizar, porque a tela e o banco passariam a discordar.
     *
     * O texto de um turno chega INTEIRO do adapter (o `converse` devolve o turno
     * completo, não um stream), então não há travessão partido entre pedaços.
     */
    const texto = normalizarTravessao(bruto, trechosComTraco(dadoRecebido.join(" ")));
    if (!texto) return;
    pedacos.push(texto);
    await emitir({ tipo: "texto", texto });
  };

  /** Uma chamada ao provedor + a linha de consumo dela. */
  const conversar = async (tools: readonly ToolDefinition[]) => {
    const turno = await entrada.adapter.converse({
      system: entrada.system,
      messages: truncarHistorico(mensagens, entrada.orcamentoDeHistorico),
      tools,
    });
    /*
     * ⚠️ A MEDIÇÃO ACONTECE MESMO QUANDO O TURNO NÃO SERVE PARA NADA — inclusive
     * na chamada de fechamento abaixo. A chamada já foi feita e já custou; não
     * medi-la faria o total do mês ficar menor que a fatura, que é o defeito que
     * a D110 existe para não ter.
     *
     * `reportarChamadaDeIa` não lança, por contrato dela.
     */
    await reportarChamadaDeIa(entrada.consumo, {
      provider: turno.usage.provider,
      model: turno.usage.model,
      em: agora(),
      inputTokens: turno.usage.inputTokens,
      outputTokens: turno.usage.outputTokens,
      cacheWriteTokens: turno.usage.cacheWriteTokens,
      cacheReadTokens: turno.usage.cacheReadTokens,
      ...(turno.usage.thinkingTokens !== undefined
        ? { thinkingTokens: turno.usage.thinkingTokens }
        : {}),
    });
    return turno;
  };

  try {
    for (;;) {
      const turno = await conversar(entrada.tools);

      const pedidos = turno.toolCalls;
      const vaiConsultar = turno.stopReason === "tool_use" && pedidos.length > 0;

      /*
       * ═══════════════════════════════════════════════════════════════════════
       * ☠️ O QUE O MODELO DIZ ANTES DE CONSULTAR NÃO É RESPOSTA — E NÃO SAI DAQUI
       *
       * Modelo com ferramenta narra antes de usar: "Deixa eu ver.", "Vou puxar a
       * agenda de 20 de agosto.", "Vou buscar como funciona pra você." Depois ele
       * consulta e responde de verdade. A primeira fala é o plano, não a
       * resposta.
       *
       * MEDIDO nas canárias da feature 4.4: TRÊS das quarenta respostas abriam
       * assim, e duas caíam na lista fechada do AC-4.4.3 ("Deixa eu ver" está lá
       * com todas as letras). Endurecer a `voz.md` matou o travessão (4 → 0) e
       * NÃO matou este — porque não é questão de estilo, é a forma como o
       * protocolo de ferramenta funciona.
       *
       * ⚠️ E A INTERFACE JÁ DIZ ISSO, MELHOR. Enquanto a ferramenta roda, o
       * painel mostra "Consultando a agenda" (AC-4.3.1). A fala do modelo
       * duplica esse indicador com palavras piores, e ainda gasta a primeira
       * frase da resposta — que é onde a D125 quer o número.
       *
       * Por isso a trava é do SERVIDOR e não do prompt: "condição que depende do
       * modelo obedecer não é condição" é a régua desta casa, e ela vale aqui
       * igual ao teto de passos.
       *
       * ☠️ O CUSTO, DECLARADO: se o modelo disser algo SUBSTANTIVO antes de
       * consultar, isso não chega ao usuário. Não é perda de informação para o
       * modelo — o texto continua em `mensagens`, então ele se vê tendo dito
       * aquilo e pode retomar na resposta final. É perda de um caminho que a
       * D125 já desencoraja: a resposta vem DEPOIS do dado, não antes.
       *
       * ⚠️ Não há heurística aqui de propósito. Um filtro que tentasse separar
       * "preâmbulo" de "conteúdo" erraria nos dois sentidos e ninguém saberia
       * qual dos dois aconteceu. A regra é do PROTOCOLO: turno que pede
       * ferramenta é plano; turno que para de pedir é resposta.
       * ═══════════════════════════════════════════════════════════════════════
       */
      if (!vaiConsultar) {
        await acrescentarTexto(turno.text);
        return {
          texto: pedacos.join(""),
          passos,
          incompleta: false,
          tetoAtingido: false,
          horariosSuspeitos: suspeitos(),
          propostasCriadas,
          erro: null,
        };
      }

      /*
       * ⚠️ O TETO É CONFERIDO ANTES DE EXECUTAR, e conta EXECUÇÕES, não pedidos.
       * Um turno pode pedir três ferramentas de uma vez; o que se limita é
       * quantas rodam, porque é isso que custa a próxima chamada — e o corte é
       * no MEIO do lote quando ele não cabe inteiro, em vez de recusar o lote.
       */
      const cabem = pedidos.slice(0, Math.max(0, TETO_DE_PASSOS - passos));
      mensagens.push({
        role: "assistant",
        content: turno.text,
        toolCalls: cabem,
      });

      for (const pedido of cabem) {
        passos += 1;
        await emitir({ tipo: "ferramenta", passo: passos, nome: pedido.name });
        const resultado = await rodar(entrada.ctxFerramenta, pedido);
        await emitir({
          tipo: "resultado",
          passo: passos,
          nome: pedido.name,
          ok: resultado.ok,
        });
        mensagens.push({
          role: "tool",
          toolCallId: pedido.id,
          name: pedido.name,
          result: resultado,
        });
        /*
         * ⚠️ O DADO CRU, guardado para conferir a resposta contra ele (B409).
         * É o que a assistente de fato recebeu — comparar contra uma lista
         * montada à parte seria a fixture-escrita-a-partir-da-crença de novo.
         */
        if (resultado.ok) dadoRecebido.push(JSON.stringify(resultado.data));

        /*
         * ☠️ AS PROPOSTAS NASCIDAS NESTE TURNO (Sprint 5, D104). Só o ID sai
         * daqui — o cartão é montado pela ROTA, lendo a linha do banco.
         *
         * ⚠️ Por que não carregar o objeto inteiro que a ferramenta devolveu:
         * porque ele é o que vai ao MODELO, e ali o prazo está em hora de
         * parede (B402/D134). O cartão precisa do instante em ISO para contar
         * regressivamente, e acrescentar o ISO ao resultado da ferramenta
         * recolocaria DOIS RELÓGIOS no prompt — o defeito que a D134 fechou.
         *
         * ⚠️ Lista, e não um só: o laço vai até seis passos e o modelo pode
         * propor duas coisas no mesmo turno. Guardar uma sumiria com a outra em
         * silêncio.
         */
        if (resultado.ok && isWriteTool(pedido.name)) {
          const id = (resultado.data as { propostaId?: unknown } | null)?.propostaId;
          if (typeof id === "string") propostasCriadas.push(id);
        }
      }

      if (passos >= TETO_DE_PASSOS) {
        await emitir({ tipo: "teto", passos });
        const fechamento = await fecharSemFerramentas(conversar);
        await acrescentarTexto(fechamento);
        await acrescentarTexto(`\n\n${AVISO_DE_TETO}`);
        return {
          texto: pedacos.join(""),
          passos,
          incompleta: false,
          tetoAtingido: true,
          horariosSuspeitos: suspeitos(),
          propostasCriadas,
          erro: null,
        };
      }
    }
  } catch (erro) {
    /*
     * ☠️ A MENSAGEM PARCIAL É O QUE SE SALVA (AC-4.2.6). O que o usuário já viu
     * na tela não pode sumir: sumir é pior que o erro, porque ele fica sem saber
     * se o que leu valia. Quem persiste é a rota; o laço devolve o texto e a
     * marca.
     */
    const reason: MotivoDeFalha =
      erro instanceof AssistantError ? erro.reason : "desconhecido";
    await emitir({ tipo: "erro", reason });
    return {
      texto: pedacos.join(""),
      passos,
      incompleta: true,
      tetoAtingido: false,
      horariosSuspeitos: suspeitos(),
      propostasCriadas,
      erro: reason,
    };
  }
}

/**
 * A chamada de fechamento: o modelo responde COM O QUE TEM, sem ferramentas.
 *
 * ⚠️ ELA NÃO PODE DERRUBAR UM TURNO QUE DEU CERTO. Seis ferramentas rodaram e o
 * usuário já viu os passos na tela; transformar isso num erro porque a chamada
 * de arremate falhou seria trocar uma resposta parcial por nenhuma. Falhou →
 * frase própria, e o aviso de teto vem depois de qualquer jeito.
 *
 * ⚠️ `tools: []` é o mecanismo, não uma sugestão: sem ferramenta no payload o
 * modelo não tem como pedir outra, e é isso que torna o teto uma condição do
 * SERVIDOR em vez de um pedido no prompt.
 */
async function fecharSemFerramentas(
  conversar: (tools: readonly ToolDefinition[]) => Promise<{ text: string }>,
): Promise<string> {
  try {
    const turno = await conversar([]);
    return turno.text || FECHAMENTO_SEM_MODELO;
  } catch {
    return FECHAMENTO_SEM_MODELO;
  }
}

/**
 * Executa UM pedido do modelo.
 *
 * ⚠️ Pedido que o adapter já reprovou (`error` não-nulo) NÃO chega ao executor:
 * ele vira um resultado de erro que volta ao modelo para ele corrigir. Executar
 * argumento que não passou no Zod do catálogo seria dar ao payload do modelo o
 * status de autoridade (AC-1.3.4).
 *
 * ☠️ E a exceção do executor é CAPTURADA aqui. Deixá-la subir derrubaria a
 * conversa inteira por causa de uma ferramenta — foi um dos três 🟡 do gate do
 * sprint 3, onde o `reason: "failed"` estava declarado e inalcançável.
 */
async function rodar(
  ctx: ContextoDaFerramenta,
  pedido: AssistantToolCall,
): Promise<{ ok: true; data: unknown } | { ok: false; error: string }> {
  if (pedido.error) {
    return { ok: false, error: pedido.error.message };
  }
  try {
    const resultado = await executarFerramenta(ctx, pedido.name, pedido.args);
    if (resultado.ok) return { ok: true, data: resultado.dados };
    /*
     * `mensagem` é OPCIONAL no contrato do executor, e o que volta daqui vai
     * para o modelo. Sem o fallback pelo `reason`, uma recusa sem mensagem
     * viraria `"error": undefined` no payload — o modelo leria "deu erro" sem
     * saber de quê e provavelmente tentaria de novo, gastando outro passo do
     * teto no mesmo lugar.
     */
    return { ok: false, error: resultado.mensagem ?? `recusado: ${resultado.reason}` };
  } catch {
    /*
     * ⚠️ SEM O ERRO ORIGINAL NA MENSAGEM. O que volta aqui vai para o PROVEDOR
     * dentro do histórico, e a exceção de uma ferramenta pode carregar dado da
     * clínica (a família da B373 — erro indo para log sem scrubbing de PHI).
     * O modelo não precisa do detalhe; ele precisa saber que não deu.
     */
    return { ok: false, error: "A consulta falhou. Não consegui esse dado agora." };
  }
}
