-- ============================================================================
-- Papel de aplicação — ÚNICO passo manual de provisionamento.
-- ============================================================================
--
-- Rodar UMA vez por banco, como owner/admin (via DIRECT_URL). Depois disso,
-- GRANTs e DEFAULT PRIVILEGES são responsabilidade da migration
-- `20260721000001_app_role_grants` — não repita nada aqui.
--
-- Por que este passo continua manual: ele define uma SENHA, e senha não vai
-- para o git. A migration cria o papel sem LOGIN quando ele falta (para CI e
-- banco descartável conseguirem aplicar os grants); aqui damos LOGIN + senha
-- real, para o runtime conseguir conectar.
--
-- ATENÇÃO AO NOME (corrigido no Épico 15): o papel é `zyma_app`, que é o que o
-- DATABASE_URL realmente usa. Até 21/07/2026 este arquivo dizia `app_user` — um
-- papel que nunca existiu no banco. O repo descrevia uma realidade falsa.
--
-- NOSUPERUSER + NOBYPASSRLS é o P0 de segurança de 13/07: o app JAMAIS ignora
-- as policies de RLS, nem que alguém esqueça um FORCE numa tabela nova.
-- ----------------------------------------------------------------------------

-- 1) Cria o papel se faltar (já com LOGIN e senha) ou só reforça as flags.
DO $
DECLARE
  -- ⚠️ TROQUE AQUI, e só aqui. Senha NÃO vai para o git: reverta para
  -- 'CHANGE_ME' depois de rodar.
  senha text := 'CHANGE_ME';
BEGIN
  -- NOSUPERUSER/NOBYPASSRLS só no CREATE: mudar o atributo SUPERUSER de um
  -- papel que já existe exige superuser, e o owner do Neon não é. Quando o
  -- papel já veio da migration 20260721000001 (sem LOGIN), as flags já estão
  -- certas — o que falta é só LOGIN + senha.
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'zyma_app') THEN
    EXECUTE format(
      'CREATE ROLE zyma_app LOGIN PASSWORD %L NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE', senha);
  ELSE
    -- Só o que o owner pode mexer: LOGIN e senha.
    EXECUTE format('ALTER ROLE zyma_app LOGIN PASSWORD %L', senha);
  END IF;
END
$;

GRANT CONNECT ON DATABASE neondb TO zyma_app;

-- 2) Rotação de senha, quando precisar:
--      ALTER ROLE zyma_app PASSWORD 'nova-senha-forte';
--
-- 3) Gere a connection string do Neon para `zyma_app` e use-a como
--    DATABASE_URL (pooled). O owner fica SÓ no DIRECT_URL (migrations).
