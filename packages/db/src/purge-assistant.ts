/**
 * A DECISÃO da purga de conversas do assistente (SPEC-ASSISTENTE-IA Sprint 4,
 * feature 4.1 — D115). Puro, typechecado e testado.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * ⚠️ POR QUE A DECISÃO MORA AQUI E NÃO NO SCRIPT
 *
 * `packages/db/scripts/` está FORA do `include` do `tsconfig.json` deste
 * pacote: nada lá é typechecado, e o `ai-usage-report.mts` atravessou três
 * gates acumulando quatro defeitos que eram todos de decisão pura (B380–B383,
 * B396). A regra que saiu de lá vale aqui: o script é casca — conexão, flags e
 * impressão. Toda regra que dê para errar mora neste arquivo, com teste.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * ☠️ "MAIS DE 30 DIAS" E "30 OU MAIS" APAGAM CONJUNTOS DIFERENTES
 *
 * A D115 diz **mais de 30 dias**, então o corte é ESTRITO: uma conversa de
 * exatamente 30 dias FICA. A diferença parece pedantismo e não é — ela decide
 * o destino de tudo que foi criado no dia do corte, que num produto com uso
 * diário é uma fatia inteira de um dia de conversas. E é o tipo de fronteira
 * que ninguém percebe estar errada, porque o sintoma é dado que sumiu um dia
 * antes do prometido — e dado que sumiu não deixa rastro para comparar.
 *
 * O teste da borda usa 29, 30 e 31 dias exatamente por isso.
 */

import type { Prisma } from "@prisma/client";

/** Janela de retenção da conversa do assistente, em dias (D115). */
export const ASSISTANT_RETENTION_DAYS = 30;

/**
 * O instante do corte: tudo criado ANTES dele é apagado.
 *
 * Voltar `days` dias de `agora` em milissegundos, e não mexendo em
 * `setDate`/`getDate`, é deliberado: aritmética de calendário aqui traria fuso
 * e horário de verão para dentro de uma regra que é de IDADE, não de data. A
 * conversa não tem "dia" — tem quantas horas faz que nasceu.
 */
export function assistantPurgeCutoff(
  agora: Date,
  days: number = ASSISTANT_RETENTION_DAYS,
): Date {
  return new Date(agora.getTime() - days * 24 * 60 * 60 * 1000);
}

/**
 * Esta linha entra na purga?
 *
 * ⚠️ ESTRITAMENTE MENOR. `createdAt === cutoff` é a conversa de exatamente 30
 * dias, e ela FICA (ver o cabeçalho). Trocar por `<=` aqui é uma tecla, e muda
 * silenciosamente o que o produto promete ao usuário.
 */
export function deveApagar(createdAt: Date, cutoff: Date): boolean {
  return createdAt.getTime() < cutoff.getTime();
}

/** O que a purga faria (ou fez), para o script imprimir e o teste conferir. */
export interface ResumoDaPurga {
  /** Instante do corte, já calculado — impresso para a rodada ser auditável. */
  readonly cutoff: Date;
  /** Mensagens que entram no corte. */
  readonly mensagens: number;
  /**
   * Conversas que ficam SEM NENHUMA mensagem depois do corte e por isso também
   * saem.
   *
   * ⚠️ ISTO É CONSEQUÊNCIA DECLARADA, não escopo escondido. A D115 fala em
   * apagar MENSAGENS; uma thread que perdeu todas as suas vira casca — aparece
   * na lista de histórico, abre vazia, e o usuário conclui que o produto perdeu
   * a conversa dele em vez de tê-la expirado como prometido. Some junto, e o
   * dry-run diz quantas.
   */
  readonly conversasVazias: number;
  /** `false` quando nada foi apagado de verdade (o padrão). */
  readonly aplicado: boolean;
}

/**
 * O mínimo do cliente Prisma que a purga usa.
 *
 * ☠️ **ATÉ 22/08/2026 ELA DIZIA `where: unknown`, E ISSO NÃO COMPILAVA CONTRA UM
 * CLIENTE DE VERDADE.** Sob `strictFunctionTypes`, `{ where: unknown }` não
 * aceita o `where` opcional e tipado do Prisma, nos dois sentidos. Ninguém tinha
 * percebido porque o **único** chamador de produção era o script, e `scripts/`
 * está fora do `include` do `tsconfig.json` deste pacote — a mesma fresta que
 * deixou o `ai-usage-report.mts` atravessar três gates com quatro defeitos.
 * Apareceu no minuto em que a rota do agendador (B415) passou a chamar daqui,
 * de dentro do `apps/web`, que é typechecado.
 *
 * ⚠️ **A lição não é sobre tipos, é sobre alcance**: a interface tinha teste e
 * tinha dublê, e mesmo assim descrevia um cliente que não existe. Dublê confirma
 * a forma que VOCÊ escreveu; só o chamador real confirma a forma que o Prisma
 * entrega.
 *
 * Continua estreita de propósito:
 * ela é o que permite o teste passar um dublê quando quiser, sem que o dublê
 * possa concordar com qualquer coisa — e é o que impede esta função de crescer
 * para dentro do resto do schema.
 */
