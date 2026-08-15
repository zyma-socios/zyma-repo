#!/usr/bin/env -S node --import tsx
/**
 * SONDA DE RLS DA `TenantCharge` (Sprint 14, acceptance criterion 8).
 *
 * ─────────────────────────────────────────────────────────────────────────
 * POR QUE UMA SONDA, E NÃO UM TESTE
 *
 * O critério diz, com todas as letras: *"isolamento provado por SONDA e não por
 * leitura de código"*. A distinção não é preciosismo. Um teste com Prisma dublado
 * prova o que o CÓDIGO faz; a policy de RLS não está no código, está no catálogo
 * do Postgres — e ela pode estar ausente, mal escrita ou derrubada por um
 * `db:grants` rodado por engano (aconteceu em 14/08/2026, e nada acusou).
 *
 * Esta sonda fala com o banco de verdade, como a role de verdade (`zyma_app`,
 * NOBYPASSRLS), e mede o que a policy faz.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * O QUE ELA EXERCE, EM QUATRO PERGUNTAS
 *
 *   1. A escrita com `app.current_tenant` = A grava. (Se não gravar, o webhook
 *      está quebrado e o histórico nunca se enche.)
 *   2. Ler com o tenant A devolve a linha de A.
 *   3. ⚠️ Ler com o tenant B NÃO devolve a linha de A. É o critério.
 *   4. Ler SEM tenant nenhum devolve ZERO — fail-closed. `current_setting(...,
 *      true)` sem valor é NULL, e comparação com NULL nunca casa.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * ⚠️ ELA ESCREVE NO BANCO, E ISSO FOI DECIDIDO E NÃO ESQUECIDO.
 *
 * O AGENTS.md manda tratar toda operação de banco como arriscada, nos DOIS
 * bancos. Não dá para provar isolamento sobre uma tabela vazia, e não dá para
 * provar sobre dado real (não existe: a tabela nasce vazia).
 *
 * As travas: os dois tenants são sentinelas (`sonda-rls-tc-*`, que não são id de
 * organização nenhuma), as linhas carregam `externalRef` com o mesmo prefixo, a
 * limpeza roda em `finally` e apaga POR PREFIXO — então uma execução
 * interrompida no meio é limpa pela seguinte. Ela nunca toca linha que não
 * tenha nascido dela.
 *
 * Uso (a partir de packages/db):
 *   node --env-file=.env --import tsx scripts/sonda-rls-tenant-charge.mts
 */
import { PrismaClient } from "@prisma/client";

const DATABASE_URL = process.env.DATABASE_URL;
const DIRECT_URL = process.env.DIRECT_URL;

if (!DATABASE_URL || !DIRECT_URL) {
  console.error(
    "ABORT: DATABASE_URL (role zyma_app) e DIRECT_URL (owner, para limpar) são necessários.",
  );
  process.exit(1);
}

const PREFIXO = "sonda-rls-tc";
const TENANT_A = `${PREFIXO}-a`;
const TENANT_B = `${PREFIXO}-b`;

/** Cliente da APLICAÇÃO — é ele que precisa estar preso pela policy. */
const app = new PrismaClient({ datasources: { db: { url: DATABASE_URL } } });
/** Owner, só para limpar (tem BYPASSRLS, então enxerga as duas sentinelas). */
const owner = new PrismaClient({ datasources: { db: { url: DIRECT_URL } } });

const falhas: string[] = [];
const ok = (msg: string) => console.log(`  ✓ ${msg}`);
const nok = (msg: string) => {
  console.error(`  ✗ ${msg}`);
  falhas.push(msg);
};

/** Roda um bloco com `app.current_tenant` setado — o mesmo `withTenant` do runtime. */
async function comoTenant<T>(
  tenantId: string,
  fn: (tx: Parameters<Parameters<typeof app.$transaction>[0]>[0]) => Promise<T>,
): Promise<T> {
  return app.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.current_tenant', ${tenantId}, true)`;
    return fn(tx);
  });
}

