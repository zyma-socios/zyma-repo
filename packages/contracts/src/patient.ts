import { z } from "zod";
import { IdSchema, TenantIdSchema } from "./common";

/** Sexo biológico registrado na ficha (opcional). */
export const SexSchema = z.enum(["F", "M", "OUTRO"]);
export type Sex = z.infer<typeof SexSchema>;

/** Valida dígitos verificadores do CPF (entrada já normalizada, 11 dígitos). */
export function isValidCpf(cpf: string): boolean {
  if (!/^\d{11}$/.test(cpf) || /^(\d)\1{10}$/.test(cpf)) return false;
  const digit = (len: number) => {
    let sum = 0;
    for (let i = 0; i < len; i++) sum += Number(cpf[i]) * (len + 1 - i);
    const rest = (sum * 10) % 11;
    return rest === 10 ? 0 : rest;
  };
  return digit(9) === Number(cpf[9]) && digit(10) === Number(cpf[10]);
}

/** CPF aceito com máscara ("123.456.789-09") ou só dígitos; armazenado normalizado. */
export const CpfSchema = z
  .string()
  .transform((v) => v.replace(/\D/g, ""))
  .refine((v) => isValidCpf(v), "CPF inválido.");

/** Telefone BR: aceita máscara, exige 10–11 dígitos; armazenado normalizado. */
export const PhoneSchema = z
  .string()
  .transform((v) => v.replace(/\D/g, ""))
  .refine((v) => v.length >= 10 && v.length <= 11, "Telefone inválido.");

export const PatientSchema = z.object({
  id: IdSchema,
  tenantId: TenantIdSchema,
  name: z.string().min(1),
  birthDate: z.date().nullable(),
  phone: z.string().nullable(),
  cpf: z.string().nullable(),
  sex: SexSchema.nullable(),
  stageId: IdSchema.nullable(),
  createdAt: z.date(),
});
export type Patient = z.infer<typeof PatientSchema>;

export const CreatePatientSchema = z.object({
  name: z.string().min(2, "Informe o nome.").max(200, "Máximo de 200 caracteres."),
  birthDate: z.coerce.date().nullable().optional(),
  phone: PhoneSchema.nullable().optional(),
  cpf: CpfSchema.nullable().optional(),
  sex: SexSchema.nullable().optional(),
  stageId: IdSchema.nullable().optional(),
});
export type CreatePatientInput = z.infer<typeof CreatePatientSchema>;

export const UpdatePatientSchema = z.object({
  patientId: IdSchema,
  name: z.string().min(2, "Informe o nome.").max(200, "Máximo de 200 caracteres."),
  birthDate: z.coerce.date().nullable().optional(),
  phone: PhoneSchema.nullable().optional(),
  cpf: CpfSchema.nullable().optional(),
  sex: SexSchema.nullable().optional(),
});
export type UpdatePatientInput = z.infer<typeof UpdatePatientSchema>;

/* ── Kanban: estágios do paciente (colunas configuráveis por clínica) ─────── */

export const PatientStageSchema = z.object({
  id: IdSchema,
  tenantId: TenantIdSchema,
  name: z.string().min(1),
  order: z.number().int(),
});
export type PatientStage = z.infer<typeof PatientStageSchema>;

/**
 * Nomes das colunas default criadas por clínica (seed lazy no 1º acesso).
 *
 * "Alta" saiu no Épico 29 (decisão da reunião de 23/07): o PRONTUÁRIO passa a
 * ser o registro central do que aconteceu com o paciente, e uma coluna de
 * kanban chamada "Alta" competia com ele contando a mesma história pior —
 * um paciente pode ter alta de um tratamento e seguir em acompanhamento de
 * outro, e a coluna só sabe representar um estado por vez.
 *
 * A migração `20260723_encounters_and_stages` remove a coluna das clínicas
 * que já existiam, movendo quem estava nela para a última coluna restante.
 */
export const DEFAULT_PATIENT_STAGES = [
  "Novos",
  "Em acompanhamento",
  "Aguardando retorno",
] as const;

export const StageNameSchema = z
  .string()
  .trim()
  .min(1, "Informe o nome da coluna.")
  .max(40, "Máximo de 40 caracteres.");

