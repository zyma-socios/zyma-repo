// @vitest-environment node
/**
 * A FRANQUIA DE ASSINATURAS DO PLANO — o corpo REAL de `lib/signature-quota.ts`
 * contra o Postgres de verdade (SPEC-ICP-CERTILLION, feature 5.1).
 *
 * 🔴 **B424 — TAGS COM NAMESPACE**: `AC-5.1.*` sem slug é da
 * SPEC-ASSISTENTE-IA. Todas as tags deste arquivo carregam
 * `@spec:icp-certillion:` — teste sem o slug NÃO prova criterion do sprint 5
 * do ICP (`notas.colisao_de_tags_B424` da SPEC).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ ESTE ARQUIVO SUBSTITUI `signature-quota.test.ts`, E ISSO NÃO É AFROUXAMENTO
 *
 * Os 10 casos daquele arquivo (tag `AC-4.3.10`) AFIRMAVAM o stub
 * `{ ok: true, restante: null }` — escritos de propósito para matar a mutação
 * M31/T2, que fazia a 4.3 morrer em silêncio, e AVISADOS de que reprovariam
 * quando a 5.1 chegasse (é a trava invertida do AGENTS.md: o vermelho deles é
 * o conserto funcionando). A 5.1 chegou: o corpo real recusa lote que não
 * cabe, devolve número e mensagem. Estes casos são a REESCRITA para o contrato
 * real — mais fortes em toda direção: o stub liberava tudo; agora cada
 * liberação e cada recusa é conferida contra o banco. A metade da 4.3 que
 * continua valendo (a ORDEM: franquia consultada antes da primeira assinatura)
 * segue provada por `assinatura-lote.test.tsx`, intocado.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ POR QUE CONTRA O BANCO, e um dublê não serve
 *
 * A ARITMÉTICA das duas camadas é provada em mesa no pacote dono
 * (`@repo/contracts/src/signature-quota.test.ts` — a grade {vagas} × {lote}
 * inteira). O que só o banco prova é a FIAÇÃO, que é onde o sprint 4 mediu
 * cinco dublês-função-pura: o `where` que conta por `transactionId` e nunca
 * por status (INV-4), a janela de mês no fuso da clínica, a resolução
 * override > plano (D46), e a view global que enxerga através da RLS — pela
 * qual um `count` cru do `zyma_app` devolveria ZERO SEM ERRO e o disjuntor
 * ficaria sempre aberto. A contagem de referência daqui nasce de SOMA DIRETA
 * no banco pelo papel dono, ou de fixture explícita — nunca da função do
 * produto.
 *
 * ⚠️ O consumo GLOBAL soma TODOS os tenants — inclusive lixo de dev e fixtures
 * de outros arquivos. Todo caso global lê o BASELINE fresco pelo dono e
 * posiciona o cap em relação a ele, com folga na direção MONOTÔNICA (linha
 * cobrada nova só aumenta o consumo): concorrência de outra suíte não vira
 * flake.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⛔ RUN_DB_TESTS=1 e papel `zyma_app` (B425 · B443)
 *
 *   RUN_DB_TESTS=1 pnpm --filter web test -- signature-quota.db
 *
 * Sem a flag o arquivo é PULADO em silêncio — e `podeAssinar` volta a ter
 * execução zero fora do CI (que roda com banco desde a D83). Não confundir
 * esse verde com cobertura.
 */
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

const aqui = dirname(fileURLToPath(import.meta.url));
try {
  process.loadEnvFile?.(join(aqui, "..", "..", "..", "packages", "db", ".env"));
} catch {
  // Ausente: os casos abaixo falham com erro de conexão claro, não em silêncio.
}

/*
 * ⚠️ ANTES de qualquer import de `@/lib/*` — sem a chave, `entitlements()` cai
 * na fuga de dev (DEV_UNLIMITED) e todo teste de teto passaria sem exercitar
 * teto nenhum. A defesa 2 é a asserção de `source: "plan"/"override"` adiante,
 * impossível na fuga (lá toda origem é `fallback`).
 */
process.env.STRIPE_SECRET_KEY ||= "sk_test_bancada_da_franquia_de_assinatura";

const { prisma, withTenant } = await import("@repo/db");
const {
  MENSAGEM_DE_TETO_GLOBAL_DE_ASSINATURAS,
  usagePeriod,
} = await import("@repo/contracts");
const { toZonedParts, zonedMonthRange, zonedNextMonthStart } = await import(
  "@/lib/date-format"
);

/* O cliente DONO — BYPASSRLS e com GRANT de escrita nas tabelas de
   entitlement (o `zyma_app` tem escrita revogada nelas, e é bom que tenha:
   entitlement é fronteira de cobrança). É também o instrumento da SOMA DIRETA
   de referência. */
const requireDoDb = createRequire(
  join(aqui, "..", "..", "..", "packages", "db", "package.json"),
);
const { PrismaClient } = requireDoDb("@prisma/client") as {
  PrismaClient: new (opts: unknown) => {
    $executeRaw: (s: TemplateStringsArray, ...v: unknown[]) => Promise<number>;
    $queryRaw: <T>(s: TemplateStringsArray, ...v: unknown[]) => Promise<T>;
    $disconnect: () => Promise<void>;
  };
};
const owner = new PrismaClient({ datasources: { db: { url: process.env.DIRECT_URL } } });

const MEDICO = `medico-${randomUUID()}`;

