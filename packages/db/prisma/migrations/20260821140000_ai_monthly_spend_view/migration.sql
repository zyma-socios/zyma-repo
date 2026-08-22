-- ============================================================================
-- View `ai_monthly_spend` — o gasto da EMPRESA com IA por mês, e SÓ isso.
-- ============================================================================
--
-- SPEC-ASSISTENTE-IA sprint 4, feature 4.2 (AC-4.2.1). O teto global de gasto
-- (D113) é o SEGUNDO gate da porta do assistente, logo depois do kill-switch —
-- e sem este objeto ele é inimplementável no runtime.
--
-- ─────────────────────────────────────────────────────────────────────────
-- ☠️ O PROBLEMA, QUE SÓ APARECE QUANDO SE TENTA
--
-- A D113 define o teto como "a soma de `AiCallUsage.costMicros` do mês
-- corrente" — um número da EMPRESA, cross-tenant por definição. Mas
-- `AiCallUsage` tem RLS por `tenantId` e o runtime da clínica (`zyma_app`) é
-- NOBYPASSRLS: uma soma feita por ali devolve apenas a fatia da PRÓPRIA clínica
-- quando há `app.current_tenant` setado, e **ZERO sem erro nenhum** quando não
-- há.
--
-- ⚠️ E o modo de falha é o pior possível para um teto: um gate que lê zero está
-- sempre aberto. O assistente continuaria atendendo com o orçamento do mês
-- estourado, sem log, sem alarme, sem sintoma — até a fatura. É a mesma
-- armadilha que o `ai-usage-report.mts` documenta ("imprimiria R$ 0,00 no mês
-- com a base cheia"), só que aqui ela não engana um operador: ela desliga uma
-- trava de dinheiro.
--
-- ─────────────────────────────────────────────────────────────────────────
-- O QUE ESTA VIEW DÁ, E O QUE ELA NEGA
--
-- Duas colunas — `period` e `total_micros` — JÁ AGREGADAS. Nenhuma linha de
-- chamada, nenhum `tenantId`, nenhum `refId`, nenhum modelo. Quem consulta
-- descobre quanto a Zyma gastou num mês e absolutamente nada sobre QUEM gastou.
--
-- É o mesmo desenho e a mesma razão do `support_reply_recipient` (D59, decisão
-- do dono em 07/08/2026): objeto ESTREITO em vez de GRANT largo. Conceder
-- `BYPASSRLS` ao runtime, ou uma policy que deixasse o `zyma_app` ler
-- `AiCallUsage` de outras clínicas, resolveria em uma linha — e abriria o
-- consumo de IA de toda a base para qualquer feature futura, sem revisão. O
-- código precisa de UM número.
--
-- O nome também é parte da defesa: `ai_monthly_spend` explica sozinho por que
-- existe.
--
-- ─────────────────────────────────────────────────────────────────────────
-- SEM `security_invoker`, E ISSO É DELIBERADO
--
-- Por padrão a view roda com os privilégios de quem a CRIOU (o owner), não de
-- quem a consulta — e é exatamente disso que ela precisa: sob
-- `security_invoker = true` o `zyma_app` avaliaria a soma dentro da RLS e a view
-- devolveria a fatia de uma clínica só, ou nada. Ou seja: a view existiria e o
-- gate continuaria quebrado, do mesmo jeito, com um objeto novo para dar falsa
-- confiança.
--
-- A contrapartida está declarada: quem tem SELECT aqui lê o gasto TOTAL da
-- empresa. É o mínimo que o gate exige, e é um agregado sem sujeito.
--
-- ⚠️ Migration ADITIVA: só CREATE VIEW e GRANT. Rollback:
--   DROP VIEW IF EXISTS ai_monthly_spend;

CREATE OR REPLACE VIEW ai_monthly_spend AS
SELECT
  "period",
  /*
   * `sum` de tabela vazia é NULL, e NULL comparado com o teto é NULL — que não
   * é `true` nem `false`, e faria o gate cair no ramo errado dependendo de como
   * quem chama escrevesse a comparação. O `coalesce` responde ZERO, que é a
   * verdade: mês sem chamada gastou zero.
   */
  coalesce(sum("costMicros"), 0)::bigint AS total_micros,
  count(*)::bigint                        AS chamadas
FROM "AiCallUsage"
GROUP BY "period";

-- ----------------------------------------------------------------------------
-- Grants
--
-- O `ALTER DEFAULT PRIVILEGES` da 20260721000001 alcança objetos criados depois
-- dela, e views entram na classe TABLES — então o `zyma_app` já nasceria com
-- tudo. O SELECT é o que se quer; o resto é explicitamente revogado.
--
-- ⚠️ Uma view com agregação NÃO é atualizável no Postgres, então INSERT/UPDATE/
-- DELETE falhariam de qualquer jeito. O REVOKE está aqui pela mesma razão que a
-- casa escreve o resto: para o estado ficar DECLARADO em vez de depender de uma
-- propriedade do motor que ninguém confere. E porque `check-app-write-grants.mts`
-- lê o que está concedido, não o que é exercível.
-- ----------------------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'zyma_app') THEN
    EXECUTE 'REVOKE INSERT, UPDATE, DELETE ON ai_monthly_spend FROM zyma_app';
    EXECUTE 'GRANT SELECT ON ai_monthly_spend TO zyma_app';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'zyma_admin') THEN
    EXECUTE 'REVOKE INSERT, UPDATE, DELETE ON ai_monthly_spend FROM zyma_admin';
    EXECUTE 'GRANT SELECT ON ai_monthly_spend TO zyma_admin';
  END IF;
END
$$;
