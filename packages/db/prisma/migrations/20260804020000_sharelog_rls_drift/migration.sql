-- Codifica o DRIFT de RLS do ShareAccessLog (B46).
--
-- ─────────────────────────────────────────────────────────────────────────
-- POR QUE ESTA MIGRATION EXISTE
--
-- O banco tinha uma policy `tenant_isolation` no `ShareAccessLog` que NENHUMA
-- migration do repo criava — descoberto no B41, provado por execução (erro
-- 42501 ao gravar sem contexto de tenant). Era drift A FAVOR: a proteção
-- existia no banco atual, mas não no histórico versionado. O perigo é
-- silencioso — no dia em que produção for reconstruída de dev a partir das
-- migrations, o banco novo nasceria SEM esta policy, o `withTenant` seguiria
-- funcionando e a rede embaixo dele sumiria sem dar sintoma. O Prisma não pega
-- essa classe: `migrate diff` modela tabela/coluna, não policy de RLS.
--
-- Auditoria completa de `pg_policies` × migrations (B46, 04/08/2026): este era
-- o ÚNICO drift. Nenhuma policy que uma migration cria está ausente do banco
-- (nada foi removido na mão), nenhuma tabela tem RLS ligada sem policy, e todas
-- as tabelas com RLS têm FORCE. StripeEvent/WhatsAppThreadIndex/WhatsAppEvent
-- seguem SEM RLS de propósito (webhook anônimo, só id opaco).
--
-- CORREÇÃO DE COMENTÁRIO: a migration `20260803000000_suporte` (bloco do
-- SupportMessage) afirma entre parênteses que "a única outra tabela-filha sem
-- tenantId é ShareAccessLog, que não tem RLS nenhuma". Isso está SUPERADO por
-- esta migration — o ShareAccessLog tem, sim, RLS (herdada do PatientShareLink,
-- mesmo padrão do SupportMessage). Aquele arquivo não é editado porque migration
-- aplicada não se mexe (mudaria o checksum); a correção fica aqui.
--
-- IDEMPOTÊNCIA: `DROP POLICY IF EXISTS` + `CREATE POLICY`. Neste banco (onde a
-- policy já existe) recria idêntica — no-op de comportamento; num banco novo,
-- cria do zero. Os dois terminam iguais. `ENABLE`/`FORCE` também são
-- idempotentes. Prisma envolve a migration numa transação e a troca
-- DROP→CREATE é atômica: nenhuma sessão concorrente vê a tabela com RLS ligada
-- e sem policy (veria a policy antiga até o commit, depois a nova, idêntica).
--
-- ROLLBACK: `DROP POLICY IF EXISTS tenant_isolation ON "ShareAccessLog";`
-- (voltaria ao estado de drift — não recomendado; a policy é a proteção).
--
-- ESCOPO HERDADO: espelha o do PatientShareLink (o pai), com EXISTS sobre ele —
-- mesmo desenho do SupportMessage. Log visível é log de link visível. O
-- predicado repete `current_setting` em vez de confiar só no RLS aninhado do
-- pai. WITH CHECK usa o MESMO predicado: gravar log de link de outra clínica é
-- rejeitado. GRANTs de `zyma_app` já cobertos pelo ALTER DEFAULT PRIVILEGES de
-- 20260721000001_app_role_grants.
-- ─────────────────────────────────────────────────────────────────────────
ALTER TABLE "ShareAccessLog" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ShareAccessLog" FORCE  ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenant_isolation ON "ShareAccessLog";
CREATE POLICY tenant_isolation ON "ShareAccessLog"
  USING (
    EXISTS (
      SELECT 1
      FROM "PatientShareLink" s
      WHERE s."id" = "ShareAccessLog"."shareLinkId"
        AND s."tenantId" = current_setting('app.current_tenant', true)
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM "PatientShareLink" s
      WHERE s."id" = "ShareAccessLog"."shareLinkId"
        AND s."tenantId" = current_setting('app.current_tenant', true)
    )
  );
