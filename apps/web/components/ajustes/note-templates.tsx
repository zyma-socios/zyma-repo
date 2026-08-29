"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import {
  CANONICAL_FIELDS,
  type CanonicalFieldKey,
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
} from "@repo/ui/alert-dialog";
import { Badge } from "@repo/ui/badge";
import { Button, buttonVariants } from "@repo/ui/button";
import { Card } from "@repo/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@repo/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@repo/ui/dropdown-menu";
import { Input } from "@repo/ui/input";
import { Label } from "@repo/ui/label";
import { ALTERACAO_SEM_CONFIRMACAO, CONTA_SEM_CONFIRMACAO } from "@repo/contracts";
import {
  deleteNoteTemplate,
  saveNoteTemplate,
  setDefaultNoteTemplate,
} from "@/lib/actions/note-templates";
import { chamarAction } from "@/lib/chamar-action";

/**
 * Modelos de nota (B26). Um modelo é uma PARTIÇÃO dos 13 campos canônicos em
 * seções — o editor garante que todo campo caia em exatamente uma seção (o
 * servidor revalida). A UI reflete a regra; a garantia é do servidor.
 */

interface NoteTemplateRow {
  id: string;
  name: string;
  isDefault: boolean;
  sections: TemplateSection[];
}

const FIELD_KEYS = Object.keys(CANONICAL_FIELDS) as CanonicalFieldKey[];

function cloneSections(sections: TemplateSection[]): TemplateSection[] {
  return sections.map((s) => ({ label: s.label, keys: [...s.keys] }));
}

interface EditorForm {
  id?: string;
  name: string;
  sections: TemplateSection[];
}

