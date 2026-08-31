"use client";

import { useEffect, useId, useState, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import {
  ArrowLeftRight,
  ChevronDown,
  FileDown,
  HandCoins,
  MoreHorizontal,
  Plus,
  SlidersHorizontal,
  Wallet,
} from "lucide-react";
import Papa from "papaparse";
import * as XLSX from "xlsx";
import { toast } from "sonner";
import {
  FINANCE_STATUS_LABEL,
  FinanceStatusSchema,
  PAYOUT_BASE_LABEL,
} from "@repo/contracts";
import { Badge } from "@repo/ui/badge";
import { Button } from "@repo/ui/button";
import { Card } from "@repo/ui/card";
import { Input } from "@repo/ui/input";
import { Label } from "@repo/ui/label";
import { Pagination } from "@repo/ui/pagination";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@repo/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@repo/ui/tabs";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@repo/ui/dropdown-menu";
import { InfoHint } from "@/components/dashboard/info-hint";
import { ManagementPanel } from "./management-panel";
import { MetricCard, MetricGrid } from "@/components/dashboard/metric-card";
import { AskAboutButton } from "@/components/assistant/ask-about-button";
import { mesInteiro, nomeDoMes } from "@/lib/periodo-do-mes";
import { EmptyState } from "@/components/dashboard/empty-state";
import {
  closePayout,
  exportFinanceLedger,
  getPayoutPreview,
  type PayoutPreviewRow,
} from "@/lib/actions/financeiro";
import {
  CashflowModePicker,
  DailyCashflowChart,
  MonthlyComparisonChart,
  cashflowMode,
  type CashflowMode,
} from "./cashflow-chart";
import { LedgerList } from "./ledger-list";
import { NewTransactionDialog, TransferDialog } from "./transaction-dialogs";
import {
  brl,
  type AccountOption,
  type CashflowTotalsDTO,
  type CategoryOption,
  type FinancePermissions,
  type FinanceTxRow,
  type ManagementData,
  type OverviewData,
  type PersonalProjection,
  type ProfessionalOption,
} from "./types";

/**
 * Financeiro v2 em tabs (Épico 12): Visão geral (fluxo de caixa) · A receber
 * · A pagar · Repasses. Visibilidade por papel (§5.2); filtros e tab na URL.
 * Regras de repasse e contas/categorias são configuradas em Ajustes,
 * Financeiro.
 */
export function FinanceTabs({
  rows,
  accounts,
  categories,
  professionals,
  overview,
  management,
  personal,
  permissions,
  currentUserId,
  periodo,
  ledger,
}: {
  rows: FinanceTxRow[];
  accounts: AccountOption[];
  categories: CategoryOption[];
  professionals: ProfessionalOption[];
  overview: OverviewData | null;
  management: ManagementData | null;
  personal: PersonalProjection | null;
  permissions: FinancePermissions;
  currentUserId: string;
  periodo: { deISO: string; ateISO: string };
  /** Paginação do ledger. `total` é do FILTRO inteiro, não da página. */
  ledger: { page: number; totalPages: number; total: number };
}) {
  /*
   * ⚠️ `null` QUANDO O PERÍODO ESCOLHIDO NÃO É UM MÊS INTEIRO, e aí o botão do
   * assistente não aparece naquele cartão.
   *
   * A superfície `financeiro.resumo` fala em MÊS (`YYYY-MM`), e o filtro desta
   * tela é um intervalo livre. Mandar `deISO.slice(0,7)` de um intervalo que
   * atravessa meses faria a assistente explicar uma janela DIFERENTE da que o
   * cartão mostra, com as duas parecendo concordar. Botão ausente é melhor que
   * botão que responde sobre outro período: o segundo é uma discordância
   * silenciosa entre a tela e a resposta, que é a classe de defeito mais cara
   * desta base. Intervalo livre fica como lacuna declarada da SPEC.
   */
  const mesDoPeriodo = mesInteiro(periodo.deISO, periodo.ateISO);
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [isPending, startTransition] = useTransition();

  const [newKind, setNewKind] = useState<"RECEITA" | "DESPESA" | null>(null);
  const [transferOpen, setTransferOpen] = useState(false);
  const [exporting, setExporting] = useState<"csv" | "xlsx" | null>(null);
  /*
   * Modo do gráfico: estado LOCAL, não parâmetro de URL.
   *
   * A série inteira já está no payload, então trocar de modo é redesenho puro
   * — instantâneo. Botá-lo na URL faria cada clique passar por `router.replace`
   * e por um render do servidor para desenhar um dado que o cliente já tem na
   * mão. Filtro muda o DADO e por isso vive na URL; modo muda só a LEITURA.
   */
  const [chartMode, setChartMode] = useState<CashflowMode>("fluxo");
  const modeSpec = cashflowMode(chartMode);
  const chartId = useId();
  // Filtros: abertos no SSR (sem JS não haveria como abrir), fechados no
  // celular assim que o cliente monta. Ver o comentário no <details> abaixo.
  const [filtersOpen, setFiltersOpen] = useState(true);
  useEffect(() => {
    setFiltersOpen(window.matchMedia("(min-width: 640px)").matches);
  }, []);

  const canOperateIncome = permissions.recordIncome || permissions.readAll;
  const showVisao = permissions.readAll && !!overview;
  const showPagar = permissions.manageExpenses;
  const showRepasses = permissions.manageExpenses;

  const defaultTab = showVisao ? "visao" : "receber";
  const urlTab = searchParams.get("tab");
  const tab =
    (urlTab === "visao" && showVisao) ||
    urlTab === "receber" ||
    (urlTab === "pagar" && showPagar) ||
    (urlTab === "repasses" && showRepasses)
      ? (urlTab as string)
      : defaultTab;

  function updateParams(patch: Record<string, string | null>) {
    const params = new URLSearchParams(searchParams.toString());
    for (const [key, value] of Object.entries(patch)) {
      if (value === null || value === "" || value === "todos")
        params.delete(key);
      else params.set(key, value);
    }
    startTransition(() => {
      router.replace(`${pathname}?${params.toString()}`, { scroll: false });
    });
  }

  const receitas = rows.filter((r) => r.type === "RECEITA");
  const despesas = rows.filter((r) => r.type === "DESPESA");
  const transferencias = rows.filter((r) => r.type === "TRANSFERENCIA");

  /* ── Exportações ─────────────────────────────────────────────────────
   *
   * ⚠️ As linhas vêm do SERVIDOR (`exportFinanceLedger`), não da prop `rows`.
   * Com a lista paginada, `rows` é só a página visível: exportar dali daria à
   * clínica um arquivo de 25 linhas com cara de extrato do mês — é o bug
   * clássico de quem adiciona paginação depois. A action refaz a consulta com
   * o MESMO filtro da tela (e o mesmo RBAC) e devolve o conjunto inteiro.
   *
   * De quebra o arquivo passa a respeitar a aba: antes exportava receita,
   * despesa e transferência juntas, independentemente do que estava na tela.
   */

  const exportTipo =
    tab === "receber" ? "RECEITA" : tab === "pagar" ? "DESPESA" : "TODOS";

  async function fetchExportRows() {
    const res = await exportFinanceLedger({
      de: periodo.deISO,
      ate: periodo.ateISO,
      conta: searchParams.get("conta") ?? undefined,
      categoria: searchParams.get("categoria") ?? undefined,
      situacao: FinanceStatusSchema.safeParse(searchParams.get("situacao"))
        .data,
      profissional: searchParams.get("profissional") ?? undefined,
      tipo: exportTipo,
    });
    if (!res.ok) {
      toast.error(res.error);
      return null;
    }
    if (!res.data || res.data.rows.length === 0) {
      toast.error("Nada para exportar com este filtro.");
      return null;
    }
    if (res.data.truncated) {
      // Avisa em vez de cortar em silêncio.
      toast.warning(
        `O filtro tem ${res.data.total} lançamentos e o arquivo leva os primeiros ${res.data.rows.length}. Estreite o período para levar tudo.`,
      );
    }
    return res.data.rows;
  }

  async function exportCsv() {
    setExporting("csv");
    const data = await fetchExportRows();
    setExporting(null);
    if (!data) return;
    const csv = Papa.unparse(data);
    const blob = new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `financeiro-${periodo.deISO}-a-${periodo.ateISO}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function exportXlsx() {
    setExporting("xlsx");
    const data = await fetchExportRows();
    setExporting(null);
    if (!data) return;
    const sheet = XLSX.utils.json_to_sheet(data);
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, sheet, "Extrato");
    XLSX.writeFile(
      book,
      `financeiro-${periodo.deISO}-a-${periodo.ateISO}.xlsx`,
    );
  }

  /** Href de uma página do ledger, preservando filtros e aba. */
  function ledgerPageHref(target: number) {
    const params = new URLSearchParams(searchParams.toString());
    if (target > 1) params.set("p", String(target));
    else params.delete("p");
    const qs = params.toString();
    return qs ? `${pathname}?${qs}` : pathname;
  }

  const activeCategories = (type: "RECEITA" | "DESPESA") =>
    categories.filter((c) => c.type === type && !c.archived);

  /* Nome da categoria filtrada, para a manchete do gráfico dizer de QUE
     dinheiro ela está falando. Id que não casa com nada (URL montada na mão,
     categoria apagada) vira null e a manchete volta a falar do período todo —
     o filtro em si já foi aplicado no servidor. */
  const activeCategoryName =
    categories.find((c) => c.id === searchParams.get("categoria"))?.name ?? null;

  return (
    <div className="flex flex-col gap-6">
      {/*
        Ações primeiro, filtros depois (Épico 16, Bloco 2). Antes era UMA linha
        com 9 controles heterogêneos e um `ml-auto` no meio: quando os filtros
        enchiam a linha, o grupo de ações quebrava e o ml-auto o jogava para a
        direita, deixando duas linhas com âncoras opostas (a "segunda linha
        desalinhada"). E no celular davam ~7 linhas de toolbar antes de
        qualquer conteúdo. Agora: uma ação primária só, o resto em menu, e os
        filtros num <details> que vem fechado no celular e aberto no desktop.
      */}
      <div className="flex flex-wrap items-center gap-2">
        {/* Uma primária por seção (DS §2.1). Quem só lança receita (recepção)
            vê o botão direto; quem também lança despesa escolhe no menu, o
            que evita duas irmãs com pesos diferentes sem justificativa. */}
        {canOperateIncome && !permissions.manageExpenses && (
          <Button type="button" size="md" onClick={() => setNewKind("RECEITA")}>
            <Plus aria-hidden className="size-4" strokeWidth={1.5} />
            Nova receita
          </Button>
        )}
        {permissions.manageExpenses && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button type="button" size="md">
                <Plus aria-hidden className="size-4" strokeWidth={1.5} />
                Novo lançamento
                <ChevronDown aria-hidden className="size-4" strokeWidth={1.5} />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              <DropdownMenuItem onSelect={() => setNewKind("RECEITA")}>
                Receita
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => setNewKind("DESPESA")}>
                Despesa
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button type="button" variant="secondary" size="md">
              <MoreHorizontal
                aria-hidden
                className="size-4"
                strokeWidth={1.5}
              />
              Mais
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            {permissions.manageExpenses && (
              <DropdownMenuItem
                disabled={accounts.filter((a) => !a.archived).length < 2}
                onSelect={() => setTransferOpen(true)}
              >
                <ArrowLeftRight
                  aria-hidden
                  className="size-4"
                  strokeWidth={1.5}
                />
                Transferir entre contas
              </DropdownMenuItem>
            )}
            {/* CSV e XLSX são o mesmo verbo: viram um grupo só. O `disabled`
                olha o TOTAL do filtro, não `rows.length` — com a lista
                paginada, uma página vazia não significa filtro vazio. */}
            <DropdownMenuItem
              disabled={ledger.total === 0 || exporting !== null}
              onSelect={(e) => {
                e.preventDefault();
                void exportCsv();
              }}
            >
              <FileDown aria-hidden className="size-4" strokeWidth={1.5} />
              {exporting === "csv" ? "Exportando CSV..." : "Exportar CSV"}
            </DropdownMenuItem>
            <DropdownMenuItem
              disabled={ledger.total === 0 || exporting !== null}
              onSelect={(e) => {
                e.preventDefault();
                void exportXlsx();
              }}
            >
              <FileDown aria-hidden className="size-4" strokeWidth={1.5} />
              {exporting === "xlsx" ? "Exportando XLSX..." : "Exportar XLSX"}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {/*
        Filtros: fechados no celular (o conteúdo aparece primeiro), abertos a
        partir de sm.

        Épico 20, Bloco 4 — isto ESTAVA quebrado: o comentário prometia
        "fechado no celular" mas o `open` era literal, e `open` é ATRIBUTO, não
        classe: media query não desliga. Na prática o telefone continuava
        abrindo com cinco linhas de filtro antes do conteúdo. Agora quem
        decide é o estado, medido uma vez na montagem.

        O padrão SSR continua aberto de propósito: sem JS, filtro escondido
        atrás de um <summary> que ninguém consegue abrir seria pior.
      */}
      <details
        className="group rounded-lg border border-border bg-surface open:pb-3 sm:open:pb-4"
        open={filtersOpen}
        onToggle={(e) => setFiltersOpen(e.currentTarget.open)}
      >
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-3 text-label text-text marker:content-none">
          <SlidersHorizontal
            aria-hidden
            className="size-4 text-muted"
            strokeWidth={1.5}
          />
          Filtros
          <ChevronDown
            aria-hidden
            className="ml-auto size-4 text-muted transition-transform group-open:rotate-180 motion-reduce:transition-none"
            strokeWidth={1.5}
          />
        </summary>
        <div className="flex flex-wrap items-end gap-3 px-3">
          <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
            De
            <Input
              type="date"
              aria-label="Período de"
              className="w-36"
              defaultValue={searchParams.get("de") ?? periodo.deISO}
              onChange={(e) => updateParams({ de: e.target.value || null })}
            />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
            Até
            <Input
              type="date"
              aria-label="Período até"
              className="w-36"
              defaultValue={searchParams.get("ate") ?? periodo.ateISO}
              onChange={(e) => updateParams({ ate: e.target.value || null })}
            />
          </label>

          {accounts.length > 0 && (
            <Select
              value={searchParams.get("conta") ?? "todos"}
              onValueChange={(v) => updateParams({ conta: v })}
            >
              <SelectTrigger aria-label="Filtrar por conta" className="w-40">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Todas as contas</SelectItem>
                {accounts
                  .filter((a) => !a.archived)
                  .map((a) => (
                    <SelectItem key={a.id} value={a.id}>
                      {a.name}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
          )}

          {/*
            Filtro por CATEGORIA (Épico 28). O parâmetro `categoria` já existia
            no schema e no `where` desde o Épico 12 — a exportação até o usava
            —, mas nunca houve controle na tela: dava para filtrar digitando na
            barra de endereços e mais nada.

            Ele recorta a LISTA e o GRÁFICO ao mesmo tempo, porque saem do mesmo
            `where`. E não abre porta nenhuma no RBAC: categoria é interseção
            com a trava de papel, nunca alternativa (ledger-query.test.ts).

            Agrupado por tipo porque o plano de contas tem receita e despesa com
            nomes parecidos, e "Procedimentos" numa lista corrida não diz de
            qual lado está.
          */}
          {categories.length > 0 && (
            <Select
              value={searchParams.get("categoria") ?? "todos"}
              onValueChange={(v) => updateParams({ categoria: v })}
            >
              <SelectTrigger
                aria-label="Filtrar por categoria"
                className="w-48"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Todas as categorias</SelectItem>
                {(["RECEITA", "DESPESA"] as const).map((type) => {
                  const list = activeCategories(type);
                  if (list.length === 0) return null;
                  return (
                    <SelectGroup key={type}>
                      <SelectLabel>
                        {type === "RECEITA" ? "Receitas" : "Despesas"}
                      </SelectLabel>
                      {list.map((c) => (
                        <SelectItem key={c.id} value={c.id}>
                          {c.name}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  );
                })}
              </SelectContent>
            </Select>
          )}

          <Select
            value={searchParams.get("situacao") ?? "todos"}
            onValueChange={(v) => updateParams({ situacao: v })}
          >
            <SelectTrigger aria-label="Filtrar por situação" className="w-36">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="todos">Tudo</SelectItem>
              {FinanceStatusSchema.options.map((s) => (
                <SelectItem key={s} value={s}>
                  {FINANCE_STATUS_LABEL[s]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {permissions.readAll && professionals.length > 0 && (
            <Select
              value={searchParams.get("profissional") ?? "todos"}
              onValueChange={(v) => updateParams({ profissional: v })}
            >
              <SelectTrigger
                aria-label="Filtrar por profissional"
                className="w-48"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Toda a equipe</SelectItem>
                {professionals.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </div>
      </details>

      {/* Projecao do profissional (read_own): so o que e dele. Custo fixo,
          ponto de equilibrio e resultado da clinica NAO chegam aqui, nem no
          payload — a pagina so calcula isso sob readAll (Epico 18). */}
      {personal && (
        <MetricGrid columns={3}>
          <MetricCard
            label="Sua receita projetada"
            value={brl(personal.projectedRevenueCents)}
            hint={
              <InfoHint label="Como a sua receita projetada e calculada">
                Soma as suas consultas marcadas no periodo pelo preco do tipo,
                tirando as que ja viraram lancamento. E estimativa: muda quando
                a agenda muda.
              </InfoHint>
            }
          />
          <MetricCard
            label="Seu repasse projetado"
            value={brl(personal.projectedPayoutCents)}
          />
          <MetricCard
            label="Consultas na projecao"
            value={personal.countedAppointments}
          />
        </MetricGrid>
      )}

      <Tabs value={tab} onValueChange={(v) => updateParams({ tab: v })}>
        <TabsList aria-busy={isPending}>
          {showVisao && <TabsTrigger value="visao">Visão geral</TabsTrigger>}
          <TabsTrigger value="receber">A receber</TabsTrigger>
          {showPagar && <TabsTrigger value="pagar">A pagar</TabsTrigger>}
          {showRepasses && <TabsTrigger value="repasses">Repasses</TabsTrigger>}
        </TabsList>

        {showVisao && overview && (
          <TabsContent value="visao" className="flex flex-col gap-6">
            {/*
              Épico 28 — O GRÁFICO É O TOPO DO PAINEL.

              Antes ele era o quinto bloco da aba: primeiro a projeção do mês,
              depois cinco cards, depois os saldos por conta, e só então o
              fluxo de caixa. No celular isso é rolar a tela inteira para ver o
              desenho que a pessoa veio ver. O pedido da reunião de 23/07 foi
              direto: fluxo de caixa é o que tem que saltar aos olhos.

              O card ficou com manchete + seletor + gráfico porque gráfico sem
              número obriga a estimar altura de barra para responder "sobrou
              quanto?", e número sem gráfico não conta como o mês andou.
            */}
            <Card className="flex flex-col gap-5 p-4 sm:p-6">
              <div className="flex flex-col gap-4">
                <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
                  <div className="min-w-0">
                    <h2 className="flex items-center gap-1.5 text-h2">
                      Fluxo de caixa
                      <InfoHint label="Como ler o gráfico de fluxo de caixa">
                        Cada dia tem uma barra por tipo de movimento. A barra
                        sólida é o que já foi realizado; a hachurada é o que
                        ainda está previsto. No modo Fluxo de caixa, a linha é
                        o saldo acumulado e usa o eixo da direita.
                        Transferências entre as suas contas não entram aqui,
                        porque não mudam o total da clínica.
                      </InfoHint>
                    </h2>
                    <p className="mt-1 text-small text-text-2">
                      {modeSpec.caption}
                    </p>
                  </div>
                  {/* Seletor junto do título: é o controle DESTE card, e
                      controle longe do que ele controla vira decoração. */}
                  <CashflowModePicker
                    value={chartMode}
                    onChange={setChartMode}
                    idPrefix={chartId}
                  />
                </div>

                <CashflowHeadline
                  totals={overview.totals}
                  mode={chartMode}
                  categoryName={activeCategoryName}
                />
              </div>

              <DailyCashflowChart points={overview.daily} mode={chartMode} />
            </Card>

            <MetricGrid columns={5}>
              <MetricCard
                label="Saldo consolidado"
                value={brl(overview.consolidatedCents)}
                hint={
                  <InfoHint label="O que é saldo consolidado">
                    Soma das contas não arquivadas: o saldo inicial de cada uma
                    mais tudo que já foi realizado nela. Não inclui o que ainda
                    está previsto.
                  </InfoHint>
                }
              />
              <MetricCard
                label="Recebido no período"
                value={brl(overview.recebidoCents)}
                hint={
                  <InfoHint label="Diferença entre recebido e a receber">
                    Só o que entrou de fato no período (status realizado). O que
                    está agendado para entrar aparece na aba A receber, que é
                    previsto: são coisas diferentes e não se somam.
                  </InfoHint>
                }
                /*
                 * ☠️ O CARTÃO DO ENTREGÁVEL DO SPRINT 6. Repare no que NÃO vai
                 * no clique: `overview.recebidoCents` está bem aqui, na mesma
                 * função, e mesmo assim não entra no payload. Vai `{ periodo }`,
                 * e o servidor soma de novo sob o RBAC de quem clicou (D108).
                 */
                acao={
                  mesDoPeriodo && (
                    <AskAboutButton
                      superficie="financeiro.resumo"
                      params={{ periodo: mesDoPeriodo }}
                      pergunta={`O que explica o resultado de ${nomeDoMes(mesDoPeriodo)}?`}
                      rotulo={`Pedir ajuda com a receita de ${nomeDoMes(mesDoPeriodo)}`}
                    />
                  )
                }
              />
              <MetricCard
                label="A receber"
                value={brl(overview.aReceberCents)}
              />
              <MetricCard
                label="Pago no período"
                value={brl(overview.pagoCents)}
              />
              <MetricCard label="A pagar" value={brl(overview.aPagarCents)} />
            </MetricGrid>

            {accounts.filter((a) => !a.archived).length > 0 && (
              <div className="flex flex-wrap gap-2">
                {accounts
                  .filter((a) => !a.archived)
                  .map((a) => (
                    <Badge
                      key={a.id}
                      variant={a.balanceCents < 0 ? "danger" : "neutral"}
                    >
                      {a.name}: {brl(a.balanceCents)}
                    </Badge>
                  ))}
              </div>
            )}

            {/* A projeção desce para DEPOIS do realizado: o que aconteceu vem
                antes do que talvez aconteça. */}
            {management && <ManagementPanel data={management} />}

            <Card className="p-4 sm:p-6">
              <h2 className="mb-1 text-h2">Comparativo mensal (12 meses)</h2>
              <p className="mb-3 text-small text-text-2">
                Receitas e despesas realizadas por mês, com o resultado.
              </p>
              <MonthlyComparisonChart points={overview.monthly} />
            </Card>

            {transferencias.length > 0 && (
              <Card className="p-6">
                <h2 className="mb-3 text-h2">Transferências do período</h2>
                <ul className="flex flex-col gap-2">
                  {transferencias.map((t) => (
                    <li
                      key={t.id}
                      className="flex items-center justify-between gap-3 text-sm"
                    >
                      <span className="min-w-0 truncate text-text-2">
                        {t.description}
                        {t.accountName ? ` · ${t.accountName}` : ""}
                      </span>
                      <span className="font-semibold tabular-nums">
                        {brl(t.amountCents)}
                      </span>
                    </li>
                  ))}
                </ul>
              </Card>
            )}
          </TabsContent>
        )}

        <TabsContent value="receber">
          <LedgerList
            rows={receitas}
            accounts={accounts}
            categories={activeCategories("RECEITA")}
            canOperate={canOperateIncome}
            canReceipt={permissions.issueReceipt}
            canAttach={false}
            emptyTitle="Nenhuma receita no período"
            emptyDescription="Consultas agendadas geram receita prevista automaticamente quando há preço configurado. Lançamentos avulsos entram por Nova receita."
          />
          <Pagination
            className="mt-4"
            page={ledger.page}
            totalPages={ledger.totalPages}
            hrefFor={ledgerPageHref}
            label="lançamentos"
            total={ledger.total}
          />
        </TabsContent>

        {showPagar && (
          <TabsContent value="pagar">
            <LedgerList
              rows={despesas}
              accounts={accounts}
              categories={activeCategories("DESPESA")}
              canOperate={permissions.manageExpenses}
              canReceipt={false}
              canAttach={permissions.manageExpenses}
              emptyTitle="Nenhuma despesa no período"
              emptyDescription="Cadastre contas a pagar com categoria e recorrência mensal em Nova despesa."
            />
            <Pagination
              className="mt-4"
              page={ledger.page}
              totalPages={ledger.totalPages}
              hrefFor={ledgerPageHref}
              label="lançamentos"
              total={ledger.total}
            />
          </TabsContent>
        )}

        {showRepasses && (
          <TabsContent value="repasses">
            <PayoutPanel professionals={professionals} />
          </TabsContent>
        )}
      </Tabs>

      <NewTransactionDialog
        kind={newKind ?? "RECEITA"}
        open={newKind !== null}
        onOpenChange={(o) => !o && setNewKind(null)}
        categories={newKind ? activeCategories(newKind) : []}
        accounts={accounts}
      />
      <TransferDialog
        open={transferOpen}
        onOpenChange={setTransferOpen}
        accounts={accounts}
      />
      {/* currentUserId reservado para presets futuros (ex.: repasse próprio). */}
      <span className="hidden" data-user={currentUserId} />
    </div>
  );
}

/* ── Manchete do gráfico ──────────────────────────────────────────────── */

/**
 * O número grande acima do gráfico (Épico 28).
 *
 * Por que ele existe: o painel tinha cinco cards de igual peso e um gráfico
 * lá embaixo, e nada respondia de cara "como foi o mês?". O olho precisa de um
 * ponto de entrada; depois dele o desenho explica COMO se chegou ali.
 *
 * A manchete segue o MODO. Em "Despesas" o número que importa não é o
 * resultado, é o total que saiu — mostrar resultado ali obrigaria a pessoa a
 * traduzir mentalmente o que está vendo.
 */
function CashflowHeadline({
  totals,
  mode,
  categoryName,
}: {
  totals: CashflowTotalsDTO;
  mode: CashflowMode;
  categoryName: string | null;
}) {
  const escopo = categoryName ? ` em ${categoryName}` : "";

  const { label, value, negativeIsBad, support } =
    mode === "receitas"
      ? {
          label: `Recebido no período${escopo}`,
          value: totals.realizadoInCents,
          negativeIsBad: false,
          support:
            totals.previstoInCents > 0
              ? `Mais ${brl(totals.previstoInCents)} previstos para entrar.`
              : "Sem entradas previstas para o período.",
        }
      : mode === "despesas"
        ? {
            label: `Pago no período${escopo}`,
            value: totals.realizadoOutCents,
            negativeIsBad: false,
            support:
              totals.previstoOutCents > 0
                ? `Mais ${brl(totals.previstoOutCents)} previstos para sair.`
                : "Sem saídas previstas para o período.",
          }
        : {
            label: `Resultado do período${escopo}`,
            value: totals.resultCents,
            negativeIsBad: true,
            support:
              totals.projectedResultCents === totals.resultCents
                ? "Nada previsto em aberto no período."
                : `Se todo o previsto se confirmar, fecha em ${brl(totals.projectedResultCents)}.`,
          };

  const negative = negativeIsBad && value < 0;

  return (
    <div className="flex flex-col gap-1">
      <p className="text-overline uppercase text-muted">{label}</p>
      {/*
        Um degrau acima do MetricCard (24/30px) de propósito: é a hierarquia
        que faz o fluxo de caixa "saltar aos olhos" sem virar outdoor. Sobe só
        até 36px porque "R$ 1.234.567,89" a 48px estoura o card no celular.
      */}
      <p
        className={[
          "text-3xl font-bold tabular-nums sm:text-4xl",
          negative ? "text-danger" : "text-text",
        ].join(" ")}
      >
        {brl(value)}
      </p>
      <p className="text-small text-text-2">{support}</p>

      {/* Entradas e saídas do período: os dois números que compõem o de cima.
          Em modo de série única seriam repetição da manchete, então somem. */}
      {(mode === "fluxo" || mode === "comparativo") && (
        <dl className="mt-2 flex flex-wrap gap-x-6 gap-y-1 text-small">
          <div className="flex items-baseline gap-2">
            <dt className="text-text-2">Entradas</dt>
            <dd className="font-semibold tabular-nums text-text">
              {brl(totals.realizadoInCents)}
            </dd>
          </div>
          <div className="flex items-baseline gap-2">
            <dt className="text-text-2">Saídas</dt>
            <dd className="font-semibold tabular-nums text-text">
              {brl(totals.realizadoOutCents)}
            </dd>
          </div>
        </dl>
      )}
    </div>
  );
}

/* ── Repasses: prévia + fechamento do período ─────────────────────────── */

function PayoutPanel({
  professionals,
}: {
  professionals: ProfessionalOption[];
}) {
  const router = useRouter();
  const now = new Date();
  const previousMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const [period, setPeriod] = useState(format(previousMonth, "yyyy-MM"));
  const [preview, setPreview] = useState<PayoutPreviewRow[] | null>(null);
  const [loading, setLoading] = useState<"preview" | "close" | null>(null);

  async function loadPreview() {
    setLoading("preview");
    const res = await getPayoutPreview({ period });
    setLoading(null);
    if (!res.ok || !res.data) {
      toast.error(res.ok ? "Falha ao gerar a prévia." : res.error);
      return;
    }
    setPreview(res.data.rows);
  }

  async function confirmClose() {
    setLoading("close");
    const res = await closePayout({ period });
    setLoading(null);
    if (!res.ok || !res.data) {
      toast.error(res.ok ? "Falha ao fechar." : res.error);
      return;
    }
    toast.success(
      res.data.closed === 0
        ? "Nada a fechar neste período."
        : `${res.data.closed} repasse(s) gerado(s) como despesa prevista.`,
    );
    setPreview(null);
    router.refresh();
  }

  const total = (preview ?? []).reduce((s, r) => s + r.payoutCents, 0);

  return (
    <div className="flex flex-col gap-6">
      <Card className="flex flex-col gap-4 p-6">
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="payout-period">Período de competência</Label>
            <Input
              id="payout-period"
              type="month"
              className="w-44"
              value={period}
              onChange={(e) => {
                setPeriod(e.target.value);
                setPreview(null);
              }}
            />
          </div>
          <Button
            type="button"
            variant="tonal"
            size="md"
            loading={loading === "preview"}
            onClick={loadPreview}
            disabled={!period}
          >
            <HandCoins aria-hidden className="size-4" strokeWidth={1.5} />
            Gerar prévia
          </Button>
        </div>
        <p className="text-xs text-text-2">
          O fechamento calcula o repasse de cada profissional sobre as receitas
          REALIZADAS do período (conforme a regra: percentual ou fixo, base
          bruta ou líquida) e gera a despesa correspondente, já vinculada à
          categoria Repasse. As regras são configuradas em Ajustes, Financeiro.
        </p>
      </Card>

      {preview !== null &&
        (preview.length === 0 ? (
          <EmptyState
            icon={<Wallet strokeWidth={1.5} />}
            title="Nada a repassar neste período"
            description={
              professionals.length === 0
                ? "A clínica ainda não tem profissionais de saúde na equipe."
                : "Sem receitas realizadas no período ou sem regra de repasse ativa. Configure as regras em Ajustes, Financeiro."
            }
          />
        ) : (
          <Card className="p-4 sm:p-6">
            {/*
              Variante de LISTA para o celular (Épico 20, Bloco 4). Antes só
              existia a tabela `min-w-[560px]` dentro de um `overflow-x-auto`:
              em 375px isso é rolar a tela de lado para ler dinheiro, que é o
              último lugar onde se quer adivinhar coluna. Cada profissional
              vira um card com o repasse em destaque e o detalhe embaixo.
              A tabela volta a partir de sm, onde ela cabe de verdade.
            */}
            <ul className="flex flex-col gap-3 sm:hidden">
              {preview.map((row) => (
                <li
                  key={row.professionalId}
                  className="rounded-md border border-border p-3"
                >
                  <div className="flex items-baseline justify-between gap-3">
                    <p className="min-w-0 truncate font-medium">{row.name}</p>
                    <p className="shrink-0 font-bold tabular-nums">
                      {brl(row.payoutCents)}
                    </p>
                  </div>
                  <p className="mt-1 text-sm text-text-2">
                    {row.mode === "PERCENTUAL"
                      ? `${(row.percentBps ?? 0) / 100}% (${PAYOUT_BASE_LABEL[row.base].toLowerCase()})`
                      : `${brl(row.fixedCents ?? 0)} por consulta`}
                  </p>
                  <p className="mt-0.5 text-sm tabular-nums text-muted">
                    {row.count} {row.count === 1 ? "consulta" : "consultas"} ·
                    base{" "}
                    {brl(
                      row.base === "LIQUIDO" ? row.netCents : row.grossCents,
                    )}
                  </p>
                </li>
              ))}
              <li className="flex items-baseline justify-between gap-3 border-t border-border pt-3">
                <span className="font-semibold">Total do período</span>
                <span className="font-bold tabular-nums">{brl(total)}</span>
              </li>
            </ul>

            <div className="hidden overflow-x-auto sm:block">
              <table className="w-full min-w-[560px] border-collapse text-sm">
                <thead>
                  <tr className="border-b-2 border-border text-left text-xs uppercase tracking-wide text-muted">
                    <th scope="col" className="py-2 pr-3 font-semibold">
                      Profissional
                    </th>
                    <th scope="col" className="px-3 py-2 font-semibold">
                      Regra
                    </th>
                    <th
                      scope="col"
                      className="px-3 py-2 text-right font-semibold"
                    >
                      Consultas
                    </th>
                    <th
                      scope="col"
                      className="px-3 py-2 text-right font-semibold"
                    >
                      Base
                    </th>
                    <th
                      scope="col"
                      className="px-3 py-2 text-right font-semibold"
                    >
                      Repasse
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {preview.map((row) => (
                    <tr
                      key={row.professionalId}
                      className="border-b border-border"
                    >
                      <th
                        scope="row"
                        className="py-2.5 pr-3 text-left font-medium"
                      >
                        {row.name}
                      </th>
                      <td className="px-3 py-2.5 text-text-2">
                        {row.mode === "PERCENTUAL"
                          ? `${(row.percentBps ?? 0) / 100}% (${PAYOUT_BASE_LABEL[row.base].toLowerCase()})`
                          : `${brl(row.fixedCents ?? 0)} por consulta`}
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums">
                        {row.count}
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums">
                        {brl(
                          row.base === "LIQUIDO"
                            ? row.netCents
                            : row.grossCents,
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-right font-semibold tabular-nums">
                        {brl(row.payoutCents)}
                      </td>
                    </tr>
                  ))}
                  <tr>
                    <td
                      colSpan={4}
                      className="py-2.5 pr-3 text-right font-semibold"
                    >
                      Total do período
                    </td>
                    <td className="px-3 py-2.5 text-right font-bold tabular-nums">
                      {brl(total)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
            <div className="mt-4 flex justify-end">
              <Button
                type="button"
                className="w-full sm:w-auto"
                loading={loading === "close"}
                onClick={confirmClose}
                disabled={preview.length === 0}
              >
                Fechar repasses de{" "}
                {format(new Date(`${period}-01T12:00:00`), "MMMM 'de' yyyy", {
                  locale: ptBR,
                })}
              </Button>
            </div>
          </Card>
        ))}
    </div>
  );
}
