-- CreateTable
CREATE TABLE "PlanPricing" (
    "id" TEXT NOT NULL,
    "plan" "Plan" NOT NULL,
    "interval" TEXT NOT NULL,
    "stripePriceId" TEXT NOT NULL,
    "lookupKey" TEXT NOT NULL,
    "unitAmountCents" INTEGER NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'brl',
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PlanPricing_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PlanPricing_stripePriceId_key" ON "PlanPricing"("stripePriceId");

-- CreateIndex
CREATE UNIQUE INDEX "PlanPricing_lookupKey_key" ON "PlanPricing"("lookupKey");

-- ============================================================================
-- ÍNDICE UNIQUE PARCIAL — invariante do catálogo (Admin Sprint 6, Feature 6.1).
-- ============================================================================
-- Hand-edited: o Prisma NÃO expressa índice parcial (WHERE) no schema, então
-- este objeto vive só aqui. Garante NO MÁXIMO 1 linha `active=true` por
-- [plan, interval] — as linhas `active=false` (Prices antigos, grandfathered)
-- são ilimitadas de propósito. É a fronteira de banco que impede duas edições
-- concorrentes de preço deixarem dois Prices "vigentes" ao mesmo tempo: a 2ª
-- gravação viola o índice e aborta (a action a traduz em inconsistência crítica
-- a reconciliar, com o Price órfão logado — nunca dois preços ativos em silêncio).
--
-- Serve TAMBÉM de índice de leitura para o lookup por [plan, interval] das
-- linhas ativas (readPlanCatalog / writePlanPricing filtram active=true), então
-- não há @@index([plan, interval]) redundante no schema.
--
-- Também disponível como artefato avulso em prisma/sql/plan-pricing-partial-unique.sql
-- (idempotente, IF NOT EXISTS) para reaplicar fora do fluxo de migration.
CREATE UNIQUE INDEX "PlanPricing_plan_interval_active_key"
  ON "PlanPricing"("plan", "interval")
  WHERE active;
