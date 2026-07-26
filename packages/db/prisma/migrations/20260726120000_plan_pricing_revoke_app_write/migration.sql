-- ============================================================================
-- PlanPricing: REVOKE de escrita para zyma_app (D9.5, F1) — fecha o muro da
-- tabela que agora DECIDE a cobrança.
-- ============================================================================
--
-- `PlanPricing` é FRONTEIRA DE COBRANÇA desde o D9.2: o web resolve a BASE de
-- preço (cents + Stripe Price id) por `PlanPricing.stripePriceId`, não mais pela
-- constante `PLANS`. Uma escrita indevida aqui pelo runtime = preço errado
-- cobrado/exibido. A regra é a mesma de `PlanEntitlement`/`TenantEntitlementOverride`:
-- o catálogo comercial NÃO é escrito pelo app; só o Admin (owner em dev,
-- `zyma_admin` em prod) grava, via `business-data-access.ts`.
--
-- POR QUE ESTA MIGRATION EXISTE: `PlanPricing` nasceu na migration
-- `20260726010715_plan_pricing`, DEPOIS de `20260721000001_app_role_grants`, cujo
-- `ALTER DEFAULT PRIVILEGES` concede SELECT/INSERT/UPDATE/DELETE ao `zyma_app` em
-- TODA tabela nova. Então a tabela herdou escrita por default — o mesmo gotcha que
-- `20260721184213_entitlements` corrigiu para as tabelas de entitlement. Aqui a
-- escrita é retirada de volta, espelhando aquela migration.
--
-- Roda como OWNER (migrations usam DIRECT_URL) — que é quem concedeu os grants e
-- portanto pode revogá-los. Idempotente: REVOKE de um privilégio já ausente é
-- no-op no Postgres, então reaplicar não falha.
--
-- ROLLBACK: para reverter (voltar a escrita ao app — não recomendado), rode como
-- owner:  GRANT INSERT, UPDATE, DELETE ON "PlanPricing" TO zyma_app;
-- ----------------------------------------------------------------------------

REVOKE INSERT, UPDATE, DELETE ON "PlanPricing" FROM zyma_app;

-- Leitura o app PRECISA: é ela que resolve a base de preço no checkout/cobrança
-- e na rota pública cacheada. Reafirmada aqui por clareza (o GRANT já existe do
-- default privileges; GRANT idempotente).
GRANT SELECT ON "PlanPricing" TO zyma_app;

-- PlanPricing NÃO tem RLS de propósito: é catálogo comercial global, sem
-- tenantId (mesma razão de PlanEntitlement). Todo mundo lê os mesmos valores;
-- ninguém do app escreve.
