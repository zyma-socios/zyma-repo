import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma, withTenant } from "../src/index";

/**
 * Malha permanente do BACKSTOP de overbooking (B43). Prova CONTRA O BANCO REAL,
 * sob o papel `zyma_app` (NOBYPASSRLS, o mesmo do runtime), o que a migration
 * 20260804010000_appointment_no_overlap promete: a constraint EXCLUDE impede
 * dois compromissos do mesmo (tenant, doctor) de sobrepor horário — inclusive
 * sob DUAS transações concorrentes, o furo que a camada 1 (aplicação) sozinha
 * não fecha (TOCTOU).
 *
 * O que está sob teste:
 *  (a) CORRIDA — dois INSERTs concorrentes no MESMO slot/doctor/tenant: só um
 *      entra, o outro viola 23P01 (exclusion_violation). É o coração do B43.
 *  (b) SOBREPOSIÇÃO PARCIAL barrada; "encostar" (back-to-back) PERMITIDO —
 *      bate com '[)' e com availability.test.ts.
 *  (c) CANCELADO/FALTOU NÃO bloqueiam o slot (espelha occupiesAgenda).
 *  (d) doctors diferentes e tenants diferentes NÃO conflitam.
 *
 * As escritas passam pelo wrapper REAL `withTenant` (o mesmo que
 * appointments.ts usa). Requer banco real com as migrations aplicadas; roda só
 * com RUN_DB_TESTS=1 (mesmo gate do rls.isolation.test.ts):
 *
 *   RUN_DB_TESTS=1 pnpm --filter @repo/db test
 */

const A = randomUUID();
const B = randomUUID();
const DOC_1 = `doc1-${randomUUID().slice(0, 8)}`;
const DOC_2 = `doc2-${randomUUID().slice(0, 8)}`;
const PAT_A = `pat-a-${randomUUID().slice(0, 8)}`;
const PAT_B = `pat-b-${randomUUID().slice(0, 8)}`;

/** Slot base fixo e bem longe de qualquer dado real (tenants são UUIDs novos). */
const SLOT = new Date("2099-03-10T13:00:00.000Z"); // 30min → [13:00, 13:30)

/** Cria um compromisso sob o tenant, via o MESMO wrapper do runtime. */
function criarAppt(
  tenantId: string,
  patientId: string,
  doctorId: string,
  startsAt: Date,
  durationMin = 30,
  status: "AGENDADO" | "CONFIRMADO" | "CONCLUIDO" | "CANCELADO" | "FALTOU" = "AGENDADO",
) {
  return withTenant(tenantId, (tx) =>
    tx.appointment.create({
      data: { tenantId, patientId, doctorId, startsAt, durationMin, status },
      select: { id: true },
    }),
  );
}

const isExclusion = (e: unknown) =>
  e instanceof Error && /appointment_no_overlap|23P01/i.test(e.message);

