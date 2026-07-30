"use client";

import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, Download, FileWarning } from "lucide-react";
import { Button } from "@repo/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@repo/ui/dialog";
import { Skeleton } from "@repo/ui/skeleton";
import { getImportedRecordUrl } from "@/lib/actions/imported-records";
import { ImportedRecordBadge } from "./imported-record-badge";

export type ImportedRecordView = {
  id: string;
  title: string;
  mimeType: string;
  pageCount: number;
};

type LoadState =
  | { status: "loading" }
  | { status: "ready"; url: string }
  | { status: "error" };

/** HEIC/HEIF o navegador não decodifica: oferecer download, não <img> quebrada. */
function isPreviewable(mimeType: string): boolean {
  return mimeType !== "image/heic" && mimeType !== "image/heif";
}

/**
 * Visualizador do registro importado (D41). Dialog do @repo/ui (foco preso +
 * Esc herdados do Radix). Cada página é uma signed URL curta buscada sob
 * demanda — se o Dialog ficou aberto e a URL expirou, reabrir/trocar de página
 * pede outra (nunca imagem quebrada). A badge de origem aparece SEMPRE.
 */
export function ImportedRecordViewer({
  record,
  open,
  onOpenChange,
}: {
  record: ImportedRecordView | null;
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const [pageIndex, setPageIndex] = useState(0);
  const [nonce, setNonce] = useState(0); // "tentar de novo" força novo fetch
  const [state, setState] = useState<LoadState>({ status: "loading" });

  // Novo registro → volta para a primeira página.
  useEffect(() => {
    setPageIndex(0);
  }, [record?.id]);

  useEffect(() => {
    if (!open || !record) return;
    let cancelled = false;
    setState({ status: "loading" });
    getImportedRecordUrl({ importedRecordId: record.id, pageIndex }).then((res) => {
      if (cancelled) return;
      if (!res.ok || !res.data) setState({ status: "error" });
      else setState({ status: "ready", url: res.data.url });
    });
    return () => {
      cancelled = true;
    };
  }, [open, record, pageIndex, nonce]);

  if (!record) return null;
  const previewable = isPreviewable(record.mimeType);
  const isPdf = record.mimeType === "application/pdf";
  // Navegação por página só para IMAGENS: cada foto é UM objeto (`{fileKey}{i}`).
  // Um PDF é UM objeto só (`{fileKey}0`); `pageCount` são as páginas INTERNAS
  // que o próprio iframe pagina — pedir `{fileKey}1..` daria 404.
  const multi = !isPdf && record.pageCount > 1;

  function openInNewTab() {
    if (state.status === "ready") window.open(state.url, "_blank", "noopener");
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>{record.title}</DialogTitle>
          <DialogDescription className="sr-only">
            Visualização do registro importado do paciente.
          </DialogDescription>
          <ImportedRecordBadge className="mt-1 w-fit" />
        </DialogHeader>

        <div className="min-h-[60vh]">
          {/* Estado de carregamento/erro anunciado a leitor de tela: o Skeleton
              é aria-hidden e a troca de página é assíncrona (WCAG 4.1.3). */}
          <p role="status" aria-live="polite" className="sr-only">
            {state.status === "loading"
              ? "Carregando arquivo…"
              : state.status === "error"
                ? "Não foi possível carregar o arquivo."
                : "Arquivo carregado."}
          </p>
          {state.status === "loading" && (
            <Skeleton className="h-[60vh] w-full rounded-lg" />
          )}

          {state.status === "error" && (
            <div className="flex h-[60vh] flex-col items-center justify-center gap-3 text-center">
              <FileWarning aria-hidden className="size-8 text-warning" strokeWidth={1.5} />
              <p className="text-sm text-text-2">Não foi possível carregar o arquivo.</p>
              <Button variant="tonal" onClick={() => setNonce((n) => n + 1)}>
                Tentar de novo
              </Button>
            </div>
          )}

          {state.status === "ready" && previewable && !isPdf && (
            // eslint-disable-next-line @next/next/no-img-element -- arquivo do storage por signed URL, não asset local
            <img
              src={state.url}
              alt={`Página ${pageIndex + 1} de ${record.title}`}
              className="mx-auto max-h-[70vh] w-auto rounded-lg object-contain"
            />
          )}

          {state.status === "ready" && isPdf && (
            <iframe
              src={state.url}
              title={record.title}
              className="h-[70vh] w-full rounded-lg border border-border"
            />
          )}

          {state.status === "ready" && !previewable && (
            <div className="flex h-[60vh] flex-col items-center justify-center gap-3 text-center">
              <FileWarning aria-hidden className="size-8 text-text-2" strokeWidth={1.5} />
              <p className="max-w-sm text-sm text-text-2">
                Este formato (HEIC) não é pré-visualizável no navegador. Baixe o arquivo para abrir.
              </p>
              <Button variant="tonal" onClick={openInNewTab}>
                <Download aria-hidden className="size-4" strokeWidth={1.5} />
                Baixar arquivo
              </Button>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          {multi ? (
            <div className="flex items-center gap-2">
              <Button
                variant="ghost"
                size="icon"
                aria-label="Página anterior"
                className="aria-disabled:opacity-40"
                onClick={() => setPageIndex((p) => Math.max(0, p - 1))}
                {...(pageIndex === 0 ? { "aria-disabled": true } : {})}
              >
                <ChevronLeft aria-hidden className="size-5" strokeWidth={1.5} />
              </Button>
              <span aria-live="polite" className="text-sm text-text-2">
                Página {pageIndex + 1} de {record.pageCount}
              </span>
              <Button
                variant="ghost"
                size="icon"
                aria-label="Próxima página"
                className="aria-disabled:opacity-40"
                onClick={() => setPageIndex((p) => Math.min(record.pageCount - 1, p + 1))}
                {...(pageIndex >= record.pageCount - 1 ? { "aria-disabled": true } : {})}
              >
                <ChevronRight aria-hidden className="size-5" strokeWidth={1.5} />
              </Button>
            </div>
          ) : (
            <span />
          )}
          {previewable && (
            <Button
              variant="tonal"
              className="aria-disabled:opacity-40"
              onClick={openInNewTab}
              {...(state.status === "ready" ? {} : { "aria-disabled": true })}
            >
              <Download aria-hidden className="size-4" strokeWidth={1.5} />
              {multi ? "Baixar página" : "Baixar"}
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
