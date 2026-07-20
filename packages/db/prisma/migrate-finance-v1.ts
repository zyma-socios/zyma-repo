/**
 * Migração Financeiro v1 → v2 (Épico 12): converte cada AppointmentPayment em
 * FinanceTransaction no ledger, criando a conta default "Caixa" e as
 * categorias seed (system: true) por clínica.
 *
 * Mapeamento (§5.2):
 *   PAGO     → RECEITA REALIZADO (paidAt/method preservados, conta Caixa)
 *   PENDENTE → RECEITA PREVISTO  (dueDate = data da consulta)
 *   ISENTO   → RECEITA REALIZADO valor 0 com nota "Isento (migrado do v1)"
 *
 * Idempotente: pula consultas que JÁ têm transação no ledger (appointmentId).
 * AppointmentPayment fica intacto (deprecado sem drop nesta onda).
 *
 * Uso (na raiz do repo):
 *   pnpm --filter @repo/db exec tsx prisma/migrate-finance-v1.ts           # dry-run (default)
 *   pnpm --filter @repo/db exec tsx prisma/migrate-finance-v1.ts --apply   # executa
 */
import { prisma, withTenant } from "../src/index";

const APPLY = process.argv.includes("--apply");

const SEED_CATEGORIES: { type: "RECEITA" | "DESPESA"; names: string[] }[] = [
  { type: "RECEITA", names: ["Consultas", "Procedimentos", "Outras receitas"] },
  {
    type: "DESPESA",
    names: [
      "Aluguel",
      "Pessoal",
      "Insumos",
      "Repasse",
      "Impostos",
      "Taxas de cartão",
      "Outras despesas",
    ],
  },
];

interface TenantReport {
  tenantId: string;
  clinic: string;
  payments: number;
  pago: number;
  pendente: number;
  isento: number;
  alreadyMigrated: number;
  toCreate: number;
  created: number;
  accountCreated: boolean;
  categoriesCreated: number;
}

async function migrateTenant(tenantId: string, clinic: string): Promise<TenantReport> {
  return withTenant(tenantId, async (tx) => {
    const payments = await tx.appointmentPayment.findMany({
      include: {
        appointment: {
          select: {
            id: true,
            startsAt: true,
            doctorId: true,
            patientId: true,
            patient: { select: { name: true } },
          },
        },
      },
      orderBy: { createdAt: "asc" },
    });

    const existing = await tx.financeTransaction.findMany({
      where: { appointmentId: { not: null } },
      select: { appointmentId: true },
    });
    const migratedIds = new Set(existing.map((t) => t.appointmentId));

    const report: TenantReport = {
      tenantId,
      clinic,
      payments: payments.length,
      pago: payments.filter((p) => p.status === "PAGO").length,
      pendente: payments.filter((p) => p.status === "PENDENTE").length,
      isento: payments.filter((p) => p.status === "ISENTO").length,
      alreadyMigrated: 0,
      toCreate: 0,
      created: 0,
      accountCreated: false,
      categoriesCreated: 0,
    };

    const pending = payments.filter((p) => {
      if (migratedIds.has(p.appointmentId)) {
        report.alreadyMigrated += 1;
        return false;
      }
      return true;
    });
    report.toCreate = pending.length;

    // Contas/categorias: só conta o que FALTA (e cria no --apply).
    const hasAccount = await tx.financeAccount.findFirst({ select: { id: true } });
    const existingCategories = await tx.financeCategory.findMany({
      select: { name: true, type: true },
    });
    const hasCategory = (type: string, name: string) =>
      existingCategories.some((c) => c.type === type && c.name === name);
    const missingCategories = SEED_CATEGORIES.flatMap(({ type, names }) =>
      names.filter((name) => !hasCategory(type, name)).map((name) => ({ type, name })),
    );
    report.accountCreated = !hasAccount;
    report.categoriesCreated = missingCategories.length;

    if (!APPLY) return report;

    let accountId = hasAccount?.id;
    if (!accountId) {
      const account = await tx.financeAccount.create({
        data: { tenantId, name: "Caixa", kind: "CAIXA" },
      });
      accountId = account.id;
    }
    if (missingCategories.length > 0) {
      await tx.financeCategory.createMany({
        data: missingCategories.map(({ type, name }) => ({
          tenantId,
          type,
          name,
          system: true,
        })),
        skipDuplicates: true,
      });
    }
    const consultas = await tx.financeCategory.findFirst({
      where: { type: "RECEITA", name: "Consultas" },
      select: { id: true },
    });

    for (const p of pending) {
      const isento = p.status === "ISENTO";
      const pago = p.status === "PAGO";
      await tx.financeTransaction.create({
        data: {
          tenantId,
          type: "RECEITA",
          status: pago || isento ? "REALIZADO" : "PREVISTO",
          description: `Consulta: ${p.appointment.patient.name}`,
          amountCents: isento ? 0 : p.priceCents,
          feeCents: 0,
          method: pago ? p.method : null,
          accountId: pago ? accountId : null,
          categoryId: consultas?.id ?? null,
          competenceAt: p.appointment.startsAt,
          dueDate: p.appointment.startsAt,
          paidAt: pago ? (p.paidAt ?? p.appointment.startsAt) : isento ? (p.updatedAt ?? p.appointment.startsAt) : null,
          appointmentId: p.appointmentId,
          professionalId: p.appointment.doctorId,
          patientId: p.appointment.patientId,
          receiptPdfKey: p.receiptPdfKey,
          notes: isento
            ? [p.notes, "Isento (migrado do v1)"].filter(Boolean).join(" | ")
            : p.notes,
          createdAt: p.createdAt,
        },
      });
      report.created += 1;
    }

    await tx.auditLog.create({
      data: {
        tenantId,
        action: "finance.migrated_v1",
        metadata: {
          payments: report.payments,
          created: report.created,
          alreadyMigrated: report.alreadyMigrated,
        },
      },
    });

    return report;
  });
}

