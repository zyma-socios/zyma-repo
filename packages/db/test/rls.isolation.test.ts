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

describe.skipIf(!process.env.RUN_DB_TESTS)("RLS — isolamento por tenant", () => {
  beforeAll(async () => {
    await prisma.organization.createMany({
      data: [
        { id: A, name: "Clínica A", slug: `a-${A.slice(0, 8)}` },
        { id: B, name: "Clínica B", slug: `b-${B.slice(0, 8)}` },
      ],
    });
    // Cada insert dentro do próprio contexto de tenant (satisfaz o WITH CHECK).
    await forTenant(A).patient.create({ data: { tenantId: A, name: NAME_A } });
    await forTenant(B).patient.create({ data: { tenantId: B, name: NAME_B } });
  });

  afterAll(async () => {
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
});
