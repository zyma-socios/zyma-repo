"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { FileText, ImageIcon, Paperclip } from "lucide-react";
import { toast } from "sonner";
import {
  ACAO_SEM_CONFIRMACAO,
  ALTERACAO_SEM_CONFIRMACAO,
  type ImportedRecordState,
  type StructuredProntuario,
} from "@repo/contracts";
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
import { chamarAction } from "@/lib/chamar-action";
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
    /* ☠️ A trava era PINTURA: o `Button` do DS neutraliza o `onClick` quando
       `loading`, mas este é `type="submit"` e o formulário submetia assim mesmo —
       o achado do `share-access` da fatia 4c, com seis membros nesta fatia. Aqui
       o segundo envio custa um registro duplicado E uma franquia de IA. */
    if (pending) return;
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
    /*
     * ☠️ O `try` FOI PARTIDO EM FASES, E O `catch` LARGO SAIU. **B446**,
     * fatia 5 — o mesmo conserto que o `recorder.tsx` da fatia 4b exigiu.
     *
     * 🔴 **O que o `catch (err)` de antes engolia**: `requireAppContext()` manda
     * quem perdeu a sessão para o login, e o `redirect()` do Next sinaliza **por
     * exceção**. Envolvendo as duas actions, ele trocava a ida ao login por
     * *"Não foi possível enviar. Verifique a conexão"* numa **tela morta** —
     * conselho falso, e o beco de volta por outra porta. O docblock do
     * `chamar-action.ts` chama isso de pior que os 63 defeitos da família.
     *
     * ✅ Agora só a fase 2 (o `PUT` no S3, que é REDE e não action) tem `catch`.
     * As fases 1 e 3 passam pelo `chamarAction`, que **nunca rejeita** e
     * **relança** o sinal do framework. O `finally` continua destravando o botão
     * em todos os caminhos.
     *
     * ⚠️ **AS DUAS FASES DE ACTION TÊM CLASSES DIFERENTES, e não é descuido**:
     *   • **fase 1, `presignImportedUpload` → LEITURA.** Não cria linha nenhuma:
     *     valida papel/rate-limit/franquia/paciente, assina URLs e devolve. Uma
     *     janela sem resposta aqui não deixou nada para trás.
     *   • **fase 3, `finalizeImportedRecord` → ESCRITA.** ⚠️ E a pergunta tem de
     *     ser feita sobre o GESTO, não sobre a action: repetir o `submit()`
     *     presigna de novo, com `recordId` **novo** (`randomUUID` no servidor),
     *     então o `create` por PK não barra nada — nasce um **segundo registro
     *     importado** com os mesmos arquivos, queimando uma segunda franquia de
     *     `ai_imports`. Por isso ela manda conferir, e o `router.refresh()` traz
     *     a lista de registros que está ATRÁS deste diálogo.
     */
    try {
      // 1) Presign: o servidor valida papel/rate-limit/franquia/paciente/tetos e
      //    devolve uma URL PUT por arquivo (o arquivo NÃO passa pela action — B34).
      const presign = await chamarAction(
        () =>
          presignImportedUpload({
            patientId,
            files: files.map((f) => ({ mimeType: f.type, size: f.size })),
          }),
        { semResposta: ACAO_SEM_CONFIRMACAO, rotulo: "registro-importado-preparar" },
      );
      if (!presign) return;
      if (!presign.ok || !presign.data) {
        toast.error(presign.ok ? "Falha ao preparar o envio." : presign.error);
        return;
      }
      const { recordId, uploads } = presign.data;
      // 2) PUT DIRETO ao S3 (bypassa a Vercel e o limite de 1 MB da action).
      //    O `catch` é SÓ desta fase: aqui "não foi possível enviar" é verdade
      //    conhecida, e nada que passe por aqui é sinal do framework.
      try {
        for (const up of uploads) {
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
      } catch (err) {
        // Rede/CORS/timeout no PUT (TypeError) cai aqui — o botão volta a clicável.
        console.error("[imported-upload] falha no envio:", err);
        toast.error("Não foi possível enviar. Verifique a conexão e tente de novo.");
        return;
      }
      // 3) Finalize: o servidor lê os bytes de volta, valida por magic bytes,
      //    move tmp→imported/ e cria a linha.
      const done = await chamarAction(
        () =>
          finalizeImportedRecord({
            patientId,
            title: title.trim(),
            sourceDate: sourceDate || null,
            recordId,
            fileCount: files.length,
          }),
        {
          semResposta: ALTERACAO_SEM_CONFIRMACAO,
          rotulo: "registro-importado-finalizar",
          executarGesto: () => router.refresh(),
        },
      );
      /* `null` quer dizer *quem clicou já foi avisado*. O diálogo FICA aberto: o
         desfecho é incerto e fechá-lo esconderia o título e o arquivo escolhidos. */
      if (!done) return;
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
