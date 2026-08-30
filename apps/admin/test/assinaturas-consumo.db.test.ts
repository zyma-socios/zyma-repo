// @vitest-environment node
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

/**
 * A CONTAGEM DO PAINEL CONTRA O BANCO DE VERDADE (feature 5.2, AC-5.2.4 —
 * INV-2/INV-4).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ A CONTAGEM DE REFERÊNCIA NASCE FORA DA FUNÇÃO DO PRODUTO
 *
 * Duas fontes independentes, nenhuma delas `readKpisDeAssinaturas`:
 *   1. o LITERAL derivado à mão do desenho da fixture (quais linhas têm
 *      `transactionId` dentro da janela de julho/9999 em São Paulo);
 *   2. um `count(*)` por SQL cru com as bordas UTC ESCRITAS À MÃO
 *      (`9999-07-01T03:00Z` → `9999-08-01T03:00Z`, SP = UTC−3), sem passar por
 *      `saoPauloMonthStartUtc`.
 * É a lição do dublê-função-pura do sprint 4: referência que sai da mesma
 * função que o produto usa afirma a conclusão.
 *
 * ⚠️ A FIXTURE DE FUSO REPROVARIA EM UTC (lição B402): duas linhas moram na
 * fronteira do mês — `9999-08-01T01:00Z` é 31/07 22:00 em SP (CONTA em julho;
 * uma implementação por mês UTC a jogaria em agosto) e `9999-07-01T00:30Z` é
 * 30/06 21:30 em SP (NÃO conta; em UTC contaria). Instantes ABSOLUTOS aqui não
 * são bomba-relógio (B456): o período é PARÂMETRO ("9999-07"), nada é
 * confrontado com o relógio de parede.
 *
 * ⚠️ E o que se conta é o ATO COBRADO (INV-4): a linha com `status: 'ERRO'` e
 * `transactionId` preenchido CONTA (B453/M15 — pagou), a `INICIADA` sem
 * `transactionId` NÃO.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ B470: os `.db.test.ts` do admin NÃO rodam no CI (o job do admin é sem
 * banco, de propósito — exige provisionar o `zyma_admin`). Este arquivo prova
 * em bancada local (`RUN_DB_TESTS=1 pnpm --filter admin test -- assinaturas-consumo.db`)
 * e não tem rede de PR. E em dev o papel é OWNER, não `zyma_admin` — o que se
 * prova aqui é a ARITMÉTICA e a JANELA, iguais nos dois ambientes; o BYPASSRLS
 * do papel de produção é conferido pelo arquivo de grants.
 */

const aqui = dirname(fileURLToPath(import.meta.url));
/* O `.env` do ADMIN, não o do packages/db — a lição medida do irmão
 * `ia-leitura.db.test.ts`: o papel do runtime (`zyma_app`, NOBYPASSRLS) leria
 * ZERO em tabela com RLS, sem erro nenhum. */
try {
  process.loadEnvFile?.(join(aqui, "..", ".env.local"));
} catch {
  // Ausente: os casos abaixo falham com erro de conexão claro, não em silêncio.
}

const rodar = process.env.RUN_DB_TESTS === "1";

/* A auditoria é dublada: tem arquivo próprio e aqui só atrapalharia. */
vi.mock("@/lib/admin-audit", () => ({ recordAdminAudit: async () => {} }));

const requireDoDb = createRequire(join(aqui, "..", "..", "..", "packages", "db", "package.json"));
const { PrismaClient } = requireDoDb("@prisma/client") as {
  PrismaClient: new (opts: unknown) => {
    $executeRaw: (s: TemplateStringsArray, ...v: unknown[]) => Promise<number>;
    $queryRaw: (s: TemplateStringsArray, ...v: unknown[]) => Promise<unknown>;
    $disconnect: () => Promise<void>;
    signatureAttempt: {
      createMany: (a: unknown) => Promise<{ count: number }>;
      create: (a: unknown) => Promise<unknown>;
    };
    organization: { createMany: (a: unknown) => Promise<unknown> };
    tenantEntitlementOverride: { create: (a: unknown) => Promise<unknown> };
  };
};
const owner = new PrismaClient({ datasources: { db: { url: process.env.DIRECT_URL } } });

