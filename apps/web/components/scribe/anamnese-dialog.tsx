"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ClipboardList } from "lucide-react";
import { toast } from "sonner";
import type { AnamneseQuestion } from "@repo/contracts";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@repo/ui/select";
import { Textarea } from "@repo/ui/textarea";
import { applyAnamnese } from "@/lib/actions/prontuario";

export interface AnamneseTemplateOption {
  id: string;
  name: string;
  questions: AnamneseQuestion[];
}

/**
 * Anamnese dirigida (Épico 30): perguntas padronizadas → campos do prontuário.
 *
 * O que a tela deixa explícito, porque o médico não adivinha: as respostas
 * ACRESCENTAM ao rascunho, não substituem. Quem já digitou meia nota e resolve
 * aplicar a anamnese não perde o que escreveu.
 *
 * Pergunta em branco é ignorada de propósito — a triagem é um roteiro, não um
 * formulário obrigatório, e obrigar resposta em tudo faria o médico digitar
 * "não" oito vezes para poder salvar.
 */
export function AnamneseDialog({
  sessionId,
  templates,
  open,
  onOpenChange,
}: {
  sessionId: string;
  templates: AnamneseTemplateOption[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const [templateId, setTemplateId] = useState(templates[0]?.id ?? "");
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [pending, setPending] = useState(false);

  const template = templates.find((t) => t.id === templateId) ?? null;
  const answered = Object.values(answers).filter((v) => v.trim()).length;

  function set(id: string, value: string) {
    setAnswers((prev) => ({ ...prev, [id]: value }));
  }

  async function submit() {
    if (!template || answered === 0) return;
    setPending(true);
    const res = await applyAnamnese({ sessionId, templateId: template.id, answers });
    setPending(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success(
      `Anamnese aplicada: ${res.data?.answered ?? answered} ${
        (res.data?.answered ?? answered) === 1 ? "resposta" : "respostas"
      } no prontuário.`,
    );
    setAnswers({});
    onOpenChange(false);
    router.refresh();
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {/* Rolagem interna: um modelo de 40 perguntas não cabe na tela, e o
          diálogo não pode empurrar o rodapé para fora do alcance. */}
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="text-text">Anamnese dirigida</DialogTitle>
          <DialogDescription>
            As respostas entram no rascunho do prontuário. O que você já escreveu
            é preservado — a anamnese acrescenta, não substitui.
          </DialogDescription>
        </DialogHeader>

        {templates.length > 1 && (
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="anamnese-modelo">Modelo</Label>
            <Select
              value={templateId}
              onValueChange={(v) => {
                setTemplateId(v);
                // Resposta de um modelo não vaza para outro.
                setAnswers({});
              }}
            >
              <SelectTrigger id="anamnese-modelo">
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

        <div className="flex flex-col gap-4">
          {template?.questions.map((q) => (
            <div key={q.id} className="flex flex-col gap-1.5">
              <Label htmlFor={`q-${q.id}`}>
                {q.label}
                {q.unit && <span className="ml-1 font-normal text-muted">({q.unit})</span>}
              </Label>

              {q.type === "ESCOLHA" ? (
                <Select value={answers[q.id] || undefined} onValueChange={(v) => set(q.id, v)}>
                  <SelectTrigger id={`q-${q.id}`}>
                    <SelectValue placeholder="Escolha" />
                  </SelectTrigger>
                  <SelectContent>
                    {(q.options ?? []).map((o) => (
                      <SelectItem key={o} value={o}>
                        {o}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : q.type === "SIM_NAO" ? (
                <Select value={answers[q.id] || undefined} onValueChange={(v) => set(q.id, v)}>
                  <SelectTrigger id={`q-${q.id}`}>
                    <SelectValue placeholder="Escolha" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Sim">Sim</SelectItem>
                    <SelectItem value="Não">Não</SelectItem>
                  </SelectContent>
                </Select>
              ) : q.type === "NUMERO" ? (
                <Input
                  id={`q-${q.id}`}
                  type="number"
                  // `inputMode` numérico: teclado certo no celular, que é onde
                  // a triagem costuma ser preenchida.
                  inputMode="decimal"
                  value={answers[q.id] ?? ""}
                  onChange={(e) => set(q.id, e.target.value)}
                />
              ) : (
                <Textarea
                  id={`q-${q.id}`}
                  rows={2}
                  value={answers[q.id] ?? ""}
                  onChange={(e) => set(q.id, e.target.value)}
                />
              )}
            </div>
          ))}
        </div>

        {/*
          Caminho para gerenciar modelos DAQUI de dentro.
          O índice de Ajustes exige ADMIN (`team:read`), mas quem monta roteiro
          clínico é quem atende — um médico sem ADMIN não teria como chegar lá.
          A rota é gateada por `prontuario:create`, então este link funciona
          para ele.
        */}
        <Link
          href="/ajustes/prontuario"
          className="rounded-sm text-small text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          Criar ou editar modelos
        </Link>

        <DialogFooter>
          <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button
            type="button"
            loading={pending}
            disabled={answered === 0}
            onClick={submit}
          >
            {answered === 0
              ? "Responda ao menos uma"
              : `Aplicar ${answered} ${answered === 1 ? "resposta" : "respostas"}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Botão que abre a anamnese — some quando a clínica não tem modelo. */
export function AnamneseButton({
  sessionId,
  templates,
}: {
  sessionId: string;
  templates: AnamneseTemplateOption[];
}) {
  const [open, setOpen] = useState(false);
  if (templates.length === 0) return null;
  return (
    <>
      <Button type="button" variant="secondary" size="md" onClick={() => setOpen(true)}>
        <ClipboardList aria-hidden className="size-4" strokeWidth={1.5} />
        Anamnese dirigida
      </Button>
      <AnamneseDialog
        sessionId={sessionId}
        templates={templates}
        open={open}
        onOpenChange={setOpen}
      />
    </>
  );
}
