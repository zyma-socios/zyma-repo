-- ============================================================================
-- TenantSuspension — suspensão de acesso de clínica (Sprint 8, D61–D66).
-- ============================================================================
--
-- SQL gerado OFFLINE (`prisma migrate diff --from-schema-datamodel
-- --to-schema-datamodel --script`), sem conectar em banco nenhum, e completado à
-- mão com o índice parcial, a RLS e os muros de grant que o Prisma não expressa.
--
-- ── O QUE ESTA TABELA GUARDA ──
-- Um EVENTO por suspensão, não um estado. O porquê está no docblock do modelo,
-- em `schema.prisma`; o resumo é que `organization` continua `SELECT` puro para
-- o painel, o histórico vira produto, e a DIV4 deixa de se aplicar em vez de ser
-- herdada.
-- ----------------------------------------------------------------------------

-- CreateEnum
CREATE TYPE "SuspensionReason" AS ENUM ('VIOLACAO_DOS_TERMOS', 'USO_ILICITO_OU_FRAUDE', 'INADIMPLENCIA', 'ORDEM_DE_AUTORIDADE', 'PEDIDO_DA_CLINICA', 'CONTA_DE_TESTE');

-- CreateTable
CREATE TABLE "TenantSuspension" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "reason" "SuspensionReason" NOT NULL,
    "suspendedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "suspendedByAdminId" TEXT NOT NULL,
    "reactivatedAt" TIMESTAMP(3),
    "reactivatedByAdminId" TEXT,
    "stripeSubId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TenantSuspension_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TenantSuspension_tenantId_idx" ON "TenantSuspension"("tenantId");

-- ----------------------------------------------------------------------------
-- ÍNDICE ÚNICO PARCIAL — a idempotência da D61, garantida pelo BANCO.
--
-- "suspender duas vezes seguidas não cria segunda cobrança nem segunda pausa" é
-- acceptance criterion do sprint. Resolver isso só no código significa confiar
-- que todo caminho futuro lembre de checar antes de inserir — e o caminho que
-- esquecer produz DUAS suspensões abertas, com a reativação desfazendo só uma.
--
-- Aqui o banco recusa a segunda inserção enquanto a primeira estiver aberta
-- (`reactivatedAt IS NULL`). Reativar libera o slot, e a clínica pode ser
-- suspensa de novo depois — que é o comportamento certo, porque o histórico
-- guarda as duas.
--
-- O Prisma não expressa índice parcial no schema; por isso ele mora aqui e há um
-- comentário no modelo apontando para cá.
-- ----------------------------------------------------------------------------
CREATE UNIQUE INDEX "TenantSuspension_tenant_aberta_unica"
  ON "TenantSuspension" ("tenantId")
  WHERE "reactivatedAt" IS NULL;

-- ----------------------------------------------------------------------------
-- RLS — isolamento por tenant, fail-closed.
--
-- Sem `app.current_tenant` setado, `current_setting(..., true)` devolve NULL e a
-- comparação nunca casa: nenhuma linha. Mesma forma da `20260806000000_avisos`.
--
-- FORCE porque o dono da tabela também precisa ser barrado — sem ele, o owner
-- ignora a policy e a garantia vale só para quem não é dono.
-- ----------------------------------------------------------------------------
ALTER TABLE "TenantSuspension" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "TenantSuspension" FORCE  ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON "TenantSuspension"
  USING ("tenantId" = current_setting('app.current_tenant', true))
  WITH CHECK ("tenantId" = current_setting('app.current_tenant', true));

-- ----------------------------------------------------------------------------
-- MURO DE ESCRITA DO `zyma_app` — a quarta migration do gênero.
--
-- `20260721000001_app_role_grants` tem um `ALTER DEFAULT PRIVILEGES` que concede
-- SELECT/INSERT/UPDATE/DELETE ao `zyma_app` em TODA tabela criada depois dele.
-- Já mordeu em `20260721184213_entitlements`, em `PlanPricing` e em
-- `Announcement`. Aqui morderia de forma especialmente irônica:
--
--   O RUNTIME DA CLÍNICA SUSPENSA PODERIA APAGAR A PRÓPRIA SUSPENSÃO.
--
-- A RLS acima não salva desse caso — ela isola por tenant, e a linha É do tenant.
-- O que impede é a ausência de INSERT/UPDATE/DELETE.
--
-- SELECT o app PRECISA: é a leitura que alimenta o gate de suspensão do
-- `apps/web` (D66) e a exceção do export (D65).
--
-- Idempotente: REVOKE de privilégio ausente é no-op no Postgres.
--
-- ROLLBACK (não recomendado):
--   GRANT INSERT, UPDATE, DELETE ON "TenantSuspension" TO zyma_app;
-- ----------------------------------------------------------------------------
REVOKE INSERT, UPDATE, DELETE ON "TenantSuspension" FROM zyma_app;
GRANT  SELECT                  ON "TenantSuspension" TO   zyma_app;

-- ----------------------------------------------------------------------------
-- O GRANT DO `zyma_admin` NÃO MORA AQUI, e a primeira versão desta migration
-- errava exatamente nisto.
--
-- Ela trazia os dois GRANTs do painel e falhou ao aplicar em dev com
-- `42704: role "zyma_admin" does not exist` — a tabela do AGENTS.md registra que
-- o papel existe em produção e NÃO em dev, onde o painel roda como
-- `neondb_owner` (D5). Nada foi criado: a migration roda em transação e reverteu
-- inteira.
--
-- A convenção está escrita na migration `20260807020000_support_reply_recipient_view`:
-- os privilégios do painel são allowlist revisado à mão em
-- `packages/db/prisma/sql/grant-admin-write.sql`, que NÃO é migration e só é
-- aplicado no corte para produção. As duas linhas correspondentes já estão lá:
--
--   GRANT SELECT, INSERT ON "TenantSuspension" TO zyma_admin;
--   GRANT UPDATE ("reactivatedAt", "reactivatedByAdminId") ON "TenantSuspension" TO zyma_admin;
--
-- O UPDATE por COLUNA é a parte que importa daquele bloco, e o porquê está lá.
-- ----------------------------------------------------------------------------
