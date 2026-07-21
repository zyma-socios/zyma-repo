import { computePayout, type PayoutRuleSpec } from "./payout";

/**
 * Projeção financeira (Épico 18) — domínio puro, sem Prisma e sem Next.
 *
 * DECISÃO ESTRUTURAL: projeção é CALCULADA, nunca persistida.
 *
 * Consulta marcada não é conta a receber: nada é devido antes do serviço
 * prestado. Se consulta futura virasse `FinanceTransaction` PREVISTO, o
 * "A receber" (que hoje significa "prestei e não recebi") seria corrompido e a
 * clínica perderia a capacidade de cobrar quem realmente deve.
 *
 * Como efeito colateral bom: consulta desmarcada some da projeção sozinha, sem
 * precisar de estorno.
 */

/** Consulta como a projeção precisa dela (subconjunto de Appointment). */
export interface ProjectionAppointment {
  id: string;
  startsAt: Date;
  /** ApptType — chave do preço em ClinicPricing. */
  type: string;
  /** AppointmentStatus. */
  status: "AGENDADO" | "CONFIRMADO" | "CONCLUIDO" | "CANCELADO" | "FALTOU";
  /** Profissional que atende (para projetar repasse). */
  doctorId: string;
}

export interface RevenueProjection {
  /** Receita projetada em centavos (só o que ainda não está no ledger). */
  projectedCents: number;
  /** Consultas efetivamente valorizadas. */
  countedAppointments: number;
  /**
   * Consultas sem preço configurado para o tipo. NUNCA estimamos valor: o
   * número existe para a UI dizer "12 consultas sem preço definido" e
   * oferecer o link de configuração.
   */
  withoutPriceCount: number;
  /** Já viraram transação no ledger: excluídas para não contar duas vezes. */
  alreadyInLedgerCount: number;
  /** Faltas no período (ver decisão abaixo). */
  noShowCount: number;
  /** Canceladas no período. */
  cancelledCount: number;
  /** Projeção por profissional, base do repasse projetado. */
  byDoctorCents: Record<string, number>;
}

/**
 * Receita projetada a partir da agenda.
 *
 * Decisões de status, explícitas porque mudam o número:
 * - CANCELADO fica FORA. Não haverá atendimento, não há receita.
 * - FALTOU fica FORA da projeção, mas é contado à parte. Cobrar por falta é
 *   política de cada clínica e o produto não modela isso hoje; projetar
 *   receita de falta seria inventar dinheiro. O contador existe para a UI
 *   mostrar o custo das faltas sem somá-lo à projeção.
 * - AGENDADO e CONFIRMADO entram: é o futuro esperado.
 * - CONCLUIDO entra SÓ se ainda não tiver transação no ledger. Concluir com
 *   preço definido já gera receita PREVISTO (Épico 12); contar de novo aqui
 *   dobraria o valor.
 */
export function projectRevenue(input: {
  appointments: readonly ProjectionAppointment[];
  /** Preço por ApptType, em centavos. Tipo ausente = sem preço configurado. */
  priceByType: Readonly<Record<string, number>>;
  /** Ids de Appointment que JÁ possuem transação no ledger. */
  ledgerAppointmentIds?: Iterable<string>;
}): RevenueProjection {
  const { appointments, priceByType } = input;
  const inLedger = new Set(input.ledgerAppointmentIds ?? []);

  const out: RevenueProjection = {
    projectedCents: 0,
    countedAppointments: 0,
    withoutPriceCount: 0,
    alreadyInLedgerCount: 0,
    noShowCount: 0,
    cancelledCount: 0,
    byDoctorCents: {},
  };

  for (const appt of appointments) {
    if (appt.status === "CANCELADO") {
      out.cancelledCount += 1;
      continue;
    }
    if (appt.status === "FALTOU") {
      out.noShowCount += 1;
      continue;
    }
    if (inLedger.has(appt.id)) {
      out.alreadyInLedgerCount += 1;
      continue;
    }
    const price = priceByType[appt.type];
    if (price === undefined || price === null) {
      out.withoutPriceCount += 1;
      continue;
    }
    out.projectedCents += price;
    out.countedAppointments += 1;
    out.byDoctorCents[appt.doctorId] =
      (out.byDoctorCents[appt.doctorId] ?? 0) + price;
  }

  return out;
}

