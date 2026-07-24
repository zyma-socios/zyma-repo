"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, ChevronUp, PenLine, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import {
  CANONICAL_FIELDS,
  type CanonicalFieldKey,
  type EncounterType,
  type StructuredProntuario,
  type TemplateSection,
} from "@repo/contracts";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@repo/ui/alert-dialog";
import { Badge } from "@repo/ui/badge";
import { Button } from "@repo/ui/button";
import { Card } from "@repo/ui/card";
import { cn } from "@repo/ui/cn";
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
import { approveSession, discardSession, saveDraftEdits } from "@/lib/actions/scribe";
import { DocumentsPanel, type IssuedDocument } from "./documents-panel";
import { ShareDialog, type ExistingShareLink } from "./share-dialog";

interface TemplateOption {
  id: string;
  name: string;
  sections: TemplateSection[];
  isDefault: boolean;
}

/** Valor do campo canônico ↔ string editável (listas = 1 item por linha). */
const toText = (key: CanonicalFieldKey, v: unknown): string =>
  CANONICAL_FIELDS[key].kind === "list"
    ? ((v as string[] | undefined) ?? []).join("\n")
    : ((v as string | undefined) ?? "");

const fromText = (key: CanonicalFieldKey, text: string): unknown =>
  CANONICAL_FIELDS[key].kind === "list"
    ? text.split("\n").map((l) => l.trim()).filter(Boolean)
    : text.trim() || undefined;

