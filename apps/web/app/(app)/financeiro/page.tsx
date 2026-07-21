import { Suspense } from "react";
import { redirect } from "next/navigation";
import { endOfMonth, startOfMonth } from "date-fns";
import { FinanceFilterV2Schema, can, parseMemberRoles } from "@repo/contracts";
import { aggregateDaily, aggregateMonthly, type LedgerEntry } from "@repo/core";
import { prisma, withTenant } from "@repo/db";
import { requireAppContext } from "@/lib/app-context";
import { ensureFinanceDefaults } from "@/lib/finance";
import { tenantDb } from "@/lib/tenant";
import { PageBackdrop } from "@/components/dashboard/page-backdrop";
import { PageHeader } from "@/components/dashboard/page-header";
import { Reveal } from "@/components/dashboard/reveal";
import { FinanceTabs } from "@/components/financeiro/finance-tabs";
import type {
  AccountOption,
  CategoryOption,
  FinanceTxRow,
  OverviewData,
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

  const params = FinanceFilterV2Schema.safeParse(await searchParams);
  const filter = params.success ? params.data : {};
  const now = new Date();
  const de = filter.de ? new Date(`${filter.de}T00:00:00`) : startOfMonth(now);
  const ate = filter.ate ? new Date(`${filter.ate}T23:59:59.999`) : endOfMonth(now);

  const db = await tenantDb();

  const transactions = await db.financeTransaction.findMany({
    where: {
      OR: [{ dueDate: { gte: de, lte: ate } }, { paidAt: { gte: de, lte: ate } }],
      ...(isProfessionalOnly ? { professionalId: ctx.userId } : {}),
      ...(isReceptionOnly ? { type: "RECEITA" as const } : {}),
      ...(filter.conta ? { accountId: filter.conta } : {}),
      ...(filter.categoria ? { categoryId: filter.categoria } : {}),
      ...(filter.situacao ? { status: filter.situacao } : {}),
      ...(permissions.readAll && filter.profissional
        ? { professionalId: filter.profissional }
        : {}),
    },
    include: {
      account: { select: { name: true } },
      category: { select: { name: true } },
    },
    orderBy: [{ dueDate: "desc" }, { createdAt: "desc" }],
    take: 1000,
  });

  // Nomes (auth/domínio) — lookup manual: o ledger guarda ids sem FK.
  const professionalIds = [
    ...new Set(transactions.map((t) => t.professionalId).filter((v): v is string => !!v)),
  ];
  const patientIds = [
    ...new Set(transactions.map((t) => t.patientId).filter((v): v is string => !!v)),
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

  const rows: FinanceTxRow[] = transactions.map((t) => ({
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

  // Contas com saldo derivado (inicial + realizado por conta).
  const accountRows = await db.financeAccount.findMany({
    orderBy: { createdAt: "asc" },
  });
  // Saldo por conta é AGREGADO DA CLÍNICA INTEIRA (ignora o filtro por papel
  // aplicado às transações acima). A matriz diz "SECRETARIA sem agregados" e o
  // MEDICO é read_own — então só calculamos para quem tem readAll. Sem isto o
  // saldo ia como prop no payload RSC e o filtro era só visual na aba
  // (Épico 14, Bloco 4).
  const balanceOf = new Map<string, number>();
  if (permissions.readAll) {
    const byAccount = await db.financeTransaction.groupBy({
      by: ["accountId", "type"],
      where: { status: "REALIZADO", accountId: { not: null } },
      _sum: { amountCents: true, feeCents: true },
    });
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

  const categoryRows = await db.financeCategory.findMany({
    where: { archived: false },
    orderBy: [{ type: "asc" }, { name: "asc" }],
  });
  const categories: CategoryOption[] = categoryRows.map((c) => ({
    id: c.id,
    name: c.name,
    type: c.type,
    system: c.system,
    archived: c.archived,
  }));

  // Profissionais da clínica (papel MEDICO) para filtros e repasses.
  const members = await prisma.member.findMany({
    where: { organizationId: ctx.tenantId },
    select: { userId: true, role: true },
  });
  const professionalUserIds = members
    .filter((m) => parseMemberRoles(m.role).includes("MEDICO"))
    .map((m) => m.userId);
  const professionalUsers = await prisma.user.findMany({
    where: { id: { in: professionalUserIds } },
    select: { id: true, name: true },
  });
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

    // Saldo de abertura do período = iniciais + realizado ANTES de `de`.
    const before = await db.financeTransaction.groupBy({
      by: ["type"],
      where: { status: "REALIZADO", paidAt: { lt: de } },
      _sum: { amountCents: true, feeCents: true },
    });
    let opening = accounts.reduce((s, a) => s + a.initialCents, 0);
    for (const g of before) {
      const amount = g._sum.amountCents ?? 0;
      const fee = g._sum.feeCents ?? 0;
      opening +=
        g.type === "RECEITA" ? amount - fee : g.type === "DESPESA" ? -amount : amount;
    }

    const periodEntries = transactions.map(toEntry);
    const daily = aggregateDaily(periodEntries, de, ate, opening);

    const twelveAgo = new Date(now.getFullYear(), now.getMonth() - 11, 1);
    const monthlyRaw = await db.financeTransaction.findMany({
      where: {
        OR: [
          { status: "REALIZADO", paidAt: { gte: twelveAgo } },
          { status: "PREVISTO", dueDate: { gte: twelveAgo, lte: endOfMonth(now) } },
        ],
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
    });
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
    };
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
            permissions={permissions}
            currentUserId={ctx.userId}
            periodo={{
              deISO: de.toISOString().slice(0, 10),
              ateISO: ate.toISOString().slice(0, 10),
            }}
          />
        </Suspense>
      </Reveal>
    </div>
  );
}
