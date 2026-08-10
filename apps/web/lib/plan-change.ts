import "server-only";
import { PLANS, planEntitlementsFromCatalog, limitOf, type PlanId } from "@repo/contracts";
import { prisma, withTenant, type Prisma } from "@repo/db";
import { CLINICAL_ACCESS_METADATA_ONLY, readEntries } from "@/lib/clinical-access";
import { log } from "@/lib/observability";

/**
 * Troca de plano: cálculo de impacto (Épico 21, 1.3.3 e 1.3.4).
 *
 * A troca saiu do Customer Portal e veio para cá porque **não é decisão de
 * cobrança, é decisão de equipe** — e o portal do Stripe não tem como
 * perguntar quem continua atendendo.
 *
 * O que este módulo responde: se a clínica cabe no plano de destino, quanto
 * passa a custar, e — quando não cabe — QUEM precisaria sair, com o trabalho
 * clínico que ficaria preso.
 */

/** Trabalho clínico que ficaria travado se a pessoa perdesse o assento. */
export interface ProfessionalPending {
  userId: string;
  name: string;
  email: string;
  /** Rascunhos aguardando revisão DELE. Só ele pode revisar e aprovar. */
  draftsAwaitingReview: number;
  /** Prontuários aprovados por ele e ainda sem assinatura ICP. */
  entriesAwaitingSignature: number;
  /** `true` se desativar esta pessoa deixaria a clínica sem gestão. */
  lastAdmin: boolean;
  seatState: "ACTIVE" | "INACTIVE";
}

export type PlanChangeOutcome =
  /** Cabe: upgrade, ou lateral sem excedente. */
  | { kind: "fits" }
  /** Cabe pagando extra: destino aceita adicional e está dentro do teto. */
  | { kind: "fits_with_extra"; extras: number; extraMonthlyCents: number }
  /** Não cabe: exige escolher quem permanece antes de prosseguir. */
  | { kind: "requires_choice"; excess: number; maxDoctors: number | null };

export interface PlanChangePreview {
  fromPlan: PlanId | null;
  toPlan: PlanId;
  /** Profissionais com assento ativo hoje. */
  activeDoctors: number;
  outcome: PlanChangeOutcome;
  /** Mensalidade do destino, já somando os adicionais quando houver. */
  newMonthlyCents: number;
  /** Imediato (upgrade) ou no fim do ciclo pago (downgrade). */
  timing: "immediate" | "end_of_cycle";
  effectiveAt: Date | null;
  /** Lista para a etapa "quem permanece". Vazia quando não é necessária. */
  professionals: ProfessionalPending[];
}

/**
 * Simula a troca contra os ENTITLEMENTS do destino.
 *
 * Usa o catálogo do plano de destino (não os entitlements resolvidos da
 * clínica): a pergunta é "o que este plano concede", e a exceção negociada
 * pertence ao plano atual, não ao que ela ainda não assinou.
 */
export async function previewPlanChange(
  tenantId: string,
  toPlan: PlanId,
  currentPlan: PlanId | null,
  currentPeriodEnd: Date | null,
): Promise<PlanChangePreview> {
  const destino = planEntitlementsFromCatalog(toPlan);
  const maxDoctors = limitOf(destino, "max_doctors");
  const included = limitOf(destino, "included_doctors") ?? 0;
  const extraCents = destino.extra_doctor_cents;

  const activeMembers = await prisma.member.findMany({
    where: { organizationId: tenantId, seatState: "ACTIVE" },
    select: { userId: true, role: true },
  });
  const activeDoctors = activeMembers.filter((m) => m.role.includes("MEDICO")).length;

  // Upgrade vale na hora; downgrade vale no fim do ciclo pago (1.3.2). A
  // clínica já pagou até o dia X, então usa até lá — e isso dá dias ou
  // semanas para resolver prontuário pendente antes de alguém perder acesso.
  const subindo = isUpgrade(currentPlan, toPlan);
  const timing: PlanChangePreview["timing"] = subindo ? "immediate" : "end_of_cycle";

  let outcome: PlanChangeOutcome;
  let newMonthlyCents = PLANS[toPlan].monthlyCents;

  if (maxDoctors !== null && activeDoctors > maxDoctors) {
    // Acima do teto do destino: não há como pagar para caber.
    outcome = { kind: "requires_choice", excess: activeDoctors - maxDoctors, maxDoctors };
  } else if (activeDoctors > included) {
    const extras = activeDoctors - included;
    if (typeof extraCents === "number" && extraCents > 0) {
      outcome = { kind: "fits_with_extra", extras, extraMonthlyCents: extraCents };
      newMonthlyCents += extras * extraCents;
    } else {
      // Destino sem preço de adicional (o Solo é o caso): não absorve ninguém.
      outcome = { kind: "requires_choice", excess: extras, maxDoctors };
    }
  } else {
    outcome = { kind: "fits" };
  }

  const professionals =
    outcome.kind === "requires_choice"
      ? await listProfessionalsWithPending(tenantId)
      : [];

  return {
    fromPlan: currentPlan,
    toPlan,
    activeDoctors,
    outcome,
    newMonthlyCents,
    timing,
    effectiveAt: timing === "end_of_cycle" ? currentPeriodEnd : null,
    professionals,
  };
}

