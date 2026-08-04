import { Prisma } from "@prisma/client";
import { withTenant } from "../tenant";

/**
 * Teto DURÁVEL de exportação de acervo clínico (B38).
 *
 * ─────────────────────────────────────────────────────────────────────────
 * POR QUE ISTO EXISTE, E NÃO SÓ O `rateLimit()` EM MEMÓRIA
 *
 * O teto de export (paciente 5/h, clínica 1/24h) era imposto SÓ pelo
 * `rateLimit()` de `apps/web/lib/rate-limit.ts` — um `Map` de escopo de módulo.
 * Na Vercel isso é uma armadilha: são N lambdas, e o cold start zera o `Map`.
 * O teto "1 acervo inteiro por dia" virava "1 por instância por dia" — ou seja,
 * Nx/dia. Como export é a leitura mais ampla do sistema (um zip com o
 * prontuário de TODOS os pacientes), afrouxar a taxa é afrouxar o vetor de
 * exfiltração e o custo de S3/compute no free tier.
 *
 * A correção conta linhas de `ClinicalExportJob` no Postgres, sob RLS, dentro
 * da janela. O banco é único para todas as instâncias — então o teto volta a
 * valer para o tenant inteiro, não por lambda. O `Map` continua na frente como
 * primeira barreira barata (defesa em profundidade), mas a GARANTIA é aqui.
 *
 * Depende de duas invariantes já verdadeiras no código:
 *  1. Todo export bem-sucedido cria uma linha em `ClinicalExportJob` (o de
 *     paciente nasce PRONTA; o de clínica nasce PENDENTE).
 *  2. Nenhuma rotina de produção APAGA essas linhas — o expurgo do bucket só
 *     muda o status para EXPIRADA. Por isso a contagem por `createdAt` é
 *     confiável dentro da janela, independente do status.
 */

export type ExportScopeKind = "PACIENTE" | "CLINICA";

/**
 * Conta os jobs de export do tenant, no mesmo escopo, criados dentro da janela.
 *
 * É o coração do teto durável — a lógica isolável e testável. `tx` já vem com
 * `app.current_tenant` setado (via `withTenant`), então o RLS garante que só as
 * linhas do próprio tenant entram na conta: um `where` de tenant esquecido aqui
 * não vaza a contagem de outra clínica.
 *
 * `patientId` é opcional de propósito. O teto de paciente hoje é por TENANT
 * (a chave em memória sempre foi `export:patient:<tenant>`, não por paciente),
 * então o chamador NÃO passa `patientId` e conta todos os PACIENTE do tenant.
 * O parâmetro fica disponível caso o teto passe a ser por paciente no futuro.
 */
export async function countExportsInWindow(
  tx: Prisma.TransactionClient,
  params: { scope: ExportScopeKind; since: Date; patientId?: string | null },
): Promise<number> {
  return tx.clinicalExportJob.count({
    where: {
      scope: params.scope,
      createdAt: { gte: params.since },
      ...(params.patientId ? { patientId: params.patientId } : {}),
    },
  });
}

/**
 * Verifica, de forma durável, se o tenant ainda pode exportar UM paciente.
 *
 * Barreira, não reserva: a linha do export de paciente só nasce depois de o
 * pacote ser montado e subir ao storage (é caro), longe demais desta checagem
 * para caber na mesma transação. Então o que esta função fecha é o teto ENTRE
 * instâncias e através de cold starts — que é exatamente o furo do B38. Sobra
 * de fora uma janela de corrida estreita: um punhado de requisições disparadas
 * no mesmo instante pode contar todas abaixo do teto e passar junto,
 * excedendo-o pelo número de requisições simultâneas. Para um throttle de 5/h
 * anti-exfiltração isso é tolerável, e o `Map` em memória ainda apara a rajada
 * na mesma instância. O caso que de fato importa fechar contra corrida — o
 * 1/24h da clínica — é tratado por `reserveClinicExportSlot`, com trava.
 */
export async function isPatientExportWithinLimit(
  tenantId: string,
  params: { windowMs: number; max: number },
): Promise<boolean> {
  return withTenant(tenantId, async (tx) => {
    const since = new Date(Date.now() - params.windowMs);
    const recent = await countExportsInWindow(tx, { scope: "PACIENTE", since });
    return recent < params.max;
  });
}

export type ClinicExportReservation =
  | { outcome: "created"; jobId: string }
  | { outcome: "existing"; jobId: string }
  | { outcome: "rate_limited" };

/**
 * Reserva — de forma atômica e durável — o slot de export da CLÍNICA INTEIRA,
 * criando o job se couber no teto de 1/24h.
 *
 * Faz numa única transação, sob uma trava de tenant+escopo, tudo o que precisa
 * ser indivisível:
 *  1. `pg_advisory_xact_lock` serializa duas requisições simultâneas da MESMA
 *     clínica. Sem a trava, as duas contam 0 e as duas criam — o teto de 1/24h
 *     viraria 2. A trava é de transação (xact-level): solta sozinha no commit
 *     ou rollback e, por ser xact e não session, é segura sob o pooler do Neon
 *     (PgBouncer em modo transação), diferente de `pg_advisory_lock` de sessão.
 *  2. Idempotência do clique duplo: um job já em andamento (PENDENTE/
 *     PROCESSANDO) devolve o mesmo id, não um segundo job.
 *  3. Conta os CLINICA criados na janela; se atingiu o teto, recusa.
 *  4. Só então cria o job + a trilha de auditoria, na mesma transação — assim
 *     não há job sem trilha nem contagem que enxergue meio-caminho.
 *
 * O `enqueue` fica FORA daqui de propósito: não se segura a trava durante uma
 * chamada de rede. Se o enqueue falhar depois, o job continua PENDENTE e a
 * próxima tentativa cai na idempotência do item 2.
 */
export async function reserveClinicExportSlot(
  tenantId: string,
  params: { requestedBy: string; windowMs: number; max: number },
): Promise<ClinicExportReservation> {
  return withTenant(tenantId, async (tx) => {
    // A chave da trava carrega o tenant → só serializa requisições da mesma
    // clínica; clínicas diferentes não esperam umas pelas outras.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`export:CLINICA:${tenantId}`}))`;

    const existing = await tx.clinicalExportJob.findFirst({
      where: { scope: "CLINICA", status: { in: ["PENDENTE", "PROCESSANDO"] } },
      select: { id: true },
    });
    if (existing) return { outcome: "existing", jobId: existing.id };

    const since = new Date(Date.now() - params.windowMs);
    const recent = await countExportsInWindow(tx, { scope: "CLINICA", since });
    if (recent >= params.max) return { outcome: "rate_limited" };

    const created = await tx.clinicalExportJob.create({
      data: { tenantId, scope: "CLINICA", requestedBy: params.requestedBy },
      select: { id: true },
    });
    await tx.auditLog.create({
      data: {
        tenantId,
        userId: params.requestedBy,
        action: "clinical_export.clinic_requested",
        metadata: { jobId: created.id },
      },
    });
    return { outcome: "created", jobId: created.id };
  });
}
