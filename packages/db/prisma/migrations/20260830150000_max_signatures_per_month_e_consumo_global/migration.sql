-- ============================================================================
-- Sprint 5 da SPEC-ICP-CERTILLION, feature 5.1 — duas coisas, e só elas:
--   (1) o seed do teto de assinaturas por plano (`max_signatures_per_month`);
--   (2) a view `signature_monthly_consumption`, que torna o teto GLOBAL da
--       instalação implementável no runtime.
--
-- ⚠️ Migration ADITIVA: nenhuma tabela, nenhuma coluna, nenhum dado existente
-- tocado. Rollback:
--   DROP VIEW IF EXISTS signature_monthly_consumption;
--   DELETE FROM "PlanEntitlement" WHERE "key" = 'max_signatures_per_month';
-- ============================================================================

-- ----------------------------------------------------------------------------
-- (1) O seed da Q2 (dono, 30/08/2026): SOLO 200 · CLINICA 700 · PRO 1500.
--
-- Os MESMOS números de `PLANS`/`PLAN_ENTITLEMENT_SEED` em
-- `packages/contracts/src/{billing,entitlements}.ts` — o teste "o seed cobre
-- TODA chave do catálogo" e o AC-5.1.1 cobram que as duas cópias não divirjam.
-- Nenhum é 'unlimited': assinatura custa por unidade (R$0,33 na faixa atual),
-- e "ilimitado" seria margem negativa garantida.
--
-- `ON CONFLICT DO NOTHING`, como os seeds anteriores: um valor já editado pelo
-- painel NUNCA é sobrescrito por replay de migration.
-- ----------------------------------------------------------------------------
INSERT INTO "PlanEntitlement" ("id", "plan", "key", "value", "updatedAt")
VALUES
  (gen_random_uuid()::text, 'SOLO',    'max_signatures_per_month', '200',  now()),
  (gen_random_uuid()::text, 'CLINICA', 'max_signatures_per_month', '700',  now()),
  (gen_random_uuid()::text, 'PRO',     'max_signatures_per_month', '1500', now())
ON CONFLICT ("plan", "key") DO NOTHING;

-- ----------------------------------------------------------------------------
-- (2) View `signature_monthly_consumption` — o consumo GLOBAL, e só ele.
--
-- ☠️ O MESMO problema (e a mesma solução) da `ai_monthly_spend`: o teto global
-- (`SIGNATURE_MONTHLY_HARD_CAP`, D57) soma TODOS os tenants por definição —
-- o limite mensal é da CREDENCIAL, não do plano —, mas `SignatureAttempt` tem
-- RLS por `tenantId` e o runtime (`zyma_app`) é NOBYPASSRLS: uma soma feita
-- por ali devolve a fatia da própria clínica, ou **ZERO sem erro nenhum**.
-- Gate que lê zero está sempre aberto: a assinatura continuaria saindo com a
-- credencial estourada, sem log e sem sintoma, até a fatura.
--
-- O que a view dá e o que ela nega: duas colunas JÁ AGREGADAS (`period`,
-- `assinaturas`). Nenhum `tenantId`, nenhum alvo, nenhum médico — quem
-- consulta descobre quantas assinaturas a instalação pagou num mês e nada
-- sobre quem. Objeto ESTREITO em vez de GRANT largo ou BYPASSRLS (mesma
-- decisão da D59/D113).
--
-- O QUE CONTA (INV-4, aprovada pelo dono em 30/08/2026): linha com
-- `transactionId` = ato COBRADO — inclusive `status: 'ERRO'` (B453/M15) e a
-- órfã (D84). NUNCA por status: contar por status diverge da fatura da
-- Certillion.
--
-- O MÊS é o do fuso da clínica (`America/Sao_Paulo` — o mesmo IANA de
-- `FUSO_DO_NEGOCIO`/`CLINIC_TIMEZONE`; D77 proíbe offset à mão, e
-- `AT TIME ZONE` com nome IANA lê o tzdata do Postgres, que acompanha regra
-- nova de horário de verão como a biblioteca do runtime). `"createdAt"` é
-- `timestamp` SEM fuso gravado em UTC pelo Prisma, então a conversão tem DUAS
-- pontas: `AT TIME ZONE 'UTC'` declara o que o valor É, e o segundo
-- `AT TIME ZONE` pergunta a parede em São Paulo. Uma ponta só inverteria a
-- direção da conversão — o defeito clássico do tipo naive.
--
-- ⚠️ `createdAt` e não um carimbo "da assinatura": o modelo não tem coluna
-- para o instante do ato cobrado (Q6 — `updatedAt` é aproximação PARA CIMA e
-- se move a cada retentativa; `createdAt` é estável e fica a segundos do ato
-- no caminho normal). A leitura do tenant em `podeAssinar` usa a MESMA coluna
-- e a MESMA janela, para os dois números não brigarem.
--
-- SEM `security_invoker`, DELIBERADO (mesma razão da `ai_monthly_spend`): a
-- view roda com os privilégios do OWNER que a criou — é disso que ela precisa
-- para enxergar todos os tenants. A contrapartida declarada: quem tem SELECT
-- lê um agregado sem sujeito da instalação inteira.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE VIEW signature_monthly_consumption AS
SELECT
  to_char(("createdAt" AT TIME ZONE 'UTC') AT TIME ZONE 'America/Sao_Paulo', 'YYYY-MM') AS period,
  count(*)::bigint AS assinaturas
FROM "SignatureAttempt"
WHERE "transactionId" IS NOT NULL
GROUP BY 1;

-- ----------------------------------------------------------------------------
-- Grants — o estado DECLARADO, como a casa escreve (view com agregação não é
-- atualizável de qualquer jeito; o REVOKE existe porque
-- `check-app-write-grants.mts` lê o que está concedido, não o que é exercível,
-- e porque o ALTER DEFAULT PRIVILEGES da 20260721000001 alcança views).
-- `zyma_admin` ganha SELECT porque a 5.2 (dashboard de consumo no admin) lê o
-- mesmo agregado.
-- ----------------------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'zyma_app') THEN
    EXECUTE 'REVOKE INSERT, UPDATE, DELETE ON signature_monthly_consumption FROM zyma_app';
    EXECUTE 'GRANT SELECT ON signature_monthly_consumption TO zyma_app';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'zyma_admin') THEN
    EXECUTE 'REVOKE INSERT, UPDATE, DELETE ON signature_monthly_consumption FROM zyma_admin';
    EXECUTE 'GRANT SELECT ON signature_monthly_consumption TO zyma_admin';
  END IF;
END
$$;
