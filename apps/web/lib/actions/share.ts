"use server";

import { createHash, randomBytes, randomInt } from "node:crypto";
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { prisma, withTenant, withShareToken } from "@repo/db";
import {
  CreateShareLinkSchema,
  ValidateShareAccessSchema,
  can,
  type DocumentKind,
  type ShareScope,
  type StructuredProntuario,
} from "@repo/contracts";
import { requireAppContext } from "@/lib/app-context";
import { buildStorage } from "@/lib/scribe-services";
import { rateLimit } from "@/lib/rate-limit";

/**
 * Compartilhamento com o paciente (analise-compartilhamento-paciente.md):
 * token 128-bit (só o HASH no banco), 2º fator, expiração, revogação e cada
 * tentativa logada. PatientShareLink tem RLS com dupla policy (B41): as
 * operações da clínica passam por `tenant_isolation` (withTenant) e o lookup
 * anônimo do portal por `public_token_lookup` (withShareToken, guc
 * app.share_token = tokenHash). O conteúdo do escopo sai via withTenant SÓ após
 * validação completa.
 */

type ActionResult<T = undefined> =
  | { ok: true; data?: T }
  | { ok: false; error: string };

const sha256 = (v: string) => createHash("sha256").update(v).digest("hex");
const onlyDigits = (v: string) => v.replace(/\D/g, "");

export async function createShareLink(
  input: unknown,
): Promise<
  ActionResult<{
    url: string;
    code: string | null;
    linkId: string;
    /** Algum documento deste share foi assinado pelo mock — avise o médico. */
    temDocumentoSemValidade: boolean;
  }>
> {
  const ctx = await requireAppContext();
  if (!can(ctx.memberRole, "share", "create")) {
    return { ok: false, error: "Somente profissionais de saúde compartilham o prontuário." };
  }

  const parsed = CreateShareLinkSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }
  const { patientId, entryId, scope, expiresInDays, secondFactorType } = parsed.data;

  // O portal /p/[token] resolve o link sem sessão, então patientId/entryId vêm
  // do cliente e precisam ser validados SOB o tenant antes de virar link público
  // (Épico 14, 5.3). Sem isto dava para publicar dado de outra clínica. O RLS
  // (B41) é o backstop: a gravação abaixo passa por withTenant e o WITH CHECK
  // de tenant_isolation barra marcar o link como outra clínica.
  const owned = await withTenant(ctx.tenantId, async (tx) => {
    const patient = await tx.patient.findUnique({
      where: { id: patientId },
      select: { id: true },
    });
    if (!patient) return false;
    if (!entryId) return true;
    // O entry precisa ser DO MESMO paciente: sem amarrar os dois, dava para
    // publicar o registro do paciente Y protegido pelo 2º fator do paciente X.
    const entry = await tx.prontuarioEntry.findFirst({
      where: { id: entryId, draft: { appointment: { patientId } } },
      select: { id: true },
    });
    return !!entry;
  });
  if (!owned) return { ok: false, error: "Paciente ou registro não encontrado." };

  // 2º fator: código de 6 dígitos (o médico comunica ao paciente) OU
  // data de nascimento (exige cadastro com nascimento preenchido).
  let code: string | null = null;
  let secondFactorHash: string;
  if (secondFactorType === "CODIGO") {
    code = String(randomInt(100000, 999999));
    secondFactorHash = sha256(code);
  } else {
    const patient = await withTenant(ctx.tenantId, (tx) =>
      tx.patient.findUnique({ where: { id: patientId }, select: { birthDate: true } }),
    );
    if (!patient?.birthDate) {
      return {
        ok: false,
        error: "Paciente sem data de nascimento cadastrada. Use o código de 6 dígitos.",
      };
    }
    secondFactorHash = sha256(
      onlyDigits(patient.birthDate.toISOString().slice(0, 10).split("-").reverse().join("")),
    );
  }

  const token = randomBytes(16).toString("base64url"); // 128 bits
  // withTenant: PatientShareLink tem RLS (B41) — a escrita precisa do contexto
  // de tenant para satisfazer o WITH CHECK de tenant_isolation.
  const link = await withTenant(ctx.tenantId, (tx) =>
    tx.patientShareLink.create({
      data: {
        tenantId: ctx.tenantId,
        patientId,
        entryId: entryId ?? null,
        scope,
        tokenHash: sha256(token),
        secondFactorType,
        secondFactorHash,
        expiresAt: new Date(Date.now() + expiresInDays * 86_400_000),
        createdBy: ctx.userId,
      },
    }),
  );
  await withTenant(ctx.tenantId, (tx) =>
    tx.auditLog.create({
      data: {
        tenantId: ctx.tenantId,
        userId: ctx.userId,
        action: "share.created",
        metadata: { linkId: link.id, patientId, scope, expiresInDays, secondFactorType },
      },
    }),
  );

  /*
   * 🔴 "Avisar ANTES" — caso alternativo da feature 2.2 do sprint 2 da
   * SPEC-ICP-CERTILLION, e o "antes" é a palavra que importa.
   *
   * O share serve o PDF ASSINADO (`signedPdfKey ?? pdfKey`). Se a assinatura
   * saiu do mock, o médico está prestes a mandar ao paciente um papel com
   * tarja de teste — e sem este aviso ele descobre pelo paciente, ou pela
   * farmácia. O link JÁ existe quando isto retorna: é aviso, não bloqueio,
   * porque compartilhar documento de teste é legítimo enquanto o produto
   * inteiro está em teste. O que não é legítimo é fazê-lo sem saber.
   *
   * ⚠️ Consulta PRÓPRIA e não reaproveitada do `owned` acima: aquela busca é
   * de autorização (o paciente é desta clínica?) e responder as duas
   * perguntas com uma query faria a próxima mudança numa quebrar a outra.
   */
  const temDocumentoSemValidade = await withTenant(ctx.tenantId, async (tx) => {
    const n = await tx.document.count({
      where: {
        patientId,
        signedPdfKey: { not: null },
        signatureAdapter: "mock",
        ...(scope === "PRONTUARIO" && entryId ? { entryId } : {}),
      },
    });
    return n > 0;
  });

  const base = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
  return {
    ok: true,
    data: {
      url: `${base}/p/${token}`,
      code,
      linkId: link.id,
      temDocumentoSemValidade,
    },
  };
}

