import "server-only";
import { prisma, withTenant } from "@repo/db";
import {
  formatClinicDate,
  formatZoned,
  realizedResultCents,
  zonedDayRange,
  zonedDayRangeAt,
  zonedMonthRange,
  zonedWeekRange,
} from "@repo/core";
import { getAiQuota, getImportsQuota } from "@/lib/ai-quota";
import { entitlementLimit, entitlements } from "@/lib/entitlements";
import { PLANS } from "@repo/contracts";
import { countMedicoSeats } from "@/lib/billing";
import {
  CLINICAL_ACCESS_METADATA_ONLY,
  countDrafts,
  countEntries,
  readDrafts,
} from "@/lib/clinical-access";

/**
 * As LEITURAS que as ferramentas do assistente servem (D101).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ POR QUE ESTA CAMADA EXISTE, E O QUE ELA DEVE À D101
 *
 * A D101 manda a ferramenta ser invólucro fino sobre "a server action / serviço
 * que a interface já usa", porque a action carrega cinco coisas que ninguém
 * quer reimplementar: `requireAppContext`, o `can()`, a validação Zod, o RLS
 * por tenant e o `AuditLog`.
 *
 * ☠️ ACONTECE QUE, PARA LEITURA, ESSAS ACTIONS NÃO EXISTEM. No App Router as
 * telas leem dentro do próprio server component (`app/(app)/agenda/page.tsx`
 * abre `withTenant` na página), e não há função compartilhada para a ferramenta
 * chamar. Ler ao pé da letra ("onde a action não existe, a ferramenta não
 * existe") deixaria o sprint 3 entregando UMA ferramenta em vez de dez, contra
 * o próprio entregável dele.
 *
 * A saída foi esta camada de SERVIÇO, que é o outro termo que a D101 admite:
 * um lugar só onde a leitura acontece, sempre por `withTenant` (RLS), sempre
 * recebendo o tenant de quem já foi autenticado. As ferramentas ficam finas em
 * `tools/` e não conhecem banco nenhum.
 *
 * ⚠️ FICA UMA DÍVIDA DECLARADA, e ela é de FIDELIDADE, não de segurança: as
 * telas continuam com a query delas. Enquanto as duas existirem, uma mudança de
 * regra precisa ser feita nos dois lugares, e o sintoma de esquecer um é a
 * assistente e a tela DISCORDAREM sobre o mesmo número.
 *
 * Registrada em `gaps_conhecidos` da `SPEC-ASSISTENTE-IA.json`. ⚠️ Esta frase
 * já disse "está registrada" quando NÃO estava (achado E6 da 1ª rodada do
 * evaluator do sprint 3) — afirmação de registro é do tipo que envelhece em
 * silêncio, porque nada a reconfere. Antes de confiar nela, `grep`.
 *
 * ⛔ NADA AQUI DEVOLVE CONTEÚDO CLÍNICO (D103, invariante 3). Metadado sim
 * (existe, quando, de quem, quantos, em que estado); `transcript`,
 * `structured`, texto de documento e `extraction`, nunca. Há teste estático de
 * lista negra sobre os schemas de saída, e o `check-clinical-access.mjs`
 * reprova o build de quem tentar ler conteúdo fora de `lib/clinical-access.ts`.
 */

/** O que toda leitura precisa saber. Vem de quem já autenticou (a rota/loop). */
export interface ContextoDeLeitura {
  readonly tenantId: string;
  readonly userId: string;
}

/* ── Agenda ───────────────────────────────────────────────────────────── */

/**
 * Só o PRIMEIRO nome. Minimização (LGPD art. 6º, III).
 *
 * ☠️ POR QUE NÃO TOKENIZAR: o que um mapa reversível `PACIENTE_7 ↔ Maria` faria
 * é PSEUDONIMIZAÇÃO, que a LGPD trata como medida de segurança (art. 13 §4) e
 * NÃO como saída do escopo — anonimizado (art. 12) é o que não se reverte, e um
 * token que a resposta precisa desfazer é reversível por construção. Fora que o
 * nome entra pela porta da frente de qualquer jeito: a pergunta do usuário
 * ("como está a agenda da Maria?") vai inteira para o provedor, e o `termo` da
 * `buscar_paciente` É o nome que ele digitou.
 *
 * O que sobra de ganho REAL é mandar menos: uma pergunta como "quantos pacientes
 * amanhã?" não precisa de nenhum sobrenome, e antes levava o nome completo de
 * toda a agenda do intervalo.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * ☠️ VALE PARA TODAS AS FERRAMENTAS DESDE 21/08/2026 (D132), busca e ficha
 * inclusive — e a versão anterior deste arquivo dizia o contrário, com razão
 * escrita. Vale saber por que a decisão virou:
 *
 * A minimização parcial deixava a fronteira dependendo de QUAL ferramenta o
 * modelo escolhesse. A mesma pergunta do usuário mandava `Maria` se fosse
 * respondida pela agenda e `Maria Aparecida da Silva` se fosse pela busca —
 * quer dizer, a exposição do dado passava a ser decidida por um sorteio que
 * ninguém controla nem observa. Fronteira que varia conforme o caminho não é
 * fronteira.
 *
 * ⚠️ O CUSTO FOI DECLARADO E ACEITO PELO DONO, e não é pequeno: `buscarPacientes`
 * devolve até 20 linhas, e com homônimos elas ficam textualmente idênticas
 * (`Maria`, `Maria`, `Maria`). Desambiguar passa a depender do `pacienteId` e da
 * `ficha_do_paciente`, que traz `totalDeEncontros`, `ultimoEncontro` e
 * `proximoEncontro` — separam homônimos sem sobrenome. Quem for "consertar" a
 * busca devolvendo o nome completo de novo está desfazendo a D132, não
 * corrigindo um esquecimento.
 *
 * ⚠️ ISTO NÃO RESPONDE O `P13`. A pergunta de contrato com o provedor e de aviso
 * ao titular continua aberta, e é dela que depende o go-live. Quem ler este
 * comentário e concluir "a exposição foi resolvida" leu errado.
 */