/** Sobe de plano? Ordem comercial: SOLO < CLINICA < PRO. */
function isUpgrade(from: PlanId | null, to: PlanId): boolean {
  const ordem: Record<PlanId, number> = { SOLO: 0, CLINICA: 1, PRO: 2 };
  if (!from) return true; // sem plano, qualquer escolha é subir
  return ordem[to] > ordem[from];
}

/**
 * Profissionais da clínica com o TRABALHO CLÍNICO PENDENTE de cada um.
 *
 * ⚠️ Isto não é enfeite (Épico 21, 1.3.4). O Épico 14 travou a aprovação de
 * prontuário no AUTOR — só quem conduziu a consulta pode revisar e aprovar —
 * e a assinatura ICP só é permitida a quem aprovou. **Desativar alguém com
 * pendência deixa aquele trabalho preso permanentemente.** Quem decide
 * precisa ver isso ANTES, não descobrir depois.
 */
export async function listProfessionalsWithPending(
  tenantId: string,
): Promise<ProfessionalPending[]> {
  const members = await prisma.member.findMany({
    where: { organizationId: tenantId },
    select: { userId: true, role: true, seatState: true },
  });
  const medicos = members.filter((m) => m.role.includes("MEDICO"));
  const adminsAtivos = activeAdminIds(members);

  if (medicos.length === 0) return [];

  const [users, drafts, entries] = await Promise.all([
    prisma.user.findMany({
      where: { id: { in: medicos.map((m) => m.userId) } },
      select: { id: true, name: true, email: true },
    }),
    withTenant(tenantId, (tx) =>
      tx.consultationSession.findMany({
        where: { state: "PRONTA" },
        select: { professionalId: true },
      }),
    ),
    withTenant(tenantId, (tx) =>
      // Metadado: só quem aprovou, para contar pendência de assinatura.
      readEntries(tx, CLINICAL_ACCESS_METADATA_ONLY, { icpSignedAt: null }),
    ),
  ]);

  const draftsBy = countBy(drafts.map((d) => d.professionalId));
  const entriesBy = countBy(entries.map((e) => e.approvedBy));
  const userById = new Map(users.map((u) => [u.id, u]));

  return medicos.map((m) => {
    const u = userById.get(m.userId);
    const ehAdmin = m.role.includes("ADMIN");
    return {
      userId: m.userId,
      name: u?.name ?? "Profissional",
      email: u?.email ?? "",
      draftsAwaitingReview: draftsBy.get(m.userId) ?? 0,
      entriesAwaitingSignature: entriesBy.get(m.userId) ?? 0,
      // Mesma invariante do Épico 14, Bloco 3: a clínica nunca fica sem gestão.
      lastAdmin: ehAdmin && adminsAtivos.size <= 1,
      seatState: m.seatState,
    };
  });
}

