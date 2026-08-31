import Link from "next/link";
import { CircleSlash } from "lucide-react";
import { prisma } from "@repo/db";
import { Alert, AlertDescription, AlertTitle } from "@repo/ui/alert";
import { requireAppContext } from "@/lib/app-context";
import { ensureDailyNotifications, getNotifications } from "@/lib/notifications";
import { getAnnouncementsForBell } from "@/lib/announcements";
import { hasAcceptedCurrentTerms } from "@/lib/terms-acceptance";
import { TERMS_VERSION } from "@/lib/legal-terms";
import { AppShell } from "@/components/dashboard/app-shell";
import { AssistantFab } from "@/components/dashboard/assistant-fab";
import { AssistantProvider } from "@/components/assistant/assistant-provider";
import { deveMostrarAssistente } from "@/lib/assistant/exposicao";
import { TermsGate } from "@/components/legal/terms-gate";

// Sessão via headers() em toda página do app — renderização dinâmica.
export const dynamic = "force-dynamic";

/**
 * Grupo autenticado: exige sessão + clínica ativa (guard no requireAppContext).
 *
 * ── Por que o layout pula os DOIS gates ────────────────────────────────────
 * `skipBillingGate`: o layout também envolve /ajustes/cobranca (destino do
 * gating) — o gate roda em cada PÁGINA, senão haveria loop de redirect.
 *
 * `allowInactiveSeat`: mesma mecânica, motivo novo (BAIXA-3). O layout roda
 * ANTES da página; enquanto ele redirecionava o assento inativo, /suporte era
 * inalcançável para quem perdeu o acesso — e "removeram meu acesso" é dos
 * chamados mais comuns (D45). Quem barra o assento inativo passa a ser cada
 * página, que já chama este mesmo guard sem a opção: /agenda, /pacientes,
 * /financeiro e todas as outras continuam mandando para /acesso-suspenso.
 * A lista fechada de quem pode usar a opção está em `lib/app-context.ts`, e um
 * teste a fiscaliza.
 */
