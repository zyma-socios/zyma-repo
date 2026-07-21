-- CreateEnum
CREATE TYPE "SeatState" AS ENUM ('ACTIVE', 'INACTIVE');

-- CreateEnum
CREATE TYPE "PlanChangeStatus" AS ENUM ('PENDENTE', 'APLICADA', 'CANCELADA', 'FALHOU');

-- AlterTable
ALTER TABLE "member" ADD COLUMN     "seatChangedAt" TIMESTAMP(3),
ADD COLUMN     "seatReason" TEXT,
ADD COLUMN     "seatState" "SeatState" NOT NULL DEFAULT 'ACTIVE';

-- CreateTable
CREATE TABLE "PlanChangeIntent" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "fromPlan" "Plan",
    "toPlan" "Plan" NOT NULL,
    "interval" TEXT NOT NULL,
    "status" "PlanChangeStatus" NOT NULL DEFAULT 'PENDENTE',
    "deactivateUserIds" TEXT NOT NULL DEFAULT '[]',
    "effectiveAt" TIMESTAMP(3),
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "appliedAt" TIMESTAMP(3),
    "error" TEXT,

    CONSTRAINT "PlanChangeIntent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PlanChangeIntent_tenantId_idx" ON "PlanChangeIntent"("tenantId");

-- CreateIndex
CREATE INDEX "PlanChangeIntent_tenantId_status_idx" ON "PlanChangeIntent"("tenantId", "status");

-- ============================================================================
-- RLS do PlanChangeIntent (Épico 21, 1.3). Mesmo padrão fail-closed das demais
-- tabelas de domínio: sem `app.current_tenant`, a query casa ZERO linhas.
-- FORCE porque o owner ignora RLS por padrão no setup do Neon.
--
-- `member` NÃO ganha RLS: é tabela da camada de auth, como sempre foi. As
-- colunas de assento entram nela porque o assento é do vínculo, e o
-- isolamento ali continua sendo o filtro explícito por organizationId no
-- código (mesma regra que já vale para role).
-- ----------------------------------------------------------------------------

ALTER TABLE "PlanChangeIntent" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "PlanChangeIntent" FORCE  ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenant_isolation ON "PlanChangeIntent";
CREATE POLICY tenant_isolation ON "PlanChangeIntent"
  USING ("tenantId" = current_setting('app.current_tenant', true))
  WITH CHECK ("tenantId" = current_setting('app.current_tenant', true));
