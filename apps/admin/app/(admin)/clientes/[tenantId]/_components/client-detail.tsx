import Link from "next/link";
import { CreditCard, Sparkles, Users, Wallet } from "lucide-react";
import { Avatar, AvatarFallback } from "@repo/ui/avatar";
import { Badge } from "@repo/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@repo/ui/card";
import { initials } from "@repo/ui/initials";
import {
  ENTITLEMENTS,
  ENTITLEMENT_KEYS,
  PLANS,
  SUSPENSION_REASON_LABEL,
  formatBRL,
  type EntitlementSource,
  type PlanId,
} from "@repo/contracts";
import type {
  AdminActionResult,
  ClientDetailData,
  EstimatedApiCost,
} from "@/lib/actions/clients";
import { KpiCard, KpiGrid } from "../../../_components/kpi-card";
import { PageHeader } from "../../../_components/page-header";
import { Timeline } from "./timeline";
import { AvisoDeDuplicataNoTopo, HistoricoDeCobrancaBloco } from "./cobrancas";
import type {
  HistoricoDeCobrancaDoCliente,
  TimelinePagina,
} from "@/lib/business-data-access";
import { StatusBadge } from "../../_components/status-badge";
import { ApiCostBlock } from "./api-cost-block";
import { ClientTabs } from "./client-tabs";
import { SuspensionDialog } from "./suspension-dialog";
import { EntitlementEditor } from "./entitlement-editor";

/**
 * Detalhe do cliente (US3, Feature 4.4) — REDESENHADO no sprint 5.
 *
 * Dois cuidados que a SPEC/PRD cravam e a tela continua honrando:
 *   - uso `null` vira "sem uso registrado neste período", NUNCA "0" — zero
 *     enganoso e ausência de registro são coisas diferentes para decidir ação;
 *   - entitlement mostra o VALOR e a ORIGEM (plano/exceção/padrão), com a exceção
 *     destacada e o motivo à vista — é o que embasa conceder/revogar (US5).
 *
 * A auditoria (`client.viewed`, US4) já foi gravada na camada de dados quando
 * esta página foi montada — a tela NÃO audita nada.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * O QUE O SPRINT 5 MUDOU, E CONTRA QUE CRÍTICA
 *
 * O dono, na conferência visual de 06/08: *"a página do cliente continua bem
 * fraca, sendo necessário scrollar para baixo e parecer um mosaico de cards sem
 * sentido. Seria interessante ser similar à própria página de paciente
 * específica"*. Isso é autoridade de redesenho, não gosto do agente da vez — e a
 * referência que ele deu é viva, no mesmo monorepo
 * (`apps/web/app/(app)/pacientes/[id]`). As sete diferenças que a SPEC nomeou,
 * uma a uma:
 *
 * (1) HERO DE IDENTIDADE. CNPJ, slug e data de cadastro ERAM a identidade do
 *     tenant e estavam sepultados no primeiro card. Agora são a linha de
 *     metadados ao lado do nome, com avatar de iniciais e o selo de status.
 * (2) AÇÕES NO TOPO. "Editar exceção" era a ÚNICA ação de mutação da tela e
 *     ficava no rodapé do 6º de 7 cards — o operador rolava tudo para achar o
 *     único botão que faz algo. Subiu para o `PageHeader`. ⚠️ O componente subiu
 *     INTEIRO: motivo obrigatório e escrita em `AdminAuditLog` vão junto. Mudar
 *     de lugar é design; perder a auditoria é regressão de segurança.
 * (3) ABAS COM ESTADO NA URL. Ver `client-tabs.tsx`.
 * (4) FAIXA DE MÉTRICAS. "Uso do período", "Assentos" e o custo de API gastavam
 *     um Card inteiro cada para exibir UM número, e o custo ficava longe dos
 *     outros dois. É a origem literal da sensação de mosaico.
 * (5) COLUNA SECUNDÁRIA na visão geral, como a ficha de paciente.
 * (6) LISTAS COM TETO E ESCAPE. A visão geral mostra só as EXCEÇÕES (não as 8
 *     capacidades) e as 3 últimas mudanças de plano, com link para a lista
 *     inteira. Antes, "Capacidades" iterava `ENTITLEMENT_KEYS` inteiro e
 *     "Histórico de plano" não tinha limite: o scroll crescia conforme o cliente
 *     envelhecia.
 * (7) BREADCRUMB PADRONIZADO. O link "Voltar para clientes" estava duplicado à
 *     mão, com as classes copiadas, em `page.tsx` E aqui.
 */

