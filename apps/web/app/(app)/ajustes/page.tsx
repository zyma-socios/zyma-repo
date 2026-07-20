import { redirect } from "next/navigation";
import { CreditCard, Users, Wallet } from "lucide-react";
import { can } from "@repo/contracts";
import { requireAppContext } from "@/lib/app-context";
import { PageBackdrop } from "@/components/dashboard/page-backdrop";
import { PageHeader } from "@/components/dashboard/page-header";
import { Reveal } from "@/components/dashboard/reveal";
import { LinkCard } from "@/components/dashboard/link-card";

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
      description: "Equipe da clínica: convites, papéis e remoção.",
    },
    {
      href: "/ajustes/cobranca",
      icon: CreditCard,
      title: "Cobrança",
      description: "Plano, status da assinatura e portal de pagamento.",
    },
    {
      href: "/ajustes/financeiro",
      icon: Wallet,
      title: "Financeiro",
      description: "Contas, categorias, repasses e preços por tipo de consulta.",
    },
  ];

  return (
    <div className="relative flex flex-col gap-6">
      <PageBackdrop />
      <Reveal>
        <PageHeader
          title="Ajustes"
          description="Configurações da clínica. Escolha uma área para começar."
        />
      </Reveal>
      <Reveal index={1}>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {cards.map((card) => (
            <LinkCard key={card.href} {...card} />
          ))}
        </div>
      </Reveal>
    </div>
  );
}
