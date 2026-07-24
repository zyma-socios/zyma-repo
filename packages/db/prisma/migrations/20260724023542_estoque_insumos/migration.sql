-- CreateEnum
CREATE TYPE "StockUnit" AS ENUM ('UNIDADE', 'CAIXA', 'FRASCO', 'AMPOLA', 'ML', 'MG', 'G', 'PAR', 'METRO');

-- CreateEnum
CREATE TYPE "StockMovementKind" AS ENUM ('ENTRADA', 'SAIDA');

-- CreateEnum
CREATE TYPE "StockMovementReason" AS ENUM ('COMPRA', 'CONSUMO', 'PERDA', 'VENCIMENTO', 'DEVOLUCAO', 'AJUSTE_INVENTARIO');

-- CreateTable
CREATE TABLE "Insumo" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "unit" "StockUnit" NOT NULL DEFAULT 'UNIDADE',
    "unitCostCents" INTEGER NOT NULL DEFAULT 0,
    "minQuantity" INTEGER NOT NULL DEFAULT 0,
    "categoryId" TEXT,
    "archived" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Insumo_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StockMovement" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "insumoId" TEXT NOT NULL,
    "kind" "StockMovementKind" NOT NULL,
    "reason" "StockMovementReason" NOT NULL,
    "quantity" INTEGER NOT NULL,
    "unitCostCents" INTEGER NOT NULL DEFAULT 0,
    "note" TEXT,
    "sessionId" TEXT,
    "financeTransactionId" TEXT,
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StockMovement_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Insumo_tenantId_idx" ON "Insumo"("tenantId");

-- CreateIndex
CREATE INDEX "Insumo_tenantId_archived_idx" ON "Insumo"("tenantId", "archived");

-- CreateIndex
CREATE UNIQUE INDEX "Insumo_tenantId_name_key" ON "Insumo"("tenantId", "name");

-- CreateIndex
CREATE INDEX "StockMovement_tenantId_idx" ON "StockMovement"("tenantId");

-- CreateIndex
CREATE INDEX "StockMovement_tenantId_insumoId_createdAt_idx" ON "StockMovement"("tenantId", "insumoId", "createdAt");

-- AddForeignKey
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_insumoId_fkey" FOREIGN KEY ("insumoId") REFERENCES "Insumo"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- ============================================================================
-- RLS das tabelas de estoque (Épico 31)
-- ============================================================================
--
-- As duas têm `tenantId`, então as duas nascem com policy na MESMA migration —
-- regra do repo (00-LEIA-PRIMEIRO e README). Tabela com tenantId sem policy é
-- tabela que uma clínica lê da outra, e aqui isso significaria custo e consumo
-- de insumo vazando entre consultórios.
--
-- Os GRANTs para `zyma_app` já vêm do ALTER DEFAULT PRIVILEGES da migration
-- 20260721000001 — não precisam ser repetidos.
--
-- Fail-closed: sem `app.current_tenant` setado, `current_setting(..., true)`
-- devolve NULL e nenhuma linha casa. FORCE porque só ENABLE não vale para o
-- owner da tabela.
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  t text;
  novas text[] := ARRAY['Insumo', 'StockMovement'];
BEGIN
  FOREACH t IN ARRAY novas LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY;', t);
    EXECUTE format('ALTER TABLE %I FORCE  ROW LEVEL SECURITY;', t);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON %I;', t);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON %I '
      || 'USING ("tenantId" = current_setting(''app.current_tenant'', true)) '
      || 'WITH CHECK ("tenantId" = current_setting(''app.current_tenant'', true));',
      t
    );
  END LOOP;
END
$$;
