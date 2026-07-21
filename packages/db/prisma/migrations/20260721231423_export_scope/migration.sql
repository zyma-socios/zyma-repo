-- CreateEnum
CREATE TYPE "ExportScopeKind" AS ENUM ('PACIENTE', 'CLINICA');

-- AlterTable
ALTER TABLE "ClinicalExportJob" ADD COLUMN     "patientId" TEXT,
ADD COLUMN     "scope" "ExportScopeKind" NOT NULL DEFAULT 'CLINICA';
