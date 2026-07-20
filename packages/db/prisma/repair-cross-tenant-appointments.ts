/**
 * Reparo de Appointment com patientId de OUTRA clínica (Épico 13, Bloco 1.4).
 *
 * Contexto: a FK Appointment→Patient é simples (patientId → Patient.id), não
 * composta por (tenantId, id). A checagem de integridade referencial do
 * Postgres ignora RLS, então foi possível gravar um patientId de outro tenant.
 * Sob RLS a relação obrigatória volta null e o Prisma derruba /, /agenda etc.
 * (as leituras já foram blindadas no Bloco 1.5; isto limpa o dado na fonte).
 *
 * Idempotente, dry-run por default. Lê cross-tenant com a conexão DIRECT
 * (owner, BYPASSRLS); escreve sob withTenant (RLS) na clínica dona do
 * agendamento.
 *
 * Políticas (--policy):
 *   reassign  (RECOMENDADO, não destrutivo): cria/usa um paciente placeholder
 *             "Paciente indisponível (dado migrado)" NA CLÍNICA DONA do
 *             agendamento e reaponta patientId — preserva o registro, drafts e
 *             sessões, e some da relação quebrada.
 *   delete    (destrutivo): remove o agendamento e seus dependentes
 *             (ProntuarioDraft, AppointmentPayment) e desanexa FinanceTransaction
 *             (appointmentId/patientId viram null).
 *
 * Uso (na raiz do repo):
 *   pnpm --filter @repo/db exec tsx prisma/repair-cross-tenant-appointments.ts                      # dry-run
 *   pnpm --filter @repo/db exec tsx prisma/repair-cross-tenant-appointments.ts --apply --policy=reassign
 *   pnpm --filter @repo/db exec tsx prisma/repair-cross-tenant-appointments.ts --apply --policy=delete
 */
import { PrismaClient } from "@prisma/client";
import { withTenant } from "../src/index";

const APPLY = process.argv.includes("--apply");
const policyArg = process.argv.find((a) => a.startsWith("--policy="));
const POLICY = (policyArg?.split("=")[1] ?? "reassign") as "reassign" | "delete";

const PLACEHOLDER_NAME = "Paciente indisponível (dado migrado)";

const owner = new PrismaClient({
  datasources: { db: { url: process.env.DIRECT_URL } },
});

interface BadRow {
  id: string;
  apptTenant: string;
  patientId: string;
  patTenant: string;
  hasDraft: boolean;
  hasPayment: boolean;
  financeRows: number;
}

async function findBadRows(): Promise<BadRow[]> {
  const rows = await owner.$queryRawUnsafe<
    { id: string; appt_tenant: string; patient_id: string; pat_tenant: string }[]
  >(`
    SELECT a.id, a."tenantId" AS appt_tenant, a."patientId" AS patient_id,
           p."tenantId" AS pat_tenant
    FROM "Appointment" a JOIN "Patient" p ON p.id = a."patientId"
    WHERE a."tenantId" IS DISTINCT FROM p."tenantId"
    ORDER BY a."tenantId", a.id;`);

  const out: BadRow[] = [];
  for (const r of rows) {
    const [draft, payment, finance] = await Promise.all([
      owner.prontuarioDraft.findUnique({
        where: { appointmentId: r.id },
        select: { id: true },
      }),
      owner.appointmentPayment.findUnique({
        where: { appointmentId: r.id },
        select: { id: true },
      }),
      owner.financeTransaction.count({ where: { appointmentId: r.id } }),
    ]);
    out.push({
      id: r.id,
      apptTenant: r.appt_tenant,
      patientId: r.patient_id,
      patTenant: r.pat_tenant,
      hasDraft: !!draft,
      hasPayment: !!payment,
      financeRows: finance,
    });
  }
  return out;
}

async function reassign(row: BadRow): Promise<void> {
  await withTenant(row.apptTenant, async (tx) => {
    let placeholder = await tx.patient.findFirst({
      where: { name: PLACEHOLDER_NAME },
      select: { id: true },
    });
    placeholder ??= await tx.patient.create({
      data: { tenantId: row.apptTenant, name: PLACEHOLDER_NAME },
      select: { id: true },
    });
    await tx.appointment.update({
      where: { id: row.id },
      data: { patientId: placeholder.id },
    });
    // Ledger que herdou o patientId cross-tenant deste agendamento.
    await tx.financeTransaction.updateMany({
      where: { appointmentId: row.id, patientId: row.patientId },
      data: { patientId: placeholder.id },
    });
    await tx.auditLog.create({
      data: {
        tenantId: row.apptTenant,
        action: "appointment.repaired_cross_tenant",
        metadata: {
          appointmentId: row.id,
          policy: "reassign",
          fromPatientTenant: row.patTenant,
          toPlaceholder: placeholder.id,
        },
      },
    });
  });
}

async function remove(row: BadRow): Promise<void> {
  await withTenant(row.apptTenant, async (tx) => {
    await tx.prontuarioDraft.deleteMany({ where: { appointmentId: row.id } });
    await tx.appointmentPayment.deleteMany({ where: { appointmentId: row.id } });
    await tx.financeTransaction.updateMany({
      where: { appointmentId: row.id },
      data: { appointmentId: null },
    });
    await tx.consultationSession.updateMany({
      where: { appointmentId: row.id },
      data: { appointmentId: null },
    });
    await tx.appointment.delete({ where: { id: row.id } });
    await tx.auditLog.create({
      data: {
        tenantId: row.apptTenant,
        action: "appointment.repaired_cross_tenant",
        metadata: { appointmentId: row.id, policy: "delete", fromPatientTenant: row.patTenant },
      },
    });
  });
}

async function main() {
  if (POLICY !== "reassign" && POLICY !== "delete") {
    throw new Error(`--policy inválida: use reassign ou delete.`);
  }
  console.info(
    APPLY
      ? `Reparo cross-tenant: APLICANDO política "${POLICY}"...`
      : `Reparo cross-tenant: DRY-RUN (política "${POLICY}"; use --apply para executar).`,
  );

  const bad = await findBadRows();
  console.info("");
  console.info("appointment | clínica dona | patientId | clínica do paciente | draft | payment | ledger");
  for (const r of bad) {
    console.info(
      `${r.id} | ${r.apptTenant} | ${r.patientId} | ${r.patTenant} | ${r.hasDraft ? "sim" : "não"} | ${r.hasPayment ? "sim" : "não"} | ${r.financeRows}`,
    );
  }
  console.info("");
  console.info(`TOTAL: ${bad.length} agendamento(s) cross-tenant.`);

  if (!APPLY) {
    console.info("Nada alterado (dry-run).");
    return;
  }

  let done = 0;
  for (const r of bad) {
    if (POLICY === "reassign") await reassign(r);
    else await remove(r);
    done += 1;
  }
  console.info(`Aplicado: ${done} agendamento(s) via "${POLICY}".`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => owner.$disconnect());
