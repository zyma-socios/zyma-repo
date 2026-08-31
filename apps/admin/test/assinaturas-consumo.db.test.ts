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
 * ⚠️ AS DUAS LINHAS DE BORDA (A4/A5) SE CANCELAM NOS AGREGADOS — e este
 * cabeçalho já AFIRMOU o contrário ("a fixture reprovaria em UTC"), desmentido
 * POR EXECUÇÃO pelo gate `testar-sistema:discriminacao` do sprint 5 (M23):
 * numa janela UTC crua, A4 sai e A5 entra, e contagem, por-tenant, bytes e
 * sem-medição ficam idênticos — resultante ZERO de discriminação (a classe do
 * `papel-nao-pode-afirmar-assinatura`: todos conferiram o número, ninguém se
 * ele discriminava). Quem REPROVA em UTC é a linha de borda DESEMPARELHADA
 * (S3, o par maio/junho de 9999), asserida POR PERÍODO — regra candidata que o
 * gate registrou: caso de borda de janela entra desemparelhado, ou com
 * asserção por período. As linhas A4/A5 continuam na fixture porque prendem o
 * literal das somas. Instantes ABSOLUTOS aqui não são bomba-relógio (B456): o
 * período é PARÂMETRO ("9999-07"), nada é confrontado com o relógio de parede.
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
    subscription: { create: (a: unknown) => Promise<unknown> };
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
/** Plano E exceção JUNTOS — a sonda M25 (a exceção vence o catálogo). */
const T_S4: string = randomUUID();
const alvo = (n: string) => `bancada9999_${n}_${T_A.slice(0, 8)}`;
/** O período isolado da sonda S4 — não contamina os literais de P. */
const P_S4 = "9999-04";

