-- Canal de suporte dentro do app (SPEC-WEB-SITE Sprint 4, feature 4.1 — D44/D45).
--
-- Migration ADITIVA: só CREATE, sem DROP nem ALTER destrutivo. O rollback é
-- remover as duas tabelas e os três enums, nesta ordem (a FK obriga):
--
--   DROP TABLE IF EXISTS "SupportMessage";
--   DROP TABLE IF EXISTS "SupportTicket";
--   DROP TYPE  IF EXISTS "SupportAuthorType";
--   DROP TYPE  IF EXISTS "SupportStatus";
--   DROP TYPE  IF EXISTS "SupportCategory";
--
-- Nada existente é tocado, então o rollback devolve exatamente o schema
-- anterior — as policies caem junto com as tabelas.

-- CreateEnum
CREATE TYPE "SupportCategory" AS ENUM ('PROBLEMA', 'SUGESTAO', 'DUVIDA', 'COBRANCA');

-- CreateEnum
CREATE TYPE "SupportStatus" AS ENUM ('ABERTO', 'EM_ANDAMENTO', 'RESPONDIDO', 'FECHADO');

-- CreateEnum
CREATE TYPE "SupportAuthorType" AS ENUM ('USUARIO', 'ADMIN');

-- CreateTable
CREATE TABLE "SupportTicket" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "openedByUserId" TEXT NOT NULL,
    "category" "SupportCategory" NOT NULL,
    "subject" TEXT NOT NULL,
    "status" "SupportStatus" NOT NULL DEFAULT 'ABERTO',
    "assignedAdminId" TEXT,
    "lastMessageAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SupportTicket_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SupportMessage" (
    "id" TEXT NOT NULL,
    "ticketId" TEXT NOT NULL,
    "authorType" "SupportAuthorType" NOT NULL,
    "authorId" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SupportMessage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SupportTicket_tenantId_status_idx" ON "SupportTicket"("tenantId", "status");

-- CreateIndex
-- Fila do admin (cross-tenant): abertos, mais antigos sem resposta primeiro.
CREATE INDEX "SupportTicket_status_lastMessageAt_idx" ON "SupportTicket"("status", "lastMessageAt");

-- CreateIndex
CREATE INDEX "SupportMessage_ticketId_createdAt_idx" ON "SupportMessage"("ticketId", "createdAt");

-- AddForeignKey
ALTER TABLE "SupportMessage" ADD CONSTRAINT "SupportMessage_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES "SupportTicket"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ============================================================================
-- RLS das tabelas de suporte
-- ============================================================================
--
-- Regra da casa (README do @repo/db e 00-LEIA-PRIMEIRO): tabela nova nasce com
-- policy na MESMA migration. A migration original (20260721000000_security_rls)
-- já está APLICADA e migration aplicada não se edita — então a policy vem aqui,
-- idêntica em forma e motivo.
--
-- Os GRANTs para `zyma_app` não se repetem: o ALTER DEFAULT PRIVILEGES da
-- migration 20260721000001 já cobre toda tabela criada depois dela.
--
-- Fail-closed nos dois casos: sem `app.current_tenant` setado,
-- `current_setting(..., true)` devolve NULL e NENHUMA linha casa — uma consulta
-- sem contexto de tenant volta VAZIA, nunca vaza a tabela. FORCE é obrigatório:
-- o owner ignora RLS por padrão e o Prisma cria as tabelas com o mesmo papel
-- que o app usa para conectar.
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  t text;
  novas text[] := ARRAY['SupportTicket'];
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

-- ----------------------------------------------------------------------------
-- SupportMessage — escopo HERDADO do ticket (caso novo neste schema).
--
-- Toda tabela com RLS aqui até hoje carregava `tenantId` próprio e entrava no
-- DO-block acima. Esta não carrega, de propósito: duplicar o tenant na mensagem
-- criaria duas verdades sobre o dono dela, e a que divergisse seria a que vaza.
-- (A única outra tabela-filha sem `tenantId` do schema é `ShareAccessLog`, que
-- não tem RLS nenhuma — não serve de precedente.)
--
-- A policy então espelha o escopo do PAI, com um EXISTS sobre o ticket:
-- mensagem visível é mensagem de ticket visível. O predicado repete o
-- `current_setting` em vez de confiar apenas no RLS aninhado do SupportTicket —
-- o Postgres de fato aplica a policy da tabela referenciada dentro de uma
-- subquery de policy, mas isolamento multi-tenant não se apoia em comportamento
-- implícito: aqui está escrito, e continua fail-closed se alguém mexer no pai.
--
-- WITH CHECK usa o MESMO predicado: gravar mensagem em ticket de outra clínica
-- é rejeitado, não silenciosamente aceito.
--
-- Custo: o índice `SupportMessage_ticketId_createdAt_idx` e a PK do ticket
-- deixam o EXISTS numa busca de índice por linha — a thread é lida por
-- `ticketId`, nunca em varredura de tabela.
-- ----------------------------------------------------------------------------
ALTER TABLE "SupportMessage" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "SupportMessage" FORCE  ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenant_isolation ON "SupportMessage";
CREATE POLICY tenant_isolation ON "SupportMessage"
  USING (
    EXISTS (
      SELECT 1
      FROM "SupportTicket" t
      WHERE t."id" = "SupportMessage"."ticketId"
        AND t."tenantId" = current_setting('app.current_tenant', true)
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM "SupportTicket" t
      WHERE t."id" = "SupportMessage"."ticketId"
        AND t."tenantId" = current_setting('app.current_tenant', true)
    )
  );
