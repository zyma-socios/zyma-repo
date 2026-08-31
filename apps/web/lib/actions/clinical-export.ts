"use server";

import { revalidatePath } from "next/cache";
import {
  CLINIC_EXPORT_RATE_LIMIT,
  EXPORT_LINK_TTL_SECONDS,
  EXPORT_RATE_LIMIT,
  RequestPatientExportSchema,
  can,
} from "@repo/contracts";
import {
  isPatientExportWithinLimit,
  reserveClinicExportSlot,
  withTenant,
} from "@repo/db";
import { exportFailureMessage } from "@repo/core";
import { requireAppContext, type AppContext } from "@/lib/app-context";
import { buildQueue, buildStorage } from "@/lib/scribe-services";
import { buildPatientPackage } from "@/lib/export-package";
import { rateLimit } from "@/lib/rate-limit";

type ActionResult<T = undefined> =
  | { ok: true; data?: T }
  | { ok: false; error: string };

/**
 * Quanto o zip de um paciente sobrevive no bucket. Curto de propósito: o link
 * presigned já saiu na mesma resposta que o criou, então o arquivo só precisa
 * durar o download. Uma hora cobre uma conexão ruim com folga.
 */
const PATIENT_ARTIFACT_TTL_MS = 60 * 60 * 1000;

/**
 * Mensagens do teto de export, compartilhadas entre a primeira barreira (o
 * `rateLimit()`, sobre Upstash Redis) e o teto durável no banco (B38). As
 * duas camadas recusam com a MESMA frase — para o usuário, é o mesmo limite,
 * não importa qual delas disparou.
 */
const RATE_LIMIT_MESSAGES = {
  clinic:
    "Já existe uma exportação recente. O acervo completo pode ser exportado uma vez por dia.",
  patient: "Muitas exportações seguidas. Tente novamente daqui a pouco.",
} as const;

/**
 * Exportação de registro clínico (Épico 23) — LGPD art. 18, V e VI.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * QUEM PODE EXPORTAR, E POR QUÊ ASSIM
 *
 * A matriz do Épico 14 é deliberada: **ADMIN não lê conteúdo clínico** (só
 * `prontuario:read_metadata`), e SECRETARIA não lê nem isso. Um export é
 * leitura de conteúdo — a mais completa que existe no sistema. Então:
 *
 * - **Por paciente:** exige `prontuario:read_content` → só MEDICO.
 * - **Clínica inteira:** exige `billing:manage` **E** `prontuario:read_content`.
 *
 * O segundo caso merece explicação, porque é a regra que mais restringe. A
 * portabilidade da clínica inteira aparece no cancelamento, e quem cancela é
 * ADMIN. Seria natural liberar para ADMIN — e seria um furo: um gestor
 * administrativo passaria a extrair, num zip, o conteúdo clínico de TODOS os
 * pacientes, exatamente o que a matriz nega a ele em qualquer outra tela.
 * Numa clínica SOLO o dono é `ADMIN,MEDICO` e nada muda. Numa clínica maior,
 * é preciso alguém com responsabilidade clínica — que é quem o CFM
 * responsabiliza pela guarda do prontuário de qualquer forma.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * O ARTEFATO É PHI CONCENTRADO
 *
 * Um zip do prontuário inteiro é o pior raio de alcance do sistema num único
 * arquivo. Por isso: chave de storage escopada ao tenant, link presigned de 15
 * minutos, `expiresAt` na linha do job, rate limit, e `AuditLog` em TODA
 * exportação — sem trilha, export é achado de auditoria LGPD.
 */

