"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowDownToLine, ArrowUpFromLine, Boxes, Pencil, Plus } from "lucide-react";
import { toast } from "sonner";
import {
  STOCK_REASONS_BY_KIND,
  STOCK_REASON_LABEL,
  STOCK_UNIT_LABEL,
  StockUnitSchema,
  formatQuantity,
  type StockMovementKind,
  type StockMovementReason,
  type StockUnit,
} from "@repo/contracts";
import { isLowStock } from "@repo/core";
import { Badge } from "@repo/ui/badge";
import { Button } from "@repo/ui/button";
import { Card } from "@repo/ui/card";
import { Checkbox } from "@repo/ui/checkbox";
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
import { Textarea } from "@repo/ui/textarea";
import { EmptyState } from "@/components/dashboard/empty-state";
import { InfoHint } from "@/components/dashboard/info-hint";
import { archiveInsumo, registerMovement, saveInsumo } from "@/lib/actions/estoque";

export interface InsumoRow {
  id: string;
  name: string;
  unit: StockUnit;
  unitCostCents: number;
  minQuantity: number;
  categoryId: string | null;
  archived: boolean;
  /** Saldo DERIVADO dos movimentos — calculado no servidor a cada carga. */
  balance: number;
}

export interface CategoryOption {
  id: string;
  name: string;
}