/** teto 5 por OVERRIDE (plano diz 700) — a recusa no teto e o AC-5.1.8. */
const T_TETO5 = randomUUID();
/** teto 10 por override; consumo MANUAL (sem uma linha de IA) — AC-5.1.6. */
const T_MANUAL = randomUUID();
/** CLINICA sem override — o teto vem do SEED do plano (700). */
const T_PLANO = randomUUID();
/** os dois tenants pequenos que, somados, estouram a credencial (AC-5.1.5). */
const T_GLOBAL_A = randomUUID();
const T_GLOBAL_B = randomUUID();
/** lastro de consumo global — dá massa ao baseline dos casos de 80%. */
const T_LASTRO = randomUUID();
/** teto 1 por override — a virada de mês no fuso da clínica (AC-5.1.7). */
const T_FUSO = randomUUID();
/** teto 1 por override — a sonda M21 (janela por `createdAt`, nunca `updatedAt`). */
const T_JANELA = randomUUID();
/** teto 1 por override — a corrida na borda do teto (achado A2 do gate de features). */
const T_BORDA = randomUUID();
/** sem override — só a linha-fronteira 9999 da view (conserto do A4). */
const T_VIEW = randomUUID();

const TENANTS = [
  T_TETO5,
  T_MANUAL,
  T_PLANO,
  T_GLOBAL_A,
  T_GLOBAL_B,
  T_LASTRO,
  T_FUSO,
  T_JANELA,
  T_BORDA,
  T_VIEW,
];

/** Os alvos das chamadas DIRETAS às actions (S1 e A2). */
const DOC_S1 = `doc-s1-${randomUUID()}`;
const DOC_BORDA_1 = `doc-borda1-${randomUUID()}`;
const DOC_BORDA_2 = `doc-borda2-${randomUUID()}`;
const DOC_BORDA_3 = `doc-borda3-${randomUUID()}`;

async function criarClinica(id: string, apelido: string): Promise<void> {
  await prisma.organization.create({
    data: { id, name: `Clínica ${apelido}`, slug: `sq-${apelido}-${id.slice(0, 8)}` },
  });
  await withTenant(id, (tx) =>
    tx.subscription.create({
      data: {
        tenantId: id,
        stripeCustomerId: `cus_${id.slice(0, 12)}`,
        stripeSubId: `sub_${id.slice(0, 12)}`,
        status: "ACTIVE",
        priceId: "price_teste",
        plan: "CLINICA",
        billingInterval: "month",
      },
    }),
  );
}

async function porOverride(tenantId: string, teto: number): Promise<void> {
  await owner.$executeRaw`
    INSERT INTO "TenantEntitlementOverride" ("id","tenantId","key","value","reason","updatedAt")
    VALUES (gen_random_uuid()::text, ${tenantId}, 'max_signatures_per_month',
            ${String(teto)}, 'bancada da 5.1', now())
    ON CONFLICT ("tenantId","key") DO UPDATE SET "value" = ${String(teto)}
  `;
}

const sha = () => randomUUID().replace(/-/g, "").padEnd(64, "0");

/** Grava UMA tentativa — fixture explícita, nunca a função do produto. */
async function gravarTentativa(
  tenantId: string,
  opts: { cobrada: boolean; status: string; createdAt?: Date },
): Promise<void> {
  await withTenant(tenantId, (tx) =>
    tx.signatureAttempt.create({
      data: {
        tenantId,
        userId: MEDICO,
        targetKind: "DOCUMENT",
        targetId: `doc-${randomUUID()}`,
        sourceSha256: sha(),
        profile: "AD_RB",
        adapter: "mock",
        status: opts.status,
        transactionId: opts.cobrada ? `tx-${randomUUID()}` : null,
        ...(opts.createdAt ? { createdAt: opts.createdAt } : {}),
      },
    }),
  );
}

/**
 * A SOMA DIRETA de referência, pelo papel DONO — o instrumento independente
 * que o evaluator do sprint exige. A janela de mês vem dos helpers de fuso já
 * provados por `fuso.test.ts`/core, não da query do produto.
 */
async function somaDiretaDoMes(tenantId?: string): Promise<number> {
  const agora = new Date();
  const partes = toZonedParts(agora);
  const inicio = zonedMonthRange(partes.year, partes.month).start;
  const fim = zonedNextMonthStart(agora);
  const linhas = tenantId
    ? await owner.$queryRaw<{ n: number }[]>`
        SELECT count(*)::int AS n FROM "SignatureAttempt"
        WHERE "transactionId" IS NOT NULL AND "tenantId" = ${tenantId}
          AND "createdAt" >= ${inicio} AND "createdAt" < ${fim}`
    : await owner.$queryRaw<{ n: number }[]>`
        SELECT count(*)::int AS n FROM "SignatureAttempt"
        WHERE "transactionId" IS NOT NULL
          AND "createdAt" >= ${inicio} AND "createdAt" < ${fim}`;
  return linhas[0]!.n;
}

/**
 * Carrega `podeAssinar` com o contexto de UM médico e os espiões da rodada.
 *
 * ⛔ O que se substitui: a sessão (não existe num runner), a observabilidade
 * (para ler o alerta de 80%) e a fábrica do port da Certillion — que LANÇA se
 * for tocada: a conferência de franquia não pode custar nada. `@repo/db` e
 * `@/lib/entitlements` são os REAIS: são eles que este arquivo veio medir.
 */