/** Guarda comum: contexto + papel + limite de taxa. */
async function guard(
  kind: "patient" | "clinic",
): Promise<{ ok: true; ctx: AppContext } | { ok: false; error: string }> {
  /*
   * ⚠️ `skipBillingGate` é OBRIGATÓRIO aqui, e é o ponto mais fácil de errar
   * deste épico.
   *
   * O gate de assinatura redireciona para /ajustes/cobranca quando a clínica
   * está inadimplente ou cancelada. Sem o skip, a exportação morre exatamente
   * na hora em que ela é indispensável: depois que a assinatura cai — e é o
   * próprio diálogo de cancelamento que manda a pessoa exportar antes de sair.
   * Ficaria um beco: "leve seus dados" numa tela que bloqueia levar os dados.
   *
   * Legalmente também não há escolha. O art. 18 da LGPD não tem cláusula de
   * adimplência, e a Resolução CFM 1.821/2007 obriga a clínica a guardar o
   * prontuário por 20 anos — a obrigação sobrevive à assinatura, então o
   * acesso ao próprio registro tem que sobreviver junto.
   *
   * Não abre nada além disso: os dois `can()` abaixo continuam valendo, e o
   * dado alcançável é o da própria clínica.
   */
  const ctx = await requireAppContext({ skipBillingGate: true, allowSuspendedTenant: true });

  if (!can(ctx.memberRole, "prontuario", "read_content")) {
    return {
      ok: false,
      error:
        "Exportar prontuário exige acesso ao conteúdo clínico — peça a um profissional de saúde da clínica.",
    };
  }
  if (kind === "clinic" && !can(ctx.memberRole, "billing", "manage")) {
    return {
      ok: false,
      error: "Só quem administra a clínica pode exportar o acervo inteiro.",
    };
  }

  /*
   * PRIMEIRA barreira, não a garantia (B10, sobre Upstash Redis desde
   * 31/08/2026 — compartilhado entre TODAS as instâncias, fail-closed nesta
   * rota por ser `kind: "write"` em `EXPORT_RATE_LIMIT`/`CLINIC_EXPORT_RATE_LIMIT`).
   * O teto que de fato vale é o durável no Postgres, imposto depois desta
   * guarda (`isPatientExportWithinLimit` / `reserveClinicExportSlot`) — ele é
   * quem sobrevive mesmo que este primeiro filtro falhe de algum jeito. A
   * chave inclui o tenant: o teto é da clínica, não da pessoa — trocar de
   * usuário não zera o contador.
   */
  const limit = kind === "clinic" ? CLINIC_EXPORT_RATE_LIMIT : EXPORT_RATE_LIMIT;
  if (!(await rateLimit(`export:${kind}:${ctx.tenantId}`, limit))) {
    return { ok: false, error: RATE_LIMIT_MESSAGES[kind] };
  }
  return { ok: true, ctx };
}

/**
 * Exporta o registro de UM paciente. Síncrono: cabe numa request.
 * Devolve um link curto — o zip vai para o storage, não pela resposta da action.
 */
export async function exportPatientRecord(
  input: unknown,
): Promise<ActionResult<{ url: string; fileName: string }>> {
  const g = await guard("patient");
  if (!g.ok) return g;
  const { ctx } = g;

  const parsed = RequestPatientExportSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Paciente inválido." };
  const { patientId } = parsed.data;

  // Teto durável (B38), antes de montar o pacote (que é caro): conta os exports
  // de paciente deste tenant na última hora no banco, então o teto sobrevive ao
  // cold start do Map. Continua por TENANT, como sempre foi a chave em memória.
  if (
    !(await isPatientExportWithinLimit(ctx.tenantId, {
      windowMs: EXPORT_RATE_LIMIT.windowMs,
      max: EXPORT_RATE_LIMIT.max,
    }))
  ) {
    return { ok: false, error: RATE_LIMIT_MESSAGES.patient };
  }

  try {
    const storage = buildStorage();
    const pkg = await buildPatientPackage(ctx.tenantId, ctx.clinicName, patientId, storage);
    // `null` aqui é paciente inexistente OU de outra clínica — o motor lê sob
    // RLS, então os dois casos são indistinguíveis por desenho.
    if (!pkg) return { ok: false, error: "Paciente não encontrado." };

    const key = `exports/${ctx.tenantId}/paciente/${patientId}-${Date.now()}.zip`;
    await storage.putObject({ key, contentType: "application/zip" }, pkg.bytes);

    await withTenant(ctx.tenantId, async (tx) => {
      /*
       * O pacote por paciente também ganha linha, mesmo sendo síncrono e não
       * tendo tela de acompanhamento. O motivo não é a UI: é que só o que tem
       * `expiresAt` é expurgado do bucket depois. Sem esta linha, cada
       * exportação deixaria um zip com prontuário dentro, para sempre.
       *
       * A validade é curta porque o link já foi entregue nesta mesma resposta
       * — o arquivo não precisa sobreviver ao download.
       */
      await tx.clinicalExportJob.create({
        data: {
          tenantId: ctx.tenantId,
          scope: "PACIENTE",
          patientId,
          status: "PRONTA",
          total: 1,
          done: 1,
          resultKey: key,
          resultName: pkg.fileName,
          sizeBytes: pkg.bytes.byteLength,
          expiresAt: new Date(Date.now() + PATIENT_ARTIFACT_TTL_MS),
          requestedBy: ctx.userId,
          finishedAt: new Date(),
        },
      });
      await tx.auditLog.create({
        data: {
          tenantId: ctx.tenantId,
          userId: ctx.userId,
          action: "clinical_export.patient",
          metadata: {
            patientId,
            sizeBytes: pkg.bytes.byteLength,
            missingFiles: pkg.missingFiles.length,
          },
        },
      });
    });

    // Aproveita a passagem para varrer o que já venceu desta clínica.
    void purgeExpiredArtifacts(ctx.tenantId).catch(() => undefined);

    const { url } = await storage.getDownloadUrl(key, EXPORT_LINK_TTL_SECONDS);
    return { ok: true, data: { url, fileName: pkg.fileName } };
  } catch (e) {
    // Mantém o rastro que o diagnóstico procura nos logs da Vercel, mas separa
    // config de falha real e devolve a mensagem certa (B10). Sem isso, "S3 não
    // configurado" virava a mesma frase genérica de um erro de dado.
    const unconfigured = (e as { code?: unknown } | null)?.code === "storage.unconfigured";
    console.error(
      unconfigured ? "[export:patient] storage não configurado:" : "[export:patient] falhou:",
      e,
    );
    return { ok: false, error: exportFailureMessage(e) };
  }
}