async function limpar() {
  await owner.$executeRaw`DELETE FROM "SignatureAttempt" WHERE "targetId" LIKE 'bancada9999_%'`;
  await owner.$executeRaw`DELETE FROM "TenantEntitlementOverride" WHERE "tenantId" IN (${T_A}, ${T_B}, ${T_S4})`;
  await owner.$executeRaw`DELETE FROM "Subscription" WHERE "tenantId" IN (${T_A}, ${T_B}, ${T_S4})`;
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
        { id: T_S4, name: "Bancada Jatobá 9999", slug: `bancada-9999-s4-${T_A.slice(0, 8)}` },
      ],
    });
    /*
     * A fixture da sonda M25: T_S4 tem PLANO (Subscription CLINICA, catálogo
     * 700) E exceção ("3") no MESMO tenant — o cenário comum de produção que
     * nenhuma fixture tinha (T_A tem exceção sem Subscription, e o fallback do
     * mutante devolvia o mesmo número). Sob a mutação de precedência, o painel
     * mostraria 700 com selo "por exceção" num tenant cuja exceção diz 3.
     */
    await owner.subscription.create({
      data: {
        tenantId: T_S4,
        stripeCustomerId: `cus_${T_S4.slice(0, 12)}`,
        stripeSubId: `sub_${T_S4.slice(0, 12)}`,
        status: "ACTIVE",
        priceId: "price_bancada",
        plan: "CLINICA",
        billingInterval: "month",
      },
    });
    await owner.tenantEntitlementOverride.create({
      data: {
        tenantId: T_S4,
        key: "max_signatures_per_month",
        value: "3",
        updatedAt: new Date(),
      },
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
        // S3 — a linha de borda DESEMPARELHADA (sonda M23): 01/03 01:00Z =
        // 28/02 22:00 em SP → FEVEREIRO da clínica, março do UTC. Sem par para
        // se cancelar, num bimestre onde NADA mais mora (o par maio/junho do
        // anexo esbarrava na A5, que é junho de SP), e asserida POR PERÍODO no
        // caso próprio abaixo.
        { tenantId: T_A, userId: "med_a", targetId: alvo("s3"), status: "BAIXADA", transactionId: "tx_9999_s3", createdAt: new Date("9999-03-01T01:00:00Z"), ...base },
        // S4 — o consumo que faz T_S4 aparecer no detalhe (período isolado).
        { tenantId: T_S4, userId: "med_s4", targetId: alvo("s4"), status: "BAIXADA", transactionId: "tx_9999_s4", createdAt: new Date("9999-04-15T12:00:00Z"), ...base },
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

  it("🔴 a linha de borda DESEMPARELHADA cai no mês da CLÍNICA, período a período — em UTC os dois números invertem (sonda M23) @spec:icp-certillion:AC-5.2.4", async () => {
    /*
     * A sonda que o gate de discriminação provou por execução (Anexo C, S3):
     * as linhas A4/A5 se cancelam em TODO agregado, então a janela UTC crua
     * sobrevivia à bancada inteira. Esta linha não tem par — 9999-03-01T01:00Z
     * é 28/02 22:00 em SP: FEVEREIRO da clínica, março do UTC — e o bimestre é
     * vazio fora dela (o par maio/junho do anexo esbarrava na A5, que mora em
     * junho de SP). A asserção é POR PERÍODO, nos dois lados da fronteira: sob
     * a mutação, fevereiro leria 0 e março leria 1.
     */
    const fevereiro = await readKpisDeAssinaturas({
      adminUserId: "adm_bancada",
      periodo: "9999-02",
    });
    const marco = await readKpisDeAssinaturas({ adminUserId: "adm_bancada", periodo: "9999-03" });
    expect(fevereiro.assinaturas).toBe(1); // M23: 0
    expect(marco.assinaturas).toBe(0); // M23: 1
  });

  it("🔴 plano E exceção no MESMO tenant: a exceção 3 vence o catálogo 700 do plano (sonda M25) @spec:icp-certillion:AC-5.2.7", async () => {
    const linhas = await readConsumoDeAssinaturasPorTenant({
      adminUserId: "adm_bancada",
      periodo: P_S4,
    });
    const s4 = linhas.find((l) => l.tenantId === T_S4);
    expect(s4, "T_S4 não apareceu no detalhe do período").toBeDefined();
    expect(s4?.plano).toBe("CLINICA"); // âncora: o plano EXISTE e diz 700…
    expect(s4?.teto).toBe(3); // M25: 700 — …e mesmo assim quem vale é a exceção
    expect(s4?.porExcecao).toBe(true);
  });

  it("a tabela vem com o MAIOR consumidor primeiro — a ordem prometida no comentário vira asserção (M27)", async () => {
    /*
     * "Maior consumidor primeiro — é quem a credencial sente" é intenção
     * declarada em `readConsumoDeAssinaturasPorTenant` e observável na tela,
     * mas não era asserção de nada (o tsx recebe linhas prontas por prop). A
     * propriedade: a coluna `assinaturas` do resultado é NÃO-CRESCENTE — e a
     * fixture garante dois valores distintos (T_A ≥ 3 × T_B ≥ 1), então a
     * ordem invertida reprova.
     */
    const linhas = await readConsumoDeAssinaturasPorTenant({
      adminUserId: "adm_bancada",
      periodo: P,
    });
    expect(linhas.length).toBeGreaterThanOrEqual(2);
    for (let i = 1; i < linhas.length; i++) {
      expect(
        linhas[i - 1]!.assinaturas,
        `linha ${i - 1} (${linhas[i - 1]!.nome}) veio antes com consumo menor`,
      ).toBeGreaterThanOrEqual(linhas[i]!.assinaturas);
    }
    const posA = linhas.findIndex((l) => l.tenantId === T_A);
    const posB = linhas.findIndex((l) => l.tenantId === T_B);
    expect(posA).toBeGreaterThanOrEqual(0);
    expect(posB).toBeGreaterThanOrEqual(0);
    expect(posA, "T_A consome mais e tem de vir antes de T_B").toBeLessThan(posB);
  });
});