/**
 * Quem tem gestão E assento ativo — a definição ÚNICA de "admin ativo".
 *
 * Existe como função porque DOIS pontos precisam dela e duas definições
 * divergiriam: o `lastAdmin` que a porta mostra e valida
 * (`listProfessionalsWithPending` → `confirmPlanChange`) e o pulo que a
 * aplicação faz um ciclo depois (`applyPendingPlanChange`, B73). Se algum dia
 * "gestão" deixar de ser `role.includes("ADMIN")`, muda aqui e os dois seguem
 * concordando.
 */
function activeAdminIds(
  members: readonly { userId: string; role: string; seatState: string }[],
): Set<string> {
  return new Set(
    members
      .filter((m) => m.role.includes("ADMIN") && m.seatState === "ACTIVE")
      .map((m) => m.userId),
  );
}

/**
 * A gestão ativa da clínica, lida do banco — o que a PORTA precisa para
 * responder "sobra admin depois de tirar TODOS os marcados?" (B77).
 *
 * ⚠️ Existe porque a resposta NÃO pode sair de `PlanChangePreview`. As duas
 * populações são diferentes: `professionals` é montado a partir dos MÉDICOS
 * (ver `listProfessionalsWithPending`), e gestão não é privilégio de médico —
 * uma secretária com papel `ADMIN` conta como gestão e não aparece naquela
 * lista. Contar de lá SUBCONTARIA os admins e passaria a recusar troca
 * legítima: trocaria um bug de permissividade por um de bloqueio, que é pior,
 * porque trava a clínica inteira em vez de exigir dois cliques a mais.
 *
 * Fica aqui, sobre `activeAdminIds`, para que continue existindo UMA definição
 * de "admin ativo" — a mesma do `lastAdmin` do preview e a mesma do
 * `selecionarAlvos` da aplicação (B73). Três leitores, um predicado.
 *
 * Lê de `member` com `organizationId` explícito: a tabela é da camada de auth
 * e não tem policy de RLS (ver `20260721221656_seats_and_plan_change`), então
 * quem isola por clínica aqui é o `where`.
 */
export async function activeAdminIdsOf(tenantId: string): Promise<Set<string>> {
  const members = await prisma.member.findMany({
    where: { organizationId: tenantId },
    select: { userId: true, role: true, seatState: true },
  });
  return activeAdminIds(members);
}

function countBy(ids: (string | null)[]): Map<string, number> {
  const map = new Map<string, number>();
  for (const id of ids) {
    if (!id) continue;
    map.set(id, (map.get(id) ?? 0) + 1);
  }
  return map;
}

/**
 * Aplica a troca PENDENTE — passo 3 da ordem (1.3.6).
 *
 * É o **único** ponto do sistema que move `PENDENTE → APLICADA`, e por isso o
 * único que desativa alguém. Dois chamadores, nunca antes do Stripe confirmar:
 *
 *   • o webhook, depois de gravar a assinatura (downgrade, no fim do ciclo);
 *   • `confirmPlanChange`, logo após o Stripe aceitar a troca IMEDIATA.
 *
 * ⚠️ O caminho imediato entrou aqui por causa do B70: ele fechava a intenção
 * como APLICADA por conta própria e **nunca desativava ninguém**. Era alcançável
 * — upgrade com `requires_choice` (clínica acima do teto do destino) exige a
 * escolha, grava os ids e ignorava todos. Duplicar a desativação lá teria
 * mantido dois donos da mesma transição; um dono só é a correção.
 *
 * Idempotente: só age sobre intenção PENDENTE cujo `toPlan` bate com o plano
 * confirmado. Reentrega de webhook — ou webhook chegando depois do caminho
 * imediato já ter aplicado — vira no-op.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * ⚠️ POR QUE TUDO NUMA TRANSAÇÃO SÓ, E POR QUE O CAS NÃO A TORNA REDUNDANTE
 *
 * As três escritas — reivindicar a intenção, desativar os assentos, registrar
 * a auditoria — moram na MESMA transação de propósito. O compare-and-swap
 * sozinho não bastaria, e a transação sozinha também não:
 *
 *   • reivindicar DEPOIS de desativar (o que era o B72): duas execuções
 *     concorrentes passam as duas pelo `findFirst`, e sobra `AuditLog`
 *     duplicado com `seatChangedAt` reescrito — num registro que existe
 *     justamente para dizer QUANDO o médico perdeu o assento;
 *   • reivindicar ANTES, mas FORA de transação: se a desativação falhar no
 *     passo seguinte, a intenção fica `APLICADA` sem ter aplicado nada. **É o
 *     B70 de volta, agora silencioso** — e o B70 é o bug que esta função
 *     existe para não repetir.
 *
 * Dentro de UMA transação nenhum dos dois acontece: o Postgres serializa as
 * concorrentes no lock da linha da intenção (a segunda reavalia o `where` já
 * com `APLICADA` e casa zero), e um erro no meio faz rollback também da
 * reivindicação, devolvendo a intenção a `PENDENTE` para a próxima entrega do
 * webhook. Não mexa em uma sem a outra.
 * ─────────────────────────────────────────────────────────────────────────
 *
 * @param intentId Restringe a UMA intenção. O caminho imediato passa a que
 *   acabou de criar; o webhook omite, porque só conhece o plano confirmado.
 */
