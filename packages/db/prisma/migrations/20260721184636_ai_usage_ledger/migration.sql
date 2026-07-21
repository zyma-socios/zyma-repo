-- CreateTable
CREATE TABLE "AiUsageEvent" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "refId" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "period" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AiUsageEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AiUsageEvent_tenantId_period_idx" ON "AiUsageEvent"("tenantId", "period");

-- CreateIndex
CREATE UNIQUE INDEX "AiUsageEvent_tenantId_kind_refId_key" ON "AiUsageEvent"("tenantId", "kind", "refId");

-- ============================================================================
-- RLS do ledger de uso (Épico 21). Mesmo padrão fail-closed das demais:
-- sem `app.current_tenant` setado, current_setting devolve NULL e a query
-- casa ZERO linhas. FORCE porque o owner ignora RLS por padrão e, no setup do
-- Neon, o owner é quem cria as tabelas.
--
-- Aqui a policy é completa (não só SELECT): o worker PRECISA inserir, e insere
-- sempre dentro de withTenant. O que protege o teto não é o grant, é a
-- condição no banco do incremento (ver lib/ai-quota.ts).
-- ----------------------------------------------------------------------------

ALTER TABLE "AiUsageEvent" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "AiUsageEvent" FORCE  ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenant_isolation ON "AiUsageEvent";
CREATE POLICY tenant_isolation ON "AiUsageEvent"
  USING ("tenantId" = current_setting('app.current_tenant', true))
  WITH CHECK ("tenantId" = current_setting('app.current_tenant', true));
