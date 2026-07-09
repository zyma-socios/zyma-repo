import { redirect } from "next/navigation";
import { Settings } from "lucide-react";
import { requireAppContext } from "@/lib/app-context";
import { EmptyState } from "@/components/dashboard/empty-state";

/** Ajustes é só para ADMIN — checagem no server, não só na UI (handoff §11). */
export default async function AjustesPage() {
  const ctx = await requireAppContext();
  if (ctx.role !== "ADMIN") redirect("/");

  return (
    <>
      <h1 className="mb-6 text-3xl font-bold">Ajustes</h1>
      <EmptyState
        icon={<Settings strokeWidth={1.5} />}
        title="Ajustes em construção"
        description="Usuários, dados da clínica e billing chegam na próxima leva. As colunas do kanban você já gerencia em Pacientes."
      />
    </>
  );
}
