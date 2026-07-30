-- A-2 (achado 🔵 do gate de QA do Sprint 1): o default do banco era PENDENTE,
-- mas PENDENTE significa "enfileirado para extração". No Sprint 1 (sem pipeline)
-- e em qualquer caminho que esqueça de setar o campo, isso criava um registro
-- que PARECIA enfileirado sem estar. O default honesto é SEM_EXTRACAO; o Sprint 2
-- transiciona explicitamente para PENDENTE ao enfileirar de fato.

-- AlterTable
ALTER TABLE "ImportedRecord" ALTER COLUMN "extractionState" SET DEFAULT 'SEM_EXTRACAO';
