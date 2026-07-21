-- CreateTable
CREATE TABLE "UserPreference" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "UserPreference_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "UserPreference_userId_key_key" ON "UserPreference"("userId", "key");

-- AddForeignKey
ALTER TABLE "UserPreference" ADD CONSTRAINT "UserPreference_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ============================================================================
-- UserPreference é camada AUTH (Épico 22): sem tenantId, logo sem RLS — mesma
-- categoria de `user`, `session` e `member`. A preferência é da PESSOA, não da
-- clínica: quem atende em duas clínicas carrega a dispensa junto, que é o
-- comportamento certo.
--
-- O isolamento aqui é a FK para `user` mais o filtro por `userId` da sessão no
-- código. Nenhuma action aceita `userId` do cliente (régua do Épico 14).
--
-- Grants: nada a fazer. O ALTER DEFAULT PRIVILEGES da migration
-- 20260721000001 já cobre toda tabela criada depois dela.
-- ----------------------------------------------------------------------------
