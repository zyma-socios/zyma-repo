-- CreateEnum
CREATE TYPE "CancelReason" AS ENUM ('PACIENTE_DESISTIU', 'ERRO_DE_REGISTRO', 'DUPLICADO', 'OUTRO');

-- AlterTable
ALTER TABLE "ConsultationSession" ADD COLUMN     "cancelNote" TEXT,
ADD COLUMN     "cancelReason" "CancelReason",
ADD COLUMN     "canceledAt" TIMESTAMP(3),
ADD COLUMN     "canceledBy" TEXT;

-- CreateTable
CREATE TABLE "ProntuarioAddendum" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "entryId" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProntuarioAddendum_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AnamneseTemplate" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "questions" JSONB NOT NULL,
    "system" BOOLEAN NOT NULL DEFAULT false,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AnamneseTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ProntuarioAddendum_tenantId_idx" ON "ProntuarioAddendum"("tenantId");

-- CreateIndex
CREATE INDEX "ProntuarioAddendum_tenantId_entryId_createdAt_idx" ON "ProntuarioAddendum"("tenantId", "entryId", "createdAt");

-- CreateIndex
CREATE INDEX "AnamneseTemplate_tenantId_idx" ON "AnamneseTemplate"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "AnamneseTemplate_tenantId_name_key" ON "AnamneseTemplate"("tenantId", "name");

-- AddForeignKey
--
-- ON DELETE RESTRICT (default do Prisma) é o que queremos aqui, e não CASCADE:
-- apagar um prontuário que tem adendo passa a ser impossível pelo banco. O
-- registro médico-legal não some por efeito colateral de outra operação.
ALTER TABLE "ProntuarioAddendum" ADD CONSTRAINT "ProntuarioAddendum_entryId_fkey" FOREIGN KEY ("entryId") REFERENCES "ProntuarioEntry"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- ============================================================================
-- RLS das tabelas novas (Épico 30)
-- ============================================================================
--
-- Tabela com `tenantId` que nasce SEM policy é tabela que qualquer clínica lê
-- da outra. O README e o 00-LEIA-PRIMEIRO tratam isso como regra: tabela nova
-- com tenantId ⇒ RLS na mesma migration.
--
-- Os GRANTs para `zyma_app` não precisam ser repetidos: o
-- `ALTER DEFAULT PRIVILEGES` da migration 20260721000001 já cobre toda tabela
-- criada depois dela.
--
-- Mesma política das demais, e pelo mesmo motivo: fail-closed. Sem
-- `app.current_tenant` setado, `current_setting(..., true)` devolve NULL e
-- NENHUMA linha casa — uma consulta sem contexto de tenant não vaza, ela volta
-- vazia. FORCE porque o owner ignoraria o ENABLE sozinho.
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  t text;
  novas text[] := ARRAY['ProntuarioAddendum', 'AnamneseTemplate'];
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