async function comoMedico(tenantId: string) {
  vi.resetModules();
  vi.doMock("@/lib/app-context", () => ({
    requireAppContext: async () => ({
      tenantId,
      userId: MEDICO,
      memberRole: "MEDICO",
      userName: "Dra. Ana",
      clinicName: "Clínica Zyma",
    }),
  }));
  vi.doMock("next/cache", () => ({ revalidatePath: () => {} }));
  const alerta = vi.fn(async (...args: unknown[]) => void args);
  vi.doMock("@/lib/observability", () => ({
    captureIssue: alerta,
    log: new Proxy(
      {},
      { get: () => ({ warn: () => {}, error: () => {}, info: () => {}, debug: () => {} }) },
    ),
  }));
  /*
   * O DUBLÊ DO PORT (superfície de teste da 5.1): hoje `podeAssinar` nem
   * importa `@/lib/signature`, e é isso que este espião TRAVA — se alguém um
   * dia fizer a conferência "perguntar ao provedor", o import passa a existir,
   * a fábrica lança e todo caso deste arquivo cai. Zero chamadas é contrato,
   * não acidente.
   */
  const fabricaDoPort = vi.fn(() => {
    throw new Error("a conferência de franquia tocou o port da Certillion");
  });
  vi.doMock("@/lib/signature", () => ({ buildSignature: fabricaDoPort }));
  const { podeAssinar } = await import("@/lib/signature-quota");
  return { podeAssinar, alerta, fabricaDoPort };
}

/**
 * Carrega `signDocument` — a ACTION de verdade — com o contexto de UM médico e
 * o port da Certillion SUBSTITUÍDO pelo dublê recebido.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ O QUE FICA REAL, porque é o que se veio medir: `@repo/db` (o Postgres),
 * `@/lib/entitlements`, `@/lib/signature-quota`, `@/lib/signature-attempt` (a
 * orquestração inteira, com trava e retomada) e `@/lib/rate-limit`. O que sai:
 * a sessão do app (não existe num runner), storage/fetch (o PDF é fixture),
 * observabilidade, `next/cache` — e o PORT, que é a fronteira paga.
 *
 * ⚠️ O upload NÃO é o ato cobrado (acontece antes do portão e não gasta
 * crédito); o que a recusa de franquia tem de garantir é ZERO chamadas a
 * `requestSignature` — é ela que cobra (R2).
 */
async function comoAcaoDeAssinar(
  tenantId: string,
  port: Record<string, (...args: never[]) => unknown>,
) {
  vi.resetModules();
  vi.doMock("@/lib/app-context", () => ({
    requireAppContext: async () => ({
      tenantId,
      userId: MEDICO,
      memberRole: "MEDICO",
      userName: "Dra. Ana",
      clinicName: "Clínica Zyma",
    }),
  }));
  vi.doMock("next/cache", () => ({ revalidatePath: () => {} }));
  vi.doMock("@/lib/observability", () => ({
    captureIssue: vi.fn(async () => {}),
    log: new Proxy(
      {},
      { get: () => ({ warn: () => {}, error: () => {}, info: () => {}, debug: () => {} }) },
    ),
  }));
  vi.doMock("@/lib/scribe-services", () => ({
    buildStorage: () => ({
      getDownloadUrl: async () => ({ url: "https://bancada.invalid/origem.pdf" }),
      putObject: async () => {},
    }),
  }));
  /* O PDF de origem que a action baixa do storage — quatro bytes de fixture. */
  vi.stubGlobal("fetch", async () => ({
    ok: true,
    arrayBuffer: async () => new Uint8Array([37, 80, 68, 70]).buffer,
  }));
  /*
   * Dublê PARCIAL: `signatureProviders` e `lerCredencialDaSessao` continuam
   * REAIS (substituí-los faria o caso provar a minha crença) — só a fábrica do
   * port é trocada pelo dublê da rodada.
   */
  const real = await vi.importActual<typeof import("@/lib/signature")>("@/lib/signature");
  vi.doMock("@/lib/signature", () => ({ ...real, buildSignature: () => port }));
  const { signDocument } = await import("@/lib/actions/signature");
  return signDocument;
}

/** Documento + sessão ATIVA do médico num tenant — a fixture das actions. */
async function prepararAcao(tenantId: string, docIds: string[]): Promise<void> {
  for (const id of docIds) {
    await withTenant(tenantId, (tx) =>
      tx.document.create({
        data: {
          id,
          tenantId,
          patientId: `pac-${randomUUID()}`,
          kind: "RECEITA",
          title: "Receita da bancada 5.1",
          pdfKey: `bancada/${id}.pdf`,
          createdBy: MEDICO,
        },
      }),
    );
  }
  await withTenant(tenantId, (tx) =>
    tx.signatureSession.create({
      data: {
        tenantId,
        userId: MEDICO,
        provider: "BIRDID",
        status: "ATIVA",
        expiresAt: new Date(Date.now() + 3600_000),
        credential: {
          accessToken: "tok-bancada",
          expiresAt: new Date(Date.now() + 3600_000).toISOString(),
        },
      },
    }),
  );
}

/** Resolve entitlements com os módulos frescos — para as âncoras de `source`. */
async function resolver(tenantId: string) {
  vi.resetModules();
  vi.doMock("@/lib/observability", () => ({
    captureIssue: vi.fn(async () => {}),
    log: new Proxy(
      {},
      { get: () => ({ warn: () => {}, error: () => {}, info: () => {}, debug: () => {} }) },
    ),
  }));
  const { entitlements } = await import("@/lib/entitlements");
  return entitlements(tenantId);
}

const CAP_FOLGADO = "1000000";