export default async function AppLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const ctx = await requireAppContext({
    skipBillingGate: true,
    allowInactiveSeat: true,
    allowSuspendedTenant: true,
  });

  /*
   * QUADRO REDUZIDO para quem está com o assento pausado.
   *
   * Só o suporte renderiza de fato aqui dentro (as outras páginas redirecionam
   * sozinhas), então nada do `AppShell` faria sentido: uma nav de clínica cujos
   * doze links levam todos a /acesso-suspenso é pior do que nav nenhuma, e o
   * sino não deve nem existir — `ensureDailyNotifications` ESCREVE no banco, e
   * gerar notificação de rotina para quem está pausado é trabalho (e custo de
   * compute) por uma tela que ela não vai ver. O re-aceite de termos também fica
   * de fora: um diálogo bloqueante por cima da única porta que restou seria
   * transformar "pausado" em "sem canal".
   *
   * O aviso explica onde a pessoa está antes que ela pergunte, e o link devolve
   * à tela que conta a história inteira.
   */
  if (ctx.seatInactive) {
    return (
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-8 sm:py-10">
        <Alert>
          <CircleSlash strokeWidth={1.5} />
          <AlertTitle>Seu acesso a {ctx.clinicName} está pausado</AlertTitle>
          <AlertDescription>
            Você continua podendo falar com o nosso suporte por aqui.{" "}
            {/*
             * SUBLINHADO SEMPRE, não só no hover (WCAG 1.4.1).
             *
             * Este link mora DENTRO de uma frase, e sem o sublinhado a única
             * coisa que o separa do texto ao redor é a cor. Medido: `--primary`
             * contra `--text` dá 2,53:1 no claro e 1,34:1 no escuro — o mínimo
             * para diferenciar por cor sozinha é 3:1. No escuro, quem tem
             * daltonismo ou baixa visão simplesmente não acha o link.
             *
             * O hover deixou de ser "aparece o sublinhado" e virou mudança de
             * tom: o link continua tendo resposta ao ponteiro, sem depender
             * dela para ser reconhecível.
             */}
            <Link
              href="/acesso-suspenso"
              className="rounded-sm font-semibold text-primary underline underline-offset-4 hover:text-primary-hover focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
            >
              Entenda o que aconteceu
            </Link>
            .
          </AlertDescription>
        </Alert>
        {children}
      </div>
    );
  }

  // Re-aceite de termos (Épico 7): sem aceite da versão corrente → dialog
  // bloqueante por cima do app. Rotas públicas/API ficam fora (grupo (app)).
  const accepted = await hasAcceptedCurrentTerms(ctx.userId);

  // Notificações por regra (consultas de hoje, retornos próximos): geração
  // lazy 1×/dia na primeira visita, depois só leitura.
  await ensureDailyNotifications(ctx);
  const notifications = await getNotifications(ctx);

  // Avisos de plataforma (SPEC-ADMIN-OPERACAO 2.3): fan-out na LEITURA — a
  // resolução decide aqui quais avisos globais valem para esta clínica, por
  // estado, janela e segmentação. Não é fatal: falhou, o sino mostra só as
  // notificações da clínica (ver `lib/announcements.ts`).
  const announcements = await getAnnouncementsForBell(ctx);

  // Clínicas onde o usuário tem assento ATIVO — alimentam o seletor de troca do
  // shell (B4, ação 2). Só assentos ativos: um vínculo inativo levaria direto a
  // /acesso-suspenso, não é destino de troca. A ativa está sempre aqui (o ramo
  // acima já tratou o assento pausado, então daqui para baixo ele é ATIVO).
  const clinics = (
    await prisma.member.findMany({
      where: { userId: ctx.userId, seatState: "ACTIVE" },
      orderBy: { createdAt: "asc" },
      include: { organization: { select: { id: true, name: true } } },
    })
  ).map((m) => ({ id: m.organization.id, name: m.organization.name }));

  /*
    ASSISTENTE (D122): `ASSISTANT_FAB=1` é o interruptor de ROLLOUT — liga-se
    para um punhado de clínicas primeiro.

    ☠️ E `ASSISTANT_DISABLED` TEM PRECEDÊNCIA SOBRE ELE (AC-4.3.2). A ordem
    não é estilo: as duas envs têm papéis opostos e a errada vencendo produz
    o pior desfecho possível — o botão aparece, a pessoa pergunta, e a rota
    devolve 503 porque o assistente está desligado. Prometer e recusar é pior
    que não prometer, e foi por essa razão que o comentário anterior aqui
    dizia "para não prometer ao usuário algo que não funciona".

    A mesma precedência vale na porta da rota, onde o kill-switch é o
    primeiro gate (AC-4.2.1). São duas camadas para a mesma regra: aqui o
    botão nem nasce; lá o adapter nem é instanciado.

    ☠️ DESDE O SPRINT 6 ESTE MESMO INTERRUPTOR APAGA OS BOTÕES DOS CARTÕES, e
    isso é de graça, não é código a mais: sem o provider, o `useAssistente()`
    do `<AskAboutButton>` devolve `null` e ele não renderiza. É por isso que a
    ausência do provider é um estado LEGÍTIMO em vez de um `throw` — nenhuma
    das quatro telas com cartão precisa conhecer a env para se comportar.
  */
  const assistenteLigado = deveMostrarAssistente(process.env);

  const conteudo = (
    <AppShell
      user={{
        name: ctx.userName,
        email: ctx.userEmail,
        clinicName: ctx.clinicName,
        role: ctx.role,
      }}
      clinics={clinics}
      activeClinicId={ctx.tenantId}
      notifications={notifications}
      announcements={announcements}
    >
      {children}
      {!accepted && <TermsGate version={TERMS_VERSION} />}
      {assistenteLigado && <AssistantFab />}
    </AppShell>
  );

  /*
    ⚠️ O provider envolve o SHELL INTEIRO, não só o FAB — os botões que o
    acionam vivem dentro de `{children}`, quer dizer, em telas que são filhas
    daqui. Envolver só o painel deixaria a ponte sem a outra margem (D146).
  */
  return assistenteLigado ? (
    <AssistantProvider memberRole={ctx.memberRole}>{conteudo}</AssistantProvider>
  ) : (
    conteudo
  );
}
