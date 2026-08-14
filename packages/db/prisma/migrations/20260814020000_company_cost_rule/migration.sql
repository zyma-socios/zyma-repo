-- ============================================================================
-- Custos variáveis versionados por período (Sprint 12).
-- ============================================================================
--
-- SQL escrito à MÃO, pelo mesmo motivo das anteriores: o `migrate diff` recusa
-- a URL desta conexão (Accelerate), e apontar shadow database é proibido por
-- hook desde 07/08/2026, depois de o banco ter sido apagado exatamente assim.
--
-- ── O QUE ESTAS TABELAS SUBSTITUEM ──
--
-- `ADMIN_AVG_COST_CENTS_PER_CONSULT`, uma variável de ambiente com o valor 85
-- digitado à mão em 25/07/2026 como "midpoint da faixa R$0,80–R$1,00
-- pesquisada". Mudar exigia deploy, e ninguém sabia dizer quando mudou.
--
-- ── POR QUE VERSIONADO, E NÃO UM VALOR EDITÁVEL ──
--
-- Um valor editável reescreveria o passado em silêncio: mudar o custo em
-- outubro faria o relatório de agosto — já lido, já usado para decidir repasse
-- — mostrar outro número, sem nada indicando que mudou. Cada alteração nasce
-- como LINHA NOVA com o mês a partir do qual vale; meses fechados ficam
-- fechados.
--
-- ── POR QUE FAIXAS PARA OS DOIS ──
--
-- A IA tem preço único; a assinatura digital varia por volume mensal (decisão
-- do dono, 14/08/2026). Dois modelos dariam duas telas e duas chances de
-- divergir. Uma tabela de faixas com UMA linha é exatamente um preço fixo.
--
-- ── SEM RLS, E SEM ACESSO PARA O APP ──
--
-- Catálogo comercial global: não há tenant a isolar. E como no
-- `CompanyLedgerEntry`, o `zyma_app` não tem acesso NENHUM — nem SELECT.
-- Quanto a Zyma paga por consulta não é assunto do runtime da clínica, e uma
-- falha de autorização no `apps/web` não pode alcançar a margem da empresa.
-- ----------------------------------------------------------------------------

-- CreateEnum
CREATE TYPE "CompanyCostKey" AS ENUM ('IA_POR_CONSULTA', 'ASSINATURA_DIGITAL');

-- CreateTable
CREATE TABLE "CompanyCostRule" (
    "id" TEXT NOT NULL,
    "key" "CompanyCostKey" NOT NULL,
    "validFrom" TEXT NOT NULL,
    "note" TEXT,
    "createdByAdminId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CompanyCostRule_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "CompanyCostTier" (
    "id" TEXT NOT NULL,
    "ruleId" TEXT NOT NULL,
    "minQty" INTEGER NOT NULL,
    "maxQty" INTEGER,
    "unitCents" INTEGER NOT NULL,

    CONSTRAINT "CompanyCostTier_pkey" PRIMARY KEY ("id")
);

-- ----------------------------------------------------------------------------
-- DUAS REGRAS PARA A MESMA CHAVE NO MESMO MÊS SERIA AMBIGUIDADE SOBRE DINHEIRO:
-- qual delas o relatório usaria? O índice único responde antes de a pergunta
-- existir — e é ele, não a aplicação, que impede a corrida entre dois admins
-- salvando ao mesmo tempo.
-- ----------------------------------------------------------------------------
CREATE UNIQUE INDEX "CompanyCostRule_key_validFrom_key" ON "CompanyCostRule"("key", "validFrom");
CREATE INDEX "CompanyCostRule_key_validFrom_idx" ON "CompanyCostRule"("key", "validFrom");

-- Faixas que começam no mesmo ponto se sobreporiam, e a busca do preço passaria
-- a depender da ordem de leitura.
CREATE UNIQUE INDEX "CompanyCostTier_ruleId_minQty_key" ON "CompanyCostTier"("ruleId", "minQty");
CREATE INDEX "CompanyCostTier_ruleId_idx" ON "CompanyCostTier"("ruleId");

ALTER TABLE "CompanyCostTier"
  ADD CONSTRAINT "CompanyCostTier_ruleId_fkey"
  FOREIGN KEY ("ruleId") REFERENCES "CompanyCostRule"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

-- ----------------------------------------------------------------------------
-- ⚠️ REVOKE ALL — a oitava vez que o `ALTER DEFAULT PRIVILEGES` morde.
--
-- Toda tabela nova nasce gravável pelo `zyma_app` por causa do default privilege
-- concedido lá atrás. Aqui nem leitura pode ficar: é a mesma classe do
-- `CompanyLedgerEntry`. Se um dia o app PRECISAR ler (não precisa hoje), a
-- linha é `GRANT SELECT ON "CompanyCostRule", "CompanyCostTier" TO zyma_app;` —
-- e ela exige decisão, não conveniência.
--
-- O GRANT do `zyma_admin` não mora aqui: o papel não existe em dev, e a
-- migration quebraria. Ele vive em `prisma/sql/grant-admin-write.sql`.
-- ----------------------------------------------------------------------------
REVOKE ALL ON "CompanyCostRule" FROM zyma_app;
REVOKE ALL ON "CompanyCostTier" FROM zyma_app;
