-- ============================================================================
-- PROPOSTA — lembretes de consulta por WhatsApp.  NAO APLICADA.
-- ============================================================================
--
-- Este arquivo NAO foi executado contra o Neon. O schema.prisma ja contem as
-- mudancas (para o client tipado e o typecheck), mas o banco continua sem elas
-- — nenhum `prisma migrate` foi rodado. A decisao de aplicar e do Yan, dono do
-- schema (CLAUDE.md §8).
--
-- Gerado offline, sem conexao, por:
--   prisma migrate diff \
--     --from-schema-datamodel <schema.prisma antes> \
--     --to-schema-datamodel  prisma/schema.prisma \
--     --script
--
-- ---------------------------------------------------------------------------
-- COMO APLICAR
-- ---------------------------------------------------------------------------
-- O repo ainda nao tem historico de migrations (packages/db/prisma/migrations/
-- nao existe). Rodar `prisma migrate dev` contra um Neon ja populado vai
-- detectar drift e pode PROPOR RESET DO BANCO — nao rode sem ler o que ele diz.
--
-- Caminhos possiveis:
--   a) baseline: gerar a migration inicial do estado atual com
--      `migrate diff --from-schema-datasource ... --script`, marca-la como
--      aplicada (`migrate resolve --applied`), e so entao criar esta como a
--      segunda migration;
--   b) aplicar este SQL direto (psql / console do Neon) e seguir sem historico,
--      que e o estado de hoje.
--
-- DEPOIS DE APLICAR, obrigatoriamente:
--   pnpm --filter @repo/db db:rls
-- para ativar RLS na WhatsAppThread. O array em enable-rls.sql ja foi
-- atualizado. Esquecer este passo deixa a tabela SEM ISOLAMENTO e sem aviso —
-- nada falha, nada loga.
--
-- ---------------------------------------------------------------------------
-- NOTAS DE REVISAO
-- ---------------------------------------------------------------------------
-- * Appointment.updatedAt sai com DEFAULT CURRENT_TIMESTAMP de proposito. Sem
--   o default, o Postgres recusa ADD COLUMN NOT NULL em tabela que ja tem
--   linhas — e a Appointment tem.
-- * Consent.scope tem DEFAULT 'GRAVACAO': as linhas que ja existem sao todas
--   consentimento de gravacao, entao o default preserva o significado delas.
--   Nenhum codigo LE Consent hoje (ha apenas um create em
--   lib/actions/scribe.ts), portanto a coluna e puramente aditiva.
-- * WhatsAppThreadIndex e WhatsAppEvent ficam FORA do RLS de proposito — mesmo
--   racional ja usado em CalendarFeed e StripeEvent. Ver o docblock de cada
--   model no schema.prisma.
-- ============================================================================

-- CreateEnum
CREATE TYPE "ConsentScope" AS ENUM ('GRAVACAO', 'CONTATO_WHATSAPP');

-- CreateEnum
CREATE TYPE "ThreadState" AS ENUM ('AGUARDANDO_RESPOSTA', 'AGUARDANDO_CONFIRMACAO', 'CONFIRMADO', 'REMARCADO', 'CANCELADO', 'ESCALADO');

-- AlterTable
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
CREATE UNIQUE INDEX "WhatsAppThread_appointmentId_key" ON "WhatsAppThread"("appointmentId");

-- CreateIndex
CREATE INDEX "WhatsAppThread_tenantId_idx" ON "WhatsAppThread"("tenantId");

-- CreateIndex
CREATE INDEX "WhatsAppThread_tenantId_state_idx" ON "WhatsAppThread"("tenantId", "state");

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
ALTER TABLE "WhatsAppThread" ADD CONSTRAINT "WhatsAppThread_appointmentId_fkey" FOREIGN KEY ("appointmentId") REFERENCES "Appointment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
