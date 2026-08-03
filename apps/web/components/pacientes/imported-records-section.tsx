"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { FileText, ImageIcon, Paperclip } from "lucide-react";
import { toast } from "sonner";
import type { ImportedRecordState, StructuredProntuario } from "@repo/contracts";
import { Badge } from "@repo/ui/badge";
import { Button } from "@repo/ui/button";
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
import { Skeleton } from "@repo/ui/skeleton";
import { EmptyState } from "@/components/dashboard/empty-state";
import { finalizeImportedRecord, presignImportedUpload } from "@/lib/actions/imported-records";
import { ImportedRecordBadge } from "./imported-record-badge";
import {
  ImportedRecordReview,
  type ImportedRecordReviewData,
} from "./imported-record-review";

/** Linha serializável (datas já formatadas no servidor — fuso da clínica, B9). */
export type ImportedRecordRow = {
  id: string;
  title: string;
  mimeType: string;
  pageCount: number;
  /** Data escrita no papel, já formatada; null quando não informada. */
  sourceDateLabel: string | null;
  /** Data do anexo, já formatada. */
  createdAtLabel: string;
  /** Estado do pipeline de extração (Sprint 2). */
  extractionState: ImportedRecordState;
  /** Mensagem de falha da extração, quando `FALHOU`. */
  extractionError: string | null;
  /** Extração dos 13 campos canônicos — CONTEÚDO CLÍNICO (só com read_content). */
  extraction: StructuredProntuario | null;
};

/** Rótulo e cor do estado da extração no card (Sprint 2). */
const EXTRACTION_BADGE: Record<
  ImportedRecordState,
  { label: string; variant: "neutral" | "info" | "success" | "danger" }
> = {
  PENDENTE: { label: "Processando", variant: "info" },
  EXTRAINDO: { label: "Processando", variant: "info" },
  PRONTA: { label: "Pronto", variant: "success" },
  FALHOU: { label: "Falhou", variant: "danger" },
  SEM_EXTRACAO: { label: "Sem extração", variant: "neutral" },
};

/**
 * Seção de REGISTROS IMPORTADOS na ficha (SPEC 1.3). Espelho da seção de
 * Documentos: só é renderizada para quem tem `prontuario:read_content` (o gate
 * fica no servidor, na página — aqui já chega autorizado). A badge de D41
 * aparece em CADA card e dentro do visualizador.
 */
