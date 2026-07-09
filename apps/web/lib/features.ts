/**
 * Feature flags simples por env. Convention: NEXT_PUBLIC_FEATURE_<NOME>=1 liga.
 * Server e client podem ler (são NEXT_PUBLIC).
 */
export const features = {
  /**
   * Resumo (Zyma IA) na ficha do paciente. Ligado por padrão (versão
   * determinística/briefing); NEXT_PUBLIC_FEATURE_PATIENT_SUMMARY=0 desliga.
   */
  patientSummary: process.env.NEXT_PUBLIC_FEATURE_PATIENT_SUMMARY !== "0",
} as const;
