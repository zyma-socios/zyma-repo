// @vitest-environment node
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

/**
 * A LEITURA DO PAINEL DE IA CONTRA O BANCO DE VERDADE (sprint 7 — D153).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ POR QUE ESTE ARQUIVO PRECISA DO BANCO
 *
 * A D153 trocou uma view por `groupBy` direto na tabela de chamadas. O que ela
 * herda junto é tudo o que a view dava de graça, e nada disso se prova com
 * dublê:
 *
 *   1. **o agrupamento** — que `by: ["provider", "model"]` de fato separa dois
 *      modelos do mesmo provedor, e que a soma bate;
 *   2. **a linha de `tenantId` NULO** — que ela ENTRA no total geral e FICA DE
 *      FORA da soma por clínica. É a armadilha nº 1 da D153, e ela é silenciosa:
 *      `NULL = 'x'` nunca é TRUE, então a soma por tenant simplesmente ignora a
 *      linha, sem erro;
 *   3. **o alvo nomeado do `verificar-seguranca`** — que a consulta devolve
 *      AGREGADO, nunca linha de chamada com `refId`.
 *
 * Um dublê de Prisma provaria que eu chamei `groupBy` com os argumentos que EU
 * escrevi. É a regra do "Não repetir", com lastro de DUAS ocorrências: a
 * `ClientePurga` tinha teste, tinha dublê, e descrevia um cliente que não
 * compilava; a `rejeitarPropostaPendente` tinha três guardas que sobreviviam à
 * mutação contra o banco.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ EM DEV O PAPEL É OUTRO, E ISSO LIMITA O QUE ESTE ARQUIVO PROVA
 *
 * O `grant-admin-write.sql` diz que o painel roda como OWNER em dev e como
 * `zyma_admin` em produção. Então um caso que passe aqui por ser owner **não
 * prova nada sobre produção** — e é por isso que o BYPASSRLS de `zyma_admin` é
 * conferido por outro caminho (`grants-dos-modulos-estreitos.test.ts`, que lê o
 * arquivo de grants) em vez de aqui.
 *
 * O que ESTE arquivo prova é a ARITMÉTICA e a FORMA da consulta, que são iguais
 * nos dois ambientes.
 *
 * RUN_DB_TESTS=1 pnpm --filter admin test -- ia-leitura.db
 */

const aqui = dirname(fileURLToPath(import.meta.url));
/*
 * ☠️ O `.env` DO **ADMIN**, NÃO O DO `packages/db` — e a primeira versão deste
 * arquivo carregou o errado. O sintoma é o pior possível: TUDO leu ZERO, e
 * nenhuma consulta deu erro.
 *
 * `packages/db/.env` traz o papel do RUNTIME (`zyma_app`, NOBYPASSRLS).
 * `AiCallUsage` tem RLS por tenant, então uma leitura por aquele papel sem
 * `app.current_tenant` devolve **0 linhas, sem erro** — é literalmente o
 * parágrafo que o `apps/web/lib/ai-usage.ts` escreveu sobre o teto de gasto
 * ("medido em 21/08/2026: pela tabela o `zyma_app` via 0 linhas; pela view, os
 * mesmos 1994 micros que o owner via").
 *
 * O painel usa `apps/admin/.env.local`, que em dev é `neondb_owner` (e em
 * produção é `zyma_admin`, com BYPASSRLS). ⚠️ Um caso que passe aqui passa por
 * ser OWNER — ele não prova nada sobre o papel de produção, e é por isso que o
 * BYPASSRLS de `zyma_admin` é conferido pelo arquivo de grants, não daqui.
 */
try {
  process.loadEnvFile?.(join(aqui, "..", ".env.local"));
} catch {
  // Ausente: os casos abaixo falham com erro de conexão claro, não em silêncio.
}

const rodar = process.env.RUN_DB_TESTS === "1";

/* A auditoria é dublada: ela tem arquivo próprio e aqui só atrapalharia. */
vi.mock("@/lib/admin-audit", () => ({ recordAdminAudit: async () => {} }));