const DATE_FMT = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  timeZone: "America/Sao_Paulo",
});

const NUM_FMT = new Intl.NumberFormat("pt-BR");

/** Quantas mudanças de plano aparecem na visão geral antes do "ver todas". */
const HISTORICO_NA_VISAO_GERAL = 3;

function formatDate(date: Date | null | undefined): string {
  return date ? DATE_FMT.format(date) : "—";
}

function planName(plan: PlanId | null | undefined): string {
  return plan ? PLANS[plan].name : "—";
}

function intervalLabel(interval: string | null | undefined): string {
  if (interval === "month") return "Mensal";
  if (interval === "year") return "Anual";
  return interval ?? "—";
}

/**
 * Rótulo AAAA-MM → "julho de 2026" para o cabeçalho do bloco de uso. A data é
 * montada e formatada em UTC (o mesmo fuso da construção): sem fixar `timeZone`,
 * num servidor em horário de Brasília o dia 1 às 00:00 UTC recuaria para o mês
 * anterior e o rótulo mostraria o mês errado.
 */
const MONTH_FMT = new Intl.DateTimeFormat("pt-BR", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
function periodLabel(period: string): string {
  const [year, month] = period.split("-").map((n) => Number.parseInt(n, 10));
  if (!year || !month) return period;
  return MONTH_FMT.format(new Date(Date.UTC(year, month - 1, 1)));
}

const SOURCE_LABEL: Record<EntitlementSource, string> = {
  plan: "Plano",
  override: "Exceção",
  fallback: "Padrão",
};

export function ClientDetail({
  data,
  apiCostCurrent,
  apiCostPrevious,
  timeline,
  timelineCursor,
  cobrancas,
}: {
  data: ClientDetailData;
  apiCostCurrent: AdminActionResult<EstimatedApiCost>;
  apiCostPrevious: AdminActionResult<EstimatedApiCost>;
  /** `null` = a leitura da linha do tempo falhou; a ficha continua de pé. */
  timeline: TimelinePagina | null;
  /** Cursor da URL. Presente = não estamos na primeira página. */
  timelineCursor: string | null;
  /** `null` = a leitura da cobrança falhou; a ficha continua de pé. */
  cobrancas: HistoricoDeCobrancaDoCliente | null;
}) {
  const { organization, subscription, planChangeHistory, memberCount, usage, entitlements } =
    data;

  const historicoRecente = planChangeHistory.slice(0, HISTORICO_NA_VISAO_GERAL);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        breadcrumb={[{ label: "Clientes", href: "/clientes" }, { label: organization.name }]}
        media={
          // `aria-hidden`: as iniciais são um atalho VISUAL para o nome que
          // aparece ao lado. Sem isto o leitor de tela anuncia "S L" e em
          // seguida "Clínica São Lucas" — ruído que não informa nada.
          <Avatar aria-hidden className="size-11">
            <AvatarFallback>{initials(organization.name)}</AvatarFallback>
          </Avatar>
        }
        title={organization.name}
        badge={
          <span className="flex flex-wrap items-center gap-2">
            <StatusBadge status={subscription?.status ?? null} />
            {/*
              O selo de suspensão vem ANTES do status da assinatura na leitura,
              mesmo aparecendo depois: ele é o estado que MANDA. Uma clínica
              suspensa com assinatura "Ativa" não é contradição — a assinatura
              existe e está pausada —, mas quem bate o olho precisa ver primeiro
              que ela não entra no app.
            */}
            {data.suspensao ? (
              <Badge variant="danger">
                Suspensa · {SUSPENSION_REASON_LABEL[data.suspensao.reason]}
              </Badge>
            ) : null}
          </span>
        }
        meta={
          <>
            <span className="font-mono text-xs">{organization.slug}</span>
            <span aria-hidden>·</span>
            <span>CNPJ {organization.cnpj ?? "não informado"}</span>
            <span aria-hidden>·</span>
            <span>desde {formatDate(organization.createdAt)}</span>
          </>
        }
        actions={
          /*
            GRADE DE DUAS COLUNAS NO MOBILE, faixa normal do `sm` para cima.

            Com largura automática, os dois botões ficavam grudados à esquerda e
            sobrava um vão morto à direita. Em 375px eles são as DUAS ações da
            tela: dividir a linha em partes iguais é o que diz isso — e de quebra
            dá alvo de toque maior nos dois.
          */
          /*
            ⚠️ B105 — A DESTRUTIVA FICA SEPARADA DA ROTINEIRA, POR DISTÂNCIA.

            Era `grid-cols-2 gap-3 sm:gap-2`: "Suspender" a **12px no mobile e
            8px no desktop** de "Editar exceção", com a mais destrutiva do painel
            colada na mais corriqueira. `padroes-ui/estados-e-feedback.md` §6
            (Piso): *"Separe fisicamente a opção destrutiva da benigna —
            proximidade causa erro"* (NN/g, *Proximity of Consequential
            Options*), e no mobile o polegar erra mais.

            O que muda: a ORDEM (a rotineira primeiro, que é a que se busca) e um
            vão explícito entre as duas. No mobile as duas continuam ocupando a
            largura toda — em 375px elas são as duas ações da tela e dividir a
            linha é o que diz isso —, mas o `gap` sobe para 16px e a destrutiva
            vai para a direita, longe do polegar de quem só queria editar.

            ⚠️ Atenuante que já pesava na severidade e continua valendo: suspender
            abre um diálogo de duas etapas com caixa de confirmação (B88), então
            o toque errado abre um diálogo — não suspende.
          */
          <div className="grid w-full grid-cols-2 gap-4 sm:flex sm:w-auto sm:gap-6">
            {/*
              A hierarquia visual separa as duas: suspender é `secondary`
              (CONTORNO — `border border-primary bg-transparent`, não tonal; o
              comentário anterior dizia "tonal" e mentia sobre o token, que é o
              tipo de coisa que a próxima pessoa copia. B110) quando a clínica
              está ativa, e reativar é `primary` quando ela está suspensa —
              porque nesse estado devolver o acesso É a ação principal da tela.
            */}
            <EntitlementEditor
              tenantId={organization.id}
              currentValues={entitlements.values}
            />
            <SuspensionDialog
              tenantId={organization.id}
              clinicName={organization.name}
              suspensao={data.suspensao}
            />
          </div>
        }
      />

      {/*
        ⚠️ O ALERTA DE DUPLICATA VEM ANTES DE TUDO, E FORA DAS ABAS.

        O escopo do sprint diz que a cobrança duplicada precisa SALTAR, não
        precisar ser garimpada. Um alerta que só existisse dentro da aba
        "Histórico" — que não é a aba padrão — precisaria ser garimpado: quem
        abre a ficha para investigar uma reclamação começa na visão geral e pode
        nunca trocar de aba.

        Aqui vai só o AVISO e o caminho; os números e as faturas ficam no bloco,
        junto das linhas que os sustentam.
      */}
      <AvisoDeDuplicataNoTopo historico={cobrancas} />

      <FaixaDeMetricas
        usage={usage}
        memberCount={memberCount}
        assentosCobrados={subscription?.quantity ?? null}
        apiCostCurrent={apiCostCurrent}
        apiCostPrevious={apiCostPrevious}
      />

      <ClientTabs
        visaoGeral={
          <VisaoGeral
            entitlements={entitlements}
            subscription={subscription}
            historico={historicoRecente}
            historicoTotal={planChangeHistory.length}
          />
        }
        assinatura={
          <AbaAssinatura
            subscription={subscription}
            apiCostCurrent={apiCostCurrent}
            apiCostPrevious={apiCostPrevious}
            medido={data.medido}
          />
        }
        capacidades={<AbaCapacidades entitlements={entitlements} />}
        historico={
          <AbaHistorico
            timeline={timeline}
            tenantId={organization.id}
            cursor={timelineCursor}
            cobrancas={cobrancas}
          />
        }
      />
    </div>
  );
}

