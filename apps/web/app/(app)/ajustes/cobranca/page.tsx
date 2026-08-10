import Link from "next/link";
import { redirect } from "next/navigation";
import { AlertCircle, CheckCircle2, CreditCard, Info, LifeBuoy } from "lucide-react";
import {
  PLANS,
  PLAN_IDS,
  SUBSCRIPTION_STATUS_LABEL,
  can,
  formatBRL,
  isSubscriptionActive,
  parsePlanQuery,
  type PlanId,
  type SubscriptionStatus,
} from "@repo/contracts";
import { prisma, withTenant } from "@repo/db";
import { Alert, AlertDescription, AlertTitle } from "@repo/ui/alert";
import { Badge } from "@repo/ui/badge";
import { Button } from "@repo/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@repo/ui/card";
import { requireAppContext } from "@/lib/app-context";
import {
  TRIAL_DAYS,
  billingProviders,
  countMedicoSeats,
  getSubscription,
} from "@/lib/billing";
import { getAiQuota } from "@/lib/ai-quota";
import { formatClinicDayMonth } from "@/lib/date-format";
import { getActivePlanPricingMap } from "@/lib/plan-pricing";
import { openCustomerPortal, startCheckout } from "@/lib/actions/billing";
import { getClinicExportStatus } from "@/lib/actions/clinical-export";
import { BlockedBillingActions } from "@/components/ajustes/blocked-billing-actions";
import { ClinicExportCard } from "@/components/ajustes/clinic-export-card";
import { PlanPicker } from "@/components/ajustes/plan-picker";
import { SubscriptionManager } from "@/components/ajustes/subscription-manager";
import { PageHeader } from "@/components/dashboard/page-header";

export const dynamic = "force-dynamic";
export const metadata = { title: "Cobrança" };

/** Badge do status — cor + texto, nunca só cor (DS §2.4). */
const STATUS_BADGE: Record<SubscriptionStatus, "info" | "success" | "warning" | "danger" | "neutral"> = {
  INCOMPLETE: "neutral",
  TRIALING: "info",
  ACTIVE: "success",
  PAST_DUE: "warning",
  CANCELED: "danger",
};

const ERRO_MSG: Record<string, string> = {
  checkout: "Não foi possível abrir o checkout. Tente novamente em instantes.",
  portal: "Não foi possível abrir o portal de assinatura. Tente novamente.",
  "sem-assinatura": "A clínica ainda não tem assinatura. Comece escolhendo um plano.",
  "nao-configurado": "A cobrança ainda não está configurada neste ambiente.",
  permissao: "Apenas a gestão da clínica gerencia a cobrança.",
  "plano-invalido": "Escolha um plano válido para continuar.",
  "limite-medicos":
    "A clínica tem mais profissionais de saúde do que esse plano comporta. Escolha um plano maior.",
};

/**
 * Ajustes → Cobrança (Épico 2): escolha de plano (Solo/Clínica/Pro,
 * mensal/anual), status, uso do mês (médicos e IA) e Customer Portal.
 * Único destino liberado pelo gating — por isso skipBillingGate.
 */
