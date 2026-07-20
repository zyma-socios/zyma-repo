// Diagnóstico do Bloco 1 (Épico 13): patientId cross-tenant.
// Roda as 3 hipóteses (H1/H2/H3) como owner (BYPASSRLS) para enxergar todos os
// tenants. Só leitura. Uso: node scripts/diag-cross-tenant.mjs
import { PrismaClient } from "@prisma/client";

const owner = new PrismaClient({
  datasources: { db: { url: process.env.DIRECT_URL } },
});
const app = new PrismaClient({
  datasources: { db: { url: process.env.DATABASE_URL } },
});

async function main() {
  console.log("=== H1: Appointment com Patient de outro tenant ===");
  const h1 = await owner.$queryRawUnsafe(`
    SELECT a.id, a."tenantId" AS appt_tenant, p."tenantId" AS pat_tenant
    FROM "Appointment" a JOIN "Patient" p ON p.id = a."patientId"
    WHERE a."tenantId" IS DISTINCT FROM p."tenantId";`);
  console.log(`linhas: ${h1.length}`);
  console.dir(h1, { depth: null });

  console.log("\n=== H2: flags de RLS por tabela ===");
  const h2 = await owner.$queryRawUnsafe(`
    SELECT relname, relrowsecurity, relforcerowsecurity
    FROM pg_class
    WHERE relname IN ('Appointment','Patient','ProntuarioDraft','ConsultationSession')
    ORDER BY relname;`);
  console.dir(h2, { depth: null });

  console.log("\n=== H2b: role de runtime e bypassrls ===");
  const ownerRole = await owner.$queryRawUnsafe(
    `SELECT current_user AS usr, (SELECT rolbypassrls FROM pg_roles WHERE rolname = current_user) AS bypassrls;`,
  );
  const appRole = await app.$queryRawUnsafe(
    `SELECT current_user AS usr, (SELECT rolbypassrls FROM pg_roles WHERE rolname = current_user) AS bypassrls;`,
  );
  console.log("owner conn:", ownerRole);
  console.log("app conn:  ", appRole);

  console.log("\n=== H3: Appointment órfão (patientId sem Patient) ===");
  const h3 = await owner.$queryRawUnsafe(`
    SELECT a.id FROM "Appointment" a
    LEFT JOIN "Patient" p ON p.id = a."patientId" WHERE p.id IS NULL;`);
  console.log(`linhas: ${h3.length}`);
  console.dir(h3, { depth: null });

  // Contexto extra: total de appointments e de patients por tenant (visão geral)
  console.log("\n=== Contexto: contagens por tenant ===");
  const counts = await owner.$queryRawUnsafe(`
    SELECT 'Appointment' AS tbl, "tenantId", COUNT(*)::int AS n FROM "Appointment" GROUP BY "tenantId"
    UNION ALL
    SELECT 'Patient', "tenantId", COUNT(*)::int FROM "Patient" GROUP BY "tenantId"
    ORDER BY 1, 2;`);
  console.dir(counts, { depth: null });
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await owner.$disconnect();
    await app.$disconnect();
  });
