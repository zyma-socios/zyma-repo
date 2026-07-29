import { clinicDaysBetween, formatClinicDayMonth } from "@/lib/date-format";

/**
 * Briefing do paciente — hoje 100% determinístico (regras sobre os dados);
 * quando a LLM entrar (créditos da API), este texto vira o contexto do prompt
 * e a resposta enriquecida substitui as linhas. A UI não muda.
 */
export interface BriefingInput {
  name: string;
  age: number | null;
  pastCount: number;
  lastAppointment: Date | null;
  nextReturn: Date | null;
  pendingDrafts: number;
  signedEntries: number;
  stageName: string | null;
}

export function buildPatientBriefing(p: BriefingInput): string[] {
  const now = new Date();
  const first = p.name.trim().split(/\s+/)[0] ?? p.name;
  const lines: string[] = [];

  const intro = [
    first,
    p.age !== null ? `${p.age} anos` : null,
    p.stageName ? `no estágio "${p.stageName}"` : null,
  ]
    .filter(Boolean)
    .join(", ");
  lines.push(`${intro}.`);

  if (p.pastCount === 0) {
    lines.push("Primeira consulta ainda não realizada, sem histórico registrado.");
  } else {
    const last = p.lastAppointment
      ? `, a última em ${formatClinicDayMonth(p.lastAppointment)}`
      : "";
    lines.push(
      `${p.pastCount} consulta${p.pastCount > 1 ? "s" : ""} registrada${p.pastCount > 1 ? "s" : ""}${last}.`,
    );
  }

  if (p.nextReturn) {
    const days = clinicDaysBetween(p.nextReturn, now);
    lines.push(
      days <= 0
        ? "Consulta agendada para hoje."
        : `Próxima consulta em ${days} dia${days > 1 ? "s" : ""} (${formatClinicDayMonth(p.nextReturn)}).`,
    );
  }

  if (p.pendingDrafts > 0) {
    lines.push(
      `${p.pendingDrafts} rascunho${p.pendingDrafts > 1 ? "s" : ""} de prontuário aguardando sua revisão.`,
    );
  }
  if (p.signedEntries > 0) {
    lines.push(
      `${p.signedEntries} prontuário${p.signedEntries > 1 ? "s" : ""} assinado${p.signedEntries > 1 ? "s" : ""} no histórico.`,
    );
  }

  return lines;
}
