-- CreateEnum
CREATE TYPE "EncounterType" AS ENUM ('CONSULTA', 'PROCEDIMENTO', 'EXAME', 'PERSONALIZADO');

-- AlterTable
--
-- Encontros que já existiam viram CONSULTA: era o único fluxo possível antes
-- do Épico 29. O DEFAULT resolve a migração de dado sem UPDATE — a coluna
-- nasce preenchida em toda linha existente.
ALTER TABLE "ConsultationSession" ADD COLUMN     "type" "EncounterType" NOT NULL DEFAULT 'CONSULTA';


-- ─────────────────────────────────────────────────────────────────────────
-- Remoção da coluna "Alta" do kanban de pacientes (Épico 29).
--
-- Decisão da reunião de 23/07 e confirmada em 23/07: o prontuário passa a ser
-- o registro central, e a coluna "Alta" contava a mesma história pior.
--
-- Isto MOVE PACIENTE, então as três travas abaixo importam:
--
--   1. só mexe em coluna cujo nome ainda é exatamente 'Alta' — clínica que
--      renomeou deu outro significado para ela e fica de fora;
--   2. só remove se sobrar pelo menos uma coluna no tenant — kanban com zero
--      colunas não tem para onde arrastar ninguém;
--   3. os pacientes vão para a ÚLTIMA coluna restante (maior `order`), que é
--      onde "Alta" ficava. Ninguém volta para o começo do funil.
--
-- `stageId` é ON DELETE SET NULL, então sem o UPDATE os pacientes ficariam
-- órfãos de coluna em vez de irem para algum lugar. O UPDATE tem que vir
-- ANTES do DELETE.
-- ─────────────────────────────────────────────────────────────────────────

-- As colunas "Alta" removíveis: nome exato, e o tenant tem outra coluna.
CREATE TEMP TABLE "_alta_removivel" AS
SELECT
  s."id"       AS "stageId",
  s."tenantId" AS "tenantId",
  (
    SELECT o."id"
    FROM "PatientStage" o
    WHERE o."tenantId" = s."tenantId"
      AND o."id" <> s."id"
    ORDER BY o."order" DESC, o."id" DESC
    LIMIT 1
  ) AS "destinoId"
FROM "PatientStage" s
WHERE s."name" = 'Alta';

DELETE FROM "_alta_removivel" WHERE "destinoId" IS NULL;

-- 1. Move os pacientes para a última coluna restante do mesmo tenant.
UPDATE "Patient" p
SET "stageId" = r."destinoId"
FROM "_alta_removivel" r
WHERE p."stageId" = r."stageId";

-- 2. Só então apaga a coluna.
DELETE FROM "PatientStage" s
USING "_alta_removivel" r
WHERE s."id" = r."stageId";

DROP TABLE "_alta_removivel";