export const CreateStageSchema = z.object({ name: StageNameSchema });
export const RenameStageSchema = z.object({ stageId: IdSchema, name: StageNameSchema });
export const DeleteStageSchema = z.object({
  stageId: IdSchema,
  // Para onde vão os pacientes da coluna removida.
  moveToStageId: IdSchema,
});
export const ReorderStagesSchema = z.object({
  orderedIds: z.array(IdSchema).min(1),
});
export const MovePatientStageSchema = z.object({
  patientId: IdSchema,
  stageId: IdSchema,
});
export type MovePatientStageInput = z.infer<typeof MovePatientStageSchema>;

/* ── Import de planilha (bulk insert) ─────────────────────────────────────── */

/**
 * Linha da planilha após mapeamento de colunas, ANTES da validação.
 * Datas aceitas: dd/mm/aaaa ou aaaa-mm-dd.
 */
export const ImportRowSchema = z.object({
  name: z.string().trim().min(2, "Nome obrigatório (mín. 2 caracteres)."),
  birthDate: z
    .string()
    .trim()
    .transform((v, ctx) => {
      if (!v) return null;
      // Tolerante a variações comuns de planilha: dd/mm/aaaa, dd-mm-aa,
      // dd.mm.aaaa, aaaa-mm-dd. Ano de 2 dígitos: 30→1930…2029 (nascimento).
      const br = /^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{2}|\d{4})$/.exec(v);
      const iso = /^(\d{4})[/\-.](\d{1,2})[/\-.](\d{1,2})/.exec(v);
      let [y, m, d] = [NaN, NaN, NaN];
      if (iso) {
        [y, m, d] = [Number(iso[1]), Number(iso[2]), Number(iso[3])];
      } else if (br) {
        [y, m, d] = [Number(br[3]), Number(br[2]), Number(br[1])];
        if (y < 100) y += y <= new Date().getFullYear() % 100 ? 2000 : 1900;
      }
      const date = new Date(Date.UTC(y, m - 1, d));
      if (
        Number.isNaN(date.getTime()) ||
        date.getUTCMonth() !== m - 1 ||
        date.getUTCDate() !== d ||
        y < 1900 ||
        date > new Date()
      ) {
        ctx.addIssue({ code: "custom", message: "Data inválida (use dd/mm/aaaa)." });
        return z.NEVER;
      }
      return date;
    })
    .nullable()
    .optional(),
  phone: PhoneSchema.nullable().optional().or(z.literal("").transform(() => null)),
  cpf: CpfSchema.nullable().optional().or(z.literal("").transform(() => null)),
});
export type ImportRow = z.infer<typeof ImportRowSchema>;

export const BulkCreatePatientsSchema = z.object({
  patients: z
    .array(
      z.object({
        name: z.string().min(2).max(200),
        birthDate: z.coerce.date().nullable(),
        phone: z.string().nullable(),
        cpf: z.string().nullable(),
      }),
    )
    .min(1, "Nenhuma linha válida para importar.")
    .max(2000, "Máximo de 2000 linhas por importação."),
});
export type BulkCreatePatientsInput = z.infer<typeof BulkCreatePatientsSchema>;

/* ── Arquivar / excluir paciente (B24) ──────────────────────────────────── */

/**
 * Contagem de TUDO que pode estar vinculado a um paciente (fonte da verdade:
 * `grep patientId` no schema.prisma). Arquivar é sempre possível; hard delete
 * só quando NADA está vinculado — retenção CFM 20 anos veta apagar prontuário.
 *
 * ⚠️ Ao criar uma tabela nova com `patientId`, ADICIONE o campo aqui — senão o
 * hard delete passaria a apagar um paciente que ainda tem vínculo (órfão).
 */
export interface PatientLinkCounts {
  appointments: number;
  consultationSessions: number;
  documents: number;
  shareLinks: number;
  consents: number;
  financeTransactions: number;
  whatsAppThreads: number;
  exportJobs: number;
  /** Registros clínicos importados (D40): retenção CFM veta apagar o acervo. */
  importedRecords: number;
}

/** Hard delete permitido só quando NADA está vinculado ao paciente. */
export function canHardDeletePatient(links: PatientLinkCounts): boolean {
  return Object.values(links).every((n) => n === 0);
}

export const SetPatientArchivedSchema = z.object({
  patientId: z.string().min(1),
  archived: z.boolean(),
});
export type SetPatientArchivedInput = z.infer<typeof SetPatientArchivedSchema>;

export const DeletePatientSchema = z.object({
  patientId: z.string().min(1),
});
export type DeletePatientInput = z.infer<typeof DeletePatientSchema>;