export interface ClientePurga {
  assistantMessage: {
    count(args: { where: Prisma.AssistantMessageWhereInput }): Promise<number>;
    deleteMany(args: {
      where: Prisma.AssistantMessageWhereInput;
    }): Promise<{ count: number }>;
  };
  assistantThread: {
    count(args: { where: Prisma.AssistantThreadWhereInput }): Promise<number>;
    deleteMany(args: {
      where: Prisma.AssistantThreadWhereInput;
    }): Promise<{ count: number }>;
  };
}

/**
 * Roda a purga — contando (dry-run) ou apagando.
 *
 * ⚠️ ESTÁ AQUI, E NÃO NO SCRIPT, porque as duas queries carregam duas decisões
 * que dá para errar em silêncio: o `lt` (e não `lte`) do corte, e a ORDEM dos
 * dois deletes. No script, nada disso seria typechecado nem testado.
 *
 * ☠️ A CONVERSA É APAGADA POR ESTAR VAZIA, NUNCA POR IDADE — e esta é a linha
 * que precisa sobreviver a qualquer "simplificação" futura.
 *
 * Trocar `{ messages: { none: {} } }` por `{ createdAt: { lt: cutoff } }` parece
 * a mesma coisa, é uma linha mais curta e poupa um passo. E apaga, por cascade,
 * as mensagens RECENTES de toda conversa velha: quem reabre em agosto um fio de
 * junho perde os dois lados dele. O sintoma é "o produto apagou o que prometeu
 * guardar", e ele não deixa rastro para comparar — dado que sumiu não se
 * percebe faltando. O teste `assistant-purge.db.test.ts` mantém uma conversa de
 * 60 dias com mensagem de ontem exatamente para matar essa troca.
 *
 * ⚠️ A ordem (mensagens primeiro, conversas vazias depois) importa menos do que
 * parece, e vale dizer para ninguém gastar cuidado no lugar errado: invertida,
 * com ESTES predicados, ela só adia a limpeza da casca para a rodada seguinte.
 * Foi medido por mutação — a inversão sobreviveu à suíte, e sobreviveu com
 * razão. O que não sobrevive é mudar o PREDICADO.
 *
 * @param agora injetado, nunca lido do relógio aqui dentro — o mesmo instante
 *              precisa valer para contar e para apagar, senão abre-se uma
 *              janela entre o que foi relatado e o que foi removido.
 */
export async function executarPurga(
  db: ClientePurga,
  opcoes: { agora: Date; aplicar: boolean; days?: number },
): Promise<ResumoDaPurga> {
  const cutoff = assistantPurgeCutoff(opcoes.agora, opcoes.days);
  const antigas = { createdAt: { lt: cutoff } };

  /*
   * ☠️ A CASCA TAMBÉM PRECISA SER VELHA — e esta condição foi acrescentada
   * DEPOIS, porque a suíte alternou de contagem e a causa era um defeito de
   * produção, não do teste.
   *
   * Sem `antigas` aqui, o predicado é "toda conversa sem nenhuma mensagem".
   * Isso inclui a conversa que está NASCENDO: a rota cria a thread e escreve a
   * primeira mensagem em seguida, e entre as duas escritas ela tem zero
   * mensagens. Uma purga que passe nessa janela apaga a conversa viva do
   * usuário — com cron diário varrendo muitas clínicas, a janela é pequena e
   * real, e o sintoma seria "sumiu a conversa que eu acabei de abrir",
   * intermitente e irreproduzível.
   *
   * Com a idade junto, o predicado passa a dizer o que se queria dizer desde o
   * começo: casca ANTIGA. A conversa recém-criada é mais nova que o corte e não
   * é tocada; a de 40 dias que perdeu todas as mensagens sai.
   */
  const cascasAntigas = { AND: [{ messages: { none: {} } }, antigas] };

  if (!opcoes.aplicar) {
    const [mensagens, conversasVazias] = await Promise.all([
      db.assistantMessage.count({ where: antigas }),
      // `every` sobre lista vazia é `true`, então a thread que JÁ está vazia
      // também entra na conta — casca é casca, tenha ela perdido a última
      // mensagem agora ou numa rodada anterior. E `antigas` junto, pela mesma
      // razão do bloco acima: o ensaio tem de contar o que a execução apagaria.
      db.assistantThread.count({
        where: { AND: [{ messages: { every: antigas } }, antigas] },
      }),
    ]);
    return { cutoff, mensagens, conversasVazias, aplicado: false };
  }

  const mensagens = await db.assistantMessage.deleteMany({ where: antigas });
  const conversas = await db.assistantThread.deleteMany({ where: cascasAntigas });
  return {
    cutoff,
    mensagens: mensagens.count,
    conversasVazias: conversas.count,
    aplicado: true,
  };
}

/** Linha única para o log/console, no formato que a rotina noturna deixa. */
export function descreverPurga(r: ResumoDaPurga): string {
  const modo = r.aplicado ? "APLICADO" : "dry-run (nada foi apagado)";
  return (
    `purga do assistente — ${modo}: ${r.mensagens} mensagem(ns) e ` +
    `${r.conversasVazias} conversa(s) sem mensagem, corte em ` +
    `${r.cutoff.toISOString()} (${ASSISTANT_RETENTION_DAYS} dias)`
  );
}
