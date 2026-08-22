import type { Prisma } from "@prisma/client";
import { withTenant } from "./tenant";

/**
 * A PROPOSTA DE ESCRITA DO ASSISTENTE (SPEC-ASSISTENTE-IA Sprint 5, feature 5.1
 * — D104).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ O QUE ESTE MÓDULO EXISTE PARA IMPEDIR
 *
 * Até o sprint 4 o pior caso da assistente era dizer uma bobagem. A partir daqui
 * o pior caso é uma consulta agendada, um paciente criado ou um recebimento
 * lançado que ninguém pediu. A D104 é o que segura isso, e ela só vale se as
 * duas propriedades abaixo forem MEDIDAS, não declaradas:
 *
 *  1. **Os argumentos vêm do BANCO.** A confirmação recebe um id e lê esta
 *     linha. Não há por onde o cliente injetar outra coisa — um `pacienteId`
 *     trocado no devtools entre a proposta e o clique não muda nada do que é
 *     executado.
 *  2. **A tomada é condicional NO UPDATE.** Não se lê para depois decidir: o
 *     `WHERE` carrega a condição e o Postgres trava a linha. Duas confirmações
 *     paralelas param em uma — o molde é o `incrementUnderLimit` que o repo já
 *     usa para o teto de franquia.
 *
 * ⚠️ E a expiração é do RELÓGIO, não de um job — ver `estadoVisivel`.
 */

/** O prazo da D104: dez minutos entre propor e confirmar. */
export const ASSISTANT_PROPOSAL_TTL_MINUTES = 10;

/** O instante em que o prazo de uma proposta nascida agora ACABA. */
export function prazoDaProposta(nascidaEm: Date): Date {
  return new Date(nascidaEm.getTime() + ASSISTANT_PROPOSAL_TTL_MINUTES * 60_000);
}

export type EstadoVisivelDaProposta = "PENDING" | "CONFIRMED" | "REJECTED" | "EXPIRED";

/**
 * O estado que vale para quem lê — e ele NÃO é necessariamente o que está
 * gravado.
 *
 * ☠️ A EXPIRAÇÃO É DO RELÓGIO. Uma proposta com `expiresAt` no passado é EXPIRED
 * mesmo que varredura nenhuma tenha rodado (AC-5.1.2). Depender de um agendador
 * aqui repetiria a B415, com sintoma pior: a janela de 10 minutos que o cartão
 * promete ficaria de pé por horas, e o clique tardio EXECUTARIA.
 *
 * ⚠️ Decisão tomada não expira. Confirmada às 14h09 e lida às 15h, a proposta
 * segue CONFIRMED — dizer "expirou" a quem já tem a consulta na agenda seria
 * mentir sobre o mundo.
 */
export function estadoVisivel(
  proposta: { state: EstadoVisivelDaProposta; expiresAt: Date },
  agora: Date,
): EstadoVisivelDaProposta {
  if (proposta.state !== "PENDING") return proposta.state;
  // Borda estrita: `expiresAt` é o instante em que o prazo ACABA, não o último
  // em que ele vale. Mesma escolha dos 30 dias da purga.
  return proposta.expiresAt.getTime() <= agora.getTime() ? "EXPIRED" : "PENDING";
}

/** O que o executor da ferramenta grava ao propor. */
export interface DadosDaProposta {
  readonly threadId: string;
  readonly userId: string;
  /** Nome da ferramenta do catálogo (`agendar_consulta`, `lancar_recebimento`…). */
  readonly tool: string;
  /** Já validados pelo Zod da ferramenta. É a única fonte na confirmação. */
  readonly args: Prisma.InputJsonValue;
  /** O que vai acontecer, em pt-BR, com NOMES e não ids (D140). */
  readonly resumo: string;
  /** Ausente: dez minutos a partir de agora (D104). */
  readonly expiresAt?: Date;
}

export interface PropostaLida {
  readonly id: string;
  readonly threadId: string;
  readonly userId: string;
  readonly tool: string;
  readonly args: Prisma.JsonValue;
  readonly resumo: string;
  /** Já resolvido contra o relógio — pode ser EXPIRED com `state` PENDING. */
  readonly estado: EstadoVisivelDaProposta;
  readonly expiresAt: Date;
  readonly resultRef: string | null;
  readonly motivo: string | null;
}

