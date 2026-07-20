import Link from "next/link";
import { redirect } from "next/navigation";
import { ChevronRight, CreditCard, Settings, Users, Wallet } from "lucide-react";
import { can } from "@repo/contracts";
import { requireAppContext } from "@/lib/app-context";
import { Card, CardDescription, CardHeader, CardTitle } from "@repo/ui/card";
import { EmptyState } from "@/components/dashboard/empty-state";
import { PageHeader } from "@/components/dashboard/page-header";

export const dynamic = "force-dynamic";
export const metadata = { title: "Ajustes" };

/** Ajustes é só para ADMIN — checagem no server, não só na UI (handoff §11). */
export default async function AjustesPage() {
  const ctx = await requireAppContext();
  if (!can(ctx.memberRole, "team", "read")) redirect("/");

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
    {
      href: "/ajustes/financeiro",
      icon: Wallet,
      title: "Financeiro",
      description: "Contas, categorias, repasses e preços por tipo de consulta",
    },
  ];

  return (
    <>
      <PageHeader title="Ajustes" className="mb-6" />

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
      </div>

      <EmptyState
        icon={<Settings strokeWidth={1.5} />}
        title="Mais ajustes em construção"
        description="Dados da clínica chegam na próxima leva. As colunas do kanban você já gerencia em Pacientes."
      />
    </>
  );
}
