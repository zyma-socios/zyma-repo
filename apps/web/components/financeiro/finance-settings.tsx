"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Archive, ArchiveRestore, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  ACCOUNT_KIND_LABEL,
  AccountKindSchema,
  PAYOUT_BASE_LABEL,
  PAYOUT_MODE_LABEL,
  PayoutBaseSchema,
  PayoutModeSchema,
  type AccountKind,
  type ApptType,
  type FinanceType,
  type PayoutBase,
  type PayoutMode,
} from "@repo/contracts";
import { Badge } from "@repo/ui/badge";
import { Button } from "@repo/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@repo/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@repo/ui/dialog";
import { Input } from "@repo/ui/input";
import { Label } from "@repo/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@repo/ui/select";
import {
  archiveFinanceAccount,
  deleteFinanceCategory,
  deletePayoutRule,
  upsertFinanceAccount,
  upsertFinanceCategory,
  upsertPayoutRule,
} from "@/lib/actions/financeiro";
import { PricingCard } from "@/components/ajustes/pricing-card";
import { InfoHint } from "@/components/dashboard/info-hint";
import { brl, parseMoneyInput, type ProfessionalOption } from "./types";

/**
 * Ajustes → Financeiro (Épico 12): contas (com taxa de cartão), categorias,
 * regras de repasse e preços por tipo de consulta (v1). Actions revalidam
 * o RBAC no server.
 */

interface AccountRow {
  id: string;
  name: string;
  kind: AccountKind;
  cardFeeBps: number | null;
  archived: boolean;
  initialCents: number;
  balanceCents: number;
}

interface CategoryRow {
  id: string;
  name: string;
  type: FinanceType;
  system: boolean;
  archived: boolean;
}

interface RuleRow {
  id: string;
  professionalId: string;
  professionalName: string;
  mode: PayoutMode;
  percentBps: number | null;
  fixedCents: number | null;
  base: PayoutBase;
  active: boolean;
}

