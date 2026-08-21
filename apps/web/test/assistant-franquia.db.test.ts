// @vitest-environment node
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

/**
 * A FRANQUIA DO ASSISTENTE contra o banco de verdade (Sprint 4, feature 4.1 —
 * D112).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ A ARMADILHA DESTE ARQUIVO, e ela é grande o bastante para abrir o cabeçalho
 *
 * `entitlements()` tem uma FUGA DE DEV: sem `STRIPE_SECRET_KEY`, ela devolve
 * `DEV_UNLIMITED` — tudo ilimitado, `source: 'fallback'` — e **todo teste de
 * teto neste arquivo passaria sem exercitar teto nenhum**. Verde, rápido e
 * completamente vazio.
 *
 * Duas defesas, porque uma só não basta:
 *
 * 1. a chave é posta em `process.env` ANTES do import do módulo (ela é lida no
 *    topo do arquivo, não por chamada — `const hasStripe = !!process.env...`);
 * 2. o primeiro caso assere `source: 'plan'`, que é IMPOSSÍVEL na fuga de dev
 *    (lá todas as origens são `fallback`). Se a defesa 1 falhar, o caso 1
 *    reprova em vez de o arquivo inteiro mentir.
 *
 * É a mesma classe do que o sprint 3 repetiu quatro vezes: teste que passa por
 * um motivo mais fraco do que o que ele afirma. A pergunta de controle —
 * *"este teste ainda passaria se o mecanismo que ele nomeia não existisse?"* —
 * aqui responde-se com o caso 1.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * POR QUE AQUI, E NÃO EM `packages/db/test`
 *
 * Porque o que está sob teste é `consumeAssistantMessage`, que mora em
 * `apps/web/lib/ai-quota.ts` e abre com `import "server-only"`. A trava mora no
 * pacote onde o comportamento mora (AGENTS.md). O `entitlements.quota.test.ts`
 * do `@repo/db` prova a SEMÂNTICA SQL do incremento condicionado; este prova a
 * FUNÇÃO que o produto chama.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * ☠️ A SEGUNDA ARMADILHA, encontrada rodando: LEITURA DE CONFERÊNCIA PRECISA DE
 * CONTEXTO DE TENANT.
 *
 * `AiUsageEvent` e `UsageCounter` têm RLS. Uma conferência feita pelo `prisma`
 * cru (sem `withTenant`) é fail-closed e volta VAZIA — e uma asserção do tipo
 * `expect(lista.some(...)).toBe(false)` passa **por lista vazia**, afirmando
 * "o evento recusado não sobrou" quando na verdade não olhou evento nenhum.
 * Quem pegou aqui foi a asserção positiva ao lado (`toEqual` com os três ids),
 * e é por isso que ela existe: em toda conferência deste arquivo há uma
 * asserção que EXIGE conteúdo, não só uma que proíbe.
 *
 * RUN_DB_TESTS=1 pnpm --filter web test -- assistant-franquia.db
 */

const aqui = dirname(fileURLToPath(import.meta.url));
try {
  process.loadEnvFile?.(join(aqui, "..", "..", "..", "packages", "db", ".env"));
} catch {
  // Ausente: os casos abaixo falham com erro de conexão claro, não em silêncio.
}

/*
 * ⚠️ ANTES do import de `@/lib/entitlements` — ver a defesa 1 do cabeçalho.
 * Valor de mentira de propósito: nada neste caminho chama o Stripe, a variável
 * é usada só como interruptor de "o produto está configurado".
 */
process.env.STRIPE_SECRET_KEY ||= "sk_test_bancada_da_franquia";

const { prisma, withTenant } = await import("@repo/db");
/*
 * ⚠️ `@prisma/client` NÃO é dependência declarada de `apps/web` — ele chega aqui
 * por `@repo/db`, e sob pnpm isso significa que o resolvedor do vite não o
 * encontra a partir deste arquivo (`Cannot find package '@prisma/client'`).
 * `createRequire` a partir do `package.json` do `@repo/db` resolve pelo mesmo
 * caminho que o próprio pacote usa. É bancada de teste, não código de produção:
 * a alternativa seria declarar a dependência no app só para o teste existir.
 */
const requireDoDb = createRequire(
  join(aqui, "..", "..", "..", "packages", "db", "package.json"),
);
const { PrismaClient } = requireDoDb("@prisma/client") as {
  PrismaClient: new (opts: unknown) => {
    $executeRaw: (s: TemplateStringsArray, ...v: unknown[]) => Promise<number>;
    $disconnect: () => Promise<void>;
  };
};

