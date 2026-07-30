import { StructuredProntuarioSchema, type StructuredProntuario } from "@repo/contracts";

/**
 * Concatena as extrações de VÁRIOS lotes numa só (SPEC-WEB-SITE 2.2).
 *
 * Um registro importado com mais de 5 páginas é processado em lotes de 5 (o
 * teto de imagens por chamada do LLMPort), uma chamada de visão por lote. Cada
 * chamada devolve um `StructuredProntuario` parcial; esta função os junta na
 * ordem dos lotes:
 *
 * - campos de TEXTO (queixa, história, conduta…): os pedaços não vazios são
 *   unidos com uma linha em branco, preservando a ordem das páginas;
 * - campos de LISTA (medicações, alergias, hipóteses, prescrições): os arrays
 *   são CONCATENADOS (sem dedupe — a revisão do médico decide o que é repetição;
 *   apagar por engano seria pior que listar duas vezes).
 *
 * A saída passa pelo schema (valida e descarta chave fantasma na borda), então
 * nunca se grava em `extraction` um objeto fora do contrato dos 13 campos.
 *
 * PDF é sempre UMA chamada (um objeto no storage com N páginas internas), então
 * cai no caminho de lote único e a função devolve o próprio resultado.
 */
export function mergeStructuredProntuarios(
  parts: readonly StructuredProntuario[],
): StructuredProntuario {
  // Caminho único (PDF, ou ≤5 imagens): sem junção, devolve como veio (já
  // validado pelo adapter). Evita reescrever texto quando não há o que juntar.
  if (parts.length === 1) return parts[0]!;
  if (parts.length === 0) return StructuredProntuarioSchema.parse({});

  const keys = new Set<string>();
  for (const part of parts) for (const key of Object.keys(part)) keys.add(key);

  const merged: Record<string, unknown> = {};
  for (const key of keys) {
    const values = parts
      .map((part) => (part as Record<string, unknown>)[key])
      .filter((v) => v !== undefined && v !== null);
    if (values.length === 0) continue;

    if (values.some(Array.isArray)) {
      // Concatena arrays (e promove valor solto a item, por robustez).
      merged[key] = values.flatMap((v) => (Array.isArray(v) ? v : [v]));
    } else {
      const text = values
        .map((v) => String(v).trim())
        .filter((s) => s.length > 0)
        .join("\n\n");
      if (text.length > 0) merged[key] = text;
    }
  }

  return StructuredProntuarioSchema.parse(merged);
}
