"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, Copy, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  ANAMNESE_ANSWER_TYPE_LABEL,
  AnamneseAnswerTypeSchema,
  CANONICAL_FIELDS,
  type AnamneseAnswerType,
  type AnamneseQuestion,
  type CanonicalFieldKey,
} from "@repo/contracts";
import { Badge } from "@repo/ui/badge";
import { Button } from "@repo/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@repo/ui/card";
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
import { InfoHint } from "@/components/dashboard/info-hint";
import { ALTERACAO_SEM_CONFIRMACAO, CONTA_SEM_CONFIRMACAO } from "@repo/contracts";
import {
  deleteAnamneseTemplate,
  saveAnamneseTemplate,
} from "@/lib/actions/prontuario";
import { chamarAction } from "@/lib/chamar-action";

export interface TemplateRow {
  id: string;
  name: string;
  system: boolean;
  questions: AnamneseQuestion[];
}

/**
 * CRUD de modelos de anamnese (Épico 30, item que ficou pela metade).
 *
 * As actions e o modelo padrão já existiam; faltava a porta. Enquanto ela não
 * existia, "o médico cria os próprios modelos" era uma promessa do DoD que o
 * produto não cumpria.
 *
 * O que a tela precisa deixar claro, e que um CRUD genérico não deixaria: para
 * onde vai a resposta. Cada pergunta escreve num CAMPO CANÔNICO do prontuário
 * — é isso que faz a anamnese ser entrada de dado e não um formulário paralelo.
 * Por isso o campo de destino é obrigatório e fica visível na lista, não
 * escondido num "avançado".
 */

/** Id estável de pergunta nova. Resposta é ligada por id, então ele não muda. */
function novoId(): string {
  const rnd =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `q_${rnd}`;
}

const CAMPOS = Object.keys(CANONICAL_FIELDS) as CanonicalFieldKey[];