/**
 * Cliente com BYPASSRLS e, sobretudo, com GRANT de escrita nas duas tabelas de
 * entitlement.
 *
 * ⚠️ ELE EXISTE POR UMA RAZÃO QUE É ELA MESMA UMA PROVA: o `zyma_app` tem
 * INSERT/UPDATE/DELETE **revogados** em `PlanEntitlement` e em
 * `TenantEntitlementOverride`, e a primeira versão desta bancada apanhou disso
 * com `permission denied for table TenantEntitlementOverride` (42501).
 * Entitlement é fronteira de cobrança: se o runtime pudesse escrever ali, um
 * furo de IDOR viraria upgrade grátis. Quem edita é o painel, por caminho
 * separado — e é esse papel que a bancada empresta aqui, só para montar o
 * cenário. Todo CONSUMO abaixo continua passando pelo papel do app.
 */
const owner = new PrismaClient({ datasources: { db: { url: process.env.DIRECT_URL } } });
const { entitlements } = await import("@/lib/entitlements");
const { consumeAssistantMessage, getAssistantQuota } = await import("@/lib/ai-quota");
const { AI_ASSISTANT_USAGE_KIND, usagePeriod } = await import("@repo/contracts");

/** Clínica no plano CLINICA, sem exceção: o caso do seed (500). */
const T_PLANO = randomUUID();
/** Clínica com exceção por cliente: prova o caminho do override. */
const T_EXCECAO = randomUUID();
/** Clínica com teto 3, para o caso de concorrência e o de esgotamento. */
const T_TETO3 = randomUUID();

const TENANTS = [T_PLANO, T_EXCECAO, T_TETO3];