export async function applyPendingPlanChange(
  tenantId: string,
  confirmedPlan: PlanId | null,
  options: { intentId?: string } = {},
): Promise<void> {
  if (!confirmedPlan) return;

  await withTenant(tenantId, async (tx) => {
    const intent = await tx.planChangeIntent.findFirst({
      where: {
        status: "PENDENTE",
        toPlan: confirmedPlan,
        ...(options.intentId ? { id: options.intentId } : {}),
      },
      orderBy: { createdAt: "desc" },
    });
    if (!intent) return;

    /*
     * B72 — COMPARE-AND-SWAP, e é a PRIMEIRA escrita da transação.
     *
     * `updateMany` condicionado a `status: "PENDENTE"` em vez de `update` por
     * id: entre o `findFirst` acima e esta linha havia janela TOCTOU. Quem
     * chega em segundo lugar casa zero linhas e sai — **sem erro, de
     * propósito**. Não é caso excepcional: o webhook chegando depois do
     * caminho imediato é o fluxo NORMAL de todo upgrade, e um `throw` aqui
     * encheria o Sentry de ruído sobre o caminho feliz.
     */
    const reivindicada = await tx.planChangeIntent.updateMany({
      where: { id: intent.id, status: "PENDENTE" },
      data: { status: "APLICADA", appliedAt: new Date() },
    });
    if (reivindicada.count === 0) return;

    let userIds: string[] = [];
    try {
      const parsed: unknown = JSON.parse(intent.deactivateUserIds);
      if (Array.isArray(parsed)) userIds = parsed.filter((v): v is string => typeof v === "string");
    } catch {
      // JSON corrompido: não desativa ninguém. Fail-closed no lado humano —
      // deixar médico com acesso é recuperável; tirar por engano, não.
      log.planChange.warn("deactivateUserIds ilegível na intenção", { intentId: intent.id });
    }

    const { desativar, pulados } = await selecionarAlvos(tx, tenantId, userIds);
    if (pulados.length > 0) {
      log.planChange.warn("alvos pulados por serem a última gestão da clínica", {
        intentId: intent.id,
        pulados,
      });
    }

    if (desativar.length > 0) {
      /*
       * B74 — sob `withTenant`, como as outras duas escritas da função.
       *
       * ⚠️ Isto NÃO ganha rede de RLS: `member` é tabela da camada de auth e
       * não tem policy (decisão registrada na migration
       * `20260721221656_seats_and_plan_change`). Quem isola aqui continua
       * sendo o `organizationId` do `where` — por isso ele fica, e não vira
       * "o RLS cobre". O que a mudança compra é ATOMICIDADE com o CAS acima:
       * a desativação e a reivindicação da intenção vivem ou morrem juntas.
       */
      await tx.member.updateMany({
        where: { organizationId: tenantId, userId: { in: desativar } },
        data: {
          seatState: "INACTIVE",
          seatChangedAt: new Date(),
          // Neutro quanto à direção: com o B70 o UPGRADE também chega aqui
          // (clínica acima do teto do destino), e "downgrade para CLINICA" seria
          // mentira no histórico que a tela de cobrança mostra a quem perdeu o
          // assento.
          seatReason: `troca de plano para ${confirmedPlan}`,
        },
      });
    }

    await tx.auditLog.create({
      data: {
        tenantId,
        action: "plan.change_applied",
        metadata: {
          intentId: intent.id,
          toPlan: confirmedPlan,
          deactivated: desativar,
          // Vazio no caso normal. Cheio, é a explicação de por que alguém que
          // a clínica mandou desativar continua com acesso.
          skippedLastAdmin: pulados,
        },
      },
    });
  });
}