export async function revokeShareLink(linkId: string): Promise<ActionResult> {
  const ctx = await requireAppContext();
  if (!can(ctx.memberRole, "share", "revoke")) {
    return { ok: false, error: "Somente profissionais de saúde revogam compartilhamentos." };
  }
  // withTenant: sob RLS (B41), tenant_isolation já filtra por tenant — o filtro
  // explícito de tenantId vira defesa em profundidade, não a única barreira.
  const res = await withTenant(ctx.tenantId, (tx) =>
    tx.patientShareLink.updateMany({
      where: { id: linkId, tenantId: ctx.tenantId, revokedAt: null },
      data: { revokedAt: new Date() },
    }),
  );
  if (res.count === 0) return { ok: false, error: "Link não encontrado ou já revogado." };
  await withTenant(ctx.tenantId, (tx) =>
    tx.auditLog.create({
      data: {
        tenantId: ctx.tenantId,
        userId: ctx.userId,
        action: "share.revoked",
        metadata: { linkId },
      },
    }),
  );
  revalidatePath("/", "layout");
  return { ok: true };
}

/* ── Acesso público (rota /p/[token]) ─────────────────────────────────── */

export interface SharedContent {
  patientName: string;
  clinicName: string;
  scope: ShareScope;
  expiresAt: string;
  documents: {
    title: string;
    kind: DocumentKind;
    url: string;
    /** Assinado pelo mock: o arquivo NÃO tem validade jurídica. */
    semValidade: boolean;
  }[];
  orientacoes: string | null;
  prontuario: StructuredProntuario | null;
}