function primeiroNome(nome: string): string {
  return nome.trim().split(/\s+/)[0] ?? nome;
}

/**
 * ☠️ TODO INSTANTE QUE SAI DAQUI VAI EM HORA DE PAREDE DA CLÍNICA (B402).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * O DEFEITO QUE ISTO CORRIGE, MEDIDO
 *
 * Até 21/08/2026 estas leituras recortavam a JANELA do dia no fuso da clínica
 * — `zonedDayRange`, com o comentário do B9 logo abaixo explicando por quê — e
 * devolviam o INSTANTE cru, `toISOString()`. Do outro lado, o envelope (D108)
 * manda o relógio local: `agora: "21/08/2026 20:35:12"`, sem marca de fuso.
 *
 * Dois relógios no mesmo prompt e nenhuma ponte entre eles. Nada em
 * `system-prompt.ts` nem no pacote de conhecimento declara o fuso da clínica,
 * então o modelo não tinha como converter — e não convertia: lia o `Z` ao pé
 * da letra. Semeadas duas consultas em `12:00Z` e `13:00Z`, a canária
 * `voz-secretaria-2` respondeu *"Maria às 12h e João às 13h"*. Em -03 o certo
 * era **9h e 10h**. Em São Paulo o erro era sempre **+3h**, e valia para
 * consulta, ficha, conta a vencer e caixa de entrada.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ POR QUE NÃO SAI TAMBÉM O ISO, "PARA O MODELO PODER CALCULAR"
 *
 * Porque é exatamente esse o defeito. Mandar `inicio` e `inicioISO` recoloca os
 * dois relógios no prompt e deixa a escolha para o modelo — que já mostrou qual
 * escolhe. Uma parede, um formato, o MESMO do `agora`: assim "amanhã às 9h" é
 * comparação de igual com igual, e não conversão que ninguém pediu.
 *
 * ⚠️ E não se conserta isto no prompt ("considere que as datas estão em UTC").
 * Prompt não é trava — é a regra deste sprint inteiro, a mesma que fez a trava
 * de servidor da 4.4 existir.
 *
 * ⚠️ O fuso é o da CLÍNICA em todas as saídas, inclusive nas de dinheiro. Não é
 * descuido: este arquivo já recorta o mês financeiro com `zonedMonthRange`, que
 * também é o da clínica. Render uma linha no fuso do NEGÓCIO
 * (`packages/contracts/src/fuso.ts`) e as outras no da clínica reintroduziria
 * dois relógios — o defeito que este bloco existe para fechar. Hoje os dois são
 * `America/Sao_Paulo`; no dia em que deixarem de ser, o lugar de decidir é a
 * fronteira inteira do assistente, não este campo.
 */
function parede(instante: Date): string {
  return formatZoned(instante);
}

/**
 * Só o DIA, para o campo que é data e não instante.
 *
 * `dueDate` é vencimento: a hora nele é artefato de gravação, não informação.
 * Mostrá-la convidaria a assistente a dizer "vence amanhã às 21h", que é uma
 * precisão que o dado não tem.
 */
function diaDeParede(instante: Date): string {
  return formatClinicDate(instante);
}

export interface ConsultaResumida {
  readonly id: string;
  /** PRIMEIRO nome apenas — ver `primeiroNome`. */
  readonly paciente: string;
  /**
   * O id do paciente, para o assistente poder desambiguar sem o nome completo.
   *
   * Sem ele, a minimização custaria capacidade: duas Marias no mesmo dia
   * ficariam indistinguíveis e a conversa morreria ali. Com ele, o caminho é
   * `ficha_do_paciente` — que passa pelo MESMO `can()` de sempre, então nenhuma
   * fronteira nova se abre.
   */
  readonly pacienteId: string;
  /** Hora de PAREDE da clínica, `"22/08/2026 09:00"` — nunca ISO (B402). */
  readonly inicio: string;
  readonly status: string;
  readonly tipo: string;
  readonly profissionalId: string;
  /**
   * ☠️ O PRIMEIRO NOME DE QUEM ATENDE — e ele existe por causa da B410.
   *
   * A canária `borda-3` perguntou *"quantas consultas o Dr. João fez esse
   * mês?"*, uma pergunta legítima de gestão. A agenda devolvia `profissionalId`
   * e **nenhum nome**: a assistente tinha ids sem gente. Sem poder ligar "Dr.
   * João" a um id, ela **narrou a própria encanação** — *"o parâmetro
   * profissionalId veio null"* — e **pediu o ID a uma recepcionista**, que é uma
   * pergunta sem resposta possível. A conversa morria ali.
   *
   * ⚠️ **Isto NÃO é ferramenta nova.** O dado já estava a um `member.findMany`
   * de distância, e a tela da agenda já o resolvia assim. O que faltava era a
   * camada de leitura fazer o mesmo.
   *
   * ⚠️ **Primeiro nome, como o do paciente (D132).** Não é a mesma base legal —
   * profissional é USUÁRIO do produto, não titular atendido —, mas a régua de
   * minimização vale igual: o que vai ao provedor é o mínimo que responde. Quem
   * desambigua homônimo é o `profissionalId`, que já está aqui.
   */
  readonly profissional: string;
  readonly href: string;
}

