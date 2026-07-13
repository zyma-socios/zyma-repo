/**
 * Conversões puras entre o contrato StructuredProntuario (13 campos, 4 arrays)
 * e o estado do form de revisão (tudo string; arrays = um item por linha).
 * Módulo puro — sem "use client"/"server-only": usado por page, action e form.
 */
import {
  StructuredProntuarioSchema,
  type StructuredProntuario,
} from "@repo/contracts";
import { PRONTUARIO_FIELDS } from "@repo/core/adapters";

export type ProntuarioFieldKey = keyof StructuredProntuario;

/** Fonte única das 13 chaves, na ordem canônica S-O-A-P do contrato. */
export const FIELD_KEYS: readonly ProntuarioFieldKey[] = PRONTUARIO_FIELDS.map(
  (f) => f.key,
);

/** Campos que o contrato tipa como string[] — na UI, textarea um-item-por-linha. */
export const ARRAY_FIELDS: ReadonlySet<ProntuarioFieldKey> = new Set([
  "medicacoesEmUso",
  "alergias",
  "hipotesesDiagnosticas",
  "prescricoes",
]);

/** Estado do form: as 13 chaves sempre presentes, tudo string. */
export type ReviewFormValues = Record<ProntuarioFieldKey, string>;

export function toFormValues(structured: StructuredProntuario): ReviewFormValues {
  const out = {} as ReviewFormValues;
  for (const key of FIELD_KEYS) {
    const value = structured[key];
    out[key] = Array.isArray(value) ? value.join("\n") : (value ?? "");
  }
  return out;
}

export function fromFormValues(values: ReviewFormValues): StructuredProntuario {
  const out: Record<string, string | string[]> = {};
  for (const key of FIELD_KEYS) {
    const raw = values[key];
    out[key] = ARRAY_FIELDS.has(key)
      ? raw
          .split(/\r?\n/)
          .map((item) => item.trim())
          .filter(Boolean)
      : raw;
  }
  return StructuredProntuarioSchema.parse(out);
}

/** Lê as 13 chaves do FormData (ausente → ""). */
export function readFormValues(formData: FormData): ReviewFormValues {
  const out = {} as ReviewFormValues;
  for (const key of FIELD_KEYS) {
    const raw = formData.get(key);
    out[key] = typeof raw === "string" ? raw : "";
  }
  return out;
}

/** structured do banco → contrato; tolera dado malformado (salvage campo a campo). */
export function coerceStructured(value: unknown): StructuredProntuario {
  const parsed = StructuredProntuarioSchema.safeParse(value);
  if (parsed.success) return parsed.data;
  const v = (value ?? {}) as Record<string, unknown>;
  const out: Record<string, string | string[]> = {};
  for (const key of FIELD_KEYS) {
    const raw = v[key];
    out[key] = ARRAY_FIELDS.has(key)
      ? Array.isArray(raw)
        ? raw.filter((item): item is string => typeof item === "string")
        : []
      : typeof raw === "string"
        ? raw
        : "";
  }
  return StructuredProntuarioSchema.parse(out);
}