/**
 * Pede a exportação da CLÍNICA INTEIRA. Assíncrono: cria o job, enfileira e
 * devolve na hora. A tela acompanha por `getClinicExportStatus`.
 */
export async function requestClinicExport(): Promise<ActionResult<{ jobId: string }>> {
  const g = await guard("clinic");
  if (!g.ok) return g;
  const { ctx } = g;

  try {
    /*
     * Teto durável de 1/24h + idempotência do clique duplo + criação do job,
     * TUDO numa transação sob trava de tenant (B38). É aqui que o teto do acervo
     * inteiro deixa de ser por-instância e passa a valer para a clínica: a trava
     * fecha a corrida de duas requisições simultâneas contarem 0 e ambas criarem.
     * O `existing` cobre o clique duplo (job em andamento devolve o mesmo id).
     */
    const reservation = await reserveClinicExportSlot(ctx.tenantId, {
      requestedBy: ctx.userId,
      windowMs: CLINIC_EXPORT_RATE_LIMIT.windowMs,
      max: CLINIC_EXPORT_RATE_LIMIT.max,
    });

    if (reservation.outcome === "rate_limited") {
      return { ok: false, error: RATE_LIMIT_MESSAGES.clinic };
    }
    // Job já em andamento: ele já foi enfileirado quando nasceu. Só devolve o id.
    if (reservation.outcome === "existing") {
      return { ok: true, data: { jobId: reservation.jobId } };
    }

    await buildQueue().enqueueExportJob({ tenantId: ctx.tenantId, jobId: reservation.jobId });
    revalidatePath("/ajustes/cobranca");
    return { ok: true, data: { jobId: reservation.jobId } };
  } catch (e) {
    console.error("[export:clinic] falhou ao enfileirar:", e);
    return { ok: false, error: "Não foi possível iniciar a exportação agora." };
  }
}

export interface ClinicExportStatus {
  id: string;
  status: "PENDENTE" | "PROCESSANDO" | "PRONTA" | "FALHOU" | "EXPIRADA";
  done: number;
  total: number;
  fileName: string | null;
  createdAt: string;
  expiresAt: string | null;
}

/**
 * Apaga do bucket os pacotes vencidos desta clínica e marca o job EXPIRADA.
 *
 * Sem isto, `expiresAt` seria só maquiagem de tela: o link somia da UI e o zip
 * com o prontuário inteiro continuava no bucket para sempre. Uma clínica que
 * exporta toda semana acumularia dezenas de cópias completas do próprio
 * acervo — e cada uma multiplica o estrago de qualquer acesso indevido ao
 * bucket mais tarde.
 *
 * Roda de carona nas leituras de status em vez de depender de cron: é barato
 * (uma query que quase sempre volta vazia) e não cria infra nova para manter.
 * Não substitui a regra de ciclo de vida no bucket, que é a rede de baixo —
 * ver o relatório do épico.
 */
