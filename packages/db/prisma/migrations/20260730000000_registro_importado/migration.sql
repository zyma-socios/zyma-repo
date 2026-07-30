-- Registro clínico importado de papel (SPEC-WEB-SITE Sprint 1, D40/D42).
-- Migration ADITIVA: só CREATE, sem DROP nem ALTER destrutivo — o rollback é
-- remover a tabela e o enum (ver README da migration ou o teste de rollback).

-- CreateEnum
CREATE TYPE "ImportedRecordState" AS ENUM ('PENDENTE', 'EXTRAINDO', 'PRONTA', 'FALHOU', 'SEM_EXTRACAO');

-- CreateTable
CREATE TABLE "ImportedRecord" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "fileKey" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "pageCount" INTEGER NOT NULL DEFAULT 1,
    "sourceDate" TIMESTAMP(3),
    "uploadedBy" TEXT NOT NULL,
    "extraction" JSONB,
    "extractionState" "ImportedRecordState" NOT NULL DEFAULT 'PENDENTE',
    "extractionError" TEXT,
    "extractedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ImportedRecord_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ImportedRecord_tenantId_patientId_idx" ON "ImportedRecord"("tenantId", "patientId");

-- CreateIndex
CREATE INDEX "ImportedRecord_tenantId_extractionState_idx" ON "ImportedRecord"("tenantId", "extractionState");

-- AddForeignKey
ALTER TABLE "ImportedRecord" ADD CONSTRAINT "ImportedRecord_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ----------------------------------------------------------------------------
-- Row-Level Security — isolamento multi-tenant (espelha 20260721000000_security_rls).
--
-- A migration de RLS original cobre 22 tabelas num DO/FOREACH; ela já está
-- APLICADA e migration aplicada não se edita. Então a tabela nova recebe AQUI o
-- mesmo par ENABLE + FORCE + policy `tenant_isolation`, fail-closed:
-- current_setting('app.current_tenant', true) devolve NULL sem contexto → zero
-- linhas (nunca vaza a tabela toda). FORCE é obrigatório: o owner ignora RLS por
-- padrão e o Prisma cria a tabela com o mesmo papel que o app usa para conectar.
-- ----------------------------------------------------------------------------
ALTER TABLE "ImportedRecord" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ImportedRecord" FORCE  ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenant_isolation ON "ImportedRecord";
CREATE POLICY tenant_isolation ON "ImportedRecord"
  USING ("tenantId" = current_setting('app.current_tenant', true))
  WITH CHECK ("tenantId" = current_setting('app.current_tenant', true));