async function main() {
  console.info(
    APPLY
      ? "Migração financeiro v1 → ledger v2: APLICANDO..."
      : "Migração financeiro v1 → ledger v2: DRY-RUN (use --apply para executar).",
  );

  // Tenants = organizações com pelo menos um AppointmentPayment (leitura sem
  // RLS via groupBy no client base; a escrita roda sob withTenant).
  const grouped = await prisma.appointmentPayment.groupBy({
    by: ["tenantId"],
    _count: { _all: true },
  });
  const orgs = await prisma.organization.findMany({
    where: { id: { in: grouped.map((g) => g.tenantId) } },
    select: { id: true, name: true },
  });
  const nameOf = new Map(orgs.map((o) => [o.id, o.name]));

  const reports: TenantReport[] = [];
  for (const g of grouped) {
    reports.push(await migrateTenant(g.tenantId, nameOf.get(g.tenantId) ?? g.tenantId));
  }

  console.info("");
  console.info("Clínica | payments | pago/pend/isento | já migrados | a criar | criados | conta nova | categorias novas");
  for (const r of reports) {
    console.info(
      `${r.clinic} | ${r.payments} | ${r.pago}/${r.pendente}/${r.isento} | ${r.alreadyMigrated} | ${r.toCreate} | ${APPLY ? r.created : "(dry-run)"} | ${r.accountCreated ? "sim" : "não"} | ${r.categoriesCreated}`,
    );
  }

  const totals = reports.reduce(
    (acc, r) => ({
      payments: acc.payments + r.payments,
      toCreate: acc.toCreate + r.toCreate,
      created: acc.created + r.created,
      alreadyMigrated: acc.alreadyMigrated + r.alreadyMigrated,
    }),
    { payments: 0, toCreate: 0, created: 0, alreadyMigrated: 0 },
  );
  console.info("");
  console.info(
    `TOTAL: ${reports.length} clínica(s), ${totals.payments} payment(s), ${totals.alreadyMigrated} já no ledger, ${totals.toCreate} a criar${APPLY ? `, ${totals.created} criado(s)` : ""}.`,
  );
  if (APPLY && totals.created !== totals.toCreate) {
    throw new Error(
      `Contagem divergente: esperava criar ${totals.toCreate}, criou ${totals.created}.`,
    );
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
