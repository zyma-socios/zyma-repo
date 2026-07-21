import { NextResponse, type NextRequest } from "next/server";
import { Receiver } from "@upstash/qstash";
import { ClinicalExportJobPayloadSchema } from "@repo/contracts";
import { withTenant } from "@repo/db";
import { prisma } from "@repo/db";
import { buildClinicPackage } from "@/lib/export-package";
import { listPatientIds } from "@/lib/clinical-export";
import { buildStorage, internalWorkerSecret } from "@/lib/scribe-services";

export const maxDuration = 300; // varrer o acervo e puxar PDFs demora

/** Validade do pacote pronto. Curto: é o prontuário inteiro num arquivo só. */
const RESULT_TTL_MS = 24 * 60 * 60 * 1000;

/**
 * Worker do export clínico (Épico 23) — monta o zip da clínica inteira.
 *
 * Mesma confiança do worker do scribe: assinatura QStash em produção, segredo
 * interno só em dev. O `tenantId` do payload só é usado DEPOIS dessa
 * validação, e mesmo assim o job precisa existir dentro dele (RLS) — um
 * payload forjado com o tenant de outra clínica não acha job nenhum.
 */
async function isTrusted(req: NextRequest, rawBody: string): Promise<boolean> {
  const signature = req.headers.get("upstash-signature");
  if (signature && process.env.QSTASH_CURRENT_SIGNING_KEY) {
    const receiver = new Receiver({
      currentSigningKey: process.env.QSTASH_CURRENT_SIGNING_KEY,
      nextSigningKey: process.env.QSTASH_NEXT_SIGNING_KEY ?? "",
    });
    try {
      // Mesma constante do publisher, não `req.url` — ver o comentário longo
      // em /api/worker/scribe: atrás de proxy as duas divergem e todo job
      // cairia em 401.
      const expectedUrl = `${process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000"}/api/worker/export`;
      return await receiver.verify({ signature, body: rawBody, url: expectedUrl });
    } catch {
      return false;
    }
  }
  if (process.env.NODE_ENV !== "production") {
    return req.headers.get("x-zyma-internal") === internalWorkerSecret();
  }
  return false;
}

export async function POST(req: NextRequest) {
  const rawBody = await req.text();
  if (!(await isTrusted(req, rawBody))) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const parsed = ClinicalExportJobPayloadSchema.safeParse(JSON.parse(rawBody));
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid_job" }, { status: 400 });
  }
  const { tenantId, jobId } = parsed.data;

  /*
   * Só um job PENDENTE vira PROCESSANDO, e a transição é condicional no
   * `updateMany` — o QStash reentrega com retry, e sem isto uma reentrega
   * refaria a varredura inteira por cima de um job já concluído.
   */
  const claimed = await withTenant(tenantId, (tx) =>
    tx.clinicalExportJob.updateMany({
      where: { id: jobId, status: "PENDENTE" },
      data: { status: "PROCESSANDO" },
    }),
  );
  if (claimed.count === 0) {
    return NextResponse.json({ ok: true, skipped: "job já processado" });
  }

  try {
    const org = await prisma.organization.findUnique({ where: { id: tenantId } });
    const clinicName = org?.name ?? "Clínica";

    const patientIds = await listPatientIds(tenantId);
    await withTenant(tenantId, (tx) =>
      tx.clinicalExportJob.update({
        where: { id: jobId },
        data: { total: patientIds.length },
      }),
    );

    const pkg = await buildClinicPackage(
      tenantId,
      clinicName,
      patientIds,
      buildStorage(),
      async (done) => {
        await withTenant(tenantId, (tx) =>
          tx.clinicalExportJob.update({ where: { id: jobId }, data: { done } }),
        );
      },
    );

    const key = `exports/${tenantId}/clinica/${jobId}.zip`;
    await buildStorage().putObject({ key, contentType: "application/zip" }, pkg.bytes);

    await withTenant(tenantId, async (tx) => {
      await tx.clinicalExportJob.update({
        where: { id: jobId },
        data: {
          status: "PRONTA",
          done: patientIds.length,
          resultKey: key,
          resultName: pkg.fileName,
          sizeBytes: pkg.bytes.byteLength,
          expiresAt: new Date(Date.now() + RESULT_TTL_MS),
          finishedAt: new Date(),
        },
      });
      await tx.auditLog.create({
        data: {
          tenantId,
          userId: null,
          action: "clinical_export.clinic_ready",
          metadata: {
            jobId,
            patients: patientIds.length,
            sizeBytes: pkg.bytes.byteLength,
            missingFiles: pkg.missingFiles.length,
          },
        },
      });
    });

    return NextResponse.json({ ok: true, patients: patientIds.length });
  } catch (e) {
    console.error("[worker:export] falhou:", e);
    // A mensagem guardada é genérica de propósito: `error` acaba em tela, e
    // stack de banco não é assunto de quem só quer o próprio prontuário.
    await withTenant(tenantId, (tx) =>
      tx.clinicalExportJob.update({
        where: { id: jobId },
        data: {
          status: "FALHOU",
          error: "Falha ao montar o pacote.",
          finishedAt: new Date(),
        },
      }),
    ).catch(() => undefined);
    return NextResponse.json({ error: "export_failed" }, { status: 500 });
  }
}
