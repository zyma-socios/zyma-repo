import { Suspense } from "react";
import { redirect } from "next/navigation";
import { FinanceFilterV2Schema, can, parseMemberRoles } from "@repo/contracts";
import {
  AGING_LABEL,
  aggregateDaily,
  aggregateMonthly,
  cashflowTotals,
  computeAging,
  computeAverageTicket,
  computeBreakEven,
  computeVariation,
  projectClosing,
  projectPayout,
  projectRevenue,
  type LedgerEntry,
  type PayoutRuleSpec,
} from "@repo/core";
import { prisma, withTenant } from "@repo/db";
import { resolvePage } from "@repo/ui/pagination";
import { requireAppContext } from "@/lib/app-context";
import { toZonedParts, zonedMonthRange } from "@/lib/date-format";
import { ensureFinanceDefaults } from "@/lib/finance";
import {
  FINANCE_LEDGER_ORDER,
  FINANCE_PER_PAGE,
  financeLedgerWhere,
  financePeriod,
} from "@/lib/finance-query";
import { tenantDb } from "@/lib/tenant";
import { PageBackdrop } from "@/components/dashboard/page-backdrop";
import { PageHeader } from "@/components/dashboard/page-header";
import { Reveal } from "@/components/dashboard/reveal";
import { FinanceTabs } from "@/components/financeiro/finance-tabs";
import type {
  AccountOption,
  CategoryOption,
  FinanceTxRow,
  ManagementData,
  OverviewData,
  PersonalProjection,
  ProfessionalOption,
} from "@/components/financeiro/types";

export const dynamic = "force-dynamic";
export const metadata = { title: "Financeiro" };

/**
 * Financeiro v2 (Épico 12): ledger único em tabs. RBAC (§5.2):
 * Gestão vê tudo (visão geral, a receber, a pagar, repasses) · Profissional
 * vê as próprias receitas e o próprio repasse · Recepção lança e baixa
 * recebimentos, sem agregados nem despesas. Filtros na URL.
 */