async function criarClinica(id: string, apelido: string): Promise<void> {
  await prisma.organization.create({
    data: { id, name: `Clínica ${apelido}`, slug: `fr-${apelido}-${id.slice(0, 8)}` },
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

/** Exceção comercial por clínica — o segundo caminho do AC-4.1.5. */
async function porExcecao(tenantId: string, valor: number): Promise<void> {
  await owner.$executeRaw`
    INSERT INTO "TenantEntitlementOverride" ("id","tenantId","key","value","reason","updatedAt")
    VALUES (gen_random_uuid()::text, ${tenantId}, 'ai_assistant_messages_per_month',
            ${String(valor)}, 'bancada de teste', now())
  `;
}

describe.skipIf(!process.env.RUN_DB_TESTS)(
  "franquia de mensagens do assistente, contra o banco de dev",
  () => {
    beforeAll(async () => {
      await criarClinica(T_PLANO, "plano");
      await criarClinica(T_EXCECAO, "excecao");
      await criarClinica(T_TETO3, "teto3");
      await porExcecao(T_EXCECAO, 42);
      await porExcecao(T_TETO3, 3);
    });

    afterAll(async () => {
      // Owner não é necessário: tudo aqui tem tenantId e cai pelo `prisma` cru,
      // que roda como o papel do `.env` do @repo/db.
      await owner.$executeRaw`
        DELETE FROM "TenantEntitlementOverride" WHERE "tenantId" = ANY(${TENANTS})
      `;
      /*
        * ⚠️ PELO OWNER, e não pelo `prisma` cru: `AiUsageEvent`, `UsageCounter` e
        * `Subscription` têm RLS, e o cliente base não seta `app.current_tenant`
        * — um DELETE por ali apagaria ZERO linhas e deixaria lixo no banco de
        * dev sem reclamar de nada. Foi assim que as leituras de conferência
        * deste arquivo voltaram vazias na primeira execução.
        */
      await owner.$executeRaw`DELETE FROM "AiUsageEvent"  WHERE "tenantId" = ANY(${TENANTS})`;
      await owner.$executeRaw`DELETE FROM "UsageCounter"  WHERE "tenantId" = ANY(${TENANTS})`;
      await owner.$executeRaw`DELETE FROM "Subscription"  WHERE "tenantId" = ANY(${TENANTS})`;
      await prisma.organization.deleteMany({ where: { id: { in: TENANTS } } });
      await owner.$disconnect();
      await prisma.$disconnect();
    });

    /* ── AC-4.1.3 — o número certo pelo motivo certo ────────────────────── */

    it("CLINICA resolve 500 com source 'plan' — e NÃO 500 com 'fallback' @spec:AC-4.1.3", async () => {
      /*
       * ☠️ O VALOR É O MESMO NOS DOIS CASOS, e é por isso que este teste olha o
       * `source`. Sem linha em `PlanEntitlement`, o resolvedor cai no catálogo
       * em código e devolve 500 também — a diferença aparece só no painel, como
       * o selo "padrão", que faz o operador concluir que a edição dele não
       * salvou. Um teste que conferisse só o número passaria com o seed ausente,
       * quer dizer, com o defeito dentro.
       *
       * E é também a asserção que prova que NÃO estamos na fuga de dev: lá toda
       * origem é `fallback`.
       */
      const { values, sources, planId } = await entitlements(T_PLANO);
      expect(planId).toBe("CLINICA");
      expect(values.ai_assistant_messages_per_month).toBe(500);
      expect(sources.ai_assistant_messages_per_month).toBe("plan");
    });

    it("a franquia começa zerada e o teto vem do plano @spec:AC-4.1.3", async () => {
      const quota = await getAssistantQuota(T_PLANO);
      expect(quota).toEqual({ used: 0, limit: 500, exhausted: false });
    });

    /* ── AC-4.1.5 — muda no painel, muda o teto, sem deploy ─────────────── */

    it("exceção por cliente muda o teto que a franquia aplica @spec:AC-4.1.5", async () => {
      const { values, sources } = await entitlements(T_EXCECAO);
      expect(values.ai_assistant_messages_per_month).toBe(42);
      expect(sources.ai_assistant_messages_per_month).toBe("override");
      expect((await getAssistantQuota(T_EXCECAO)).limit).toBe(42);
    });

    it("editar o valor DO PLANO muda o teto sem tocar em código @spec:AC-4.1.5", async () => {
      /*
       * O caminho de `/planos`. Escrevo direto na tabela porque a action do
       * admin é de outro app; o que este caso prova é que o teto sai do DADO —
       * mexer na linha muda o teto, e nada foi recompilado no meio.
       */
      const antes = await entitlements(T_PLANO);
      expect(antes.values.ai_assistant_messages_per_month).toBe(500);

      await owner.$executeRaw`
        UPDATE "PlanEntitlement" SET "value" = '777', "updatedAt" = now()
         WHERE "plan" = 'CLINICA' AND "key" = 'ai_assistant_messages_per_month'
      `;
      try {
        const depois = await entitlements(T_PLANO);
        expect(depois.values.ai_assistant_messages_per_month).toBe(777);
        expect(depois.sources.ai_assistant_messages_per_month).toBe("plan");
        expect((await getAssistantQuota(T_PLANO)).limit).toBe(777);
      } finally {
        // Devolve o seed: esta linha é GLOBAL (sem tenantId) e vale para todas
        // as clínicas do banco de dev. Deixar 777 aqui contaminaria qualquer
        // outra suíte que lesse o plano CLINICA.
        await owner.$executeRaw`
          UPDATE "PlanEntitlement" SET "value" = '500', "updatedAt" = now()
           WHERE "plan" = 'CLINICA' AND "key" = 'ai_assistant_messages_per_month'
        `;
      }
    });

    /* ── AC-4.1.7 — recusa em transação, e o evento some junto ──────────── */

    it("recusa a mensagem que passa do teto, e o AiUsageEvent some no rollback @spec:AC-4.1.7", async () => {
      // Teto 3 (exceção). Gasta as três.
      for (let i = 1; i <= 3; i++) {
        const r = await consumeAssistantMessage(T_TETO3, `msg-ok-${i}`);
        expect(r).toMatchObject({ ok: true, reason: "consumed", used: i });
      }

      const quarta = await consumeAssistantMessage(T_TETO3, "msg-recusada");
      expect(quarta).toMatchObject({ ok: false, reason: "exhausted", used: 3, limit: 3 });

      /*
       * ☠️ A PARTE QUE VALE: o evento da recusada NÃO pode ter sobrado. Se
       * sobrasse, a franquia estaria vazando ao contrário — uma retentativa
       * futura veria "já contabilizado" e passaria de graça, com o contador
       * ainda em 3. É o mesmo desenho que o `entitlements.quota.test.ts` já
       * prova para consultas, repetido para este kind porque a garantia é da
       * TRANSAÇÃO, e transação não se herda por analogia.
       */
      const eventos = await withTenant(T_TETO3, (tx) => tx.$queryRaw<{ refId: string }[]>`
        SELECT "refId" FROM "AiUsageEvent"
         WHERE "tenantId" = ${T_TETO3} AND "kind" = ${AI_ASSISTANT_USAGE_KIND}
      `);
      expect(eventos.map((e) => e.refId).sort()).toEqual([
        "msg-ok-1",
        "msg-ok-2",
        "msg-ok-3",
      ]);
      expect(eventos.some((e) => e.refId === "msg-recusada")).toBe(false);

      const [contador] = await withTenant(T_TETO3, (tx) => tx.$queryRaw<{ count: number }[]>`
        SELECT "count" FROM "UsageCounter"
         WHERE "tenantId" = ${T_TETO3} AND "kind" = ${AI_ASSISTANT_USAGE_KIND}
           AND "period" = ${usagePeriod()}
      `);
      expect(contador?.count).toBe(3);
    });

    it("a MESMA mensagem não debita duas vezes @spec:AC-4.1.7", async () => {
      // Idempotência por `messageId`: aba recarregada no meio do stream, ou
      // retentativa do cliente, não custam franquia de novo.
      const antes = await getAssistantQuota(T_TETO3);
      const r = await consumeAssistantMessage(T_TETO3, "msg-ok-1");
      expect(r).toMatchObject({ ok: true, reason: "already_counted" });
      expect((await getAssistantQuota(T_TETO3)).used).toBe(antes.used);
    });

    /* ── AC-4.1.8 — concorrência ────────────────────────────────────────── */

    it("5 chamadas paralelas com teto 3 debitam EXATAMENTE 3 @spec:AC-4.1.8", async () => {
      const T = randomUUID();
      await criarClinica(T, "corrida");
      TENANTS.push(T);
      await porExcecao(T, 3);

      const resultados = await Promise.all(
        Array.from({ length: 5 }, (_, i) =>
          consumeAssistantMessage(T, `paralela-${i}`),
        ),
      );

      const passaram = resultados.filter((r) => r.ok);
      const recusadas = resultados.filter((r) => !r.ok);
      expect(passaram.length).toBe(3);
      expect(recusadas.length).toBe(2);
      expect(recusadas.every((r) => r.reason === "exhausted")).toBe(true);

      /*
       * E o contador no BANCO, que é o número que decide dinheiro. As cinco
       * chamadas são `refId` DIFERENTES de propósito: com o mesmo ref, a
       * idempotência sozinha já daria 1 e o teste não teria exercitado o teto —
       * mediria a outra trava, e passaria por ela.
       */
      const [contador] = await withTenant(T, (tx) => tx.$queryRaw<{ count: number }[]>`
        SELECT "count" FROM "UsageCounter"
         WHERE "tenantId" = ${T} AND "kind" = ${AI_ASSISTANT_USAGE_KIND}
           AND "period" = ${usagePeriod()}
      `);
      expect(contador?.count).toBe(3);

      const eventos = await withTenant(T, (tx) => tx.$queryRaw<{ n: bigint }[]>`
        SELECT count(*) AS n FROM "AiUsageEvent"
         WHERE "tenantId" = ${T} AND "kind" = ${AI_ASSISTANT_USAGE_KIND}
      `);
      expect(Number(eventos[0]!.n)).toBe(3);
    });

    /* ── O kind é PRÓPRIO: não come a franquia do scribe ────────────────── */

    it("mensagem do assistente não debita a franquia de consultas @spec:AC-4.1.7", async () => {
      /*
       * Os três eixos de custo são separados (D112). Se o `kind` estivesse
       * errado, o assistente comeria a franquia de consultas da clínica — e o
       * sintoma apareceria no médico, no meio de um atendimento, sem nenhuma
       * relação aparente com a conversa que alguém teve com a IA.
       */
      const contadores = await withTenant(
        T_TETO3,
        (tx) => tx.$queryRaw<{ kind: string; count: number }[]>`
          SELECT "kind","count" FROM "UsageCounter" WHERE "tenantId" = ${T_TETO3}
        `,
      );

      /*
       * ☠️ ESTE CASO PASSOU A VÁCUO NA PRIMEIRA VERSÃO, e quem pegou foi o
       * `tsc`, não o runner. Estava escrito `const [consultas] = ...` seguido de
       * `consultas[0]?.n` — o destructuring já entrega a LINHA, então `[0]` dava
       * `undefined`, o `?? 0` virava zero e o `toBe(0)` passava sem nunca ter
       * olhado o banco. Verde afirmando exatamente o que não tinha conferido.
       *
       * A correção não é só o índice: é a asserção POSITIVA ao lado. Conferir
       * que `ai_assistant` está lá com 3 é o que prova que a consulta enxerga
       * alguma coisa — sem ela, "não há contador de ai_consults" volta a ser
       * satisfeito por uma consulta quebrada.
       */
      const porKind = new Map(contadores.map((c) => [c.kind, c.count]));
      expect(porKind.get("ai_assistant")).toBe(3);
      expect(porKind.has("ai_consults")).toBe(false);
    });
  },
);
