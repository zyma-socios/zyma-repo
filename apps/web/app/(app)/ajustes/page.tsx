import Link from "next/link";
import {
  ChevronRight,
  ClipboardList,
  CreditCard,
  LayoutTemplate,
  UserRound,
  Users,
  Wallet,
} from "lucide-react";
import { PLANS, SUBSCRIPTION_STATUS_LABEL, can } from "@repo/contracts";
import { prisma } from "@repo/db";
import { Card } from "@repo/ui/card";
import { requireAppContext } from "@/lib/app-context";
import { getSubscription } from "@/lib/billing";
import { formatClinicDayMonth } from "@/lib/date-format";
import { tenantDb } from "@/lib/tenant";
import { PageBackdrop } from "@/components/dashboard/page-backdrop";
import { PageHeader } from "@/components/dashboard/page-header";
import { Reveal } from "@/components/dashboard/reveal";

export const dynamic = "force-dynamic";
export const metadata = { title: "Ajustes" };

/**
 * Hub de Ajustes — cada card gateado pelo SEU papel, não a página inteira.
 *
 * Era ADMIN-only com `redirect`, mas isso escondia "Meu perfil" (que é de
 * todos) e "Prontuário" (que é do médico) de quem não é admin — os dois viviam
 * aqui e não apareciam para ninguém fora da gestão. Agora todo papel abre o
 * hub e vê só o que pode acessar; como "Meu perfil" é universal, a página nunca
 * fica vazia, então não há mais redirect.
 *
 * O gate de cada área continua na PRÓPRIA área (a página de Usuários checa
 * `team:read`, a de Prontuário checa `prontuario:create`); aqui é só o que o
 * hub OFERECE, e ele não oferece o que a pessoa não alcança.
 */
export default async function AjustesPage() {
  const ctx = await requireAppContext();

  const db = await tenantDb();

  const podeEquipe = can(ctx.memberRole, "team", "read");
  const podeCobranca = can(ctx.memberRole, "billing", "manage");
  const podeFinanceiro = can(ctx.memberRole, "financeiro", "manage_settings");
  const podeAtender = can(ctx.memberRole, "prontuario", "create");

  // Estado vivo de cada área (Épico 16, Bloco 4.1) — só busca o que o papel vê.
  const [
    members,
    pendingInvites,
    subscription,
    accounts,
    categories,
    anamneseTemplates,
    noteTemplates,
  ] = await Promise.all([
    podeEquipe
      ? prisma.member.count({ where: { organizationId: ctx.tenantId } })
      : Promise.resolve(0),
    podeEquipe
      ? prisma.invitation.count({
          where: { organizationId: ctx.tenantId, status: "pending" },
        })
      : Promise.resolve(0),
    podeCobranca ? getSubscription(ctx.tenantId) : Promise.resolve(null),
    podeFinanceiro
      ? db.financeAccount.count({ where: { archived: false } })
      : Promise.resolve(0),
    podeFinanceiro
      ? db.financeCategory.count({ where: { archived: false } })
      : Promise.resolve(0),
    podeAtender ? db.anamneseTemplate.count() : Promise.resolve(0),
    podeAtender ? db.prontuarioTemplate.count() : Promise.resolve(0),
  ]);

  const plural = (n: number, singular: string, plural_: string) =>
    `${n} ${n === 1 ? singular : plural_}`;

  const planName = subscription?.plan ? PLANS[subscription.plan].name : null;
  const cobrancaState = subscription
    ? [
        planName ? `Plano ${planName}` : "Plano não definido",
        SUBSCRIPTION_STATUS_LABEL[subscription.status],
        subscription.currentPeriodEnd
          ? `até ${formatClinicDayMonth(subscription.currentPeriodEnd)}`
          : null,
      ]
        .filter(Boolean)
        .join(" · ")
    : "Nenhuma assinatura ativa";

  const items = [
    {
      // Primeiro de propósito: é o único que não é da clínica, e o único que
      // TODO papel enxerga — por isso o hub nunca fica vazio.
      href: "/ajustes/perfil",
      icon: UserRound,
      title: "Meu perfil",
      description: "Seu nome, e-mail de acesso, senha e aparência.",
      state: ctx.userEmail,
    },
    ...(podeEquipe
      ? [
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
        ]
      : []),
    ...(podeCobranca
      ? [
          {
            href: "/ajustes/cobranca",
            icon: CreditCard,
            title: "Cobrança",
            description: "Plano, status da assinatura e portal de pagamento.",
            state: cobrancaState,
          },
        ]
      : []),
    ...(podeFinanceiro
      ? [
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
        ]
      : []),
    /*
     * Prontuário (Épico 30) — só para quem ATENDE.
     *
     * Anamnese é roteiro clínico: quem monta é quem usa. O médico chega aqui
     * pela sidebar (o grupo Ajustes agora aparece para ele) ou pelo link dentro
     * do diálogo de anamnese. A rota é gateada por `prontuario:create`.
     */
    ...(podeAtender
      ? [
          {
            href: "/ajustes/prontuario",
            icon: ClipboardList,
            title: "Prontuário",
            description: "Roteiros de anamnese dirigida usados durante o encontro.",
            state: plural(anamneseTemplates, "modelo", "modelos"),
          },
        ]
      : []),
    // Modelos de nota (B26) — a FORMA da nota aprovada (seções SOAP), distinta
    // do roteiro de anamnese acima. Mesmo gate: quem atende configura.
    ...(podeAtender
      ? [
          {
            href: "/ajustes/modelos-nota",
            icon: LayoutTemplate,
            title: "Modelos de nota",
            description: "Como o prontuário aprovado é organizado em seções (SOAP e variações).",
            state: plural(noteTemplates, "modelo", "modelos"),
          },
        ]
      : []),
  ];

  return (
    <div className="relative flex flex-col gap-6">
      <PageBackdrop />
      <Reveal>
        <PageHeader
          title="Ajustes"
          description="Sua conta e as áreas que você pode configurar."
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