/* ── (4) Faixa de métricas ────────────────────────────────────────────── */

/**
 * Os quatro números que respondem "como está este cliente", lado a lado e na
 * mesma altura — em vez de um Card de meia largura por inteiro.
 *
 * O custo é o único com comparação, e é comparação REAL: `getEstimatedApiCost`
 * já é chamado para o período atual E o anterior pela página. Os outros três
 * são estados de agora e não têm com o que comparar — a mesma regra do Início.
 */
function FaixaDeMetricas({
  usage,
  memberCount,
  assentosCobrados,
  apiCostCurrent,
  apiCostPrevious,
}: {
  usage: ClientDetailData["usage"];
  memberCount: number;
  assentosCobrados: number | null;
  apiCostCurrent: AdminActionResult<EstimatedApiCost>;
  apiCostPrevious: AdminActionResult<EstimatedApiCost>;
}) {
  const custoAtual = apiCostCurrent.ok && apiCostCurrent.data.available ? apiCostCurrent.data : null;
  const custoAnterior =
    apiCostPrevious.ok && apiCostPrevious.data.available ? apiCostPrevious.data : null;

  return (
    <KpiGrid columns={4}>
      <KpiCard
        label="Consultas com IA"
        icon={Sparkles}
        // `null` é ausência de registro, não zero. A distinção decide ação: uma
        // clínica sem uso registrado pode não ter começado; uma com 0 usou o
        // produto e não usou a IA.
        value={usage.aiConsultsCount === null ? "—" : NUM_FMT.format(usage.aiConsultsCount)}
        valueMuted={usage.aiConsultsCount === null}
        hint={
          usage.aiConsultsCount === null
            ? `Sem uso registrado em ${periodLabel(usage.period)}`
            : periodLabel(usage.period)
        }
      />
      <KpiCard
        label="Custo estimado"
        icon={Wallet}
        value={custoAtual ? formatBRL(custoAtual.estimatedTotalCents) : "Não configurado"}
        valueMuted={!custoAtual}
        hint={custoAtual ? "estimativa, não valor medido" : undefined}
        delta={
          custoAtual && custoAnterior
            ? {
                atual: custoAtual.estimatedTotalCents,
                anterior: custoAnterior.estimatedTotalCents,
                base: `vs ${periodLabel(custoAnterior.period)}`,
                formato: "percentual",
                // Mesma armadilha do Início: custo subindo pode ser bom (a
                // clínica está usando) ou ruim. A direção vai rotulada.
                tone: "neutro",
                nota: { subiu: "mais uso de IA", caiu: "menos uso de IA" },
              }
            : undefined
        }
        semComparacao={
          !custoAtual
            ? "Defina ADMIN_AVG_COST_CENTS_PER_CONSULT para estimar."
            : undefined
        }
      />
      <KpiCard
        label="Membros"
        icon={Users}
        value={NUM_FMT.format(memberCount)}
        hint="pessoas na clínica"
      />
      <KpiCard
        label="Assentos cobrados"
        icon={CreditCard}
        value={assentosCobrados === null ? "—" : NUM_FMT.format(assentosCobrados)}
        valueMuted={assentosCobrados === null}
        hint={assentosCobrados === null ? "sem assinatura" : "quantity da assinatura"}
      />
    </KpiGrid>
  );
}