/**
 * Repasse projetado sobre a receita projetada, por profissional.
 *
 * Sem isto, o fechamento projetado MENTE para clínica com mais de um médico:
 * mostraria como resultado um dinheiro que já está comprometido.
 *
 * A projeção usa base BRUTA mesmo quando a regra é LIQUIDO: a taxa de cartão
 * só se conhece na baixa (depende da conta usada), e estimar taxa seria
 * inventar. O resultado fica levemente conservador para o profissional, o que
 * é o lado seguro de errar.
 */
export function projectPayout(input: {
  byDoctorCents: Readonly<Record<string, number>>;
  /** Regra ativa por profissional. Sem regra = sem repasse. */
  rulesByDoctor: Readonly<Record<string, PayoutRuleSpec>>;
  /** Quantidade de consultas por profissional (necessário no modo FIXO). */
  countByDoctor?: Readonly<Record<string, number>>;
}): { totalCents: number; byDoctorCents: Record<string, number> } {
  const byDoctorCents: Record<string, number> = {};
  let totalCents = 0;

  for (const [doctorId, grossCents] of Object.entries(input.byDoctorCents)) {
    const rule = input.rulesByDoctor[doctorId];
    if (!rule) continue;
    const count = input.countByDoctor?.[doctorId] ?? 1;
    // Um item sintético com o bruto agregado: feeCents 0 porque a taxa real
    // só existe na baixa. No modo FIXO o que importa é a contagem.
    const items =
      rule.mode === "FIXO"
        ? Array.from({ length: count }, () => ({ amountCents: 0, feeCents: 0 }))
        : [{ amountCents: grossCents, feeCents: 0 }];
    const { payoutCents } = computePayout(rule, items);
    if (payoutCents <= 0) continue;
    byDoctorCents[doctorId] = payoutCents;
    totalCents += payoutCents;
  }

  return { totalCents, byDoctorCents };
}

export interface ClosingProjection {
  currentBalanceCents: number;
  projectedRevenueCents: number;
  projectedExpenseCents: number;
  projectedPayoutCents: number;
  /** Imposto estimado: percentual configurado pelo usuário, padrão zero. */
  estimatedTaxCents: number;
  /** saldo + receita − despesa − repasse − imposto. */
  projectedClosingCents: number;
}

/**
 * Fechamento projetado do mês. É ESTIMATIVA, não promessa: a UI precisa dizer
 * isso e mostrar a data de referência.
 *
 * `taxBps` é percentual configurável (basis points), padrão ZERO. Regra
 * tributária varia por cliente (Simples, ISS por município, PJ x PF) e errar
 * custa caro para ele — o produto nunca calcula imposto sozinho.
 */
export function projectClosing(input: {
  currentBalanceCents: number;
  projectedRevenueCents: number;
  projectedExpenseCents: number;
  projectedPayoutCents: number;
  taxBps?: number;
}): ClosingProjection {
  const taxBps = Math.max(0, input.taxBps ?? 0);
  const estimatedTaxCents = Math.round(
    (input.projectedRevenueCents * taxBps) / 10_000,
  );
  return {
    currentBalanceCents: input.currentBalanceCents,
    projectedRevenueCents: input.projectedRevenueCents,
    projectedExpenseCents: input.projectedExpenseCents,
    projectedPayoutCents: input.projectedPayoutCents,
    estimatedTaxCents,
    projectedClosingCents:
      input.currentBalanceCents +
      input.projectedRevenueCents -
      input.projectedExpenseCents -
      input.projectedPayoutCents -
      estimatedTaxCents,
  };
}
