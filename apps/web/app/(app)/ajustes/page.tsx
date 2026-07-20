import Link from "next/link";
import { redirect } from "next/navigation";
import { ChevronRight, CreditCard, Settings, Users } from "lucide-react";
import { can, type ApptType } from "@repo/contracts";
import { requireAppContext } from "@/lib/app-context";
import { tenantDb } from "@/lib/tenant";
import { Card, CardDescription, CardHeader, CardTitle } from "@repo/ui/card";
import { EmptyState } from "@/components/dashboard/empty-state";
import { PricingCard } from "@/components/ajustes/pricing-card";

export const dynamic = "force-dynamic";

/** Ajustes é só para ADMIN — checagem no server, não só na UI (handoff §11). */
export default async function AjustesPage() {
  const ctx = await requireAppContext();
  if (!can(ctx.memberRole, "team", "read")) redirect("/");

  const db = await tenantDb();
  const pricing = await db.clinicPricing.findMany();
  const initialPricing: Partial<Record<ApptType, number>> = {};
  for (const p of pricing) initialPricing[p.apptType] = p.priceCents;

  const cards = [
    {
      href: "/ajustes/usuarios",
      icon: Users,
      title: "Usuários",
      description: "Equipe da clínica: convites, papéis e remoção",
    },
    {
      href: "/ajustes/cobranca",
      icon: CreditCard,
      title: "Cobrança",
      description: "Plano, status da assinatura e portal de pagamento",
    },
  ];

  return (
    <>
      <h1 className="mb-6 text-3xl font-bold">Ajustes</h1>

      <div className="mb-6 flex max-w-3xl flex-col gap-4">
        {cards.map((card) => (
          <Link
            key={card.href}
            href={card.href}
            className="block rounded-lg focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
          >
            <Card className="cursor-pointer transition-colors hover:border-primary/40">
              <CardHeader>
                <div className="flex items-center gap-3">
                  <card.icon className="size-5 text-primary" strokeWidth={1.5} />
                  <div className="flex-1">
                    <CardTitle>{card.title}</CardTitle>
                    <CardDescription>{card.description}</CardDescription>
                  </div>
                  <ChevronRight className="size-4 text-muted" strokeWidth={1.5} />
                </div>
              </CardHeader>
            </Card>
          </Link>
        ))}
        <PricingCard initial={initialPricing} />
      </div>

      <EmptyState
        icon={<Settings strokeWidth={1.5} />}
        title="Mais ajustes em construção"
        description="Dados da clínica chegam na próxima leva. As colunas do kanban você já gerencia em Pacientes."
      />
    </>
  );
}