export default async function CobrancaPage({
  searchParams,
}: {
  searchParams: Promise<{
    checkout?: string;
    erro?: string;
    novo?: string;
    plano?: string;
    intervalo?: string;
  }>;
}) {
  /*
   * ⚠️ AS DUAS SAÍDAS SÃO OBRIGATÓRIAS AQUI, E A SEGUNDA CUSTOU UM BUG (B87).
   *
   * `skipBillingGate` já existia: sem ele a exportação morre exatamente quando é
   * indispensável — depois que a assinatura cai, e é o próprio diálogo de
   * cancelamento que manda a pessoa exportar antes de sair.
   *
   * `allowSuspendedTenant` faltava, e a consequência era um LAÇO: a clínica
   * suspensa era mandada para `/clinica-suspensa`, que oferece "Ir para a
   * exportação →" apontando para ESTA página, que a mandava de volta. A D65
   * manda manter a exportação aberta durante a suspensão — reter registro médico
   * por bloqueio comercial é risco jurídico maior que o problema que a suspensão
   * resolve — e a exceção existia nas três actions de `clinical-export.ts`, mas
   * ninguém chegava a chamá-las.
   *
   * O teste de alcance de `app-context-suspensao.test.ts` não pegou: ele conta
   * quem TEM a opção, não se o caminho até a porta está aberto. Por isso existe
   * agora `suspensao-porta-do-export.regressao.test.ts`, que percorre o CAMINHO.
   */
  const ctx = await requireAppContext({
    skipBillingGate: true,
    allowSuspendedTenant: true,
  });
  const params = await searchParams;

  const subscription = billingProviders.stripe ? await getSubscription(ctx.tenantId) : null;
  const bloqueada = billingProviders.stripe && !isSubscriptionActive(subscription?.status);

  // Página administrativa: não-ADMIN só chega aqui trazido pelo gating. Ele não
  // gerencia cobrança — então em vez de um beco (só um Alert, como era: B4),
  // recebe SAÍDAS reais: quem administra a clínica (para pedir a regularização),
  // troca para outra clínica onde tenha acesso, perfil e sair.
  if (!can(ctx.memberRole, "billing", "manage")) {
    if (!bloqueada) redirect("/");

    const membros = await prisma.member.findMany({
      where: { organizationId: ctx.tenantId },
      select: { userId: true, role: true },
    });
    const adminIds = membros.filter((m) => m.role.includes("ADMIN")).map((m) => m.userId);
    const admins = adminIds.length
      ? await prisma.user.findMany({
          where: { id: { in: adminIds } },
          select: { name: true, email: true },
        })
      : [];

    // Outras clínicas onde o assento está ativo — destino de troca. Não filtra
    // por assinatura (Subscription tem RLS por clínica): se a outra também
    // estiver bloqueada, a pessoa cai na tela dela, não neste beco.
    const outrasClinicas = (
      await prisma.member.findMany({
        where: {
          userId: ctx.userId,
          seatState: "ACTIVE",
          NOT: { organizationId: ctx.tenantId },
        },
        orderBy: { createdAt: "asc" },
        include: { organization: { select: { id: true, name: true } } },
      })
    ).map((m) => ({ id: m.organization.id, name: m.organization.name }));

    return (
      <div className="mx-auto flex w-full max-w-lg flex-col gap-6 py-6">
        <PageHeader title="Cobrança" />
        <Alert>
          <AlertCircle strokeWidth={1.5} />
          <AlertTitle>Assinatura de {ctx.clinicName} inativa</AlertTitle>
          <AlertDescription>
            O acesso a esta clínica fica pausado até a assinatura ser
            regularizada por quem administra a conta. Seus registros continuam
            guardados.
          </AlertDescription>
        </Alert>

        <Card>
          <CardHeader>
            <CardTitle>Quem pode regularizar</CardTitle>
            <CardDescription>
              {admins.length
                ? "A cobrança é gerida por quem administra a clínica. Fale com:"
                : "Fale com quem administra a clínica para reativar o acesso."}
            </CardDescription>
          </CardHeader>
          {admins.length > 0 && (
            <CardContent>
              <ul className="flex flex-col gap-3 text-sm">
                {admins.map((a) => (
                  <li key={a.email} className="flex flex-col">
                    <span className="font-medium text-text">{a.name}</span>
                    {/*
                     * E-mail em TEXTO, não em `mailto:` (SPEC-WEB-SITE 4.2).
                     * O endereço continua aqui porque é a informação que
                     * resolve — quem o quer copia. O que saiu foi a âncora:
                     * `mailto:` abre um cliente de e-mail que em metade dos
                     * computadores de recepção não está configurado, e o clique
                     * "não faz nada" (a mesma família do B12).
                     */}
                    <span className="break-all text-text-2">{a.email}</span>
                  </li>
                ))}
              </ul>
            </CardContent>
          )}
        </Card>

        {/*
         * O canal com a Zyma funciona com a assinatura inativa — /suporte usa
         * `skipBillingGate` justamente para isto. É a diferença entre "resolva
         * com o seu admin e boa sorte" e ter para quem escrever.
         */}
        <Card>
          <CardHeader>
            <CardTitle>Precisa falar com a Zyma?</CardTitle>
            <CardDescription>
              Dúvida sobre a cobrança, o plano ou a reativação: abra um chamado.
              O suporte continua aberto mesmo com a assinatura pausada.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild variant="secondary" size="md">
              <Link href="/suporte">
                <LifeBuoy aria-hidden className="size-4 shrink-0" strokeWidth={1.5} />
                Abrir um chamado
              </Link>
            </Button>
          </CardContent>
        </Card>

        <BlockedBillingActions otherClinics={outrasClinicas} />
      </div>
    );
  }

  /*
   * Exportar o acervo exige `billing:manage` E `prontuario:read_content` — a
   * regra completa e o porquê estão em lib/actions/clinical-export.ts. Em
   * resumo: um ADMIN puro não lê conteúdo clínico em nenhuma outra tela, e um
   * zip com o prontuário de todos os pacientes não pode ser a exceção.
   */
  const podeExportarAcervo = can(ctx.memberRole, "prontuario", "read_content");
  const exportStatus = podeExportarAcervo ? await getClinicExportStatus() : null;

  const [medicos, aiQuota, org, activePricing] = await Promise.all([
    countMedicoSeats(ctx.tenantId),
    getAiQuota(ctx.tenantId),
    prisma.organization.findUnique({
      where: { id: ctx.tenantId },
      select: { metadata: true },
    }),
    // Preço EXIBIDO vem de PlanPricing (banco) — D9.4. `getActivePlanPricingMap`
    // só devolve planos COMPLETOS (mês + ano) e ativos; pode faltar plano.
    getActivePlanPricingMap(),
  ]);

  /*
   * Mapa COMPLETO de preço para EXIBIÇÃO — uma entrada por plano. No caminho
   * normal as 6 linhas de PlanPricing estão ativas e tudo vem do banco; o
   * fallback para PLANS só cobre catálogo incompleto e vale SÓ para exibição
   * (esta é tela autenticada do app). A cobrança real é fail-closed no checkout
   * (D9.2) — aqui nunca se cobra, só se mostra.
   */
  const pricing = Object.fromEntries(
    PLAN_IDS.map((id) => {
      const active = activePricing[id];
      return [
        id,
        {
          monthlyCents: active?.monthlyCents ?? PLANS[id].monthlyCents,
          annualCents: active?.annualCents ?? PLANS[id].annualCents,
        },
      ];
    }),
  ) as Record<PlanId, { monthlyCents: number; annualCents: number }>;

  let perfil: string | null = null;
  try {
    perfil = org?.metadata
      ? ((JSON.parse(org.metadata) as { perfil?: string }).perfil ?? null)
      : null;
  } catch {
    perfil = null;
  }
  // Plano clicado no site (Épico 10) vence a sugestão do perfil.
  const planFromSite = parsePlanQuery(params);
  const highlight: PlanId =
    planFromSite?.planId ?? (perfil === "CONSULTORIO" ? "SOLO" : "CLINICA");

  const status = subscription?.status ?? null;
  const assinante = isSubscriptionActive(status);
  const cicloLabel = status === "TRIALING" ? "Teste grátis termina em" : "Próximo ciclo";
  const planId = (subscription?.plan ?? null) as PlanId | null;
  const plan = planId ? PLANS[planId] : null;
  // Preço EXIBIDO do plano atual — do banco (`pricing`), não de PLANS (D9.4).
  const currentPlanPricing = planId ? pricing[planId] : null;

  /**
   * O menor plano que comporta a equipe atual (Bloco 1.6.2). Alimenta a saída
   * do erro de teto e o destaque do picker — o `?plano=` que o `startCheckout`
   * anexa junto ao erro apontava justamente para o plano REJEITADO.
   */
  const planoQueCabe =
    PLAN_IDS.find((id) => {
      const max = PLANS[id].maxDoctors;
      return max === null || medicos <= max;
    }) ?? null;

  /*
   * Quando o erro é de teto, o `?plano=` da URL aponta para o plano que
   * ACABOU de ser recusado — o `startCheckout` anexa os dois juntos. Destacar
   * ele seria mandar a pessoa bater na mesma porta. O que cabe vence.
   */
  const highlightFinal: PlanId =
    params.erro === "limite-medicos" && planoQueCabe ? planoQueCabe : highlight;

  /** Extras cobrados hoje e quanto eles custam (Bloco 1.6.3). */
  const extras = plan ? Math.max(0, medicos - plan.includedDoctors) : 0;
  const extrasMensalCents = plan?.extraDoctorCents
    ? extras * plan.extraDoctorCents
    : 0;

  /* ── Estado da gestão de assinatura (Épico 21, 1.3) ─────────────────── */

  const [trocaAgendada, membrosInativos] = await Promise.all([
    withTenant(ctx.tenantId, (tx) =>
      tx.planChangeIntent.findFirst({
        where: { status: "PENDENTE" },
        orderBy: { createdAt: "desc" },
        select: { toPlan: true, effectiveAt: true },
      }),
    ),
    prisma.member.findMany({
      where: { organizationId: ctx.tenantId, seatState: "INACTIVE" },
      select: { userId: true, seatReason: true },
    }),
  ]);

  const usuariosInativos = membrosInativos.length
    ? await prisma.user.findMany({
        where: { id: { in: membrosInativos.map((m) => m.userId) } },
        select: { id: true, name: true, email: true },
      })
    : [];
  const assentosInativos = membrosInativos.map((m) => {
    const u = usuariosInativos.find((x) => x.id === m.userId);
    return {
      userId: m.userId,
      name: u?.name ?? "Profissional",
      email: u?.email ?? "",
      reason: m.seatReason,
    };
  });

  // O menor plano que ainda comporta a equipe — alternativa ao cancelamento.
  const planMenorQueCabe =
    PLAN_IDS.find((id) => {
      if (planId && id === planId) return false;
      const max = PLANS[id].maxDoctors;
      const cabe = max === null || medicos <= max;
      // Só é "menor" se for mais barato que o atual. Comparação RELATIVA de
      // ordenação (SOLO < CLINICA < PRO) — a ordem é estável, então fica em
      // PLANS de propósito (D9.4): não é preço EXIBIDO, é só para achar o plano
      // menor. Alinhar ao banco aqui não mudaria o resultado e exigiria o mapa.
      const maisBarato = planId ? PLANS[id].monthlyCents < PLANS[planId].monthlyCents : false;
      return cabe && maisBarato;
    }) ?? null;

  const cancelAgendado = status === "ACTIVE" && !!subscription?.cancelAtPeriodEnd;

  return (
    <div className="flex max-w-5xl flex-col gap-6">
      <PageHeader
        breadcrumbs={[{ label: "Ajustes", href: "/ajustes" }, { label: "Cobrança" }]}
        title="Cobrança"
      />

      {params.novo === "1" && (
        <Alert>
          <CheckCircle2 strokeWidth={1.5} />
          <AlertTitle>
            {perfil === "CONSULTORIO" ? "Consultório criado!" : "Clínica criada!"}
          </AlertTitle>
          <AlertDescription>
            Escolha um plano para começar seu teste grátis de {TRIAL_DAYS} dias. É
            preciso cadastrar um cartão, e a primeira cobrança só acontece
            quando o teste termina.
          </AlertDescription>
        </Alert>
      )}

      {params.checkout === "sucesso" && (
        <Alert>
          <CheckCircle2 strokeWidth={1.5} />
          <AlertTitle>Assinatura confirmada</AlertTitle>
          <AlertDescription>
            Pode levar alguns instantes para o acesso liberar. Recarregue a
            página se necessário.
          </AlertDescription>
        </Alert>
      )}

      {params.erro && ERRO_MSG[params.erro] && (
        <Alert variant="destructive">
          <AlertCircle strokeWidth={1.5} />
          <AlertDescription>
            {ERRO_MSG[params.erro]}
            {/*
              Épico 21, Bloco 1.6.2 — o teto era um beco sem saída. A mensagem
              dizia "escolha um plano maior" sem link, sem comparação e sem
              ação: um Solo que contratou o segundo médico ficava parado numa
              frase. Agora o próprio erro diz QUAL plano comporta a equipe e
              quanto passa a custar.
            */}
            {params.erro === "limite-medicos" && planoQueCabe && (
              <span className="mt-2 block">
                Com {medicos} profissiona{medicos > 1 ? "is" : "l"}, o plano{" "}
                <strong>{PLANS[planoQueCabe].name}</strong> comporta a sua
                equipe por {formatBRL(pricing[planoQueCabe].monthlyCents)}/mês.
                Escolha ele abaixo para continuar.
              </span>
            )}
          </AlertDescription>
        </Alert>
      )}

      {bloqueada && params.novo !== "1" && (
        <Alert>
          <AlertCircle strokeWidth={1.5} />
          <AlertTitle>
            {status === "PAST_DUE"
              ? "Pagamento pendente"
              : status === "CANCELED"
                ? "Assinatura cancelada"
                : "Sua clínica ainda não tem assinatura ativa"}
          </AlertTitle>
          <AlertDescription>
            {status === "PAST_DUE"
              ? "Não conseguimos cobrar o cartão da clínica. Atualize o pagamento para retomar o acesso ao app."
              : status === "CANCELED"
                ? "Reative escolhendo um plano. Seus dados continuam guardados."
                : `Escolha um plano para liberar o acesso. O teste é grátis por ${TRIAL_DAYS} dias.`}
          </AlertDescription>
        </Alert>
      )}

      {!billingProviders.stripe && (
        <Alert>
          <Info strokeWidth={1.5} />
          <AlertDescription>
            Ambiente sem Stripe configurado: o app roda liberado e esta tela é
            só demonstrativa.
          </AlertDescription>
        </Alert>
      )}

      {/* PAST_DUE mantém o plano: regularizar é no Portal, não em novo checkout. */}
      {assinante || status === "PAST_DUE" ? (
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between gap-3">
              <CardTitle>
                {plan ? `Plano ${plan.name}` : "Plano Zyma"}
              </CardTitle>
              <Badge variant={status ? STATUS_BADGE[status] : "neutral"}>
                {status ? SUBSCRIPTION_STATUS_LABEL[status] : "Sem assinatura"}
              </Badge>
            </div>
            <CardDescription>
              {plan && currentPlanPricing
                ? `${formatBRL(
                    subscription?.billingInterval === "year"
                      ? currentPlanPricing.annualCents
                      : currentPlanPricing.monthlyCents,
                  )}${subscription?.billingInterval === "year" ? "/ano" : "/mês"} · cobrança por clínica, no cartão`
                : "Assinatura por profissional/mês (modelo anterior). Gerencie no portal."}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-5">
            <dl className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <dt className="text-sm text-muted">Profissionais de saúde</dt>
                <dd className="text-lg font-semibold">
                  {medicos}
                  {plan && (
                    <span className="text-sm font-normal text-text-2">
                      {" "}
                      de {plan.includedDoctors} incluso{plan.includedDoctors > 1 ? "s" : ""}
                      {medicos > plan.includedDoctors &&
                        ` (+${medicos - plan.includedDoctors} extra${medicos - plan.includedDoctors > 1 ? "s" : ""})`}
                    </span>
                  )}
                </dd>
                {plan && (
                  <UsageBar
                    now={medicos}
                    max={plan.maxDoctors ?? Math.max(medicos, plan.includedDoctors)}
                  />
                )}
                {/*
                  Épico 21, Bloco 1.6.3: a página mostrava "N de 3 inclusos" e
                  parava aí — não dizia quanto os extras custam nem o que
                  acontece ao remover alguém. Quem paga por assento adicional
                  merece ver o número.
                */}
                {plan && extras > 0 && extrasMensalCents > 0 && (
                  <p className="mt-1.5 text-xs text-text-2">
                    {extras} adiciona{extras > 1 ? "is" : "l"} ={" "}
                    <strong className="tabular-nums">
                      {formatBRL(extrasMensalCents)}/mês
                    </strong>
                    . Removendo alguém, o assento cai e o Stripe credita
                    proporcionalmente.{" "}
                    <Link href="/ajustes/usuarios" className="underline underline-offset-2">
                      Adicionar outro em Usuários
                    </Link>
                    .
                  </p>
                )}
                {/*
                 * B71 — o preço do assento extra vivia aqui SEM dizer onde
                 * adquiri-lo, e não há tela de "comprar assento": o assento
                 * nasce do convite (`/ajustes/usuarios`), que já mostra o
                 * diálogo de consentimento com a nova mensalidade antes de
                 * cobrar. Sem este ponteiro a pessoa procura a compra na
                 * Cobrança, não acha, e conclui que a feature não existe.
                 *
                 * ⚠️ O ponteiro precisa existir nos DOIS ramos, e a primeira
                 * correção só cobriu este (`extras === 0`). Quem JÁ tem assento
                 * extra cai no ramo de cima e caía no MESMO beco, uma casa
                 * adiante — com o agravante de ser alguém que já demonstrou que
                 * compra assento. Por isso o texto de lá fala em "outro", não em
                 * adicionar o primeiro.
                 */}
                {plan && extras === 0 && plan.extraDoctorCents && (
                  <p className="mt-1.5 text-xs text-muted">
                    Além dos inclusos: {formatBRL(plan.extraDoctorCents)}/mês por
                    profissional. Para adicionar,{" "}
                    <Link href="/ajustes/usuarios" className="underline underline-offset-2">
                      convide em Usuários
                    </Link>
                    {" "}— o custo é confirmado antes.
                  </p>
                )}
                {plan && !plan.extraDoctorCents && (
                  <p className="mt-1.5 text-xs text-muted">
                    Este plano não aceita profissional adicional. Para crescer a
                    equipe,{" "}
                    <Link href="#trocar-de-plano" className="underline underline-offset-2">
                      troque de plano
                    </Link>
                    .
                  </p>
                )}
              </div>
              <div>
                <dt className="text-sm text-muted">Consultas com IA no mês</dt>
                <dd className="text-lg font-semibold">
                  {aiQuota.used}
                  <span className="text-sm font-normal text-text-2">
                    {" "}
                    de {aiQuota.limit ?? "ilimitadas"}
                  </span>
                </dd>
                {aiQuota.limit !== null && (
                  <UsageBar now={aiQuota.used} max={aiQuota.limit} />
                )}
              </div>
              {subscription?.currentPeriodEnd && assinante && (
                <div>
                  <dt className="text-sm text-muted">{cicloLabel}</dt>
                  <dd className="text-lg font-semibold">
                    {formatClinicDayMonth(subscription.currentPeriodEnd)}
                  </dd>
                </div>
              )}
            </dl>

            {/*
              Épico 21, 1.3: trocar de plano e cancelar SAÍRAM do portal do
              Stripe e vieram para cá. Trocar de plano é decisão de equipe
              (quem continua atendendo) e cancelar exige explicar a retenção do
              prontuário — o portal não tem como ter nenhuma das duas
              conversas. Lá ficam cartão e faturas, que é o que ele faz bem.
            */}
            {/* B71 — alvo do "troque de plano" da linha de assento extra. */}
            <div id="trocar-de-plano" className="scroll-mt-24">
              <SubscriptionManager
                currentPlan={planId}
                interval={subscription?.billingInterval === "year" ? "year" : "month"}
                currentPeriodEndISO={subscription?.currentPeriodEnd?.toISOString() ?? null}
                cancelScheduled={cancelAgendado}
                scheduledChange={
                  trocaAgendada
                    ? {
                        toPlan: trocaAgendada.toPlan,
                        effectiveAtISO: trocaAgendada.effectiveAt?.toISOString() ?? null,
                      }
                    : null
                }
                inactiveSeats={assentosInativos}
                planMenor={planMenorQueCabe}
              />
            </div>

            <form action={openCustomerPortal}>
              <Button type="submit" variant="secondary">
                <CreditCard strokeWidth={1.5} />
                Cartão e faturas
              </Button>
            </form>

            <p className="flex items-start gap-1.5 text-sm text-text-2">
              <Info className="mt-0.5 size-4 shrink-0" strokeWidth={1.5} />
              <span>
                O cartão e o histórico de faturas ficam no portal de pagamento.
                Trocar de plano e cancelar é aqui.
              </span>
            </p>
          </CardContent>
        </Card>
      ) : (
        <PlanPicker
          highlight={highlightFinal}
          action={startCheckout}
          pricing={pricing}
          initialInterval={planFromSite?.interval ?? "month"}
          ctaLabel={
            status === "CANCELED" ? "Reativar neste plano" : "Assinar (14 dias grátis)"
          }
        />
      )}

      {/*
        Portabilidade (Épico 23) fica NESTA página, e não escondida em outra:
        é aqui que se cancela, e sair com os dados na mão é parte de sair. Só
        aparece para quem lê conteúdo clínico — a matriz nega isso ao ADMIN
        puro, e a action revalida os dois papéis.
      */}
      {podeExportarAcervo ? (
        <ClinicExportCard initial={exportStatus} />
      ) : (
        /*
          Quem chega aqui é ADMIN sem papel clínico — e é justamente quem
          cancela. Sem este bloco ele lia "exporte o acervo nesta página" no
          diálogo de cancelamento e não encontrava nada: um beco, na hora de
          levar os próprios dados embora. Não dá para simplesmente liberar o
          botão (seria o gestor extraindo o prontuário de todo mundo), então
          a saída é dizer QUEM consegue, e por quê.
        */
        <Card>
          <CardHeader>
            <CardTitle>Exportar o acervo da clínica</CardTitle>
            <CardDescription>
              O pacote reúne o prontuário de todos os pacientes, então precisa
              ser gerado por alguém com acesso clínico — um médico da clínica
              que também administre a conta. Peça a essa pessoa que entre em
              Ajustes → Cobrança e clique em <strong>Exportar tudo</strong>.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-text-2">
              A ficha de um paciente específico pode ser exportada direto na
              página dele, também por um profissional de saúde.
            </p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

/** Barra de uso simples (cor + números — nunca só cor). */
function UsageBar({ now, max }: { now: number; max: number }) {
  const pct = max <= 0 ? 100 : Math.min(100, Math.round((now / max) * 100));
  const full = now >= max;
  return (
    <div
      role="progressbar"
      aria-valuenow={now}
      aria-valuemin={0}
      aria-valuemax={max}
      className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-surface-2"
    >
      <div
        className={full ? "h-full rounded-full bg-warning" : "h-full rounded-full bg-primary"}
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}
