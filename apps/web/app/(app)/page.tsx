import Link from "next/link";
import {
  CalendarClock,
  CalendarRange,
  FileCheck2,
  FileClock,
  FileText,
  PenLine,
  UserRoundPlus,
  UserRoundX,
  Users,
  Wallet,
} from "lucide-react";
import { can } from "@repo/contracts";
import { realizedResultCents } from "@repo/core";
import { Badge } from "@repo/ui/badge";
import { Button } from "@repo/ui/button";
import { requireAppContext } from "@/lib/app-context";
import {
  clinicGreeting,
  formatClinicLongDate,
  formatClinicShortDayTime,
  zonedDayRangeAt,
  zonedWeekRange,
} from "@/lib/date-format";
import { tenantDb } from "@/lib/tenant";
import {
  CLINICAL_ACCESS_METADATA_ONLY,
  readDraftsWithAppointment,
} from "@/lib/clinical-access";
import { getFirstSteps } from "@/lib/first-steps";
import { FirstSteps } from "@/components/dashboard/first-steps";
import { AgendaToday, type TodayAppointment } from "@/components/dashboard/agenda-today";
import { NewEncounterButton } from "@/components/scribe/new-encounter-button";
import { AnimatedWords } from "@/components/dashboard/animated-text";
import { MetricCard } from "@/components/dashboard/metric-card";
import { AskAboutButton } from "@/components/assistant/ask-about-button";
import { cashboxDisplay, noShowDisplay } from "@/lib/dashboard-kpi";
import { brl } from "@/components/financeiro/types";
import { PageBackdrop } from "@/components/dashboard/page-backdrop";
import { QuickLinks } from "@/components/dashboard/quick-links";
import { Reveal } from "@/components/dashboard/reveal";

export const dynamic = "force-dynamic";
export const metadata = { title: "Início" };

