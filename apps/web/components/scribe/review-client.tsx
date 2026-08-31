"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, ChevronUp, PenLine, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { prontuarioLock } from "@repo/core";
import {
  ALTERACAO_SEM_CONFIRMACAO,
  CANONICAL_FIELDS,
  SALVAMENTO_SEM_CONFIRMACAO,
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
import { chamarAction } from "@/lib/chamar-action";
import { approveSession, saveDraftEdits } from "@/lib/actions/scribe";
import { editEntryWithinWindow } from "@/lib/actions/prontuario";
import { AddendumPanel, type AddendumRow } from "./addendum-panel";
import { AnamneseButton, type AnamneseTemplateOption } from "./anamnese-dialog";
import { CancelEncounterDialog } from "./cancel-encounter-dialog";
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
  addenda,
  anamneseTemplates,
  isAuthor,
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
    /** Assinatura ICP: trava na hora, independente dos 30 min (Épico 30). */
    icpSignedAt: string | null;
    contentHash: string | null;
    content: StructuredProntuario;
  } | null;
  /** Retificações já registradas (Épico 30). */
  addenda: AddendumRow[];
  /** Modelos de anamnese da clínica, para o botão de triagem. */
  anamneseTemplates: AnamneseTemplateOption[];
  /** É o autor do encontro? Só ele edita, aprova e adiciona adendo. */
  isAuthor: boolean;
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
  const [cancelOpen, setCancelOpen] = useState(false);

  const template = templates.find((t) => t.id === templateId) ?? templates[0];

  /*
   * TRAVA DE 30 MINUTOS (Épico 30).
   *
   * Antes deste épico `readOnly` era `!!approved`: aprovou, fechou. Agora
   * existe uma janela — aprovado ainda edita por 30 min, e só depois vira
   * adendo.
   *
   * O relógio corre no CLIENTE porque a janela fecha enquanto a tela está
   * aberta: sem o tick, o médico continuaria vendo campos editáveis depois do
   * prazo e só descobriria no erro do servidor. `prontuarioLock` é a MESMA
   * função pura que a action consulta, então os dois nunca discordam sobre o
   * estado — o que muda é só quando cada um pergunta.
   */
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    if (!approved) return;
    const id = setInterval(() => setNow(new Date()), 15_000);
    return () => clearInterval(id);
  }, [approved]);

  const lock = approved
    ? prontuarioLock(
        {
          signedAt: new Date(approved.signedAt),
          icpSignedAt: approved.icpSignedAt ? new Date(approved.icpSignedAt) : null,
        },
        now,
      )
    : null;

  const readOnly = !!approved && !!lock?.locked;
  /** Aprovado, mas ainda dentro da janela: edita e salva na entry. */
  const editingApproved = !!approved && !lock?.locked;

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

  /**
   * ☠️ SALVAR TEXTO CLÍNICO — e a única frase de **LEITURA** desta fatia.
   * **B446**, fatia 4b.
   *
   * ═══════════════════════════════════════════════════════════════════════════
   * O QUE MUDOU: a chamada passa pelo `chamarAction`, que **nunca rejeita**. Sem
   * ele, uma promessa rejeitada aqui custava o pior desfecho desta tela — o
   * médico revisou o prontuário, clicou em Salvar, leu **zero** toasts e ficou
   * com o botão preso em "Carregando…", sem saber se o texto foi para algum
   * lugar.
   *
   * ═══════════════════════════════════════════════════════════════════════════
   * 🔴 POR QUE A FRASE É DE LEITURA, NUM BOTÃO ESCRITO "SALVAR"
   *
   * A regra permanente decide pela **consequência de repetir**, não pelo verbo —
   * e os dois destinos deste handler CONVERGEM:
   *
   *   • `saveDraftEdits` → `prontuarioDraft.update` com o mesmo payload. Nada é
   *     criado; o segundo salvamento deixa exatamente o mesmo estado.
   *   • `editEntryWithinWindow` → `prontuarioEntry.update` com o mesmo `content`
   *     e o `contentHash` recalculado pela MESMA fórmula determinística. E se a
   *     janela de 30 min fechar no meio, a segunda tentativa é recusada com
   *     frase de gente (*"A janela de edição encerrou…"*), não com jargão.
   *
   * ⛔ **E a frase de escrita seria conselho vazio, medido.** Ela manda *"confira
   * nesta tela"*, e esta tela **não consegue** mostrar se o salvamento pegou: os
   * campos são semeados por `useState(() => …)`, que roda uma vez — com
   * `initialStructured` novo chegando por prop (que é o que o `router.refresh()`
   * produz), o campo leu `'dor de cabeça'` **antes e depois** (28/08/2026, jsdom,
   * `react@19.2.7`). O médico conferiria o próprio rascunho local e concluiria o
   * que já achava. É a armadilha da `CONEXAO_SEM_RESPOSTA`, por outro caminho.
   *
   * ✅ A mesma medição mata o medo do outro lado: o refresh **não** destrói o que
   * o médico está digitando. O estado sobrevive; é o que ele revela que é nulo.
   *
   * ⚠️ **Por isso não há `executarGesto` — e não é omissão, é o TIPO.**
   * `FraseSemGesto` não aceita gesto, e chamar `router.refresh()` logo depois
   * seria burlar o contrato com passos extras.
   *
   * ⚠️ O `router.refresh()` que continua abaixo é de outro assunto: ele responde
   * a uma RECUSA que o servidor de fato deu (a janela fechou), e aí há um estado
   * novo conhecido para buscar — o painel de adendo no lugar dos campos.
   */
  async function save() {
    setSaving(true);
    /*
     * Dois destinos, e o certo depende da trava (Épico 30):
     *
     * - rascunho ainda não aprovado → `saveDraftEdits`, como sempre foi;
     * - aprovado DENTRO da janela → `editEntryWithinWindow`, que sobrescreve o
     *   `ProntuarioEntry` e recalcula o hash de integridade.
     *
     * Salvar no rascunho um prontuário já aprovado não teria efeito nenhum no
     * registro — a entry é o que vale, e o médico acharia que corrigiu.
     */
    const res = await chamarAction(
      () =>
        editingApproved
          ? editEntryWithinWindow({
              entryId: approved!.entryId,
              structured: buildStructured(),
            })
          : saveDraftEdits({
              sessionId,
              structured: buildStructured(),
              editedFields: [...editedNow] as CanonicalFieldKey[],
              templateId,
            }),
      {
        semResposta: SALVAMENTO_SEM_CONFIRMACAO,
        /* Rótulo ESTÁTICO de desenvolvedor, nos dois ramos: nada da tela entra. */
        rotulo: editingApproved ? "salvar-correcao-na-janela" : "salvar-rascunho",
      },
    );
    setSaving(false);
    /* `null` quer dizer *o médico já foi avisado pelo helper*. */
    if (!res) return;
    if (!res.ok) {
      toast.error(res.error);
      // A janela pode ter fechado entre abrir a tela e clicar: recarregar traz
      // o estado real, com o painel de adendo no lugar dos campos.
      if (editingApproved) router.refresh();
      return;
    }
    toast.success(editingApproved ? "Correção salva no prontuário." : "Rascunho salvo.");
    if (editingApproved) router.refresh();
  }

  /**
   * ☠️ O ATO QUE FECHA O PRONTUÁRIO — e a decisão de trava que vai CONTRA o
   * padrão desta fatia. **B446**, fatia 4b.
   *
   * ═══════════════════════════════════════════════════════════════════════════
   * 🔴 CLASSE DE ESCRITA, MESMO REPETIR CONVERGINDO — e é o dado que decide
   *
   * Medido: `DRAFT_STATE_TRANSITIONS.APROVADO === []`
   * (`packages/contracts/src/enums.ts:67`, *"estado terminal"*), e `approveDraft`
   * chama `assertTransition` **antes** do `createEntry`. Uma segunda aprovação
   * portanto **não** cria uma segunda `ProntuarioEntry`.
   *
   * ⛔ E ainda assim a frase de leitura estava proibida aqui, porque ela promete
   * um desfecho legível — *"tente de novo, a resposta vai dizer isso"*, como a
   * `CANCELAMENTO_SEM_CONFIRMACAO` promete. A resposta que volta é
   * `InvalidTransitionError`: **`"Transição inválida: APROVADO → APROVADO"`**
   * (`packages/core/src/errors.ts:17`), que o `toast.error(res.error)` logo
   * abaixo joga inteira na tela. A promessa seria falsa no instante em que fosse
   * escrita (B432).
   *
   * ✅ A frase de escrita, ao contrário, é verdadeira nas duas metades: não
   * afirma falha, e aqui **há mesmo o que conferir**. Medido no mesmo banco de
   * prova: com `approved` mudando de `null` para objeto, a tela passa a dizer
   * "Janela de correção aberta" e "Aprovado" — tudo derivado de PROP, não de
   * estado semeado. O `router.refresh()` revela.
   *
   * ═══════════════════════════════════════════════════════════════════════════
   * 🔴 A TRAVA **PERMANECE** NO CAMINHO FELIZ — o `setApproving(false)` saiu de
   * depois do `await` e passou a morar só nos ramos de saída.
   *
   * `approve()` não navega: só recarrega. Enquanto o RSC não volta, esta barra de
   * ações continua montada e o botão continua clicável — e o segundo clique
   * alcança `approveSession` de novo, para colher o jargão do parágrafo acima. A
   * trava não vira armadilha porque, quando o refresh chega, `approved` deixa de
   * ser nulo, `editingApproved` vira `true` e o bloco inteiro sai de cena sozinho.
   *
   * ✅ E ela **compra mesmo** o segundo clique: o `Button` de `packages/ui`
   * neutraliza o handler enquanto carrega
   * (`onClick={carregando ? undefined : props.onClick}`), com `aria-disabled` em
   * vez de `disabled` para não roubar o foco. Se fosse só pintura, a decisão não
   * valeria nada — e é isso que o caso `a trava BARRA o segundo clique` afirma.
   */
  async function approve() {
    setApproving(true);
    const res = await chamarAction(
      () =>
        approveSession({
          sessionId,
          structured: buildStructured(),
          editedFields: [...editedNow] as CanonicalFieldKey[],
        }),
      {
        /* ESCRITA: ver o bloco acima. Não afirma falha, manda CONFERIR — e o
           gesto é o que torna a conferência possível. */
        semResposta: ALTERACAO_SEM_CONFIRMACAO,
        rotulo: "aprovar-prontuario",
        executarGesto: () => router.refresh(),
      },
    );
    if (!res || !res.ok) {
      setApproving(false);
      /* `null` quer dizer *o médico já foi avisado pelo helper*. */
      if (res) toast.error(res.error);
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
            ) : editingApproved ? (
              /* Contagem regressiva explícita: a pessoa precisa saber que a
                 correção direta tem prazo ANTES de o prazo passar. */
              <>
                Aprovado. Você ainda pode corrigir direto por{" "}
                <strong className="text-text">
                  {Math.max(1, Math.ceil((lock?.remainingMs ?? 0) / 60_000))} min
                </strong>
                ; depois disso, só por adendo.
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
        ) : editingApproved ? (
          <Badge variant="warning">Janela de correção aberta</Badge>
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
              {/* "Descartar" virou "Cancelar encontro" (Épico 30): a ação
                  agora exige motivo e explica o destino do prontuário antes de
                  confirmar, em vez de descartar em um clique. */}
              <Button
                type="button"
                variant="ghost"
                className="mr-auto text-danger hover:bg-danger/10"
                onClick={() => setCancelOpen(true)}
              >
                Cancelar encontro
              </Button>
              {/* Anamnese só faz sentido antes de aprovar: é entrada de dado. */}
              {!editingApproved && isAuthor && (
                <AnamneseButton sessionId={sessionId} templates={anamneseTemplates} />
              )}
              <Button type="button" variant="secondary" loading={saving} onClick={save}>
                {editingApproved ? "Salvar correção" : "Salvar rascunho"}
              </Button>
              {canApprove && !editingApproved && (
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
                        Você confirma a autoria deste registro. Ele vira um
                        snapshot com hash de integridade. Você tem{" "}
                        <strong>30 minutos</strong> para corrigir o texto direto;
                        depois disso o prontuário fecha e a correção passa a ser
                        por <strong>adendo</strong>, que preserva o original. A
                        assinatura digital ICP-Brasil é um passo opcional — e
                        fecha o prontuário na hora.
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

          {/* Prontuário fechado: some a edição, entra o adendo. A UI oferece
              o caminho que existe, em vez de campos desabilitados sem
              explicação. */}
          {readOnly && lock && (
            <AddendumPanel
              entryId={approved.entryId}
              addenda={addenda}
              lockReason={lock.reason === "ASSINADO_ICP" ? "ASSINADO_ICP" : "PRAZO_EXPIRADO"}
              canWrite={isAuthor && canApprove}
            />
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

        {/*
          Lateral: transcrição + documentos + compartilhar.

          ⚠️ `min-w-0` é o que impede a coluna de ESTOURAR a viewport no
          celular, e o número foi MEDIDO no gate `conserta-design-ruim` do
          sprint 2 do ICP (bancada a 375px, folha compilada):

            sem `min-w-0` → trilha do grid 395,5px numa caixa de 343px,
                            `documentElement.scrollWidth` 412 contra 375 de
                            viewport = 37px de rolagem horizontal na página
            com `min-w-0` → trilha 343px, scrollWidth 375, sem rolagem

          A causa é a regra do grid: item de grid nasce com `min-width:auto`,
          então o seu min-content vira piso da trilha. Aqui o min-content de
          395,5px vem do `<span class="truncate">` do título do documento no
          `signature-panel` — `truncate` traz `white-space:nowrap`, e o texto
          inteiro (283,8px) sobe pela árvore. O `min-w-0` do próprio span não
          resolve: quem precisa poder encolher é o ITEM DO GRID.
          ⚠️ Sem efeito de ≥1024px para cima (trilha fixa de 20rem): medido
          320px de largura e sem estouro, com e sem a classe.
        */}
        <aside className="flex min-w-0 flex-col gap-4">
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
                  {/* Neutro: um encontro GRAVADO que falhou também tem
                      transcript null — dizer "entrada manual" mentia (B19). */}
                  {transcript ?? "Sem transcrição disponível."}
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
            /*
             * `!!approved`, e não `readOnly`: emitir documento depende de o
             * prontuário estar APROVADO, não de estar travado. Com a janela de
             * 30 min do Épico 30 os dois deixaram de ser sinônimos — usar
             * `readOnly` aqui esconderia os documentos justamente nos primeiros
             * 30 minutos, que é quando o médico costuma emiti-los.
             */
            enabled={!!approved && canApprove}
          />

          {!!approved && canApprove && signatureSlot}

          <ShareDialog
            patientId={patient.id}
            patientHasBirthDate={patient.hasBirthDate}
            entryId={approved?.entryId ?? null}
            existing={shareLinks}
            enabled={!!approved && canApprove}
          />
        </aside>
      </div>

      <CancelEncounterDialog
        sessionId={sessionId}
        hasApprovedEntry={!!approved}
        open={cancelOpen}
        onOpenChange={setCancelOpen}
      />
    </div>
  );
}