export function ImportedRecordsSection({
  records,
  patientId,
  patientName,
  canUpload,
}: {
  records: ImportedRecordRow[];
  patientId: string;
  /** Nome do paciente destino — destaque na revisão (pegar upload errado). */
  patientName: string;
  canUpload: boolean;
}) {
  const [uploadOpen, setUploadOpen] = useState(false);
  const [reviewing, setReviewing] = useState<ImportedRecordReviewData | null>(null);

  return (
    <section aria-label="Registros importados" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-h2">
          Registros importados <span className="font-normal text-text-2">({records.length})</span>
        </h2>
        {canUpload && records.length > 0 && (
          <Button onClick={() => setUploadOpen(true)}>
            <Paperclip aria-hidden className="size-4" strokeWidth={1.5} />
            Anexar registro
          </Button>
        )}
      </div>

      {records.length === 0 ? (
        <EmptyState
          icon={<Paperclip strokeWidth={1.5} />}
          title="Nenhum registro importado"
          description="Anexe fotos ou PDF de prontuário físico deste paciente. O arquivo original continua sendo o documento válido."
          action={
            canUpload ? (
              // Botão (não Link): já estamos na rota do paciente, nav soft não
              // remontaria e o dialog não abriria (lição do B12).
              <Button onClick={() => setUploadOpen(true)}>
                <Paperclip aria-hidden className="size-4" strokeWidth={1.5} />
                Anexar o primeiro registro
              </Button>
            ) : undefined
          }
        />
      ) : (
        <ul className="flex flex-col divide-y divide-border rounded-lg border border-border bg-surface">
          {records.map((r) => {
            const isPdf = r.mimeType === "application/pdf";
            const Icon = isPdf ? FileText : ImageIcon;
            const dateLabel = r.sourceDateLabel ?? r.createdAtLabel;
            const stateBadge = EXTRACTION_BADGE[r.extractionState];
            return (
              <li key={r.id}>
                <button
                  type="button"
                  onClick={() =>
                    setReviewing({
                      id: r.id,
                      title: r.title,
                      mimeType: r.mimeType,
                      pageCount: r.pageCount,
                      extractionState: r.extractionState,
                      extractionError: r.extractionError,
                      extraction: r.extraction,
                    })
                  }
                  className="flex w-full flex-wrap items-center gap-x-4 gap-y-2 p-4 text-left transition-colors hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
                >
                  <span
                    aria-hidden
                    className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-surface-2 text-text-2 [&_svg]:size-5"
                  >
                    <Icon strokeWidth={1.5} />
                  </span>
                  {/* basis-48 força as badges (D41 + estado) a quebrarem para uma
                      segunda linha em 375px em vez de sumir — procedência e estado
                      têm de aparecer no card também no celular. */}
                  <div className="min-w-0 flex-1 basis-48">
                    <p className="truncate font-semibold text-text">{r.title}</p>
                    <p className="text-sm text-text-2">
                      {dateLabel} · {r.pageCount} {r.pageCount === 1 ? "página" : "páginas"}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center justify-end gap-1.5">
                    <Badge variant={stateBadge.variant}>{stateBadge.label}</Badge>
                    {/* whitespace-normal (só nesta superfície): o texto de D41 é
                        longo e a pill é nowrap por padrão — em 375px deixá-la
                        quebrar evita estouro horizontal. */}
                    <ImportedRecordBadge className="whitespace-normal" />
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {canUpload && (
        <UploadImportedRecordDialog
          patientId={patientId}
          open={uploadOpen}
          onOpenChange={setUploadOpen}
        />
      )}
      <ImportedRecordReview
        record={reviewing}
        patientName={patientName}
        canEdit={canUpload}
        open={reviewing !== null}
        onOpenChange={(o) => {
          if (!o) setReviewing(null);
        }}
      />
    </section>
  );
}

/** Skeleton do carregamento (fallback de Suspense na ficha). */
export function ImportedRecordsSectionSkeleton() {
  return (
    <section aria-label="Registros importados" aria-busy="true" className="flex flex-col gap-4">
      <span role="status" className="sr-only">
        Carregando registros importados…
      </span>
      <Skeleton className="h-7 w-56" />
      <div className="flex flex-col divide-y divide-border rounded-lg border border-border bg-surface">
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex items-center gap-4 p-4">
            <Skeleton className="size-10 rounded-full" />
            <div className="flex flex-1 flex-col gap-2">
              <Skeleton className="h-4 w-48" />
              <Skeleton className="h-3 w-32" />
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

/** Dialog de anexo — foto(s) ou PDF único, validados por magic bytes no servidor. */
function UploadImportedRecordDialog({
  patientId,
  open,
  onOpenChange,
}: {
  patientId: string;
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [title, setTitle] = useState("");
  const [sourceDate, setSourceDate] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const today = new Date().toISOString().slice(0, 10);

  function reset() {
    setTitle("");
    setSourceDate("");
    setFiles([]);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (title.trim().length === 0) {
      toast.error("Dê um título ao registro.");
      return;
    }
    if (files.length === 0) {
      toast.error("Anexe ao menos um arquivo.");
      return;
    }
    // Feedback rápido no cliente; o servidor revalida (e o S3 impõe o tamanho).
    const tooBig = files.find((f) => f.size > 15 * 1024 * 1024);
    if (tooBig) {
      toast.error(`"${tooBig.name || "Um arquivo"}" passa de 15 MB. Reduza e tente de novo.`);
      return;
    }
    setPending(true);
    try {
      // 1) Presign: o servidor valida papel/rate-limit/franquia/paciente/tetos e
      //    devolve uma URL PUT por arquivo (o arquivo NÃO passa pela action — B34).
      const presign = await presignImportedUpload({
        patientId,
        files: files.map((f) => ({ mimeType: f.type, size: f.size })),
      });
      if (!presign.ok || !presign.data) {
        toast.error(presign.ok ? "Falha ao preparar o envio." : presign.error);
        return;
      }
      // 2) PUT DIRETO ao S3 (bypassa a Vercel e o limite de 1 MB da action).
      for (const up of presign.data.uploads) {
        const file = files[up.index]!;
        const put = await fetch(up.url, {
          method: "PUT",
          headers: { "Content-Type": up.contentType },
          body: file,
          signal: AbortSignal.timeout(120_000),
        });
        if (!put.ok) {
          toast.error("Falha ao enviar um arquivo. Tente de novo.");
          return;
        }
      }
      // 3) Finalize: o servidor lê os bytes de volta, valida por magic bytes,
      //    move tmp→imported/ e cria a linha.
      const done = await finalizeImportedRecord({
        patientId,
        title: title.trim(),
        sourceDate: sourceDate || null,
        recordId: presign.data.recordId,
        fileCount: files.length,
      });
      if (!done.ok) {
        toast.error(done.error);
        return;
      }
      toast.success(
        done.data && done.data.pageCount > 1
          ? `Registro anexado (${done.data.pageCount} páginas).`
          : "Registro anexado.",
      );
      reset();
      onOpenChange(false);
      router.refresh();
    } catch (err) {
      // Rede/CORS/timeout no PUT (TypeError) cai aqui — o botão volta a clicável.
      console.error("[imported-upload] falha no envio:", err);
      toast.error("Não foi possível enviar. Verifique a conexão e tente de novo.");
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) reset();
        onOpenChange(o);
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Anexar registro</DialogTitle>
          <DialogDescription>
            Foto(s) ou um PDF de prontuário físico. O arquivo original é o documento válido — a Zyma
            só o guarda e organiza.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} noValidate className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="ir-title">Título</Label>
            <Input
              id="ir-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={200}
              placeholder="Ex.: Receita anterior, Exame de 2019"
              autoComplete="off"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="ir-date">Data no documento (opcional)</Label>
            <Input
              id="ir-date"
              type="date"
              max={today}
              value={sourceDate}
              onChange={(e) => setSourceDate(e.target.value)}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="ir-files">Arquivos</Label>
            <input
              id="ir-files"
              type="file"
              accept="image/jpeg,image/png,image/webp,image/heic,image/heif,application/pdf,.heic,.heif"
              multiple
              onChange={(e) => setFiles(Array.from(e.target.files ?? []))}
              className="block w-full rounded-sm text-sm text-text-2 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring file:mr-3 file:min-h-11 file:rounded-md file:border-0 file:bg-sec-container file:px-3 file:py-2 file:text-sm file:font-medium file:text-on-sec-container hover:file:bg-sec-container/80"
            />
            {files.length > 0 && (
              <p className="text-sm text-text-2">
                {files.length} {files.length === 1 ? "arquivo selecionado" : "arquivos selecionados"}
              </p>
            )}
            <p className="text-xs text-text-2">
              Até 20 fotos (JPG, PNG, WEBP, HEIC) OU um PDF de até 20 páginas. Máx. 15 MB por arquivo.
            </p>
          </div>
          <ImportedRecordBadge className="w-fit" />
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            <Button type="submit" loading={pending}>
              Anexar registro
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
