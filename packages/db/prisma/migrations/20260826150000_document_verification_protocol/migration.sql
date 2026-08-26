-- ============================================================================
-- Protocolo público de verificação do documento médico.
-- Sprint 3 da SPEC-ICP-CERTILLION, feature 3.1.
-- ============================================================================
--
-- O que esta migration habilita: o farmacêutico escaneia o QR impresso na
-- receita e abre `/verificar/<protocolo>` SEM ter conta, SEM sessão e SEM
-- tenant — e enxerga exatamente UMA linha desta tabela, nunca a tabela.
--
-- Três colunas e uma policy:
--
--   Document.verificationProtocol → o protocolo. É o segredo: vai impresso no
--     rodapé e dentro do QR. UNIQUE (parcial por natureza: o Postgres permite
--     N nulos num índice único, que é justo o que a D56 pede).
--   Document.patientInitials      → as iniciais, congeladas na emissão (D66).
--     Existe porque `Patient` está sob FORCE RLS e a consulta anônima NÃO a
--     alcança; desnormalizar mantém o raio da rota preso a esta tabela.
--   user.crmUf                    → a UF do CRM, impressa no PDF e exibida na
--     rota. Nasce NULA para toda a base existente, e isso não bloqueia emissão.
--
-- ----------------------------------------------------------------------------
-- 🔴 A POLICY — e por que ela é a peça que faz a rota existir
--
-- `Document` JÁ está sob ENABLE + FORCE ROW LEVEL SECURITY com a policy
-- `tenant_isolation`, desde 20260721000000_security_rls (ela está no array
-- `tenant_tables` daquele DO-block). Sem uma SEGUNDA policy, a consulta anônima
-- — que não tem `app.current_tenant` — casaria com política nenhuma e devolveria
-- ZERO linhas: a página daria 404 em protocolo VÁLIDO, e o sintoma seria mudo.
--
-- Espelha EXATAMENTE o caso do CalendarFeed (`public_token_lookup`, mesma
-- migration) e o do PatientShareLink (20260804000000_sharelink_rls). Não é
-- padrão novo — o projeto já resolveu isto duas vezes:
--
--   tenant_isolation             → operações da clínica (emitir, listar, assinar)
--                                  via withTenant, como em toda tabela de tenant;
--   public_verification_lookup   → SELECT de UMA linha, a do protocolo em
--                                  `app.verification_protocol` (setado por
--                                  withVerificationProtocol).
--
-- As duas são PERMISSIVAS, então no SELECT o Postgres as combina por OR: a linha
-- aparece se casar o tenant atual OU o protocolo. INSERT/UPDATE/DELETE ficam só
-- sob tenant_isolation (esta é FOR SELECT), então emitir e assinar continuam
-- presos ao tenant — a rota pública não escreve nada, nem por engano.
--
-- Fail-closed: sem NENHUM contexto, `current_setting(..., true)` devolve NULL, a
-- comparação avalia NULL, e linha que avalia NULL não entra no WHERE. Volta
-- VAZIA em vez de vazar.
--
-- ⚠️ UM DESVIO DELIBERADO DO MOLDE, e a razão: `nullif(..., '')`. O molde compara
-- o guc cru. Aqui, se o guc chegasse como string VAZIA, `"verificationProtocol"
-- = ''` casaria qualquer linha cujo protocolo fosse '' — e a trava tem de ficar
-- onde a decisão é tomada (a policy), não no chamador. `nullif` transforma ''
-- em NULL e devolve o comportamento fail-closed. Custa nada e fecha o caso.
--
-- ----------------------------------------------------------------------------
-- Migration ADITIVA: só ADD COLUMN, CREATE INDEX e CREATE POLICY. Nenhum DROP de
-- tabela, nenhum ALTER destrutivo, nenhuma coluna existente tocada.
--
-- Rollback (devolve exatamente o estado anterior):
--
--   DROP POLICY IF EXISTS public_verification_lookup ON "Document";
--   DROP INDEX IF EXISTS "Document_verificationProtocol_key";
--   ALTER TABLE "Document" DROP COLUMN IF EXISTS "verificationProtocol";
--   ALTER TABLE "Document" DROP COLUMN IF EXISTS "patientInitials";
--   ALTER TABLE "user"     DROP COLUMN IF EXISTS "crmUf";
--
-- Idempotente: as colunas usam IF NOT EXISTS e a policy é recriada com
-- DROP ... IF EXISTS, então re-rodar é seguro.
--
-- GRANTs: nenhuma tabela nova nasce aqui, então `zyma_app` mantém os privilégios
-- que já tinha em `Document` e `user` — coluna nova herda o grant da tabela.
-- ----------------------------------------------------------------------------

-- AlterTable
ALTER TABLE "user" ADD COLUMN IF NOT EXISTS "crmUf" TEXT;

-- AlterTable
ALTER TABLE "Document" ADD COLUMN IF NOT EXISTS "patientInitials" TEXT,
ADD COLUMN IF NOT EXISTS "verificationProtocol" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "Document_verificationProtocol_key" ON "Document"("verificationProtocol");

-- CreatePolicy
DROP POLICY IF EXISTS public_verification_lookup ON "Document";
CREATE POLICY public_verification_lookup ON "Document"
  FOR SELECT
  USING ("verificationProtocol" = nullif(current_setting('app.verification_protocol', true), ''));