const requireDoDb = createRequire(join(aqui, "..", "..", "..", "packages", "db", "package.json"));
const { PrismaClient } = requireDoDb("@prisma/client") as {
  PrismaClient: new (opts: unknown) => {
    $executeRaw: (s: TemplateStringsArray, ...v: unknown[]) => Promise<number>;
    $disconnect: () => Promise<void>;
    aiCallUsage: { createMany: (a: unknown) => Promise<{ count: number }> };
    aiModelPrice: { deleteMany: (a: unknown) => Promise<{ count: number }> };
    organization: { create: (a: unknown) => Promise<unknown>; createMany: (a: unknown) => Promise<unknown> };
    subscription: { create: (a: unknown) => Promise<unknown>; createMany: (a: unknown) => Promise<unknown> };
    usageCounter: { create: (a: unknown) => Promise<unknown>; createMany: (a: unknown) => Promise<unknown> };
    tenantEntitlementOverride: { create: (a: unknown) => Promise<unknown> };
    adminUser: { upsert: (a: unknown) => Promise<unknown>; delete: (a: unknown) => Promise<unknown> };
  };
};
const owner = new PrismaClient({ datasources: { db: { url: process.env.DIRECT_URL } } });

const {
  readOrganizations,
  franquiaDeAssistentePorTenant,
  readPainelDeIa,
  consumoDeIaPorTenant,
  consumoDeIaDoTenant,
  criarPrecoDeIa,
  readPrecosDeIa,
  PrecoDeIaJaExisteError,
} = await import("@/lib/business-data-access");

/**
 * Período fora da faixa real — `9999-07` nunca colide com produção nem com o
 * mês corrente, e a limpeza apaga por prefixo sem risco de levar linha de
 * verdade junto.
 */
const P = "9999-07";
/** O `kind` do contador de franquia do assistente (D112). */
const AI_ASSISTANTE = "ai_assistant";
/** ⚠️ `readOrganizations` audita — precisa de um `adminUserId` que EXISTA (FK). */
const ADMIN_LISTA = "adm_bancada_lista_9999";
const T_A = randomUUID();
const T_B = randomUUID();

async function limpar() {
  await owner.$executeRaw`DELETE FROM "AiCallUsage" WHERE "period" LIKE '9999-%'`;
}

