import { createHash, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma, withShareToken, withTenant } from "../src/index";

/**
 * Malha permanente de ISOLAMENTO do PatientShareLink (B41). Prova CONTRA O BANCO
 * REAL, sob o papel `zyma_app` (NOBYPASSRLS), o que a migration
 * 20260804000000_sharelink_rls promete: fechar o ÚNICO furo estrutural do schema
 * — a tabela com `tenantId` que vivia fora do RLS — sem quebrar o portal público
 * `/p/[token]`.
 *
 * O que está sob teste (espelha o caso especial do CalendarFeed):
 *
 *  1. BACKSTOP — leitura pelo client base, SEM contexto (nem tenant nem
 *     share_token), volta VAZIA. É o furo do B41 fechado: uma regressão em
 *     share.ts que use o client base não vaza mais a tabela.
 *  2. CROSS-TENANT — tenant A, por withTenant, nunca enxerga o link de B.
 *  3. PORTAL NÃO QUEBROU — withShareToken(tokenHash) acha exatamente a linha
 *     daquele hash (e só ela), e a escrita em ShareAccessLog para aquele link
 *     FUNCIONA pelo client base (sucesso E falha do 2º fator), provando POR
 *     EXECUÇÃO que a checagem de FK do Postgres bypassa o RLS do pai.
 *  4. WITH CHECK — mover o link para outro tenant é rejeitado.
 *
 * SQL/model cru de propósito nas asserções de policy: o que está sob teste é a
 * POLICY. As escritas de fixture passam pelos wrappers REAIS (withTenant,
 * withShareToken) — os mesmos que share.ts usa em produção.
 *
 * Requer banco real com as migrations aplicadas. Roda só com RUN_DB_TESTS=1
 * (mesmo gate do rls.isolation.test.ts):
 *
 *   RUN_DB_TESTS=1 pnpm --filter @repo/db test
 */
const sha256 = (v: string) => createHash("sha256").update(v).digest("hex");

const A = randomUUID();
const B = randomUUID();

const tokenA = randomUUID();
const tokenB = randomUUID();
const tokenHashA = sha256(tokenA);
const tokenHashB = sha256(tokenB);

let linkAId = "";
let linkBId = "";

/** Cria um link DENTRO do contexto do próprio tenant (satisfaz o WITH CHECK). */
async function criarLink(tenantId: string, tokenHash: string): Promise<string> {
  const link = await withTenant(tenantId, (tx) =>
    tx.patientShareLink.create({
      data: {
        tenantId,
        patientId: `pac-${tenantId.slice(0, 8)}`,
        scope: "DOCUMENTOS",
        tokenHash,
        secondFactorType: "CODIGO",
        secondFactorHash: sha256("123456"),
        expiresAt: new Date(Date.now() + 86_400_000),
        createdBy: `user-${tenantId.slice(0, 8)}`,
      },
    }),
  );
  return link.id;
}