export function NoteTemplates({ templates }: { templates: NoteTemplateRow[] }) {
  const router = useRouter();
  const [editing, setEditing] = useState<EditorForm | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<NoteTemplateRow | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const defaultTpl = templates.find((t) => t.isDefault) ?? templates[0];

  function openNew() {
    // Parte do modelo padrão (SOAP) para o usuário só ajustar, não montar do zero.
    const base = defaultTpl?.sections ?? [{ label: "Nota", keys: FIELD_KEYS }];
    setEditing({ name: "", sections: cloneSections(base) });
  }

  /**
   * ☠️ **B446, fatia 8 — arrow SEM `async` e SEM `await`** em
   * `onClick={() => onSetDefault(t)}`, a forma que descarta a promessa. **UM
   * handler, N botões**: um por modelo que ainda não é o padrão.
   *
   * ✅ **CONVERGE**: a action zera `isDefault` de todos e liga no id pedido, na
   * mesma transação. A segunda chamada com o mesmo id reescreve o mesmo estado.
   * ⛔ Recusa da repetição é `ok: true` calado — daí a frase não prometer que
   * "a resposta vai dizer isso".
   */
  async function onSetDefault(t: NoteTemplateRow) {
    setBusyId(t.id);
    const res = await chamarAction(() => setDefaultNoteTemplate({ id: t.id }), {
      semResposta: CONTA_SEM_CONFIRMACAO,
      rotulo: "modelo-nota-padrao",
    });
    setBusyId(null);
    if (!res) return;
    if (!res.ok) return void toast.error(res.error);
    toast.success(`"${t.name}" agora é o modelo padrão.`);
    router.refresh();
  }

  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-text-2">
          O modelo padrão é aplicado por default na revisão; o médico pode trocar por encontro.
        </p>
        <Button onClick={openNew}>
          <Plus strokeWidth={1.5} />
          Novo modelo
        </Button>
      </div>

      <div className="flex flex-col gap-3">
        {templates.map((t) => (
          <Card key={t.id} className="flex flex-col gap-3 p-5">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-h3 text-text">{t.name}</h3>
              {t.isDefault && <Badge variant="primary">Padrão</Badge>}
              <div className="ml-auto flex flex-wrap gap-2">
                {!t.isDefault && (
                  <Button
                    variant="ghost"
                    size="sm"
                    loading={busyId === t.id}
                    onClick={() => onSetDefault(t)}
                  >
                    Tornar padrão
                  </Button>
                )}
                <Button
                  variant="tonal"
                  size="sm"
                  onClick={() => setEditing({ id: t.id, name: t.name, sections: cloneSections(t.sections) })}
                >
                  Editar
                </Button>
                {!t.isDefault && templates.length > 1 && (
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Excluir ${t.name}`}
                    onClick={() => setDeleteTarget(t)}
                  >
                    <Trash2 strokeWidth={1.5} />
                  </Button>
                )}
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {t.sections.map((s, i) => (
                <Badge key={i} variant="neutral">
                  {s.label} · {s.keys.length}
                </Badge>
              ))}
            </div>
          </Card>
        ))}
      </div>

      {editing && (
        <EditorDialog
          initial={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            router.refresh();
          }}
        />
      )}

      <DeleteDialog
        target={deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onDeleted={() => {
          setDeleteTarget(null);
          router.refresh();
        }}
      />
    </div>
  );
}

function EditorDialog({
  initial,
  onClose,
  onSaved,
}: {
  initial: EditorForm;
  onClose: () => void;
  onSaved: () => void;
}) {
  /* O `onSaved` do pai fecha o diálogo E recarrega; o `executarGesto` da janela
     sem resposta precisa recarregar SEM fechar (ver o docblock de `save`). */
  const router = useRouter();
  const [name, setName] = useState(initial.name);
  const [sections, setSections] = useState<TemplateSection[]>(initial.sections);
  const [loading, setLoading] = useState(false);

  const assigned = new Set(sections.flatMap((s) => s.keys));
  const unassigned = FIELD_KEYS.filter((k) => !assigned.has(k));
  const hasEmptySection = sections.some((s) => s.keys.length === 0);
  const canSave =
    name.trim().length > 0 && sections.length > 0 && unassigned.length === 0 && !hasEmptySection;

  function setLabel(i: number, label: string) {
    setSections((ss) => ss.map((s, idx) => (idx === i ? { ...s, label } : s)));
  }
  function addSection() {
    setSections((ss) => [...ss, { label: `Seção ${ss.length + 1}`, keys: [] }]);
  }
  function removeSection(i: number) {
    // Os campos da seção removida voltam a ficar sem seção (aparecem no aviso).
    setSections((ss) => ss.filter((_, idx) => idx !== i));
  }
  function addField(i: number, key: CanonicalFieldKey) {
    setSections((ss) => ss.map((s, idx) => (idx === i ? { ...s, keys: [...s.keys, key] } : s)));
  }
  function removeField(i: number, key: CanonicalFieldKey) {
    setSections((ss) =>
      ss.map((s, idx) => (idx === i ? { ...s, keys: s.keys.filter((k) => k !== key) } : s)),
    );
  }

  /**
   * ☠️ **B446, fatia 8 — o ÚNICO call-site de ESCRITA desta tela, e a classe
   * depende de qual dos dois modos o diálogo está.**
   *
   * `saveNoteTemplate` tem dois caminhos: **com `id`** faz `update` (converge —
   * o mesmo nome e as mesmas seções deixam o mesmo estado), **sem `id`** faz
   * `prontuarioTemplate.create` **incondicional**. Não há dedupe por nome. No
   * modo *"Novo modelo"*, portanto, repetir cria um **segundo modelo** com o
   * mesmo conteúdo — e a `ALTERACAO_SEM_CONFIRMACAO` é a frase que serve aos
   * DOIS modos, porque ela nunca afirma falha e nunca manda repetir.
   *
   * ⛔ **Furo declarado, o mesmo da `CADASTRO_SEM_CONFIRMACAO`**: o
   * `executarGesto` é `router.refresh()`, que re-busca a lista de modelos ATRÁS
   * do diálogo mas **não o fecha** — a caminhada até a lista fica com quem
   * clicou. Fechar foi considerado e **recusado**: o diálogo carrega o modelo
   * que a pessoa acabou de montar (nome, seções, distribuição dos campos), e
   * perder isso é defeito pior que o consertado. É a mesma troca que o
   * `plan-change-dialog` desta fatia decidiu ao contrário — lá o que se perde
   * são caixas de seleção, e o que se evita é uma segunda proração.
   */
  async function save() {
    setLoading(true);
    const res = await chamarAction(
      () => saveNoteTemplate({ id: initial.id, name: name.trim(), sections }),
      {
        semResposta: ALTERACAO_SEM_CONFIRMACAO,
        rotulo: "modelo-nota-salvar",
        executarGesto: () => router.refresh(),
      },
    );
    setLoading(false);
    if (!res) return;
    if (!res.ok) return void toast.error(res.error);
    toast.success("Modelo salvo.");
    onSaved();
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>{initial.id ? "Editar modelo" : "Novo modelo"}</DialogTitle>
          <DialogDescription>
            Distribua os campos do prontuário nas seções. Cada campo entra em exatamente uma.
          </DialogDescription>
        </DialogHeader>

        <div className="flex max-h-[60vh] flex-col gap-4 overflow-y-auto pr-1">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="tpl-name">Nome do modelo</Label>
            <Input
              id="tpl-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex.: SOAP da minha clínica"
              autoFocus
            />
          </div>

          {sections.map((s, i) => (
            <div key={i} className="flex flex-col gap-2 rounded-lg border border-border p-3">
              <div className="flex items-center gap-2">
                <Input
                  value={s.label}
                  onChange={(e) => setLabel(i, e.target.value)}
                  placeholder="Nome da seção"
                  className="h-9"
                  aria-label={`Nome da seção ${i + 1}`}
                />
                {sections.length > 1 && (
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Remover seção"
                    onClick={() => removeSection(i)}
                  >
                    <Trash2 strokeWidth={1.5} />
                  </Button>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {s.keys.map((k) => (
                  <button
                    type="button"
                    key={k}
                    onClick={() => removeField(i, k)}
                    className="toque-44 relative inline-flex items-center gap-1 rounded-full bg-sec-container px-2.5 py-1 text-xs font-medium text-on-sec-container focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
                    aria-label={`Remover ${CANONICAL_FIELDS[k].label} da seção`}
                  >
                    {CANONICAL_FIELDS[k].label}
                    <X aria-hidden className="size-3" strokeWidth={2} />
                  </button>
                ))}
                {unassigned.length > 0 && (
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="sm">
                        <Plus strokeWidth={1.5} />
                        Campo
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="start">
                      {unassigned.map((k) => (
                        <DropdownMenuItem key={k} onSelect={() => addField(i, k)}>
                          {CANONICAL_FIELDS[k].label}
                        </DropdownMenuItem>
                      ))}
                    </DropdownMenuContent>
                  </DropdownMenu>
                )}
              </div>
              {s.keys.length === 0 && (
                <p className="text-xs text-danger">Adicione ao menos um campo a esta seção.</p>
              )}
            </div>
          ))}

          <Button type="button" variant="ghost" className="self-start" onClick={addSection}>
            <Plus strokeWidth={1.5} />
            Adicionar seção
          </Button>

          {unassigned.length > 0 && (
            <p className="text-xs text-warning">
              Campos ainda sem seção: {unassigned.map((k) => CANONICAL_FIELDS[k].label).join(", ")}.
            </p>
          )}
        </div>

        <DialogFooter>
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="button" loading={loading} disabled={!canSave} onClick={save}>
            Salvar modelo
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function DeleteDialog({
  target,
  onClose,
  onDeleted,
}: {
  target: NoteTemplateRow | null;
  onClose: () => void;
  onDeleted: () => void;
}) {
  const [loading, setLoading] = useState(false);

  /**
   * ☠️ **B446, fatia 8.** O botão é `AlertDialogAction` com `disabled={loading}`
   * de verdade — a trava não era pintura. O defeito era o outro:
   * `setLoading(false)` depois do `await`, sem `finally`, deixava o botão
   * desabilitado para sempre na rejeição, com o diálogo aberto e nada na tela.
   *
   * ✅ **CONVERGE**: `findUnique` vazio vira *"Modelo não encontrado."* **antes**
   * do `delete`. E a action ainda protege o piso da clínica (último modelo,
   * modelo padrão) com recusas que também são frase de gente.
   */
  async function confirm() {
    if (!target) return;
    setLoading(true);
    const res = await chamarAction(() => deleteNoteTemplate({ id: target.id }), {
      semResposta: CONTA_SEM_CONFIRMACAO,
      rotulo: "modelo-nota-remover",
    });
    setLoading(false);
    if (!res) return;
    if (!res.ok) return void toast.error(res.error);
    toast.success(`"${target.name}" foi removido.`);
    onDeleted();
  }

  return (
    <AlertDialog open={!!target} onOpenChange={(o) => !o && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Excluir modelo de nota?</AlertDialogTitle>
          <AlertDialogDescription>
            {target
              ? `"${target.name}" deixa de aparecer na revisão. Encontros já aprovados não mudam.`
              : null}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancelar</AlertDialogCancel>
          <AlertDialogAction
            onClick={confirm}
            disabled={loading}
            className={buttonVariants({ variant: "destructive", size: "md" })}
          >
            Excluir
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
