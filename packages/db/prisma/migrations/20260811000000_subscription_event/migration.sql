-- ============================================================================
-- SubscriptionEvent — o que a ASSINATURA fez, do lado do Stripe (Sprint 10).
-- ============================================================================
--
-- SQL escrito à MÃO. O `migrate diff` recusa rodar com a URL desta conexão
-- (Accelerate), e a alternativa — apontar um shadow database — é proibida por
-- hook desde 07/08/2026, depois de o banco ter sido apagado exatamente assim.
-- Tabela nova com enum é o caso mais simples de escrever à mão, e o schema em
-- `schema.prisma` é a referência linha a linha.
--
-- ── POR QUE ESTA TABELA PRECISOU EXISTIR ──
--
-- A pergunta era "quando esta clínica comprou um assento?", e não tinha resposta.
-- `Subscription.quantity` é um NÚMERO sobrescrito pelo webhook a cada evento: diz
-- quantos assentos existem agora e apaga quantos existiam antes. `StripeEvent`
-- guarda só `{id, type, processedAt}` — serve à idempotência, não à memória. E a
-- `AuditLog` do tenant, que registra `subscription.updated`, é da CLÍNICA: o
-- painel não tem `GRANT SELECT` nela, de propósito.
--
-- ⚠️ ESTA TABELA NÃO RECONSTRÓI O PASSADO. Vale do dia em que for aplicada.
-- ----------------------------------------------------------------------------

-- CreateEnum
CREATE TYPE "SubscriptionEventKind" AS ENUM ('ASSINATURA_CRIADA', 'ASSENTOS_ALTERADOS', 'PLANO_ALTERADO', 'STATUS_ALTERADO', 'CANCELAMENTO_AGENDADO', 'CANCELAMENTO_DESFEITO', 'RENOVACAO');

-- CreateTable
CREATE TABLE "SubscriptionEvent" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "kind" "SubscriptionEventKind" NOT NULL,
    "fromQuantity" INTEGER,
    "toQuantity" INTEGER,
    "fromPlan" "Plan",
    "toPlan" "Plan",
    "fromStatus" TEXT,
    "toStatus" TEXT,
    "stripeEventId" TEXT,
    "stripeEventType" TEXT,
    "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SubscriptionEvent_pkey" PRIMARY KEY ("id")
);

-- ----------------------------------------------------------------------------
-- O índice é COMPOSTO, e não só por `tenantId`.
--
-- A única leitura que existe é "os eventos desta clínica, do mais recente para o
-- mais antigo, com janela". Índice só em `tenantId` obrigaria a ordenar em
-- memória toda vez — que é exatamente o teto silencioso que a DIV9 registra na
-- reconciliação de cupons, e que este sprint decidiu não repetir.
-- ----------------------------------------------------------------------------
CREATE INDEX "SubscriptionEvent_tenantId_occurredAt_idx" ON "SubscriptionEvent"("tenantId", "occurredAt");

-- ----------------------------------------------------------------------------
-- RLS — isolamento por tenant, fail-closed.
--
-- Sem `app.current_tenant` setado, `current_setting(..., true)` devolve NULL e a
-- comparação nunca casa: nenhuma linha. Mesma forma da `20260810000000`.
--
-- FORCE porque o dono da tabela também precisa ser barrado — sem ele, o owner
-- ignora a policy e a garantia vale só para quem não é dono.
--
-- ⚠️ Quem ESCREVE aqui é o webhook do `apps/web`, e ele já roda dentro de
-- `withTenant(tenantId, …)` — o contexto está setado antes do INSERT. Se alguém
-- mover a escrita para fora daquele wrapper, a policy recusa a linha em vez de
-- gravar sem tenant, que é o comportamento desejado.
-- ----------------------------------------------------------------------------
ALTER TABLE "SubscriptionEvent" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "SubscriptionEvent" FORCE  ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON "SubscriptionEvent"
  USING ("tenantId" = current_setting('app.current_tenant', true))
  WITH CHECK ("tenantId" = current_setting('app.current_tenant', true));

-- ----------------------------------------------------------------------------
-- O `zyma_app` ESCREVE aqui — e esta é a diferença para a TenantSuspension.
--
-- `20260721000001_app_role_grants` tem um `ALTER DEFAULT PRIVILEGES` que concede
-- SELECT/INSERT/UPDATE/DELETE ao `zyma_app` em toda tabela criada depois dele.
-- Nas três tabelas anteriores isso foi um problema e virou REVOKE. Aqui NÃO é:
-- quem grava o evento é o webhook do `apps/web`, que roda como `zyma_app`.
--
-- Mas UPDATE e DELETE continuam sem cabimento: evento não se edita nem se apaga.
-- Registro que muda de opinião depois não serve para responder "o que aconteceu
-- com esta clínica", que é a única razão de a tabela existir. Append-only pelo
-- BANCO, como a AdminAuditLog.
--
-- Idempotente: REVOKE de privilégio ausente é no-op no Postgres.
--
-- ROLLBACK (não recomendado):
--   GRANT UPDATE, DELETE ON "SubscriptionEvent" TO zyma_app;
-- ----------------------------------------------------------------------------
REVOKE UPDATE, DELETE   ON "SubscriptionEvent" FROM zyma_app;
GRANT  SELECT, INSERT   ON "SubscriptionEvent" TO   zyma_app;

-- ----------------------------------------------------------------------------
-- O GRANT DO `zyma_admin` NÃO MORA AQUI — o papel não existe em dev, e uma
-- migration que o mencione falha com `42704` e reverte inteira (aconteceu na
-- primeira versão da migration da suspensão, em 10/08).
--
-- A convenção: privilégios do painel são allowlist revisado à mão em
-- `packages/db/prisma/sql/grant-admin-write.sql`, que NÃO é migration e só é
-- aplicado na janela de corte para produção. A linha correspondente já está lá:
--
--   GRANT SELECT ON "SubscriptionEvent" TO zyma_admin;
--
-- SELECT e MAIS NADA: o painel LÊ o que o Stripe disse. Ele não escreve esta
-- tabela nem em teoria — o que o admin faz vira linha na `AdminAuditLog`, que é
-- outra trilha, com outro dono e outro significado.
-- ----------------------------------------------------------------------------