export default async function FinanceiroPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const ctx = await requireAppContext();
  const permissions = {
    readAll: can(ctx.memberRole, "financeiro", "read_all"),
    readOwn: can(ctx.memberRole, "financeiro", "read_own"),
    recordIncome: can(ctx.memberRole, "financeiro", "record_income"),
    manageExpenses: can(ctx.memberRole, "financeiro", "manage_expenses"),
    manageSettings: can(ctx.memberRole, "financeiro", "manage_settings"),
    // Recibo é operação financeira: espelha o que o issueReceipt aplica no
    // servidor. Antes usava `document:read`, que além de ser o recurso errado
    // agora esconderia o botão da gestão (ADMIN não tem mais `document`).
    issueReceipt:
      can(ctx.memberRole, "financeiro", "read_all") ||
      can(ctx.memberRole, "financeiro", "record_income") ||
      can(ctx.memberRole, "financeiro", "read_own"),
  };
  if (!permissions.readAll && !permissions.readOwn && !permissions.recordIncome) {
    redirect("/");
  }
  const isProfessionalOnly = !permissions.readAll && permissions.readOwn;
  const isReceptionOnly =
    !permissions.readAll && !permissions.readOwn && permissions.recordIncome;

  // Seed lazy (mesmo padrão do kanban): conta Caixa + categorias system.
  await withTenant(ctx.tenantId, (tx) => ensureFinanceDefaults(tx, ctx.tenantId));

  const rawParams = await searchParams;
  const params = FinanceFilterV2Schema.safeParse(rawParams);
  const filter = params.success ? params.data : {};
  const now = new Date();
  const { de, ate } = financePeriod(filter, now);

  const db = await tenantDb();

  // `where` da FONTE ÚNICA (lib/finance-query.ts): a página, a contagem, os
  // agregados e a exportação usam exatamente este objeto. Ver o comentário lá
  // sobre por que duas cópias viram furo de RBAC.
  const ledgerWhere = financeLedgerWhere({
    filter,
    permissions,
    userId: ctx.userId,
    now,
  });

  /*
   * DUAS consultas de propósito (Épico 20, Bloco 3):
   *
   * `transactions` continua sendo o FILTRO INTEIRO, porque é dele que saem
   * todos os agregados da tela (recebido, a receber, fluxo diário, aging,
   * ticket médio). Agregado é sobre o filtro, nunca sobre a página — somar a
   * página seria o mesmo bug da exportação, só que em cima do dinheiro.
   *
   * `pageTransactions` é a fatia que a lista mostra.
   *
   * Offset e não cursor: a ordenação é por `dueDate`, campo EDITÁVEL (mudar o
   * vencimento de uma conta é rotina), e cursor sobre campo mutável perde o
   * ponto de corte. Offset também deixa ir direto a uma página, que num
   * extrato mensal é o que a pessoa faz.
   */
  // B22: total, transações do período (agregados), contas, saldo por conta,
  // categorias e membros da clínica são independentes entre si — uma onda de
  // Promise.all em vez de ~6 round-trips SEQUENCIAIS (cada um ~200ms no Neon
  // sa-east-1; local é ~0, por isso o dev não reproduzia). Ver docs/BUGS.md.
  const [total, transactions, accountRows, byAccount, categoryRows, members] =
    await Promise.all([
      db.financeTransaction.count({ where: ledgerWhere }),
      db.financeTransaction.findMany({
        where: ledgerWhere,
        select: {
          id: true,
          type: true,
          status: true,
          amountCents: true,
          feeCents: true,
          dueDate: true,
          paidAt: true,
        },
        orderBy: FINANCE_LEDGER_ORDER,
        // Teto do AGREGADO (não da lista). Era `take: 1000` na consulta que
        // servia lista e soma ao mesmo tempo; agora a lista é paginada e este
        // teto só limita quantas linhas entram nos indicadores do período.
        take: 5000,
      }),
      db.financeAccount.findMany({ orderBy: { createdAt: "asc" } }),
      // Saldo por conta é agregado da CLÍNICA (ignora o filtro por papel) e só
      // vale para readAll — senão `null` e o saldo fica zerado abaixo.
      permissions.readAll
        ? db.financeTransaction.groupBy({
            by: ["accountId", "type"],
            where: { status: "REALIZADO", accountId: { not: null } },
            _sum: { amountCents: true, feeCents: true },
          })
        : Promise.resolve(null),
      db.financeCategory.findMany({
        where: { archived: false },
        orderBy: [{ type: "asc" }, { name: "asc" }],
      }),
      prisma.member.findMany({
        where: { organizationId: ctx.tenantId },
        select: { userId: true, role: true },
      }),
    ]);

  const ledgerPage = resolvePage(rawParams.p, total, FINANCE_PER_PAGE);
  const professionalUserIds = members
    .filter((m) => parseMemberRoles(m.role).includes("MEDICO"))
    .map((m) => m.userId);

  // B22: a página do ledger e os nomes dos profissionais (repasses/filtro) são
  // independentes — em paralelo.
  const [pageTransactions, professionalUsers] = await Promise.all([
    db.financeTransaction.findMany({
      where: ledgerWhere,
      include: {
        account: { select: { name: true } },
        category: { select: { name: true } },
      },
      orderBy: FINANCE_LEDGER_ORDER,
      skip: ledgerPage.skip,
      take: ledgerPage.take,
    }),
    prisma.user.findMany({
      where: { id: { in: professionalUserIds } },
      select: { id: true, name: true },
    }),
  ]);

  // Nomes (auth/domínio) — lookup manual: o ledger guarda ids sem FK.
  const professionalIds = [
    ...new Set(pageTransactions.map((t) => t.professionalId).filter((v): v is string => !!v)),
  ];
  const patientIds = [
    ...new Set(pageTransactions.map((t) => t.patientId).filter((v): v is string => !!v)),
  ];
  const [users, patients] = await Promise.all([
    prisma.user.findMany({
      where: { id: { in: professionalIds } },
      select: { id: true, name: true },
    }),
    patientIds.length > 0
      ? db.patient.findMany({
          where: { id: { in: patientIds } },
          select: { id: true, name: true },
        })
      : Promise.resolve([]),
  ]);
  const userName = new Map(users.map((u) => [u.id, u.name]));
  const patientName = new Map(patients.map((p) => [p.id, p.name]));

  const rows: FinanceTxRow[] = pageTransactions.map((t) => ({
    id: t.id,
    type: t.type,
    status: t.status,
    description: t.description,
    amountCents: t.amountCents,
    feeCents: t.feeCents,
    method: t.method,
    accountId: t.accountId,
    accountName: t.account?.name ?? null,
    categoryId: t.categoryId,
    categoryName: t.category?.name ?? null,
    dueDateISO: t.dueDate.toISOString(),
    paidAtISO: t.paidAt?.toISOString() ?? null,
    installmentIndex: t.installmentIndex,
    installmentCount: t.installmentCount,
    recurring: t.recurring,
    groupId: t.groupId,
    appointmentId: t.appointmentId,
    professionalId: t.professionalId,
    professionalName: t.professionalId
      ? (userName.get(t.professionalId) ?? null)
      : null,
    patientId: t.patientId,
    patientName: t.patientId ? (patientName.get(t.patientId) ?? null) : null,
    hasReceipt: !!t.receiptPdfKey,
    hasAttachment: !!t.attachmentKey,
    notes: t.notes,
  }));

  // Contas com saldo derivado — `accountRows` e `byAccount` vêm da onda inicial
  // (B22). Saldo por conta é AGREGADO DA CLÍNICA INTEIRA (ignora o filtro por
  // papel aplicado às transações acima). A matriz diz "SECRETARIA sem agregados"
  // e o MEDICO é read_own — por isso `byAccount` é `null` fora de readAll.
  const balanceOf = new Map<string, number>();
  if (byAccount) {
    for (const g of byAccount) {
      if (!g.accountId) continue;
      const amount = g._sum.amountCents ?? 0;
      const fee = g._sum.feeCents ?? 0;
      const delta =
        g.type === "RECEITA" ? amount - fee : g.type === "DESPESA" ? -amount : amount;
      balanceOf.set(g.accountId, (balanceOf.get(g.accountId) ?? 0) + delta);
    }
  }
  const accounts: AccountOption[] = accountRows.map((a) => ({
    id: a.id,
    name: a.name,
    kind: a.kind,
    cardFeeBps: a.cardFeeBps,
    archived: a.archived,
    // initialCents/balanceCents são saldo da clínica: zerados para quem não tem
    // readAll (a conta em si continua listável, é só rótulo de lançamento).
    initialCents: permissions.readAll ? a.initialCents : 0,
    balanceCents: permissions.readAll ? a.initialCents + (balanceOf.get(a.id) ?? 0) : 0,
  }));

  // `categoryRows` vem da onda inicial (B22).
  const categories: CategoryOption[] = categoryRows.map((c) => ({
    id: c.id,
    name: c.name,
    type: c.type,
    system: c.system,
    archived: c.archived,
  }));

  // Profissionais da clínica (papel MEDICO) para filtros e repasses — `members`
  // e `professionalUsers` vêm das ondas acima (B22).
  const professionals: ProfessionalOption[] = professionalUsers.map((u) => ({
    id: u.id,
    name: u.name,
  }));

  // Visão geral (gestão): série diária do período + comparativo 12 meses.
  let overview: OverviewData | null = null;
  if (permissions.readAll) {
    const toEntry = (t: {
      type: "RECEITA" | "DESPESA" | "TRANSFERENCIA";
      status: "PREVISTO" | "REALIZADO";
      amountCents: number;
      feeCents: number;
      dueDate: Date;
      paidAt: Date | null;
    }): LedgerEntry => ({
      type: t.type,
      status: t.status,
      amountCents: t.amountCents,
      feeCents: t.feeCents,
      dueDate: t.dueDate,
      paidAt: t.paidAt,
    });

    // Recorte de 12 meses no fuso da clínica (B9): a fronteira do mês no fuso
    // do processo (UTC) começava/terminava 3h fora do mês civil. (Puro — antes
    // das queries para poder paralelizá-las.)
    const nowP = toZonedParts(now);
    const twelveAgo = zonedMonthRange(nowP.year, nowP.month - 11).start;
    /*
     * Épico 28: o comparativo mensal passa a respeitar os filtros que NÃO são
     * de período (categoria, conta, profissional).
     *
     * Antes ele ignorava todos: filtrar a tela por "Medicamentos" mudava os
     * cards e o gráfico diário, e o comparativo de 12 meses continuava
     * mostrando a clínica inteira. Dois gráficos na mesma aba respondendo a
     * perguntas diferentes é como o usuário conclui que um dos dois está
     * errado. O recorte de 12 meses é do EIXO X — não é permissão para ignorar
     * o que a pessoa pediu.
     */
    // B22: saldo de abertura (realizado ANTES de `de`) e o recorte de 12 meses
    // são independentes — em paralelo.
    const [before, monthlyRaw] = await Promise.all([
      db.financeTransaction.groupBy({
        by: ["type"],
        where: { status: "REALIZADO", paidAt: { lt: de } },
        _sum: { amountCents: true, feeCents: true },
      }),
      db.financeTransaction.findMany({
        where: {
          OR: [
            { status: "REALIZADO", paidAt: { gte: twelveAgo } },
            {
              status: "PREVISTO",
              dueDate: { gte: twelveAgo, lte: zonedMonthRange(nowP.year, nowP.month).end },
            },
          ],
          ...(filter.categoria ? { categoryId: filter.categoria } : {}),
          ...(filter.conta ? { accountId: filter.conta } : {}),
          ...(filter.profissional ? { professionalId: filter.profissional } : {}),
        },
        select: {
          type: true,
          status: true,
          amountCents: true,
          feeCents: true,
          dueDate: true,
          paidAt: true,
        },
        take: 5000,
      }),
    ]);
    let opening = accounts.reduce((s, a) => s + a.initialCents, 0);
    for (const g of before) {
      const amount = g._sum.amountCents ?? 0;
      const fee = g._sum.feeCents ?? 0;
      opening +=
        g.type === "RECEITA" ? amount - fee : g.type === "DESPESA" ? -amount : amount;
    }

    const periodEntries = transactions.map(toEntry);
    const daily = aggregateDaily(periodEntries, de, ate, opening);
    const monthly = aggregateMonthly(monthlyRaw.map(toEntry), now, 12);

    const recebido = transactions
      .filter((t) => t.type === "RECEITA" && t.status === "REALIZADO")
      .reduce((s, t) => s + t.amountCents - t.feeCents, 0);
    const aReceber = transactions
      .filter((t) => t.type === "RECEITA" && t.status === "PREVISTO")
      .reduce((s, t) => s + t.amountCents, 0);
    const pago = transactions
      .filter((t) => t.type === "DESPESA" && t.status === "REALIZADO")
      .reduce((s, t) => s + t.amountCents, 0);
    const aPagar = transactions
      .filter((t) => t.type === "DESPESA" && t.status === "PREVISTO")
      .reduce((s, t) => s + t.amountCents, 0);

    overview = {
      consolidatedCents: accounts
        .filter((a) => !a.archived)
        .reduce((s, a) => s + a.balanceCents, 0),
      recebidoCents: recebido,
      aReceberCents: aReceber,
      pagoCents: pago,
      aPagarCents: aPagar,
      daily,
      monthly,
      // Manchete do gráfico: sai da MESMA série desenhada logo abaixo, nunca
      // de uma segunda soma sobre o ledger (ver cashflowTotals).
      totals: cashflowTotals(daily),
    };
  }

  /*
   * Camada de GESTÃO (Épico 18): projeção a partir da agenda + indicadores.
   *
   * RBAC: tudo aqui é agregado da clínica (custo fixo, ponto de equilíbrio,
   * resultado projetado) e só é CALCULADO para quem tem `read_all`. O gate é
   * no servidor, não escondendo na UI: foi exatamente esse o achado do
   * Épico 14. Profissional tem a visão própria logo abaixo.
   */
  let management: ManagementData | null = null;
  let personal: PersonalProjection | null = null;

  if (permissions.readAll || permissions.readOwn) {
    // B22: agenda do período, preços e consultas-já-lançadas são independentes
    // entre si — em paralelo (cada round-trip ao Neon custa ~200ms; ver BUGS.md).
    const [appts, pricingRows, inLedger] = await Promise.all([
      db.appointment.findMany({
        where: {
          startsAt: { gte: de, lte: ate },
          ...(isProfessionalOnly ? { doctorId: ctx.userId } : {}),
        },
        select: {
          id: true,
          startsAt: true,
          type: true,
          status: true,
          doctorId: true,
        },
      }),
      db.clinicPricing.findMany(),
      // Consultas que JÁ viraram lançamento: excluídas para não contar 2x.
      db.financeTransaction.findMany({
        where: { appointmentId: { not: null }, type: "RECEITA" },
        select: { appointmentId: true },
      }),
    ]);
    const priceByType: Record<string, number> = {};
    for (const p of pricingRows) priceByType[p.apptType] = p.priceCents;

    const revenue = projectRevenue({
      appointments: appts.map((a) => ({
        id: a.id,
        startsAt: a.startsAt,
        type: a.type,
        status: a.status,
        doctorId: a.doctorId,
      })),
      priceByType,
      ledgerAppointmentIds: inLedger
        .map((t) => t.appointmentId)
        .filter((v): v is string => !!v),
    });

    const rules = await db.payoutRule.findMany({ where: { active: true } });
    const rulesByDoctor: Record<string, PayoutRuleSpec> = {};
    for (const r of rules) {
      rulesByDoctor[r.professionalId] = {
        mode: r.mode,
        percentBps: r.percentBps,
        fixedCents: r.fixedCents,
        base: r.base,
      };
    }
    const countByDoctor: Record<string, number> = {};
    for (const a of appts) {
      countByDoctor[a.doctorId] = (countByDoctor[a.doctorId] ?? 0) + 1;
    }
    const payout = projectPayout({
      byDoctorCents: revenue.byDoctorCents,
      rulesByDoctor,
      countByDoctor,
    });

    if (isProfessionalOnly) {
      // Só o que é dele: nada de custo fixo, ponto de equilíbrio ou resultado.
      personal = {
        projectedRevenueCents: revenue.byDoctorCents[ctx.userId] ?? 0,
        projectedPayoutCents: payout.byDoctorCents[ctx.userId] ?? 0,
        countedAppointments: revenue.countedAppointments,
      };
    }

    if (permissions.readAll) {
      // B22: custo fixo (recorrentes do período) e o mês anterior (variação) são
      // independentes — em paralelo.
      const deP = toZonedParts(de);
      const prevMonth = zonedMonthRange(deP.year, deP.month - 1);
      const [recurring, prev] = await Promise.all([
        // Custo fixo = despesas recorrentes previstas no período.
        db.financeTransaction.findMany({
          where: { type: "DESPESA", recurring: true, dueDate: { gte: de, lte: ate } },
          select: { amountCents: true },
        }),
        // Mês anterior (fuso da clínica), para a variação.
        db.financeTransaction.findMany({
          where: { status: "REALIZADO", paidAt: { gte: prevMonth.start, lte: prevMonth.end } },
          select: { type: true, amountCents: true },
        }),
      ]);
      const fixedCostCents = recurring.reduce((s, r) => s + r.amountCents, 0);

      const realizedRevenues = transactions
        .filter((t) => t.type === "RECEITA" && t.status === "REALIZADO")
        .map((t) => t.amountCents);
      const ticket = computeAverageTicket(realizedRevenues);

      const aging = computeAging(
        transactions
          .filter((t) => t.type === "RECEITA" && t.status === "PREVISTO")
          .map((t) => ({ id: t.id, dueDate: t.dueDate, amountCents: t.amountCents })),
        now,
      );

      const breakEven = computeBreakEven({
        fixedCostCents,
        averageTicketCents: ticket.averageCents,
        consultationsDone: realizedRevenues.length,
        payoutCents: payout.totalCents,
        realizedRevenueCents: ticket.totalCents,
      });

      const prevRevenue = prev
        .filter((t) => t.type === "RECEITA")
        .reduce((s, t) => s + t.amountCents, 0);
      const prevExpense = prev
        .filter((t) => t.type === "DESPESA")
        .reduce((s, t) => s + t.amountCents, 0);
      const curRevenue = realizedRevenues.reduce((s, v) => s + v, 0);
      const curExpense = transactions
        .filter((t) => t.type === "DESPESA" && t.status === "REALIZADO")
        .reduce((s, t) => s + t.amountCents, 0);

      const projectedExpenseCents = transactions
        .filter((t) => t.type === "DESPESA" && t.status === "PREVISTO")
        .reduce((s, t) => s + t.amountCents, 0);

      const closing = projectClosing({
        currentBalanceCents: accounts
          .filter((a) => !a.archived)
          .reduce((s, a) => s + a.balanceCents, 0),
        projectedRevenueCents: revenue.projectedCents,
        projectedExpenseCents,
        projectedPayoutCents: payout.totalCents,
        // Imposto: percentual configurável, padrão ZERO. Regra tributária
        // varia por cliente e o produto nunca calcula sozinho.
        taxBps: 0,
      });

      const revVar = computeVariation(curRevenue, prevRevenue);
      const expVar = computeVariation(curExpense, prevExpense);

      management = {
        referenceISO: now.toISOString(),
        projectedRevenueCents: revenue.projectedCents,
        projectedExpenseCents,
        projectedPayoutCents: payout.totalCents,
        projectedClosingCents: closing.projectedClosingCents,
        estimatedTaxCents: closing.estimatedTaxCents,
        withoutPriceCount: revenue.withoutPriceCount,
        noShowCount: revenue.noShowCount,
        fixedCostCents,
        breakEven: {
          needed: breakEven.consultationsNeeded,
          done: breakEven.consultationsDone,
          remaining: breakEven.remaining,
          covered: breakEven.covered,
        },
        averageTicketCents: ticket.averageCents,
        aging: (Object.keys(aging.buckets) as (keyof typeof aging.buckets)[]).map(
          (k) => ({
            bucket: k,
            label: AGING_LABEL[k],
            count: aging.buckets[k].count,
            totalCents: aging.buckets[k].totalCents,
          }),
        ),
        agingOverdueCents: aging.overdueCents,
        variation: {
          revenue: { deltaCents: revVar.deltaCents, percent: revVar.percent },
          expense: { deltaCents: expVar.deltaCents, percent: expVar.percent },
        },
      };
    }
  }

  return (
    <div className="relative flex flex-col gap-6">
      <PageBackdrop />
      <Reveal>
        <PageHeader
          title="Financeiro"
          description={
            isProfessionalOnly
              ? "Suas receitas e seus repasses."
              : isReceptionOnly
                ? "Lance e baixe os recebimentos da clínica."
                : "Fluxo de caixa, contas a receber e a pagar, repasses. Recibos simples, não substituem NFS-e."
          }
        />
      </Reveal>
      <Reveal index={1}>
        {/* useSearchParams no client exige Suspense. */}
        <Suspense fallback={null}>
          <FinanceTabs
            rows={rows}
            accounts={accounts}
            categories={categories}
            professionals={professionals}
            overview={overview}
            management={management}
            personal={personal}
            permissions={permissions}
            currentUserId={ctx.userId}
            periodo={{
              // Data civil da clínica (B9): toISOString() daria o dia em UTC —
              // errado para o `ate` (fim do mês vira dia 1 do mês seguinte).
              deISO: toZonedParts(de).date,
              ateISO: toZonedParts(ate).date,
            }}
            ledger={{
              page: ledgerPage.page,
              totalPages: ledgerPage.totalPages,
              total,
            }}
          />
        </Suspense>
      </Reveal>
    </div>
  );
}
