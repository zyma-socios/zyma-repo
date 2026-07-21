-- CreateTable
CREATE TABLE "PlanEntitlement" (
    "id" TEXT NOT NULL,
    "plan" "Plan" NOT NULL,
    "key" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PlanEntitlement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TenantEntitlementOverride" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "reason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TenantEntitlementOverride_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PlanEntitlement_plan_key_key" ON "PlanEntitlement"("plan", "key");

-- CreateIndex
CREATE INDEX "TenantEntitlementOverride_tenantId_idx" ON "TenantEntitlementOverride"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "TenantEntitlementOverride_tenantId_key_key" ON "TenantEntitlementOverride"("tenantId", "key");

-- ============================================================================
-- Entitlements: RLS, GRANTS e SEED (Épico 21, Bloco 2)
-- ============================================================================
--
-- Entitlement é FRONTEIRA DE COBRANÇA. A regra do épico é explícita: a tabela
-- não é escrita pelo tenant, e nenhuma server action do app pode alterá-la.
-- Isso não pode ser só convenção no código — se ficasse assim, um furo de IDOR
-- numa action viraria upgrade grátis. A trava é no BANCO, por grant.
--
-- `ALTER DEFAULT PRIVILEGES` da migration 20260721000001 já concedeu
-- SELECT/INSERT/UPDATE/DELETE ao zyma_app em toda tabela nova. Aqui a escrita
-- é retirada de volta, nas duas.
-- ----------------------------------------------------------------------------

REVOKE INSERT, UPDATE, DELETE ON "PlanEntitlement" FROM zyma_app;
REVOKE INSERT, UPDATE, DELETE ON "TenantEntitlementOverride" FROM zyma_app;

-- Leitura o app precisa: é ela que resolve o que a clínica pode.
GRANT SELECT ON "PlanEntitlement" TO zyma_app;
GRANT SELECT ON "TenantEntitlementOverride" TO zyma_app;

-- RLS na tabela de exceções: mesma política fail-closed das demais (sem
-- `app.current_tenant` setado, current_setting devolve NULL e a query casa
-- ZERO linhas). Só SELECT — não existe policy de escrita porque não existe
-- escrita pelo app.
--
-- FORCE porque o owner ignora RLS por padrão, e no setup do Neon o owner é
-- quem cria as tabelas (mesmo gotcha documentado em 20260721000000).
ALTER TABLE "TenantEntitlementOverride" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "TenantEntitlementOverride" FORCE  ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenant_isolation ON "TenantEntitlementOverride";
CREATE POLICY tenant_isolation ON "TenantEntitlementOverride"
  FOR SELECT
  USING ("tenantId" = current_setting('app.current_tenant', true));

-- PlanEntitlement NÃO tem RLS de propósito: é catálogo comercial global, sem
-- tenantId. Todo mundo lê os mesmos valores (é o que a tabela de preços do
-- site publica); ninguém do app escreve.

-- ----------------------------------------------------------------------------
-- SEED: exatamente os limites de hoje (PLANS em @repo/contracts).
--
-- A migração é ESTRUTURAL, não comercial: nada muda de comportamento no dia 1.
-- `packages/contracts/src/entitlements.test.ts` prova que estes números batem
-- com PLANS, e roda no CI — se alguém mexer num sem mexer no outro, quebra.
--
-- Roda como OWNER (migrations usam DIRECT_URL), que é justamente quem tem
-- INSERT aqui. O app não conseguiria rodar este bloco, e é assim que deve ser.
-- ----------------------------------------------------------------------------

INSERT INTO "PlanEntitlement" ("id", "plan", "key", "value", "updatedAt")
VALUES
  (gen_random_uuid()::text, 'SOLO',    'included_doctors',      '1',           now()),
  (gen_random_uuid()::text, 'SOLO',    'max_doctors',           '1',           now()),
  (gen_random_uuid()::text, 'SOLO',    'extra_doctor_cents',    'null',        now()),
  (gen_random_uuid()::text, 'SOLO',    'free_secretaries',      '1',           now()),
  (gen_random_uuid()::text, 'SOLO',    'ai_consults_per_month', '50',          now()),

  (gen_random_uuid()::text, 'CLINICA', 'included_doctors',      '3',           now()),
  (gen_random_uuid()::text, 'CLINICA', 'max_doctors',           '10',          now()),
  (gen_random_uuid()::text, 'CLINICA', 'extra_doctor_cents',    '12900',       now()),
  (gen_random_uuid()::text, 'CLINICA', 'free_secretaries',      '"unlimited"', now()),
  (gen_random_uuid()::text, 'CLINICA', 'ai_consults_per_month', '200',         now()),

  (gen_random_uuid()::text, 'PRO',     'included_doctors',      '6',           now()),
  (gen_random_uuid()::text, 'PRO',     'max_doctors',           '"unlimited"', now()),
  (gen_random_uuid()::text, 'PRO',     'extra_doctor_cents',    '11900',       now()),
  (gen_random_uuid()::text, 'PRO',     'free_secretaries',      '"unlimited"', now()),
  (gen_random_uuid()::text, 'PRO',     'ai_consults_per_month', '"unlimited"', now())
ON CONFLICT ("plan", "key") DO NOTHING;
