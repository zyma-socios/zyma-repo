import "server-only";
import { PLANS, planEntitlementsFromCatalog, limitOf, type PlanId } from "@repo/contracts";
import { prisma, withTenant } from "@repo/db";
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
  const admins = members.filter((m) => m.role.includes("ADMIN"));
  const adminsAtivos = admins.filter((m) => m.seatState === "ACTIVE");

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
      lastAdmin: ehAdmin && adminsAtivos.length <= 1,
      seatState: m.seatState,
    };
  });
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
 * @param intentId Restringe a UMA intenção. O caminho imediato passa a que
 *   acabou de criar; o webhook omite, porque só conhece o plano confirmado.
 */
export async function applyPendingPlanChange(
  tenantId: string,
  confirmedPlan: PlanId | null,
  options: { intentId?: string } = {},
): Promise<void> {
  if (!confirmedPlan) return;

  const intent = await withTenant(tenantId, (tx) =>
    tx.planChangeIntent.findFirst({
      where: {
        status: "PENDENTE",
        toPlan: confirmedPlan,
        ...(options.intentId ? { id: options.intentId } : {}),
      },
      orderBy: { createdAt: "desc" },
    }),
  );
  if (!intent) return;

  let userIds: string[] = [];
  try {
    const parsed: unknown = JSON.parse(intent.deactivateUserIds);
    if (Array.isArray(parsed)) userIds = parsed.filter((v): v is string => typeof v === "string");
  } catch {
    // JSON corrompido: não desativa ninguém. Fail-closed no lado humano —
    // deixar médico com acesso é recuperável; tirar por engano, não.
    log.planChange.warn("deactivateUserIds ilegível na intenção", { intentId: intent.id });
  }

  if (userIds.length > 0) {
    await prisma.member.updateMany({
      where: { organizationId: tenantId, userId: { in: userIds } },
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

  await withTenant(tenantId, async (tx) => {
    await tx.planChangeIntent.update({
      where: { id: intent.id },
      data: { status: "APLICADA", appliedAt: new Date() },
    });
    await tx.auditLog.create({
      data: {
        tenantId,
        action: "plan.change_applied",
        metadata: {
          intentId: intent.id,
          toPlan: confirmedPlan,
          deactivated: userIds,
        },
      },
    });
  });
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
