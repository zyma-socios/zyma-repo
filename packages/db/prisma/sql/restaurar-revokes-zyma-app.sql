-- ============================================================================
-- RESTAURAR as paredes do `zyma_app` — 14/08/2026
-- ============================================================================
--
-- ⚠️ POR QUE ESTE ARQUIVO EXISTE
--
-- `pnpm --filter @repo/db db:grants` NÃO é um guard de leitura, apesar do nome.
-- Ele executa a migration `20260721000001_app_role_grants`, cujo corpo é:
--
--     GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public
--       TO zyma_app;
--
-- Isto **desfaz de uma vez TODOS os `REVOKE`** que dez migrations construíram
-- desde 21/07 — inclusive o `REVOKE ALL` que o sprint 12 e o 13 escreveram na
-- mesma migration que criou as tabelas. Rodado durante a rerodada do gate 12,
-- por leitura errada do nome do script. Estado conferido depois: `zyma_app`
-- voltou a ter `arwd` em `CompanyCostRule`, `CompanyCostTier` e
-- `CompanyCashBalance`, onde tinha privilégio NENHUM.
--
-- Este arquivo é a soma dos `REVOKE` das dez migrations, em ordem cronológica.
-- É idempotente: revogar privilégio já ausente é no-op no Postgres.
--
-- Rodar como `neondb_owner` (é ele o grantor de todas as linhas do ACL).
-- ----------------------------------------------------------------------------

-- 20260721184213_entitlements — o app LÊ direito de plano, nunca escreve.
REVOKE INSERT, UPDATE, DELETE ON "PlanEntitlement"           FROM zyma_app;
REVOKE INSERT, UPDATE, DELETE ON "TenantEntitlementOverride" FROM zyma_app;

-- 20260726120000_plan_pricing_revoke_app_write — preço é do painel (D9.5).
REVOKE INSERT, UPDATE, DELETE ON "PlanPricing" FROM zyma_app;

-- 20260806010000_announcement_revoke_app_write — aviso nasce no painel.
REVOKE INSERT, UPDATE, DELETE ON "Announcement" FROM zyma_app;

-- 20260807020000_support_reply_recipient_view — a view do destinatário.
REVOKE INSERT, UPDATE, DELETE ON support_reply_recipient FROM zyma_app;

-- 20260810000000_tenant_suspension — suspender é ato do painel.
REVOKE INSERT, UPDATE, DELETE ON "TenantSuspension" FROM zyma_app;

-- 20260811000000_subscription_event — o webhook INSERE; ninguém edita.
REVOKE UPDATE, DELETE ON "SubscriptionEvent" FROM zyma_app;

-- 20260813000000_company_ledger — o livro-caixa da Zyma. Nem SELECT.
REVOKE ALL ON "CompanyLedgerEntry" FROM zyma_app;
REVOKE ALL ON "PartnerPayout"      FROM zyma_app;

-- 20260814020000_company_cost_rule (sprint 12) — quanto a Zyma paga. Nem SELECT.
REVOKE ALL ON "CompanyCostRule" FROM zyma_app;
REVOKE ALL ON "CompanyCostTier" FROM zyma_app;

-- 20260814040000_company_cash_balance (sprint 13) — o saldo em caixa. Nem SELECT.
REVOKE ALL ON "CompanyCashBalance" FROM zyma_app;
