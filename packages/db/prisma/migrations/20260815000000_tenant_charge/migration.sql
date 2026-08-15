-- ============================================================================
-- TenantCharge — quantas vezes o cartão DESTA clínica foi movimentado (Sprint 14).
-- ============================================================================
--
-- SQL escrito à MÃO, pelo mesmo motivo da `20260811000000_subscription_event`:
-- o `migrate diff` recusa rodar com a URL desta conexão (Accelerate), e a
-- alternativa — apontar um shadow database — é proibida por hook desde
-- 07/08/2026, depois de o banco ter sido apagado exatamente assim. O
-- `schema.prisma` é a referência linha a linha.
--
-- ── POR QUE ESTA TABELA PRECISOU EXISTIR ──
--
-- A pergunta era "fui cobrado duas vezes?", e ela só se respondia abrindo o
-- Stripe. Nenhuma tabela existente responde:
--
--   · `CompanyLedgerEntry` é o livro-caixa da EMPRESA e NÃO TEM `tenantId` — a
--     importação de receita do sprint 9 recebe o `stripeCustomerId` e o descarta
--     de propósito. Essa fronteira é o que impede receita digitada de se
--     disfarçar de importada, e este sprint NÃO a atravessa.
--   · `SubscriptionEvent` conta o que a ASSINATURA fez. Cobrança recusada não
--     muda assinatura nenhuma — e é ela que explica os dois lançamentos que o
--     cliente está vendo no cartão.
--   · `StripeEvent` guarda `{id, type, processedAt}`: serve à idempotência, não
--     à memória.
--
-- ⚠️ ESTA TABELA NÃO RECONSTRÓI O PASSADO. Vale do dia em que for aplicada — e
-- a tela é OBRIGADA a dizer essa data (ela sai do `finished_at` desta migration
-- em `_prisma_migrations`, que é a única fonte verdadeira em CADA base).
-- ----------------------------------------------------------------------------

-- CreateEnum
CREATE TYPE "TenantChargeKind" AS ENUM ('SUCESSO', 'FALHA', 'ESTORNO');
CREATE TYPE "TenantChargeOrigem" AS ENUM ('WEBHOOK', 'VARREDURA');

-- CreateTable
CREATE TABLE "TenantCharge" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "kind" "TenantChargeKind" NOT NULL,
    "amountCents" INTEGER NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'brl',
    "stripeInvoiceId" TEXT,
    "stripeChargeId" TEXT,
    "periodStart" TIMESTAMP(3),
    "periodEnd" TIMESTAMP(3),
    "failureCode" TEXT,
    "failureMessage" TEXT,
    "origem" "TenantChargeOrigem" NOT NULL DEFAULT 'WEBHOOK',
    "externalRef" TEXT NOT NULL,
    "stripeEventType" TEXT,
    "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TenantCharge_pkey" PRIMARY KEY ("id")
);

-- ----------------------------------------------------------------------------
-- ⚠️ O ÚNICO É A ENTREGA, E O `stripeInvoiceId` É SÓ ÍNDICE. NÃO INVERTA.
--
-- A tentação é `stripeInvoiceId UNIQUE` — parece a chave natural e é o erro mais
-- caro possível aqui. Uma fatura recusada e recobrada é UMA fatura e DUAS
-- linhas: o único colapsaria a segunda contra a primeira, ou seja, apagaria
-- exatamente o par que esta tabela existe para mostrar.
--
-- Quem deduplica é a ENTREGA (`evt_...`), mesmo padrão do
-- `CompanyLedgerEntry.externalRef` (não duplicar receita) e do `StripeEvent.id`
-- (não reprocessar). São duas garantias OPOSTAS — não colapsar tentativas ×
-- não duplicar entrega — e é entre elas que a chave erra.
-- ----------------------------------------------------------------------------
CREATE UNIQUE INDEX "TenantCharge_externalRef_key" ON "TenantCharge"("externalRef");