/* ── (5) Visão geral: coluna principal + secundária ───────────────────── */

function VisaoGeral({
  entitlements,
  subscription,
  historico,
  historicoTotal,
}: {
  entitlements: ClientDetailData["entitlements"];
  subscription: ClientDetailData["subscription"];
  historico: ClientDetailData["planChangeHistory"];
  historicoTotal: number;
}) {
  const excecoes = ENTITLEMENT_KEYS.filter(
    (key) => entitlements.sources[key] === "override",
  );

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_20rem]">
      <div className="flex flex-col gap-4">
        <Section title="Exceções em vigor">
          {excecoes.length === 0 ? (
            <div className="flex flex-col gap-3">
              <p className="text-small text-text-2">
                Nenhuma exceção — este cliente segue exatamente o plano.
              </p>
              <VerTodasAsCapacidades />
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              <ul className="flex flex-col divide-y divide-border">
                {excecoes.map((key) => (
                  <EntitlementRow
                    key={key}
                    chave={key}
                    entitlements={entitlements}
                    destacar
                  />
                ))}
              </ul>
              <VerTodasAsCapacidades />
            </div>
          )}
        </Section>

        <Section title="Últimas mudanças de plano">
          {historicoTotal === 0 ? (
            <p className="text-small text-text-2">Nenhuma mudança de plano registrada.</p>
          ) : (
            <div className="flex flex-col gap-3">
              <ul className="flex flex-col divide-y divide-border">
                {historico.map((change) => (
                  <PlanChangeRow key={change.id} change={change} />
                ))}
              </ul>
              {historicoTotal > historico.length ? (
                <LinkDeAba href="?tab=historico">
                  Ver todas ({NUM_FMT.format(historicoTotal)})
                </LinkDeAba>
              ) : null}
            </div>
          )}
        </Section>
      </div>

      <aside className="flex flex-col gap-4">
        <Section title="Assinatura">
          {subscription ? (
            <FieldList>
              <Field label="Plano">{planName(subscription.plan as PlanId | null)}</Field>
              <Field label="Cobrança">{intervalLabel(subscription.billingInterval)}</Field>
              <Field label="Próxima cobrança">
                {formatDate(subscription.currentPeriodEnd)}
              </Field>
              {subscription.cancelAtPeriodEnd ? (
                <Field label="Cancelamento">Agendado para o fim do ciclo</Field>
              ) : null}
            </FieldList>
          ) : (
            <p className="text-small text-text-2">
              Clínica sem assinatura — provavelmente em onboarding.
            </p>
          )}
        </Section>
      </aside>
    </div>
  );
}