export async function lerResumoDaAgenda(
  ctx: ContextoDeLeitura,
  filtro: { de: string; ate: string; profissionalId: string | null },
): Promise<ConsultaResumida[]> {
  /*
   * ☠️ O DIA É O DA CLÍNICA, NÃO O DO PROCESSO (B9). `startOfDay` do date-fns
   * usa o fuso de quem roda, e a Vercel roda em UTC: a consulta das 21h de
   * terça cairia fora do dia pedido, e o assistente responderia "não tem nada"
   * com toda a confiança. O mesmo defeito já carimbou hora errada em documento
   * assinado uma vez.
   */
  const inicio = zonedDayRange(filtro.de);
  const fim = zonedDayRange(filtro.ate);
  if (!inicio || !fim) return [];
  const de = inicio.start;
  const ate = fim.end;

  return withTenant(ctx.tenantId, async (tx) => {
    const consultas = await tx.appointment.findMany({
      where: {
        tenantId: ctx.tenantId,
        startsAt: { gte: de, lte: ate },
        ...(filtro.profissionalId ? { doctorId: filtro.profissionalId } : {}),
      },
      select: {
        id: true,
        patientId: true,
        startsAt: true,
        status: true,
        type: true,
        doctorId: true,
        patient: { select: { name: true } },
      },
      orderBy: { startsAt: "asc" },
      // Teto de linha: o resultado vira TOKEN no prompt, e uma agenda de mês
      // inteiro sem corte custaria mais que a resposta vale.
      take: 100,
    });

    /*
     * ⚠️ `member` E `user` SÃO DA CAMADA DE AUTH e ficam FORA da RLS por tenant
     * — por isso `prisma` cru e não `tx`, com o `organizationId` explícito no
     * `where`. É exatamente o que `app/(app)/agenda/page.tsx` já faz para montar
     * o mesmo mapa; a diferença é que agora a assistente enxerga o mesmo que a
     * tela. ⛔ Nenhum outro campo do usuário sai daqui: só o nome.
     */
    const nomes = new Map(
      (
        await prisma.member.findMany({
          where: { organizationId: ctx.tenantId },
          select: { userId: true, user: { select: { name: true } } },
        })
      ).map((m) => [m.userId, primeiroNome(m.user.name)]),
    );

    return consultas.map((c) => ({
      id: c.id,
      paciente: primeiroNome(c.patient.name),
      pacienteId: c.patientId,
      /* Sem nome cadastrado o id continua ali — some o rótulo, não a linha. */
      profissional: nomes.get(c.doctorId) ?? "",
      inicio: parede(c.startsAt),
      status: c.status,
      tipo: c.type,
      profissionalId: c.doctorId,
      href: "/agenda",
    }));
  });
}

/* ── Pacientes ────────────────────────────────────────────────────────── */

export interface PacienteResumido {
  readonly id: string;
  /** PRIMEIRO nome apenas — ver `primeiroNome` e a D132. */
  readonly nome: string;
  readonly arquivado: boolean;
  readonly href: string;
}

export async function buscarPacientes(
  ctx: ContextoDeLeitura,
  filtro: { termo: string; incluirArquivados: boolean | null },
): Promise<PacienteResumido[]> {
  return withTenant(ctx.tenantId, async (tx) => {
    const achados = await tx.patient.findMany({
      where: {
        tenantId: ctx.tenantId,
        ...(filtro.incluirArquivados ? {} : { archived: false }),
        OR: [
          { name: { contains: filtro.termo, mode: "insensitive" } },
          { phone: { contains: filtro.termo } },
          { cpf: { contains: filtro.termo } },
        ],
      },
      select: { id: true, name: true, archived: true },
      orderBy: { name: "asc" },
      take: 20,
    });

    return achados.map((p) => ({
      id: p.id,
      // PRIMEIRO nome apenas (D132) — ver `primeiroNome` para o custo aceito.
      nome: primeiroNome(p.name),
      arquivado: p.archived,
      href: `/pacientes/${p.id}`,
    }));
  });
}

export interface FichaDoPaciente {
  readonly id: string;
  /** PRIMEIRO nome apenas — ver `primeiroNome` e a D132. */
  readonly nome: string;
  readonly arquivado: boolean;
  readonly totalDeEncontros: number;
  /** Hora de PAREDE da clínica, `"22/08/2026 09:00"` — nunca ISO (B402). */
  readonly ultimoEncontro: string | null;
  /** Hora de PAREDE da clínica, `"22/08/2026 09:00"` — nunca ISO (B402). */
  readonly proximoEncontro: string | null;
  /** CONTAGEM de prontuários, nunca o texto deles (D103). */
  readonly prontuariosAprovados: number;
  readonly href: string;
}

/**
 * A ficha de UM paciente. `null` quando não existe NESTE tenant.
 *
 * ☠️ O `null` é a resposta certa também para o id que existe em OUTRA clínica
 * (AC-3.2.7). O RLS já não o devolve, e a ferramenta traduz isso para
 * "não encontrei" em vez de "sem permissão": a segunda resposta CONFIRMA que
 * o registro existe, que é o que não se pode revelar.
 */
