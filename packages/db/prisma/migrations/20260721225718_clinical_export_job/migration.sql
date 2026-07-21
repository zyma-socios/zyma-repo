-- CreateEnum
CREATE TYPE "ExportJobStatus" AS ENUM ('PENDENTE', 'PROCESSANDO', 'PRONTA', 'FALHOU', 'EXPIRADA');

-- CreateTable
CREATE TABLE "ClinicalExportJob" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "status" "ExportJobStatus" NOT NULL DEFAULT 'PENDENTE',
    "total" INTEGER NOT NULL DEFAULT 0,
    "done" INTEGER NOT NULL DEFAULT 0,
    "resultKey" TEXT,
    "resultName" TEXT,
    "sizeBytes" INTEGER,
    "expiresAt" TIMESTAMP(3),
    "requestedBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),
    "error" TEXT,

    CONSTRAINT "ClinicalExportJob_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ClinicalExportJob_tenantId_idx" ON "ClinicalExportJob"("tenantId");

-- CreateIndex
CREATE INDEX "ClinicalExportJob_tenantId_status_idx" ON "ClinicalExportJob"("tenantId", "status");

-- ============================================================================
-- RLS do ClinicalExportJob (Épico 23). Mesmo padrão fail-closed das demais
-- tabelas de domínio: sem `app.current_tenant`, a query casa ZERO linhas.
--
-- Vale ainda mais aqui do que no resto: `resultKey` é a chave de um zip com o
-- prontuário INTEIRO da clínica. Ler a linha de outro tenant é ler tudo de uma
-- vez — o pior raio de alcance do sistema num único SELECT.
-- ----------------------------------------------------------------------------

ALTER TABLE "ClinicalExportJob" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ClinicalExportJob" FORCE  ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenant_isolation ON "ClinicalExportJob";
CREATE POLICY tenant_isolation ON "ClinicalExportJob"
  USING ("tenantId" = current_setting('app.current_tenant', true))
  WITH CHECK ("tenantId" = current_setting('app.current_tenant', true));
