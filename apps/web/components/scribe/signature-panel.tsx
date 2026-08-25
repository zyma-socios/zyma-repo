"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { BadgeCheck, FileSignature, Link2 } from "lucide-react";
import { toast } from "sonner";
import {
  DOCUMENT_KIND_LABEL,
  KNOWN_PSC_PROVIDERS,
  pscLabel,
  type DocumentKind,
  type PscProvider,
} from "@repo/contracts";
import { Badge } from "@repo/ui/badge";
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
import {
  signDocument,
  signProntuario,
  startSignatureAuth,
} from "@/lib/actions/signature";
// CRM agora mora no perfil (Épico 20); aqui é só um atalho para quem ainda
// não preencheu e está tentando conectar o certificado.
import { updateMyCrm } from "@/lib/actions/profile";

export interface SignableDocument {
  id: string;
  kind: DocumentKind;
  title: string;
  status: "NAO_ASSINADO" | "ASSINADO" | "ERRO";
  signedAtISO: string | null;
}

/**
 * Assinatura digital ICP-Brasil (Épico 5) — pós-aprovação, opcional por
 * documento. Desconectado: dialog explica o certificado em nuvem (Bird ID
 * etc.) e redireciona ao PSC ("modo plantão"). Conectado: assina o
 * prontuário e cada documento; erros têm retry.
 */
export function SignaturePanel({
  sessionId,
  entry,
  documents,
  connected,
  provider,
  expiresAtISO,
  hasCrm,
}: {
  sessionId: string;
  entry: { id: string; icpSignedAtISO: string | null } | null;
  documents: SignableDocument[];
  connected: boolean;
  provider: string | null;
  expiresAtISO: string | null;
  hasCrm: boolean;
}) {
  const router = useRouter();
  const [connectOpen, setConnectOpen] = useState(false);
  const [psc, setPsc] = useState<PscProvider>("BIRDID");
  const [crm, setCrm] = useState("");
  const [busy, setBusy] = useState<string | null>(null);

  async function connect() {
    setBusy("connect");
    if (!hasCrm) {
      const crmRes = await updateMyCrm({ crm });
      if (!crmRes.ok) {
        setBusy(null);
        toast.error(crmRes.error);
        return;
      }
    }
    const res = await startSignatureAuth({
      pscName: psc,
      from: `/encontros/${sessionId}/revisao`,
    });
    if (!res.ok || !res.data) {
      setBusy(null);
      toast.error(res.ok ? "Falha ao iniciar a conexão." : res.error);
      return;
    }
    // Redirect ao PSC (mock volta instantaneamente pelo callback).
    window.location.href = res.data.url;
  }

  async function onSignProntuario() {
    if (!entry) return;
    setBusy("entry");
    const res = await signProntuario({ entryId: entry.id });
    setBusy(null);
    if (!res.ok) return void toast.error(res.error);
    toast.success("Prontuário assinado digitalmente.");
    router.refresh();
  }

  async function onSignDocument(doc: SignableDocument) {
    setBusy(doc.id);
    const res = await signDocument({ documentId: doc.id });
    setBusy(null);
    if (!res.ok) return void toast.error(res.error);
    toast.success(`${DOCUMENT_KIND_LABEL[doc.kind]} assinado digitalmente.`);
    router.refresh();
  }

  return (
    <Card className="p-4">
      <h2 className="mb-1 inline-flex items-center gap-1.5 text-h3 text-text">
        <FileSignature aria-hidden className="size-4 text-primary" strokeWidth={1.5} />
        Assinatura digital (ICP-Brasil)
      </h2>

      {!connected ? (
        <>
          <p className="mb-3 text-xs text-text-2">
            Conecte seu certificado em nuvem (Bird ID, VIDaaS…) uma vez e
            assine todos os documentos do plantão.
          </p>
          <Button
            type="button"
            variant="tonal"
            size="md"
            className="w-full"
            onClick={() => setConnectOpen(true)}
          >
            <Link2 aria-hidden className="size-4" strokeWidth={1.5} />
            Conectar certificado digital
          </Button>
        </>
      ) : (
        <>
          <p className="mb-3 text-xs text-text-2">
            Certificado conectado ({provider ?? "PSC"})
            {expiresAtISO && (
              <>
                {" "}
                · sessão até{" "}
                {format(new Date(expiresAtISO), "HH:mm", { locale: ptBR })}
              </>
            )}
          </p>

          <div className="flex flex-col gap-2">
            {entry &&
              (entry.icpSignedAtISO ? (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-text-2">Prontuário</span>
                  <Badge variant="primary">
                    <BadgeCheck aria-hidden />
                    Assinado{" "}
                    {format(new Date(entry.icpSignedAtISO), "d/MM HH:mm", { locale: ptBR })}
                  </Badge>
                </div>
              ) : (
                <Button
                  type="button"
                  size="md"
                  className="w-full"
                  loading={busy === "entry"}
                  onClick={onSignProntuario}
                >
                  Assinar prontuário
                </Button>
              ))}

            {documents.map((doc) => (
              <div key={doc.id} className="flex items-center justify-between gap-2">
                <span className="min-w-0 truncate text-xs text-text-2">{doc.title}</span>
                {doc.status === "ASSINADO" ? (
                  <Badge variant="primary">
                    <BadgeCheck aria-hidden />
                    Assinado
                  </Badge>
                ) : (
                  <Button
                    type="button"
                    variant={doc.status === "ERRO" ? "secondary" : "tonal"}
                    size="sm"
                    loading={busy === doc.id}
                    onClick={() => onSignDocument(doc)}
                  >
                    {doc.status === "ERRO" ? "Tentar de novo" : "Assinar"}
                  </Button>
                )}
              </div>
            ))}

            {!entry && documents.length === 0 && (
              <p className="text-xs text-muted">
                Aprove o prontuário e emita documentos para assinar.
              </p>
            )}
          </div>
        </>
      )}

      <Dialog open={connectOpen} onOpenChange={setConnectOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="text-text">Conectar certificado digital</DialogTitle>
            <DialogDescription>
              Você será direcionado(a) ao seu provedor de certificado em nuvem
              (PSC) para autorizar uma sessão de assinatura, o modo plantão:
              autoriza uma vez e assina vários documentos. Precisa de um e-CPF
              em nuvem (ex.: Bird ID).
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="psc-select">Provedor do certificado</Label>
              <Select value={psc} onValueChange={(v) => setPsc(v as PscProvider)}>
                <SelectTrigger id="psc-select" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {/* Lista de emergência. A lista VIVA vem de /psc-info e é a
                      feature 2.2 — aqui ela existe para a tela nunca ficar
                      vazia por indisponibilidade de terceiro. `pscLabel` é
                      função, não mapa: PSC novo tem rótulo, nunca `undefined`. */}
                  {KNOWN_PSC_PROVIDERS.map((p) => (
                    <SelectItem key={p} value={p}>
                      {pscLabel(p)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {!hasCrm && (
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="crm-input">Seu CRM</Label>
                <Input
                  id="crm-input"
                  placeholder="CRM/SP 123456"
                  value={crm}
                  onChange={(e) => setCrm(e.target.value)}
                  maxLength={20}
                />
                <p className="text-xs text-muted">
                  Obrigatório para assinar: sai no carimbo da assinatura.
                </p>
              </div>
            )}
          </div>

          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setConnectOpen(false)}>
              Cancelar
            </Button>
            <Button
              type="button"
              loading={busy === "connect"}
              onClick={connect}
              disabled={!hasCrm && crm.trim().length < 4}
            >
              Continuar no provedor
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