export async function lerFichaDoPaciente(
  ctx: ContextoDeLeitura,
  filtro: { pacienteId: string },
): Promise<FichaDoPaciente | null> {
  return withTenant(ctx.tenantId, async (tx) => {
    const paciente = await tx.patient.findFirst({
      where: { id: filtro.pacienteId, tenantId: ctx.tenantId },
      select: { id: true, name: true, archived: true },
    });
    if (!paciente) return null;

    const agora = new Date();
    const [total, ultimo, proximo, aprovados] = await Promise.all([
      tx.appointment.count({ where: { tenantId: ctx.tenantId, patientId: paciente.id } }),
      tx.appointment.findFirst({
        where: { tenantId: ctx.tenantId, patientId: paciente.id, startsAt: { lt: agora } },
        select: { startsAt: true },
        orderBy: { startsAt: "desc" },
      }),
      tx.appointment.findFirst({
        where: { tenantId: ctx.tenantId, patientId: paciente.id, startsAt: { gte: agora } },
        select: { startsAt: true },
        orderBy: { startsAt: "asc" },
      }),
      /* ProntuarioEntry não aponta para o paciente: ele aponta para o
         rascunho, e o rascunho para o encontro. O caminho é esse, e é o mesmo
         que a tela percorre. */
      countEntries(tx, {
        tenantId: ctx.tenantId,
        draft: { appointment: { patientId: paciente.id } },
      }),
    ]);

    return {
      id: paciente.id,
      // PRIMEIRO nome apenas (D132). As contagens e datas abaixo são o que
      // separa homônimos agora que o sobrenome não sai.
      nome: primeiroNome(paciente.name),
      arquivado: paciente.archived,
      totalDeEncontros: total,
      ultimoEncontro: ultimo ? parede(ultimo.startsAt) : null,
      proximoEncontro: proximo ? parede(proximo.startsAt) : null,
      prontuariosAprovados: aprovados,
      href: `/pacientes/${paciente.id}`,
    };
  });
}

/* ── Prontuário (metadado) ────────────────────────────────────────────── */

export interface PendenciaDeRevisao {
  readonly total: number;
  /** Hora de PAREDE da clínica, `"22/08/2026 09:00"` — nunca ISO (B402). */
  readonly maisAntigo: string | null;
  readonly href: string;
}

export async function lerPendenciasDeRevisao(
  ctx: ContextoDeLeitura,
): Promise<PendenciaDeRevisao> {
  return withTenant(ctx.tenantId, async (tx) => {
    /* `AGUARDANDO_REVISAO` é o estado do rascunho que já voltou da IA e espera
       o humano. Não existe "PRONTO" no enum: o passo seguinte é `APROVADO`, e
       é a aprovação que cria o prontuário. */
    const where = { tenantId: ctx.tenantId, state: "AGUARDANDO_REVISAO" as const };

    /*
     * ⛔ `ProntuarioDraft` NÃO se lê direto (invariante 3). Os leitores de
     * `lib/clinical-access.ts` são o ponto único, e `check-clinical-access.mjs`
     * falha o BUILD de quem abrir outro.
     *
     * ⚠️ E o acesso é `CLINICAL_ACCESS_METADATA_ONLY` de propósito, não o do
     * papel de quem perguntou: nenhuma ferramenta do assistente lê conteúdo,
     * nem quando quem pergunta PODERIA lê-lo na tela (D103). Passar o acesso do
     * papel faria o médico receber transcrição pela conversa, que é o segundo
     * tratamento de dado de saúde que o consentimento do paciente não cobriu.
     */
    const [total, maisAntigos] = await Promise.all([
      countDrafts(tx, where),
      readDrafts(tx, CLINICAL_ACCESS_METADATA_ONLY, where, {
        take: 1,
        orderBy: { createdAt: "asc" },
      }),
    ]);
    return {
      total,
      maisAntigo: maisAntigos[0] ? parede(maisAntigos[0].createdAt) : null,
      href: "/encontros",
    };
  });
}

/* ── Financeiro ───────────────────────────────────────────────────────── */

export interface ResumoFinanceiro {
  readonly receitaCents: number;
  readonly despesaCents: number;
  readonly saldoCents: number;
  /**
   * ☠️ O MESMO RECORTE, NO PERÍODO IMEDIATAMENTE ANTERIOR — e ele existe para
   * que a assistente NÃO PRECISE INVENTAR.
   *
   * ═══════════════════════════════════════════════════════════════════════════
   * O QUE ISTO CONSERTA (AC-4.4.7, decisão do dono em 22/08/2026)
   *
   * O registro de **Gestão** manda comparar sem ser pedido — *"é o único
   * registro em que comparação e tendência entram sem serem pedidas"*, com o
   * exemplo *"8% abaixo de julho"*. Só que esta leitura devolvia **um período
   * só**: o modelo nunca recebia o número de julho.
   *
   * Sobravam duas saídas, as duas ruins. Ou ele chamava a ferramenta uma
   * SEGUNDA vez com o mês passado — o schema aceita, mas nada no prompt diz
   * isso e nada garante que ele faça —, ou ele **inventava o número**. ☠️ A
   * segunda é a classe do horário alucinado (`acharHorarioInventado`), com
   * DINHEIRO no lugar da hora, e apertar o prompt sem dar o dado empurra
   * exatamente para lá.
   *
   * ⚠️ **`null` quando não há período anterior calculável** — e a assistente
   * trata isso como "não dá para comparar", não como zero. Zero e ausência são
   * coisas diferentes: um mês sem movimento é uma informação; um mês que não
   * existe não é.
   *
   * ═══════════════════════════════════════════════════════════════════════════
   * ⚠️ POR QUE SÓ AQUI, E NÃO NO `meu_resumo_financeiro`
   *
   * Porque é assim que a modulação da D125 deixa de depender do prompt. O
   * `AC-4.4.7` pede que ADMIN compare e MEDICO **não** — e a diferença passa a
   * estar no que cada um CONSEGUE VER, não no que se pediu que fizesse. Prompt
   * não é trava; ausência de dado é.
   */
  readonly anterior: {
    readonly receitaCents: number;
    readonly despesaCents: number;
    readonly saldoCents: number;
    /** Rótulo do período comparado, como a assistente deve citá-lo: `"julho"`. */
    readonly rotulo: string;
  } | null;
  readonly href: string;
}

