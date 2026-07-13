/** Modos de captura do scribe (CLAUDE.md §2/§5). Módulo puro — não é "use server". */
export const CaptureMode = {
  AMBIENTE: "AMBIENTE",
  DITADO: "DITADO",
  MANUAL: "MANUAL",
} as const;
export type CaptureMode = (typeof CaptureMode)[keyof typeof CaptureMode];
