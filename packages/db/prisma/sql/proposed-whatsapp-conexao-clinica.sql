-- ============================================================================
-- PROPOSTA — conta propria de WhatsApp por clinica (Fase 2.2).  NAO APLICADA.
-- ============================================================================
--
-- Aplicar DEPOIS de proposed-whatsapp-lembretes.sql (Fase 2.1). Este arquivo
-- e o delta entre as duas fases, gerado offline e sem conexao:
--   prisma migrate diff \
--     --from-schema-datamodel <schema.prisma da 2.1> \
--     --to-schema-datamodel  prisma/schema.prisma \
--     --script
--
-- Nenhum `prisma migrate` rodou contra o Neon. Aplicar e decisao do Yan.
--
-- ---------------------------------------------------------------------------
-- NOTAS DE REVISAO
-- ---------------------------------------------------------------------------
-- * So CREATE, nenhum ALTER em tabela existente — nao ha o risco de
--   ADD COLUMN NOT NULL sem default que a 2.1 teve.
--
-- * WhatsAppConnection fica FORA do RLS de proposito, mesmo racional de
--   CalendarFeed: o roteamento do webhook precisa achar o tenant a partir do
--   phoneNumberId ANTES de existir contexto de tenant, e sob FORCE ROW LEVEL
--   SECURITY nenhuma query sem app.current_tenant retorna linha. Por isso ela
--   NAO entra no array tenant_tables de enable-rls.sql — e o teste
--   packages/db/test/rls.coverage.test.ts registra a excecao explicitamente.
--   Consequencia: NAO rode db:rls esperando que esta tabela seja protegida.
--
-- * A tabela guarda apenas identificadores publicos da conta (WABA, id e
--   numero do remetente). Nenhum dado de paciente e NENHUM TOKEN.
--   `credentialRef` e um ponteiro opaco para onde a credencial vier a morar —
--   ver docs/proposta-credencial-whatsapp-por-tenant.md, que e a decisao
--   pendente. Se algum dia esta tabela passar a guardar segredo, a decisao de
--   deixa-la fora do RLS precisa ser revista junto.
--
-- * phoneNumberId e UNIQUE porque e chave de roteamento: dois tenants com o
--   mesmo numero tornariam o inbound ambiguo justamente onde a 2.2 promete
--   eliminar ambiguidade.
-- ============================================================================

-- CreateEnum
CREATE TYPE "WhatsAppConnectionStatus" AS ENUM ('ATIVA', 'REVOGADA');

-- CreateTable
CREATE TABLE "WhatsAppConnection" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "wabaId" TEXT NOT NULL,
    "phoneNumberId" TEXT NOT NULL,
    "displayPhoneNumber" TEXT,
    "status" "WhatsAppConnectionStatus" NOT NULL DEFAULT 'ATIVA',
    "credentialRef" TEXT,
    "provider" TEXT NOT NULL,
    "connectedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "disconnectedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WhatsAppConnection_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "WhatsAppConnection_tenantId_key" ON "WhatsAppConnection"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "WhatsAppConnection_phoneNumberId_key" ON "WhatsAppConnection"("phoneNumberId");
