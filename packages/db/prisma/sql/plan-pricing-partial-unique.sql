-- ============================================================================
-- Índice UNIQUE PARCIAL de PlanPricing (Admin Sprint 6, Feature 6.1 / D7).
-- ============================================================================
--
-- INVARIANTE: no máximo 1 linha `active=true` por [plan, interval]. As linhas
-- `active=false` (Prices antigos, mantidos só para assinaturas grandfathered)
-- são ilimitadas — por isso um índice PARCIAL (`WHERE active`), não um
-- `@@unique([plan, interval])` cheio (que proibiria o histórico de preços).
--
-- O Prisma não expressa índice parcial no schema, então o objeto de verdade é
-- criado pela migration `20260726010715_plan_pricing` (hand-edited). ESTE arquivo
-- é a cópia idempotente (`IF NOT EXISTS`) para reaplicar fora do fluxo de
-- migration — mesmo papel de prisma/sql/grant-admin-write.sql. Rodar como owner
-- (DIRECT_URL). Manter o nome do índice em sincronia com a migration.
-- ----------------------------------------------------------------------------

CREATE UNIQUE INDEX IF NOT EXISTS "PlanPricing_plan_interval_active_key"
  ON "PlanPricing"("plan", "interval")
  WHERE active;
