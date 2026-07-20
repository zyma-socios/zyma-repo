"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CircleAlert, ScrollText } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@repo/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@repo/ui/dialog";
import { recordTermsAcceptance } from "@/lib/actions/legal";

/**
 * Re-aceite de termos (Épico 7 §13): dialog BLOQUEANTE mostrado quando o
 * usuário autenticado ainda não aceitou a TERMS_VERSION corrente (nova versão
 * publicada, ou registro do signup perdido). Sem fechar por Esc/clique fora —
 * a única saída é aceitar (ou sair da página).
 */
export function TermsGate({ version }: { version: string }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);

  async function accept() {
    setLoading(true);
    const res = await recordTermsAcceptance();
    setLoading(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    router.refresh();
  }

  return (
    <Dialog open>
      <DialogContent
        onEscapeKeyDown={(e) => e.preventDefault()}
        onPointerDownOutside={(e) => e.preventDefault()}
        onInteractOutside={(e) => e.preventDefault()}
        className="[&>button[aria-label=Fechar]]:hidden"
      >
        <DialogHeader>
          <span className="inline-flex size-11 items-center justify-center rounded-full bg-sec-container text-on-sec-container">
            <ScrollText aria-hidden className="size-5" strokeWidth={1.5} />
          </span>
          <DialogTitle>Atualizamos nossos termos</DialogTitle>
          <DialogDescription>
            Para continuar usando a Zyma, é preciso ler e aceitar a versão{" "}
            <strong>{version}</strong> da Política de Privacidade e dos Termos
            de Uso e Consentimento.
          </DialogDescription>
        </DialogHeader>

        <p className="flex items-start gap-2 rounded-lg border border-border bg-surface-2 p-3 text-sm text-text-2">
          <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-primary" strokeWidth={1.5} />
          <span>
            O aceite fica registrado com data, hora e versão (evidência LGPD).
            Leia o documento completo em{" "}
            <Link
              href="/privacidade"
              target="_blank"
              className="font-semibold text-primary underline-offset-4 hover:underline"
            >
              zyma.com.br/privacidade
            </Link>
            .
          </span>
        </p>

        <DialogFooter>
          <Button type="button" className="w-full sm:w-auto" loading={loading} onClick={accept}>
            Li e aceito — continuar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