export default async function InicioPage() {
  const ctx = await requireAppContext();
  const db = await tenantDb();
  // Checklist de primeiros passos (Épico 22): montado no SERVIDOR, com can()
  // e com o estado derivado do dado real. O cliente não decide nada.
  const firstSteps = await getFirstSteps(ctx);

  // O Início é acessível a todos os papéis, mas a fila de rascunhos e os
  // contadores de prontuário são conteúdo clínico: SECRETARIA não tem
  // `prontuario:read` na matriz. Condicionamos a QUERY, não só a renderização
  // (Épico 14, Bloco 1.3) — senão vai tudo no payload RSC.
  // Fila de rascunhos e contadores são metadado (existe, quando, de quem).
  const canSeeProntuario = can(ctx.memberRole, "prontuario", "read_metadata");
  // Registrar encontro é do profissional de saúde (matriz §3.1): a gestão vê o
  // CTA desabilitado com o porquê, em vez de cair num redirect mudo (B29).
  const canRecord = can(ctx.memberRole, "prontuario", "create");
  // KPI "Caixa de hoje": agregado financeiro do dia (entradas − saídas). Segue
  // a MESMA chave de todo agregado da clínica (Épico 14/18) — `read_all`. Sem
  // ela, a query nem roda (não vaza no payload RSC) e o card não é renderizado:
  // ausente, não "0". MEDICO tem só `read_own`; SECRETARIA só `record_income`.
  const canSeeCashbox = can(ctx.memberRole, "financeiro", "read_all");

  const now = new Date();
  // Janelas no fuso da CLÍNICA (B9): a Vercel roda em UTC, então startOfDay/
  // startOfWeek do date-fns recortavam o dia/semana 3h deslocados.
  const today = zonedDayRangeAt(now);
  const weekStart = zonedWeekRange(now).start;
  const [
    appointments,
    draftsReady,
    documentedThisWeek,
    patientsTotal,
    appointmentsThisWeek,
    futureReturns,
    entriesTotal,
    links,
    noShowToday,
    cashboxResult,
  ] = await Promise.all([
    db.appointment.findMany({
      // patient: { is: {} } exclui defensivamente agendamentos cujo paciente
      // não é visível sob RLS (dado cross-tenant legado) — sem isso a relação
      // obrigatória volta null e o Prisma derruba a página inteira.
      where: {
        startsAt: { gte: today.start, lt: today.end },
        patient: { is: {} },
      },
      include: {
        patient: { select: { id: true, name: true } },
        draft: { select: { state: true } },
      },
      orderBy: { startsAt: "asc" },
    }),
    /*
     * "Aguardando revisão" pelo ponto único. A lista só usa metadado (existe,
     * de quem, quando), então vai com `CLINICAL_ACCESS_METADATA_ONLY` — o
     * conteúdo nem sai do banco. O `canSeeProntuario` continua decidindo se a
     * seção aparece; o helper garante que, se aparecer, aparece sem conteúdo.
     */
    canSeeProntuario
      ? readDraftsWithAppointment(
          db,
          CLINICAL_ACCESS_METADATA_ONLY,
          // idem: o draft depende de appointment→patient (obrigatória em dois níveis).
          { state: "AGUARDANDO_REVISAO", appointment: { patient: { is: {} } } },
          { orderBy: { updatedAt: "desc" } },
        )
      : Promise.resolve([]),
    canSeeProntuario
      ? db.prontuarioEntry.count({ where: { signedAt: { gte: weekStart } } })
      : Promise.resolve(0),
    db.patient.count(),
    db.appointment.count({
      where: { startsAt: { gte: weekStart }, status: { not: "CANCELADO" } },
    }),
    db.appointment.count({
      where: { startsAt: { gt: now }, status: { not: "CANCELADO" } },
    }),
    db.prontuarioEntry.count(),
    db.userLink.findMany({
      where: { userId: ctx.userId },
      orderBy: { order: "asc" },
    }),
    // Faltas de HOJE (KPI "alguém faltou?"): contagem de FALTOU na janela do dia
    // da CLÍNICA. `startsAt` é o instante do compromisso; a janela [start, end)
    // já vem do fuso da clínica (today), então nada de UTC cru aqui (B9).
    db.appointment
      .count({
        where: { status: "FALTOU", startsAt: { gte: today.start, lt: today.end } },
      })
      // Resiliência (release): um KPI secundário NÃO derruba a Início inteira.
      // Se a query falha, o card vira "—" e a agenda do dia segue de pé — sem o
      // `.catch`, a rejeição no `Promise.all` levaria a página toda ao error.tsx.
      .catch(() => null),
    // Caixa de hoje (KPI "o caixa fecha?"): lançamentos REALIZADOS cuja baixa
    // (paidAt) caiu HOJE no fuso da clínica. Só sob `read_all` — senão a query
    // sequer roda e o agregado não entra no payload. RECEITA/DESPESA; a soma
    // líquida (taxa de cartão) e a exclusão de TRANSFERENCIA ficam no domínio.
    // Três estados distintos: `null` = sem permissão (card ausente); `{ok:false}`
    // = query falhou (card mostra "—", não some — falha ≠ "sem acesso");
    // `{ok:true}` = valor. A falha é isolada aqui, não derruba a Início.
    canSeeCashbox
      ? db.financeTransaction
          .findMany({
            where: {
              status: "REALIZADO",
              type: { in: ["RECEITA", "DESPESA"] },
              paidAt: { gte: today.start, lt: today.end },
            },
            select: {
              type: true,
              status: true,
              amountCents: true,
              feeCents: true,
            },
          })
          .then((rows) => ({ ok: true as const, cents: realizedResultCents(rows) }))
          .catch(() => ({ ok: false as const }))
      : Promise.resolve(null),
  ]);

  const todayCount = appointments.filter((a) => a.status !== "CANCELADO").length;
  // Resultado do caixa do dia pelo DOMÍNIO (reusa a regra de fluxo do ledger):
  // `null` (não 0) quando o papel não pode ver o agregado — o card some.
  // Exibição resiliente dos dois KPIs (helper puro e testável): falha de query
  // vira "—" e nunca derruba a página; `null` do caixa = sem permissão (ausente).
  const { hidden: cashboxHidden, value: cashboxValue } = cashboxDisplay(cashboxResult, brl);
  const firstName = ctx.userName.trim().split(/\s+/)[0] ?? ctx.userName;
  const dateLabel = formatClinicLongDate(now);

  const serialized: TodayAppointment[] = appointments.map((a) => ({
    id: a.id,
    patientId: a.patient.id,
    patientName: a.patient.name,
    startsAtISO: a.startsAt.toISOString(),
    status: a.status,
    // Metadado de prontuário: não vai no payload para quem não tem o papel.
    draftReady: canSeeProntuario && a.draft?.state === "AGUARDANDO_REVISAO",
  }));

  return (
    <div className="relative flex flex-col gap-6">
      <PageBackdrop />
      {/* 1 — Saudação + card destaque */}
      <Reveal>
        <section className="flex flex-col-reverse gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <h1 className="text-h1">
              <AnimatedWords text={`${clinicGreeting(now)}, ${firstName}`} />
            </h1>
            <p className="mt-1 text-sm capitalize text-text-2">{dateLabel}</p>
          </div>
          <div className="relative overflow-hidden rounded-lg bg-primary px-6 py-4 text-on-primary md:min-w-52">
            <svg
              aria-hidden
              viewBox="0 0 400 400"
              fill="none"
              className="pointer-events-none absolute -right-8 -top-10 h-40 w-40 text-on-primary opacity-15"
            >
              <g stroke="currentColor" strokeWidth="1.5">
                <path d="M40 120 L130 60" />
                <path d="M130 60 L230 100" />
                <path d="M230 100 L330 40" />
                <path d="M200 180 L130 60" />
                <path d="M200 180 L90 230" />
              </g>
              <g fill="currentColor">
                <circle cx="40" cy="120" r="6" />
                <circle cx="130" cy="60" r="8" />
                <circle cx="230" cy="100" r="5" />
                <circle cx="330" cy="40" r="7" />
                <circle cx="200" cy="180" r="6" />
              </g>
            </svg>
            <p className="text-5xl font-extrabold tabular-nums leading-none">{todayCount}</p>
            <p className="mt-1 text-sm opacity-90">
              {todayCount === 1 ? "consulta hoje" : "consultas hoje"}
            </p>
          </div>
        </section>
      </Reveal>

      {/* 1.5 — Primeiros passos (Épico 22). Some sozinho quando completo ou
          dispensado; a lista já vem filtrada por papel e por plano do
          servidor. Não bloqueia nada. */}
      {!firstSteps.hidden && (
        <Reveal index={1}>
          <FirstSteps state={firstSteps} />
        </Reveal>
      )}

      {/* 2 — Ações (mobile: dividem a linha inteira) */}
      <Reveal index={1}>
        <div className="grid grid-cols-2 gap-3 sm:flex sm:flex-wrap">
          <NewEncounterButton
            canRecord={canRecord}
            href="/encontros/novo"
            className="w-full sm:w-auto text-xs sm:text-base"
          />
          <Button asChild variant="tonal" className="w-full sm:w-auto text-xs sm:text-base">
            <Link href="/pacientes?novo=1">
              <UserRoundPlus aria-hidden className="size-5" strokeWidth={1.5} />
              Novo paciente
            </Link>
          </Button>
        </div>
      </Reveal>

      {/* 3 — Links úteis (carrossel compacto) */}
      <Reveal index={2}>
        <QuickLinks
          links={links.map((l) => ({ id: l.id, label: l.label, url: l.url }))}
        />
      </Reveal>

      {/* 4 — Consultas de hoje */}
      <Reveal index={3}>
        <AgendaToday appointments={serialized} canRecord={canRecord} />
      </Reveal>

      {/* 5 — Rascunhos para revisar */}
      <Reveal index={4}>
        <section
          aria-labelledby="rascunhos-titulo"
          className="rounded-lg border border-border bg-surface"
        >
          <header className="flex items-center justify-between gap-3 border-b border-border px-5 py-4">
            <h2 id="rascunhos-titulo" className="text-h2">
              Rascunhos para revisar
            </h2>
            <Button asChild variant="link" className="text-sm">
              <Link href="/encontros">Ver todos</Link>
            </Button>
          </header>
          <div className="p-6">
            {draftsReady.length === 0 ? (
              <p className="py-4 text-center text-sm text-text-2">
                Nenhum rascunho aguardando revisão. Bom trabalho.
              </p>
            ) : (
              <ol className="flex flex-col divide-y divide-border">
                {/* O helper tipa `appointment`/`patient` como anuláveis, e é
                    honesto: a relação é obrigatória no schema, mas sob RLS uma
                    linha cross-tenant legada volta nula (é o mesmo motivo do
                    `patient: { is: {} }` no `where`). Filtrar é melhor que `!`. */}
                {draftsReady
                  .filter((d) => d.appointment?.patient)
                  .slice(0, 5)
                  .map((d) => (
                  <li
                    key={d.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-3 first:pt-0 last:pb-0"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold">
                        {d.appointment!.patient!.name}
                      </p>
                      <p className="text-xs tabular-nums text-text-2">
                        {formatClinicShortDayTime(d.appointment!.startsAt)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge variant="success">Pronto</Badge>
                      <Button asChild variant="tonal" size="sm">
                        <Link href="/encontros">
                          <FileText aria-hidden className="size-4" strokeWidth={1.5} />
                          Revisar
                        </Link>
                      </Button>
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </div>
        </section>
      </Reveal>

      {/* 6 — Métricas: carrossel com snap no mobile, grid no desktop */}
      <Reveal index={5}>
        <section aria-labelledby="metricas-titulo">
          {/*
            ⚠️ ESTE CABEÇALHO É NOVO NO SPRINT 6, e a razão de ele existir vale
            registrar. A superfície `dashboard.kpis` é sobre a FAIXA INTEIRA,
            não sobre um dos oito cartões: pendurar o botão num deles seria
            escolher um a esmo, e o primeiro (Caixa de hoje) é um `<Link>` —
            botão dentro de link é aninhamento interativo inválido.

            A faixa não tinha cabeçalho nenhum, só um `aria-label` na `section`.
            Ganhou o mesmo par (h2 + ação à direita) que a seção "Rascunhos para
            revisar" já usa uma tela acima, e de quebra a estrutura de títulos
            do documento melhora: seção com nome acessível e sem heading é mais
            fraca para quem navega por cabeçalhos.

            ⚠️ Isto ACRESCENTA UMA LINHA À PÁGINA, não ao cartão. O `AC-6.1.5`
            mede o cartão, e a faixa continua com a mesma altura. Medido a
            375px no gate, não estimado.
          */}
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 id="metricas-titulo" className="text-h2">
              Números da clínica
            </h2>
            <AskAboutButton
              superficie="dashboard.kpis"
              pergunta="O que estes números dizem sobre a clínica agora?"
              rotulo="Pedir ajuda com os números da clínica"
            />
          </div>
          <div className="-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-2">
            {/* Caixa de hoje — só para quem tem `financeiro:read_all` (o gate
                está na query acima; `cashboxHidden` é true quando o papel não
                pode ver o agregado). Card clicável leva à tela de financeiro: a
                decisão ("o caixa fecha?") leva à ação. */}
            {!cashboxHidden && (
              <Link
                href="/financeiro"
                aria-label={`Caixa de hoje: ${cashboxValue}. Abrir financeiro.`}
                className="min-w-44 snap-start rounded-lg focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
              >
                <MetricCard
                  className="h-full"
                  label="Caixa de hoje"
                  value={cashboxValue}
                  icon={<Wallet strokeWidth={1.5} />}
                />
              </Link>
            )}
            <MetricCard
              className="min-w-44 snap-start"
              label="Faltas hoje"
              // `null` (query falhou) → "—"; `0` é contagem válida e aparece.
              value={noShowDisplay(noShowToday)}
              icon={<UserRoundX strokeWidth={1.5} />}
            />
            <MetricCard
              className="min-w-44 snap-start"
              label="Rascunhos p/ revisar"
              value={draftsReady.length}
              icon={<FileClock strokeWidth={1.5} />}
            />
            <MetricCard
              className="min-w-44 snap-start"
              label="Documentadas na semana"
              value={documentedThisWeek}
              icon={<FileCheck2 strokeWidth={1.5} />}
            />
            <MetricCard
              className="min-w-44 snap-start"
              label="Pacientes"
              value={patientsTotal}
              icon={<Users strokeWidth={1.5} />}
            />
            <MetricCard
              className="min-w-44 snap-start"
              label="Consultas na semana"
              value={appointmentsThisWeek}
              icon={<CalendarRange strokeWidth={1.5} />}
            />
            <MetricCard
              className="min-w-44 snap-start"
              label="Consultas agendadas"
              value={futureReturns}
              icon={<CalendarClock strokeWidth={1.5} />}
            />
            <MetricCard
              className="min-w-44 snap-start"
              label="Prontuários assinados"
              value={entriesTotal}
              icon={<PenLine strokeWidth={1.5} />}
            />
          </div>
        </section>
      </Reveal>
    </div>
  );
}
