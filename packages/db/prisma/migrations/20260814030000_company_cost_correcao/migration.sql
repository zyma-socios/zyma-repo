-- ============================================================================
-- Correção de regra de custo — D70 (14/08/2026).
-- ============================================================================
--
-- SQL escrito à MÃO, pelo mesmo motivo das anteriores: o `migrate diff` recusa
-- a URL desta conexão (Accelerate), e apontar shadow database é proibido por
-- hook desde 07/08/2026.
--
-- ── O QUE ESTA MIGRATION CONSERTA ──
--
-- O gate `verificar-seguranca:piso` provou que o INSERT retroativo reescrevia
-- meses fechados: com regras em março e agosto, inserir em maio muda meses que
-- já tinham regra própria (B242). As duas garantias que o sprint afirmava ter
-- — sem `UPDATE`, sem `DELETE`, e busca por `validFrom <= periodo` — existem,
-- funcionam, e não cobriam esse caminho.
--
-- A régua da D70, nas palavras que saíram da resposta do dono:
--
--     preencher vazio é livre; substituir o que já valia exige dizer o quê.
--
-- ── POR QUE O ÚNICO PRECISA VIRAR PARCIAL ──
--
-- `(key, validFrom)` total impede DUAS regras para o mesmo mês — que é o certo
-- para originais, e o errado para correções: corrigir agosto é exatamente
-- gravar uma segunda linha com `validFrom` de agosto.
--
-- Parcial em `WHERE "corrigeId" IS NULL` mantém a garantia onde ela importa
-- (uma ORIGINAL por mês, sem ambiguidade sobre qual preço o relatório usa) e
-- libera a cadeia de correções daquele mês.
--
-- ⚠️ O `ON DELETE RESTRICT` não é decoração. Não existe `DELETE` no GRANT do
-- `zyma_admin`, então ele nunca deveria ser exercido — e é justamente por isso
-- que ele fica: se alguém um dia conceder `DELETE`, apagar uma regra corrigida
-- deixaria a correção órfã, apontando para um engano que sumiu. A cadeia
-- perderia o começo, e com ele a explicação.
-- ----------------------------------------------------------------------------

ALTER TABLE "CompanyCostRule" ADD COLUMN "corrigeId" TEXT;

ALTER TABLE "CompanyCostRule"
  ADD CONSTRAINT "CompanyCostRule_corrigeId_fkey"
  FOREIGN KEY ("corrigeId") REFERENCES "CompanyCostRule"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE INDEX "CompanyCostRule_corrigeId_idx" ON "CompanyCostRule"("corrigeId");

-- O único TOTAL sai; o PARCIAL entra no lugar.
DROP INDEX IF EXISTS "CompanyCostRule_key_validFrom_key";

CREATE UNIQUE INDEX "CompanyCostRule_key_validFrom_original_key"
  ON "CompanyCostRule"("key", "validFrom")
  WHERE "corrigeId" IS NULL;

-- ----------------------------------------------------------------------------
-- Sem GRANT novo: a coluna entra numa tabela que o `zyma_admin` já pode ler e
-- inserir, e que o `zyma_app` não pode tocar. `ALTER TABLE ... ADD COLUMN` não
-- dispara o `ALTER DEFAULT PRIVILEGES`, então a armadilha das oito vezes
-- anteriores não se aplica aqui — o guard confirma.
-- ----------------------------------------------------------------------------
