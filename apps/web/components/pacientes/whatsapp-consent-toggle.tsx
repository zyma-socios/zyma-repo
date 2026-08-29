"use client";

import { useState, useTransition } from "react";
import { MessageCircle } from "lucide-react";
import { CONSENTIMENTO_SEM_CONFIRMACAO } from "@repo/contracts";
import { Checkbox } from "@repo/ui/checkbox";
import { Card } from "@repo/ui/card";
import { setWhatsAppContactConsent } from "@/lib/actions/whatsapp-consent";
import { chamarAction } from "@/lib/chamar-action";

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
 * É o opt-in que o sweeper exige antes de enfileirar qualquer disparo.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ O QUE O DOCBLOCK ANTERIOR AFIRMAVA, E POR QUE ERA FALSO — **B446**
 *
 * Ele dizia: *"o optimistic update é seguro: se a action falhar, o estado volta
 * e o erro aparece"*. Isso valia para UM dos dois modos de falhar. A reversão
 * morava só no ramo `!result.ok`; quando a promessa REJEITAVA — rede caída,
 * deploy trocado no meio, resposta que não desserializa — ela não rodava.
 *
 * ⚠️ E o estrago medido nesta bancada não é o que se supunha. A rejeição dentro
 * de `startTransition` não para no componente: React a trata como erro não
 * capturado e **desmonta a raiz**. A tela não mentia — ela SUMIA (na rota, cai
 * no `app/(app)/error.tsx`), sem uma palavra sobre o consentimento. A marcação
 * ficava `aria-checked="true"` num nó **já fora do documento**, que ninguém lê.
 *
 * 🔴 É por isso que a reversão e o `chamarAction` entram JUNTOS, e não um sem o
 * outro: o helper impede a queda da tela, e é exatamente isso que **transforma a
 * queda em mentira** se a reversão não vier na mesma mudança — o componente
 * passa a sobreviver, e sobreviver exibindo o valor pedido em vez do gravado.
 * O único valor para o qual existe evidência é o último que o servidor
 * confirmou, e é ele que fica.
 *
 * ☠️ Quem decide se a mensagem sai é o BANCO, nunca esta tela. Marcado sem gravar
 * faz a clínica crer que o lembrete vai; desmarcado sem gravar faz o paciente que
 * pediu para parar continuar recebendo. Os dois lados são erro de produto de
 * saúde, e é por isso que este call-site foi o primeiro da fatia.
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
      /*
       * 🔴 `CONSENTIMENTO_SEM_CONFIRMACAO` é da classe de LEITURA — sem gesto —
       * embora registrar consentimento seja escrita. A classe se decide pela
       * consequência de REPETIR: a action só cria linha se não houver uma ATIVA e
       * só revoga se houver, então repetir CONVERGE para o valor pedido em vez de
       * empilhar registro. E não há o que conferir nesta tela: a linha de
       * `Consent` não aparece em lugar nenhum aqui, e `router.refresh()` sequer
       * alcançaria este `useState`. Mandar conferir seria conselho vazio.
       */
      const result = await chamarAction(
        () => setWhatsAppContactConsent({ patientId, allowed: next }),
        { semResposta: CONSENTIMENTO_SEM_CONFIRMACAO, rotulo: "consentimento-whatsapp" },
      );

      /*
       * 🔴 A reversão vale para os DOIS desfechos ruins, e é a linha que faltava.
       * `null` (não respondeu) e `{ok:false}` (recusou) têm em comum a única coisa
       * que importa para o que fica na tela: **não há evidência de que o valor
       * pedido tenha sido gravado**.
       *
       * ⚠️ A frase, não. Na recusa quem fala é a action, que tem o contexto
       * (permissão, dado inválido); na janela sem resposta o `chamarAction` já
       * avisou, e escrever de novo aqui daria duas mensagens para um evento.
       */
      if (!result || !result.ok) {
        setAllowed(anterior);
        if (result) setErro(result.error);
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
