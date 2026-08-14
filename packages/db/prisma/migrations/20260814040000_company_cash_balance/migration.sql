-- ============================================================================
-- Saldo em caixa da Zyma — Sprint 13 (capital de giro).
-- ============================================================================
--
-- SQL escrito à MÃO, pelo mesmo motivo das anteriores: o `migrate diff` recusa
-- a URL desta conexão (Accelerate), e apontar shadow database é proibido por
-- hook desde 07/08/2026.
--
-- ── O QUE FALTAVA NO MODELO ──
--
-- O Financeiro sabe o que ENTRA e o que SAI, e não sabia quanto tem no banco.
-- Sem integração bancária, esse número vem de alguém olhando o extrato — e é
-- por isso que `observedAt` existe separado de `createdAt`: conferir o extrato
-- de sexta na segunda produz um saldo de SEXTA, e carimbar a digitação faria a
-- tela dizer que o número é mais fresco do que é.
--
-- ── APPEND-ONLY, COMO O LIVRO-CAIXA ──
--
-- Informar de novo cria linha nova; a anterior fica. Editar apagaria a série
-- histórica, e é a série que mostra se o caixa cresce ou mingua — a pergunta
-- por trás da pergunta "quanto tenho".
--
-- Daí o GRANT ser `SELECT, INSERT` e nada mais, em `grant-admin-write.sql`.
--
-- ── SEM RLS, E SEM ACESSO PARA O APP ──
--
-- Catálogo da EMPRESA: não há tenant a isolar. E como no `CompanyLedgerEntry` e
-- no `CompanyCostRule`, o `zyma_app` não tem acesso NENHUM — nem SELECT.
-- Quanto a Zyma tem no banco não é assunto do runtime da clínica, e uma falha
-- de autorização no `apps/web` não pode alcançar o caixa da empresa.
-- ----------------------------------------------------------------------------

CREATE TABLE "CompanyCashBalance" (
    "id" TEXT NOT NULL,
    "amountCents" INTEGER NOT NULL,
    "observedAt" TIMESTAMP(3) NOT NULL,
    "metaMeses" INTEGER NOT NULL,
    "note" TEXT,
    "createdByAdminId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CompanyCashBalance_pkey" PRIMARY KEY ("id")
);

-- A leitura pega o mais recente por `observedAt`, com `createdAt` desempatando
-- duas observações do mesmo dia — a segunda corrige a primeira, e a primeira
-- fica registrada.
CREATE INDEX "CompanyCashBalance_observedAt_createdAt_idx"
  ON "CompanyCashBalance"("observedAt", "createdAt");

-- ----------------------------------------------------------------------------
-- ⚠️ REVOKE ALL — a nona vez que o `ALTER DEFAULT PRIVILEGES` morde.
--
-- Toda tabela nova nasce gravável pelo `zyma_app`. Aqui nem leitura pode ficar:
-- mesma classe do `CompanyLedgerEntry` e do `CompanyCostRule`.
-- ----------------------------------------------------------------------------
REVOKE ALL ON "CompanyCashBalance" FROM zyma_app;