-- A única leitura que existe é "as movimentações desta clínica, da mais recente
-- para a mais antiga". Índice só por `tenantId` obrigaria a ordenar em memória
-- toda vez — o teto silencioso que a DIV9 registra.
CREATE INDEX "TenantCharge_tenantId_occurredAt_idx" ON "TenantCharge"("tenantId", "occurredAt");

-- E o agrupamento por fatura é o MECANISMO da explicação ("uma cobrança e duas
-- tentativas"), então ele é caminho quente e não varredura eventual.
CREATE INDEX "TenantCharge_tenantId_stripeInvoiceId_idx" ON "TenantCharge"("tenantId", "stripeInvoiceId");

-- ----------------------------------------------------------------------------
-- RLS — isolamento por tenant, fail-closed. Mesma forma da `20260811000000`.
--
-- Sem `app.current_tenant` setado, `current_setting(..., true)` devolve NULL, a
-- comparação nunca casa e não sai linha nenhuma.
--
-- FORCE porque o dono da tabela também precisa ser barrado — sem ele a garantia
-- valeria só para quem não é dono.
--
-- ⚠️ Quem ESCREVE aqui é o webhook do `apps/web`, dentro de `withTenant(...)`.
-- Se alguém mover a escrita para fora daquele wrapper, a policy RECUSA a linha
-- em vez de gravar sem tenant — que é o comportamento desejado.
--
-- Quem LÊ é o painel, como `zyma_admin`, que tem BYPASSRLS (ver
-- `provision-admin-role.sql`): leitura cross-tenant é a função dele.
-- ----------------------------------------------------------------------------
ALTER TABLE "TenantCharge" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "TenantCharge" FORCE  ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON "TenantCharge"
  USING ("tenantId" = current_setting('app.current_tenant', true))
  WITH CHECK ("tenantId" = current_setting('app.current_tenant', true));

-- ----------------------------------------------------------------------------
-- ⚠️ O REVOKE NA MESMA MIGRATION QUE CRIA A TABELA.
--
-- `20260721000001_app_role_grants` tem um `ALTER DEFAULT PRIVILEGES` que concede
-- SELECT/INSERT/UPDATE/DELETE ao `zyma_app` em TODA tabela criada depois dele.
-- Isso já mordeu NOVE vezes neste repositório, sempre descoberto por auditoria
-- depois de a tabela existir. Fechar aqui, no mesmo arquivo, é a única forma que
-- não depende de alguém lembrar numa migration seguinte.
--
-- INSERT é legítimo: quem grava é o webhook do `apps/web`, que roda como
-- `zyma_app`. UPDATE e DELETE não têm cabimento — uma tentativa que falhou
-- continua tendo falhado depois de a fatura ser paga, e é justamente esse par
-- que explica a duplicata que o cliente está vendo. Append-only pelo BANCO.
--
-- Idempotente: REVOKE de privilégio ausente é no-op no Postgres.
--
-- ROLLBACK (não recomendado):
--   GRANT UPDATE, DELETE ON "TenantCharge" TO zyma_app;
-- ----------------------------------------------------------------------------
REVOKE UPDATE, DELETE ON "TenantCharge" FROM zyma_app;
GRANT  SELECT, INSERT ON "TenantCharge" TO   zyma_app;

-- ----------------------------------------------------------------------------
-- O GRANT DO `zyma_admin` NÃO MORA AQUI — o papel não existe em dev, e uma
-- migration que o mencione falha com `42704` e reverte inteira (aconteceu na
-- primeira versão da migration da suspensão, em 10/08).
--
-- A linha correspondente já está em `prisma/sql/grant-admin-write.sql`, que NÃO
-- é migration e só é aplicado na janela de corte para produção:
--
--   GRANT SELECT ON "TenantCharge" TO zyma_admin;
--
-- SELECT e MAIS NADA. O painel LÊ o que o Stripe disse sobre o dinheiro do
-- cliente; ele não escreve esta tabela nem em teoria. O valor do registro numa
-- denúncia de cobrança vem exatamente de ele NÃO poder ter sido escrito por quem
-- está sendo questionado.
-- ----------------------------------------------------------------------------
