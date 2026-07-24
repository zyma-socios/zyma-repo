import { can } from "@repo/contracts";

/**
 * Decisão PURA de acesso a conteúdo clínico (docs/REGRA-ACESSO-DADO-CLINICO.md).
 *
 * A parte que fala com o Prisma vive em `apps/web/lib/clinical-access.ts`; o que
 * está aqui é a regra — quem pode ler, e como o conteúdo se separa do metadado.
 * Separado assim porque é ISTO que precisa de teste por papel, e testar exige
 * que a regra não dependa de banco.
 */

/** Campos que revelam algo sobre a saúde do paciente. */
export const CLINICAL_CONTENT_FIELDS = [
  "transcript",
  "structured",
  "audioKey",
  "content",
  "queixaPrincipal",
  "historiaDoencaAtual",
  "evolucao",
  "antecedentes",
  "medicacoesEmUso",
  "alergias",
  "sinaisVitais",
  "exameFisico",
  "resultados",
  "hipotesesDiagnosticas",
  "conduta",
  "prescricoes",
  "observacoes",
] as const;

export type ClinicalContentField = (typeof CLINICAL_CONTENT_FIELDS)[number];

export interface ClinicalAccess {
  readonly canReadContent: boolean;
  readonly reason: string;
}

/**
 * Resolve pelo PAPEL — o caminho normal.
 *
 * `memberRole` é a string do Better Auth (papéis separados por vírgula), e
 * `can` já sabe interpretá-la. Fail-closed: qualquer coisa que não conceda
 * `prontuario:read_content` devolve `false`.
 */
export function clinicalAccessFromRole(memberRole: string): ClinicalAccess {
  const allowed = can(memberRole, "prontuario", "read_content");
  return {
    canReadContent: allowed,
    reason: allowed ? "prontuario:read_content" : "sem prontuario:read_content",
  };
}

/**
 * Concede por um gate PRÓPRIO já comprovado (link do paciente por token + 2º
 * fator). Exige o motivo por escrito — concessão sem explicação vira invisível
 * na revisão seguinte.
 */
export function clinicalAccessGrantedBy(reason: string): ClinicalAccess {
  return { canReadContent: true, reason };
}

export const CLINICAL_ACCESS_METADATA_ONLY: ClinicalAccess = {
  canReadContent: false,
  reason: "somente metadado",
};

/**
 * Separa conteúdo de metadado conforme a autorização.
 *
 * Devolver `content: null` em vez de omitir a chave é deliberado: o consumidor
 * é obrigado pelo tipo a tratar o caso, em vez de ler `undefined` sem perceber.
 */
export function splitClinical<M extends object, C extends object>(
  metadata: M,
  content: C,
  access: ClinicalAccess,
): M & { content: C | null } {
  return { ...metadata, content: access.canReadContent ? content : null };
}

/**
 * Os campos de conteúdo presentes num objeto qualquer — usado pelos testes para
 * afirmar que NADA clínico sobrou no payload.
 */
export function clinicalFieldsPresent(payload: unknown): string[] {
  const achados = new Set<string>();
  const visitar = (v: unknown) => {
    if (!v || typeof v !== "object") return;
    if (Array.isArray(v)) {
      v.forEach(visitar);
      return;
    }
    for (const [k, val] of Object.entries(v)) {
      if ((CLINICAL_CONTENT_FIELDS as readonly string[]).includes(k) && val !== null) {
        achados.add(k);
      }
      visitar(val);
    }
  };
  visitar(payload);
  return [...achados];
}
