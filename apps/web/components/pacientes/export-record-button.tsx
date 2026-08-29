"use client";

import { useState } from "react";
import { Download } from "lucide-react";
import { toast } from "sonner";
import { FALHA_AO_ABRIR_ARQUIVO } from "@repo/contracts";
import { Button } from "@repo/ui/button";
import { exportPatientRecord } from "@/lib/actions/clinical-export";
import { chamarAction } from "@/lib/chamar-action";

/**
 * Exportar o registro do paciente (Épico 23) — LGPD art. 18, V.
 *
 * O botão só é renderizado para quem tem `prontuario:read_content`; a action
 * revalida do mesmo jeito, porque esconder botão não é controle de acesso.
 *
 * O download acontece por link presigned de 15 minutos, aberto imediatamente:
 * o zip não passa pela resposta da server action (podem ser dezenas de MB de
 * PDF, e Server Actions serializam a resposta inteira em memória).
 */
export function ExportRecordButton({ patientId }: { patientId: string }) {
  const [busy, setBusy] = useState(false);

  /**
   * ☠️ O `finally` SEM `catch` era o defeito, não a proteção — **B446**, fatia 2.
   *
   * Medido nesta bancada com o código anterior: quando a action REJEITA, o
   * `finally` roda, `busy` volta a `false`, o rótulo volta a *"Exportar
   * registro"*, o `aria-live` volta a vazio — e **zero toasts**. A tela fica
   * byte a byte igual à de quem nunca clicou, que é indistinguível da de quem
   * terminou. O `finally` não salvava nada: ele *apagava o rastro* de que algo
   * tinha acontecido.
   *
   * ⚠️ Não há mais `try`/`finally` porque não é mais preciso: `chamarAction`
   * **nunca rejeita**, então `setBusy(false)` na linha de baixo do `await` roda
   * sempre — é a garantia que o helper existe para dar.
   *
   * 🔴 **`FALHA_AO_ABRIR_ARQUIVO`, a frase de LEITURA**, e a razão é a
   * consequência de repetir: o zip é montado com `expiresAt` e expurgo próprio,
   * não é artefato clínico, não entra no prontuário e não tem duplicata que
   * sobreviva. Se o teto durável for atingido, quem responde é a própria action,
   * com a frase dela. E não existe nesta tela **nada que o médico possa
   * conferir** — ela não lista exportações —, então mandar conferir seria o
   * conselho vazio que a `CONEXAO_SEM_RESPOSTA` documenta. Sobra o que é
   * verdade e é acionável: tentar de novo.
   */
  async function run() {
    setBusy(true);
    const result = await chamarAction(() => exportPatientRecord({ patientId }), {
      semResposta: FALHA_AO_ABRIR_ARQUIVO,
      rotulo: "exportar-registro-do-paciente",
    });
    setBusy(false);

    /* `null` quer dizer *"o médico já foi avisado"*, e não *"falhou"*. */
    if (!result) return;
    if (!result.ok || !result.data) {
      toast.error(result.ok ? "Falha ao exportar." : result.error);
      return;
    }

    /*
     * `<a download>` em vez de `window.open`: a URL é de outro domínio (o
     * bucket), então o atributo `download` não força o nome do arquivo — mas o
     * Content-Disposition do storage resolve, e o link direto evita que
     * bloqueador de pop-up engula a exportação sem avisar ninguém.
     */
    const a = document.createElement("a");
    a.href = result.data.url;
    a.rel = "noopener";
    a.download = result.data.fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    toast.success("Exportação pronta. O download começou.");
  }

  return (
    <>
      {/*
        `loading` em vez de `disabled` (Épico 25): `disabled` num botão focado
        joga o foco para o <body>, e o rótulo "Montando…" trocava num elemento
        que ninguém estava lendo. Um export clínico leva dezenas de segundos —
        silêncio nesse tempo faz a pessoa tocar de novo.
      */}
      <Button variant="tonal" onClick={run} loading={busy}>
        <Download aria-hidden className="size-5" strokeWidth={1.5} />
        Exportar registro
      </Button>
      <p role="status" aria-live="polite" className="sr-only">
        {busy ? "Montando o pacote de exportação." : ""}
      </p>
    </>
  );
}
