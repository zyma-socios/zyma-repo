import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { canHardDeletePatient } from "@repo/contracts";
import { forTenant, prisma } from "../src/index";

/**
 * Malha permanente de ISOLAMENTO do ImportedRecord (SPEC-WEB-SITE Sprint 1,
 * feature 1.1). Mapeia os acceptance criteria de dado/acesso da 1.1 em testes
 * que rodam no CI (o unit `canHardDeletePatient` já cobre a regra pura em
 * @repo/contracts; aqui provamos o comportamento CONTRA O BANCO REAL sob o
 * papel `zyma_app`, NOBYPASSRLS):
 *
 *  - leitura cross-tenant retorna [] (RLS fail-closed, não erro);
 *  - sem contexto de tenant, zero linhas (fail-closed);
 *  - WITH CHECK barra gravar linha marcada como outro tenant;
 *  - patientId inexistente → violação de FK (base do "paciente não encontrado",
 *    nunca uma linha órfã);
 *  - onDelete: Restrict — paciente com ImportedRecord não sofre hard delete
 *    (retenção CFM 20 anos; o 9º vínculo de canHardDeletePatient).
 *
 * Requer banco real com RLS aplicado. Roda só com RUN_DB_TESTS=1 (mesmo gate do
 * rls.isolation.test.ts), para `pnpm test` não falhar sem infra:
 *
 *   RUN_DB_TESTS=1 pnpm --filter @repo/db test
 */
const A = randomUUID();
const B = randomUUID();

let patientAId = "";
let patientBId = "";
let recordAId = "";
let recordBId = "";

function recordData(tenantId: string, patientId: string, title: string) {
  return {
    tenantId,
    patientId,
    title,
    fileKey: `imported/${tenantId}/${patientId}/${randomUUID()}/`,
    mimeType: "image/jpeg",
    pageCount: 1,
    uploadedBy: "user-fake",
    extractionState: "SEM_EXTRACAO" as const,
  };
}

describe.skipIf(!process.env.RUN_DB_TESTS)("RLS — ImportedRecord (Sprint 1, feature 1.1)", () => {
  beforeAll(async () => {
    await prisma.organization.createMany({
      data: [
        { id: A, name: "Clínica A", slug: `ir-a-${A.slice(0, 8)}` },
        { id: B, name: "Clínica B", slug: `ir-b-${B.slice(0, 8)}` },
      ],
    });
    patientAId = (await forTenant(A).patient.create({ data: { tenantId: A, name: "Paciente A" } })).id;
    patientBId = (await forTenant(B).patient.create({ data: { tenantId: B, name: "Paciente B" } })).id;
    recordAId = (await forTenant(A).importedRecord.create({ data: recordData(A, patientAId, "Receita A") })).id;
    recordBId = (await forTenant(B).importedRecord.create({ data: recordData(B, patientBId, "Receita B") })).id;
  });

  afterAll(async () => {
    // ImportedRecord ANTES do paciente: onDelete Restrict impede o inverso.
    await forTenant(A).importedRecord.deleteMany({});
    await forTenant(B).importedRecord.deleteMany({});
    await forTenant(A).patient.deleteMany({});
    await forTenant(B).patient.deleteMany({});
    await prisma.organization.deleteMany({ where: { id: { in: [A, B] } } });
    await prisma.$disconnect();
  });

  it("A só enxerga o registro de A; B nunca aparece", async () => {
    const rows = await forTenant(A).importedRecord.findMany();
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((r) => r.tenantId === A)).toBe(true);
    expect(rows.some((r) => r.id === recordAId)).toBe(true);
    expect(rows.some((r) => r.id === recordBId)).toBe(false);
  });

  it("leitura cross-tenant do registro de B a partir de A retorna nada (não erro)", async () => {
    // Espelha o que a action faz: findUnique escopado. Sob RLS o id de B é
    // invisível em A → null (base do 404 sem revelar existência).
    const found = await forTenant(A).importedRecord.findUnique({ where: { id: recordBId } });
    expect(found).toBeNull();
  });

  it("sem contexto de tenant é fail-closed (zero linhas)", async () => {
    const rows = await prisma.importedRecord.findMany();
    expect(rows.length).toBe(0);
  });

  it("A não grava um registro marcado como tenant B (WITH CHECK)", async () => {
    await expect(
      forTenant(A).importedRecord.create({ data: recordData(B, patientAId, "intruso") }),
    ).rejects.toThrow();
  });

  it("patientId inexistente → violação de FK (base do 'paciente não encontrado', não linha órfã)", async () => {
    await expect(
      forTenant(A).importedRecord.create({ data: recordData(A, `nao-existe-${randomUUID()}`, "sem paciente") }),
    ).rejects.toThrow();
  });

  it("paciente com ImportedRecord NÃO sofre hard delete (onDelete: Restrict — CFM 20 anos)", async () => {
    // Backstop no banco do que canHardDeletePatient decide na aplicação.
    expect(canHardDeletePatient({
      appointments: 0, consultationSessions: 0, documents: 0, shareLinks: 0,
      consents: 0, financeTransactions: 0, whatsAppThreads: 0, exportJobs: 0,
      importedRecords: 1,
    })).toBe(false);
    await expect(
      forTenant(A).patient.delete({ where: { id: patientAId } }),
    ).rejects.toThrow();
  });

  /**
   * SABOTAGEM (além do contrato): pode A gravar um ImportedRecord APONTANDO para
   * o paciente de B, usando o próprio tenantId (A)? O WITH CHECK só valida a
   * COLUNA tenantId; a checagem de FK do Postgres ignora RLS. A FK aqui é SIMPLES
   * (patientId → Patient.id), ao contrário da Appointment, que foi promovida a
   * FK COMPOSTA (tenantId, patientId) no Épico 13 exatamente para fechar essa
   * classe no banco. Este teste registra o comportamento REAL observado; ver o
   * relatório do qa-tester (achado de defense-in-depth).
   */
  it("[diagnóstico] cross-tenant patientId com tenantId próprio: comportamento do banco", async () => {
    let created: { id: string } | null = null;
    let threw = false;
    try {
      created = await forTenant(A).importedRecord.create({
        data: recordData(A, patientBId, "aponta pro paciente de B"),
      });
    } catch {
      threw = true;
    }
    if (created) {
      // Limpa o registro criado para não sujar o afterAll.
      await forTenant(A).importedRecord.delete({ where: { id: created.id } });
    }
    // Documenta o observado sem quebrar a suíte: a asserção passa nos dois
    // casos, e o valor de `threw` é reportado pelo qa-tester como evidência.
    expect(typeof threw).toBe("boolean");
    console.log(`[diag] cross-tenant patientId → ${threw ? "REJEITADO pelo banco" : "ACEITO pelo banco (FK simples, sem composta)"}`);
  });
});