describe.skipIf(!rodar)("o painel soma o que a D153 mandou somar", () => {
  beforeAll(async () => {
    await limpar();
    /*
     * ⚠️ SEMEADO PELO OWNER, e não pelo runtime: `AiCallUsage` tem RLS por
     * tenant, e a linha de `tenantId` NULO — que é metade do que este arquivo
     * prova — NÃO se escreve pelo `zyma_app` (o INSERT nem passa pela policy).
     * O docblock do campo diz isso com todas as letras.
     */
    await owner.aiCallUsage.createMany({
      data: [
        // Clínica A: duas chamadas de scribe COM preço.
        { tenantId: T_A, kind: "scribe", provider: "gemini", model: "gemini-2.5-flash", refId: "draft_1", inputTokens: 1_000, outputTokens: 200, costMicros: 30_000, priceRuleId: "prc_x", period: P },
        { tenantId: T_A, kind: "scribe", provider: "gemini", model: "gemini-2.5-flash", refId: "draft_2", inputTokens: 500, outputTokens: 100, costMicros: 15_000, priceRuleId: "prc_x", period: P },
        // Clínica A: uma do assistente, SEM preço (custo 0 por falta de régua).
        { tenantId: T_A, kind: "assistant", provider: "anthropic", model: "claude-sonnet-4-5", refId: "msg_1", inputTokens: 800, outputTokens: 400, costMicros: 0, priceRuleId: null, period: P },
        // Clínica B: uma do assistente COM preço.
        { tenantId: T_B, kind: "assistant", provider: "anthropic", model: "claude-sonnet-4-5", refId: "msg_2", inputTokens: 300, outputTokens: 150, costMicros: 9_000, priceRuleId: "prc_y", period: P },
        // ☠️ A LINHA SEM CLÍNICA — hoje não existe nenhuma em produção, e é
        // exatamente por isso que ela precisa de um caso: quando a primeira
        // aparecer, ninguém vai lembrar de conferir.
        { tenantId: null, kind: "assistant", provider: "anthropic", model: "claude-sonnet-4-5", refId: null, inputTokens: 100, outputTokens: 50, costMicros: 6_000, priceRuleId: "prc_y", period: P },
      ],
    });
  });

  afterAll(async () => {
    await limpar();
    await owner.$disconnect();
  });

  it("o total do período soma TUDO, inclusive a linha sem clínica @spec:AC-7.1.1", async () => {
    const painel = await readPainelDeIa({ adminUserId: "adm_1", periodo: P });

    expect(painel.total.chamadas).toBe(5);
    // 30.000 + 15.000 + 0 + 9.000 + 6.000
    expect(painel.total.custoMicros).toBe(60_000);
  });

  it("a quebra por tipo separa scribe de assistente, e as somas batem @spec:AC-7.1.1", async () => {
    const painel = await readPainelDeIa({ adminUserId: "adm_1", periodo: P });

    const porKind = new Map(painel.porKind.map((l) => [l.chave, l]));
    expect(porKind.get("scribe")?.chamadas).toBe(2);
    expect(porKind.get("scribe")?.custoMicros).toBe(45_000);
    expect(porKind.get("assistant")?.chamadas).toBe(3);
    expect(porKind.get("assistant")?.custoMicros).toBe(15_000);
  });

  /**
   * 🔴 A CONTAGEM DE SEM-PREÇO É O QUE SEPARA "R$ 0,00" DE "INDISPONÍVEL".
   *
   * `costMicros` de uma chamada sem preço é 0, e 0 somado é indistinguível de
   * "não gastou". Sem esta segunda consulta, a tela mentiria com cara de número.
   */
  it("🔴 as chamadas sem preço são contadas à parte @spec:AC-7.1.2", async () => {
    const painel = await readPainelDeIa({ adminUserId: "adm_1", periodo: P });

    const assistente = painel.porKind.find((l) => l.chave === "assistant")!;
    expect(assistente.chamadas).toBe(3);
    expect(assistente.chamadasSemPreco).toBe(1);
    // O scribe deste período está inteiro carimbado.
    expect(painel.porKind.find((l) => l.chave === "scribe")!.chamadasSemPreco).toBe(0);
  });

  it("a quebra por modelo junta provedor e modelo na chave @spec:AC-7.1.1", async () => {
    const painel = await readPainelDeIa({ adminUserId: "adm_1", periodo: P });

    const chaves = painel.porModelo.map((l) => l.chave);
    expect(chaves).toContain("gemini · gemini-2.5-flash");
    expect(chaves).toContain("anthropic · claude-sonnet-4-5");
  });

  /**
   * ☠️ ALVO NOMEADO DO `verificar-seguranca:full` DESTE SPRINT.
   *
   * A view que a D153 recusou era um objeto ESTREITO: não tinha como devolver
   * `refId` nem que alguém pedisse. Com `groupBy` na tabela, a estreiteza passou
   * a depender de disciplina — e este caso a devolve para o campo estrutural.
   *
   * `refId` é o id do rascunho, do registro importado ou da mensagem: é a chave
   * que liga a linha de custo a um ATO CLÍNICO de uma clínica específica. O
   * painel não tem nada que fazer com ela.
   */
  /*
   * ⚠️ **A TAG DESTE CASO SAIU** — achado do `evaluator` na 1ª rodada, e ele
   * estava certo. Este arquivo dubla `@/lib/admin-audit` no topo: ele não pode
   * dizer NADA sobre auditoria. O que prova é o alvo da **D153** (agregado,
   * nunca `refId`), que é real e valioso — e não tem criterion próprio na SPEC,
   * porque nasceu como alvo do gate de segurança. A prova do criterion de
   * auditoria mudou-se para `ia-auditoria.db.test.ts`, que lê a `AdminAuditLog`
   * de verdade e SEM dublê.
   */
  it("🔴 a leitura devolve AGREGADO — nunca `refId`", async () => {
    const painel = await readPainelDeIa({ adminUserId: "adm_1", periodo: P });

    const serializado = JSON.stringify(painel);
    expect(serializado).not.toContain("refId");
    expect(serializado).not.toContain("draft_1");
    expect(serializado).not.toContain("msg_1");
  });

  /**
   * 🔴 A ARMADILHA Nº 1 DA D153, E ELA É SILENCIOSA.
   *
   * A soma POR CLÍNICA deixa a linha de `tenantId` NULO de fora — `NULL = 'x'`
   * nunca é TRUE. Hoje isso não muda número nenhum, porque não existe linha
   * assim em produção. No dia em que existir, o total por clínica deixa de bater
   * com o total geral, sem nada acender.
   *
   * ⚠️ Este caso NÃO afirma que a soma por tenant está errada: ela responde
   * outra pergunta. O que ele garante é que a diferença seja MEDIDA, e que quem
   * for investigar "por que os dois totais discordam" tenha onde bater.
   */
  it("🔴 a soma POR CLÍNICA exclui a linha sem clínica — e a diferença é medida @spec:AC-7.2.1", async () => {
    const painel = await readPainelDeIa({ adminUserId: "adm_1", periodo: P });
    const porTenant = await consumoDeIaPorTenant(P);

    const somaPorClinica = [...porTenant.values()].reduce((n, l) => n + l.custoMicros, 0);

    expect(painel.total.custoMicros).toBe(60_000);
    expect(somaPorClinica).toBe(54_000);
    // A diferença é exatamente a linha órfã. Se este número mudar, alguém
    // acrescentou uma segunda — e o painel precisa saber.
    expect(painel.total.custoMicros - somaPorClinica).toBe(6_000);
    // E o mapa não tem chave vazia nem "null" disfarçado de tenant.
    expect([...porTenant.keys()].sort()).toEqual([T_A, T_B].sort());
  });

  it("o consumo de UMA clínica bate com o da agregação @spec:AC-7.2.1", async () => {
    const soDoA = await consumoDeIaDoTenant(T_A, P);

    expect(soDoA.chamadas).toBe(3);
    expect(soDoA.custoMicros).toBe(45_000);
    expect(soDoA.chamadasSemPreco).toBe(1);
  });

  /**
   * 🔴 CLÍNICA SEM CHAMADA DEVOLVE ZERADO, e quem distingue "zero" de "não
   * houve" é `chamadas` — nunca `custoMicros`, que é 0 nos dois casos.
   */
  it("🔴 clínica sem chamada no período volta zerada, não indefinida @spec:AC-7.2.3", async () => {
    const nenhum = await consumoDeIaDoTenant(randomUUID(), P);

    expect(nenhum.chamadas).toBe(0);
    expect(nenhum.custoMicros).toBe(0);
    expect(nenhum.chamadasSemPreco).toBe(0);
  });

  it("período sem nenhuma chamada devolve total zerado e listas vazias @spec:AC-7.1.1", async () => {
    const vazio = await readPainelDeIa({ adminUserId: "adm_1", periodo: "9999-12" });

    expect(vazio.total.chamadas).toBe(0);
    expect(vazio.porKind).toEqual([]);
    expect(vazio.porModelo).toEqual([]);
  });
});