const brl = (cents: number) =>
  (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** "350,00" | "350" → centavos. Mesma regra do financeiro. */
function parseMoney(raw: string): number {
  const n = Number(raw.trim().replace(/\./g, "").replace(",", "."));
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : 0;
}

export function EstoqueClient({
  insumos,
  categories,
}: {
  insumos: InsumoRow[];
  categories: CategoryOption[];
}) {
  const [editing, setEditing] = useState<InsumoRow | null>(null);
  const [moving, setMoving] = useState<{ insumo: InsumoRow; kind: StockMovementKind } | null>(
    null,
  );
  const ativos = insumos.filter((i) => !i.archived);
  const baixos = ativos.filter((i) => isLowStock(i.balance, i.minQuantity));

  if (insumos.length === 0) {
    return (
      <>
        {/* O estoque é OPCIONAL (decisão do épico): o empty state convida, não
            cobra, e explica o que a clínica ganha se usar. */}
        <EmptyState
          icon={<Boxes strokeWidth={1.5} />}
          title="Nenhum insumo cadastrado"
          description="Cadastre o que o consultório consome (medicamento, material, descartável) para acompanhar o saldo e levar o custo para o financeiro. Se a sua clínica não controla insumo, pode ignorar esta tela."
          action={
            <Button type="button" size="md" onClick={() => setEditing(NOVO)}>
              <Plus aria-hidden className="size-4" strokeWidth={1.5} />
              Cadastrar insumo
            </Button>
          }
        />
        {editing && (
          <InsumoDialog
            initial={editing}
            categories={categories}
            onClose={() => setEditing(null)}
          />
        )}
      </>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" size="md" onClick={() => setEditing(NOVO)}>
          <Plus aria-hidden className="size-4" strokeWidth={1.5} />
          Novo insumo
        </Button>
        {baixos.length > 0 && (
          <Badge variant="warning">
            {baixos.length} {baixos.length === 1 ? "insumo baixo" : "insumos baixos"}
          </Badge>
        )}
      </div>

      {/* Lista, não tabela: em 375px uma tabela de 5 colunas viraria rolagem
          lateral para ler saldo — e saldo é o que a pessoa veio ver. */}
      <ul className="flex flex-col gap-2">
        {ativos.map((i) => {
          const baixo = isLowStock(i.balance, i.minQuantity);
          return (
            <li key={i.id}>
              <Card className="flex flex-wrap items-center gap-x-4 gap-y-3 p-4">
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 text-label text-text">
                    {i.name}
                    {baixo && <Badge variant="warning">Estoque baixo</Badge>}
                  </p>
                  <p className="mt-0.5 text-small text-text-2">
                    {i.unitCostCents > 0
                      ? `${brl(i.unitCostCents)} por ${STOCK_UNIT_LABEL[i.unit]}`
                      : "Sem custo cadastrado"}
                    {i.minQuantity > 0 && ` · mínimo ${i.minQuantity}`}
                  </p>
                </div>

                <p
                  className={[
                    "shrink-0 text-2xl font-bold tabular-nums",
                    baixo ? "text-warning" : "text-text",
                  ].join(" ")}
                >
                  {i.balance}
                  <span className="ml-1 text-small font-normal text-text-2">
                    {STOCK_UNIT_LABEL[i.unit]}
                  </span>
                </p>

                <div className="flex shrink-0 items-center gap-1">
                  <Button
                    type="button"
                    variant="secondary"
                    size="md"
                    onClick={() => setMoving({ insumo: i, kind: "ENTRADA" })}
                  >
                    <ArrowDownToLine aria-hidden className="size-4" strokeWidth={1.5} />
                    Entrada
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    size="md"
                    disabled={i.balance <= 0}
                    onClick={() => setMoving({ insumo: i, kind: "SAIDA" })}
                  >
                    <ArrowUpFromLine aria-hidden className="size-4" strokeWidth={1.5} />
                    Baixa
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={`Editar ${i.name}`}
                    onClick={() => setEditing(i)}
                  >
                    <Pencil aria-hidden className="size-4" strokeWidth={1.5} />
                  </Button>
                </div>
              </Card>
            </li>
          );
        })}
      </ul>

      {editing && (
        <InsumoDialog
          initial={editing}
          categories={categories}
          onClose={() => setEditing(null)}
        />
      )}
      {moving && (
        <MovementDialog
          insumo={moving.insumo}
          kind={moving.kind}
          onClose={() => setMoving(null)}
        />
      )}
    </div>
  );
}

const NOVO: InsumoRow = {
  id: "",
  name: "",
  unit: "UNIDADE",
  unitCostCents: 0,
  minQuantity: 0,
  categoryId: null,
  archived: false,
  balance: 0,
};

/* ── Cadastro ─────────────────────────────────────────────────────────── */

function InsumoDialog({
  initial,
  categories,
  onClose,
}: {
  initial: InsumoRow;
  categories: CategoryOption[];
  onClose: () => void;
}) {
  const router = useRouter();
  const [name, setName] = useState(initial.name);
  const [unit, setUnit] = useState<StockUnit>(initial.unit);
  const [custo, setCusto] = useState(
    initial.unitCostCents ? (initial.unitCostCents / 100).toFixed(2).replace(".", ",") : "",
  );
  const [minimo, setMinimo] = useState(String(initial.minQuantity || ""));
  const [categoryId, setCategoryId] = useState(initial.categoryId ?? "");
  const [pending, setPending] = useState(false);

  async function salvar() {
    if (!name.trim()) return;
    setPending(true);
    const res = await saveInsumo({
      id: initial.id || undefined,
      name: name.trim(),
      unit,
      unitCostCents: parseMoney(custo),
      minQuantity: Number(minimo) || 0,
      categoryId: categoryId || undefined,
    });
    setPending(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success(initial.id ? "Insumo atualizado." : "Insumo cadastrado.");
    onClose();
    router.refresh();
  }

  async function arquivar() {
    setPending(true);
    const res = await archiveInsumo({ id: initial.id, archived: true });
    setPending(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success("Insumo arquivado.");
    onClose();
    router.refresh();
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="text-text">
            {initial.id ? "Editar insumo" : "Novo insumo"}
          </DialogTitle>
          <DialogDescription>
            O saldo não se digita: ele vem das entradas e baixas registradas.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="insumo-nome">Nome</Label>
          <Input
            id="insumo-nome"
            value={name}
            maxLength={80}
            placeholder="Ex.: Luva de procedimento M"
            onChange={(e) => setName(e.target.value)}
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="insumo-unidade">Unidade</Label>
            <Select value={unit} onValueChange={(v) => setUnit(v as StockUnit)}>
              <SelectTrigger id="insumo-unidade">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {StockUnitSchema.options.map((u) => (
                  <SelectItem key={u} value={u}>
                    {STOCK_UNIT_LABEL[u]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="insumo-custo">
              Custo por unidade{" "}
              <span className="font-normal text-muted">(opcional)</span>
            </Label>
            <Input
              id="insumo-custo"
              inputMode="decimal"
              value={custo}
              placeholder="0,00"
              onChange={(e) => setCusto(e.target.value)}
            />
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="insumo-minimo" className="flex items-center gap-1.5">
              Avisar abaixo de
              <InfoHint label="Para que serve o mínimo">
                Quando o saldo chega nesse número, o insumo aparece marcado como
                estoque baixo. Deixe em branco (ou zero) para não receber aviso
                nenhum deste item.
              </InfoHint>
            </Label>
            <Input
              id="insumo-minimo"
              type="number"
              inputMode="numeric"
              min={0}
              value={minimo}
              placeholder="0"
              onChange={(e) => setMinimo(e.target.value)}
            />
          </div>
          {categories.length > 0 && (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="insumo-categoria">Categoria da despesa</Label>
              <Select value={categoryId || undefined} onValueChange={setCategoryId}>
                <SelectTrigger id="insumo-categoria">
                  <SelectValue placeholder="Padrão" />
                </SelectTrigger>
                <SelectContent>
                  {categories.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
        </div>

        <DialogFooter>
          {initial.id && (
            <Button
              type="button"
              variant="ghost"
              className="mr-auto text-danger hover:bg-danger/10"
              onClick={arquivar}
            >
              Arquivar
            </Button>
          )}
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="button" loading={pending} disabled={!name.trim()} onClick={salvar}>
            Salvar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ── Movimento ────────────────────────────────────────────────────────── */

function MovementDialog({
  insumo,
  kind,
  onClose,
}: {
  insumo: InsumoRow;
  kind: StockMovementKind;
  onClose: () => void;
}) {
  const router = useRouter();
  const motivos = STOCK_REASONS_BY_KIND[kind];
  const [reason, setReason] = useState<StockMovementReason>(motivos[0]!);
  const [qtd, setQtd] = useState("");
  const [note, setNote] = useState("");
  const [postToFinance, setPostToFinance] = useState(kind === "SAIDA");
  const [pending, setPending] = useState(false);

  const quantity = Number(qtd) || 0;
  const custo = quantity * insumo.unitCostCents;
  // O mesmo cálculo do servidor: ajuste de inventário nunca vira custo.
  const viraCusto =
    kind === "SAIDA" && reason !== "AJUSTE_INVENTARIO" && postToFinance && custo > 0;
  const excede = kind === "SAIDA" && quantity > insumo.balance;

  async function registrar() {
    if (quantity <= 0 || excede) return;
    setPending(true);
    const res = await registerMovement({
      insumoId: insumo.id,
      kind,
      reason,
      quantity,
      note: note.trim() || undefined,
      postToFinance,
    });
    setPending(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success(
      res.data?.costCents
        ? `Baixa registrada. ${brl(res.data.costCents)} lançados no financeiro.`
        : "Movimento registrado.",
    );
    onClose();
    router.refresh();
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="text-text">
            {kind === "ENTRADA" ? "Entrada de" : "Baixa de"} {insumo.name}
          </DialogTitle>
          <DialogDescription>
            Saldo atual: {formatQuantity(insumo.balance, insumo.unit)}.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="mov-qtd">Quantidade</Label>
            <Input
              id="mov-qtd"
              type="number"
              inputMode="numeric"
              min={1}
              autoFocus
              value={qtd}
              onChange={(e) => setQtd(e.target.value)}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="mov-motivo">Motivo</Label>
            <Select
              value={reason}
              onValueChange={(v) => setReason(v as StockMovementReason)}
            >
              <SelectTrigger id="mov-motivo">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {motivos.map((r) => (
                  <SelectItem key={r} value={r}>
                    {STOCK_REASON_LABEL[r]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        {/* O erro aparece ANTES de tentar salvar: o servidor recusa igual, mas
            descobrir só depois de clicar é atrito à toa. */}
        {excede && (
          <p className="text-small text-danger">
            Saldo insuficiente: há {insumo.balance} em estoque. Lance a entrada que
            faltou antes de dar a baixa.
          </p>
        )}

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="mov-nota">
            Observação <span className="font-normal text-muted">(opcional)</span>
          </Label>
          <Textarea
            id="mov-nota"
            rows={2}
            maxLength={300}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </div>

        {kind === "SAIDA" && reason !== "AJUSTE_INVENTARIO" && (
          <label className="flex cursor-pointer items-start gap-2.5 rounded-md border border-input-border bg-input-bg p-3">
            <Checkbox
              checked={postToFinance}
              onCheckedChange={(c) => setPostToFinance(c === true)}
              className="mt-0.5"
            />
            <span className="text-small leading-relaxed text-text">
              Lançar o custo no financeiro
              {custo > 0 && (
                <strong className="text-text"> ({brl(custo)})</strong>
              )}
              {insumo.unitCostCents === 0 && (
                <span className="block text-text-2">
                  Este insumo não tem custo cadastrado, então nada será lançado.
                </span>
              )}
            </span>
          </label>
        )}

        <DialogFooter>
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            type="button"
            loading={pending}
            disabled={quantity <= 0 || excede}
            onClick={registrar}
          >
            {viraCusto
              ? `Registrar e lançar ${brl(custo)}`
              : kind === "ENTRADA"
                ? "Registrar entrada"
                : "Registrar baixa"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
