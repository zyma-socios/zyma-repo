-- Consumo MEDIDO de IA (SPEC-ASSISTENTE-IA Sprint 2, feature 2.1 — D110/D111).
--
-- Migration ADITIVA: só CREATE, sem DROP nem ALTER destrutivo. Nenhuma tabela
-- existente é tocada. O rollback é remover as duas tabelas, nesta ordem:
--
--   DROP TABLE IF EXISTS "AiCallUsage";
--   DROP TABLE IF EXISTS "AiModelPrice";
--
-- Não há FK entre elas (`AiCallUsage.priceRuleId` é String solta, ver o schema),
-- então a ordem acima é convenção, não obrigação. Índices e a policy de RLS caem
-- junto com as tabelas — o rollback devolve exatamente o schema anterior.
--
-- ⚠️ SQL GERADO PELA FORMA OFFLINE do AGENTS.md, sem conectar em banco nenhum:
--
--   prisma migrate diff \
--     --from-schema-datamodel <cópia do schema ANTES desta feature>.prisma \
--     --to-schema-datamodel prisma/schema.prisma --script
--
-- NUNCA com `--shadow-database-url`: foi assim que o banco deste projeto foi
-- APAGADO em 06/08/2026. O hook `.claude/hooks/bloqueia-reset-de-banco.mjs`
-- barra a flag, e o motivo inteiro está no AGENTS.md.
--
-- ⚠️ O REVOKE de escrita do `zyma_app` em `AiModelPrice` NÃO mora aqui: ele é a
-- migration seguinte (`20260820130100_ai_model_price_revoke_app_write`), no
-- mesmo formato dos quatro precedentes deste repo (`PlanPricing`,
-- `Announcement`, `AdminAuditLog`, entitlements). Separadas de propósito: é o
-- par que torna VERIFICÁVEL — e não presumido — que toda tabela nova nasce
-- gravável pelo `zyma_app` e que o muro foi de fato levantado depois
-- (AC-2.1.3: `check-app-write-grants.mts` reprova ANTES, passa DEPOIS).
-- `migrate deploy` aplica as duas na mesma execução, em ordem.

-- CreateTable
CREATE TABLE "AiCallUsage" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT,
    "kind" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "refId" TEXT,
    "inputTokens" INTEGER NOT NULL DEFAULT 0,
    "outputTokens" INTEGER NOT NULL DEFAULT 0,
    "cacheWriteTokens" INTEGER NOT NULL DEFAULT 0,
    "cacheReadTokens" INTEGER NOT NULL DEFAULT 0,
    "costMicros" INTEGER NOT NULL,
    "priceRuleId" TEXT,
    "period" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AiCallUsage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AiModelPrice" (
    "id" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "inputMicrosPerMTok" INTEGER NOT NULL,
    "outputMicrosPerMTok" INTEGER NOT NULL,
    "cacheWriteMicrosPerMTok" INTEGER NOT NULL DEFAULT 0,
    "cacheReadMicrosPerMTok" INTEGER NOT NULL DEFAULT 0,
    "currency" TEXT NOT NULL DEFAULT 'BRL',
    "usdToBrl" DECIMAL(12,6),
    "usdToBrlDate" TIMESTAMP(3),
    "usdToBrlSource" TEXT,
    "effectiveFrom" TIMESTAMP(3) NOT NULL,
    "createdByAdminId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AiModelPrice_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AiCallUsage_tenantId_period_idx" ON "AiCallUsage"("tenantId", "period");

-- CreateIndex
-- Soma GLOBAL do mês por tipo de chamada — a leitura do painel da Zyma, que roda
-- cross-tenant (papel `zyma_admin`, BYPASSRLS) e por isso não pode se apoiar no
-- índice de cima, cuja primeira coluna é o tenant.
CREATE INDEX "AiCallUsage_period_kind_idx" ON "AiCallUsage"("period", "kind");

-- CreateIndex
CREATE INDEX "AiCallUsage_createdAt_idx" ON "AiCallUsage"("createdAt");

-- CreateIndex
CREATE INDEX "AiModelPrice_provider_model_effectiveFrom_idx" ON "AiModelPrice"("provider", "model", "effectiveFrom");

-- CreateIndex
CREATE UNIQUE INDEX "AiModelPrice_provider_model_effectiveFrom_key" ON "AiModelPrice"("provider", "model", "effectiveFrom");

-- ============================================================================
-- RLS de AiCallUsage
-- ============================================================================
--
-- Regra da casa (README do @repo/db e 00-LEIA-PRIMEIRO): tabela nova com
-- `tenantId` nasce com policy na MESMA migration. A migration original
-- (20260721000000_security_rls) já está APLICADA e migration aplicada não se
-- edita — então a policy vem aqui, idêntica em forma e motivo.
--
-- Os GRANTs para `zyma_app` não se repetem: o ALTER DEFAULT PRIVILEGES da
-- migration 20260721000001 já cobre toda tabela criada depois dela. Para
-- `AiCallUsage` isso é o que se quer (o runtime GRAVA o próprio consumo);
-- para `AiModelPrice` é justamente o que a migration seguinte desfaz.
--
-- Fail-closed: sem `app.current_tenant` setado, `current_setting(..., true)`
-- devolve NULL e NENHUMA linha casa — consulta sem contexto de tenant volta
-- VAZIA, nunca vaza a tabela. FORCE é obrigatório: o owner ignora RLS por
-- padrão, e as migrations rodam como owner.
--
-- ⚠️ `tenantId` NULÁVEL E A POLICY: `NULL = 'clinica-x'` é NULL, nunca TRUE —
-- então linha de `tenantId` NULO (chamada que não é de clínica) é INVISÍVEL a
-- toda sessão sob RLS, e o WITH CHECK também a recusa. É o comportamento
-- desejado e declarado na D110: quem escreve e soma essas linhas é o
-- `apps/admin`, com papel de BYPASSRLS (`zyma_admin` em produção,
-- `neondb_owner` em dev). Mesmo desenho do `CompanyLedgerEntry` — o runtime da
-- clínica não tem nada que ver com o total da empresa.
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  t text;
  novas text[] := ARRAY['AiCallUsage'];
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
-- AiModelPrice NÃO tem RLS, de propósito: é preço que a ZYMA paga ao provedor,
-- dado da EMPRESA sem `tenantId` (D111) — mesma família de `PlanPricing`,
-- `CompanyCostRule` e `CompanyLedgerEntry`. Todo mundo lê os mesmos valores;
-- ninguém do app escreve (o muro é o GRANT, na migration seguinte).
-- ----------------------------------------------------------------------------
