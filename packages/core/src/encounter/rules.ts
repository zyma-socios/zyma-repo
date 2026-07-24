import {
  ENCOUNTER_TYPE_SPEC,
  type DocumentKind,
  type EncounterFieldKey,
  type EncounterType,
} from "@repo/contracts";

/**
 * Regras de ENCONTRO (Épico 29) — funções puras, sem Prisma e sem Next.
 *
 * Vivem aqui e não no `apps/web` porque cada uma delas é consultada em MAIS DE
 * UM lugar, e é justamente aí que regra duplicada diverge:
 *
 * - `encounterUsesAi` decide o gate de consentimento (UI + action) E o débito
 *   de franquia (worker). Se os dois responderem diferente, ou a clínica paga
 *   consulta que não usou IA, ou registra consentimento de gravação para um
 *   procedimento que ninguém gravou;
 * - `canIssueDocument` decide o que a tela OFERECE e o que o servidor ACEITA.
 *   Duas cópias disso é como um exame acaba com um "pedido de exame" emitido
 *   por quem clicou numa URL montada na mão.
 */

/**
 * O tipo usa gravação + IA?
 *
 * Hoje só CONSULTA. É a única pergunta que decide as três coisas que custam:
 * franquia (Épico 21), consentimento de gravação e o pipeline do scribe.
 */
export function encounterUsesAi(type: EncounterType): boolean {
  return ENCOUNTER_TYPE_SPEC[type].usesAi;
}

/**
 * O tipo exige o consentimento de gravação?
 *
 * Deliberadamente derivado de `usesAi`, e não um campo próprio: são a mesma
 * pergunta em duas palavras, e campos independentes que sempre têm o mesmo
 * valor acabam divergindo quando alguém edita um e esquece o outro.
 *
 * O termo (`v1-gravacao-ambiente`) fala de GRAVAR a consulta. Registrar esse
 * consentimento num encontro sem gravação não é excesso de zelo: é gravar na
 * trilha de auditoria da clínica que o paciente concordou com algo que nunca
 * foi proposto a ele.
 */
export function encounterNeedsRecordingConsent(type: EncounterType): boolean {
  return encounterUsesAi(type);
}

/** Documentos que o tipo permite emitir (vazio = nenhum). */
export function documentsForEncounter(type: EncounterType): DocumentKind[] {
  return [...ENCOUNTER_TYPE_SPEC[type].documents];
}

/**
 * Este tipo pode emitir este documento?
 *
 * É a checagem do SERVIDOR. A tela já não oferece o que não cabe, mas esconder
 * botão não é controle de acesso — o Épico 14 fechou dois furos que eram
 * exatamente isso.
 */
export function canIssueDocument(type: EncounterType, kind: DocumentKind): boolean {
  return ENCOUNTER_TYPE_SPEC[type].documents.includes(kind);
}

/** Campos canônicos que o formulário do tipo preenche. */
export function fieldsForEncounter(type: EncounterType) {
  return ENCOUNTER_TYPE_SPEC[type].fields;
}

export interface EncounterFieldsValidation {
  ok: boolean;
  /** Rótulos dos campos obrigatórios que vieram vazios. */
  missing: string[];
}

/**
 * Valida os campos obrigatórios do tipo.
 *
 * Zod garante FORMATO (string, tamanho); esta função garante a regra de
 * NEGÓCIO, que muda por tipo: um exame sem resultados não é registro de exame,
 * é uma linha em branco no prontuário do paciente.
 *
 * Só olha os campos que o tipo declara. Campo enviado a mais é ignorado aqui —
 * quem descarta o que não pertence ao tipo é `pickEncounterFields`.
 */
export function validateEncounterFields(
  type: EncounterType,
  fields: Partial<Record<EncounterFieldKey, string>>,
): EncounterFieldsValidation {
  const missing = ENCOUNTER_TYPE_SPEC[type].fields
    .filter((f) => f.required && !fields[f.key]?.trim())
    .map((f) => f.label);
  return { ok: missing.length === 0, missing };
}

/**
 * Fica só com os campos que o tipo declara, já podados de espaço em branco.
 *
 * Existe para o servidor não confiar no formulário: sem isto, mandar
 * `{ prescricoes: [...] }` no corpo da requisição escreveria direto no
 * prontuário um campo que a tela daquele tipo nunca mostrou. Campo vazio sai
 * do objeto em vez de virar string vazia — `""` no prontuário renderiza como
 * seção existente e sem conteúdo.
 */
export function pickEncounterFields(
  type: EncounterType,
  fields: Partial<Record<EncounterFieldKey, string>>,
): Record<string, string> {
  const allowed = ENCOUNTER_TYPE_SPEC[type].fields.map((f) => f.key);
  const out: Record<string, string> = {};
  for (const key of allowed) {
    const value = fields[key]?.trim();
    if (value) out[key] = value;
  }
  return out;
}
