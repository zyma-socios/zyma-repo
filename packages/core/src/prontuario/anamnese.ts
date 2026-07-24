import {
  LIST_CANONICAL_FIELDS,
  type AnamneseAnswers,
  type AnamneseQuestion,
  type CanonicalFieldKey,
} from "@repo/contracts";

/**
 * Composição da ANAMNESE nos campos canônicos do prontuário (Épico 30).
 *
 * A anamnese é ferramenta de ENTRADA: as respostas viram texto nos campos que
 * o médico já revisa e aprova. Esta função é o tradutor, e é pura porque a
 * regra de "como vira texto" precisa de teste — é ela que decide o que fica
 * escrito no prontuário de um paciente.
 */

export interface ComposeResult {
  /** Campos canônicos preenchidos. Listas viram array; o resto, string. */
  fields: Partial<Record<CanonicalFieldKey, string | string[]>>;
  /** Quantas perguntas de fato tinham resposta. */
  answered: number;
}

/** "Pergunta: resposta" — com unidade quando a pergunta declara uma. */
function line(q: AnamneseQuestion, answer: string): string {
  const value = q.unit ? `${answer} ${q.unit}` : answer;
  return `${q.label}: ${value}`;
}

/**
 * Compõe as respostas nos campos canônicos.
 *
 * Decisões que o teste fixa:
 *
 * - **Resposta vazia não vira linha.** Um prontuário com "Tem alergia a algum
 *   medicamento: " é pior que um campo ausente: parece que foi perguntado e a
 *   resposta era nada, quando na verdade não se perguntou.
 * - **Várias perguntas no mesmo campo viram várias linhas**, na ordem do
 *   modelo — a ordem das perguntas é uma decisão clínica de quem montou.
 * - **Campo de lista** (medicações, alergias) recebe UM ITEM POR RESPOSTA e
 *   sem o rótulo da pergunta: `medicacoesEmUso: ["Losartana 50mg"]`, não
 *   `["Usa alguma medicação contínua?: Losartana 50mg"]`. O rótulo faria
 *   sentido num parágrafo e não faz numa lista que o PDF renderiza com marcador.
 * - **Pergunta sem resposta correspondente é ignorada**, e resposta sem
 *   pergunta também: o modelo pode ter sido editado entre abrir e enviar.
 */
export function composeAnamnese(
  questions: readonly AnamneseQuestion[],
  answers: AnamneseAnswers,
): ComposeResult {
  const buckets = new Map<CanonicalFieldKey, string[]>();
  let answered = 0;

  for (const q of questions) {
    const raw = answers[q.id];
    const value = typeof raw === "string" ? raw.trim() : "";
    if (!value) continue;
    answered++;

    const isList = LIST_CANONICAL_FIELDS.includes(q.target);
    const bucket = buckets.get(q.target) ?? [];
    bucket.push(isList ? value : line(q, value));
    buckets.set(q.target, bucket);
  }

  const fields: Partial<Record<CanonicalFieldKey, string | string[]>> = {};
  for (const [key, lines] of buckets) {
    fields[key] = LIST_CANONICAL_FIELDS.includes(key) ? lines : lines.join("\n");
  }

  return { fields, answered };
}

/**
 * Junta a composição ao que JÁ existe no prontuário, sem sobrescrever.
 *
 * A anamnese normalmente é o primeiro contato com o registro, mas nada impede
 * de aplicá-la depois de já haver texto — e aí sobrescrever apagaria o que o
 * médico escreveu. Acrescentar no fim é a operação segura: o pior caso é
 * repetição visível, e não perda silenciosa.
 */
export function mergeIntoStructured(
  current: Record<string, unknown>,
  composed: Partial<Record<CanonicalFieldKey, string | string[]>>,
): Record<string, unknown> {
  const out: Record<string, unknown> = { ...current };

  for (const [key, value] of Object.entries(composed)) {
    const existing = out[key];

    if (Array.isArray(value)) {
      const before = Array.isArray(existing) ? (existing as string[]) : [];
      // Sem duplicar item idêntico: reaplicar a anamnese não dobra a lista.
      const merged = [...before];
      for (const item of value) if (!merged.includes(item)) merged.push(item);
      out[key] = merged;
      continue;
    }

    const before = typeof existing === "string" ? existing.trim() : "";
    out[key] = before ? `${before}\n${value}` : value;
  }

  return out;
}
