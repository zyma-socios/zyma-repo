-- Conversa do assistente (SPEC-ASSISTENTE-IA Sprint 4, feature 4.1 — D112/D115).
--
-- Migration ADITIVA: só CREATE e INSERT, sem DROP nem ALTER destrutivo. Nenhuma
-- tabela existente é alterada. O rollback é:
--
--   DELETE FROM "PlanEntitlement" WHERE "key" = 'ai_assistant_messages_per_month';
--   DROP TABLE IF EXISTS "AssistantMessage";
--   DROP TABLE IF EXISTS "AssistantThread";
--
-- Nessa ordem, por causa da FK (a mensagem aponta para a thread). Índices e
-- policies caem junto com as tabelas.
--
-- ⚠️ SQL GERADO PELA FORMA OFFLINE do AGENTS.md, sem conectar em banco nenhum:
--
--   prisma migrate diff \
--     --from-schema-datamodel <cópia do schema ANTES desta feature>.prisma \
--     --to-schema-datamodel prisma/schema.prisma --script
--
-- NUNCA com `--shadow-database-url`: foi assim que o banco deste projeto foi
-- APAGADO em 06/08/2026. O hook `.claude/hooks/bloqueia-reset-de-banco.mjs`
-- barra a flag, e o motivo inteiro está no AGENTS.md.
--
-- ⚠️ NÃO HÁ REVOKE NESTA MIGRATION, e isso é decisão e não esquecimento. As duas
-- tabelas nascem graváveis pelo `zyma_app` (pelo `ALTER DEFAULT PRIVILEGES` da
-- 20260721000001), e é exatamente o que se quer: quem grava conversa é o
-- RUNTIME da clínica, a cada mensagem. Compare com `AiModelPrice`, que nasceu
-- gravável e teve o muro levantado na migration seguinte — lá o app não tinha
-- caminho legítimo de escrita, aqui ele é o único que escreve. Consequência
-- prática: nenhuma das duas entra em `scripts/tabelas-so-leitura.mts`.

-- CreateTable
CREATE TABLE "AssistantThread" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AssistantThread_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AssistantMessage" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "threadId" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "incomplete" BOOLEAN NOT NULL DEFAULT false,
    "toolSteps" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AssistantMessage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AssistantThread_tenantId_userId_updatedAt_idx" ON "AssistantThread"("tenantId", "userId", "updatedAt");

-- CreateIndex
CREATE INDEX "AssistantThread_tenantId_createdAt_idx" ON "AssistantThread"("tenantId", "createdAt");

-- CreateIndex
CREATE INDEX "AssistantMessage_tenantId_threadId_createdAt_idx" ON "AssistantMessage"("tenantId", "threadId", "createdAt");

-- CreateIndex
CREATE INDEX "AssistantMessage_tenantId_createdAt_idx" ON "AssistantMessage"("tenantId", "createdAt");

-- AddForeignKey
ALTER TABLE "AssistantMessage" ADD CONSTRAINT "AssistantMessage_threadId_fkey" FOREIGN KEY ("threadId") REFERENCES "AssistantThread"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ============================================================================
-- RLS das duas tabelas
-- ============================================================================
--
-- Regra da casa (README do @repo/db e 00-LEIA-PRIMEIRO): tabela nova com
-- `tenantId` nasce com policy na MESMA migration. A 20260721000000_security_rls
-- já está APLICADA e migration aplicada não se edita — então a policy vem aqui,
-- idêntica em forma e motivo.
--
-- Fail-closed: sem `app.current_tenant` setado, `current_setting(..., true)`
-- devolve NULL e NENHUMA linha casa — consulta sem contexto de tenant volta
-- VAZIA, nunca vaza a tabela. FORCE é obrigatório: o owner ignora RLS por
-- padrão, e as migrations rodam como owner.
--
-- ⚠️ `AssistantMessage` tem `tenantId` PRÓPRIO em vez de depender da thread por
-- FK, e isso é de propósito: RLS não atravessa junção sozinha. Uma policy que
-- dissesse "a mensagem é do tenant da thread dela" precisaria de subconsulta na
-- própria policy — mais cara em toda leitura e, pior, dependente de a thread
-- estar visível. Com a coluna própria, a mensagem se defende sozinha, e o
-- isolamento não depende da ordem em que o Postgres resolve o plano.
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  t text;
  novas text[] := ARRAY['AssistantThread', 'AssistantMessage'];
BEGIN
  FOREACH t IN ARRAY novas LOOP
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

-- ============================================================================
-- SEED da franquia do assistente por plano (D112)
-- ============================================================================
--
-- SOLO 150 · CLÍNICA 500 · PRO 1500. Os números saem de `PLANS`
-- (`aiAssistantMessagesPerMonth` em @repo/contracts/billing) e
-- `entitlements.test.ts` prova que batem — se alguém mexer num sem mexer no
-- outro, o CI quebra.
--
-- ☠️ POR QUE SEMEAR, se o fallback do catálogo já devolveria os mesmos números:
-- porque `source` MUDA. Sem linha em `PlanEntitlement`, `resolveEntitlements`
-- devolve 500 com `source: 'fallback'`, e o painel de `/planos` mostra o selo
-- "padrão" — que faz o operador achar que a edição dele não salvou. Com a linha,
-- devolve 500 com `source: 'plan'` e o campo aparece editável de verdade. O
-- VALOR é o mesmo nos dois casos, e é justamente por isso que o teste do
-- AC-4.1.3 tem de olhar o `source`: um teste que só confere o número passa com
-- o defeito dentro.
--
-- ⚠️ NENHUM PLANO É '"unlimited"' AQUI, inclusive o Pro (D113). Este é o único
-- gasto de IA do produto que não está atrelado a ato clínico: consulta gasta
-- porque alguém foi atendido, o assistente gasta porque alguém está curioso.
--
-- ⚠️ SEED RODA EM DEV E NÃO CHEGA EM PRODUÇÃO SOZINHO — são DOIS bancos Neon
-- desde 07/08/2026. O `migrate:prod` é passo MANUAL e faz parte do fechamento
-- DESTE sprint (AC-4.1.6), registrado no relatório do gate.
--
-- Roda como OWNER (migrations usam DIRECT_URL), que é quem tem INSERT aqui — o
-- app tem escrita revogada em `PlanEntitlement` e não conseguiria rodar isto.
-- ----------------------------------------------------------------------------

INSERT INTO "PlanEntitlement" ("id", "plan", "key", "value", "updatedAt")
VALUES
  (gen_random_uuid()::text, 'SOLO',    'ai_assistant_messages_per_month', '150',  now()),
  (gen_random_uuid()::text, 'CLINICA', 'ai_assistant_messages_per_month', '500',  now()),
  (gen_random_uuid()::text, 'PRO',     'ai_assistant_messages_per_month', '1500', now())
ON CONFLICT ("plan", "key") DO NOTHING;
