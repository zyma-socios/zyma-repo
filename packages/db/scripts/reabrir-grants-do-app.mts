#!/usr/bin/env -S node --import tsx
/**
 * REABRE os grants amplos do `zyma_app` — o antigo `db:grants`, agora com trava.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ POR QUE ESTE ARQUIVO EXISTE, E POR QUE ELE PEDE CONFIRMAÇÃO
 *
 * `db:grants` era um atalho de uma linha para
 * `prisma db execute --file 20260721000001_app_role_grants/migration.sql`. O
 * nome descreve o que ele CONCEDE e esconde o que ele DESFAZ: o corpo daquela
 * migration é
 *
 *     GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public
 *       TO zyma_app;
 *
 * — `ON ALL TABLES`, sem exceção. Dez migrations desde 21/07 construíram
 * paredes com `REVOKE` sobre tabelas específicas, e um único `db:grants` as
 * derruba TODAS de uma vez, em silêncio, com "Script executed successfully".
 *
 * Aconteceu em 14/08/2026, no banco de dev, durante a rerodada do gate de
 * segurança do sprint 12 — por leitura errada do nome, que soava a conferência.
 * As doze paredes voltaram por `prisma/sql/restaurar-revokes-zyma-app.sql`.
 *
 * ⚠️ ESTE SCRIPT AINDA É NECESSÁRIO: sem os grants amplos + o
 * `ALTER DEFAULT PRIVILEGES`, tabela de domínio nova nasce inacessível para o
 * app, e foi essa classe de bug que quebrou a /agenda. O problema nunca foi ele
 * existir — foi ele ser disparável sem ninguém ver o preço.
 *
 * Uso:
 *   pnpm --filter @repo/db db:grants -- --sim-eu-quero-reabrir
 *
 * E DEPOIS, obrigatoriamente:
 *   prisma db execute --file ./prisma/sql/restaurar-revokes-zyma-app.sql \
 *     --schema ./prisma/schema.prisma
 *   pnpm --filter @repo/db db:check-grants
 */
import { spawnSync } from "node:child_process";

const CONFIRMA = "--sim-eu-quero-reabrir";

const AS_PAREDES = [
  "CompanyCostRule · CompanyCostTier    (REVOKE ALL — sprint 12)",
  "CompanyCashBalance                   (REVOKE ALL — sprint 13)",
  "CompanyLedgerEntry · PartnerPayout   (REVOKE ALL — livro-caixa)",
  "PlanPricing                          (sem escrita — D9.5)",
  "Announcement                         (sem escrita)",
  "TenantSuspension                     (sem escrita)",
  "PlanEntitlement · TenantEntitlementOverride (sem escrita)",
  "support_reply_recipient              (sem escrita)",
  "SubscriptionEvent                    (sem UPDATE/DELETE)",
  "TenantCharge                         (sem UPDATE/DELETE — sprint 14)",
  "AdminAuditLog                        (REVOKE ALL — B376)",
  "AiModelPrice                         (sem escrita — D111)",
  "AiCallUsage                          (sem UPDATE/DELETE — D110, achado S1)",
  "AiSpendAlert                         (sem UPDATE/DELETE — D130/D154, sprint 7)",
  "terms_acceptance                     (sem UPDATE/DELETE — aceite dos Termos)",
];

if (!process.argv.includes(CONFIRMA)) {
  console.error(`
  ⛔ ISTO NÃO É UMA CONFERÊNCIA. É uma ESCRITA de privilégios.

  Rodar este comando executa, no banco apontado pelo DIRECT_URL:

      GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public
        TO zyma_app;

  Isso DERRUBA as paredes abaixo — todas, de uma vez:

${AS_PAREDES.map((p) => `      · ${p}`).join("\n")}

  Se o que você queria era CONFERIR as paredes, o comando é:

      pnpm --filter @repo/db db:check-grants

  Se você realmente precisa reabrir (tabela nova nasceu inacessível para o
  app), repita com a confirmação — e reaplique os REVOKE logo depois:

      pnpm --filter @repo/db db:grants -- ${CONFIRMA}
      prisma db execute --file ./prisma/sql/restaurar-revokes-zyma-app.sql --schema ./prisma/schema.prisma
      pnpm --filter @repo/db db:check-grants
`);
  process.exit(1);
}

console.log("  Reabrindo os grants amplos do zyma_app…\n");
const r = spawnSync(
  "prisma",
  [
    "db",
    "execute",
    "--file",
    "./prisma/migrations/20260721000001_app_role_grants/migration.sql",
    "--schema",
    "./prisma/schema.prisma",
  ],
  { stdio: "inherit", shell: true },
);

if (r.status !== 0) process.exit(r.status ?? 1);

console.error(`
  ⚠️  AS PAREDES ESTÃO ABERTAS AGORA. Reaplique os REVOKE antes de sair:

      prisma db execute --file ./prisma/sql/restaurar-revokes-zyma-app.sql --schema ./prisma/schema.prisma
      pnpm --filter @repo/db db:check-grants
`);
