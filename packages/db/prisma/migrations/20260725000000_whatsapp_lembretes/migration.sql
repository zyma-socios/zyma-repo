-- Lembretes de consulta por WhatsApp (Fase 2).
--
-- Gerado por `prisma migrate diff` (offline, sem banco) e completado à mão com
-- o bloco de RLS, no padrão das migrations desta casa (ver
-- 20260724023542_estoque_insumos). NÃO aplicado no Neon — review do Yan antes.

-- CreateEnum
CREATE TYPE "ConsentScope" AS ENUM ('GRAVACAO', 'CONTATO_WHATSAPP');

-- CreateEnum
CREATE TYPE "ThreadState" AS ENUM ('AGUARDANDO_RESPOSTA', 'AGUARDANDO_CONFIRMACAO', 'CONFIRMADO', 'REMARCADO', 'CANCELADO', 'ESCALADO');

-- AlterTable
-- DEFAULT obrigatório: a coluna nasce numa Appointment já populada.
ALTER TABLE "Appointment" ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- AlterTable
ALTER TABLE "Consent" ADD COLUMN     "revokedAt" TIMESTAMP(3),
ADD COLUMN     "scope" "ConsentScope" NOT NULL DEFAULT 'GRAVACAO';

-- CreateTable
CREATE TABLE "WhatsAppThread" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "appointmentId" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "waId" TEXT NOT NULL,
    "state" "ThreadState" NOT NULL DEFAULT 'AGUARDANDO_RESPOSTA',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "sentLeads" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
    "proposedStartsAt" TIMESTAMP(3),
    "baseStartsAt" TIMESTAMP(3),
    "lastInboundAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WhatsAppThread_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WhatsAppThreadIndex" (
    "waId" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "threadId" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WhatsAppThreadIndex_pkey" PRIMARY KEY ("waId","tenantId")
);

-- CreateTable
CREATE TABLE "WhatsAppEvent" (
    "id" TEXT NOT NULL,
    "processedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WhatsAppEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "WhatsAppThread_tenantId_idx" ON "WhatsAppThread"("tenantId");

-- CreateIndex
CREATE INDEX "WhatsAppThread_tenantId_state_idx" ON "WhatsAppThread"("tenantId", "state");

-- CreateIndex
CREATE UNIQUE INDEX "WhatsAppThread_tenantId_appointmentId_key" ON "WhatsAppThread"("tenantId", "appointmentId");

-- CreateIndex
CREATE UNIQUE INDEX "WhatsAppThreadIndex_threadId_key" ON "WhatsAppThreadIndex"("threadId");

-- CreateIndex
CREATE INDEX "WhatsAppThreadIndex_waId_idx" ON "WhatsAppThreadIndex"("waId");

-- CreateIndex
CREATE INDEX "WhatsAppThreadIndex_expiresAt_idx" ON "WhatsAppThreadIndex"("expiresAt");

-- CreateIndex
CREATE INDEX "Appointment_tenantId_doctorId_startsAt_idx" ON "Appointment"("tenantId", "doctorId", "startsAt");

-- CreateIndex
CREATE INDEX "Consent_tenantId_patientId_scope_idx" ON "Consent"("tenantId", "patientId", "scope");

-- AddForeignKey
-- FK COMPOSTA (Épico 13): thread e appointment do MESMO tenant.
ALTER TABLE "WhatsAppThread" ADD CONSTRAINT "WhatsAppThread_tenantId_appointmentId_fkey" FOREIGN KEY ("tenantId", "appointmentId") REFERENCES "Appointment"("tenantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ─────────────────────────────────────────────────────────────────────────
-- RLS: tabela com tenantId nasce com policy NA MESMA migration (regra da casa).
--
-- Só WhatsAppThread entra. WhatsAppThreadIndex e WhatsAppEvent ficam FORA de
-- propósito: o webhook da Meta chega anônimo (sem app.current_tenant) e sob
-- FORCE RLS não leria uma linha — sem elas não há como rotear a mensagem.
-- Mesmo racional de CalendarFeed e StripeEvent. Guardam só identificadores
-- opacos, nunca PHI. GRANTs cobertos pelo ALTER DEFAULT PRIVILEGES de
-- 20260721000001_app_role_grants.
-- ─────────────────────────────────────────────────────────────────────────
DO $$
DECLARE
  t text;
  novas text[] := ARRAY['WhatsAppThread'];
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