export function AnamneseTemplates({ templates }: { templates: TemplateRow[] }) {
  const router = useRouter();
  const [editing, setEditing] = useState<TemplateRow | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  function novo() {
    setEditing({ id: "", name: "", system: false, questions: [] });
  }

  /**
   * Duplicar é o caminho de edição do modelo PADRÃO — ele é o piso de quem
   * nunca criou modelo próprio, então não se edita nem se apaga. Duplicar dá o
   * mesmo resultado prático sem tirar o chão de ninguém.
   */
  function duplicar(t: TemplateRow) {
    setEditing({
      id: "",
      name: `${t.name} (cópia)`,
      system: false,
      // Ids novos: a cópia é outro modelo, e reaproveitar id de pergunta entre
      // modelos diferentes confundiria respostas já dadas.
      questions: t.questions.map((q) => ({ ...q, id: novoId() })),
    });
  }

  /**
   * ☠️ **B446, fatia 8 — arrow SEM `async` e SEM `await`** em
   * `onClick={() => remover(t)}`. **UM handler, N botões**: um por modelo. O
   * botão usa `disabled={busyId === t.id}` de verdade, então a trava não era
   * pintura — o defeito era `setBusyId(null)` depois do `await`, que a rejeição
   * pulava, deixando aquela linha travada para sempre.
   *
   * ✅ **CONVERGE**: `findUnique` vazio vira *"Modelo não encontrado."* **antes**
   * do `delete`. Não existe segunda exclusão e não nasce `AuditLog` novo.
   * ⚠️ Convergir não é ser reversível — a exclusão feita não volta, e é por isso
   * que o `window.confirm` acima continua onde está.
   */
  async function remover(t: TemplateRow) {
    if (!confirm(`Remover o modelo "${t.name}"? Não dá para desfazer.`)) return;
    setBusyId(t.id);
    const res = await chamarAction(() => deleteAnamneseTemplate({ id: t.id }), {
      semResposta: CONTA_SEM_CONFIRMACAO,
      rotulo: "modelo-anamnese-remover",
    });
    setBusyId(null);
    if (!res) return;
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success("Modelo removido.");
    router.refresh();
  }

  return (
    <>
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <CardTitle className="flex items-center gap-1.5">
                Modelos de anamnese
                <InfoHint label="Para que servem os modelos de anamnese">
                  São roteiros de perguntas para a triagem. Cada pergunta escreve
                  num campo do prontuário, então preencher a anamnese já monta o
                  rascunho — não é um formulário separado. O modelo padrão da
                  Zyma não pode ser alterado; duplique-o para criar o seu.
                </InfoHint>
              </CardTitle>
              <CardDescription>
                Roteiros de triagem usados no botão Anamnese dirigida, dentro do
                encontro.
              </CardDescription>
            </div>
            <Button type="button" size="md" variant="tonal" onClick={novo}>
              <Plus aria-hidden className="size-4" strokeWidth={1.5} />
              Novo modelo
            </Button>
          </div>
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          {templates.map((t) => (
            <div
              key={t.id}
              className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-md border border-border p-3"
            >
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-2 text-label text-text">
                  {t.name}
                  {t.system && <Badge variant="neutral">Padrão da Zyma</Badge>}
                </p>
                <p className="mt-0.5 text-small text-text-2">
                  {t.questions.length}{" "}
                  {t.questions.length === 1 ? "pergunta" : "perguntas"}
                </p>
              </div>
              {/* Alvos de 44px e rótulo acessível em cada ação: três ícones
                  colados sem nome é toque errado garantido no celular. */}
              <div className="flex items-center gap-1">
                <Button
                  type="button"
                  variant="ghost"
                  size="md"
                  aria-label={`Duplicar ${t.name}`}
                  onClick={() => duplicar(t)}
                >
                  <Copy aria-hidden className="size-4" strokeWidth={1.5} />
                  Duplicar
                </Button>
                {!t.system && (
                  <>
                    <Button
                      type="button"
                      variant="ghost"
                      size="md"
                      aria-label={`Editar ${t.name}`}
                      onClick={() => setEditing(t)}
                    >
                      <Pencil aria-hidden className="size-4" strokeWidth={1.5} />
                      Editar
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={`Remover ${t.name}`}
                      disabled={busyId === t.id}
                      className="text-muted hover:text-danger"
                      onClick={() => remover(t)}
                    >
                      <Trash2 aria-hidden className="size-4" strokeWidth={1.5} />
                    </Button>
                  </>
                )}
              </div>
            </div>
          ))}
        </CardContent>
      </Card>

      {editing && (
        <TemplateEditor
          initial={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            router.refresh();
          }}
        />
      )}
    </>
  );
}

/* ── Editor ───────────────────────────────────────────────────────────── */

