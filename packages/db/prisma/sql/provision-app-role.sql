-- ============================================================================
-- (OPCIONAL, RECOMENDADO) Papel de aplicação dedicado — defesa em profundidade.
-- ============================================================================
--
-- Rodar UMA vez como owner/admin do banco (via DIRECT_URL). O app passa a
-- conectar como `app_user`, que NÃO é owner, NÃO é superuser e NÃO tem
-- BYPASSRLS — logo jamais ignora as políticas de RLS, mesmo que algum
-- FORCE seja esquecido em uma tabela nova.
--
-- Depois, gere uma connection string do Neon para `app_user` e use-a como
-- DATABASE_URL (pooled). Mantenha o owner apenas em DIRECT_URL (migrations).
-- ----------------------------------------------------------------------------

-- Troque a senha por uma forte / gerada.
CREATE ROLE app_user LOGIN PASSWORD 'CHANGE_ME'
  NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE;

GRANT CONNECT ON DATABASE neondb TO app_user;
GRANT USAGE ON SCHEMA public TO app_user;

GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO app_user;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO app_user;

-- Para que tabelas futuras (criadas por migrations do owner) já fiquem acessíveis:
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO app_user;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO app_user;
