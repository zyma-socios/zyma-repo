"use client";

import { useState } from "react";
import { Check, Copy, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@repo/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@repo/ui/dialog";
import { Input } from "@repo/ui/input";
import { rotateCalendarFeed } from "@/lib/actions/appointments";

/**
 * Conectar calendário (handoff §6): mostra o link do feed ICS privado,
 * copiar e rotacionar token. Sem PHI no feed — só "Consulta — Zyma".
 */
export function ConnectCalendarDialog({
  open,
  onOpenChange,
  initialToken,
  origin,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  initialToken: string;
  origin: string;
}) {
  const [token, setToken] = useState(initialToken);
  const [copied, setCopied] = useState(false);
  const [rotating, setRotating] = useState(false);
  const url = `${origin}/api/calendar/${token}.ics`;

  async function copy() {
    await navigator.clipboard.writeText(url);
    setCopied(true);
    toast.success("Link copiado.");
    setTimeout(() => setCopied(false), 2000);
  }

  async function rotate() {
    setRotating(true);
    const res = await rotateCalendarFeed();
    setRotating(false);
    if (!res.ok || !res.data) {
      toast.error("Não foi possível gerar um novo link.");
      return;
    }
    setToken(res.data.token);
    toast.success("Novo link gerado — o anterior parou de funcionar.");
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="text-text">Conectar calendário</DialogTitle>
          <DialogDescription>
            Assine este link no Google Calendar, Apple Calendar ou Notion para ver
            seus horários. Os eventos aparecem como{" "}
            <strong className="text-text">“Consulta — Zyma”</strong>, sem nome de
            paciente nem dado clínico.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-3">
          <div className="flex gap-2">
            <Input
              readOnly
              value={url}
              aria-label="Link do feed de calendário"
              onFocus={(e) => e.currentTarget.select()}
              className="text-xs"
            />
            <Button
              type="button"
              variant="secondary"
              size="lg"
              className="shrink-0"
              onClick={copy}
            >
              {copied ? (
                <Check aria-hidden className="size-4" strokeWidth={2} />
              ) : (
                <Copy aria-hidden className="size-4" strokeWidth={1.5} />
              )}
              Copiar
            </Button>
          </div>

          <div className="rounded-md bg-surface-2 px-3 py-2.5 text-xs leading-relaxed text-text-2">
            No Google Calendar: Outras agendas → <strong>+</strong> → “A partir do
            URL” e cole o link. No Apple Calendar: Arquivo → Nova assinatura de
            calendário.
          </div>

          <Button
            type="button"
            variant="ghost"
            size="md"
            loading={rotating}
            onClick={rotate}
            className="self-start text-text-2"
          >
            <RefreshCw aria-hidden className="size-4" strokeWidth={1.5} />
            Gerar novo link (revoga o atual)
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
