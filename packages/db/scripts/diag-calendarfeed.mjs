// Diagnóstico do Bloco 0 (Épico 14): /agenda quebrada no calendarFeed.upsert.
// CalendarFeed é a única tabela com tenantId acessada pelo client BASE (sem
// contexto de tenant) e deliberadamente FORA do RLS. Só leitura, papel owner.
import { PrismaClient } from "@prisma/client";

const owner = new PrismaClient({
  datasources: { db: { url: process.env.DIRECT_URL } },
});

const rls = await owner.$queryRawUnsafe(
  `SELECT relname, relrowsecurity, relforcerowsecurity
   FROM pg_class WHERE relname = 'CalendarFeed'`,
);
console.log("1) RLS na tabela:", JSON.stringify(rls));

const grants = await owner.$queryRawUnsafe(
  `SELECT grantee, privilege_type FROM information_schema.role_table_grants
   WHERE table_name = 'CalendarFeed' ORDER BY grantee, privilege_type`,
);
console.log("2) GRANTs:", JSON.stringify(grants));

const cons = await owner.$queryRawUnsafe(
  `SELECT conname, contype FROM pg_constraint
   WHERE conrelid = '"CalendarFeed"'::regclass ORDER BY conname`,
);
console.log("3) Constraints:", JSON.stringify(cons));

// Comparação: uma tabela que funciona hoje (tem RLS + grants ok)
const cmp = await owner.$queryRawUnsafe(
  `SELECT table_name, grantee, privilege_type FROM information_schema.role_table_grants
   WHERE table_name IN ('Patient','FinanceAccount','CalendarFeed') AND grantee = 'zyma_app'
   ORDER BY table_name, privilege_type`,
);
console.log("4) GRANTs zyma_app (comparativo):", JSON.stringify(cmp));

await owner.$disconnect();
