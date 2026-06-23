import { randomUUID } from "node:crypto";
import { forTenant, prisma } from "../src/index";

/**
 * Seed de desenvolvimento: uma clínica demo com médico, paciente, consulta e um
 * rascunho inicial. Demonstra o caminho clínica → domínio (escopado por tenant).
 * Requer DATABASE_URL/DIRECT_URL e o RLS já aplicado (pnpm db:rls).
 */
async function main() {
  const org = await prisma.organization.create({
    data: { id: randomUUID(), name: "Clínica Demo", slug: `demo-${randomUUID().slice(0, 8)}`, cnpj: "00.000.000/0001-00" },
  });

  const doctor = await prisma.user.create({
    data: {
      id: randomUUID(),
      name: "Dra. Ana Souza",
      email: `ana.${randomUUID().slice(0, 6)}@demo.local`,
      emailVerified: true,
      crm: "CRM-SP 123456",
    },
  });

  await prisma.member.create({
    data: { id: randomUUID(), userId: doctor.id, organizationId: org.id, role: "MEDICO" },
  });

  const tdb = forTenant(org.id);
  const patient = await tdb.patient.create({
    data: { tenantId: org.id, name: "Paciente Demo", birthDate: new Date("1990-01-15") },
  });
  const appointment = await tdb.appointment.create({
    data: {
      tenantId: org.id,
      patientId: patient.id,
      doctorId: doctor.id,
      startsAt: new Date(),
      status: "CONFIRMADO",
    },
  });
  const draft = await tdb.prontuarioDraft.create({
    data: { tenantId: org.id, appointmentId: appointment.id },
  });

  console.info("Seed concluído:", {
    clinic: org.id,
    doctor: doctor.id,
    patient: patient.id,
    appointment: appointment.id,
    draft: draft.id,
  });
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (error) => {
    console.error(error);
    await prisma.$disconnect();
    process.exitCode = 1;
  });