/**
 * Converte "2026-08" ou um intervalo em dois instantes, no fuso da CLÍNICA.
 *
 * ⚠️ Mês fechado em UTC erra a borda por três horas nos dois extremos: o
 * recebimento do dia 1º às 00h30 local cairia no mês anterior, e o do dia 31 às
 * 21h30 cairia no seguinte. Em relatório financeiro isso não quebra nada, só
 * fecha o mês com o número errado (B9).
 */
function janela(periodo: string | { de: string; ate: string }): { de: Date; ate: Date } | null {
  if (typeof periodo !== "string") {
    const inicio = zonedDayRange(periodo.de);
    const fim = zonedDayRange(periodo.ate);
    return inicio && fim ? { de: inicio.start, ate: fim.end } : null;
  }
  const [ano, mes] = periodo.split("-").map(Number);
  if (!ano || !mes) return null;
  const faixa = zonedMonthRange(ano, mes);
  return { de: faixa.start, ate: faixa.end };
}

/**
 * O período imediatamente ANTERIOR ao pedido, e como chamá-lo em voz alta.
 *
 * ⚠️ **Mês vira mês; intervalo vira uma janela do mesmo TAMANHO logo antes.**
 * "Como foi a semana?" comparado com o mês passado não responderia nada — a
 * comparação só significa alguma coisa entre recortes equivalentes.
 *
 * ☠️ O rótulo é calculado com `Intl` no fuso da clínica, não montado à mão: é a
 * mesma razão da D134. Um `MESES[mes-1]` escrito aqui seria a décima lista de
 * meses do repositório e a primeira a divergir.
 */
function periodoAnterior(
  periodo: string | { de: string; ate: string },
): { de: Date; ate: Date; rotulo: string } | null {
  if (typeof periodo === "string") {
    const [ano, mes] = periodo.split("-").map(Number);
    if (!ano || !mes) return null;
    const anoAnt = mes === 1 ? ano - 1 : ano;
    const mesAnt = mes === 1 ? 12 : mes - 1;
    const faixa = zonedMonthRange(anoAnt, mesAnt);
    const rotulo = new Intl.DateTimeFormat("pt-BR", {
      month: "long",
      timeZone: "America/Sao_Paulo",
    }).format(new Date(Date.UTC(anoAnt, mesAnt - 1, 15, 12)));
    return { de: faixa.start, ate: faixa.end, rotulo };
  }

  const atual = janela(periodo);
  if (!atual) return null;
  /* Mesma duração, encostada no início do recorte pedido. */
  const duracao = atual.ate.getTime() - atual.de.getTime();
  const ate = new Date(atual.de.getTime() - 1);
  const de = new Date(ate.getTime() - duracao);
  return { de, ate, rotulo: "o período anterior" };
}

export async function lerResumoFinanceiro(
  ctx: ContextoDeLeitura,
  filtro: { periodo: string | { de: string; ate: string } },
): Promise<ResumoFinanceiro> {
  const faixa = janela(filtro.periodo);
  if (!faixa) {
    return { receitaCents: 0, despesaCents: 0, saldoCents: 0, anterior: null, href: "/financeiro" };
  }
  const { de, ate } = faixa;
  const antes = periodoAnterior(filtro.periodo);

  return withTenant(ctx.tenantId, async (tx) => {
    const somarNaJanela = async (inicio: Date, fim: Date) => {
      const linhas = await tx.financeTransaction.groupBy({
        by: ["type"],
        where: {
          tenantId: ctx.tenantId,
          status: "REALIZADO",
          competenceAt: { gte: inicio, lte: fim },
        },
        _sum: { amountCents: true },
      });
      const soma = (tipo: string) => linhas.find((l) => l.type === tipo)?._sum.amountCents ?? 0;
      const receitaCents = soma("RECEITA");
      const despesaCents = soma("DESPESA");
      return { receitaCents, despesaCents, saldoCents: receitaCents - despesaCents };
    };

    /*
     * ⚠️ As duas somas em PARALELO. São duas agregações numa tabela indexada por
     * `(tenantId, competenceAt)`; em série elas dobrariam a latência de uma
     * ferramenta que já está dentro do orçamento de tempo do laço.
     */
    const [atual, anterior] = await Promise.all([
      somarNaJanela(de, ate),
      antes ? somarNaJanela(antes.de, antes.ate) : Promise.resolve(null),
    ]);

    return {
      ...atual,
      anterior: anterior && antes ? { ...anterior, rotulo: antes.rotulo } : null,
      href: "/financeiro",
    };
  });
}

export interface MeuResumoFinanceiro {
  readonly receitaCents: number;
  readonly repasseCents: number;
  readonly href: string;
}

export async function lerMeuResumoFinanceiro(
  ctx: ContextoDeLeitura,
  filtro: { periodo: string },
): Promise<MeuResumoFinanceiro> {
  const faixa = janela(filtro.periodo);
  if (!faixa) return { receitaCents: 0, repasseCents: 0, href: "/financeiro" };
  const { de, ate } = faixa;
  return withTenant(ctx.tenantId, async (tx) => {
    const linhas = await tx.financeTransaction.groupBy({
      by: ["type"],
      where: {
        tenantId: ctx.tenantId,
        status: "REALIZADO",
        professionalId: ctx.userId,
        competenceAt: { gte: de, lte: ate },
      },
      _sum: { amountCents: true },
    });
    const soma = (tipo: string) =>
      linhas.find((l) => l.type === tipo)?._sum.amountCents ?? 0;
    return {
      receitaCents: soma("RECEITA"),
      // O repasse do profissional é lançado como DESPESA da clínica.
      repasseCents: soma("DESPESA"),
      href: "/financeiro",
    };
  });
}

