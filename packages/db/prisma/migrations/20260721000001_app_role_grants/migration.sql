-- ============================================================================
-- Papel de aplicação: grants + DEFAULT PRIVILEGES (Épico 15, Bloco 2.4/2.5)
-- ============================================================================
--
-- O runtime conecta como `zyma_app` (DATABASE_URL). O repo dizia `app_user`,
-- que nunca existiu no banco — drift corrigido aqui: o runtime vence.
--
-- Por que isto é uma migration e não um passo manual: sem os GRANTs, uma tabela
-- nova nasce inacessível para o app. Foi exatamente essa classe de bug que
-- quebrou a /agenda. O `ALTER DEFAULT PRIVILEGES` no fim garante que TODA
-- tabela criada depois deste ponto (por migrations futuras, rodadas pelo owner)
-- já nasça com os grants — sem depender de ninguém lembrar.
--
-- A SENHA fica FORA do git de propósito: criar o papel com LOGIN + senha é o
-- único passo de provisionamento manual, documentado em
-- prisma/sql/provision-app-role.sql e no README. Aqui o papel é criado sem
-- LOGIN quando ausente (para um banco descartável/CI conseguir aplicar os
-- grants), e o provisionamento real só adiciona LOGIN + senha.
-- ----------------------------------------------------------------------------

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'zyma_app') THEN
    -- NOSUPERUSER + NOBYPASSRLS: o papel do app jamais ignora as policies.
    CREATE ROLE zyma_app NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE;
  END IF;
END
$$;

-- Invariante de segurança VERIFICADO, não presumido (P0 de 13/07, que até aqui
-- valia por confiança). Não dá para CORRIGIR daqui — mudar SUPERUSER/BYPASSRLS
-- exige superuser, e o owner do Neon não é. Então a migration FALHA ALTO se o
-- papel do app puder ignorar o RLS: melhor quebrar o deploy do que subir um app
-- que enxerga todos os tenants.
DO $$
DECLARE
  r record;
BEGIN
  SELECT rolsuper, rolbypassrls INTO r FROM pg_roles WHERE rolname = 'zyma_app';
  IF r.rolsuper OR r.rolbypassrls THEN
    RAISE EXCEPTION
      'zyma_app tem SUPERUSER ou BYPASSRLS: o app ignoraria o RLS. Corrija com um papel superuser antes de seguir.';
  END IF;
END
$$;

GRANT USAGE ON SCHEMA public TO zyma_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO zyma_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO zyma_app;

-- Tabelas/sequences criadas DEPOIS daqui já nascem acessíveis ao app.
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO zyma_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO zyma_app;
