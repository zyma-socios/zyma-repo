#!/usr/bin/env -S node --import tsx
/**
 * Guard/prova (D9.5, F1) — a role de aplicação `zyma_app` NÃO pode escrever em
 * `PlanPricing`, que é a tabela comercial que passou a DECIDIR a cobrança (o web
 * resolve a base de preço por `PlanPricing.stripePriceId` desde o D9.2). Só
 * `SELECT` é permitido (os resolvers do web leem por `DATABASE_URL`/`zyma_app`).
 *
 * `PlanPricing` nasceu DEPOIS da migration de entitlements, então herdou GRANT de
 * escrita pelo `ALTER DEFAULT PRIVILEGES` de `20260721000001_app_role_grants`. A
 * migration `20260726120000_plan_pricing_revoke_app_write` fecha esse muro
 * (espelha o REVOKE de `PlanEntitlement`/`TenantEntitlementOverride`).
 *
 * Este script PROVA o estado real do banco via `has_table_privilege`, rodando como
 * OWNER (`DIRECT_URL`). Serve de:
 *   - evidência pontual (rode antes/depois da migration);
 *   - guard reutilizável — sai com código ≠ 0 se `zyma_app` puder INSERT/UPDATE/
 *     DELETE em `PlanPricing`, ou se não puder SELECT. Pode virar passo de CI.
 *
 * Uso (a partir de packages/db):
 *   cd packages/db
 *   node --env-file=.env --import tsx scripts/check-plan-pricing-grants.mts
 *
 * REPORT-ONLY: não muta banco nem Stripe. Apenas lê o catálogo de privilégios.
 */
import { PrismaClient } from "@prisma/client";

const DIRECT_URL = process.env.DIRECT_URL;
if (!DIRECT_URL) {
  console.error("ABORT: DIRECT_URL ausente — necessário para ler o catálogo como owner.");
  process.exit(1);
}

const ROLE = "zyma_app";
const TABLE = '"PlanPricing"'; // aspas: o nome é case-sensitive no Postgres
const WRITE_PRIVS = ["INSERT", "UPDATE", "DELETE"] as const;
const READ_PRIV = "SELECT" as const;
const ALL_PRIVS = [...WRITE_PRIVS, READ_PRIV] as const;

interface PrivRow {
  privilege: string;
  granted: boolean;
}

async function main(): Promise<void> {
  const prisma = new PrismaClient({ datasources: { db: { url: DIRECT_URL } } });
  try {
    const results: PrivRow[] = [];
    for (const priv of ALL_PRIVS) {
      const rows = await prisma.$queryRawUnsafe<{ granted: boolean }[]>(
        `SELECT has_table_privilege($1, $2, $3) AS granted`,
        ROLE,
        TABLE,
        priv,
      );
      results.push({ privilege: priv, granted: rows[0]?.granted ?? false });
    }

    console.log(`\n[F1] has_table_privilege('${ROLE}', '${TABLE}', ...)\n`);
    for (const r of results) {
      console.log(`  ${r.privilege.padEnd(7)} = ${r.granted}`);
    }

    const writable = results.filter((r) => WRITE_PRIVS.includes(r.privilege as (typeof WRITE_PRIVS)[number]) && r.granted);
    const canRead = results.find((r) => r.privilege === READ_PRIV)?.granted ?? false;

    console.log("");
    if (writable.length > 0) {
      console.error(
        `[F1] FALHA: ${ROLE} PODE escrever em ${TABLE} (${writable
          .map((r) => r.privilege)
          .join(", ")}). O muro da tabela comercial está aberto — aplique a migration de REVOKE.`,
      );
      process.exit(1);
    }
    if (!canRead) {
      console.error(
        `[F1] FALHA: ${ROLE} NÃO pode SELECT em ${TABLE}. Os resolvers do web leem essa tabela — o SELECT precisa ficar.`,
      );
      process.exit(1);
    }
    console.log(`[F1] OK: ${ROLE} tem SELECT e NÃO tem INSERT/UPDATE/DELETE em ${TABLE}.`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error("\nABORT (erro não tratado):", err);
  process.exit(1);
});
