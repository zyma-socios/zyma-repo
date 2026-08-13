-- ============================================================================
-- Financeiro DA ZYMA — lançamentos e repasses (Sprint 9, D68).
-- ============================================================================
--
-- SQL escrito à MÃO, como a `20260811000000`: o `migrate diff` recusa a URL
-- desta conexão (Accelerate), e apontar shadow database é proibido por hook
-- desde 07/08/2026, depois de o banco ter sido apagado exatamente assim.
--
-- ⚠️ NÃO CONFUNDA COM O FINANCEIRO DA CLÍNICA. `FinanceTransaction`,
-- `FinanceAccount` e `FinanceCategory` já existem, são por `tenantId` e vivem
-- sob RLS. Estas duas tabelas são da EMPRESA: quanto a Zyma gastou, quanto
-- entrou, quanto sobrou. Mesma palavra, domínios opostos.
--
-- ── POR QUE SEM RLS ──
-- Não há tenant a isolar: o dado não pertence a clínica nenhuma. A parede aqui
-- não é a policy, é o GRANT — e ela é mais restritiva que a das outras tabelas,
-- porque nem leitura o runtime da clínica deve ter.
-- ----------------------------------------------------------------------------

-- CreateEnum
CREATE TYPE "LedgerEntryKind" AS ENUM ('RECEITA', 'CUSTO');
CREATE TYPE "LedgerCategory" AS ENUM ('ASSINATURA', 'IA_RECARGA', 'ICP_BRY', 'INFRAESTRUTURA', 'DOMINIO', 'FERRAMENTA', 'IMPOSTO', 'OUTRO');
CREATE TYPE "LedgerSource" AS ENUM ('MANUAL', 'STRIPE');

-- CreateTable
CREATE TABLE "CompanyLedgerEntry" (
    "id" TEXT NOT NULL,
    "kind" "LedgerEntryKind" NOT NULL,
    "category" "LedgerCategory" NOT NULL,
    "amountCents" INTEGER NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'BRL',
    "description" TEXT,
    "supplier" TEXT,
    "competenceDate" TIMESTAMP(3) NOT NULL,
    "cashDate" TIMESTAMP(3) NOT NULL,
    "source" "LedgerSource" NOT NULL DEFAULT 'MANUAL',
    "externalRef" TEXT,
    "stripeMode" TEXT,
    "voidedAt" TIMESTAMP(3),
    "voidReason" TEXT,
    "createdByAdminId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CompanyLedgerEntry_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "PartnerPayout" (
    "id" TEXT NOT NULL,
    "partner" TEXT NOT NULL,
    "amountCents" INTEGER NOT NULL,
    "paidAt" TIMESTAMP(3) NOT NULL,
    "note" TEXT,
    "createdByAdminId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PartnerPayout_pkey" PRIMARY KEY ("id")
);

-- ----------------------------------------------------------------------------
-- O ÚNICO ÍNDICE QUE PROTEGE DINHEIRO.
--
-- `externalRef` é o id da fatura do Stripe. Reprocessar a mesma fatura — uma
-- reentrega, um botão clicado duas vezes, uma sincronização repetida — não pode
-- virar receita em dobro. É a mesma disciplina do `StripeEvent`, com uma
-- diferença: aqui o erro é contado em dinheiro e vai para um relatório que três
-- sócios usam para decidir repasse.
--
-- Parcial (`WHERE NOT NULL`) porque lançamento manual não tem referência
-- externa, e um único NULL não pode bloquear todos os outros.
-- ----------------------------------------------------------------------------
CREATE UNIQUE INDEX "CompanyLedgerEntry_externalRef_key" ON "CompanyLedgerEntry"("externalRef") WHERE "externalRef" IS NOT NULL;

-- CreateIndex
CREATE INDEX "CompanyLedgerEntry_competenceDate_idx" ON "CompanyLedgerEntry"("competenceDate");
CREATE INDEX "CompanyLedgerEntry_cashDate_idx" ON "CompanyLedgerEntry"("cashDate");
CREATE INDEX "CompanyLedgerEntry_kind_competenceDate_idx" ON "CompanyLedgerEntry"("kind", "competenceDate");
CREATE INDEX "PartnerPayout_paidAt_idx" ON "PartnerPayout"("paidAt");

-- ----------------------------------------------------------------------------
-- O MURO — e este é o mais fechado de todos até aqui.
--
-- `20260721000001_app_role_grants` tem um `ALTER DEFAULT PRIVILEGES` que concede
-- SELECT/INSERT/UPDATE/DELETE ao `zyma_app` em TODA tabela criada depois dele.
-- É a SÉTIMA vez que essa cláusula morde (PlanEntitlement, PlanPricing,
-- Announcement, support_reply_recipient, TenantSuspension, SubscriptionEvent).
--
-- Nas seis anteriores o app mantinha SELECT, porque precisava ler. Aqui NÃO: o
-- runtime da clínica não tem absolutamente nada que ver com a contabilidade da
-- Zyma. Uma falha de autorização no `apps/web` que hoje vazaria dado de outra
-- clínica passaria a poder vazar margem, custo e repasse entre sócios — e essa
-- é uma porta que nunca precisou existir.
--
-- REVOKE ALL, portanto. Sem SELECT, sem nada.
--
-- Idempotente: revogar privilégio ausente é no-op no Postgres.
--
-- ROLLBACK (não recomendado):
--   GRANT SELECT ON "CompanyLedgerEntry", "PartnerPayout" TO zyma_app;
-- ----------------------------------------------------------------------------
REVOKE ALL ON "CompanyLedgerEntry" FROM zyma_app;
REVOKE ALL ON "PartnerPayout"      FROM zyma_app;

-- ----------------------------------------------------------------------------
-- O GRANT DO `zyma_admin` NÃO MORA AQUI — o papel não existe em dev, e uma
-- migration que o mencione falha com `42704` e reverte inteira (aconteceu em
-- 10/08). Ele é allowlist revisado à mão em
-- `packages/db/prisma/sql/grant-admin-write.sql`, aplicado na janela de corte.
--
-- E lá o UPDATE é POR COLUNA, só `voidedAt` e `voidReason`: livro-caixa em que
-- se edita valor não serve para transparência entre sócios. O certo é ESTORNAR
-- e lançar de novo, deixando os dois registros — mesma régua da D51 ("desativar
-- em vez de deletar"), aplicada a dinheiro.
-- ----------------------------------------------------------------------------
