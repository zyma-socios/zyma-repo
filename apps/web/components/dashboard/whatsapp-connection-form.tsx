"use client";

import { useState, useTransition } from "react";
import { MessageCircle } from "lucide-react";
import { Button } from "@repo/ui/button";
import { connectWhatsApp, disconnectWhatsApp } from "@/lib/actions/whatsapp-connection";

interface Props {
  connected: boolean;
  phone: string | null;
  provider: string | null;
}

/**
 * Conectar / desconectar a conta da clínica.
 *
 * Com o provedor real, o botão abre o Embedded Signup (widget da Meta ou
 * redirect do BSP) e volta com um código. Enquanto a escolha do provedor está
 * em aberto, o adapter é o stub e o código é simbólico — o resto do fluxo
 * (gravar conexão, rotear inbound, enviar pela conta) é idêntico.
 */
export function WhatsAppConnectionForm({ connected, phone, provider }: Props) {
  const [pending, start] = useTransition();
  const [erro, setErro] = useState<string | null>(null);

  const conectar = () =>
    start(async () => {
      setErro(null);
      const result = await connectWhatsApp({ code: "stub-authorization-code" });
      if (!result.ok) setErro(result.error);
    });

  const desconectar = () =>
    start(async () => {
      setErro(null);
      const result = await disconnectWhatsApp();
      if (!result.ok) setErro(result.error);
    });

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3 text-sm">
        <MessageCircle className="size-5 text-primary" strokeWidth={1.5} />
        {connected ? (
          <span>
            Conectada{phone ? ` — ${phone}` : ""}
            {provider ? ` (${provider})` : ""}
          </span>
        ) : (
          <span className="text-muted">
            Nenhuma conta conectada. As mensagens saem pelo número da Zyma.
          </span>
        )}
      </div>

      {erro ? <p className="text-sm text-destructive">{erro}</p> : null}

      {connected ? (
        <Button variant="secondary" onClick={desconectar} disabled={pending}>
          {pending ? "Desconectando..." : "Desconectar"}
        </Button>
      ) : (
        <Button onClick={conectar} disabled={pending}>
          {pending ? "Conectando..." : "Conectar conta da clínica"}
        </Button>
      )}
    </div>
  );
}
