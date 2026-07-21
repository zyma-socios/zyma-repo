-- ============================================================================
-- Row-Level Security (RLS) — isolamento multi-tenant garantido pelo banco.
-- ============================================================================
--
-- ISTO É UMA MIGRATION (Épico 15). Antes era um passo manual (`pnpm db:rls`)
-- que alguém precisava lembrar de rodar depois de cada `db push` — foi assim
-- que a `/agenda` quebrou e que duas policies do CalendarFeed passaram a
-- existir só no banco, sem estar no repo. Agora roda sozinho no
-- `prisma migrate deploy`, na ordem, depois da criação das tabelas.
--
-- Idempotente de propósito (ENABLE/FORCE são no-op quando já aplicados e as
-- policies são recriadas com DROP ... IF EXISTS), então re-rodar é seguro.
-- O script `db:rls` continua existindo e aponta para ESTE arquivo — uma cópia
-- só, sem risco de divergir.
--
-- GOTCHA CRÍTICO: o OWNER da tabela ignora RLS por padrão. Como o Prisma cria
-- as tabelas com o mesmo papel que o app usa para conectar (setup single-role
-- do Neon), apenas ENABLE não protege. Por isso usamos FORCE ROW LEVEL SECURITY.
-- (Defesa em profundidade adicional: rodar o app com um papel não-owner,
--  NOSUPERUSER e NOBYPASSRLS — ver prisma/sql/provision-app-role.sql.)
--
-- Política fail-closed: current_setting('app.current_tenant', true) retorna NULL
-- quando a variável não foi setada, então uma query sem contexto de tenant casa
-- ZERO linhas (em vez de vazar tudo). O tenantId é text/cuid → sem cast.
-- ----------------------------------------------------------------------------

DO $$
DECLARE
  t text;
  tenant_tables text[] := ARRAY[
    'Patient',
    'PatientStage',
    'UserLink',
    'Notification',
    'ConsultationSession',
    'ProntuarioTemplate',
    'Document',
    'Appointment',
    'ProntuarioDraft',
    'ProntuarioEntry',
    'AuditLog',
    'Consent',
    'Subscription',
    'UsageCounter',
    'SignatureSession',
    'ClinicPricing',
    'AppointmentPayment',
    'FinanceAccount',
    'FinanceCategory',
    'FinanceTransaction',
    'PayoutRule'
  ];
BEGIN
  FOREACH t IN ARRAY tenant_tables LOOP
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
-- CalendarFeed — caso especial (Épico 14, Bloco 0).
--
-- A tabela tem tenantId como as demais, MAS também é lida sem sessão pela rota
-- do feed ICS (GET /api/calendar/{token}), que não tem tenant para setar. Por
-- isso ela ganha DUAS políticas em vez de uma:
--
--   tenant_isolation   → operações da clínica (withTenant), igual às outras;
--   public_token_lookup → SELECT de UMA linha, a do token em app.feed_token
--                         (setado por withFeedToken). Não vaza a tabela: sem o
--                         guc, current_setting devolve NULL e nada casa.
--
-- Estas políticas existiam no banco mas NÃO no repo — o app usava o client base
-- (sem guc nenhum) e a Agenda quebrava no calendarFeed.upsert. Ficam versionadas
-- aqui para o estado do banco ser reproduzível.
-- ----------------------------------------------------------------------------
ALTER TABLE "CalendarFeed" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "CalendarFeed" FORCE  ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenant_isolation ON "CalendarFeed";
CREATE POLICY tenant_isolation ON "CalendarFeed"
  USING ("tenantId" = current_setting('app.current_tenant', true))
  WITH CHECK ("tenantId" = current_setting('app.current_tenant', true));

DROP POLICY IF EXISTS public_token_lookup ON "CalendarFeed";
CREATE POLICY public_token_lookup ON "CalendarFeed"
  FOR SELECT
  USING (token = current_setting('app.feed_token', true));