/** Grava a proposta e devolve o que o cartão precisa para nascer. */
export async function criarProposta(
  tenantId: string,
  dados: DadosDaProposta,
): Promise<{ id: string; expiresAt: Date }> {
  const expiresAt = dados.expiresAt ?? prazoDaProposta(new Date());
  return withTenant(tenantId, async (tx) => {
    const linha = await tx.assistantProposal.create({
      data: {
        tenantId,
        threadId: dados.threadId,
        userId: dados.userId,
        tool: dados.tool,
        args: dados.args,
        resumo: dados.resumo,
        expiresAt,
      },
      select: { id: true, expiresAt: true },
    });
    return linha;
  });
}

/**
 * A proposta como quem lê a enxerga, ou `null` quando ela não existe PARA ESTE
 * TENANT.
 *
 * ⚠️ `null` e não erro: "sem permissão" confirmaria que a linha existe, e é
 * justamente isso que não se pode revelar. Mesmo desenho do `null` da
 * `ficha_do_paciente` (AC-3.2.7).
 */
export async function lerProposta(
  tenantId: string,
  id: string,
  agora: Date,
): Promise<PropostaLida | null> {
  return withTenant(tenantId, async (tx) => {
    const linha = await tx.assistantProposal.findUnique({
      where: { id },
      select: {
        id: true,
        threadId: true,
        userId: true,
        tool: true,
        args: true,
        resumo: true,
        state: true,
        expiresAt: true,
        resultRef: true,
        motivo: true,
      },
    });
    if (!linha) return null;
    const { state, ...resto } = linha;
    return { ...resto, estado: estadoVisivel({ state, expiresAt: linha.expiresAt }, agora) };
  });
}

/** O que a confirmação recebe de volta quando a tomada passa. */
export interface PropostaTomada {
  readonly id: string;
  readonly threadId: string;
  readonly userId: string;
  readonly tool: string;
  /** ☠️ DO BANCO. É este objeto que a action executa, e não o que o cliente mandou. */
  readonly args: Prisma.JsonValue;
  readonly resumo: string;
}

export type TomadaDaProposta =
  | { readonly ok: true; readonly proposta: PropostaTomada }
  | {
      readonly ok: false;
      /**
       * `nao_encontrada` cobre também "é de outra clínica" — a RLS barra antes,
       * e distinguir os dois revelaria a existência da linha.
       */
      readonly motivo: "nao_encontrada" | "ja_decidida" | "expirada";
    };

/**
 * Toma a proposta para execução: PENDING → CONFIRMED, condicional NO UPDATE.
 *
 * ☠️ NÃO existe "ler, decidir, escrever" aqui, e é o ponto inteiro. Duas
 * confirmações que chegassem juntas leriam PENDING as duas e executariam as
 * duas. Com a condição dentro do `WHERE`, o Postgres trava a linha: a primeira
 * atualiza, a segunda encontra zero linhas.
 *
 * ⚠️ `updateManyAndReturn` e não SQL cru, e a diferença é de TIPO, não de
 * elegância: ele compila o mesmo `UPDATE … WHERE … RETURNING` numa instrução só
 * (mesma atomicidade), mas os nomes das colunas passam a ser conferidos pelo
 * client gerado. Com `$queryRaw` eu declararia a forma da linha À MÃO — e forma
 * declarada de memória é a causa raiz da B388, do B351 e da B402, três vezes o
 * mesmo defeito. Renomear uma coluna aqui quebra no `check-types`; com a raw,
 * quebraria em produção.
 *
 * ⚠️ O `where` NÃO repete `tenantId`, e isso é deliberado. Quem isola é a RLS
 * (`app.current_tenant`, setado pelo `withTenant`) — repetir a coluna aqui faria
 * o teste de isolamento passar por causa DESTA linha e não da policy, que é
 * exatamente a classe de teste que concorda com o defeito. A trava é do banco;
 * o código não a duplica para não a esconder.
 *
 * ⚠️ Só depois de zero linhas é que se lê, e só para DIZER POR QUÊ. O motivo
 * volta para a action virar 409 (já decidida) ou o cartão de expirada, sem que
 * nenhuma dessas decisões custe uma leitura no caminho feliz.
 */
