"use client";

import { useEffect, useState, useTransition } from "react";
import { Download, FileArchive, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@repo/ui/button";
import { Card } from "@repo/ui/card";
import {
  getClinicExportStatus,
  getClinicExportUrl,
  requestClinicExport,
  type ClinicExportStatus,
} from "@/lib/actions/clinical-export";

/**
 * Exportação do acervo da clínica (Épico 23) — a saída pela porta da frente.
 *
 * O pedido é assíncrono, então esta tela existe para dizer a verdade enquanto
 * roda. Um botão que fica "carregando" por dez minutos é indistinguível de um
 * botão quebrado — e este aparece justamente quando a pessoa está cancelando
 * a assinatura, o pior momento para parecer que o produto travou.
 */
export function ClinicExportCard({ initial }: { initial: ClinicExportStatus | null }) {
  const [status, setStatus] = useState(initial);
  const [pending, startTransition] = useTransition();
  const [downloading, setDownloading] = useState(false);

  const running = status?.status === "PENDENTE" || status?.status === "PROCESSANDO";

  // Enquanto roda, pergunta a cada 5s. Para assim que termina — polling eterno
  // numa aba esquecida é carga de banco de graça.
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => {
      void getClinicExportStatus().then(setStatus);
    }, 5000);
    return () => clearInterval(timer);
  }, [running]);

  function request() {
    startTransition(async () => {
      const result = await requestClinicExport();
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      setStatus(await getClinicExportStatus());
      toast.success("Exportação iniciada. Avisamos aqui quando ficar pronta.");
    });
  }

  async function download() {
    if (!status) return;
    setDownloading(true);
    try {
      const result = await getClinicExportUrl(status.id);
      if (!result.ok || !result.data) {
        toast.error(result.ok ? "Pacote indisponível." : result.error);
        setStatus(await getClinicExportStatus());
        return;
      }
      const a = document.createElement("a");
      a.href = result.data.url;
      a.rel = "noopener";
      a.download = result.data.fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
    } finally {
      setDownloading(false);
    }
  }

  return (
    <Card className="flex flex-col gap-4 p-5">
      <div className="flex items-start gap-3">
        <FileArchive
          aria-hidden
          className="mt-0.5 size-5 shrink-0 text-primary"
          strokeWidth={1.5}
        />
        <div className="min-w-0">
          <h3 className="font-semibold text-text">Exportar o acervo da clínica</h3>
          <p className="mt-1 text-sm text-text-2">
            Gera um pacote com o registro de todos os pacientes: cadastro,
            consultas, notas de prontuário assinadas, documentos emitidos e
            consentimentos. Vem em três formatos: JSON aberto, PDF legível e{" "}
            <strong>FHIR R4</strong>, o padrão internacional de troca de dados
            de saúde — se o próximo sistema já lê FHIR, a migração não precisa
            de conversor.
          </p>
          <p className="mt-2 text-sm text-text-2">
            Não inclui transcrição bruta nem rascunho da IA — o registro clínico
            é a nota revisada e aprovada pelo profissional.
          </p>
        </div>
      </div>

      {running && (
        <div
          role="status"
          aria-live="polite"
          className="flex items-center gap-2 rounded-md border border-border bg-surface-2 px-3 py-2 text-sm text-text-2"
        >
          <Loader2 aria-hidden className="size-4 animate-spin" strokeWidth={1.5} />
          {status.total > 0
            ? `Montando o pacote — ${status.done} de ${status.total} pacientes.`
            : "Montando o pacote…"}
        </div>
      )}

      {status?.status === "PRONTA" && (
        <div className="flex flex-wrap items-center gap-3 rounded-md border border-primary/40 bg-sec-container/25 px-3 py-2 text-sm">
          <span className="text-text">
            Pacote pronto com {status.total} paciente{status.total === 1 ? "" : "s"}.
          </span>
          <Button size="sm" onClick={download} disabled={downloading}>
            {downloading ? (
              <Loader2 aria-hidden className="size-4 animate-spin" strokeWidth={1.5} />
            ) : (
              <Download aria-hidden className="size-4" strokeWidth={1.5} />
            )}
            Baixar
          </Button>
          {status.expiresAt && (
            <span className="text-xs text-muted">
              O link expira em{" "}
              {new Date(status.expiresAt).toLocaleString("pt-BR", {
                dateStyle: "short",
                timeStyle: "short",
              })}
              .
            </span>
          )}
        </div>
      )}

      {status?.status === "EXPIRADA" && (
        <p className="rounded-md border border-border bg-surface-2 px-3 py-2 text-sm text-text-2">
          O pacote anterior expirou. Peça uma nova exportação — o arquivo é
          apagado por segurança, já que reúne o prontuário inteiro da clínica.
        </p>
      )}

      {status?.status === "FALHOU" && (
        <p className="rounded-md border border-error/40 bg-error/5 px-3 py-2 text-sm text-text">
          A exportação anterior falhou. Tente de novo; se repetir, fale com a
          gente pelo contato da Zyma.
        </p>
      )}

      <div>
        <Button variant="tonal" onClick={request} disabled={pending || running}>
          {pending && (
            <Loader2 aria-hidden className="size-5 animate-spin" strokeWidth={1.5} />
          )}
          {status?.status === "PRONTA" ? "Gerar novamente" : "Exportar tudo"}
        </Button>
      </div>

      <p className="text-xs text-muted">
        O arquivo contém dados sensíveis de saúde. A partir do download, a guarda
        é de quem baixou. Exportar não apaga nada: a Resolução CFM 1.821/2007
        exige a guarda do prontuário por 20 anos.
      </p>
    </Card>
  );
}
