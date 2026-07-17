import { FileText } from "lucide-react";
import { EmptyState } from "@/components/dashboard/empty-state";
import { requireAppContext } from "@/lib/app-context";

export default async function DocumentosPage() {
  // Stub sem dados, mas o guard (sessão + gating de assinatura) vale aqui também.
  await requireAppContext();
  return (
    <>
      <h1 className="mb-6 text-3xl font-bold">Documentos</h1>
      <EmptyState
        icon={<FileText strokeWidth={1.5} />}
        title="Documentos em construção"
        description="Receitas, atestados e anexos dos pacientes chegam na próxima leva."
      />
    </>
  );
}