const { readKpisDeAssinaturas, readConsumoDeAssinaturasPorTenant } = await import(
  "@/lib/business-data-access"
);

/** Período fora da faixa real: nunca colide com produção nem com o mês corrente. */
const P = "9999-07";
/** As bordas da janela de julho/9999 em SP, ESCRITAS À MÃO (UTC−3). */
const INICIO_UTC = "9999-07-01T03:00:00Z";
const FIM_UTC = "9999-08-01T03:00:00Z";

const T_A: string = randomUUID();
const T_B: string = randomUUID();
const alvo = (n: string) => `bancada9999_${n}_${T_A.slice(0, 8)}`;

async function limpar() {
  await owner.$executeRaw`DELETE FROM "SignatureAttempt" WHERE "targetId" LIKE 'bancada9999_%'`;
  await owner.$executeRaw`DELETE FROM "TenantEntitlementOverride" WHERE "tenantId" IN (${T_A}, ${T_B})`;
  await owner.$executeRaw`DELETE FROM "organization" WHERE "slug" LIKE 'bancada-9999-%'`;
}

const base = {
  targetKind: "DOCUMENT",
  sourceSha256: "a".repeat(64),
  profile: "AD_RB",
  adapter: "mock",
} as const;

describe.skipIf(!rodar)("o painel conta o ato cobrado, na janela do fuso da clínica", () => {
  beforeAll(async () => {
    await limpar();
    await owner.organization.createMany({
      data: [
        { id: T_A, name: "Bancada Ipê 9999", slug: `bancada-9999-a-${T_A.slice(0, 8)}` },
        { id: T_B, name: "Bancada Aroeira 9999", slug: `bancada-9999-b-${T_A.slice(0, 8)}` },
      ],
    });
    // Teto por EXCEÇÃO para A (determinístico — não depende do seed global da
    // migration 20260830150000 estar aplicado na base da bancada).
    await owner.tenantEntitlementOverride.create({
      data: {
        tenantId: T_A,
        key: "max_signatures_per_month",
        value: "10",
        updatedAt: new Date(),
      },
    });

    await owner.signatureAttempt.createMany({
      data: [
        // A1 — cobrada e aplicada: CONTA. Bytes inteiros medidos.
        { tenantId: T_A, userId: "med_a", targetId: alvo("a1"), status: "ASSINADA", transactionId: "tx_9999_a1", bytesSent: 90_000, bytesReceived: 110_000, createdAt: new Date("9999-07-10T12:00:00Z"), ...base },
        // A2 — status ERRO com transactionId: PAGOU (B453/M15), CONTA. Sem bytes.
        { tenantId: T_A, userId: "med_a", targetId: alvo("a2"), status: "ERRO", transactionId: "tx_9999_a2", errorCode: "signature.timeout", createdAt: new Date("9999-07-15T12:00:00Z"), ...base },
        // A3 — INICIADA sem transactionId: não pagou, NÃO conta.
        { tenantId: T_A, userId: "med_a", targetId: alvo("a3"), status: "INICIADA", createdAt: new Date("9999-07-20T12:00:00Z"), ...base },
        // A4 — 01/08 01:00Z = 31/07 22:00 em SP: CONTA em julho (em UTC não contaria).
        { tenantId: T_A, userId: "med_a", targetId: alvo("a4"), status: "ASSINADA", transactionId: "tx_9999_a4", createdAt: new Date("9999-08-01T01:00:00Z"), ...base },
        // A5 — 01/07 00:30Z = 30/06 21:30 em SP: NÃO conta em julho (em UTC contaria).
        { tenantId: T_A, userId: "med_a", targetId: alvo("a5"), status: "ASSINADA", transactionId: "tx_9999_a5", createdAt: new Date("9999-07-01T00:30:00Z"), ...base },
        // B1 — cobrada, medição PARCIAL (só o envio): conta, e é "sem medição completa".
        { tenantId: T_B, userId: "med_b", targetId: alvo("b1"), status: "BAIXADA", transactionId: "tx_9999_b1", bytesSent: 50_000, createdAt: new Date("9999-07-05T12:00:00Z"), ...base },
      ],
    });
  });

  afterAll(async () => {
    await limpar();
    await owner.$disconnect();
  });

  it("🔴 a contagem confere com a soma direta no banco — literal à mão E SQL cru @spec:icp-certillion:AC-5.2.4", async () => {
    const kpis = await readKpisDeAssinaturas({ adminUserId: "adm_bancada", periodo: P });

    // Fonte 1 — o literal do desenho da fixture: a1, a2, a4, b1 = 4.
    // (a3 sem transactionId; a5 fora da janela SP.)
    expect(kpis.assinaturas).toBe(4);

    // Fonte 2 — SQL cru com as bordas escritas à mão, sem a função do produto.
    const linhas = (await owner.$queryRaw`
      SELECT count(*)::int AS n FROM "SignatureAttempt"
      WHERE "targetId" LIKE 'bancada9999_%'
        AND "transactionId" IS NOT NULL
        AND "createdAt" >= ${new Date(INICIO_UTC)}
        AND "createdAt" < ${new Date(FIM_UTC)}
    `) as Array<{ n: number }>;
    expect(linhas[0]?.n).toBe(4);
    expect(kpis.assinaturas).toBe(linhas[0]?.n);
  });

  it("a transferência soma as duas pontas e declara o que ficou sem medição @spec:icp-certillion:AC-5.2.4", async () => {
    const kpis = await readKpisDeAssinaturas({ adminUserId: "adm_bancada", periodo: P });

    // 90.000 + 110.000 + 50.000, à mão — linha sem bytes soma zero.
    expect(kpis.bytesTransferidos).toBe(250_000);
    // A2 (nada medido) + A4 (nada medido) + B1 (só o envio) = 3 cobradas sem
    // medição completa. ⚠️ A primeira versão deste literal dizia 2 — esqueceu a
    // A4 — e o PRODUTO reprovou a fixture, não o contrário.
    expect(kpis.linhasSemMedicao).toBe(3);
  });

  it("o detalhe por tenant agrupa a MESMA janela e resolve o teto @spec:icp-certillion:AC-5.2.7", async () => {
    const linhas = await readConsumoDeAssinaturasPorTenant({
      adminUserId: "adm_bancada",
      periodo: P,
    });
    const bancada = linhas.filter((l) => [T_A, T_B].includes(l.tenantId));

    const a = bancada.find((l) => l.tenantId === T_A);
    const b = bancada.find((l) => l.tenantId === T_B);

    // A: a1 + a2 + a4 = 3 (a3 não pagou, a5 é junho em SP).
    expect(a?.assinaturas).toBe(3);
    expect(a?.nome).toBe("Bancada Ipê 9999");
    // O teto veio da EXCEÇÃO (10), não de plano — e a origem é dita.
    expect(a?.teto).toBe(10);
    expect(a?.porExcecao).toBe(true);

    // B: sem assinatura de plano e sem exceção → fail-closed 0.
    expect(b?.assinaturas).toBe(1);
    expect(b?.teto).toBe(0);
    expect(b?.porExcecao).toBe(false);

    // E a soma dos recortes bate com o total dos KPIs — dois caminhos, um número.
    const kpis = await readKpisDeAssinaturas({ adminUserId: "adm_bancada", periodo: P });
    expect((a?.assinaturas ?? 0) + (b?.assinaturas ?? 0)).toBe(kpis.assinaturas);
  });

  it("🔴 a soma é do INSTANTE da exibição: ato cobrado novo aparece na leitura seguinte @spec:icp-certillion:AC-5.2.4", async () => {
    const antes = await readKpisDeAssinaturas({ adminUserId: "adm_bancada", periodo: P });

    await owner.signatureAttempt.create({
      data: {
        tenantId: T_B,
        userId: "med_b",
        targetId: alvo("b2_instante"),
        status: "ASSINADA",
        transactionId: "tx_9999_b2",
        createdAt: new Date("9999-07-25T12:00:00Z"),
        ...base,
      },
    });

    const depois = await readKpisDeAssinaturas({ adminUserId: "adm_bancada", periodo: P });
    expect(depois.assinaturas).toBe(antes.assinaturas + 1);
  });
});