export function FinanceSettings({
  accounts,
  categories,
  rules,
  professionals,
  initialPricing,
}: {
  accounts: AccountRow[];
  categories: CategoryRow[];
  rules: RuleRow[];
  professionals: ProfessionalOption[];
  initialPricing: Partial<Record<ApptType, number>>;
}) {
  const router = useRouter();
  const [accountTarget, setAccountTarget] = useState<AccountRow | "new" | null>(null);
  const [categoryTarget, setCategoryTarget] = useState<CategoryRow | "new" | null>(null);
  const [ruleTarget, setRuleTarget] = useState<RuleRow | "new" | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  async function toggleArchive(account: AccountRow) {
    setBusyId(account.id);
    const res = await archiveFinanceAccount({ id: account.id, archived: !account.archived });
    setBusyId(null);
    if (!res.ok) return void toast.error(res.error);
    toast.success(account.archived ? "Conta reativada." : "Conta arquivada.");
    router.refresh();
  }

  async function removeCategory(category: CategoryRow) {
    setBusyId(category.id);
    const res = await deleteFinanceCategory({ id: category.id });
    setBusyId(null);
    if (!res.ok) return void toast.error(res.error);
    // O servidor ARQUIVA quando a categoria já tem lançamentos. Dizer
    // "removida" nesse caso é mentira: a categoria continua na lista, agora
    // marcada como arquivada (Épico 20, Bloco 5.1).
    if (res.data?.archived) {
      const n = res.data.transactions;
      toast.success(
        `Categoria arquivada. Ela tem ${n} ${n === 1 ? "lançamento" : "lançamentos"} e some das listas novas, mas continua no histórico.`,
      );
    } else {
      toast.success("Categoria excluída.");
    }
    router.refresh();
  }

  async function removeRule(rule: RuleRow) {
    setBusyId(rule.id);
    const res = await deletePayoutRule({ id: rule.id });
    setBusyId(null);
    if (!res.ok) return void toast.error(res.error);
    toast.success("Regra de repasse removida.");
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-6">
      {/* Título/breadcrumb vêm do PageHeader na página (server). */}

      {/* ── Contas ─────────────────────────────────────────────────────── */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-3">
            <div>
              <CardTitle className="flex items-center gap-1.5">
                Contas
                {/* Ninguém procura "arquivar" quando quer apagar: a ajuda
                    explica que excluir conta não existe (Épico 16). */}
                <InfoHint label="Por que a conta é arquivada e não excluída">
                  Conta não é excluída, só arquivada: os lançamentos antigos
                  continuam no histórico e a conta sai das opções de novo
                  lançamento, baixa e transferência. O saldo dela também deixa
                  de contar no consolidado, e é preciso manter ao menos uma
                  conta ativa.
                </InfoHint>
              </CardTitle>
              <CardDescription>
                Caixa, banco e maquininha. Taxa de cartão entra como custo na
                baixa de recebimentos por cartão.
              </CardDescription>
            </div>
            <Button type="button" size="md" onClick={() => setAccountTarget("new")}>
              <Plus aria-hidden className="size-4" strokeWidth={1.5} />
              Nova conta
            </Button>
          </div>
        </CardHeader>
        <CardContent className="flex flex-col divide-y divide-border">
          {accounts.map((account) => (
            <div key={account.id} className="flex flex-wrap items-center gap-3 py-3 first:pt-0 last:pb-0">
              <div className="min-w-0 flex-1">
                <p className="font-medium">
                  {account.name}
                  {account.archived && (
                    <span className="ml-2 text-xs text-muted">(arquivada)</span>
                  )}
                </p>
                <p className="text-xs text-text-2">
                  {ACCOUNT_KIND_LABEL[account.kind]}
                  {" · saldo inicial "}
                  {brl(account.initialCents)}
                  {account.cardFeeBps
                    ? ` · taxa de cartão ${(account.cardFeeBps / 100).toFixed(2)}%`
                    : ""}
                </p>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-label={`Editar conta ${account.name}`}
                onClick={() => setAccountTarget(account)}
              >
                <Pencil aria-hidden className="size-4" strokeWidth={1.5} />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                loading={busyId === account.id}
                onClick={() => toggleArchive(account)}
              >
                {account.archived ? (
                  <ArchiveRestore aria-hidden className="size-4" strokeWidth={1.5} />
                ) : (
                  <Archive aria-hidden className="size-4" strokeWidth={1.5} />
                )}
                {account.archived ? "Reativar" : "Arquivar"}
              </Button>
            </div>
          ))}
        </CardContent>
      </Card>

      {/* ── Categorias ─────────────────────────────────────────────────── */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-3">
            <div>
              <CardTitle className="flex items-center gap-1.5">
                Categorias
                {/* "Categoria do sistema" não dizia nada a quem usa: o que ela
                    impede está no server (não renomeia, não exclui). */}
                <InfoHint label="O que são as categorias padrão">
                  As categorias padrão (Consultas, Repasse e outras) são criadas
                  pelo sistema no primeiro acesso ao financeiro. Elas não podem
                  ser renomeadas nem excluídas, porque os lançamentos
                  automáticos de consulta e de repasse dependem delas. Uma
                  categoria criada por você que já tenha lançamentos não é
                  apagada: ela sai da lista e o histórico continua com ela.
                </InfoHint>
              </CardTitle>
              <CardDescription>
                Plano de contas dos lançamentos. As categorias do sistema não
                podem ser removidas.
              </CardDescription>
            </div>
            <Button type="button" size="md" variant="tonal" onClick={() => setCategoryTarget("new")}>
              <Plus aria-hidden className="size-4" strokeWidth={1.5} />
              Nova categoria
            </Button>
          </div>
        </CardHeader>
        {/*
          Épico 20, Bloco 5.2: o servidor sempre bloqueou RENOMEAR categoria do
          sistema (financeiro.ts), mas a UI nunca ofereceu renomear categoria
          nenhuma — a trava protegia uma ação que não existia, e o
          CategoryDialog já sabia editar sem que nada o abrisse com um id.
          Decisão: EXPOR o renomear (clicar no chip) em vez de remover a trava.
          A trava é correta (os lançamentos automáticos de consulta e repasse
          dependem do nome das categorias padrão) e o caminho de edição já
          estava escrito; o que faltava era a porta.

          Chip de 44px de altura: o renomear é o próprio chip (alvo largo) e o
          excluir é um botão real de 44px ao lado, sem sobreposição de áreas
          invisíveis — dois ::after de 44px encostados causam toque errado.
        */}
        <CardContent className="flex flex-wrap items-center gap-x-3 gap-y-1">
          {categories.map((category) => {
            const badge = (
              <Badge variant={category.type === "RECEITA" ? "success" : "warning"}>
                {category.name}
              </Badge>
            );
            return (
              <span key={category.id} className="inline-flex min-h-11 items-center gap-1">
                {category.system ? (
                  badge
                ) : (
                  <button
                    type="button"
                    aria-label={`Renomear categoria ${category.name}`}
                    onClick={() => setCategoryTarget(category)}
                    className="inline-flex min-h-11 items-center rounded-sm px-0.5 transition-opacity hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {badge}
                  </button>
                )}
                {!category.system && (
                  <button
                    type="button"
                    aria-label={`Remover categoria ${category.name}`}
                    disabled={busyId === category.id}
                    onClick={() => removeCategory(category)}
                    className="inline-flex size-11 items-center justify-center rounded-sm text-muted transition-colors hover:text-danger focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40"
                  >
                    <Trash2 aria-hidden className="size-4" strokeWidth={1.5} />
                  </button>
                )}
              </span>
            );
          })}
        </CardContent>
      </Card>

      {/* ── Regras de repasse ──────────────────────────────────────────── */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-3">
            <div>
              <CardTitle>Repasses</CardTitle>
              <CardDescription>
                Percentual da receita ou valor fixo por consulta, por
                profissional. O fechamento mensal fica em Financeiro, Repasses.
              </CardDescription>
            </div>
            <Button
              type="button"
              size="md"
              variant="tonal"
              onClick={() => setRuleTarget("new")}
              disabled={professionals.length === 0}
            >
              <Plus aria-hidden className="size-4" strokeWidth={1.5} />
              Nova regra
            </Button>
          </div>
        </CardHeader>
        <CardContent className="flex flex-col divide-y divide-border">
          {rules.length === 0 ? (
            <p className="text-sm text-text-2">
              {professionals.length === 0
                ? "Convide profissionais de saúde para configurar repasses."
                : "Nenhuma regra ainda. Sem regra, o fechamento não gera repasse."}
            </p>
          ) : (
            rules.map((rule) => (
              <div key={rule.id} className="flex flex-wrap items-center gap-3 py-3 first:pt-0 last:pb-0">
                <div className="min-w-0 flex-1">
                  <p className="font-medium">
                    {rule.professionalName}
                    {!rule.active && (
                      <span className="ml-2 text-xs text-muted">(inativa)</span>
                    )}
                  </p>
                  <p className="text-xs text-text-2">
                    {rule.mode === "PERCENTUAL"
                      ? `${((rule.percentBps ?? 0) / 100).toFixed(2)}% · ${PAYOUT_BASE_LABEL[rule.base].toLowerCase()}`
                      : `${brl(rule.fixedCents ?? 0)} por consulta realizada`}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  aria-label={`Editar regra de ${rule.professionalName}`}
                  onClick={() => setRuleTarget(rule)}
                >
                  <Pencil aria-hidden className="size-4" strokeWidth={1.5} />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  loading={busyId === rule.id}
                  onClick={() => removeRule(rule)}
                >
                  <Trash2 aria-hidden className="size-4" strokeWidth={1.5} />
                  Remover
                </Button>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      {/* ── Preços por tipo (v1) ───────────────────────────────────────── */}
      <PricingCard initial={initialPricing} />

      {/*
        B68: os três são MONTADOS por abertura, não escondidos com
        `open={false}`. Ver o bloco no `AccountDialog` — aqui a guarda de
        sincronia não estava errada por sorte (a identidade passava por `null`
        ao fechar), mas era uma guarda a mais para manter certa em cada um dos
        três, e a mesma classe de defeito já havia mordido os diálogos do
        ledger. Montar por alvo tira o estado derivado do render inteiro.
      */}
      {accountTarget ? (
        <AccountDialog target={accountTarget} onOpenChange={() => setAccountTarget(null)} />
      ) : null}
      {categoryTarget ? (
        <CategoryDialog target={categoryTarget} onOpenChange={() => setCategoryTarget(null)} />
      ) : null}
      {ruleTarget ? (
        <RuleDialog
          target={ruleTarget}
          professionals={professionals}
          onOpenChange={() => setRuleTarget(null)}
        />
      ) : null}
    </div>
  );
}

/* ── Dialogs ──────────────────────────────────────────────────────────── */

/**
 * B68 — OS DIÁLOGOS DE AJUSTES SÃO MONTADOS POR ABERTURA.
 *
 * Os três (conta, categoria, regra) sincronizavam os campos com o alvo por uma
 * guarda de estado derivado no corpo do render, com uma identidade composta
 * (`null` fechado · `"new"` criando · o id editando). Ela funcionava — a
 * identidade passava por `null` ao fechar, então reabrir a MESMA linha
 * ressincronizava —, mas eram três guardas a manter certas, e a versão sem o
 * `null` na identidade é justamente o defeito que mordeu os diálogos do ledger
 * (`transaction-dialogs.tsx`, B68): lá `if (row && …)` pulava o fechamento e a
 * reabertura da mesma linha trazia dado velho.
 *
 * Montar por alvo (`{accountTarget ? <AccountDialog … /> : null}`) elimina a
 * classe inteira: abertura = montagem, e `useState` sincroniza na montagem sem
 * guarda nenhuma. `target` chega não-nulo por contrato; `"new"` continua sendo
 * o alvo do caminho de criação. Custo de transição: nenhum — o `Dialog` de
 * `@repo/ui` só tem `data-[state=open]:animate-in`, não há animação de saída.
 */
function AccountDialog({
  target,
  onOpenChange,
}: {
  /** Conta em edição ou `"new"`. Não-nulo: o pai monta só quando há alvo. */
  target: AccountRow | "new";
  onOpenChange: (o: boolean) => void;
}) {
  const router = useRouter();
  const editing = target === "new" ? null : target;
  const [name, setName] = useState(editing?.name ?? "");
  const [kind, setKind] = useState<AccountKind>(editing?.kind ?? "BANCO");
  const [initial, setInitial] = useState(() =>
    editing ? (editing.initialCents / 100).toFixed(2) : "",
  );
  const [fee, setFee] = useState(() =>
    editing?.cardFeeBps ? (editing.cardFeeBps / 100).toFixed(2) : "",
  );
  const [loading, setLoading] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const initialCents = initial.trim() ? parseMoneyInput(initial) : 0;
    if (initialCents === null) return void toast.error("Saldo inicial inválido.");
    const feeNumber = fee.trim() ? Number(fee.replace(",", ".")) : null;
    if (feeNumber !== null && (Number.isNaN(feeNumber) || feeNumber < 0 || feeNumber > 30)) {
      return void toast.error("Taxa de cartão inválida (0 a 30%).");
    }
    setLoading(true);
    const res = await upsertFinanceAccount({
      ...(editing ? { id: editing.id } : {}),
      name: name.trim(),
      kind,
      initialCents,
      cardFeeBps: feeNumber === null ? null : Math.round(feeNumber * 100),
    });
    setLoading(false);
    if (!res.ok) return void toast.error(res.error);
    toast.success(editing ? "Conta atualizada." : "Conta criada.");
    onOpenChange(false);
    router.refresh();
  }

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="text-text">
            {editing ? "Editar conta" : "Nova conta"}
          </DialogTitle>
          <DialogDescription>
            O saldo inicial entra no consolidado. A taxa de cartão é aplicada
            nas baixas por cartão nesta conta.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="acc-name">Nome</Label>
            <Input
              id="acc-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex.: Banco principal"
              maxLength={60}
              required
              autoFocus
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="acc-kind">Tipo</Label>
            <Select value={kind} onValueChange={(v) => setKind(v as AccountKind)}>
              <SelectTrigger id="acc-kind" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {AccountKindSchema.options.map((k) => (
                  <SelectItem key={k} value={k}>
                    {ACCOUNT_KIND_LABEL[k]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="acc-initial">Saldo inicial (R$)</Label>
              <Input
                id="acc-initial"
                inputMode="decimal"
                placeholder="0,00"
                value={initial}
                onChange={(e) => setInitial(e.target.value)}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="acc-fee" className="flex items-center gap-1.5">
                Taxa de cartão (%)
                <InfoHint label="Como a taxa de cartão é usada">
                  Informe a taxa da maquininha em porcentagem, como aparece no
                  extrato (por exemplo 3,49). Ela é descontada quando um
                  recebimento por cartão recebe baixa nesta conta, e o valor
                  cheio menos a taxa é o líquido que de fato entra.
                </InfoHint>
              </Label>
              <Input
                id="acc-fee"
                inputMode="decimal"
                placeholder="Ex.: 3,49"
                value={fee}
                onChange={(e) => setFee(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            <Button type="submit" loading={loading} disabled={name.trim().length === 0}>
              Salvar conta
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Montado por abertura, com alvo não-nulo — ver `AccountDialog` (B68). */
function CategoryDialog({
  target,
  onOpenChange,
}: {
  /** Categoria em edição ou `"new"`. Não-nulo por contrato com o pai. */
  target: CategoryRow | "new";
  onOpenChange: (o: boolean) => void;
}) {
  const router = useRouter();
  const editing = target === "new" ? null : target;
  const [name, setName] = useState(editing?.name ?? "");
  const [type, setType] = useState<"RECEITA" | "DESPESA">(
    editing && editing.type !== "TRANSFERENCIA" ? editing.type : "DESPESA",
  );
  const [loading, setLoading] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    const res = await upsertFinanceCategory({
      ...(editing ? { id: editing.id } : {}),
      name: name.trim(),
      type,
    });
    setLoading(false);
    if (!res.ok) return void toast.error(res.error);
    toast.success(editing ? "Categoria atualizada." : "Categoria criada.");
    onOpenChange(false);
    router.refresh();
  }

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="text-text">
            {editing ? "Editar categoria" : "Nova categoria"}
          </DialogTitle>
        </DialogHeader>
        <form onSubmit={submit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="cat-name">Nome</Label>
            <Input
              id="cat-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={60}
              required
              autoFocus
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="cat-type">Tipo</Label>
            {/* Editando, o tipo é só leitura: `upsertFinanceCategory` grava
                apenas o nome no update, e trocar receita↔despesa
                reclassificaria todo lançamento já feito com esta categoria. */}
            <Select
              value={type}
              onValueChange={(v) => setType(v as "RECEITA" | "DESPESA")}
              disabled={!!editing}
            >
              <SelectTrigger id="cat-type" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="RECEITA">Receita</SelectItem>
                <SelectItem value="DESPESA">Despesa</SelectItem>
              </SelectContent>
            </Select>
            {editing && (
              <p className="text-sm text-muted">
                O tipo não muda depois de criada: os lançamentos já feitos com
                esta categoria mudariam de lado no resumo.
              </p>
            )}
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            <Button type="submit" loading={loading} disabled={name.trim().length === 0}>
              Salvar categoria
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Montado por abertura, com alvo não-nulo — ver `AccountDialog` (B68). */
function RuleDialog({
  target,
  professionals,
  onOpenChange,
}: {
  /** Regra em edição ou `"new"`. Não-nulo por contrato com o pai. */
  target: RuleRow | "new";
  professionals: ProfessionalOption[];
  onOpenChange: (o: boolean) => void;
}) {
  const router = useRouter();
  const editing = target === "new" ? null : target;
  const [professionalId, setProfessionalId] = useState(
    editing?.professionalId ?? professionals[0]?.id ?? "",
  );
  const [mode, setMode] = useState<PayoutMode>(editing?.mode ?? "PERCENTUAL");
  const [percent, setPercent] = useState(() =>
    editing?.percentBps ? (editing.percentBps / 100).toFixed(2) : "",
  );
  const [fixed, setFixed] = useState(() =>
    editing?.fixedCents ? (editing.fixedCents / 100).toFixed(2) : "",
  );
  const [base, setBase] = useState<PayoutBase>(editing?.base ?? "BRUTO");
  const [loading, setLoading] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    let percentBps: number | null = null;
    let fixedCents: number | null = null;
    if (mode === "PERCENTUAL") {
      const value = Number(percent.replace(",", "."));
      if (Number.isNaN(value) || value <= 0 || value > 100) {
        return void toast.error("Informe um percentual entre 0 e 100.");
      }
      percentBps = Math.round(value * 100);
    } else {
      fixedCents = parseMoneyInput(fixed);
      if (fixedCents === null || fixedCents === 0) {
        return void toast.error("Informe o valor fixo por consulta.");
      }
    }
    setLoading(true);
    const res = await upsertPayoutRule({
      professionalId,
      mode,
      percentBps,
      fixedCents,
      base,
      active: editing?.active ?? true,
    });
    setLoading(false);
    if (!res.ok) return void toast.error(res.error);
    toast.success("Regra de repasse salva.");
    onOpenChange(false);
    router.refresh();
  }

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="text-text">
            {editing ? "Editar regra de repasse" : "Nova regra de repasse"}
          </DialogTitle>
          <DialogDescription>
            Aplicada no fechamento mensal sobre as receitas realizadas do
            período vinculadas ao profissional.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="rule-prof">Profissional</Label>
            <Select
              value={professionalId}
              onValueChange={setProfessionalId}
              disabled={!!editing}
            >
              <SelectTrigger id="rule-prof" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {professionals.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="rule-mode">Modelo</Label>
            <Select value={mode} onValueChange={(v) => setMode(v as PayoutMode)}>
              <SelectTrigger id="rule-mode" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PayoutModeSchema.options.map((m) => (
                  <SelectItem key={m} value={m}>
                    {PAYOUT_MODE_LABEL[m]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {mode === "PERCENTUAL" ? (
            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="rule-percent">Percentual (%)</Label>
                <Input
                  id="rule-percent"
                  inputMode="decimal"
                  placeholder="Ex.: 60"
                  value={percent}
                  onChange={(e) => setPercent(e.target.value)}
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="rule-base" className="flex items-center gap-1.5">
                  Base de cálculo
                  <InfoHint label="Diferença entre base bruta e base líquida">
                    Bruta aplica o percentual sobre o valor cheio da consulta.
                    Líquida aplica depois de descontar a taxa de cartão da conta
                    que recebeu, então o profissional recebe um pouco menos
                    quando o paciente paga no cartão.
                  </InfoHint>
                </Label>
                <Select value={base} onValueChange={(v) => setBase(v as PayoutBase)}>
                  <SelectTrigger id="rule-base" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {PayoutBaseSchema.options.map((b) => (
                      <SelectItem key={b} value={b}>
                        {PAYOUT_BASE_LABEL[b]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="rule-fixed">Valor por consulta (R$)</Label>
              <Input
                id="rule-fixed"
                inputMode="decimal"
                placeholder="Ex.: 120,00"
                value={fixed}
                onChange={(e) => setFixed(e.target.value)}
              />
            </div>
          )}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            <Button type="submit" loading={loading} disabled={!professionalId}>
              Salvar regra
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
