"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { EarOff, Keyboard, Mic, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@repo/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@repo/ui/card";
import { Checkbox } from "@repo/ui/checkbox";
import { ENCONTRO_SEM_CONFIRMACAO } from "@repo/contracts";
import { chamarAction } from "@/lib/chamar-action";
import { startConsultationWithConsent } from "@/lib/actions/scribe";

/**
 * Gate de CONSENTIMENTO DE GRAVAÇÃO — só o tipo Consulta passa por aqui.
 *
 * Era o corpo inteiro de `new-consultation.tsx`. Virou componente próprio no
 * Épico 29 porque a tela de criação passou a ter quatro tipos e só um deles
 * grava. O conteúdo não mudou: o texto do termo, o registro em `Consent` e o
 * `AuditLog` continuam exatamente como estavam.
 *
 * ⚠️ Este é o único caminho que cria encontro do tipo CONSULTA. É de propósito:
 * `CreateManualEncounterSchema` recusa CONSULTA justamente para não existir uma
 * segunda porta que chegue ao scribe sem passar pelo consentimento.
 */
export function ConsentGate({
  patientId,
  appointmentId,
  patientPicker,
  patientChip,
}: {
  patientId: string;
  appointmentId: string | null;
  /** O seletor de paciente vive no pai (é comum a todos os tipos). */
  patientPicker: React.ReactNode;
  patientChip: React.ReactNode;
}) {
  const router = useRouter();
  const [consented, setConsented] = useState(false);
  const [pending, setPending] = useState(false);

  /**
   * ☠️ HANDLER CUJO CAMINHO FELIZ NAVEGA — a subclasse nomeada no docblock do
   * `connect()` (`signature-panel.tsx`). **B446**, fatia 4a.
   *
   * ═══════════════════════════════════════════════════════════════════════════
   * O QUE MUDOU: a chamada passa pelo `chamarAction`, que **nunca rejeita** — e
   * é a rejeição que deixava o médico sem nada na tela, porque `{ ok: false }`
   * não chega quando a chamada não chega ao servidor.
   *
   * ═══════════════════════════════════════════════════════════════════════════
   * 🔴 A TRAVA **PERMANECE** NO CAMINHO FELIZ — e por isso o `setPending(false)`
   * mudou de lugar: ele saiu de depois do `await` e passou a morar **só no ramo
   * de saída**.
   *
   * A pergunta da subclasse é *o componente sobrevive à navegação?*, e aqui a
   * resposta é **sim** — medido em `next@16.2.12`, no pacote instalado:
   * `router.push` é `startTransition(() => dispatchNavigateAction(…))`
   * (`app-router-instance.js:343-354`). Ele **retorna na hora e não desmonta
   * nada**; transição do React mantém a UI antiga montada e **clicável** até
   * comprometer. Destravar devolveria um botão pronto para o segundo clique — e
   * `startConsultationWithConsent` cria **incondicionalmente**: outra
   * `ConsultationSession`, outra linha de `Consent` (a evidência de LGPD do
   * consentimento verbal) e dois `AuditLog`.
   *
   * ⛔ E o contra-argumento do "botão morto" não se sustenta, também por
   * medição: se o RSC não vier, o Next cai em navegação de navegador para a
   * mesma URL (`fetch-server-response.js:193-200`, *"Falling back to browser
   * navigation"*). A página vai embora de um jeito ou de outro.
   *
   * ✅ **E a trava mantida COMPRA MESMO o que se espera dela** — não é só
   * pintura: o `Button` de `packages/ui` neutraliza o handler enquanto carrega
   * (`onClick={carregando ? undefined : props.onClick}`), então o segundo clique
   * não chega à action. Ele usa `aria-disabled` e não `disabled`, de propósito,
   * para não roubar o foco de quem apertou Enter — o estado segue anunciado por
   * um `role="status"`.
   *
   * ⚠️ **Mesma conclusão do `connect()`, por caminho independente** — lá o
   * artefato duplicado era uma segunda autorização no PSC; aqui é um segundo
   * consentimento sobre o mesmo ato clínico. O irmão desta subclasse que decide
   * ao contrário é o `cancel-encounter-dialog`, e a razão está escrita lá.
   */
  async function begin() {
    if (!patientId || !consented) return;
    setPending(true);
    const res = await chamarAction(
      () =>
        startConsultationWithConsent({
          patientId,
          appointmentId: appointmentId ?? undefined,
          confirmed: true,
        }),
      {
        /* ESCRITA: repetir cria o segundo encontro E o segundo consentimento.
           A frase manda conferir em Encontros, não "nesta tela" — esta tela não
           lista encontro nenhum, e mandar conferir o inconferível é conselho
           vazio. O furo do gesto está escrito na própria frase. */
        semResposta: ENCONTRO_SEM_CONFIRMACAO,
        rotulo: "iniciar-consulta-com-consentimento",
        executarGesto: () => router.refresh(),
      },
    );
    if (!res || !res.ok || !res.data) {
      setPending(false);
      /* `null` quer dizer *o médico já foi avisado pelo helper*. */
      if (res) toast.error(res.ok ? "Falha ao iniciar." : res.error);
      return;
    }
    router.push(`/encontros/${res.data.sessionId}`);
  }

  return (
    <Card className="overflow-hidden">
      <CardHeader className="bg-sec-container/30">
        <CardTitle className="text-text">Antes de começar</CardTitle>
        <CardDescription>
          A gravação só começa depois que o paciente consente. Registramos data,
          hora e finalidade.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-5 pt-5">
        {patientPicker}
        {patientChip}

        <ul className="flex flex-col gap-2.5 text-sm text-text-2">
          <li className="flex gap-2.5">
            <Mic aria-hidden className="mt-0.5 size-4 shrink-0 text-primary" strokeWidth={1.5} />
            A conversa da consulta será transcrita para rascunhar o prontuário,
            que você revisa e aprova.
          </li>
          {/*
            ⚠️ AS DUAS METADES DO AVISO (D79, opção 2, critério 8).
            A primeira já existia. A segunda faltava, e é a que tem consequência
            prática: como o áudio não fica salvo, uma falha irrecuperável (a
            conexão cai no meio do envio e o áudio nunca chega ao servidor) não
            tem como ser tentada de novo. Dizer isso ANTES é diferente de dizer
            depois — depois é desculpa, antes é escolha informada, e a pessoa que
            sabe pode anotar o essencial durante a consulta.
          */}
          <li className="flex gap-2.5">
            <EarOff aria-hidden className="mt-0.5 size-4 shrink-0 text-primary" strokeWidth={1.5} />
            <span>
              <strong className="text-text">O áudio não é guardado</strong>: é
              descartado automaticamente assim que a transcrição termina.
            </span>
          </li>
          <li className="flex gap-2.5">
            <Keyboard
              aria-hidden
              className="mt-0.5 size-4 shrink-0 text-primary"
              strokeWidth={1.5}
            />
            <span>
              Como o áudio não fica salvo,{" "}
              <strong className="text-text">
                se a transcrição falhar o caminho é o registro manual
              </strong>{" "}
              — o sistema tenta algumas vezes sozinho, e se não conseguir você
              digita o prontuário na tela de revisão.
            </span>
          </li>
          <li className="flex gap-2.5">
            <ShieldCheck aria-hidden className="mt-0.5 size-4 shrink-0 text-primary" strokeWidth={1.5} />
            <span>
              O registro do consentimento (LGPD) fica na trilha de auditoria da
              clínica. Detalhes na{" "}
              <a
                href="/privacidade"
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-sm font-semibold text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
              >
                política de privacidade
              </a>
              .
            </span>
          </li>
        </ul>

        <label className="flex cursor-pointer items-start gap-2.5 rounded-md border border-input-border bg-input-bg p-3">
          <Checkbox
            checked={consented}
            onCheckedChange={(c) => setConsented(c === true)}
            aria-describedby="consent-desc"
            className="mt-0.5"
          />
          <span id="consent-desc" className="text-sm leading-relaxed text-text">
            Informei o paciente e ele <strong>consentiu verbalmente</strong> com a
            gravação desta consulta para fins de registro em prontuário.
          </span>
        </label>

        <Button
          type="button"
          className="w-full"
          disabled={!patientId || !consented}
          loading={pending}
          onClick={begin}
        >
          Confirmar consentimento e continuar
        </Button>
      </CardContent>
    </Card>
  );
}