export function ReviewClient({
  sessionId,
  encounterType,
  patient,
  templates,
  initialTemplateId,
  initialStructured,
  initialEditedFields,
  transcript,
  approved,
  documents,
  shareLinks,
  canApprove,
  signatureSlot,
}: {
  sessionId: string;
  /** Tipo do encontro: decide os documentos oferecidos (Épico 29). */
  encounterType: EncounterType;
  patient: { id: string; name: string; hasBirthDate: boolean };
  templates: TemplateOption[];
  initialTemplateId: string | null;
  initialStructured: StructuredProntuario;
  initialEditedFields: string[];
  transcript: string | null;
  approved: {
    entryId: string;
    signedAt: string;
    contentHash: string | null;
    content: StructuredProntuario;
  } | null;
  documents: IssuedDocument[];
  shareLinks: ExistingShareLink[];
  canApprove: boolean;
  /** Painel de assinatura ICP (Épico 5) — renderizado após a aprovação. */
  signatureSlot?: React.ReactNode;
}) {
  const router = useRouter();
  const [templateId, setTemplateId] = useState(
    initialTemplateId ?? templates.find((t) => t.isDefault)?.id ?? templates[0]?.id ?? "",
  );
  const [values, setValues] = useState<Record<string, string>>(() => {
    const source = approved?.content ?? initialStructured;
    return Object.fromEntries(
      (Object.keys(CANONICAL_FIELDS) as CanonicalFieldKey[]).map((k) => [
        k,
        toText(k, source[k]),
      ]),
    );
  });
  const [saving, setSaving] = useState(false);
  const [approving, setApproving] = useState(false);
  const [transcriptOpen, setTranscriptOpen] = useState(false);

  const template = templates.find((t) => t.id === templateId) ?? templates[0];
  const readOnly = !!approved;

  const originals = useMemo(
    () =>
      Object.fromEntries(
        (Object.keys(CANONICAL_FIELDS) as CanonicalFieldKey[]).map((k) => [
          k,
          toText(k, initialStructured[k]),
        ]),
      ),
    [initialStructured],
  );

  const editedNow = useMemo(() => {
    const set = new Set(initialEditedFields);
    for (const k of Object.keys(values)) {
      if (values[k] !== originals[k]) set.add(k);
    }
    return set;
  }, [values, originals, initialEditedFields]);

  function buildStructured(): StructuredProntuario {
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(CANONICAL_FIELDS) as CanonicalFieldKey[]) {
      const v = fromText(k, values[k] ?? "");
      if (v !== undefined && !(Array.isArray(v) && v.length === 0)) out[k] = v;
    }
    return out as StructuredProntuario;
  }

  async function save() {
    setSaving(true);
    const res = await saveDraftEdits({
      sessionId,
      structured: buildStructured(),
      editedFields: [...editedNow] as CanonicalFieldKey[],
      templateId,
    });
    setSaving(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success("Rascunho salvo.");
  }

  async function approve() {
    setApproving(true);
    const res = await approveSession({
      sessionId,
      structured: buildStructured(),
      editedFields: [...editedNow] as CanonicalFieldKey[],
    });
    setApproving(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success("Prontuário aprovado.");
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-5">
      {/* Header */}
      <header className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          {/* Título visual da página; o h1 (sr-only) vive no PageHeader (Épico 8). */}
          <p className="text-2xl font-bold text-text">{patient.name}</p>
          <p className="mt-0.5 text-sm text-text-2">
            {readOnly ? (
              <>
                Prontuário aprovado em{" "}
                {new Date(approved.signedAt).toLocaleString("pt-BR", {
                  day: "2-digit",
                  month: "2-digit",
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </>
            ) : (
              <>
                A Zyma rascunhou, <strong className="text-text">a autoria é sua</strong>:
                revise, edite e aprove.
              </>
            )}
          </p>
        </div>
        {readOnly ? (
          <Badge variant="primary">
            <ShieldCheck aria-hidden />
            Aprovado
          </Badge>
        ) : (
          <Badge variant="success">Rascunho pronto</Badge>
        )}
      </header>

      <div className="grid gap-5 lg:grid-cols-[1fr_20rem]">
        {/* Campos */}
        <div className="flex min-w-0 flex-col gap-4">
          {!readOnly && (
            <div className="flex flex-wrap items-center gap-2">
              <Label htmlFor="template-select" className="shrink-0">
                Modelo
              </Label>
              <Select value={templateId} onValueChange={setTemplateId}>
                <SelectTrigger id="template-select" className="h-10 w-56 text-sm">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {templates.map((t) => (
                    <SelectItem key={t.id} value={t.id}>
                      {t.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          {template?.sections.map((section) => (
            <Card key={section.label} className="p-6">
              <h2 className="mb-3 text-h3 uppercase tracking-[0.06em] text-primary">
                {section.label}
              </h2>
              <div className="flex flex-col gap-4">
                {section.keys.map((key) => {
                  const meta = CANONICAL_FIELDS[key];
                  const edited = editedNow.has(key);
                  const id = `field-${key}`;
                  return (
                    <div key={key} className="flex flex-col gap-1.5">
                      <div className="flex items-center gap-2">
                        <Label htmlFor={id}>{meta.label}</Label>
                        {edited && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-sec-container px-2 py-0.5 text-[0.625rem] font-bold uppercase text-on-sec-container">
                            <PenLine aria-hidden className="size-2.5" />
                            Editado
                          </span>
                        )}
                      </div>
                      {meta.kind === "text" ? (
                        <Input
                          id={id}
                          value={values[key] ?? ""}
                          readOnly={readOnly}
                          onChange={(e) =>
                            setValues((v) => ({ ...v, [key]: e.target.value }))
                          }
                          className={cn(readOnly && "bg-surface-2 opacity-90")}
                        />
                      ) : (
                        <Textarea
                          id={id}
                          value={values[key] ?? ""}
                          readOnly={readOnly}
                          rows={meta.kind === "list" ? 3 : 4}
                          aria-describedby={meta.kind === "list" ? `${id}-hint` : undefined}
                          onChange={(e) =>
                            setValues((v) => ({ ...v, [key]: e.target.value }))
                          }
                          className={cn(readOnly && "bg-surface-2 opacity-90")}
                        />
                      )}
                      {meta.kind === "list" && !readOnly && (
                        <p id={`${id}-hint`} className="text-xs text-muted">
                          Um item por linha.
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </Card>
          ))}

          {/* Barra de ações */}
          {!readOnly && (
            <div className="sticky bottom-20 z-10 flex flex-wrap items-center justify-end gap-2 rounded-lg border border-border bg-surface p-3 shadow-md lg:bottom-4">
              <Button
                type="button"
                variant="ghost"
                className="mr-auto text-danger hover:bg-danger/10"
                onClick={() => discardSession({ sessionId })}
              >
                Descartar
              </Button>
              <Button type="button" variant="secondary" loading={saving} onClick={save}>
                Salvar rascunho
              </Button>
              {canApprove && (
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button type="button" loading={approving} className="text-on-primary">
                      <ShieldCheck aria-hidden className="size-5" strokeWidth={1.5} />
                      Aprovar prontuário
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle className="text-text">
                        Aprovar o prontuário?
                      </AlertDialogTitle>
                      <AlertDialogDescription>
                        Você confirma a autoria deste registro. Após a aprovação o
                        prontuário fica <strong>imutável</strong> (snapshot com
                        hash de integridade) e não pode ser editado, apenas
                        complementado em consultas futuras. A assinatura digital
                        ICP-Brasil é um passo opcional depois da aprovação.
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>Voltar</AlertDialogCancel>
                      <AlertDialogAction onClick={approve}>
                        Aprovar prontuário
                      </AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              )}
            </div>
          )}

          {readOnly && approved.contentHash && (
            <p className="text-xs text-muted">
              Integridade: sha-256{" "}
              <code className="rounded-sm bg-surface-2 px-1.5 py-0.5">
                {approved.contentHash.slice(0, 16)}…
              </code>
            </p>
          )}
        </div>

        {/* Lateral: transcrição + documentos + compartilhar */}
        <aside className="flex flex-col gap-4">
          <Card className="overflow-hidden p-0">
            <button
              type="button"
              aria-expanded={transcriptOpen}
              onClick={() => setTranscriptOpen((o) => !o)}
              className="flex h-11 w-full items-center justify-between px-4 text-sm font-semibold text-text transition-colors hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring"
            >
              Transcrição
              {transcriptOpen ? (
                <ChevronUp aria-hidden className="size-4" strokeWidth={1.5} />
              ) : (
                <ChevronDown aria-hidden className="size-4" strokeWidth={1.5} />
              )}
            </button>
            {transcriptOpen && (
              <div className="max-h-72 overflow-y-auto border-t border-border px-4 py-3">
                <p className="whitespace-pre-wrap text-sm leading-relaxed text-text-2">
                  {transcript ?? "Sem transcrição (entrada manual)."}
                </p>
              </div>
            )}
          </Card>

          <DocumentsPanel
            sessionId={sessionId}
            encounterType={encounterType}
            patientId={patient.id}
            entryId={approved?.entryId ?? null}
            structured={approved?.content ?? buildStructured()}
            documents={documents}
            enabled={readOnly && canApprove}
          />

          {readOnly && canApprove && signatureSlot}

          <ShareDialog
            patientId={patient.id}
            patientHasBirthDate={patient.hasBirthDate}
            entryId={approved?.entryId ?? null}
            existing={shareLinks}
            enabled={readOnly && canApprove}
          />
        </aside>
      </div>
    </div>
  );
}