function TemplateEditor({
  initial,
  onClose,
  onSaved,
}: {
  initial: TemplateRow;
  onClose: () => void;
  onSaved: () => void;
}) {
  /* O `onSaved` do pai fecha o editor E recarrega; o `executarGesto` da janela
     sem resposta precisa recarregar SEM fechar (ver o docblock de `salvar`). */
  const router = useRouter();
  const [name, setName] = useState(initial.name);
  const [questions, setQuestions] = useState<AnamneseQuestion[]>(initial.questions);
  const [pending, setPending] = useState(false);

  function patch(i: number, campos: Partial<AnamneseQuestion>) {
    setQuestions((prev) =>
      prev.map((q, idx) => (idx === i ? ({ ...q, ...campos } as AnamneseQuestion) : q)),
    );
  }

  function mover(i: number, delta: number) {
    const alvo = i + delta;
    if (alvo < 0 || alvo >= questions.length) return;
    // A ordem das perguntas é decisão clínica de quem montou o roteiro, e ela
    // sobrevive até o prontuário (as linhas saem nessa ordem).
    setQuestions((prev) => {
      const out = [...prev];
      [out[i]!, out[alvo]!] = [out[alvo]!, out[i]!];
      return out;
    });
  }

  const problemas: string[] = [];
  if (!name.trim()) problemas.push("dê um nome ao modelo");
  if (questions.length === 0) problemas.push("adicione ao menos uma pergunta");
  if (questions.some((q) => !q.label.trim())) problemas.push("escreva todas as perguntas");
  if (questions.some((q) => q.type === "ESCOLHA" && (q.options?.length ?? 0) < 2)) {
    problemas.push("dê ao menos duas opções em cada pergunta de escolha");
  }

  /**
   * ☠️ **B446, fatia 8 — call-site de ESCRITA, e a classe depende do modo.**
   *
   * `saveAnamneseTemplate` tem dois caminhos: **com `id`** faz `update`
   * (converge; e recusa com frase de gente se o alvo for o modelo do sistema),
   * **sem `id`** faz `anamneseTemplate.create` **incondicional** — não há dedupe
   * por nome. Em *"Novo modelo de anamnese"*, repetir cria um **segundo
   * roteiro** idêntico. A `ALTERACAO_SEM_CONFIRMACAO` serve aos dois modos
   * porque não afirma falha e não manda repetir.
   *
   * ⛔ **Furo declarado, o mesmo do modelo de nota**: o `executarGesto` é
   * `router.refresh()`, que re-busca a lista ATRÁS do diálogo sem fechá-lo.
   * Fechar levaria junto o roteiro que a pessoa acabou de montar — até quarenta
   * perguntas com tipo, opções e ordem —, que é defeito pior que o consertado.
   */
  async function salvar() {
    if (problemas.length > 0) return;
    setPending(true);
    const res = await chamarAction(
      () =>
        saveAnamneseTemplate({
          id: initial.id || undefined,
          name: name.trim(),
          questions,
        }),
      {
        semResposta: ALTERACAO_SEM_CONFIRMACAO,
        rotulo: "modelo-anamnese-salvar",
        executarGesto: () => router.refresh(),
      },
    );
    setPending(false);
    if (!res) return;
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success(initial.id ? "Modelo atualizado." : "Modelo criado.");
    onSaved();
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="text-text">
            {initial.id ? "Editar modelo" : "Novo modelo de anamnese"}
          </DialogTitle>
          <DialogDescription>
            Cada pergunta escreve num campo do prontuário. Perguntas que apontam
            para o mesmo campo viram linhas, na ordem daqui.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="modelo-nome">Nome do modelo</Label>
          <Input
            id="modelo-nome"
            value={name}
            maxLength={80}
            placeholder="Ex.: Triagem de dor torácica"
            onChange={(e) => setName(e.target.value)}
          />
        </div>

        <ol className="flex flex-col gap-3">
          {questions.map((q, i) => (
            <li
              key={q.id}
              className="flex flex-col gap-3 rounded-md border border-border p-3"
            >
              <div className="flex items-center gap-2">
                <span className="text-overline uppercase text-muted">
                  Pergunta {i + 1}
                </span>
                <div className="ml-auto flex items-center gap-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={`Mover pergunta ${i + 1} para cima`}
                    disabled={i === 0}
                    onClick={() => mover(i, -1)}
                  >
                    <ArrowUp aria-hidden className="size-4" strokeWidth={1.5} />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={`Mover pergunta ${i + 1} para baixo`}
                    disabled={i === questions.length - 1}
                    onClick={() => mover(i, 1)}
                  >
                    <ArrowDown aria-hidden className="size-4" strokeWidth={1.5} />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={`Remover pergunta ${i + 1}`}
                    className="text-muted hover:text-danger"
                    onClick={() =>
                      setQuestions((prev) => prev.filter((_, idx) => idx !== i))
                    }
                  >
                    <Trash2 aria-hidden className="size-4" strokeWidth={1.5} />
                  </Button>
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor={`p-${q.id}-label`}>Pergunta</Label>
                <Input
                  id={`p-${q.id}-label`}
                  value={q.label}
                  maxLength={160}
                  placeholder="Ex.: Há quanto tempo começou?"
                  onChange={(e) => patch(i, { label: e.target.value })}
                />
              </div>

              {/* Coluna única no celular: dois selects lado a lado em 375px
                  deixam o rótulo do campo ilegível. */}
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor={`p-${q.id}-tipo`}>Tipo de resposta</Label>
                  <Select
                    value={q.type}
                    onValueChange={(v) =>
                      patch(i, {
                        type: v as AnamneseAnswerType,
                        // Trocar de tipo limpa o que não pertence ao novo.
                        options: v === "ESCOLHA" ? (q.options ?? ["", ""]) : undefined,
                        unit: v === "NUMERO" ? q.unit : undefined,
                      })
                    }
                  >
                    <SelectTrigger id={`p-${q.id}-tipo`}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {AnamneseAnswerTypeSchema.options.map((t) => (
                        <SelectItem key={t} value={t}>
                          {ANAMNESE_ANSWER_TYPE_LABEL[t]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="flex flex-col gap-1.5">
                  <Label htmlFor={`p-${q.id}-alvo`}>Escreve em</Label>
                  <Select
                    value={q.target}
                    onValueChange={(v) => patch(i, { target: v as CanonicalFieldKey })}
                  >
                    <SelectTrigger id={`p-${q.id}-alvo`}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {CAMPOS.map((c) => (
                        <SelectItem key={c} value={c}>
                          {CANONICAL_FIELDS[c].label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {q.type === "NUMERO" && (
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor={`p-${q.id}-unidade`}>
                    Unidade <span className="font-normal text-muted">(opcional)</span>
                  </Label>
                  <Input
                    id={`p-${q.id}-unidade`}
                    value={q.unit ?? ""}
                    maxLength={12}
                    placeholder="kg, mmHg, anos"
                    className="sm:w-40"
                    onChange={(e) => patch(i, { unit: e.target.value || undefined })}
                  />
                </div>
              )}

              {q.type === "ESCOLHA" && (
                <div className="flex flex-col gap-1.5">
                  <Label>Opções</Label>
                  {(q.options ?? []).map((op, oi) => (
                    <div key={oi} className="flex items-center gap-2">
                      <Input
                        value={op}
                        maxLength={60}
                        aria-label={`Opção ${oi + 1} da pergunta ${i + 1}`}
                        onChange={(e) =>
                          patch(i, {
                            options: (q.options ?? []).map((o, idx) =>
                              idx === oi ? e.target.value : o,
                            ),
                          })
                        }
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={`Remover opção ${oi + 1}`}
                        disabled={(q.options?.length ?? 0) <= 2}
                        className="text-muted hover:text-danger"
                        onClick={() =>
                          patch(i, {
                            options: (q.options ?? []).filter((_, idx) => idx !== oi),
                          })
                        }
                      >
                        <Trash2 aria-hidden className="size-4" strokeWidth={1.5} />
                      </Button>
                    </div>
                  ))}
                  <Button
                    type="button"
                    variant="ghost"
                    size="md"
                    className="self-start"
                    disabled={(q.options?.length ?? 0) >= 12}
                    onClick={() => patch(i, { options: [...(q.options ?? []), ""] })}
                  >
                    <Plus aria-hidden className="size-4" strokeWidth={1.5} />
                    Adicionar opção
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ol>

        <Button
          type="button"
          variant="secondary"
          size="md"
          className="self-start"
          disabled={questions.length >= 40}
          onClick={() =>
            setQuestions((prev) => [
              ...prev,
              { id: novoId(), label: "", type: "TEXTO", target: "queixaPrincipal" },
            ])
          }
        >
          <Plus aria-hidden className="size-4" strokeWidth={1.5} />
          Adicionar pergunta
        </Button>

        <DialogFooter>
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            type="button"
            loading={pending}
            disabled={problemas.length > 0}
            onClick={salvar}
          >
            Salvar modelo
          </Button>
        </DialogFooter>
        {/* Diz O QUE falta em vez de só desabilitar o botão em silêncio. */}
        {problemas.length > 0 && (
          <p className="text-small text-text-2">
            Para salvar: {problemas.join("; ")}.
          </p>
        )}
      </DialogContent>
    </Dialog>
  );
}
