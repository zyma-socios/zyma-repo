-- Avisos de plataforma (SPEC-ADMIN-OPERACAO Sprint 2, features 2.1–2.3 — D50/D56/P21).
--
-- Migration ADITIVA: só CREATE, sem DROP nem ALTER destrutivo. O rollback é
-- remover as duas tabelas e os dois enums, nesta ordem (a FK obriga):
--
--   DROP TABLE IF EXISTS "AnnouncementRead";
--   DROP TABLE IF EXISTS "Announcement";
--   DROP TYPE  IF EXISTS "AnnouncementState";
--   DROP TYPE  IF EXISTS "AnnouncementKind";
--
-- Nada existente é tocado, então o rollback devolve exatamente o schema
-- anterior — a policy cai junto com a tabela.

-- CreateEnum
CREATE TYPE "AnnouncementKind" AS ENUM ('NOVIDADE', 'MANUTENCAO', 'AVISO');

-- CreateEnum
CREATE TYPE "AnnouncementState" AS ENUM ('RASCUNHO', 'PUBLICADO', 'ARQUIVADO');

-- CreateTable
CREATE TABLE "Announcement" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "linkLabel" TEXT,
    "linkUrl" TEXT,
    "kind" "AnnouncementKind" NOT NULL,
    "audience" JSONB NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3),
    "state" "AnnouncementState" NOT NULL DEFAULT 'RASCUNHO',
    "createdByAdminId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Announcement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AnnouncementRead" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "announcementId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "readAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AnnouncementRead_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
-- O índice que torna o fan-out barato: toda leitura do sino filtra por
-- `state = 'PUBLICADO'` e `startsAt <= now()`, nesta ordem.
CREATE INDEX "Announcement_state_startsAt_idx" ON "Announcement"("state", "startsAt");

-- CreateIndex
CREATE INDEX "AnnouncementRead_tenantId_userId_idx" ON "AnnouncementRead"("tenantId", "userId");

-- CreateIndex
-- Métrica de leitura do painel: quantos dispensaram um aviso (cross-tenant).
CREATE INDEX "AnnouncementRead_announcementId_idx" ON "AnnouncementRead"("announcementId");

-- CreateIndex
CREATE UNIQUE INDEX "AnnouncementRead_tenantId_announcementId_userId_key" ON "AnnouncementRead"("tenantId", "announcementId", "userId");

-- AddForeignKey
ALTER TABLE "AnnouncementRead" ADD CONSTRAINT "AnnouncementRead_announcementId_fkey" FOREIGN KEY ("announcementId") REFERENCES "Announcement"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ============================================================================
-- RLS: só "AnnouncementRead". "Announcement" fica FORA, de propósito.
-- ============================================================================
--
-- Regra da casa (README do @repo/db e 00-LEIA-PRIMEIRO): tabela nova nasce com
-- policy na MESMA migration. A migration original (20260721000000_security_rls)
-- já está APLICADA e migration aplicada não se edita — então a policy vem aqui,
-- idêntica em forma e motivo à do 20260803000000_suporte.
--
-- ── POR QUE "Announcement" NÃO ENTRA ────────────────────────────────────────
-- RLS por tenant isola linhas que TÊM dono. O aviso não tem: ele é global por
-- desenho (D50) e a entrega é fan-out na LEITURA — o app resolve, a cada render
-- do sino, quais avisos valem para o tenant corrente. Ligar `tenant_isolation`
-- aqui não teria coluna para comparar, e com FORCE RLS o app veria ZERO aviso.
-- Mesmo racional do "AdminAuditLog" e do "WhatsAppEvent". A tabela também não
-- carrega nenhum dado de clínica: título, corpo, janela e segmentação são
-- conteúdo da Zyma para a Zyma.
--
-- ── POR QUE "AnnouncementRead" ENTRA ────────────────────────────────────────
-- Ela guarda `userId` — dado de tenant, como qualquer outra linha do app. A
-- assimetria com a tabela-pai é deliberada: copiar a exceção do "Announcement"
-- por analogia deixaria o `userId` de uma clínica legível pelo `zyma_app` de
-- outra, que é exatamente a classe de vazamento que o RLS existe para fechar.
--
-- Os GRANTs para `zyma_app` não se repetem: o ALTER DEFAULT PRIVILEGES da
-- migration 20260721000001 já cobre toda tabela criada depois dela. Os GRANTs
-- do `zyma_admin` NÃO são cobertos por default privileges (de propósito — ver
-- prisma/sql/grant-admin-write.sql) e foram acrescentados lá, a dedo.
--
-- Fail-closed: sem `app.current_tenant` setado, `current_setting(..., true)`
-- devolve NULL e NENHUMA linha casa — uma consulta sem contexto de tenant volta
-- VAZIA, nunca vaza a tabela. FORCE é obrigatório: o owner ignora RLS por
-- padrão e o Prisma cria as tabelas com o mesmo papel que o app usa para
-- conectar.
-- ----------------------------------------------------------------------------
ALTER TABLE "AnnouncementRead" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "AnnouncementRead" FORCE  ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenant_isolation ON "AnnouncementRead";
CREATE POLICY tenant_isolation ON "AnnouncementRead"
  USING ("tenantId" = current_setting('app.current_tenant', true))
  WITH CHECK ("tenantId" = current_setting('app.current_tenant', true));
