"use client";

import { useState } from "react";
import { Download, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@repo/ui/button";
import { exportPatientRecord } from "@/lib/actions/clinical-export";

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

  async function run() {
    setBusy(true);
    try {
      const result = await exportPatientRecord({ patientId });
      if (!result.ok || !result.data) {
        toast.error(result.ok ? "Falha ao exportar." : result.error);
        return;
      }
      /*
       * `<a download>` em vez de `window.open`: a URL é de outro domínio (o
       * bucket), então o atributo `download` não força o nome do arquivo — mas
       * o Content-Disposition do storage resolve, e o link direto evita que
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
    } finally {
      setBusy(false);
    }
  }

  return (
    <Button variant="tonal" onClick={run} disabled={busy}>
      {busy ? (
        <Loader2 aria-hidden className="size-5 animate-spin" strokeWidth={1.5} />
      ) : (
        <Download aria-hidden className="size-5" strokeWidth={1.5} />
      )}
      {busy ? "Montando…" : "Exportar registro"}
    </Button>
  );
}