export async function validateShareAccess(
  input: unknown,
): Promise<ActionResult<SharedContent>> {
  const parsed = ValidateShareAccessSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Informe o código de verificação." };
  const { token, secondFactor } = parsed.data;

  const hdrs = await headers();
  const ip = (hdrs.get("x-forwarded-for") ?? "local").split(",")[0]!.trim();
  /*
   * "write"/fail-closed — julgamento próprio, não herdado do admin (não há
   * call-site anônimo lá).
   *
   * Esta rota não tem sessão, então não é "leitura degradável" no sentido em
   * que `kind: "read"` existe para o resto do arquivo: é o ÚNICO freio contra
   * um script tentando `token`+`secondFactor` em sequência para acessar
   * documento clínico de um paciente pelo link público. Não há segunda
   * camada (sem 2FA de verdade, sem CAPTCHA) segurando essa porta — ao
   * contrário do `csp-report`, cuja queda só custa telemetria perdida, aqui
   * a queda do Upstash reabriria uma janela de força bruta sobre PHI. Por
   * isso fica no lado fail-closed apesar de não mexer em dinheiro nem em
   * conta: a classe de risco (PHI sem outra defesa) pesa mais que a
   * ausência de um "dono" identificável para recusar.
   */
  if (
    !(await rateLimit(`share:${token.slice(0, 8)}:${ip}`, {
      max: 8,
      windowMs: 15 * 60_000,
      kind: "write",
    }))
  ) {
    return { ok: false, error: "Muitas tentativas. Aguarde alguns minutos." };
  }

  // Lookup anônimo do portal: sem sessão, logo sem tenant. withShareToken seta
  // app.share_token = tokenHash e a policy public_token_lookup (B41) libera o
  // SELECT só da linha desse hash — no máximo uma, nunca a tabela toda.
  const tokenHash = sha256(token);
  const link = await withShareToken(tokenHash, (tx) =>
    tx.patientShareLink.findUnique({ where: { tokenHash } }),
  );

  // O log de acesso é escrito SOB o tenant do link (withTenant), não pelo client
  // base cru. Com o pai (PatientShareLink) sob RLS (B41), escrever a trilha no
  // contexto do próprio tenant do link é o caminho fail-closed: satisfaz o
  // isolamento sem abrir exceção para o client base. O linkId vem SEMPRE de um
  // link já resolvido, então há sempre um tenant conhecido.
  const log = (success: boolean) =>
    link
      ? withTenant(link.tenantId, (tx) =>
          tx.shareAccessLog.create({ data: { shareLinkId: link.id, ip, success } }),
        )
      : Promise.resolve(null);

  if (!link || link.revokedAt || link.expiresAt < new Date()) {
    await log(false);
    return { ok: false, error: "Link inválido, expirado ou revogado." };
  }

  // 2º fator: código de 6 dígitos OU data de nascimento — ambos comparados
  // como só-dígitos hasheados, então a checagem é uma só.
  const factorOk = sha256(onlyDigits(secondFactor)) === link.secondFactorHash;
  if (!factorOk) {
    await log(false);
    return { ok: false, error: "Verificação incorreta. Confira e tente de novo." };
  }
  await log(true);

  // Validado: agora sim o conteúdo do escopo, via withTenant (RLS).
  const storage = buildStorage();
  const content = await withTenant(link.tenantId, async (tx) => {
    const [patient, org, docs, entry] = await Promise.all([
      tx.patient.findUnique({ where: { id: link.patientId }, select: { name: true } }),
      prisma.organization.findUnique({
        where: { id: link.tenantId },
        select: { name: true },
      }),
      tx.document.findMany({
        where: { patientId: link.patientId, ...(link.entryId ? { entryId: link.entryId } : {}) },
        orderBy: { createdAt: "desc" },
        take: 20,
      }),
      link.entryId
        ? tx.prontuarioEntry.findUnique({ where: { id: link.entryId } })
        : Promise.resolve(null),
    ]);

    const documents = await Promise.all(
      docs.map(async (d) => ({
        title: d.title,
        kind: d.kind,
        // Épico 5: o paciente recebe a versão ASSINADA quando ela existir.
        url: (await storage.getDownloadUrl(d.signedPdfKey ?? d.pdfKey, 600)).url,
        /*
         * 🔴 O share serve o ASSINADO, e um assinado por mock não vale nada
         * (sprint 2 da SPEC-ICP-CERTILLION, caso alternativo da 2.2).
         *
         * Quem abre esta página é o PACIENTE — a pessoa com menos condição de
         * saber que aquele PDF é de teste, e a que levaria o papel à farmácia.
         * O PDF já sai com a tarja, mas a tarja está DENTRO do arquivo: quem
         * só olha a lista de links não vê nada.
         *
         * ⚠️ Lê a COLUNA e nunca a env: um documento assinado pelo mock
         * durante o beta continua marcado depois de a Certillion real entrar.
         * `null` (anterior à migration do sprint 2) é "não sabemos" e NÃO
         * marca — marcar por suposição carimbaria o acervo inteiro.
         */
        semValidade:
          !!d.signedPdfKey &&
          (d as { signatureAdapter?: string | null }).signatureAdapter === "mock",
      })),
    );

    const structured = (entry?.content ?? null) as StructuredProntuario | null;
    return {
      patientName: patient?.name ?? "Paciente",
      clinicName: org?.name ?? "Clínica",
      scope: link.scope,
      expiresAt: link.expiresAt.toISOString(),
      documents,
      orientacoes:
        link.scope !== "DOCUMENTOS" && structured
          ? [structured.conduta, structured.observacoes].filter(Boolean).join("\n\n") || null
          : null,
      prontuario: link.scope === "PRONTUARIO" ? structured : null,
    } satisfies SharedContent;
  });

  await withTenant(link.tenantId, (tx) =>
    tx.auditLog.create({
      data: {
        tenantId: link.tenantId,
        action: "share.accessed",
        metadata: { linkId: link.id, ip },
      },
    }),
  );

  return { ok: true, data: content };
}
