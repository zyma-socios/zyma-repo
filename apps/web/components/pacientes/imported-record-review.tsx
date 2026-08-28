"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Loader2,
  RefreshCw,
  Sparkles,
  User,
} from "lucide-react";
import { toast } from "sonner";
import {
  ACAO_SEM_CONFIRMACAO,
  CANONICAL_FIELDS,
  type CanonicalFieldKey,
  DEFAULT_TEMPLATES,
  editableFieldsToStructured,
  IMPORTED_RECORD_BADGE_TEXT,
  type ImportedRecordState,
  type StructuredProntuario,
  structuredToEditableFields,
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
} from "@repo/ui/alert-dialog";
import { Button } from "@repo/ui/button";
import { Card } from "@repo/ui/card";
import { cn } from "@repo/ui/cn";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@repo/ui/dialog";
import { Input } from "@repo/ui/input";
import { Label } from "@repo/ui/label";
import { Textarea } from "@repo/ui/textarea";
import {
  reprocessImportedRecord,
  updateImportedRecordExtraction,
} from "@/lib/actions/imported-records";
import { chamarAction } from "@/lib/chamar-action";
import { ImportedRecordFilePanel } from "./imported-record-viewer";

/** Linha da revisão — inclui o estado da extração e a própria extração (conteúdo clínico). */
export type ImportedRecordReviewData = {
  id: string;
  title: string;
  mimeType: string;
  pageCount: number;
  extractionState: ImportedRecordState;
  extractionError: string | null;
  extraction: StructuredProntuario | null;
};

/** Seções de apresentação dos 13 campos — o SOAP adaptado, igual à revisão do scribe. */
const REVIEW_SECTIONS =
  DEFAULT_TEMPLATES.find((t) => t.isDefault)?.sections ?? DEFAULT_TEMPLATES[0]!.sections;

/**
 * TELA DE REVISÃO da extração de um prontuário importado (SPEC-WEB-SITE 2.3).
 *
 * Espelha `components/scribe/review-client.tsx` (mesma tarefa: revisar os 13
 * campos canônicos) MAS sem aprovação, sem trava de 30 min e sem adendo: a
 * extração é um índice editável para SEMPRE, e o arquivo é a verdade (D40). NÃO
 * existe — de propósito — nenhum caminho que a transforme em ProntuarioEntry.
 *
 * Dialog em DUAS COLUNAS: arquivo à esquerda (painel reutilizado do
 * visualizador, com zoom), campos à direita. Em 375px empilha e o arquivo fica
 * colapsável. O banner de origem (D41) fica no topo, visível sem scroll.
 */
