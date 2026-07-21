import Link from "next/link";
import { redirect } from "next/navigation";
import { ChevronRight, CreditCard, UserRound, Users, Wallet } from "lucide-react";
import { PLANS, SUBSCRIPTION_STATUS_LABEL, can } from "@repo/contracts";
import { prisma } from "@repo/db";
import { Card } from "@repo/ui/card";
import { requireAppContext } from "@/lib/app-context";
import { getSubscription } from "@/lib/billing";
import { tenantDb } from "@/lib/tenant";
import { PageBackdrop } from "@/components/dashboard/page-backdrop";
import { PageHeader } from "@/components/dashboard/page-header";
import { Reveal } from "@/components/dashboard/reveal";

export const dynamic = "force-dynamic";
export const metadata = { title: "Ajustes" };

/** Ajustes é só para ADMIN — checagem no server, não só na UI (handoff §11). */
export default async function AjustesPage() {
  const ctx = await requireAppContext();
  if (!can(ctx.memberRole, "team", "read")) redirect("/");

  const db = await tenantDb();
  // Estado vivo de cada área (Épico 16, Bloco 4.1): três cards com só o nome
  // liam como "faltam cards". Mostrando o estado atual, o menu vira painel e
  // a pessoa já sabe se precisa entrar.
  const [members, pendingInvites, subscription, accounts, categories] =
    await Promise.all([
      prisma.member.count({ where: { organizationId: ctx.tenantId } }),
      prisma.invitation.count({
        where: { organizationId: ctx.tenantId, status: "pending" },
      }),
      getSubscription(ctx.tenantId),
      db.financeAccount.count({ where: { archived: false } }),
      db.financeCategory.count({ where: { archived: false } }),
    ]);

  const plural = (n: number, singular: string, plural_: string) =>
    `${n} ${n === 1 ? singular : plural_}`;

  const planName = subscription?.plan ? PLANS[subscription.plan].name : null;
  const cobrancaState = subscription
    ? [
        planName ? `Plano ${planName}` : "Plano não definido",
        SUBSCRIPTION_STATUS_LABEL[subscription.status],
        subscription.currentPeriodEnd
          ? `até ${subscription.currentPeriodEnd.toLocaleDateString("pt-BR", {
              day: "2-digit",
              month: "long",
            })}`
          : null,
      ]
        .filter(Boolean)
        .join(" · ")
    : "Nenhuma assinatura ativa";

  const items = [
    {
      // Primeiro item de propósito: é o único que não é da clínica, e é o que
      // faltava por completo até o Épico 20.
      href: "/ajustes/perfil",
      icon: UserRound,
      title: "Meu perfil",
      description: "Seu nome, e-mail de acesso, senha e aparência.",
      state: ctx.userEmail,
    },
    {
      href: "/ajustes/usuarios",
      icon: Users,
      title: "Usuários",
      description: "Equipe da clínica: convites, papéis e remoção.",
      state: [
        plural(members, "membro", "membros"),
        pendingInvites > 0
          ? plural(pendingInvites, "convite pendente", "convites pendentes")
          : null,
      ]
        .filter(Boolean)
        .join(" · "),
    },
    {
      href: "/ajustes/cobranca",
      icon: CreditCard,
      title: "Cobrança",
      description: "Plano, status da assinatura e portal de pagamento.",
      state: cobrancaState,
    },
    {
      href: "/ajustes/financeiro",
      icon: Wallet,
      title: "Financeiro",
      description: "Contas, categorias, repasses e preços por tipo de consulta.",
      state: [
        plural(accounts, "conta", "contas"),
        plural(categories, "categoria", "categorias"),
      ].join(" · "),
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
        {/* Lista de configuração (não grade de cards): cada linha traz o estado
            atual, então dá para decidir sem entrar. */}
        <Card className="max-w-3xl divide-y divide-border p-0">
          {items.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="group flex min-h-11 items-center gap-4 p-6 transition-colors first:rounded-t-lg last:rounded-b-lg hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
            >
              <item.icon
                aria-hidden
                className="size-5 shrink-0 text-primary"
                strokeWidth={1.5}
              />
              <span className="min-w-0 flex-1">
                <span className="block text-h3 text-text">{item.title}</span>
                <span className="mt-0.5 block text-small text-text-2">
                  {item.description}
                </span>
                <span className="mt-1 block text-label text-muted">{item.state}</span>
              </span>
              <ChevronRight
                aria-hidden
                className="size-4 shrink-0 text-muted transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none"
                strokeWidth={1.5}
              />
            </Link>
          ))}
        </Card>
      </Reveal>
    </div>
  );
}
