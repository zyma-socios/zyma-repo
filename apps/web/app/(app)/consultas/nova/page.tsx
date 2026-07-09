import { Mic } from "lucide-react";
import { EmptyState } from "@/components/dashboard/empty-state";

/** Stub do fluxo de consulta (scribe) — destino do CTA "Nova consulta"/"Iniciar". */
export default function NovaConsultaPage() {
  return (
    <>
      <h1 className="mb-6 text-3xl font-bold">Nova consulta</h1>
      <EmptyState
        icon={<Mic strokeWidth={1.5} />}
        title="Fluxo de consulta em construção"
        description="Aqui vai viver o scribe: gravação da consulta, transcrição e rascunho do prontuário."
      />
    </>
  );
}
