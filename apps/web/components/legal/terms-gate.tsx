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
import { ACEITE_SEM_CONFIRMACAO } from "@repo/contracts";
import { recordTermsAcceptance } from "@/lib/actions/legal";
import { chamarAction } from "@/lib/chamar-action";

/**
 * Re-aceite de termos (Épico 7 §13): dialog BLOQUEANTE mostrado quando o
 * usuário autenticado ainda não aceitou a TERMS_VERSION corrente (nova versão
 * publicada, ou registro do signup perdido). Sem fechar por Esc/clique fora —
 * a única saída é aceitar (ou sair da página).
 */
export function TermsGate({ version }: { version: string }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);

  /**
   * ☠️ **B446, fatia 8 — o call-site em que o silêncio TRANCAVA a pessoa fora do
   * app, e não só a deixava em dúvida.**
   *
   * Este diálogo é bloqueante de propósito: `onEscapeKeyDown`,
   * `onPointerDownOutside` e `onInteractOutside` com `preventDefault()`, e o
   * botão de fechar escondido por CSS. A única saída é aceitar. Com a promessa
   * rejeitando, o `setLoading(false)` da linha seguinte nunca rodava — o botão
   * ficava em `loading`, o `Button` do DS neutraliza o `onClick` enquanto
   * `loading`, e não sobrava saída nenhuma a não ser recarregar a página. Nas
   * outras superfícies o silêncio custa hesitação; aqui custava o app inteiro.
   * ⛔ O `chamarAction` **nunca rejeita**, então a linha de baixo roda sempre —
   * é a razão de o helper não ter `destravar`, e é o que devolve a saída.
   *
   * ✅ **Classe de LEITURA, e a idempotência é de DESENHO**:
   * `recordTermsAcceptance` faz `findFirst({ userId, version })` e só cria a
   * linha de `TermsAcceptance` se não houver — o `AuditLog` fica sob o mesmo
   * `!existing`. Aceitar de novo não produz um segundo aceite, e repetir é o
   * único jeito de sair da dúvida.
   *
   * 🔴 **Por que a frase é PRÓPRIA e não a `CONTA_SEM_CONFIRMACAO`**: aqui o
   * risco caro não é o registro duplicado — é a pessoa **acreditar que aceitou**
   * e seguir usando o produto sobre um aceite que nunca existiu, quando é esse
   * aceite que sustenta a base legal. O porquê inteiro está no docblock da
   * `ACEITE_SEM_CONFIRMACAO`.
   */
  async function accept() {
    setLoading(true);
    const res = await chamarAction(() => recordTermsAcceptance(), {
      semResposta: ACEITE_SEM_CONFIRMACAO,
      rotulo: "termos-aceitar",
    });
    setLoading(false);
    if (!res) return;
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
            Leia{" "}
            <Link
              href="/privacidade"
              target="_blank"
              className="font-semibold text-primary underline-offset-4 hover:underline"
            >
              o documento completo
            </Link>
            .
          </span>
        </p>

        <DialogFooter>
          <Button type="button" className="w-full sm:w-auto" loading={loading} onClick={accept}>
            Li e aceito, continuar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
