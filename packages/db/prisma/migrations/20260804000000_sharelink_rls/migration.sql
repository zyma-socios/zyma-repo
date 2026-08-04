-- ============================================================================
-- RLS do PatientShareLink — fecha o furo estrutural do B41.
-- ============================================================================
--
-- PatientShareLink era a ÚNICA tabela com `tenantId` FORA da RLS. O isolamento
-- vivia só no código de `apps/web/lib/actions/share.ts` (o portal `/p/[token]`
-- resolve o link sem sessão, então RLS por tenant cegaria o lookup anônimo).
-- Correto hoje, mas sem rede: uma regressão em `share.ts` vazaria cross-tenant.
--
-- A solução espelha EXATAMENTE o caso especial do CalendarFeed (ver
-- 20260721000000_security_rls, bloco do CalendarFeed): a tabela ganha DUAS
-- políticas em vez de uma —
--
--   tenant_isolation    → operações da clínica (create/revoke via withTenant),
--                         igual às demais tabelas de tenant;
--   public_token_lookup → SELECT de UMA linha, a do hash em app.share_token
--                         (setado por withShareToken). Não vaza a tabela: sem o
--                         guc, current_setting devolve NULL e nada casa.
--
-- Como as duas policies são permissivas, no SELECT o Postgres as combina por OR:
-- a linha aparece se casar o tenant atual OU o token — exatamente o que o portal
-- precisa (sem tenant, só o token). INSERT/UPDATE/DELETE ficam só sob
-- tenant_isolation (public_token_lookup é FOR SELECT), então create/revoke
-- continuam presos ao tenant.
--
-- Fail-closed: sem NENHUM contexto (nem app.current_tenant nem app.share_token),
-- as duas comparações batem com NULL e a query volta VAZIA — o backstop do B41.
--
-- FORCE é obrigatório: o owner ignora RLS por padrão e o Prisma cria a tabela
-- com o mesmo papel que o app usa para conectar (setup single-role do Neon).
-- Os GRANTs para `zyma_app` já vêm do ALTER DEFAULT PRIVILEGES da migration
-- 20260721000001 — não se repetem aqui.
--
-- Migration ADITIVA: só ENABLE/FORCE/CREATE POLICY, nada de DROP de tabela nem
-- ALTER destrutivo. ShareAccessLog (tabela-filha, sem tenantId, FK
-- shareLinkId → PatientShareLink.id) fica de FORA de propósito: não é escopo do
-- B41 e as checagens de FK do Postgres bypassam RLS por padrão, então o INSERT
-- no log continua funcionando com o pai sob FORCE RLS.
--
-- Rollback (devolve exatamente o estado anterior — a tabela volta a ficar SEM
-- RLS, como estava antes do B41):
--
--   DROP POLICY IF EXISTS public_token_lookup ON "PatientShareLink";
--   DROP POLICY IF EXISTS tenant_isolation    ON "PatientShareLink";
--   ALTER TABLE "PatientShareLink" NO FORCE ROW LEVEL SECURITY;
--   ALTER TABLE "PatientShareLink" DISABLE   ROW LEVEL SECURITY;
--
-- Idempotente (ENABLE/FORCE são no-op quando já aplicados; as policies são
-- recriadas com DROP ... IF EXISTS), então re-rodar é seguro.
-- ----------------------------------------------------------------------------
ALTER TABLE "PatientShareLink" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "PatientShareLink" FORCE  ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenant_isolation ON "PatientShareLink";
CREATE POLICY tenant_isolation ON "PatientShareLink"
  USING ("tenantId" = current_setting('app.current_tenant', true))
  WITH CHECK ("tenantId" = current_setting('app.current_tenant', true));

DROP POLICY IF EXISTS public_token_lookup ON "PatientShareLink";
CREATE POLICY public_token_lookup ON "PatientShareLink"
  FOR SELECT
  USING ("tokenHash" = current_setting('app.share_token', true));