describe.skipIf(!process.env.RUN_DB_TESTS)(
  "podeAssinar — o corpo real da franquia de assinaturas (5.1)",
  () => {
    beforeAll(async () => {
      process.env.SIGNATURE_MONTHLY_HARD_CAP = CAP_FOLGADO;

      await criarClinica(T_TETO5, "teto5");
      await criarClinica(T_MANUAL, "manual");
      await criarClinica(T_PLANO, "plano");
      await criarClinica(T_GLOBAL_A, "globala");
      await criarClinica(T_GLOBAL_B, "globalb");
      await criarClinica(T_LASTRO, "lastro");
      await criarClinica(T_FUSO, "fuso");
      await criarClinica(T_JANELA, "janela");
      await criarClinica(T_BORDA, "borda");
      await criarClinica(T_VIEW, "view");

      await porOverride(T_TETO5, 5);
      await porOverride(T_MANUAL, 10);
      await porOverride(T_GLOBAL_A, 100);
      await porOverride(T_GLOBAL_B, 100);
      await porOverride(T_LASTRO, 10_000);
      await porOverride(T_FUSO, 1);
      await porOverride(T_JANELA, 1);
      await porOverride(T_BORDA, 1);

      /* O médico da bancada vira linha REAL de `user`: `requireCrm` (o portão
         de CRM da action) lê a tabela de auth de verdade — dublá-la esconderia
         a action recusando antes de chegar à franquia. */
      await owner.$executeRaw`
        INSERT INTO "user" ("id","name","email","emailVerified","crm","createdAt","updatedAt")
        VALUES (${MEDICO}, 'Dra. Ana', ${`${MEDICO}@bancada.zyma.invalid`}, true, 'CRM/SP 123456', now(), now())
        ON CONFLICT ("id") DO NOTHING
      `;
      await prepararAcao(T_TETO5, [DOC_S1]);
      await prepararAcao(T_BORDA, [DOC_BORDA_1, DOC_BORDA_2, DOC_BORDA_3]);

      /*
       * O consumo de T_TETO5, escrito para DISCRIMINAR a INV-4: cinco atos
       * COBRADOS (com `transactionId`) — dois deles com `status: ERRO`
       * (B453/M15: pagou mesmo assim) — e duas linhas NÃO cobradas, uma delas
       * `ASSINADA` sem transactionId. Uma implementação que contasse por
       * status "bem-sucedido" veria 4 e liberaria; a fatura da Certillion
       * cobra 5.
       */
      await gravarTentativa(T_TETO5, { cobrada: true, status: "ASSINADA" });
      await gravarTentativa(T_TETO5, { cobrada: true, status: "ASSINADA" });
      await gravarTentativa(T_TETO5, { cobrada: true, status: "BAIXADA" });
      await gravarTentativa(T_TETO5, { cobrada: true, status: "ERRO" });
      await gravarTentativa(T_TETO5, { cobrada: true, status: "ERRO" });
      await gravarTentativa(T_TETO5, { cobrada: false, status: "ASSINADA" });
      await gravarTentativa(T_TETO5, { cobrada: false, status: "INICIADA" });

      // T_MANUAL: 4 atos cobrados, NENHUMA linha de IA — a consulta manual.
      for (let i = 0; i < 4; i++) {
        await gravarTentativa(T_MANUAL, { cobrada: true, status: "BAIXADA" });
      }

      // Os dois pequenos do disjuntor: 3 + 2, cada um longe do próprio teto.
      for (let i = 0; i < 3; i++) {
        await gravarTentativa(T_GLOBAL_A, { cobrada: true, status: "BAIXADA" });
      }
      for (let i = 0; i < 2; i++) {
        await gravarTentativa(T_GLOBAL_B, { cobrada: true, status: "BAIXADA" });
      }

      // O lastro do baseline global (ver o cabeçalho: casos de 80% precisam
      // de massa para tolerar concorrência de outras suítes).
      for (let i = 0; i < 60; i++) {
        await gravarTentativa(T_LASTRO, { cobrada: true, status: "BAIXADA" });
      }
    });

    afterAll(async () => {
      /* ⛔ SEMPRE com `where` — `deleteMany({})` sob papel com BYPASSRLS já
         apagou este banco uma vez (06/08). Tabelas com RLS vão pelo DONO. */
      await owner.$executeRaw`DELETE FROM "SignatureAttempt" WHERE "tenantId" = ANY(${TENANTS})`;
      await owner.$executeRaw`DELETE FROM "TenantEntitlementOverride" WHERE "tenantId" = ANY(${TENANTS})`;
      await owner.$executeRaw`DELETE FROM "UsageCounter" WHERE "tenantId" = ANY(${TENANTS})`;
      await owner.$executeRaw`DELETE FROM "Subscription" WHERE "tenantId" = ANY(${TENANTS})`;
      await owner.$executeRaw`DELETE FROM "SignatureSession" WHERE "tenantId" = ANY(${TENANTS})`;
      await owner.$executeRaw`DELETE FROM "Document" WHERE "tenantId" = ANY(${TENANTS})`;
      await owner.$executeRaw`DELETE FROM "AuditLog" WHERE "tenantId" = ANY(${TENANTS})`;
      await owner.$executeRaw`DELETE FROM "user" WHERE "id" = ${MEDICO}`;
      await prisma.organization.deleteMany({ where: { id: { in: TENANTS } } });
      await owner.$disconnect();
      await prisma.$disconnect();
    });

    afterEach(() => {
      vi.useRealTimers();
      vi.unstubAllGlobals();
      process.env.SIGNATURE_MONTHLY_HARD_CAP = CAP_FOLGADO;
    });

    /* ── As âncoras de resolução — impossíveis na fuga de dev ───────────── */

    it("@spec:icp-certillion:AC-5.1.8 o override por tenant prevalece sobre o plano, com source 'override' (D46)", async () => {
      const { values, sources, planId } = await resolver(T_TETO5);
      expect(planId).toBe("CLINICA");
      // O plano diz 700 (Q2); a exceção deste cliente diz 5 — e é ela que vale.
      expect(values.max_signatures_per_month).toBe(5);
      expect(sources.max_signatures_per_month).toBe("override");
    });

    it("@spec:icp-certillion:AC-5.1.1 sem override, o teto vem do SEED do banco: CLINICA resolve 700 com source 'plan'", async () => {
      /*
       * O MESMO número do catálogo em código — se a migration
       * 20260830150000 não tivesse semeado a linha, o valor ainda seria 700
       * (fallback), mas o `source` entregaria: é ele que separa "o banco tem o
       * seed" de "caímos no catálogo". E é a defesa contra a fuga de dev, onde
       * toda origem é `fallback`.
       */
      const { values, sources } = await resolver(T_PLANO);
      expect(values.max_signatures_per_month).toBe(700);
      expect(sources.max_signatures_per_month).toBe("plan");
    });

    /* ── INV-4: consumo é o ato cobrado, conferido contra a soma direta ─── */

    it("@spec:icp-certillion:AC-5.1.3 no teto do plano, a próxima assinatura é recusada com a mensagem de upgrade e o port recebe ZERO chamadas", async () => {
      // Referência INDEPENDENTE: a soma direta pelo dono confirma a fixture.
      expect(await somaDiretaDoMes(T_TETO5)).toBe(5);

      const { podeAssinar, fabricaDoPort } = await comoMedico(T_TETO5);
      const r = await podeAssinar(1);

      expect(r.ok).toBe(false);
      expect(r.restante).toBe(0);
      // A frase INTEIRA (fragmento não vê gramática) — manda AMPLIAR O PLANO,
      // porque repetir não muda o teto.
      expect(r.mensagem).toBe(
        "A franquia de assinaturas digitais do plano acabou neste mês. " +
          "Amplie o plano para continuar assinando — tentar de novo não muda o teto.",
      );
      // Nada é cobrado: a conferência não tocou o provedor.
      expect(fabricaDoPort).not.toHaveBeenCalled();
    });

    it("@spec:icp-certillion:AC-5.1.3 contar por STATUS divergiria da fatura — as duas linhas ERRO pagaram, e é por isso que 5 de 5 recusa", async () => {
      /*
       * A fixture separa as implementações: por `transactionId` o consumo é 5
       * (teto 5 → recusa); por status "bem-sucedido" seria 4 (→ liberaria) —
       * inclusive com uma `ASSINADA` sem transactionId tentando confundir.
       * Quem afirma o 5 é a soma direta do caso acima; aqui se afirma que o
       * produto CONCORDA com ela, não com o status.
       */
      const { podeAssinar } = await comoMedico(T_TETO5);
      expect((await podeAssinar(1)).ok).toBe(false);
    });

    /* ── INV-3: o lote é recusado INTEIRO, dizendo quantas cabem ────────── */

    it("@spec:icp-certillion:AC-5.1.4 lote que cabe começa, com o restante certo — a âncora que EXIGE conteúdo", async () => {
      // 4 atos cobrados num teto de 10: restante 6 ≠ 10 prova que a contagem
      // leu o banco (um corpo que ignorasse o consumo devolveria 10).
      expect(await somaDiretaDoMes(T_MANUAL)).toBe(4);
      const { podeAssinar } = await comoMedico(T_MANUAL);
      expect(await podeAssinar(6)).toEqual({ ok: true, restante: 6 });
    });

    it("@spec:icp-certillion:AC-5.1.4 o ponto da SPEC contra o banco: lote de 4 com 2 vagas é recusado inteiro dizendo que cabem 2", async () => {
      // Aperta o override de T_MANUAL para 6: com 4 cobradas, vagas = 2.
      await porOverride(T_MANUAL, 6);
      try {
        const { podeAssinar } = await comoMedico(T_MANUAL);
        const r = await podeAssinar(4);
        expect(r.ok).toBe(false);
        expect(r.restante).toBe(2);
        expect(r.mensagem).toBe(
          "Este lote tem 4 assinaturas e só cabem 2 na franquia do mês. " +
            "Reduza a seleção para 2 ou amplie o plano.",
        );
      } finally {
        await porOverride(T_MANUAL, 10);
      }
    });

    /* ── A consulta MANUAL conta, e o teto independe da franquia de IA ──── */

    it("@spec:icp-certillion:AC-5.1.6 assinatura de consulta manual conta para o teto — sem UMA linha de franquia de IA no tenant", async () => {
      // As 4 cobradas de T_MANUAL nasceram SEM nenhum débito de IA — é o
      // caminho que não passa pelo scribe. As duas asserções andam juntas:
      // a de ausência (nenhum evento de IA) e a de conteúdo (as 4 contam).
      const eventosDeIa = await owner.$queryRaw<{ n: number }[]>`
        SELECT count(*)::int AS n FROM "AiUsageEvent" WHERE "tenantId" = ${T_MANUAL}`;
      expect(eventosDeIa[0]!.n).toBe(0);
      expect(await somaDiretaDoMes(T_MANUAL)).toBe(4);

      const { podeAssinar } = await comoMedico(T_MANUAL);
      expect((await podeAssinar(1)).restante).toBe(6);
    });

    it("@spec:icp-certillion:AC-5.1.6 esgotar a franquia de IA não mexe no teto de assinaturas — eixos independentes", async () => {
      // Esgota `ai_consults` do tenant (CLINICA = 200) pelo dono…
      await owner.$executeRaw`
        INSERT INTO "UsageCounter" ("id","tenantId","kind","period","count")
        VALUES (gen_random_uuid()::text, ${T_MANUAL}, 'ai_consults', ${usagePeriod(new Date())}, 200)
        ON CONFLICT ("tenantId","kind","period") DO UPDATE SET "count" = 200
      `;
      // …e a franquia de ASSINATURAS não se move: mesmos 6 de folga.
      const { podeAssinar } = await comoMedico(T_MANUAL);
      expect(await podeAssinar(6)).toEqual({ ok: true, restante: 6 });
    });

    /* ── AC-5.1.5: o disjuntor global, em camada PRÓPRIA ────────────────── */

    it("@spec:icp-certillion:AC-5.1.5 o teto GLOBAL recusa mesmo com franquia de plano sobrando — e a frase não vende upgrade", async () => {
      /*
       * O cap é posicionado ABAIXO do baseline fresco (folga de 20 na direção
       * monotônica: linha cobrada nova de outra suíte só reforça a recusa).
       * T_GLOBAL_A usou 3 de um teto de 100 — o plano dele está folgado, e
       * é exatamente o cenário da D57: a credencial estoura pela SOMA.
       */
      const baseline = await somaDiretaDoMes();
      expect(baseline).toBeGreaterThanOrEqual(74); // 60+5+4+3+2 das fixtures
      process.env.SIGNATURE_MONTHLY_HARD_CAP = String(Math.max(0, baseline - 20));

      const { podeAssinar, alerta } = await comoMedico(T_GLOBAL_A);
      const r = await podeAssinar(1);
      expect(r.ok).toBe(false);
      expect(r.restante).toBe(0);
      expect(r.mensagem).toBe(MENSAGEM_DE_TETO_GLOBAL_DE_ASSINATURAS);
      // A frase afirma "a equipe já foi alertada" — e no teto o alerta SEMPRE
      // disparou na mesma chamada (B432: verdade no instante em que se escreve).
      expect(alerta).toHaveBeenCalledTimes(1);
      expect(String(alerta.mock.calls[0]?.[1])).toContain("80%");
    });

    it("@spec:icp-certillion:AC-5.1.5 o alerta ao dono dispara ao cruzar 80% do cap, ANTES de bater — a assinatura ainda sai", async () => {
      const baseline = await somaDiretaDoMes();
      // usado/cap ≈ baseline/(baseline+10) ≥ 88% com o lastro — acima do
      // limiar, abaixo do teto: alerta SIM, recusa NÃO.
      process.env.SIGNATURE_MONTHLY_HARD_CAP = String(baseline + 10);

      const { podeAssinar, alerta } = await comoMedico(T_GLOBAL_B);
      const r = await podeAssinar(1);
      expect(r.ok).toBe(true);
      expect(alerta).toHaveBeenCalledTimes(1);
      const chamada = alerta.mock.calls[0]!;
      expect(String(chamada[1])).toContain("80%");
      expect(chamada[3]).toMatchObject({ hardCap: baseline + 10 });
    });

    it("@spec:icp-certillion:AC-5.1.5 as duas camadas provadas SEPARADAS: com o global folgado, quem governa é só o plano", async () => {
      // (o afterEach devolveu o cap folgado) — T_GLOBAL_A tem 3 de 100: passa, e o
      // restante é o do PLANO (97), não o do disjuntor.
      const { podeAssinar, alerta } = await comoMedico(T_GLOBAL_A);
      expect(await podeAssinar(1)).toEqual({ ok: true, restante: 97 });
      // Longe dos 80% do cap folgado: silêncio — o alerta não vira ruído.
      expect(alerta).not.toHaveBeenCalled();
    });

    /* ── AC-5.1.7: a virada de mês, no fuso DA CLÍNICA ──────────────────── */

    it("@spec:icp-certillion:AC-5.1.7 um instante que já é setembro em UTC ainda é agosto na clínica — e o consumo de agosto ainda conta", async () => {
      /*
       * Relógio CONTROLADO (B456/B472a: fixture absoluta só é bomba quando
       * confrontada com o relógio de parede — aqui o relógio é o do teste):
       * 2026-09-01T01:00Z = 31/08 22:00 em São Paulo. O ato cobrado de 15/08
       * pertence ao mês corrente DA CLÍNICA, então o teto de 1 está tomado.
       * Uma implementação em UTC leria "setembro", contaria ZERO e liberaria —
       * é o caso que REPROVARIA em UTC (lição B402).
       */
      await gravarTentativa(T_FUSO, {
        cobrada: true,
        status: "BAIXADA",
        createdAt: new Date("2026-08-15T12:00:00.000Z"),
      });
      vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-09-01T01:00:00.000Z") });
      const { podeAssinar } = await comoMedico(T_FUSO);
      const r = await podeAssinar(1);
      expect(r.ok).toBe(false);
      expect(r.restante).toBe(0);
    });

    it("@spec:icp-certillion:AC-5.1.7 a virada zera: em setembro da clínica a franquia volta — e o ato das 22h30 de 31/08 (SP) fica em agosto", async () => {
      /*
       * A outra direção do mesmo defeito: 2026-09-01T01:30Z é 31/08 22:30 em
       * São Paulo — AGOSTO da clínica, setembro do UTC. Com o relógio em 05/09
       * (SP), o mês corrente é setembro: consumo 0, teto 1 livre. A
       * implementação em UTC contaria essa linha em setembro e recusaria.
       */
      await gravarTentativa(T_FUSO, {
        cobrada: true,
        status: "BAIXADA",
        createdAt: new Date("2026-09-01T01:30:00.000Z"),
      });
      vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-09-05T12:00:00.000Z") });
      const { podeAssinar } = await comoMedico(T_FUSO);
      expect(await podeAssinar(1)).toEqual({ ok: true, restante: 1 });
    });

    it("@spec:icp-certillion:AC-5.1.7 a view global recorta o mês pelo MESMO fuso — os dois números não brigam", async () => {
      /*
       * A janela do tenant é calculada no runtime (date-fns-tz) e a global no
       * Postgres (AT TIME ZONE) — duas implementações da mesma pergunta. O
       * instante-disciminante de cima é o juiz: a linha de 01:30Z tem de estar
       * no período "2026-08" da view, nunca em "2026-09".
       */
      const porPeriodo = await owner.$queryRaw<{ period: string; n: number }[]>`
        SELECT to_char(("createdAt" AT TIME ZONE 'UTC') AT TIME ZONE 'America/Sao_Paulo', 'YYYY-MM') AS period,
               count(*)::int AS n
        FROM "SignatureAttempt"
        WHERE "tenantId" = ${T_FUSO} AND "transactionId" IS NOT NULL
        GROUP BY 1 ORDER BY 1
      `;
      // As duas linhas de T_FUSO (15/08 12:00Z e 01/09 01:30Z) são AGOSTO.
      expect(porPeriodo).toEqual([{ period: "2026-08", n: 2 }]);

      const view = await owner.$queryRaw<{ period: string; assinaturas: bigint }[]>`
        SELECT v."period", v."assinaturas" FROM signature_monthly_consumption v
        WHERE v."period" IN ('2026-08','2026-09')
        ORDER BY v."period"
      `;
      const agosto = view.find((l) => l.period === "2026-08");
      expect(Number(agosto?.assinaturas ?? 0)).toBeGreaterThanOrEqual(2);
    });

    it("@spec:icp-certillion:AC-5.1.7 a linha-fronteira NÃO vaza para o mês seguinte da view — o delta de setembro é ZERO (conserto do A4)", async () => {
      /*
       * O caso acima confere que a linha ENTRA no mês da clínica; o achado A4
       * do gate de features mediu que ele não conferia a outra metade — uma
       * view que classificasse a fronteira no mês ERRADO continuaria verde,
       * porque `2026-08 >= 2` não discrimina num agregado com ~74 linhas.
       *
       * Aqui o par de períodos é 9999 (a convenção da bancada do admin: fora
       * da faixa real, nada mais escreve lá) e o tenant é DEDICADO (T_VIEW),
       * para não mexer no groupBy exato do caso acima:
       * 9999-09-01T01:30Z = 31/08/9999 22:30 em SP → AGOSTO da clínica,
       * setembro do UTC. Uma view em UTC cru a classificaria em "9999-09".
       */
      await gravarTentativa(T_VIEW, {
        cobrada: true,
        status: "BAIXADA",
        createdAt: new Date("9999-09-01T01:30:00.000Z"),
      });
      const view = await owner.$queryRaw<{ period: string; assinaturas: bigint }[]>`
        SELECT v."period", v."assinaturas" FROM signature_monthly_consumption v
        WHERE v."period" IN ('9999-08','9999-09')
        ORDER BY v."period"
      `;
      const agosto = Number(view.find((l) => l.period === "9999-08")?.assinaturas ?? 0n);
      const setembro = Number(view.find((l) => l.period === "9999-09")?.assinaturas ?? 0n);
      // A linha pousou no mês DA CLÍNICA…
      expect(agosto).toBeGreaterThanOrEqual(1);
      // …e NÃO no mês do UTC: o delta de setembro tem de ser zero.
      expect(setembro).toBe(0);
    });

    /* ── Sonda M21 — a janela é por `createdAt`, nunca `updatedAt` (Q6) ──── */

    it("retentativa que cruza a virada NÃO devolve franquia: o consumo é por createdAt, e updatedAt movido não libera (sonda M21)", async () => {
      /*
       * `updatedAt` se move a cada retentativa/baixa; o docblock do produto
       * declara o porquê do `createdAt` (Q6), e o gate de discriminação mediu
       * que NENHUM teste o prendia (M21 sobreviveu a 92 casos verdes): as
       * fixtures inserem tudo "hoje" e os dois campos nunca se separam.
       *
       * A linha abaixo nasce COBRADA agora (`createdAt` = agora) com o
       * `updatedAt` já no mês seguinte — inserida por SQL cru do instrumento,
       * porque o `@updatedAt` do client não deixaria. Sob a mutação, a
       * contagem leria 0 pelo `updatedAt` e LIBERARIA com o teto de 1 tomado —
       * dinheiro acima do teto (INV-1).
       */
      const agora = new Date();
      const updatedAtNoMesSeguinte = new Date(
        zonedNextMonthStart(agora).getTime() + 12 * 3600_000,
      );
      await owner.$executeRaw`
        INSERT INTO "SignatureAttempt"
          ("id","tenantId","userId","targetKind","targetId","sourceSha256",
           "profile","adapter","status","transactionId","createdAt","updatedAt")
        VALUES
          (gen_random_uuid()::text, ${T_JANELA}, ${MEDICO}, 'DOCUMENT',
           ${`doc-janela-${randomUUID()}`}, ${sha()}, 'AD_RB', 'mock', 'BAIXADA',
           ${`tx-janela-${randomUUID()}`}, ${agora}, ${updatedAtNoMesSeguinte})
      `;

      const { podeAssinar } = await comoMedico(T_JANELA);
      const r = await podeAssinar(1);
      expect(r.ok).toBe(false); // M21 leria 0 pelo updatedAt e liberaria
      expect(r.restante).toBe(0);
    });

    /* ── S1 do gate de segurança — a INV-1 é garantia de SERVIDOR ────────── */

    it("@spec:icp-certillion:AC-5.1.3 a ACTION chamada DIRETO com o teto tomado é recusada no servidor, ANTES do ato cobrado (S1/INV-1)", async () => {
      // Âncora: o teto 5 de T_TETO5 está TOMADO (soma direta pelo dono).
      expect(await somaDiretaDoMes(T_TETO5)).toBe(5);

      const cobrancas = { assinar: 0 };
      const port = {
        createAuthLink: async () => ({ url: "" }),
        completeAuth: async () => ({ credential: {} }),
        // O upload NÃO cobra e acontece antes do portão — pode rodar.
        uploadDocument: async () => ({ documentHash: "dh-s1" }),
        // O passo que COBRA: se rodar, o portão de servidor não existe.
        requestSignature: async () => {
          cobrancas.assinar += 1;
          throw new Error("🔴 ATO COBRADO ACIMA DO TETO — a INV-1 continua só no cliente");
        },
        downloadDocument: async () => {
          throw new Error("download sem cobrança");
        },
      };
      const signDocument = await comoAcaoDeAssinar(T_TETO5, port);
      const res = await signDocument({ documentId: DOC_S1 });

      expect(res.ok).toBe(false);
      if (res.ok) return;
      // A frase INTEIRA da recusa é a de `@repo/contracts` — manda AMPLIAR O
      // PLANO (repetir não muda o teto), nunca a do rate limit ("aguarde").
      expect(res.error).toBe(
        "A franquia de assinaturas digitais do plano acabou neste mês. " +
          "Amplie o plano para continuar assinando — tentar de novo não muda o teto.",
      );
      expect(cobrancas.assinar, "🔴 o passo COBRADO rodou acima do teto").toBe(0);
      // E nada novo foi cobrado: a soma direta continua 5.
      expect(await somaDiretaDoMes(T_TETO5)).toBe(5);
    });

    /* ── A2 — a corrida na borda do teto, contra o Postgres ──────────────── */

    it("@spec:icp-certillion:AC-5.1.3 duas assinaturas SIMULTÂNEAS com 1 vaga estouram no MÁXIMO por 1 — e o ato seguinte é recusado sem cobrar (A2)", async () => {
      /*
       * A régua é a da SPEC ("estourar por 1 é aceitável, por 50 não") — o
       * caso alternativo que ficou sem execução até o achado A2. A barreira
       * mora no UPLOAD (que vem antes do portão e não cobra): as duas
       * execuções só seguem quando AMBAS chegaram — a disputa acontece
       * provadamente na região da corrida, não em série por acidente.
       */
      expect(await somaDiretaDoMes(T_BORDA)).toBe(0); // teto 1 → exatamente 1 vaga

      let chegaram = 0;
      let liberar!: () => void;
      const todasChegaram = new Promise<void>((r) => {
        liberar = r;
      });
      const cobradasPeloPort: string[] = [];
      const port = {
        createAuthLink: async () => ({ url: "" }),
        completeAuth: async () => ({ credential: {} }),
        uploadDocument: async () => {
          chegaram += 1;
          if (chegaram >= 2) liberar();
          await Promise.race([todasChegaram, new Promise((r) => setTimeout(r, 5_000))]);
          return { documentHash: `dh-borda-${chegaram}` };
        },
        requestSignature: async () => {
          const transactionId = `tx-borda-${randomUUID()}`;
          cobradasPeloPort.push(transactionId);
          return { transactionId, signedAt: new Date() };
        },
        downloadDocument: async () => ({ signedPdf: new Uint8Array([9, 9, 9]) }),
      };
      const signDocument = await comoAcaoDeAssinar(T_BORDA, port);
      const resultados = await Promise.all([
        signDocument({ documentId: DOC_BORDA_1 }),
        signDocument({ documentId: DOC_BORDA_2 }),
      ]);

      // ÂNCORA ANTI-VÁCUO: sem isto, uma rodada em série "provaria" que não
      // houve estouro — sem nunca ter havido corrida.
      expect(chegaram, "as execuções não chegaram a disputar").toBe(2);

      const cobradas = await somaDiretaDoMes(T_BORDA);
      // Estourar por 1 é aceitável (leitura antecipada de cada ato); por mais, não.
      expect(cobradas).toBeGreaterThanOrEqual(1);
      expect(cobradas).toBeLessThanOrEqual(2);
      // O port e o banco contam a MESMA cobrança — nenhuma evaporou.
      expect(cobradasPeloPort).toHaveLength(cobradas);
      // Quem foi recusado levou a frase de FRANQUIA, nunca a do rate limit.
      for (const r of resultados) {
        if (!r.ok) expect(r.error).toMatch(/franquia|amplie o plano/i);
      }

      // Com o teto agora tomado de verdade, o TERCEIRO ato é recusado com
      // ZERO chamadas ao passo cobrado — o portão lê o estado fresco.
      const cobrancas3 = { assinar: 0 };
      const portQueLanca = {
        createAuthLink: async () => ({ url: "" }),
        completeAuth: async () => ({ credential: {} }),
        uploadDocument: async () => ({ documentHash: "dh-borda-3" }),
        requestSignature: async () => {
          cobrancas3.assinar += 1;
          throw new Error("🔴 cobrou com o teto tomado");
        },
        downloadDocument: async () => {
          throw new Error("download sem cobrança");
        },
      };
      const signDeNovo = await comoAcaoDeAssinar(T_BORDA, portQueLanca);
      const r3 = await signDeNovo({ documentId: DOC_BORDA_3 });
      expect(r3.ok).toBe(false);
      expect(cobrancas3.assinar).toBe(0);
      expect(await somaDiretaDoMes(T_BORDA)).toBe(cobradas);
    });
  },
);
