import { redirect } from "next/navigation";
import { can, parseMemberRoles, type ApptType } from "@repo/contracts";
import { prisma, withTenant } from "@repo/db";
import { requireAppContext } from "@/lib/app-context";
import { ensureFinanceDefaults } from "@/lib/finance";
import { tenantDb } from "@/lib/tenant";
import { PageHeader } from "@/components/dashboard/page-header";
import { FinanceSettings } from "@/components/financeiro/finance-settings";

export const dynamic = "force-dynamic";
export const metadata = { title: "Financeiro · Ajustes" };

/**
 * Ajustes → Financeiro (Épico 12): contas, categorias, regras de repasse,
 * taxas de cartão e preços por tipo de consulta (v1). Só gestão
 * (financeiro.manage_settings).
 */
export default async function AjustesFinanceiroPage() {
  const ctx = await requireAppContext();
  if (!can(ctx.memberRole, "financeiro", "manage_settings")) redirect("/ajustes");

  await withTenant(ctx.tenantId, (tx) => ensureFinanceDefaults(tx, ctx.tenantId));

  const db = await tenantDb();
  const [accounts, categories, rules, pricing, members] = await Promise.all([
    db.financeAccount.findMany({ orderBy: { createdAt: "asc" } }),
    db.financeCategory.findMany({
      where: { archived: false },
      orderBy: [{ type: "asc" }, { name: "asc" }],
    }),
    db.payoutRule.findMany({ orderBy: { createdAt: "asc" } }),
    db.clinicPricing.findMany(),
    prisma.member.findMany({
      where: { organizationId: ctx.tenantId },
      select: { userId: true, role: true },
    }),
  ]);

  const professionalIds = members
    .filter((m) => parseMemberRoles(m.role).includes("MEDICO"))
    .map((m) => m.userId);
  const professionals = await prisma.user.findMany({
    where: { id: { in: professionalIds } },
    select: { id: true, name: true },
  });

  const initialPricing: Partial<Record<ApptType, number>> = {};
  for (const p of pricing) initialPricing[p.apptType] = p.priceCents;

  return (
    <div className="flex max-w-4xl flex-col gap-6">
      <PageHeader
        breadcrumbs={[{ label: "Ajustes", href: "/ajustes" }, { label: "Financeiro" }]}
        title="Financeiro"
        description="Contas, categorias, regras de repasse e preços por tipo de consulta."
      />
      <FinanceSettings
      accounts={accounts.map((a) => ({
        id: a.id,
        name: a.name,
        kind: a.kind,
        cardFeeBps: a.cardFeeBps,
        archived: a.archived,
        initialCents: a.initialCents,
        balanceCents: 0, // saldo é exibido no /financeiro; aqui é só config
      }))}
      categories={categories.map((c) => ({
        id: c.id,
        name: c.name,
        type: c.type,
        system: c.system,
        archived: c.archived,
      }))}
      rules={rules.map((r) => ({
        id: r.id,
        professionalId: r.professionalId,
        professionalName:
          professionals.find((p) => p.id === r.professionalId)?.name ?? "(sem nome)",
        mode: r.mode,
        percentBps: r.percentBps,
        fixedCents: r.fixedCents,
        base: r.base,
        active: r.active,
      }))}
      professionals={professionals}
      initialPricing={initialPricing}
    />
    </div>
  );
}
