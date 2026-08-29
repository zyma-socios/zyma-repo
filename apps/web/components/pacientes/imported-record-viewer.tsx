"use client";

import { useEffect, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  FileWarning,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { Button } from "@repo/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@repo/ui/dialog";
import { Skeleton } from "@repo/ui/skeleton";
import { cn } from "@repo/ui/cn";
import { FALHA_AO_ABRIR_ARQUIVO } from "@repo/contracts";
import { chamarAction } from "@/lib/chamar-action";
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

const ZOOM_MIN = 1;
const ZOOM_MAX = 3;
const ZOOM_STEP = 0.5;

/**
 * PAINEL DE ARQUIVO reutilizável do registro importado (D41). Extraído do
 * visualizador para servir também a coluna esquerda da tela de REVISÃO (SPEC
 * 2.3) sem duplicar a lógica de página + signed URL. Cada página é uma signed
 * URL curta buscada sob demanda (`getImportedRecordUrl` por `pageIndex`) — se a
 * URL expirou, "tentar de novo" ou trocar de página pede outra, nunca imagem
 * quebrada. Zoom simples só para IMAGEM (o PDF usa o zoom nativo do iframe).
 *
 * `enabled` evita buscar enquanto o painel está montado mas fora de vista (ex.:
 * Dialog fechado): sem sessão aberta, não gasta signed URL nem gera AuditLog.
 */
export function ImportedRecordFilePanel({
  record,
  enabled,
  className,
}: {
  record: ImportedRecordView;
  enabled: boolean;
  className?: string;
}) {
  const [pageIndex, setPageIndex] = useState(0);
  const [nonce, setNonce] = useState(0); // "tentar de novo" força novo fetch
  const [state, setState] = useState<LoadState>({ status: "loading" });
  const [zoom, setZoom] = useState(1);

  const previewable = isPreviewable(record.mimeType);
  const isPdf = record.mimeType === "application/pdf";
  // Navegação por página só para IMAGENS: cada foto é UM objeto (`{fileKey}{i}`).
  // Um PDF é UM objeto só (`{fileKey}0`); `pageCount` são as páginas INTERNAS
  // que o próprio iframe pagina — pedir `{fileKey}1..` daria 404.
  const multi = !isPdf && record.pageCount > 1;

  // Novo registro/página → volta ao início e reseta o zoom.
  useEffect(() => {
    setPageIndex(0);
    setZoom(1);
  }, [record.id]);
  useEffect(() => {
    setZoom(1);
  }, [pageIndex]);

  /**
   * ☠️ A URL DO ARQUIVO — **B446**, fatia 5, e o membro SEM BOTÃO da grade.
   *
   * O gesto aqui é a **MONTAGEM**, não um clique: o `.then()` não tinha
   * `.catch()`, e uma promessa rejeitada num efeito de componente de cliente não
   * prende botão nenhum — **derruba a RAIZ**. O painel do arquivo (e a tela de
   * revisão inteira, que o reutiliza na coluna esquerda) ficava em branco em vez
   * de mostrar o estado de erro que já existe logo abaixo, com "Tentar de novo".
   * Mesmo mecanismo do `generateQr` da fatia 4c.
   *
   * Classe de LEITURA e frase reusada: `getImportedRecordUrl` só assina uma URL
   * e grava trilha — repetir não cria registro nenhum, e o
   * `FALHA_AO_ABRIR_ARQUIVO` já existia para exatamente isto.
   *
   * ⚠️ **`null` cai no MESMO estado de erro que a recusa**, de propósito: o
   * painel já sabe dizer *"Não foi possível carregar o arquivo."* e oferecer o
   * retry, e esse canal é melhor que um toast para quem está olhando a imagem. O
   * toast do helper vem por cima como aviso imediato; quem FICA na tela é o
   * painel.
   */
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    setState({ status: "loading" });
    void chamarAction(() => getImportedRecordUrl({ importedRecordId: record.id, pageIndex }), {
      semResposta: FALHA_AO_ABRIR_ARQUIVO,
      rotulo: "registro-importado-abrir",
    }).then((res) => {
      if (cancelled) return;
      if (!res || !res.ok || !res.data) setState({ status: "error" });
      else setState({ status: "ready", url: res.data.url });
    });
    return () => {
      cancelled = true;
    };
  }, [enabled, record.id, pageIndex, nonce]);

  function openInNewTab() {
    if (state.status === "ready") window.open(state.url, "_blank", "noopener");
  }

  const canZoom = previewable && !isPdf && state.status === "ready";

  return (
    <div className={cn("flex min-h-0 flex-col gap-3", className)}>
      <div className="relative min-h-0 flex-1 overflow-auto rounded-lg border border-border bg-surface-2">
        {/* Estado de carregamento/erro anunciado a leitor de tela: o Skeleton é
            aria-hidden e a troca de página é assíncrona (WCAG 4.1.3). */}
        <p role="status" aria-live="polite" className="sr-only">
          {state.status === "loading"
            ? "Carregando arquivo…"
            : state.status === "error"
              ? "Não foi possível carregar o arquivo."
              : "Arquivo carregado."}
        </p>

        {state.status === "loading" && (
          <Skeleton className="h-[45vh] w-full rounded-lg lg:h-[60vh]" />
        )}

        {state.status === "error" && (
          <div className="flex h-[45vh] flex-col items-center justify-center gap-3 p-4 text-center lg:h-[60vh]">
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
            style={{ width: `${zoom * 100}%` }}
            className="mx-auto block h-auto max-w-none object-contain"
          />
        )}

        {state.status === "ready" && isPdf && (
          <iframe
            src={state.url}
            title={record.title}
            className="h-[45vh] w-full rounded-lg border-0 lg:h-[60vh]"
          />
        )}

        {state.status === "ready" && !previewable && (
          <div className="flex h-[45vh] flex-col items-center justify-center gap-3 p-4 text-center lg:h-[60vh]">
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
            <span aria-live="polite" className="text-sm tabular-nums text-text-2">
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

        <div className="flex items-center gap-2">
          {canZoom && (
            <div className="flex items-center gap-1">
              <Button
                variant="ghost"
                size="icon"
                aria-label="Diminuir zoom"
                className="aria-disabled:opacity-40"
                onClick={() => setZoom((z) => Math.max(ZOOM_MIN, +(z - ZOOM_STEP).toFixed(2)))}
                {...(zoom <= ZOOM_MIN ? { "aria-disabled": true } : {})}
              >
                <ZoomOut aria-hidden className="size-5" strokeWidth={1.5} />
              </Button>
              <span className="min-w-12 text-center text-sm tabular-nums text-text-2">
                {Math.round(zoom * 100)}%
              </span>
              <Button
                variant="ghost"
                size="icon"
                aria-label="Aumentar zoom"
                className="aria-disabled:opacity-40"
                onClick={() => setZoom((z) => Math.min(ZOOM_MAX, +(z + ZOOM_STEP).toFixed(2)))}
                {...(zoom >= ZOOM_MAX ? { "aria-disabled": true } : {})}
              >
                <ZoomIn aria-hidden className="size-5" strokeWidth={1.5} />
              </Button>
            </div>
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
      </div>
    </div>
  );
}

/**
 * Visualizador standalone do registro importado (D41) — uma das quatro
 * superfícies com a badge de origem. Dialog do @repo/ui (foco preso + Esc
 * herdados do Radix) sobre o painel de arquivo reutilizável. A tela de REVISÃO
 * (2.3) usa o mesmo `ImportedRecordFilePanel` na coluna do arquivo.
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
  if (!record) return null;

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
        <ImportedRecordFilePanel record={record} enabled={open} className="min-h-[60vh]" />
      </DialogContent>
    </Dialog>
  );
}