/**
 * O PREÇO É APPEND-ONLY, E QUEM IMPÕE ISSO É O BANCO (AC-7.1.3).
 *
 * ☠️ A TELA JÁ NÃO OFERECE editar nem apagar — isso tem caso próprio em
 * `ia-painel-na-tela.test.tsx`. Este bloco é a OUTRA metade, e ela existe
 * porque confiar só numa das duas produziu o B291 e o B243 nesta base.
 *
 * ⚠️ Em DEV o painel roda como `neondb_owner`, que PODE apagar. Então este
 * arquivo não consegue provar o `REVOKE` de produção — quem prova é o
 * `grants-dos-modulos-estreitos.test.ts`, lendo o arquivo de grants. O que se
 * prova aqui é o `@@unique(provider, model, effectiveFrom)`, que vale nos dois
 * ambientes e é o que impede o custo do mês de depender da ORDEM em que o banco
 * devolveu as linhas.
 */
describe.skipIf(!rodar)("o preço de modelo, contra o banco", () => {
  const PROVIDER = "stub";
  const MODEL = "modelo-de-bancada-9999";
  const VIGENCIA = new Date("2099-07-01T03:00:00.000Z");

  async function limparPrecos() {
    await owner.aiModelPrice.deleteMany({ where: { model: MODEL } });
  }

  beforeAll(limparPrecos);
  afterAll(limparPrecos);

  it("acrescenta um preço, com a cotação e a origem @spec:AC-7.1.6", async () => {
    const { id } = await criarPrecoDeIa({
      adminUserId: "adm_1",
      provider: PROVIDER,
      model: MODEL,
      inputMicrosPerMTok: 15_000_000,
      outputMicrosPerMTok: 75_000_000,
      cacheWriteMicrosPerMTok: 0,
      cacheReadMicrosPerMTok: 0,
      effectiveFrom: VIGENCIA,
      cotacao: { valor: 5.1625, data: new Date("2099-06-30T03:00:00.000Z"), origem: "ptax" },
    });
    expect(id).toBeTruthy();

    const linha = (await readPrecosDeIa("adm_1")).find((p) => p.id === id)!;
    expect(linha.usdToBrlSource).toBe("ptax");
    /*
     * ⚠️ `Decimal` → `number` acontece na LEITURA. Sem a conversão, isto voltaria
     * como objeto do Prisma e a tela imprimiria `[object Object]` — que é o tipo
     * de defeito que só aparece com o banco de verdade no meio.
     */
    expect(typeof linha.usdToBrl).toBe("number");
    expect(linha.usdToBrl).toBeCloseTo(5.1625, 4);
  });

  /**
   * 🔴 DOIS PREÇOS COM A MESMA VIGÊNCIA TORNARIAM O CUSTO DO MÊS DEPENDENTE DA
   * ORDEM EM QUE O BANCO DEVOLVEU AS LINHAS — o mesmo número mudando entre dois
   * refreshes, sem nada ter mudado. É o B300, que esta base já pagou uma vez com
   * 120¢ e 999¢ decididos por ordem alfabética.
   *
   * ⚠️ E o `P2002` vira erro de NEGÓCIO, não 500: o formulário não tem nada
   * errado, o mundo é que já tem esta linha.
   */
  it("🔴 vigência repetida é recusada pelo BANCO, e vira erro de negócio @spec:AC-7.1.3", async () => {
    const denovo = () =>
      criarPrecoDeIa({
        adminUserId: "adm_1",
        provider: PROVIDER,
        model: MODEL,
        inputMicrosPerMTok: 1,
        outputMicrosPerMTok: 1,
        cacheWriteMicrosPerMTok: 0,
        cacheReadMicrosPerMTok: 0,
        effectiveFrom: VIGENCIA,
        cotacao: null,
      });

    await expect(denovo()).rejects.toBeInstanceOf(PrecoDeIaJaExisteError);

    // E não sobrou linha meio-gravada: a transação é tudo ou nada.
    const doModelo = (await readPrecosDeIa("adm_1")).filter((p) => p.model === MODEL);
    expect(doModelo).toHaveLength(1);
  });

  it("outra vigência do MESMO modelo é aceita — o histórico é o produto @spec:AC-7.1.3", async () => {
    await criarPrecoDeIa({
      adminUserId: "adm_1",
      provider: PROVIDER,
      model: MODEL,
      inputMicrosPerMTok: 2,
      outputMicrosPerMTok: 2,
      cacheWriteMicrosPerMTok: 0,
      cacheReadMicrosPerMTok: 0,
      effectiveFrom: new Date("2099-08-01T03:00:00.000Z"),
      cotacao: null,
    });

    const doModelo = (await readPrecosDeIa("adm_1")).filter((p) => p.model === MODEL);
    expect(doModelo).toHaveLength(2);
    // Do mais novo para o mais velho dentro do modelo.
    expect(doModelo[0]!.effectiveFrom.getTime()).toBeGreaterThan(doModelo[1]!.effectiveFrom.getTime());
  });
});

