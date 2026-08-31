-- ============================================================================
-- RESTAURAR as paredes do `zyma_app` — 14/08/2026
-- ============================================================================
--
-- ⚠️ POR QUE ESTE ARQUIVO EXISTE
--
-- `pnpm --filter @repo/db db:grants` NÃO é um guard de leitura, apesar do nome.
-- Ele executa a migration `20260721000001_app_role_grants`, cujo corpo é:
--
--     GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public
--       TO zyma_app;
--
-- Isto **desfaz de uma vez TODOS os `REVOKE`** que dez migrations construíram
-- desde 21/07 — inclusive o `REVOKE ALL` que o sprint 12 e o 13 escreveram na
-- mesma migration que criou as tabelas. Rodado durante a rerodada do gate 12,
-- por leitura errada do nome do script. Estado conferido depois: `zyma_app`
-- voltou a ter `arwd` em `CompanyCostRule`, `CompanyCostTier` e
-- `CompanyCashBalance`, onde tinha privilégio NENHUM.
--
-- Este arquivo é a soma dos `REVOKE` de TODAS as migrations que levantaram
-- parede, em ordem cronológica (quinze, em 20/08/2026 — ver o bloco do fim).
-- É idempotente: revogar privilégio já ausente é no-op no Postgres.
--
-- Rodar como `neondb_owner` (é ele o grantor de todas as linhas do ACL).
-- ----------------------------------------------------------------------------

-- 20260721184213_entitlements — o app LÊ direito de plano, nunca escreve.
REVOKE INSERT, UPDATE, DELETE ON "PlanEntitlement"           FROM zyma_app;
REVOKE INSERT, UPDATE, DELETE ON "TenantEntitlementOverride" FROM zyma_app;

-- 20260726120000_plan_pricing_revoke_app_write — preço é do painel (D9.5).
REVOKE INSERT, UPDATE, DELETE ON "PlanPricing" FROM zyma_app;

-- 20260806010000_announcement_revoke_app_write — aviso nasce no painel.
REVOKE INSERT, UPDATE, DELETE ON "Announcement" FROM zyma_app;

-- 20260807020000_support_reply_recipient_view — a view do destinatário.
REVOKE INSERT, UPDATE, DELETE ON support_reply_recipient FROM zyma_app;

-- 20260810000000_tenant_suspension — suspender é ato do painel.
REVOKE INSERT, UPDATE, DELETE ON "TenantSuspension" FROM zyma_app;

-- 20260811000000_subscription_event — o webhook INSERE; ninguém edita.
REVOKE UPDATE, DELETE ON "SubscriptionEvent" FROM zyma_app;

-- 20260813000000_company_ledger — o livro-caixa da Zyma. Nem SELECT.
REVOKE ALL ON "CompanyLedgerEntry" FROM zyma_app;
REVOKE ALL ON "PartnerPayout"      FROM zyma_app;

-- 20260814020000_company_cost_rule (sprint 12) — quanto a Zyma paga. Nem SELECT.
REVOKE ALL ON "CompanyCostRule" FROM zyma_app;
REVOKE ALL ON "CompanyCostTier" FROM zyma_app;

-- 20260814040000_company_cash_balance (sprint 13) — o saldo em caixa. Nem SELECT.
REVOKE ALL ON "CompanyCashBalance" FROM zyma_app;

-- ════════════════════════════════════════════════════════════════════════════
-- ⚠️ AS CINCO ABAIXO ESTAVAM FALTANDO NESTE ARQUIVO.
--
-- Descoberto ao fechar o achado S1 do gate `verificar-seguranca:full` do sprint
-- 2 da SPEC-ASSISTENTE-IA (20/08/2026), conferindo o arquivo contra o catálogo
-- real. As três primeiras são de sprints anteriores: as migrations foram
-- escritas e aplicadas, mas ninguém voltou aqui para somá-las.
--
-- Isso importa porque este arquivo NÃO é documentação — é o que se roda depois
-- de um `db:grants` acidental. Estando incompleto, ele "restaurava" e deixava
-- cinco paredes no chão, com a aparência de conserto feito. O
-- `db:check-grants`, rodado logo depois (é o passo seguinte na receita do
-- cabeçalho), pegaria — mas só se alguém chegasse até ele.
--
-- Cada linha abaixo espelha exatamente o REVOKE da migration nomeada, e todas
-- foram conferidas contra `has_table_privilege` no catálogo de dev.
-- ════════════════════════════════════════════════════════════════════════════

-- 20260815000000_tenant_charge (sprint 14) — o webhook INSERE; ninguém edita.
REVOKE UPDATE, DELETE ON "TenantCharge" FROM zyma_app;

-- 20260820120000_admin_audit_log_revoke_app_write (B376) — trilha do ADMIN.
-- O runtime da clínica não lê nem escreve aqui. Nem SELECT.
REVOKE ALL ON "AdminAuditLog" FROM zyma_app;

-- 20260820130100_ai_model_price_revoke_app_write (D111) — o preço que decide o
-- custo não pode ser editável por quem está sendo medido. SELECT fica: é ele
-- que resolve o preço vigente na hora de gravar o consumo.
REVOKE INSERT, UPDATE, DELETE ON "AiModelPrice" FROM zyma_app;

-- 20260820130200_ai_call_usage_revoke_app_update_delete (D110, achado S1) — o
-- runtime INSERE o próprio consumo; reescrever ou apagar linha não é caminho de
-- feature nenhuma. A RLS isola tenant de tenant e NÃO impede o tenant de mexer
-- na própria linha — quem impede é a ausência destes dois privilégios.
REVOKE UPDATE, DELETE ON "AiCallUsage" FROM zyma_app;

-- AiSpendAlert (SPEC-ASSISTENTE-IA sprint 7 — D130/D154, migration 20260823120000).
-- O runtime INSERE a travessia do limiar e LÊ para saber se já avisou; UPDATE e
-- DELETE abririam o oposto do que a tabela existe para dar — quem pudesse apagar
-- a linha de "já avisei" mandaria o e-mail a cada chamada de IA.
-- ⚠️ Ficou de fora deste arquivo por dois dias; achado do `evaluator` no sprint 7.
REVOKE UPDATE, DELETE ON "AiSpendAlert" FROM zyma_app;
GRANT SELECT, INSERT ON "AiSpendAlert" TO zyma_app;

-- 20260820130300_terms_acceptance_revoke_app_update_delete — evidência de
-- aceite dos Termos, append-only. Sem tenantId e sem RLS: o GRANT é a única
-- parede. O app INSERE (signup/TermsGate) e LÊ; nada mais.
REVOKE UPDATE, DELETE ON "terms_acceptance" FROM zyma_app;