function VerTodasAsCapacidades() {
  return <LinkDeAba href="?tab=capacidades">Ver todas as capacidades</LinkDeAba>;
}

/**
 * O escape das listas com teto. É um `<Link>` de verdade (navegação leve do App
 * Router) e não um botão que troca estado local: o `?tab=` precisa entrar na URL
 * para a seção continuar linkável, que é o critério da tela.
 */
function LinkDeAba({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      className="inline-flex min-h-11 items-center self-start rounded-sm text-small font-medium text-primary transition-colors hover:text-primary-hover focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
    >
      {children} →
    </Link>
  );
}

/* ── Aba: assinatura e cobrança ───────────────────────────────────────── */

function AbaAssinatura({
  subscription,
  apiCostCurrent,
  apiCostPrevious,
  medido,
}: {
  subscription: ClientDetailData["subscription"];
  apiCostCurrent: AdminActionResult<EstimatedApiCost>;
  apiCostPrevious: AdminActionResult<EstimatedApiCost>;
  /** O consumo MEDIDO POR CHAMADA do mês corrente (sprint 7, D116). */
  medido: ClientDetailData["medido"];
}) {
  return (
    <div className="flex flex-col gap-4">
      <Section title="Assinatura">
        {subscription ? (
          <FieldList>
            <Field label="Plano">{planName(subscription.plan as PlanId | null)}</Field>
            <Field label="Status">
              <StatusBadge status={subscription.status} />
            </Field>
            <Field label="Cobrança">{intervalLabel(subscription.billingInterval)}</Field>
            <Field label="Próxima cobrança">
              {formatDate(subscription.currentPeriodEnd)}
            </Field>
            <Field label="Assentos cobrados">{subscription.quantity}</Field>
            {subscription.cancelAtPeriodEnd ? (
              <Field label="Cancelamento">Agendado para o fim do ciclo</Field>
            ) : null}
            <Field label="Price (Stripe)">
              <span className="break-all font-mono text-xs text-text-2">
                {subscription.priceId}
              </span>
            </Field>
          </FieldList>
        ) : (
          <p className="text-small text-text-2">
            Clínica sem assinatura — provavelmente em onboarding.
          </p>
        )}
      </Section>

      {/* O custo mora aqui, junto do que se cobra — e não numa aba própria com
          um card só dentro. A faixa do topo já dá o número do período; este
          bloco é a comparação e a memória de cálculo. */}
      <ApiCostBlock current={apiCostCurrent} previous={apiCostPrevious} medido={medido} />
    </div>
  );
}