async function purgeExpiredArtifacts(tenantId: string): Promise<void> {
  const vencidos = await withTenant(tenantId, (tx) =>
    tx.clinicalExportJob.findMany({
      where: { status: "PRONTA", expiresAt: { lt: new Date() } },
      select: { id: true, resultKey: true },
    }),
  );
  if (!vencidos.length) return;

  const storage = buildStorage();
  for (const job of vencidos) {
    // Apaga o objeto ANTES de marcar EXPIRADA: se a exclusão falhar, o job
    // segue PRONTA e a próxima passagem tenta de novo. Na ordem inversa, uma
    // falha aqui deixaria o zip órfão no bucket, sem ninguém para reclamá-lo.
    if (job.resultKey) await storage.deleteObject(job.resultKey);
    await withTenant(tenantId, (tx) =>
      tx.clinicalExportJob.update({
        where: { id: job.id },
        data: { status: "EXPIRADA", resultKey: null },
      }),
    );
  }
}

/** Estado do último pedido da clínica — alimenta a tela de acompanhamento. */
export async function getClinicExportStatus(): Promise<ClinicExportStatus | null> {
  const ctx = await requireAppContext({ skipBillingGate: true, allowSuspendedTenant: true }); // ver a nota em guard()
  if (!can(ctx.memberRole, "billing", "manage")) return null;

  await purgeExpiredArtifacts(ctx.tenantId).catch((e) =>
    console.error("[export] falha ao expurgar pacote vencido:", e),
  );

  const job = await withTenant(ctx.tenantId, (tx) =>
    tx.clinicalExportJob.findFirst({
      where: { scope: "CLINICA" },
      orderBy: { createdAt: "desc" },
    }),
  );
  if (!job) return null;

  // Expirado é estado, não erro: o link some, o pedido continua no histórico.
  const expired = job.expiresAt !== null && job.expiresAt.getTime() < Date.now();
  return {
    id: job.id,
    status: expired && job.status === "PRONTA" ? "EXPIRADA" : job.status,
    done: job.done,
    total: job.total,
    fileName: job.resultName,
    createdAt: job.createdAt.toISOString(),
    expiresAt: job.expiresAt?.toISOString() ?? null,
  };
}

/**
 * Link de download do pacote pronto.
 *
 * O papel é revalidado AQUI, não só ao pedir: o job pode ter sido criado por
 * um médico-admin e o link continuaria valendo depois de esse acesso mudar.
 */
export async function getClinicExportUrl(
  jobId: string,
): Promise<ActionResult<{ url: string; fileName: string }>> {
  const ctx = await requireAppContext({ skipBillingGate: true, allowSuspendedTenant: true }); // ver a nota em guard()
  if (
    !can(ctx.memberRole, "billing", "manage") ||
    !can(ctx.memberRole, "prontuario", "read_content")
  ) {
    return { ok: false, error: "Sem permissão para baixar o acervo clínico." };
  }

  const job = await withTenant(ctx.tenantId, (tx) =>
    tx.clinicalExportJob.findFirst({ where: { id: jobId, scope: "CLINICA" } }),
  );
  if (!job || job.status !== "PRONTA" || !job.resultKey) {
    return { ok: false, error: "Exportação não está pronta." };
  }
  if (job.expiresAt && job.expiresAt.getTime() < Date.now()) {
    return { ok: false, error: "Este pacote expirou. Peça uma nova exportação." };
  }

  await withTenant(ctx.tenantId, (tx) =>
    tx.auditLog.create({
      data: {
        tenantId: ctx.tenantId,
        userId: ctx.userId,
        action: "clinical_export.clinic_downloaded",
        metadata: { jobId, sizeBytes: job.sizeBytes },
      },
    }),
  );

  const { url } = await buildStorage().getDownloadUrl(job.resultKey, EXPORT_LINK_TTL_SECONDS);
  return { ok: true, data: { url, fileName: job.resultName ?? "registro-clinico.zip" } };
}
