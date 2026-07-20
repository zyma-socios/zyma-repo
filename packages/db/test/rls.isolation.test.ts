import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { forTenant, prisma } from "../src/index";

/**
 * A prova do isolamento (critério de pronto da seção 2 do YAN).
 *
 * Cria duas clínicas (tenants), insere um paciente em cada e confirma que:
 *  - A só enxerga A; B só enxerga B;
 *  - sem contexto de tenant, RLS é fail-closed (zero linhas);
 *  - A não consegue gravar uma linha marcada como B (WITH CHECK).
 *
 * Requer um banco real com o RLS aplicado. Roda só quando RUN_DB_TESTS=1
 * (senão é pulado, para `pnpm test` não falhar sem infra):
 *
 *   pnpm db:migrate && pnpm db:rls
 *   RUN_DB_TESTS=1 pnpm --filter @repo/db test
 */
const A = randomUUID();
const B = randomUUID();
const NAME_A = `Paciente A ${A.slice(0, 8)}`;
const NAME_B = `Paciente B ${B.slice(0, 8)}`;

let patientAId = "";
let patientBId = "";

describe.skipIf(!process.env.RUN_DB_TESTS)("RLS — isolamento por tenant", () => {
  beforeAll(async () => {
    await prisma.organization.createMany({
      data: [
        { id: A, name: "Clínica A", slug: `a-${A.slice(0, 8)}` },
        { id: B, name: "Clínica B", slug: `b-${B.slice(0, 8)}` },
      ],
    });
    // Cada insert dentro do próprio contexto de tenant (satisfaz o WITH CHECK).
    patientAId = (await forTenant(A).patient.create({ data: { tenantId: A, name: NAME_A } })).id;
    patientBId = (await forTenant(B).patient.create({ data: { tenantId: B, name: NAME_B } })).id;
  });

  afterAll(async () => {
    await forTenant(A).appointment.deleteMany({});
    await forTenant(B).appointment.deleteMany({});
    await forTenant(A).patient.deleteMany({});
    await forTenant(B).patient.deleteMany({});
    await prisma.organization.deleteMany({ where: { id: { in: [A, B] } } });
    await prisma.$disconnect();
  });

  it("clínica A só enxerga pacientes de A, nunca de B", async () => {
    const rows = await forTenant(A).patient.findMany();
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((r) => r.tenantId === A)).toBe(true);
    expect(rows.some((r) => r.name === NAME_B)).toBe(false);
  });

  it("clínica B só enxerga pacientes de B, nunca de A", async () => {
    const rows = await forTenant(B).patient.findMany();
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((r) => r.tenantId === B)).toBe(true);
    expect(rows.some((r) => r.name === NAME_A)).toBe(false);
  });

  it("sem contexto de tenant é fail-closed (zero linhas)", async () => {
    const rows = await prisma.patient.findMany();
    expect(rows.length).toBe(0);
  });

  it("A não consegue gravar uma linha marcada como tenant B (WITH CHECK)", async () => {
    await expect(
      forTenant(A).patient.create({ data: { tenantId: B, name: "intruso" } }),
    ).rejects.toThrow();
  });

  /**
   * Épico 13, Bloco 1: a FK Appointment→Patient é simples (não composta por
   * (tenantId, id)) e a checagem de FK do Postgres ignora RLS — então é
   * POSSÍVEL gravar um Appointment de A apontando para um Patient de B. Sob
   * RLS a relação obrigatória volta null e o include estoura. Este teste
   * documenta a brecha e prova a blindagem de leitura (patient: { is: {} }).
   * Quando a FK composta (Bloco 1.3) for aplicada, o create passa a falhar e
   * a primeira asserção deve virar `.rejects.toThrow()`.
   */
  it("Appointment cross-tenant: include estoura, mas o filtro patient:{is:{}} o exclui", async () => {
    // A grava um agendamento apontando para o paciente de B (doctorId não tem
    // FK; só patientId tem). A FK aceita, o WITH CHECK de Appointment (tenant A)
    // também — é exatamente a brecha do Bloco 1.
    await forTenant(A).appointment.create({
      data: {
        tenantId: A,
        patientId: patientBId,
        doctorId: "user-fake",
        startsAt: new Date(),
        durationMin: 30,
        type: "ROTINA",
      },
    });

    // Leitura ingênua com include da relação obrigatória estoura (era o que
    // derrubava /, /agenda).
    await expect(
      forTenant(A).appointment.findMany({
        include: { patient: { select: { id: true } } },
      }),
    ).rejects.toThrow();

    // Blindagem (Bloco 1.5): o filtro exclui o agendamento cujo paciente é
    // invisível sob RLS, sem estourar — a página sobrevive.
    const safe = await forTenant(A).appointment.findMany({
      where: { patient: { is: {} } },
      include: { patient: { select: { id: true } } },
    });
    expect(safe.every((a) => a.patient.id === patientAId || a.tenantId === A)).toBe(true);
    expect(safe.some((a) => a.patientId === patientBId)).toBe(false);
  });
});