export async function tomarPropostaPendente(
  tenantId: string,
  id: string,
  agora: Date,
): Promise<TomadaDaProposta> {
  return withTenant(tenantId, async (tx) => {
    const tomadas = await tx.assistantProposal.updateManyAndReturn({
      where: { id, state: "PENDING", expiresAt: { gt: agora } },
      data: { state: "CONFIRMED", confirmedAt: agora },
      select: { id: true, threadId: true, userId: true, tool: true, args: true, resumo: true },
    });

    const tomada = tomadas[0];
    if (tomada) return { ok: true, proposta: tomada } as const;

    const linha = await tx.assistantProposal.findUnique({
      where: { id },
      select: { state: true, expiresAt: true },
    });
    if (!linha) return { ok: false, motivo: "nao_encontrada" } as const;

    /*
     * Decisão tomada vence prazo vencido: uma proposta confirmada às 14h09 e
     * clicada de novo às 14h11 é `ja_decidida`, não `expirada`. O usuário
     * precisa saber que a coisa ACONTECEU, não que o prazo passou.
     */
    if (linha.state !== "PENDING") return { ok: false, motivo: "ja_decidida" } as const;
    return { ok: false, motivo: "expirada" } as const;
  });
}

/**
 * Carimba que a action de produção VOLTOU OK, com o link do que ela criou.
 *
 * ☠️ `executedAt` é a metade que falta em toda confirmação que "deu certo" sem
 * ter escrito nada. `confirmedAt` diz que a proposta foi TOMADA; só este campo
 * diz que o mundo mudou. Uma linha CONFIRMED com `executedAt` nulo é a queda
 * entre as duas — e sem a coluna ela seria indistinguível de sucesso, que é
 * exatamente a classe de defeito da B415.
 */
export async function marcarExecutada(
  tenantId: string,
  id: string,
  resultRef: string | null,
  agora: Date,
): Promise<void> {
  await withTenant(tenantId, async (tx) => {
    await tx.assistantProposal.updateMany({
      where: { id },
      data: { executedAt: agora, resultRef },
    });
  });
}

/**
 * A proposta não virou escrita, e o POR QUÊ fica gravado com ela.
 *
 * ⚠️ O motivo é o da ACTION, com as palavras dela (AC-5.2.7). Guardar um
 * genérico aqui apagaria a única explicação que existe: a action é quem sabe que
 * o horário está ocupado, e ela já sabe dizer isso em português.
 */
export async function marcarRejeitada(
  tenantId: string,
  id: string,
  motivo: string,
  agora: Date,
): Promise<void> {
  await withTenant(tenantId, async (tx) => {
    await tx.assistantProposal.updateMany({
      where: { id },
      data: { state: "REJECTED", motivo, confirmedAt: agora },
    });
  });
}

/**
 * A pessoa REJEITOU a proposta: PENDING → REJECTED, condicional no UPDATE.
 *
 * ⚠️ Condicional, e não um `update` seco, pela mesma razão da tomada: rejeitar e
 * confirmar podem chegar juntos (dois cliques, duas abas), e o que decide é o
 * banco. ☠️ E `confirmedAt` NÃO é carimbado aqui — ele significa "foi tomada
 * para execução", e rejeição não executa nada. Reusar o campo faria a trilha
 * dizer que alguém confirmou o que ninguém confirmou.
 */
export async function rejeitarPropostaPendente(
  tenantId: string,
  id: string,
  motivo: string,
  agora: Date,
): Promise<{ ok: boolean }> {
  return withTenant(tenantId, async (tx) => {
    const r = await tx.assistantProposal.updateMany({
      where: { id, state: "PENDING", expiresAt: { gt: agora } },
      data: { state: "REJECTED", motivo },
    });
    return { ok: r.count === 1 };
  });
}
