"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Copy, Link2, ShieldCheck, Trash2, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import {
  SHARE_SCOPE_LABEL,
  type SecondFactorType,
  type ShareScope,
} from "@repo/contracts";
import { Button } from "@repo/ui/button";
import { Card } from "@repo/ui/card";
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
import { createShareLink, revokeShareLink } from "@/lib/actions/share";

export interface ExistingShareLink {
  id: string;
  scope: ShareScope;
  expiresAtISO: string;
}

/** Compartilhar com o paciente: escopo + validade + 2º fator (handoff §7). */
export function ShareDialog({
  patientId,
  patientHasBirthDate,
  entryId,
  existing,
  enabled,
}: {
  patientId: string;
  patientHasBirthDate: boolean;
  entryId: string | null;
  existing: ExistingShareLink[];
  enabled: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [scope, setScope] = useState<ShareScope>("DOCUMENTOS");
  const [days, setDays] = useState("7");
  const [factor, setFactor] = useState<SecondFactorType>("CODIGO");
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<{
    url: string;
    code: string | null;
    semValidade: boolean;
  } | null>(null);
  const [copied, setCopied] = useState(false);

  async function create() {
    setPending(true);
    const res = await createShareLink({
      patientId,
      entryId: entryId ?? undefined,
      scope,
      expiresInDays: Number(days),
      secondFactorType: factor,
    });
    setPending(false);
    if (!res.ok || !res.data) {
      toast.error(res.ok ? "Falha ao gerar link." : res.error);
      return;
    }
    setResult({
      url: res.data.url,
      code: res.data.code,
      semValidade: res.data.temDocumentoSemValidade,
    });
    router.refresh();
  }

  async function revoke(id: string) {
    const res = await revokeShareLink(id);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success("Link revogado.");
    router.refresh();
  }

  return (
    <Card className="p-4">
      <h2 className="mb-3 text-h3 text-text">Compartilhar com o paciente</h2>
      {!enabled && (
        <p className="mb-3 text-xs text-muted">
          Disponível após aprovar e assinar o prontuário.
        </p>
      )}
      <Button
        type="button"
        variant="tonal"
        size="md"
        disabled={!enabled}
        className="w-full"
        onClick={() => {
          setResult(null);
          setOpen(true);
        }}
      >
        <Link2 aria-hidden className="size-4" strokeWidth={1.5} />
        Gerar link seguro
      </Button>

      {existing.length > 0 && (
        <ul className="mt-4 flex flex-col gap-1.5 border-t border-border pt-3">
          {existing.map((l) => (
            <li key={l.id} className="flex items-center justify-between gap-2">
              <span className="min-w-0 truncate text-xs text-text-2">
                {SHARE_SCOPE_LABEL[l.scope]} · expira{" "}
                {new Date(l.expiresAtISO).toLocaleDateString("pt-BR")}
              </span>
              <button
                type="button"
                aria-label="Revogar este link"
                onClick={() => revoke(l.id)}
                className="relative toque-44 inline-flex size-8 shrink-0 items-center justify-center rounded-sm text-danger hover:bg-danger/10 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
              >
                <Trash2 aria-hidden className="size-4" strokeWidth={1.5} />
              </button>
            </li>
          ))}
        </ul>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="text-text">Compartilhar com o paciente</DialogTitle>
            <DialogDescription>
              Link seguro, com verificação de identidade, validade e revogação,
              cada acesso fica registrado.
            </DialogDescription>
          </DialogHeader>

          {result ? (
            <div className="flex flex-col gap-3">
              {result.semValidade && (
                /*
                 * 🔴 O share serve o PDF ASSINADO, e este foi assinado em modo
                 * de teste. Sem este aviso, o médico manda ao paciente um
                 * papel com tarja de teste e descobre pela farmácia.
                 *
                 * `alert` e não `status`: é consequência direta da ação que
                 * ele acabou de tomar, e ele precisa ver antes de copiar o
                 * link. Aviso, não bloqueio — compartilhar documento de teste
                 * é legítimo enquanto o produto está em teste; fazê-lo sem
                 * saber é que não é.
                 */
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-lg border border-warning/40 bg-surface-warning p-3 text-xs text-text"
                >
                  <TriangleAlert
                    aria-hidden
                    className="mt-0.5 size-4 shrink-0 text-warning-strong"
                    strokeWidth={2}
                  />
                  <span>
                    <strong className="font-semibold">
                      Há documento assinado em modo de teste neste link.
                    </strong>{" "}
                    O paciente vai baixar um arquivo sem validade jurídica — não
                    serve na farmácia nem para comprovação.
                  </span>
                </div>
              )}
              <div className="flex gap-2">
                {/* ⚠️ `aria-label` e não um `<Label>` visível: o campo é
                    readonly e o título do diálogo já diz o que é. Sem ele o
                    leitor de tela anuncia "edição em branco" — violação
                    `label` (impacto crítico) medida pelo axe 4.12.1 em Chrome
                    real. Defeito PRÉ-EXISTENTE (idêntico em 32d05f7); entrou
                    no escopo porque o delta trouxe este bloco. */}
                <Input
                  readOnly
                  aria-label="Link de acesso do paciente"
                  value={result.url}
                  className="text-xs"
                  onFocus={(e) => e.currentTarget.select()}
                />
                <Button
                  type="button"
                  variant="secondary"
                  size="lg"
                  className="shrink-0"
                  onClick={async () => {
                    await navigator.clipboard.writeText(
                      result.code
                        ? `${result.url}\nCódigo de acesso: ${result.code}`
                        : result.url,
                    );
                    setCopied(true);
                    toast.success("Copiado. Envie por WhatsApp ou e-mail.");
                    setTimeout(() => setCopied(false), 2000);
                  }}
                >
                  {copied ? (
                    <Check aria-hidden className="size-4" strokeWidth={2} />
                  ) : (
                    <Copy aria-hidden className="size-4" strokeWidth={1.5} />
                  )}
                  Copiar
                </Button>
              </div>
              {result.code && (
                <p className="rounded-md bg-sec-container/40 px-3 py-2.5 text-sm text-text">
                  <ShieldCheck aria-hidden className="mr-1.5 inline size-4 text-primary" strokeWidth={1.5} />
                  Código de acesso: <strong className="tabular-nums">{result.code}</strong>.
                  Informe ao paciente por outro canal. Ele será pedido ao abrir
                  o link.
                </p>
              )}
              <Button type="button" onClick={() => setOpen(false)}>
                Concluir
              </Button>
            </div>
          ) : (
            <div className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="share-scope">O que o paciente vê</Label>
                <Select value={scope} onValueChange={(v) => setScope(v as ShareScope)}>
                  <SelectTrigger id="share-scope">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(Object.keys(SHARE_SCOPE_LABEL) as ShareScope[]).map((s) => (
                      <SelectItem key={s} value={s}>
                        {SHARE_SCOPE_LABEL[s]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {scope === "PRONTUARIO" && (
                  <p className="text-xs text-warning">
                    O prontuário completo inclui hipóteses e raciocínio clínico.
                    Compartilhe apenas se não houver risco (CEM art. 70).
                  </p>
                )}
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="share-days">Validade</Label>
                  <Select value={days} onValueChange={setDays}>
                    <SelectTrigger id="share-days">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {["7", "15", "30"].map((d) => (
                        <SelectItem key={d} value={d}>
                          {d} dias
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="share-factor">Verificação</Label>
                  <Select
                    value={factor}
                    onValueChange={(v) => setFactor(v as SecondFactorType)}
                  >
                    <SelectTrigger id="share-factor">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="CODIGO">Código de 6 dígitos</SelectItem>
                      <SelectItem value="NASCIMENTO" disabled={!patientHasBirthDate}>
                        Data de nascimento
                        {!patientHasBirthDate ? " (sem cadastro)" : ""}
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <DialogFooter>
                <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
                  Cancelar
                </Button>
                <Button type="button" loading={pending} onClick={create}>
                  Gerar link
                </Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </Card>
  );
}