/**
 * Separa quem realmente perde o assento de quem é PULADO por ser a última
 * gestão da clínica — B73.
 *
 * A guarda de `lastAdmin` existe na porta (`confirmPlanChange`), e no caminho
 * imediato porta e aplicação acontecem no mesmo request: distância zero. **No
 * fim de ciclo a intenção espera até um mês**, e a equipe muda nesse intervalo
 * — o outro admin sai, e quem era só mais um vira o último. Por isso a
 * revalidação é aqui, contra o estado do MOMENTO DA APLICAÇÃO.
 *
 * Pular em vez de abortar é a mesma doutrina do `catch` de JSON corrompido:
 * fail-closed do lado humano. Deixar um médico com acesso a mais é
 * recuperável com dois cliques; deixar a clínica sem ninguém que possa
 * administrá-la, não — e travar a troca inteira por causa de UM alvo puniria
 * os outros por uma mudança de equipe que não foi decisão de ninguém.
 *
 * O `delete` no laço é o que faz a conta valer para o CONJUNTO, não só para o
 * indivíduo: com dois admins ativos ambos na lista, o primeiro sai (havia
 * dois) e o segundo é pulado (agora há um). Sem ele, a definição per-pessoa
 * aprovaria os dois e a clínica ficaria com zero — furo que a porta ainda tem.
 * Qual dos dois fica depende da ordem da lista; o que a invariante exige é que
 * SOBRE um, não que seja um específico.
 */
async function selecionarAlvos(
  tx: Prisma.TransactionClient,
  tenantId: string,
  userIds: readonly string[],
): Promise<{ desativar: string[]; pulados: string[] }> {
  if (userIds.length === 0) return { desativar: [], pulados: [] };

  const membros = await tx.member.findMany({
    where: { organizationId: tenantId },
    select: { userId: true, role: true, seatState: true },
  });
  const adminsAtivos = activeAdminIds(membros);

  const desativar: string[] = [];
  const pulados: string[] = [];
  for (const userId of userIds) {
    if (adminsAtivos.has(userId) && adminsAtivos.size <= 1) {
      pulados.push(userId);
      continue;
    }
    adminsAtivos.delete(userId);
    desativar.push(userId);
  }
  return { desativar, pulados };
}

/**
 * Clínicas em EXCEDENTE — a rede de segurança do 1.3.9.
 *
 * O fluxo da UI é a porta da frente. Isto detecta o que passou por fora:
 * dado antigo, mudança feita direto no Stripe, ou falha no meio do caminho.
 * Devolve o que o futuro admin precisa para agir.
 */
export async function findSeatOverage(tenantId: string): Promise<{
  over: boolean;
  activeDoctors: number;
  maxDoctors: number | null;
  plan: PlanId | null;
} | null> {
  const subscription = await withTenant(tenantId, (tx) =>
    tx.subscription.findUnique({ where: { tenantId }, select: { plan: true } }),
  );
  const plan = (subscription?.plan ?? null) as PlanId | null;
  if (!plan) return null;

  const maxDoctors = limitOf(planEntitlementsFromCatalog(plan), "max_doctors");
  const members = await prisma.member.findMany({
    where: { organizationId: tenantId, seatState: "ACTIVE" },
    select: { role: true },
  });
  const activeDoctors = members.filter((m) => m.role.includes("MEDICO")).length;

  return {
    over: maxDoctors !== null && activeDoctors > maxDoctors,
    activeDoctors,
    maxDoctors,
    plan,
  };
}