/* ── Aba: capacidades ─────────────────────────────────────────────────── */

function AbaCapacidades({
  entitlements,
}: {
  entitlements: ClientDetailData["entitlements"];
}) {
  return (
    <Section title="Capacidades (entitlements)">
      <p className="-mt-1 mb-3 text-small text-text-2">
        Valor em vigor por capacidade e de onde ele vem. Exceções deste cliente
        aparecem destacadas.
      </p>
      <ul className="flex flex-col divide-y divide-border">
        {ENTITLEMENT_KEYS.map((key) => (
          <EntitlementRow
            key={key}
            chave={key}
            entitlements={entitlements}
            destacar={entitlements.sources[key] === "override"}
          />
        ))}
      </ul>
    </Section>
  );
}

function EntitlementRow({
  chave,
  entitlements,
  destacar,
}: {
  chave: (typeof ENTITLEMENT_KEYS)[number];
  entitlements: ClientDetailData["entitlements"];
  destacar: boolean;
}) {
  const source = entitlements.sources[chave];
  const reason = entitlements.overrides.find((o) => o.key === chave)?.reason;

  return (
    <li
      className={`flex flex-col gap-1 py-3 sm:flex-row sm:items-center sm:justify-between ${
        destacar ? "-mx-3 rounded-md bg-warning/10 px-3" : ""
      }`}
    >
      <div className="min-w-0">
        <p className="text-small font-medium text-text">{ENTITLEMENTS[chave].label}</p>
        {destacar && reason ? (
          <p className="mt-0.5 text-xs text-text-2">Motivo: {reason}</p>
        ) : null}
      </div>
      <div className="flex items-center gap-3">
        <span className="text-small tabular-nums text-text">
          {ENTITLEMENTS[chave].format(entitlements.values[chave])}
        </span>
        <Badge variant={destacar ? "warning" : "neutral"}>{SOURCE_LABEL[source]}</Badge>
      </div>
    </li>
  );
}

/* ── Aba: histórico ───────────────────────────────────────────────────── */

/**
 * A aba ABSORVEU a antiga "Histórico de plano" (Sprint 10).
 *
 * Ela mostrava uma fonte só — `PlanChangeIntent`, os pedidos de troca de plano
 * feitos pela clínica — e respondia um pedaço da pergunta que o dono fez em
 * 11/08: *"quando uma clínica foi suspensa, o motivo, a referência, quando ela
 * foi reativada, se comprou um novo assento"*. As trocas de plano continuam
 * aqui, agora ao lado do resto, na mesma ordem cronológica.
 *
 * ⚠️ Aba nova para isso teria sido pior: duas abas de histórico, uma com pedidos
 * de plano e outra com o resto, obrigariam quem investiga a cruzar duas listas
 * na cabeça para montar uma ordem que o banco já sabe dar.
 */