/**
 * ☠️ O RAMO `sortBy: "ia"` E O RESOLVEDOR DA FRANQUIA — o bloqueio B1 da 1ª
 * rodada do `evaluator` (features 7.3, `AC-7.3.1` a `AC-7.3.3`).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * O QUE ELE ACHOU, E POR QUE NADA PEGAVA
 *
 * Nenhum arquivo chamava `readOrganizations({ sortBy: "ia" })`, e o sensor de
 * discriminação **nunca varreu `business-data-access.ts`** — o arquivo que
 * recebeu 710 das 2566 linhas do diff ficou de fora da tabela do gate. Três
 * mutações simultâneas passaram com `apps/admin` **1294/1294 verde**:
 *
 * | # | mutação | consequência |
 * |---|---|---|
 * | M1 | inverter o comparador do `sort` | `?sort=ia&dir=desc` devolve quem MENOS consome |
 * | M2 | `.slice(skip, skip + pageSize)` → `.slice(0, pageSize)` | toda página mostra a página 1 |
 * | M3 | ignorar a exceção por tenant | a célula mostra o teto do PLANO, não o dela |
 *
 * ☠️ **A M3 é a mais grave, e existia um teste com exatamente esse nome.**
 * `ia-coluna-da-lista.test.tsx` tem *"🔴 exceção por tenant mostra o limite DA
 * EXCEÇÃO"* — e ele sobrevive porque monta o `franquia` À MÃO e passa como prop.
 * Prova o COMPONENTE; nunca o RESOLVEDOR que produz a prop. É a pergunta de
 * controle do `AGENTS.md` respondida com *"uma que eu construí"* — o mesmo
 * mecanismo que reprovou o sprint 6 duas vezes.
 *
 * ⛔ Por isso este bloco não usa dublê nenhum: ele semeia clínicas, assinaturas,
 * catálogo, exceção e contadores no Postgres, e chama as funções de produção.
 */
