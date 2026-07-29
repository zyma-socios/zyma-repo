-- Arquivar paciente (soft delete). Some do board mas o prontuário permanece
-- (retenção CFM 20 anos). Hard delete continua sendo `patient.delete` normal e
-- só é permitido pela aplicação quando nada está vinculado ao paciente.
ALTER TABLE "Patient" ADD COLUMN "archived" BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX "Patient_tenantId_archived_idx" ON "Patient"("tenantId", "archived");