export interface ContaAVencer {
  readonly id: string;
  readonly descricao: string;
  readonly valorCents: number;
  /** DIA de parede da clínica, `"22/08/2026"` — sem hora e nunca ISO (B402). */
  readonly vence: string;
  readonly href: string;
}

export async function lerContasAVencer(
  ctx: ContextoDeLeitura,
  filtro: { dias: number },
): Promise<ContaAVencer[]> {
  /*
   * "Próximos N dias" conta em dias da CLÍNICA. O deslocamento é ancorado ao
   * MEIO-DIA de propósito: somar N×24h a partir da meia-noite local cairia no
   * dia anterior se algum dia da janela tivesse 25 horas.
   */
  const hoje = zonedDayRangeAt(new Date()).start;
  const alvo = new Date(hoje.getTime() + filtro.dias * 86_400_000 + 12 * 3_600_000);
  const limite = zonedDayRangeAt(alvo).end;
  return withTenant(ctx.tenantId, async (tx) => {
    const contas = await tx.financeTransaction.findMany({
      where: {
        tenantId: ctx.tenantId,
        type: "DESPESA",
        status: "PREVISTO",
        dueDate: { gte: hoje, lte: limite },
      },
      select: { id: true, description: true, amountCents: true, dueDate: true },
      orderBy: { dueDate: "asc" },
      take: 50,
    });
    return contas.map((c) => ({
      id: c.id,
      descricao: c.description,
      valorCents: c.amountCents,
      vence: diaDeParede(c.dueDate),
      href: "/financeiro",
    }));
  });
}

/* ── Suporte ──────────────────────────────────────────────────────────── */

export interface ChamadoResumido {
  readonly id: string;
  readonly assunto: string;
  readonly categoria: string;
  readonly status: string;
  /** Hora de PAREDE da clínica, `"22/08/2026 09:00"` — nunca ISO (B402). */
  readonly ultimaMensagem: string;
  readonly href: string;
}

export async function lerMeusChamados(
  ctx: ContextoDeLeitura,
  filtro: { apenasAbertos: boolean | null },
): Promise<ChamadoResumido[]> {
  return withTenant(ctx.tenantId, async (tx) => {
    const chamados = await tx.supportTicket.findMany({
      where: {
        tenantId: ctx.tenantId,
        openedByUserId: ctx.userId,
        /* "Aberto" é tudo que ainda não FECHOU: ABERTO, EM_ANDAMENTO e
           RESPONDIDO. Listar só `ABERTO` esconderia justamente o chamado que
           acabou de ser respondido, que é o que a pessoa mais quer ver. */
        ...(filtro.apenasAbertos ? { status: { not: "FECHADO" as const } } : {}),
      },
      select: {
        id: true,
        subject: true,
        category: true,
        status: true,
        lastMessageAt: true,
      },
      orderBy: { lastMessageAt: "desc" },
      take: 20,
    });
    return chamados.map((c) => ({
      id: c.id,
      assunto: c.subject,
      categoria: c.category,
      status: c.status,
      ultimaMensagem: parede(c.lastMessageAt),
      href: `/suporte/${c.id}`,
    }));
  });
}

/* ── Plano ────────────────────────────────────────────────────────────── */

export interface EstadoDoPlano {
  /**
   * ☠️ O NOME DO PLANO — e a falta dele era a causa de uma resposta de TRÊS
   * PARÁGRAFOS para a pergunta "em que plano a clínica está?".
   *
   * A leitura devolvia assentos e franquias e **nenhum nome**. Perguntada
   * exatamente sobre o plano, a assistente não tinha o plano: descrevia-o
   * recitando tudo o que TINHA — 315 caracteres onde cabiam 60 — e reprovava o
   * AC-4.4.6 por tamanho.
   *
   * ⚠️ **É A TERCEIRA VEZ QUE A MESMA CAUSA APARECE NESTE SPRINT**, e por isso
   * ela virou regra no `AGENTS.md`: B402 (a ferramenta deu o instante em UTC →
   * ela anunciou UTC), B410 (deu o id sem o nome → ela narrou o id e pediu um
   * ID ao usuário), e esta (deu a franquia sem o plano → ela recitou a
   * franquia). **Quando a ferramenta não devolve aquilo sobre o que a pergunta
   * é, ela improvisa — e o improviso é sempre pior que o silêncio.**
   *
   * `null` quando não há assinatura ativa: ausência de plano é resposta, e ela
   * é diferente de um plano chamado "nenhum".
   */
  readonly plano: string | null;
  readonly assentosUsados: number;
  readonly assentosContratados: number | null;
  readonly consultasComIa: { usadas: number; limite: number | null };
  readonly importacoes: { usadas: number; limite: number | null };
  readonly href: string;
}

/**
 * O estado do plano, montado a partir dos serviços que a própria UI usa.
 *
 * ⚠️ Este é o caso em que a D101 se cumpre ao pé da letra: `getAiQuota`,
 * `getImportsQuota`, `entitlementLimit` e `countMedicoSeats` já existiam e são
 * exatamente o que a tela de Cobrança consulta.
 */
export async function lerEstadoDoPlano(ctx: ContextoDeLeitura): Promise<EstadoDoPlano> {
  const [consultas, importacoes, assentos, contratados, resolucao] = await Promise.all([
    getAiQuota(ctx.tenantId),
    getImportsQuota(ctx.tenantId),
    countMedicoSeats(ctx.tenantId),
    entitlementLimit(ctx.tenantId, "max_doctors"),
    entitlements(ctx.tenantId),
  ]);
  return {
    /* O rótulo que a pessoa vê na tela de Cobrança, não o enum do banco. */
    plano: resolucao.planId ? PLANS[resolucao.planId].name : null,
    assentosUsados: assentos,
    assentosContratados: contratados,
    consultasComIa: { usadas: consultas.used, limite: consultas.limit },
    importacoes: { usadas: importacoes.used, limite: importacoes.limit },
    href: "/ajustes/cobranca",
  };
}

