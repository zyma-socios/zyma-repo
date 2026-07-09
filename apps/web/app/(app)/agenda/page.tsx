import { CalendarDays } from "lucide-react";
import { EmptyState } from "@/components/dashboard/empty-state";

export default function AgendaPage() {
  return (
    <>
      <h1 className="mb-6 text-3xl font-bold">Agenda</h1>
      <EmptyState
        icon={<CalendarDays strokeWidth={1.5} />}
        title="Agenda em construção"
        description="O calendário de agendamentos da clínica chega na próxima leva."
      />
    </>
  );
}
