-- ============================================================================
-- SignatureAttempt + a trava da corrida do prontuário.
-- Sprint 4 da SPEC-ICP-CERTILLION, feature 4.1 (D52 / lacuna L1 / L7).
-- ============================================================================
--
-- Duas coisas, e as duas nascem aqui porque a 4.2 consome as duas juntas:
--
--   SignatureAttempt              → a linha por (alvo × conteúdo) que torna a
--     retentativa SEGURA. A Certillion documenta que repetir requisição já
--     processada gera cobrança adicional, e o OpenAPI dela não expõe chave de
--     idempotência nem webhook: a proteção é 100% do integrador. Sem esta
--     tabela, falhar no DOWNLOAD (passo 6) faz a retentativa refazer a
--     ASSINATURA (passo 5), que já foi paga — e não existe sandbox na
--     Certillion: toda assinatura é ICP-Brasil real e cobrada (R2 do kit).
--
--   ProntuarioEntry.signingStartedAt → o carimbo escrito ANTES do upload e
--     limpo no sucesso, no erro e no timeout. Enquanto preenchido e dentro do
--     `SIGNATURE_TIMEOUT_MS`, `editEntryWithinWindow` recusa a edição: o PDF
--     em voo atesta o conteúdo daquele instante, e deixar o texto mudar no
--     meio produziria assinatura sobre versão que não existe mais.
--
-- ----------------------------------------------------------------------------
-- 🔴 O UNIQUE É A IDEMPOTÊNCIA, E ELE MORA NO BANCO DE PROPÓSITO
--
-- `(tenantId, targetKind, targetId, sourceSha256)`. Duas requisições
-- concorrentes pelo MESMO alvo e MESMO conteúdo colidem aqui: a segunda lê a
-- linha existente e retoma do passo que já tem identificador gravado. Deixar
-- isso para o código seria confiar em `findFirst` + `create`, que sob READ
-- COMMITTED é exatamente a corrida que produziu o índice parcial da
-- `SignatureSession` na migration 20260826120000.
--
-- ⚠️ `sourceSha256` é o hash do PDF EXATO enviado. Conteúdo diferente é OUTRA
-- tentativa — e deve ser, porque é outro documento.
--
-- ----------------------------------------------------------------------------
-- RLS
--
-- Regra da casa (README do @repo/db): tabela nova com `tenantId` nasce com
-- policy na MESMA migration. A 20260721000000_security_rls já está APLICADA e
-- migration aplicada não se edita — então a policy vem aqui, idêntica em forma
-- e motivo. Fail-closed: sem `app.current_tenant`, `current_setting(..., true)`
-- devolve NULL, a comparação avalia NULL, e linha que avalia NULL não entra no
-- WHERE. FORCE é obrigatório: o owner ignora RLS por padrão e as migrations
-- rodam como owner.
--
-- ⚠️ NÃO HÁ FK para `Document` nem para `ProntuarioEntry`, e isso é decisão.
-- `targetId` é POLIMÓRFICO — `targetKind` diz de qual tabela ele fala. O ganho
-- colateral é fechar por construção a armadilha medida na `AssistantMessage` e
-- na `AssistantProposal`: **checagem de integridade referencial no Postgres NÃO
-- passa por RLS**, então uma FK simples deixaria a clínica A gravar linha
-- apontando para alvo de B (a policy aprova, porque a linha vai carimbada como
-- A; a FK aprova, porque ela enxerga a linha de B) — o furo passa pelo MEIO das
-- duas travas. Sem FK, `tenantId` é coluna própria e a policy se basta.
--
-- ----------------------------------------------------------------------------
-- GRANTs: NÃO há REVOKE aqui, e é decisão, não esquecimento. A tabela nasce
-- gravável pelo `zyma_app` (pelo `ALTER DEFAULT PRIVILEGES` da 20260721000001)
-- e é exatamente o que se quer: quem grava tentativa é o RUNTIME da clínica, a
-- cada assinatura. Compare com `AiModelPrice`, que nasceu gravável e teve o
-- muro levantado depois — lá o app não tinha caminho legítimo de escrita, aqui
-- ele é o único que escreve. Consequência: `SignatureAttempt` NÃO entra em
-- `scripts/tabelas-so-leitura.mts`.
--
-- ----------------------------------------------------------------------------
-- Migration ADITIVA: só ADD COLUMN, CREATE TABLE, CREATE INDEX e CREATE POLICY.
-- Nenhum DROP, nenhum ALTER destrutivo, nenhuma coluna existente tocada.
--
-- Rollback (devolve exatamente o estado anterior):
--
--   DROP TABLE IF EXISTS "SignatureAttempt";
--   ALTER TABLE "ProntuarioEntry" DROP COLUMN IF EXISTS "signingStartedAt";
--
-- Nessa ordem. Índices e policy caem junto com a tabela.
--
-- ⚠️ SQL GERADO PELA FORMA OFFLINE do AGENTS.md, sem conectar em banco nenhum:
--
--   prisma migrate diff \
--     --from-schema-datamodel <cópia do schema ANTES desta feature>.prisma \
--     --to-schema-datamodel prisma/schema.prisma --script
--
-- NUNCA com `--shadow-database-url`: foi assim que o banco deste projeto foi
-- APAGADO em 06/08/2026. O hook `.claude/hooks/bloqueia-reset-de-banco.mjs`
-- barra a flag.
-- ----------------------------------------------------------------------------

-- AlterTable
ALTER TABLE "ProntuarioEntry" ADD COLUMN IF NOT EXISTS "signingStartedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE IF NOT EXISTS "SignatureAttempt" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "targetKind" TEXT NOT NULL,
    "targetId" TEXT NOT NULL,
    "sourceSha256" TEXT NOT NULL,
    "documentHash" TEXT,
    "transactionId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'INICIADA',
    "profile" TEXT NOT NULL,
    "adapter" TEXT NOT NULL,
    "errorCode" TEXT,
    "errorDetail" JSONB,
    "bytesSent" INTEGER,
    "bytesReceived" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SignatureAttempt_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "SignatureAttempt_tenantId_createdAt_idx" ON "SignatureAttempt"("tenantId", "createdAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "SignatureAttempt_transactionId_idx" ON "SignatureAttempt"("transactionId");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "SignatureAttempt_tenantId_targetKind_targetId_sourceSha256_key" ON "SignatureAttempt"("tenantId", "targetKind", "targetId", "sourceSha256");

-- ============================================================================
-- RLS de SignatureAttempt
-- ============================================================================
ALTER TABLE "SignatureAttempt" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "SignatureAttempt" FORCE  ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenant_isolation ON "SignatureAttempt";
CREATE POLICY tenant_isolation ON "SignatureAttempt"
  USING ("tenantId" = current_setting('app.current_tenant', true))
  WITH CHECK ("tenantId" = current_setting('app.current_tenant', true));