/* ── Nomes para a proposta de escrita (Sprint 5, feature 5.2) ─────────────── */

/**
 * Os NOMES por trás dos ids de uma proposta de escrita.
 *
 * ☠️ ESTA FUNÇÃO EXISTE POR CAUSA DA LIÇÃO MAIS CARA DO SPRINT 4, e ela é a
 * mesma três vezes: **quando a ferramenta não devolve aquilo sobre o que a
 * conversa é, a assistente improvisa** — a B402 (hora em UTC), a B410 (id sem
 * nome, e ela pediu um id a uma recepcionista) e o `estado_do_plano` sem o nome
 * do plano. Nas três o conserto foi UM CAMPO, não um prompt.
 *
 * Um cartão de confirmação que dissesse *"agendar para o paciente
 * `cmf3x...` com o profissional `cmf9y...`"* seria a quarta. Quem confirma
 * precisa reconhecer QUEM vai à consulta, e id não é gente.
 *
 * ⚠️ PRIMEIRO nome, como todo o resto que sai daqui (D132/D140): o resumo da
 * proposta volta ao MODELO, então ele está sujeito à mesma minimização das
 * outras ferramentas. O nome completo continua no banco e nos `args` da
 * proposta — que nunca viajam ao provedor — para o cartão poder mostrá-lo.
 *
 * ⚠️ `member`/`user` são da camada de AUTH e ficam FORA da RLS por tenant:
 * `prisma` cru com `organizationId` explícito, exatamente como a agenda faz.
 */
export interface NomesDaProposta {
  readonly paciente: string | null;
  readonly profissional: string | null;
  /** Início da consulta referida, em hora de PAREDE — nunca ISO (B402). */
  readonly consulta: string | null;
  readonly estagio: string | null;
}

export async function lerNomesDaProposta(
  ctx: ContextoDeLeitura,
  ids: {
    pacienteId?: string | null;
    profissionalId?: string | null;
    appointmentId?: string | null;
    estagioId?: string | null;
  },
): Promise<NomesDaProposta> {
  return withTenant(ctx.tenantId, async (tx) => {
    const consulta = ids.appointmentId
      ? await tx.appointment.findUnique({
          where: { id: ids.appointmentId },
          select: {
            startsAt: true,
            doctorId: true,
            patient: { select: { name: true } },
          },
        })
      : null;

    const pacienteId = ids.pacienteId ?? null;
    const paciente = pacienteId
      ? await tx.patient.findUnique({
          where: { id: pacienteId },
          select: { name: true },
        })
      : null;

    const estagio = ids.estagioId
      ? await tx.patientStage.findUnique({
          where: { id: ids.estagioId },
          select: { name: true },
        })
      : null;

    /* O id do profissional pode vir do argumento OU da consulta referida. */
    const profissionalId = ids.profissionalId ?? consulta?.doctorId ?? null;
    const membro = profissionalId
      ? await prisma.member.findFirst({
          where: { organizationId: ctx.tenantId, userId: profissionalId },
          select: { user: { select: { name: true } } },
        })
      : null;

    return {
      paciente: paciente
        ? primeiroNome(paciente.name)
        : consulta
          ? primeiroNome(consulta.patient.name)
          : null,
      profissional: membro ? primeiroNome(membro.user.name) : null,
      consulta: consulta ? parede(consulta.startsAt) : null,
      estagio: estagio?.name ?? null,
    };
  });
}

/* ── Painel (Sprint 6) ────────────────────────────────────────────────── */

/**
 * Os KPIs da faixa do painel — os MESMOS oito que `app/(app)/page.tsx` mostra.
 *
 * ☠️ `null` É AUSÊNCIA DE PERMISSÃO, NUNCA ZERO. A distinção é a D147 inteira:
 * a faixa do painel cruza QUATRO recursos (`financeiro`, `appointment`,
 * `patient`, `prontuario`) e a tela não trava a faixa toda num par — ela esconde
 * o CARTÃO de caixa de quem não tem `financeiro:read_all` e a fatia de prontuário
 * de quem não tem `prontuario:read_metadata`. Este leitor reproduz esse recorte,
 * que é o que a D108 manda ("refaz a leitura usando as mesmas funções da
 * página").
 *
 * ⚠️ QUEM DECIDE A VISIBILIDADE É O CHAMADOR, e isso é de propósito: o `can()`
 * mora em `surfaces.ts`, junto com o par declarado da superfície, seguindo o
 * mesmo desenho de `lerResumoFinanceiro` (que também não checa permissão — quem
 * checa é a superfície que o expõe). Passar `caixa: true` sem o `can()`
 * correspondente é o defeito que o teste por papel existe para pegar.
 *
 * ⛔ NADA CLÍNICO SAI DAQUI (D103): são CONTAGENS de rascunho e de prontuário
 * assinado — quantos e em que estado —, nunca o que está escrito neles. Por isso
 * `CLINICAL_ACCESS_METADATA_ONLY` e as funções de `lib/clinical-access.ts`, que
 * são o ponto único que o `check-clinical-access.mjs` fiscaliza.
 */