function AbaHistorico({
  timeline,
  tenantId,
  cursor,
  cobrancas,
}: {
  timeline: TimelinePagina | null;
  tenantId: string;
  cursor: string | null;
  cobrancas: HistoricoDeCobrancaDoCliente | null;
}) {
  return (
    <div className="flex flex-col gap-4">
      {/*
        ⚠️ A COBRANÇA VEM PRIMEIRO, E É UMA SEÇÃO PRÓPRIA — não uma fonte a mais
        da linha do tempo (Sprint 14).

        A linha do tempo é cronológica e não sabe AGRUPAR; a resposta a "fui
        cobrado duas vezes" é uma leitura POR FATURA. Misturar as cobranças na
        sequência de fatos faria quem viu dois lançamentos no cartão ter de
        contar linhas para descobrir que houve UMA cobrança e duas tentativas —
        que é exatamente o trabalho que este sprint existe para tirar dele.

        E vem antes porque é a pergunta que traz alguém a esta aba hoje: as
        outras (quando suspendeu, quando comprou assento) já eram respondidas
        pela lista de baixo.
      */}
      <Section title="Histórico de cobrança">
        <HistoricoDeCobrancaBloco historico={cobrancas} />
      </Section>

      <Section title="Histórico">
        {timeline ? (
          <Timeline pagina={timeline} tenantId={tenantId} temPaginaAnterior={cursor !== null} />
        ) : (
          // A falha é HONESTA e local: a aba diz que não conseguiu carregar, em
          // vez de mostrar uma lista vazia — que seria lida como "nada aconteceu".
          <p className="text-small text-danger">
            Não foi possível carregar o histórico desta clínica. Recarregue a página; se
            continuar, o erro está no Sentry.
          </p>
        )}
      </Section>
    </div>
  );
}

/**
 * A linha de uma troca de plano — usada só na prévia da Visão geral.
 *
 * A ABA de histórico não usa mais isto: lá as trocas de plano entram pela linha
 * do tempo, na mesma ordem cronológica do resto. Aqui ela sobrevive porque a
 * prévia responde outra pergunta ("o que mudou recentemente no plano?") sem
 * fazer a pessoa trocar de aba.
 */
function PlanChangeRow({
  change,
}: {
  change: ClientDetailData["planChangeHistory"][number];
}) {
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1 py-3">
      <span className="text-small tabular-nums text-muted">
        {formatDate(change.createdAt)}
      </span>
      <span className="text-small text-text">
        {planName(change.fromPlan as PlanId | null)} →{" "}
        {planName(change.toPlan as PlanId)}
      </span>
      <span className="text-xs text-text-2">{intervalLabel(change.interval)}</span>
      <Badge variant={planChangeVariant(change.status)}>
        {PLAN_CHANGE_LABEL[change.status] ?? change.status}
      </Badge>
      {change.error ? (
        <span className="w-full text-xs text-danger">{change.error}</span>
      ) : null}
    </li>
  );
}

/* ── Blocos reutilizados ──────────────────────────────────────────────────── */

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle as="h2" className="text-h3">
          {title}
        </CardTitle>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

function FieldList({ children }: { children: React.ReactNode }) {
  return <dl className="flex flex-col divide-y divide-border">{children}</dl>;
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5 py-2 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
      <dt className="text-small text-text-2">{label}</dt>
      <dd className="text-small font-medium text-text sm:text-right">{children}</dd>
    </div>
  );
}

/**
 * ⚠️ B109 — O ENUM DO BANCO NÃO É COPY DE INTERFACE.
 *
 * A prévia mostrava `{change.status}` cru: `APLICADA`, `PENDENTE`, `FALHOU`,
 * `CANCELADA` em caixa alta, direto do banco, dentro de um `<Badge>`. A linha do
 * tempo do sprint 10 traduziu TUDO ("Aplicada.", "Cancelada antes de valer.") e
 * esta prévia, na MESMA página, continuava mostrando o código — duas gerações de
 * copy convivendo a uma rolagem de distância.
 *
 * As frases reusam as da linha do tempo, sem o ponto final: aqui elas são
 * RÓTULO de selo, não sentença. Regra de idioma do AGENTS.md: copy de interface
 * em pt-BR.
 *
 * ⚠️ Sem `default` que invente frase — status novo aparece CRU, e é isso que faz
 * alguém vir aqui traduzir. Mesma disciplina da `timeline.tsx`.
 */
const PLAN_CHANGE_LABEL: Record<string, string> = {
  APLICADA: "Aplicada",
  PENDENTE: "Agendada",
  FALHOU: "Falhou",
  CANCELADA: "Cancelada",
};

/** Status da intenção de troca de plano → cor do badge (texto sempre junto). */
function planChangeVariant(
  status: string,
): "neutral" | "success" | "warning" | "danger" {
  switch (status) {
    case "APLICADA":
      return "success";
    case "PENDENTE":
      return "warning";
    case "FALHOU":
      return "danger";
    default:
      return "neutral";
  }
}