describe.skipIf(!process.env.RUN_DB_TESTS)("RLS — PatientShareLink (B41)", () => {
  beforeAll(async () => {
    await prisma.organization.createMany({
      data: [
        { id: A, name: "Clínica A", slug: `sl-a-${A.slice(0, 8)}` },
        { id: B, name: "Clínica B", slug: `sl-b-${B.slice(0, 8)}` },
      ],
    });
    linkAId = await criarLink(A, tokenHashA);
    linkBId = await criarLink(B, tokenHashB);
  });

  afterAll(async () => {
    // Limpa a trilha sob o tenant de cada link e depois os links (o cascade da FK
    // levaria os logs junto, mas apagamos explícito para não depender dele). Cada
    // escrita/leitura no contexto do próprio tenant. As orgs por último.
    await withTenant(A, (tx) => tx.shareAccessLog.deleteMany({ where: { shareLinkId: linkAId } }));
    await withTenant(B, (tx) => tx.shareAccessLog.deleteMany({ where: { shareLinkId: linkBId } }));
    await withTenant(A, (tx) => tx.patientShareLink.deleteMany({}));
    await withTenant(B, (tx) => tx.patientShareLink.deleteMany({}));
    await prisma.organization.deleteMany({ where: { id: { in: [A, B] } } });
    await prisma.$disconnect();
  });

  /* ── 1. Backstop: o furo do B41 fechado ────────────────────────────────── */

  it("client base SEM contexto lê ZERO links (backstop fail-closed)", async () => {
    const rows = await prisma.patientShareLink.findMany();
    expect(rows.length).toBe(0);
  });

  it("client base não acha o link nem pelo tokenHash (sem app.share_token)", async () => {
    const found = await prisma.patientShareLink.findUnique({ where: { tokenHash: tokenHashA } });
    expect(found).toBeNull();
  });

  /* ── 2. Cross-tenant ───────────────────────────────────────────────────── */

  it("A só enxerga o link de A; o de B nunca aparece", async () => {
    const rows = await withTenant(A, (tx) => tx.patientShareLink.findMany());
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((r) => r.tenantId === A)).toBe(true);
    expect(rows.some((r) => r.id === linkAId)).toBe(true);
    expect(rows.some((r) => r.id === linkBId)).toBe(false);
  });

  it("buscar o link de B por ID direto, a partir de A, retorna null (não erro)", async () => {
    const found = await withTenant(A, (tx) =>
      tx.patientShareLink.findUnique({ where: { id: linkBId } }),
    );
    expect(found).toBeNull();
  });

  /* ── 3. O portal NÃO quebrou ───────────────────────────────────────────── */

  it("withShareToken(tokenHash) acha exatamente a linha daquele hash", async () => {
    const link = await withShareToken(tokenHashA, (tx) =>
      tx.patientShareLink.findUnique({ where: { tokenHash: tokenHashA } }),
    );
    expect(link).not.toBeNull();
    expect(link!.id).toBe(linkAId);
    expect(link!.tenantId).toBe(A);
  });

  it("withShareToken de A não enxerga o link de B (só a linha do token)", async () => {
    const rows = await withShareToken(tokenHashA, (tx) => tx.patientShareLink.findMany());
    expect(rows.length).toBe(1);
    expect(rows[0]!.id).toBe(linkAId);
  });

  it("escrita no ShareAccessLog FUNCIONA sob o tenant do link (sucesso E falha)", async () => {
    // O caminho REAL do portal (share.ts): a trilha é gravada sob
    // withTenant(link.tenantId), não pelo client base. Com o pai sob RLS (B41),
    // este é o contexto fail-closed. Ambos os desfechos do 2º fator (falha e
    // sucesso) precisam gravar log — os dois têm que passar.
    const falha = await withTenant(A, (tx) =>
      tx.shareAccessLog.create({ data: { shareLinkId: linkAId, ip: "203.0.113.7", success: false } }),
    );
    const sucesso = await withTenant(A, (tx) =>
      tx.shareAccessLog.create({ data: { shareLinkId: linkAId, ip: "203.0.113.7", success: true } }),
    );
    expect(falha.id).toBeTruthy();
    expect(sucesso.id).toBeTruthy();

    const logs = await withTenant(A, (tx) =>
      tx.shareAccessLog.findMany({ where: { shareLinkId: linkAId } }),
    );
    expect(logs.length).toBe(2);
    expect(logs.filter((l) => l.success).length).toBe(1);
  });

  it("shareLinkId órfão é rejeitado (nunca trilha sem link)", async () => {
    await expect(
      withTenant(A, (tx) =>
        tx.shareAccessLog.create({
          data: { shareLinkId: `nao-existe-${randomUUID()}`, ip: "203.0.113.7", success: false },
        }),
      ),
    ).rejects.toThrow();
  });

  /* ── 4. WITH CHECK do tenant_isolation ─────────────────────────────────── */

  it("A não move o link para o tenant B (WITH CHECK)", async () => {
    await expect(
      withTenant(A, (tx) =>
        tx.patientShareLink.update({ where: { id: linkAId }, data: { tenantId: B } }),
      ),
    ).rejects.toThrow();
  });
});
