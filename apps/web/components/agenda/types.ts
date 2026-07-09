import type { AppointmentStatus, ApptType } from "@repo/contracts";

/** Consulta serializada para o client da Agenda. */
export interface AgendaAppointment {
  id: string;
  patientId: string;
  patientName: string;
  doctorId: string;
  doctorName: string;
  startsAtISO: string;
  durationMin: number;
  type: ApptType;
  status: AppointmentStatus;
  notes: string | null;
}

export interface AgendaDoctor {
  id: string;
  name: string;
}

/** Faixa de horário exibida na grade (handoff §1: padrão 07–20h). */
export const HOUR_START = 7;
export const HOUR_END = 20;
/** Altura de 1 hora na grade, em px (h-14). */
export const HOUR_PX = 56;

export function minutesFromGridStart(d: Date): number {
  return (d.getHours() - HOUR_START) * 60 + d.getMinutes();
}

/**
 * Sobreposição lado a lado (handoff §8): agrupa eventos que se sobrepõem
 * transitivamente (cluster) e distribui em colunas dentro do cluster.
 */
export function layoutOverlaps(
  events: AgendaAppointment[],
): Map<string, { col: number; cols: number }> {
  const sorted = [...events].sort(
    (a, b) => new Date(a.startsAtISO).getTime() - new Date(b.startsAtISO).getTime(),
  );
  const result = new Map<string, { col: number; cols: number }>();

  let cluster: { id: string; start: number; end: number; col: number }[] = [];
  let clusterEnd = -Infinity;

  const flush = () => {
    if (cluster.length === 0) return;
    const cols = Math.max(...cluster.map((e) => e.col)) + 1;
    for (const e of cluster) result.set(e.id, { col: e.col, cols });
    cluster = [];
  };

  for (const ev of sorted) {
    const start = new Date(ev.startsAtISO).getTime();
    const end = start + ev.durationMin * 60_000;
    if (start >= clusterEnd) {
      flush();
      clusterEnd = end;
    } else {
      clusterEnd = Math.max(clusterEnd, end);
    }
    // Primeira coluna livre dentro do cluster corrente.
    const taken = new Set(
      cluster.filter((e) => e.end > start).map((e) => e.col),
    );
    let col = 0;
    while (taken.has(col)) col++;
    cluster.push({ id: ev.id, start, end, col });
  }
  flush();
  return result;
}