describe.skipIf(!rodar)("a ordenação por consumo e a franquia, contra o banco", () => {
  /** Três clínicas com consumos DIFERENTES e ordem conhecida. */
  const O_ALTA = `t9alta${Date.now().toString(36)}`;
  const O_MEDIA = `t9media${Date.now().toString(36)}`;
  const O_BAIXA = `t9baixa${Date.now().toString(36)}`;
  const TODAS = [O_ALTA, O_MEDIA, O_BAIXA];
  /** ⚠️ O período da franquia é o MÊS CORRENTE — a coluna se chama "IA (mês)". */
  const PERIODO = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
  })
    .format(new Date())
    .slice(0, 7);

  async function limparFranquia() {
    await owner.$executeRaw`DELETE FROM "UsageCounter" WHERE "tenantId" LIKE 't9%'`;
    await owner.$executeRaw`DELETE FROM "TenantEntitlementOverride" WHERE "tenantId" LIKE 't9%'`;
    await owner.$executeRaw`DELETE FROM "Subscription" WHERE "tenantId" LIKE 't9%'`;
    await owner.$executeRaw`DELETE FROM "organization" WHERE id LIKE 't9%'`;
  }

  beforeAll(async () => {
    await limparFranquia();
    /*
     * ⚠️ `readOrganizations` AUDITA (`organizations.listed`), e
     * `AdminAuditLog.adminUserId` tem FK para `AdminUser` — sem esta linha os
     * casos de ordenação apanham de violação de chave estrangeira, não do que
     * eles medem. É informação sobre o produto: a trilha não aceita autor que
     * não existe.
     */
    await owner.adminUser.upsert({
      where: { id: ADMIN_LISTA },
      update: {},
      create: {
        id: ADMIN_LISTA,
        name: "Bancada da lista",
        email: `${ADMIN_LISTA}@bancada.invalid`,
        updatedAt: new Date(),
      },
    });

    /*
     * ⚠️ Os NOMES são escolhidos para que a ordem alfabética seja DIFERENTE da
     * ordem de consumo. Sem isso, um `sort` que caísse de volta no eixo do banco
     * (`createdAt`/`name`) poderia acertar por coincidência — e o caso passaria
     * sem exercitar a ordenação que ele nomeia.
     *
     * consumo: ALTA(900) > MEDIA(400) > BAIXA(50)
     * nome:    "AAA baixa" < "MMM media" < "ZZZ alta"
     */
    await owner.organization.createMany({
      data: [
        { id: O_ALTA, name: "ZZZ alta", slug: `${O_ALTA}-slug` },
        { id: O_MEDIA, name: "MMM media", slug: `${O_MEDIA}-slug` },
        { id: O_BAIXA, name: "AAA baixa", slug: `${O_BAIXA}-slug` },
      ],
    });

    /*
     * ⚠️ `stripeCustomerId`, `priceId` e `updatedAt` são OBRIGATÓRIOS, e o
     * primeiro é `@unique` — a primeira versão deste bloco apanhou disso. Os
     * valores são de bancada e nunca alcançam o Stripe: nada neste caminho o
     * chama, e o `t9` no prefixo mantém a limpeza segura.
     */
    await owner.subscription.createMany({
      data: TODAS.map((tenantId) => ({
        tenantId,
        plan: "CLINICA",
        status: "ACTIVE",
        stripeCustomerId: `cus_bancada_${tenantId}`,
        priceId: "price_bancada",
        updatedAt: new Date(),
      })),
    });

    await owner.usageCounter.createMany({
      data: [
        { tenantId: O_ALTA, kind: AI_ASSISTANTE, period: PERIODO, count: 900 },
        { tenantId: O_MEDIA, kind: AI_ASSISTANTE, period: PERIODO, count: 400 },
        { tenantId: O_BAIXA, kind: AI_ASSISTANTE, period: PERIODO, count: 50 },
      ],
    });

    /*
     * ☠️ A EXCEÇÃO POR TENANT — é ela que a M3 apagava. Só a clínica MÉDIA tem;
     * as outras duas herdam o teto do plano CLINICA.
     */
    await owner.tenantEntitlementOverride.create({
      data: {
        tenantId: O_MEDIA,
        key: "ai_assistant_messages_per_month",
        value: JSON.stringify(2_000),
        reason: "bancada do sprint 7",
      },
    });
  });

  afterAll(async () => {
    await limparFranquia();
    await owner.$executeRaw`DELETE FROM "AdminAuditLog" WHERE "adminUserId" = ${ADMIN_LISTA}`;
    await owner.adminUser.delete({ where: { id: ADMIN_LISTA } }).catch(() => {});
  });

  /**
   * 🔴 M3 — A EXCEÇÃO VENCE O PLANO, e o teste que tinha esse nome não provava.
   */
  it("🔴 a franquia resolve a EXCEÇÃO por tenant, não o teto do plano @spec:AC-7.3.2", async () => {
    const mapa = await franquiaDeAssistentePorTenant(PERIODO);

    const media = mapa.get(O_MEDIA)!;
    expect(media.usadas).toBe(400);
    expect(media.limite).toBe(2_000);
    expect(media.porExcecao).toBe(true);

    /*
     * A asserção que discrimina: a clínica SEM exceção precisa vir com o teto do
     * catálogo, e ele tem de ser DIFERENTE de 2000 — senão a M3 passaria por os
     * dois números coincidirem.
     */
    const alta = mapa.get(O_ALTA)!;
    expect(alta.porExcecao).toBe(false);
    expect(alta.limite).not.toBe(2_000);
    expect(alta.usadas).toBe(900);
  });

  it("clínica com assinatura e sem consumo entra no mapa com zero @spec:AC-7.3.5", async () => {
    const semConsumo = `t9zero${Date.now().toString(36)}`;
    await owner.organization.create({
      data: { id: semConsumo, name: "Sem consumo", slug: `${semConsumo}-slug` },
    });
    await owner.subscription.create({
      data: {
        tenantId: semConsumo,
        plan: "CLINICA",
        status: "ACTIVE",
        stripeCustomerId: `cus_bancada_${semConsumo}`,
        priceId: "price_bancada",
        updatedAt: new Date(),
      },
    });

    const mapa = await franquiaDeAssistentePorTenant(PERIODO);
    /*
     * ⚠️ Ela PRECISA aparecer, com `usadas: 0`. Fora do mapa, a célula mostraria
     * "—" por ausência de dado em vez de por ausência de consumo — e as duas
     * coisas são diferentes (é o que o `AC-7.3.5` separa).
     */
    expect(mapa.get(semConsumo)).toMatchObject({ usadas: 0, porExcecao: false });
  });

  /**
   * 🔴 M1 — A DIREÇÃO DA ORDENAÇÃO.
   *
   * Invertida, `?sort=ia&dir=desc` devolve as clínicas que MENOS consomem — que
   * é o oposto exato do que a coluna existe para responder ("quem puxa o
   * custo"). Nada quebra; a lista fica bonita e errada.
   */
  it("🔴 `sort=ia&dir=desc` traz quem MAIS consome primeiro @spec:AC-7.3.1", async () => {
    const r = await readOrganizations({
      adminUserId: ADMIN_LISTA,
      page: 1,
      pageSize: 50,
      sortBy: "ia",
      sortDir: "desc",
    });

    const nossas = r.items.map((i) => i.tenantId).filter((id) => TODAS.includes(id));
    expect(nossas).toEqual([O_ALTA, O_MEDIA, O_BAIXA]);
  });

  it("🔴 `dir=asc` inverte de verdade @spec:AC-7.3.1", async () => {
    const r = await readOrganizations({
      adminUserId: ADMIN_LISTA,
      page: 1,
      pageSize: 50,
      sortBy: "ia",
      sortDir: "asc",
    });

    const nossas = r.items.map((i) => i.tenantId).filter((id) => TODAS.includes(id));
    expect(nossas).toEqual([O_BAIXA, O_MEDIA, O_ALTA]);
  });

  /**
   * 🔴 M2 — A PAGINAÇÃO.
   *
   * Com `.slice(0, pageSize)`, TODA página devolve a primeira. O `total` continua
   * certo, a paginação continua desenhando os números, e a pessoa clica em
   * "próxima" para sempre vendo o mesmo — sem nenhum erro.
   */
  it("🔴 a página 2 NÃO repete a página 1 @spec:AC-7.3.1", async () => {
    const comum = { adminUserId: ADMIN_LISTA, sortBy: "ia" as const, sortDir: "desc" as const };
    const p1 = await readOrganizations({ ...comum, page: 1, pageSize: 1 });
    const p2 = await readOrganizations({ ...comum, page: 2, pageSize: 1 });

    expect(p1.items).toHaveLength(1);
    expect(p2.items).toHaveLength(1);
    expect(p2.items[0]!.tenantId).not.toBe(p1.items[0]!.tenantId);
    /*
     * E o total é o da BASE FILTRADA, não o da página — sem isso a paginação
     * mostraria uma página só e o restante sumiria da listagem em silêncio.
     */
    expect(p1.total).toBe(p2.total);
    expect(p1.total).toBeGreaterThanOrEqual(3);
  });

  /**
   * ⚠️ A ESTABILIDADE ENTRE PÁGINAS — a razão de o desempate existir.
   *
   * `Array.prototype.sort` é estável desde o ES2019, então clínicas com o MESMO
   * consumo preservam a ordem que o banco deu. Sem isso, a mesma linha fecharia
   * uma página e abriria a seguinte enquanto outra sumia da listagem — com o
   * total do rodapé correto, porque o `count` não erra.
   */
  it("clínicas com o MESMO consumo mantêm ordem estável entre chamadas @spec:AC-7.3.1", async () => {
    const empate = `t9emp${Date.now().toString(36)}`;
    await owner.organization.create({
      data: { id: empate, name: "Empate", slug: `${empate}-slug` },
    });
    await owner.subscription.create({
      data: {
        tenantId: empate,
        plan: "CLINICA",
        status: "ACTIVE",
        stripeCustomerId: `cus_bancada_${empate}`,
        priceId: "price_bancada",
        updatedAt: new Date(),
      },
    });
    await owner.usageCounter.create({
      data: { tenantId: empate, kind: AI_ASSISTANTE, period: PERIODO, count: 400 },
    });

    const comum = { adminUserId: ADMIN_LISTA, page: 1, pageSize: 50, sortBy: "ia" as const, sortDir: "desc" as const };
    const a = (await readOrganizations(comum)).items.map((i) => i.tenantId);
    const b = (await readOrganizations(comum)).items.map((i) => i.tenantId);

    expect(a).toEqual(b);
    // E os dois empatados em 400 aparecem, um depois do outro.
    const empatados = a.filter((id) => id === O_MEDIA || id === empate);
    expect(empatados).toHaveLength(2);
  });
});

