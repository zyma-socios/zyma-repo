"use client";

import { useState, useTransition } from "react";
import { MessageCircle } from "lucide-react";
import { Checkbox } from "@repo/ui/checkbox";
import { Card } from "@repo/ui/card";
import { setWhatsAppContactConsent } from "@/lib/actions/whatsapp-consent";

interface Props {
  patientId: string;
  /** Há consentimento de contato ativo no banco? */
  initialAllowed: boolean;
  /** Paciente tem telefone? Sem ele o lembrete não sai, então o toggle avisa. */
  hasPhone: boolean;
}

/**
 * Registra que o paciente autorizou receber lembretes por WhatsApp.
 *
 * É o opt-in que o sweeper exige antes de enfileirar qualquer disparo. O
 * optimistic update é seguro: se a action falhar, o estado volta e o erro
 * aparece — nada é enviado só por marcar aqui.
 */
export function WhatsAppConsentToggle({ patientId, initialAllowed, hasPhone }: Props) {
  const [allowed, setAllowed] = useState(initialAllowed);
  const [pending, start] = useTransition();
  const [erro, setErro] = useState<string | null>(null);

  const alternar = (next: boolean) => {
    const anterior = allowed;
    setAllowed(next);
    setErro(null);
    start(async () => {
      const result = await setWhatsAppContactConsent({ patientId, allowed: next });
      if (!result.ok) {
        setAllowed(anterior);
        setErro(result.error);
      }
    });
  };

  return (
    <Card className="p-6">
      <div className="flex items-start gap-3">
        <MessageCircle className="mt-0.5 size-5 shrink-0 text-primary" strokeWidth={1.5} />
        <div className="min-w-0 flex-1">
          <label className="flex cursor-pointer items-center gap-2.5">
            <Checkbox
              checked={allowed}
              disabled={pending}
              onCheckedChange={(v) => alternar(v === true)}
            />
            <span className="text-label text-text">Recebe lembretes por WhatsApp</span>
          </label>
          <p className="mt-1.5 text-small text-text-2">
            Marque com a autorização do paciente. Sem isso, nenhum lembrete é enviado.
            O paciente pode cancelar respondendo &ldquo;parar&rdquo; a qualquer mensagem.
          </p>
          {allowed && !hasPhone && (
            <p className="mt-1.5 text-small text-warning">
              Este paciente não tem telefone cadastrado — o lembrete só sai depois de
              preencher o telefone na aba Dados.
            </p>
          )}
          {erro && <p className="mt-1.5 text-small text-danger">{erro}</p>}
        </div>
      </div>
    </Card>
  );
}
