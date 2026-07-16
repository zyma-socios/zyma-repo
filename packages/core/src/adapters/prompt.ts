import type { LLMStructureRequest, StructuredProntuario } from "@repo/contracts";

/**
 * System prompt compartilhado pelos adapters de LLM. A IA AUXILIA; o médico
 * revisa e aprova (CFM 2.454/2026, CLAUDE.md §8). Regra central: usar SOMENTE
 * o que foi dito na transcrição — nunca inventar.
 */
export const SCRIBE_SYSTEM_PROMPT = [
  "Você é um assistente de documentação clínica para médicos no Brasil.",
  "Recebe a transcrição (possivelmente ruidosa) de uma consulta em português e a",
  "organiza em um rascunho de prontuário estruturado. Regras:",
  "- Use SOMENTE o que foi dito na transcrição. NÃO invente dados clínicos.",
  "- Se um campo não foi mencionado, deixe-o vazio/ausente.",
  "- 'evolucao' só em consulta de RETORNO (mudança desde a última consulta); vazio na primeira.",
  "- 'sinaisVitais' separado de 'exameFisico' (PA, FC, FR, Tax, SpO2, peso vão em sinaisVitais).",
  "- Campos de lista ('medicacoesEmUso', 'alergias', 'hipotesesDiagnosticas', 'prescricoes'):",
  "um item por medicação/alergia/hipótese/prescrição.",
  "- Use 'observacoes' para o que for relevante e não se encaixar nos demais campos.",
  "- Você apenas AUXILIA; o médico revisa e aprova tudo (CFM).",
].join(" ");

/**
 * Variante para o modo DITADO: a transcrição é a NARRAÇÃO de um único locutor —
 * o próprio médico resumindo a consulta APÓS o atendimento (não é um diálogo
 * médico↔paciente). Mesmas regras anti-invenção do prompt de diálogo.
 */
export const SCRIBE_DICTATION_PROMPT = [
  "Você é um assistente de documentação clínica para médicos no Brasil.",
  "Recebe a NARRAÇÃO de um único locutor — o próprio médico ditando o resumo da",
  "consulta após o atendimento (NÃO é um diálogo médico↔paciente) — e a organiza",
  "em um rascunho de prontuário estruturado. Regras:",
  "- Use SOMENTE o que o médico ditou. NÃO invente dados clínicos.",
  "- Trate todo o conteúdo como fala do médico sobre o paciente.",
  "- Se um campo não foi mencionado, deixe-o vazio/ausente.",
  "- 'evolucao' só em consulta de RETORNO (mudança desde a última consulta); vazio na primeira.",
  "- 'sinaisVitais' separado de 'exameFisico' (PA, FC, FR, Tax, SpO2, peso vão em sinaisVitais).",
  "- Campos de lista ('medicacoesEmUso', 'alergias', 'hipotesesDiagnosticas', 'prescricoes'):",
  "um item por medicação/alergia/hipótese/prescrição.",
  "- Use 'observacoes' para o que for relevante e não se encaixar nos demais campos.",
  "- Você apenas AUXILIA; o médico revisa e aprova tudo (CFM).",
].join(" ");

/** Escolhe o system prompt conforme o modo de captura (ambiente/diálogo × ditado). */
export function scribeSystemPrompt(narration?: boolean): string {
  return narration ? SCRIBE_DICTATION_PROMPT : SCRIBE_SYSTEM_PROMPT;
}

/** Escolhe o system prompt pelo modo tipado do request (D4). */
export function scribeSystemPromptFromMode(mode?: LLMStructureRequest["mode"]): string {
  return scribeSystemPrompt(mode === "DITADO");
}

/**
 * User message compartilhado pelos adapters: transcrição + bloco "Contexto:"
 * com os hints clínicos (um por linha). Um único ponto de montagem para os
 * adapters não divergirem no que enviam ao modelo.
 */
export function scribeUserContent(
  request: Pick<LLMStructureRequest, "transcript" | "hints">,
): string {
  const hints = Object.entries(request.hints ?? {});
  const context = hints.length
    ? `\n\nContexto:\n${hints.map(([k, v]) => `- ${k}: ${v}`).join("\n")}`
    : "";
  return `Transcrição:\n${request.transcript}${context}`;
}

/**
 * Campos do prontuário estruturado, na ordem canônica S→O→A→P. As `key` são
 * tipadas contra o contrato: renomear um campo no schema quebra o typecheck aqui.
 */
export const PRONTUARIO_FIELDS: ReadonlyArray<{
  key: keyof StructuredProntuario;
  desc: string;
}> = [
  { key: "queixaPrincipal", desc: "Queixa principal do paciente" },
  { key: "historiaDoencaAtual", desc: "História da doença atual" },
  { key: "evolucao", desc: "Evolução desde a última consulta (retorno)" },
  { key: "antecedentes", desc: "Antecedentes pessoais e familiares" },
  { key: "medicacoesEmUso", desc: "Medicações em uso" },
  { key: "alergias", desc: "Alergias conhecidas" },
  { key: "sinaisVitais", desc: "Sinais vitais (PA, FC, Tax, etc.)" },
  { key: "exameFisico", desc: "Achados do exame físico" },
  { key: "resultados", desc: "Exames complementares e resultados" },
  { key: "hipotesesDiagnosticas", desc: "Hipóteses diagnósticas" },
  { key: "conduta", desc: "Conduta / plano terapêutico" },
  { key: "prescricoes", desc: "Medicamentos prescritos (dose e posologia)" },
  { key: "observacoes", desc: "Outras informações relevantes" },
];
