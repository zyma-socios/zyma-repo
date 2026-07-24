import { redirect } from "next/navigation";
import { can } from "@repo/contracts";
import { stockBalance } from "@repo/core";
import { requireAppContext } from "@/lib/app-context";
import { tenantDb } from "@/lib/tenant";
import { PageBackdrop } from "@/components/dashboard/page-backdrop";
import { PageHeader } from "@/components/dashboard/page-header";
import { Reveal } from "@/components/dashboard/reveal";
import { EstoqueClient } from "@/components/estoque/estoque-client";

export const dynamic = "force-dynamic";
export const metadata = { title: "Estoque" };

/**
 * Estoque de insumos (Épico 31, Fase 1).
 *
 * RBAC no SERVIDOR: `financeiro:manage_expenses`. Saldo e custo de insumo são
 * informação de gestão, e esconder o link do menu não é controle de acesso —
 * foi esse o padrão dos dois achados críticos do Épico 14.
 */
export default async function EstoquePage() {
  const ctx = await requireAppContext();
  if (!can(ctx.memberRole, "financeiro", "manage_expenses")) redirect("/");

  const db = await tenantDb();

  /*
   * SALDO DERIVADO: uma consulta agrupada sobre os movimentos, não uma coluna.
   *
   * `groupBy` por (insumoId, kind) devolve as somas de entrada e saída de todos
   * os insumos de uma vez — sem N+1 e sem guardar número nenhum.
   */
  const [insumos, somas, categories] = await Promise.all([
    db.insumo.findMany({ orderBy: [{ archived: "asc" }, { name: "asc" }] }),
    db.stockMovement.groupBy({
      by: ["insumoId", "kind"],
      _sum: { quantity: true },
    }),
    db.financeCategory.findMany({
      where: { type: "DESPESA", archived: false },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
  ]);

  const porInsumo = new Map<string, { kind: "ENTRADA" | "SAIDA"; quantity: number }[]>();
  for (const s of somas) {
    const lista = porInsumo.get(s.insumoId) ?? [];
    lista.push({ kind: s.kind, quantity: s._sum.quantity ?? 0 });
    porInsumo.set(s.insumoId, lista);
  }

  const rows = insumos.map((i) => ({
    id: i.id,
    name: i.name,
    unit: i.unit,
    unitCostCents: i.unitCostCents,
    minQuantity: i.minQuantity,
    categoryId: i.categoryId,
    archived: i.archived,
    // A MESMA função pura que a action usa antes de gravar.
    balance: stockBalance(porInsumo.get(i.id) ?? []),
  }));

  return (
    <div className="relative flex flex-col gap-6">
      <PageBackdrop />
      <Reveal>
        <PageHeader
          title="Estoque"
          description="Insumos do consultório. O saldo vem das entradas e baixas — a baixa leva o custo para o financeiro."
        />
      </Reveal>
      <Reveal index={1}>
        <EstoqueClient insumos={rows} categories={categories} />
      </Reveal>
    </div>
  );
}
