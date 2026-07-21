-- ============================================================================
-- Row-Level Security (RLS) — isolamento multi-tenant garantido pelo banco.
-- ============================================================================
--
-- Aplicar APÓS `prisma migrate` (as tabelas precisam existir):
--   pnpm --filter @repo/db db:rls
-- ou, para versionar de forma reproduzível, cole este conteúdo numa migration:
--   prisma migrate dev --create-only --name enable_rls   (e cole aqui dentro)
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
    -- Conversa de lembrete por WhatsApp: tem tenantId e conteúdo de mensagem.
    -- NOTA: 'WhatsAppThreadIndex' e 'WhatsAppEvent' ficam FORA desta lista de
    -- propósito — o webhook da Meta chega anônimo e, sob FORCE RLS, nenhuma
    -- query sem contexto de tenant retorna linha. Ambas guardam só
    -- identificadores opacos, nunca conteúdo. Mesmo racional de CalendarFeed
    -- e StripeEvent, que também estão fora.
    'WhatsAppThread'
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
