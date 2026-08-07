-- ============================================================================
-- Papel do ADMIN (apps/admin) — provisionamento manual. ARTEFATO DE PRODUÇÃO.
-- ============================================================================
--
-- ⚠️ NÃO É MIGRATION E NÃO É APLICADO AGORA. Em dev local o Admin conecta como
-- `neondb_owner` (que tem rolbypassrls=true) — decisão do founder, D5. Este
-- arquivo (+ prisma/sql/grant-admin-write.sql) existe para, ANTES de expor o
-- Admin a produção, TROCAR o owner por uma role escopada de menor privilégio
-- (least-privilege). Espelha prisma/sql/provision-app-role.sql.
--
-- Rodar UMA vez por banco, como owner/admin (via DIRECT_URL). Depois disto, os
-- GRANTs são responsabilidade de prisma/sql/grant-admin-write.sql. Este passo é
-- manual porque define uma SENHA, e senha não vai para o git.
--
-- ── POR QUE BYPASSRLS (ao contrário de zyma_app, que é NOBYPASSRLS) ──────────
-- O Admin lê ATRAVÉS de todos os tenants, fora do RLS por natureza (D5). Tabelas
-- que ele precisa ler têm FORCE ROW LEVEL SECURITY (Subscription, UsageCounter,
-- TenantEntitlementOverride) — sem BYPASSRLS a role veria ZERO linha, porque o
-- Admin não seta `app.current_tenant`. O que contém o raio de impacto do
-- BYPASSRLS NÃO é o RLS (que ele ignora), e sim:
--   1. o GRANT escopado (grant-admin-write.sql concede SELECT só no allowlist de
--      negócio — sem SELECT em Patient/ProntuarioEntry/… o banco NEGA a leitura
--      clínica mesmo que o código tente: segunda parede atrás do guard G1);
--   2. o módulo único business-data-access.ts + o guard check-admin-access.mjs;
--   3. a auditoria (AdminAuditLog) de toda leitura.
-- ----------------------------------------------------------------------------

-- 1) Cria o papel se faltar (já com LOGIN, senha e BYPASSRLS) ou reforça flags.
DO $$
DECLARE
  -- ⚠️ TROQUE AQUI, e só aqui. Senha NÃO vai para o git: reverta para
  -- 'CHANGE_ME' depois de rodar.
  senha text := 'CHANGE_ME';
BEGIN
  -- Mesma regra do provision-app-role: as flags só no CREATE. O BYPASSRLS é
  -- concedível porque o owner do Neon o possui e é membro de neon_superuser
  -- (no PG 17 quem tem CREATEROLE concede os atributos que tem, menos
  -- SUPERUSER).
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'zyma_admin') THEN
    EXECUTE format(
      'CREATE ROLE zyma_admin LOGIN PASSWORD %L NOSUPERUSER BYPASSRLS NOCREATEDB NOCREATEROLE', senha);
  ELSE
    -- Só o que o owner pode mexer: LOGIN e senha.
    EXECUTE format('ALTER ROLE zyma_admin LOGIN PASSWORD %L', senha);
  END IF;
END
$$;

GRANT CONNECT ON DATABASE neondb TO zyma_admin;

-- 2) Rotação de senha, quando precisar:
--      ALTER ROLE zyma_admin PASSWORD 'nova-senha-forte';
--
-- 3) Aplique prisma/sql/grant-admin-write.sql (os GRANTs escopados).
--
-- 4) Gere a connection string do Neon para `zyma_admin` e aponte a
--    DATABASE_URL do apps/admin/.env.local (produção) para ela — substituindo o
--    neondb_owner usado em dev. O owner fica SÓ no DIRECT_URL (migrations).
