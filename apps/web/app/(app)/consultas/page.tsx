import { Stethoscope } from "lucide-react";
import { EmptyState } from "@/components/dashboard/empty-state";

export default function ConsultasPage() {
  return (
    <>
      <h1 className="mb-6 text-3xl font-bold">Consultas</h1>
      <EmptyState
        icon={<Stethoscope strokeWidth={1.5} />}
        title="Consultas em construção"
        description="A lista de atendimentos gravados e rascunhos chega na próxima leva."
      />
    </>
  );
}