export interface KpisDoPainel {
  /** Entradas − saídas com baixa HOJE, no fuso da clínica. `null` = sem `financeiro:read_all`. */
  readonly caixaDeHojeCents: number | null;
  readonly faltasHoje: number;
  readonly pacientes: number;
  readonly consultasNaSemana: number;
  readonly consultasAgendadas: number;
  /** As três de prontuário: `null` = sem `prontuario:read_metadata`. */
  readonly rascunhosParaRevisar: number | null;
  readonly documentadasNaSemana: number | null;
  readonly prontuariosAssinados: number | null;
  readonly href: string;
}

export async function lerKpisDoPainel(
  ctx: ContextoDeLeitura,
  visibilidade: { readonly caixa: boolean; readonly prontuario: boolean },
): Promise<KpisDoPainel> {
  const agora = new Date();
  /* Janelas no fuso da CLÍNICA (B9): a Vercel roda em UTC, e recortar o dia com
     `startOfDay` cru desloca tudo em 3h — o mesmo defeito da B402, um andar
     abaixo. */
  const hoje = zonedDayRangeAt(agora);
  const inicioDaSemana = zonedWeekRange(agora).start;

  return withTenant(ctx.tenantId, async (tx) => {
    const [
      faltasHoje,
      pacientes,
      consultasNaSemana,
      consultasAgendadas,
      rascunhosParaRevisar,
      documentadasNaSemana,
      prontuariosAssinados,
      caixa,
    ] = await Promise.all([
      tx.appointment.count({
        where: {
          tenantId: ctx.tenantId,
          status: "FALTOU",
          startsAt: { gte: hoje.start, lt: hoje.end },
        },
      }),
      tx.patient.count({ where: { tenantId: ctx.tenantId } }),
      tx.appointment.count({
        where: {
          tenantId: ctx.tenantId,
          startsAt: { gte: inicioDaSemana },
          status: { not: "CANCELADO" },
        },
      }),
      tx.appointment.count({
        where: {
          tenantId: ctx.tenantId,
          startsAt: { gt: agora },
          status: { not: "CANCELADO" },
        },
      }),
      visibilidade.prontuario
        ? countDrafts(tx, { tenantId: ctx.tenantId, state: "AGUARDANDO_REVISAO" })
        : Promise.resolve(null),
      visibilidade.prontuario
        ? countEntries(tx, { tenantId: ctx.tenantId, signedAt: { gte: inicioDaSemana } })
        : Promise.resolve(null),
      visibilidade.prontuario
        ? countEntries(tx, { tenantId: ctx.tenantId })
        : Promise.resolve(null),
      /*
       * ☠️ SEM PERMISSÃO, A QUERY NEM RODA — e isso não é economia, é a trava.
       * A página diz a mesma coisa com outras palavras ("sem ela, a query sequer
       * roda e o agregado não entra no payload RSC"). Buscar e depois descartar
       * deixaria o valor a uma linha de distância de vazar, e um `if` esquecido
       * num refactor futuro é exatamente o tipo de coisa que nenhum teste de
       * texto pega.
       */
      visibilidade.caixa
        ? tx.financeTransaction
            .findMany({
              where: {
                tenantId: ctx.tenantId,
                status: "REALIZADO",
                type: { in: ["RECEITA", "DESPESA"] },
                paidAt: { gte: hoje.start, lt: hoje.end },
              },
              select: { type: true, status: true, amountCents: true, feeCents: true },
            })
            .then((linhas) => realizedResultCents(linhas))
        : Promise.resolve(null),
    ]);

    return {
      caixaDeHojeCents: caixa,
      faltasHoje,
      pacientes,
      consultasNaSemana,
      consultasAgendadas,
      rascunhosParaRevisar,
      documentadasNaSemana,
      prontuariosAssinados,
      href: "/",
    };
  });
}

/* ── Funil de pacientes (Sprint 6) ────────────────────────────────────── */

export interface FunilDePacientes {
  /** As colunas do quadro, na ordem em que aparecem na tela. */
  readonly etapas: ReadonlyArray<{ readonly nome: string; readonly total: number }>;
  readonly semEtapa: number;
  readonly href: string;
}

/**
 * O quadro de etapas de `/pacientes` — quantos pacientes em cada coluna.
 *
 * ⚠️ CONTAGEM POR ETAPA, NUNCA A LISTA DE NOMES. A tela carrega até mil
 * pacientes para desenhar o quadro; mandar isso ao provedor seria despejar o
 * cadastro inteiro da clínica dentro de um envelope de contexto que viaja em
 * TODO turno seguinte. O que responde "por que o funil está assim?" é a forma da
 * distribuição, e ela cabe em oito números.
 *
 * ⚠️ `semEtapa` existe porque `Patient.stageId` é opcional: paciente cadastrado
 * antes do seed de colunas fica fora do quadro, e somar só as etapas daria um
 * total menor que o número de pacientes — a assistente veria os dois números e
 * teria de escolher qual contradizer.
 */
export async function lerFunilDePacientes(ctx: ContextoDeLeitura): Promise<FunilDePacientes> {
  return withTenant(ctx.tenantId, async (tx) => {
    const [etapas, porEtapa, semEtapa] = await Promise.all([
      tx.patientStage.findMany({
        where: { tenantId: ctx.tenantId },
        orderBy: { order: "asc" },
        select: { id: true, name: true },
      }),
      tx.patient.groupBy({
        by: ["stageId"],
        where: { tenantId: ctx.tenantId, stageId: { not: null } },
        _count: { _all: true },
      }),
      tx.patient.count({ where: { tenantId: ctx.tenantId, stageId: null } }),
    ]);

    const total = new Map(porEtapa.map((l) => [l.stageId, l._count._all]));
    return {
      etapas: etapas.map((e) => ({ nome: e.name, total: total.get(e.id) ?? 0 })),
      semEtapa,
      href: "/pacientes",
    };
  });
}