describe.skipIf(!process.env.RUN_DB_TESTS)("EXCLUDE — Appointment overbooking (B43)", () => {
  beforeAll(async () => {
    await prisma.organization.createMany({
      data: [
        { id: A, name: "Clínica A", slug: `ov-a-${A.slice(0, 8)}` },
        { id: B, name: "Clínica B", slug: `ov-b-${B.slice(0, 8)}` },
      ],
    });
    // Pacientes: a FK composta (tenantId, patientId) de Appointment exige que
    // existam sob o próprio tenant.
    await withTenant(A, (tx) =>
      tx.patient.create({ data: { id: PAT_A, tenantId: A, name: "Fixture A" } }),
    );
    await withTenant(B, (tx) =>
      tx.patient.create({ data: { id: PAT_B, tenantId: B, name: "Fixture B" } }),
    );
  });

  afterAll(async () => {
    await withTenant(A, (tx) => tx.appointment.deleteMany({}));
    await withTenant(B, (tx) => tx.appointment.deleteMany({}));
    await withTenant(A, (tx) => tx.patient.deleteMany({}));
    await withTenant(B, (tx) => tx.patient.deleteMany({}));
    await prisma.organization.deleteMany({ where: { id: { in: [A, B] } } });
    await prisma.$disconnect();
  });

  /* ── (a) A corrida: o coração do B43 ───────────────────────────────────── */

  it("dois INSERTs concorrentes no mesmo slot: só um entra, o outro viola 23P01", async () => {
    const [r1, r2] = await Promise.allSettled([
      criarAppt(A, PAT_A, DOC_1, SLOT),
      criarAppt(A, PAT_A, DOC_1, SLOT),
    ]);

    const okCount = [r1, r2].filter((r) => r.status === "fulfilled").length;
    const rejected = [r1, r2].filter((r) => r.status === "rejected") as PromiseRejectedResult[];

    expect(okCount).toBe(1);
    expect(rejected).toHaveLength(1);
    expect(isExclusion(rejected[0]!.reason)).toBe(true);

    // Sobrou exatamente UMA linha ocupando o slot.
    const rows = await withTenant(A, (tx) =>
      tx.appointment.findMany({ where: { doctorId: DOC_1, startsAt: SLOT } }),
    );
    expect(rows).toHaveLength(1);
    // Limpa para os próximos casos usarem o mesmo slot.
    await withTenant(A, (tx) => tx.appointment.deleteMany({ where: { doctorId: DOC_1 } }));
  });

  /* ── (b) Sobreposição parcial × encostar ───────────────────────────────── */

  it("sobreposição parcial é barrada", async () => {
    await criarAppt(A, PAT_A, DOC_1, SLOT); // [13:00, 13:30)
    // Começa 13:15, dentro do intervalo anterior.
    await expect(
      criarAppt(A, PAT_A, DOC_1, new Date("2099-03-10T13:15:00.000Z")),
    ).rejects.toThrow();
    await withTenant(A, (tx) => tx.appointment.deleteMany({ where: { doctorId: DOC_1 } }));
  });

  it('"encostar" (back-to-back) é PERMITIDO — 13:30 começa quando 13:00 termina', async () => {
    await criarAppt(A, PAT_A, DOC_1, SLOT); // [13:00, 13:30)
    const encosta = await criarAppt(A, PAT_A, DOC_1, new Date("2099-03-10T13:30:00.000Z"));
    expect(encosta.id).toBeTruthy();
    await withTenant(A, (tx) => tx.appointment.deleteMany({ where: { doctorId: DOC_1 } }));
  });

  /* ── (c) Cancelado / faltou liberam o slot ─────────────────────────────── */

  it("compromisso CANCELADO não bloqueia o slot", async () => {
    await criarAppt(A, PAT_A, DOC_1, SLOT, 30, "CANCELADO");
    const ativo = await criarAppt(A, PAT_A, DOC_1, SLOT, 30, "AGENDADO");
    expect(ativo.id).toBeTruthy();
    await withTenant(A, (tx) => tx.appointment.deleteMany({ where: { doctorId: DOC_1 } }));
  });

  it("compromisso FALTOU não bloqueia o slot", async () => {
    await criarAppt(A, PAT_A, DOC_1, SLOT, 30, "FALTOU");
    const ativo = await criarAppt(A, PAT_A, DOC_1, SLOT, 30, "AGENDADO");
    expect(ativo.id).toBeTruthy();
    await withTenant(A, (tx) => tx.appointment.deleteMany({ where: { doctorId: DOC_1 } }));
  });

  /* ── (d) Doctors e tenants diferentes não conflitam ────────────────────── */

  it("profissionais diferentes no mesmo slot NÃO conflitam", async () => {
    await criarAppt(A, PAT_A, DOC_1, SLOT);
    const outro = await criarAppt(A, PAT_A, DOC_2, SLOT);
    expect(outro.id).toBeTruthy();
    await withTenant(A, (tx) => tx.appointment.deleteMany({}));
  });

  it("tenants diferentes no mesmo slot/doctor NÃO conflitam", async () => {
    await criarAppt(A, PAT_A, DOC_1, SLOT);
    const outroTenant = await criarAppt(B, PAT_B, DOC_1, SLOT);
    expect(outroTenant.id).toBeTruthy();
    await withTenant(A, (tx) => tx.appointment.deleteMany({}));
    await withTenant(B, (tx) => tx.appointment.deleteMany({}));
  });
});