async function main(): Promise<void> {
  console.log("\nSonda de RLS — TenantCharge (role da aplicação, banco real)\n");

  const existe = await owner.$queryRawUnsafe<{ presente: boolean }[]>(
    `SELECT to_regclass($1) IS NOT NULL AS presente`,
    `public."TenantCharge"`,
  );
  if (!existe[0]?.presente) {
    console.error(
      "  ⛔ A tabela `TenantCharge` não existe neste banco.\n" +
        "     Aplique a migration antes de sondar: pnpm --filter @repo/db migrate:deploy\n",
    );
    process.exit(1);
  }

  // Limpeza de entrada: uma execução anterior interrompida não pode contaminar
  // a contagem desta.
  await limpar();

  try {
    /* 1. A escrita sob o tenant A grava. */
    await comoTenant(TENANT_A, (tx) =>
      tx.tenantCharge.create({
        data: {
          tenantId: TENANT_A,
          kind: "SUCESSO",
          amountCents: 12_345,
          externalRef: `${PREFIXO}:evt_a`,
          stripeInvoiceId: `${PREFIXO}:in_a`,
        },
      }),
    );
    ok("a escrita com app.current_tenant = A gravou");

    /* 2. O tenant A vê a própria linha. */
    const doA = await comoTenant(TENANT_A, (tx) =>
      tx.tenantCharge.findMany({ where: { tenantId: TENANT_A } }),
    );
    if (doA.length === 1) ok("o tenant A lê a própria linha");
    else nok(`o tenant A deveria ler 1 linha e leu ${doA.length}`);

    /*
     * 3. ⚠️ O CRITÉRIO. O `where` é do tenant A DE PROPÓSITO: uma leitura que
     * pergunta explicitamente pelas linhas de outro tenant é o pior caso, e é
     * o que uma falha de autorização no `apps/web` produziria. A policy tem de
     * devolver vazio mesmo quando o SQL pede o contrário.
     */
    const doBOlhandoA = await comoTenant(TENANT_B, (tx) =>
      tx.tenantCharge.findMany({ where: { tenantId: TENANT_A } }),
    );
    if (doBOlhandoA.length === 0) ok("o tenant B NÃO vê a linha do tenant A");
    else nok(`VAZAMENTO: o tenant B leu ${doBOlhandoA.length} linha(s) do tenant A`);

    /* 4. Fail-closed: sem tenant setado, nada. */
    const semTenant = await app.tenantCharge.findMany({ where: { tenantId: TENANT_A } });
    if (semTenant.length === 0) ok("sem app.current_tenant, a leitura devolve zero (fail-closed)");
    else nok(`FAIL-OPEN: sem tenant setado a leitura devolveu ${semTenant.length} linha(s)`);

    /*
     * 5. O muro de escrita, medido junto porque a sonda já está conectada como a
     * role certa. `zyma_app` não pode UPDATE nem DELETE (append-only pelo banco).
     */
    for (const [nome, acao] of [
      [
        "UPDATE",
        () =>
          comoTenant(TENANT_A, (tx) =>
            tx.tenantCharge.updateMany({
              where: { tenantId: TENANT_A },
              data: { kind: "FALHA" },
            }),
          ),
      ],
      [
        "DELETE",
        () =>
          comoTenant(TENANT_A, (tx) =>
            tx.tenantCharge.deleteMany({ where: { tenantId: TENANT_A } }),
          ),
      ],
    ] as const) {
      try {
        await acao();
        nok(`APPEND-ONLY FURADO: zyma_app conseguiu ${nome} em TenantCharge`);
      } catch {
        ok(`zyma_app NÃO consegue ${nome} (append-only pelo banco)`);
      }
    }
  } finally {
    await limpar();
  }

  if (falhas.length > 0) {
    console.error(`\n  ⛔ SONDA REPROVADA — ${falhas.length} achado(s).\n`);
    process.exit(1);
  }
  console.log("\n  OK: a RLS da TenantCharge isola por tenant e o append-only é do banco.\n");
}

/** Apaga por PREFIXO, como owner. Uma execução interrompida é limpa pela seguinte. */
async function limpar(): Promise<void> {
  await owner.tenantCharge.deleteMany({ where: { externalRef: { startsWith: `${PREFIXO}:` } } });
}

main()
  .catch((err) => {
    console.error("\nABORT (erro não tratado):", err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await app.$disconnect();
    await owner.$disconnect();
  });