export function ImportedRecordReview({
  record,
  patientName,
  canEdit,
  open,
  onOpenChange,
}: {
  record: ImportedRecordReviewData | null;
  /** Paciente destino em destaque — pegar upload no paciente errado ANTES de salvar. */
  patientName: string;
  /** `prontuario:create`: sem isso, os campos são só leitura e não há salvar/reprocessar. */
  canEdit: boolean;
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const router = useRouter();
  const recordId = record?.id ?? null;
  const state = record?.extractionState ?? "SEM_EXTRACAO";

  // A extração pode chegar/atualizar (router.refresh) sem que a tela deva
  // reinicializar os campos no meio de uma edição — por isso o valor vive num
  // ref e a reinicialização só dispara por registro/abertura (abaixo).
  const extractionRef = useRef<unknown>(null);
  extractionRef.current = record?.extraction ?? null;

  const [values, setValues] = useState<Record<string, string>>({});
  const [baseline, setBaseline] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [reprocessing, setReprocessing] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);
  const [fileOpen, setFileOpen] = useState(true);

  // Reinicia o formulário SÓ ao abrir ou trocar de registro (não por identidade
  // de `extraction`): salvar atualiza a baseline manualmente e o refresh que
  // vem depois não reescreve o que o médico digitou.
  useEffect(() => {
    if (!open || recordId == null) return;
    const init = structuredToEditableFields(extractionRef.current);
    setValues(init);
    setBaseline(init);
    setFileOpen(true);
  }, [open, recordId]);

  const isProcessing = state === "PENDENTE" || state === "EXTRAINDO";
  const isFailed = state === "FALHOU";
  const isEmpty = state === "SEM_EXTRACAO";
  const fieldsLocked = isProcessing || !canEdit;

  const dirty = useMemo(() => {
    return (Object.keys(CANONICAL_FIELDS) as CanonicalFieldKey[]).some(
      (k) => (values[k] ?? "") !== (baseline[k] ?? ""),
    );
  }, [values, baseline]);

  function handleOpenChange(next: boolean) {
    // Fechar com edições não salvas → confirmar descarte (dirty state, baseline formulário).
    if (!next && dirty) {
      setConfirmClose(true);
      return;
    }
    onOpenChange(next);
  }

  /**
   * SALVAR A EXTRAÇÃO REVISADA — **B446**, fatia 5.
   *
   * ⚠️ **Classe de LEITURA, e ela escreve TEXTO CLÍNICO** — é o membro desta
   * fatia em que a classe mais parece errada. Quem decide é a consequência de
   * repetir, lida na action: `importedRecord.update { extraction }` com o mesmo
   * payload, `last-write-wins` **declarado no docblock dela**, sem versionamento.
   * O segundo salvamento deixa exatamente o mesmo estado. O que sobra da
   * repetição é uma segunda linha de trilha, e ela é verdadeira.
   *
   * ✅ E a extração **não é registro assinado** (D40): é um índice editável para
   * sempre, e o arquivo original continua sendo o documento válido. Não existe
   * caminho que a transforme em `ProntuarioEntry`.
   */
  async function save() {
    if (!record || saving) return;
    setSaving(true);
    const res = await chamarAction(
      () =>
        updateImportedRecordExtraction({
          importedRecordId: record.id,
          extraction: editableFieldsToStructured(values),
        }),
      { semResposta: ACAO_SEM_CONFIRMACAO, rotulo: "extracao-salvar" },
    );
    setSaving(false);
    /* `null` quer dizer *quem clicou já foi avisado*. A baseline NÃO anda: o
       preenchimento fica e a tela continua dizendo "Alterações não salvas", que é
       a única coisa que se sabe. */
    if (!res) return;
    if (!res.ok) {
      // Erro do servidor NÃO perde o preenchimento (baseline formulário).
      toast.error(res.error);
      return;
    }
    setBaseline(values);
    toast.success("Extração salva.");
    router.refresh();
  }

  /**
   * REPROCESSAR A EXTRAÇÃO — **B446**, fatia 5. UM handler, **DOIS botões**
   * ("Reprocessar" na tela que FALHOU, "Gerar extração" na que nunca teve),
   * como o `startManualEntry` da fatia 4c.
   *
   * 🔴 **Classe de LEITURA, e a razão é contraintuitiva o bastante para ficar
   * escrita: reprocessar CUSTA IA PAGA.** A pergunta *"repetir cobra duas
   * vezes?"* foi medida, e a resposta é **não** — mas **não é a franquia que
   * segura**. O `registerAiImportRetry` é um TETO de 3 por registro, e o
   * docblock dele diz textualmente que "não segura reprocessamentos repetidos".
   * Quem segura é a **guarda de estado**, que roda ANTES dela: com
   * `extractionState` em `PENDENTE`/`EXTRAINDO` a action recusa com *"A extração
   * já está em processamento."*. Se a primeira chamada gravou, a segunda é
   * recusada de graça, sem consumir retry e sem enfileirar segundo job.
   *
   * ⚠️ Mesma conclusão que o `retryProcessing` da fatia 4c e **mecanismo
   * diferente** — lá era unicidade no banco, aqui é estado. Vale registrar
   * porque a leitura apressada ("tem franquia, logo está protegido") chega à
   * resposta certa pelo caminho errado, e o caminho errado quebra no dia em que
   * a guarda de estado sair.
   */
  async function reprocess() {
    if (!record || reprocessing) return;
    setReprocessing(true);
    const res = await chamarAction(() => reprocessImportedRecord({ importedRecordId: record.id }), {
      semResposta: ACAO_SEM_CONFIRMACAO,
      rotulo: "extracao-reprocessar",
    });
    setReprocessing(false);
    if (!res) return;
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success("Reprocessamento iniciado. A extração é atualizada quando concluir.");
    router.refresh();
  }

  if (!record) return null;

  const fileView = {
    id: record.id,
    title: record.title,
    mimeType: record.mimeType,
    pageCount: record.pageCount,
  };

  return (
    <>
      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogContent className="max-w-5xl">
          <DialogHeader>
            <DialogTitle>Revisar extração</DialogTitle>
            <DialogDescription>
              Revise e corrija os campos extraídos do arquivo. Confira que é o paciente certo antes
              de salvar.
            </DialogDescription>
          </DialogHeader>

          {/* Paciente destino em destaque (pegar upload no paciente errado). */}
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border border-border bg-surface-2 px-3 py-2">
            <User aria-hidden className="size-4 text-text-2" strokeWidth={1.5} />
            <span className="text-sm text-text-2">Paciente:</span>
            <span className="font-semibold text-text">{patientName}</span>
            <span className="text-sm text-text-2">· {record.title}</span>
          </div>

          {/* Banner de origem (D41) — visível sem scroll, no topo. */}
          <Card className="flex items-start gap-3 border-warning/40 bg-surface-warning p-4">
            <AlertTriangle
              aria-hidden
              className="mt-0.5 size-5 shrink-0 text-warning-strong"
              strokeWidth={2}
            />
            <div className="min-w-0">
              <p className="font-semibold text-text">{IMPORTED_RECORD_BADGE_TEXT}</p>
              <p className="mt-0.5 text-sm text-text-2">
                O arquivo original é o documento válido. Esta extração é um índice editável para
                busca — corrigi-la não cria um registro assinado.
              </p>
            </div>
          </Card>

          <div className="grid gap-5 lg:grid-cols-2">
            {/* Coluna do arquivo */}
            <div className="lg:sticky lg:top-0 lg:self-start">
              <button
                type="button"
                aria-expanded={fileOpen}
                onClick={() => setFileOpen((o) => !o)}
                className="flex min-h-11 w-full items-center justify-between rounded-md border border-border bg-surface px-3 text-sm font-semibold text-text transition-colors hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring lg:hidden"
              >
                {fileOpen ? "Ocultar arquivo" : "Ver arquivo"}
                {fileOpen ? (
                  <ChevronUp aria-hidden className="size-4" strokeWidth={1.5} />
                ) : (
                  <ChevronDown aria-hidden className="size-4" strokeWidth={1.5} />
                )}
              </button>
              <div className={cn("mt-2 lg:mt-0", !fileOpen && "hidden lg:block")}>
                <ImportedRecordFilePanel
                  record={fileView}
                  enabled={open}
                  className="h-[46vh] lg:h-[62vh]"
                />
              </div>
            </div>

            {/* Coluna dos campos */}
            <div className="flex min-w-0 flex-col gap-4">
              {isProcessing && (
                <div
                  role="status"
                  aria-live="polite"
                  className="flex items-center gap-2 rounded-lg border border-border bg-surface-2 px-3 py-2.5 text-sm text-text-2"
                >
                  <Loader2
                    aria-hidden
                    className="size-4 shrink-0 animate-spin text-info motion-reduce:animate-none"
                  />
                  Extraindo os campos deste registro. Os campos ficam disponíveis quando concluir.
                </div>
              )}

              {isFailed && (
                <Card className="flex flex-col gap-3 border-danger/40 bg-[color-mix(in_srgb,var(--danger)_8%,var(--surface))] p-4">
                  <div className="flex items-start gap-2">
                    <AlertTriangle
                      aria-hidden
                      className="mt-0.5 size-5 shrink-0 text-danger"
                      strokeWidth={2}
                    />
                    <div className="min-w-0">
                      <p className="font-semibold text-text">A extração automática falhou</p>
                      <p className="mt-0.5 text-sm text-text-2">
                        {record.extractionError ??
                          "Não foi possível extrair os campos deste arquivo."}
                      </p>
                    </div>
                  </div>
                  <p className="text-sm text-text-2">
                    Você pode reprocessar ou preencher os campos manualmente — o arquivo continua
                    acessível ao lado.
                  </p>
                  {canEdit && (
                    <Button
                      type="button"
                      variant="secondary"
                      className="self-start"
                      loading={reprocessing}
                      onClick={reprocess}
                    >
                      <RefreshCw aria-hidden className="size-4" strokeWidth={1.5} />
                      Reprocessar
                    </Button>
                  )}
                </Card>
              )}

              {isEmpty && (
                <div className="flex flex-col gap-3 rounded-lg border border-border bg-surface-2 p-4">
                  <p className="text-sm text-text-2">
                    Este registro ainda não tem extração automática. Preencha os campos manualmente
                    ou gere a extração por IA.
                  </p>
                  {canEdit && (
                    <Button
                      type="button"
                      variant="secondary"
                      className="self-start"
                      loading={reprocessing}
                      onClick={reprocess}
                    >
                      <Sparkles aria-hidden className="size-4" strokeWidth={1.5} />
                      Gerar extração
                    </Button>
                  )}
                </div>
              )}

              {REVIEW_SECTIONS.map((section) => (
                <Card key={section.label} className="p-5">
                  <h3 className="mb-3 text-h3 uppercase tracking-[0.06em] text-primary">
                    {section.label}
                  </h3>
                  <div className="flex flex-col gap-4">
                    {section.keys.map((key) => {
                      const meta = CANONICAL_FIELDS[key];
                      const id = `imported-field-${key}`;
                      return (
                        <div key={key} className="flex flex-col gap-1.5">
                          <Label htmlFor={id}>{meta.label}</Label>
                          {meta.kind === "text" ? (
                            <Input
                              id={id}
                              value={values[key] ?? ""}
                              readOnly={fieldsLocked}
                              onChange={(e) =>
                                setValues((v) => ({ ...v, [key]: e.target.value }))
                              }
                              className={cn(fieldsLocked && "bg-surface-2 opacity-90")}
                            />
                          ) : (
                            <Textarea
                              id={id}
                              value={values[key] ?? ""}
                              readOnly={fieldsLocked}
                              rows={meta.kind === "list" ? 3 : 4}
                              aria-describedby={
                                meta.kind === "list" && !fieldsLocked ? `${id}-hint` : undefined
                              }
                              onChange={(e) =>
                                setValues((v) => ({ ...v, [key]: e.target.value }))
                              }
                              className={cn(fieldsLocked && "bg-surface-2 opacity-90")}
                            />
                          )}
                          {meta.kind === "list" && !fieldsLocked && (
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
            </div>
          </div>

          {/* Barra de ação — fixa no rodapé do Dialog. NÃO existe "aprovar"/"assinar"/
              "converter em prontuário" (D40). */}
          <div className="sticky bottom-0 -mx-6 -mb-6 mt-1 flex flex-wrap items-center justify-end gap-2 border-t border-border bg-surface px-6 py-3">
            {canEdit && dirty && !fieldsLocked && (
              <span className="mr-auto text-sm text-text-2">Alterações não salvas</span>
            )}
            <Button type="button" variant="ghost" onClick={() => handleOpenChange(false)}>
              Fechar
            </Button>
            {canEdit && (
              <Button
                type="button"
                loading={saving}
                disabled={!dirty || fieldsLocked}
                onClick={save}
              >
                Salvar
              </Button>
            )}
          </div>
        </DialogContent>
      </Dialog>

      <AlertDialog open={confirmClose} onOpenChange={setConfirmClose}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="text-text">Descartar alterações?</AlertDialogTitle>
            <AlertDialogDescription>
              Você editou os campos e ainda não salvou. Se sair agora, as alterações serão perdidas.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Continuar editando</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setConfirmClose(false);
                onOpenChange(false);
              }}
            >
              Descartar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
