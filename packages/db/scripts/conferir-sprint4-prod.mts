#!/usr/bin/env -S node --import tsx
/**
 * CONFERE, SEM ESCREVER NADA, se o sprint 4 do assistente chegou em produção.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * ☠️ POR QUE ELE EXISTE
 *
 * O `migrate:prod` só sabe APLICAR — e "eu rodei" não é o mesmo que "está lá".
 * Três coisas deste sprint só existem se a migration passou, e as três falham
 * em silêncio:
 *
 *   1. **A FK COMPOSTA** `AssistantMessage_threadId_tenantId_fkey`. Sem ela, a
 *      checagem de integridade referencial do Postgres — que **não passa por
 *      RLS** — deixa gravar mensagem de uma conversa de OUTRA clínica. É o
 *      mesmo furo que já obrigou um reparo de dados em `Appointment`.
 *   2. **As três linhas de `PlanEntitlement`** (SOLO 150, CLINICA 500, PRO
 *      1500 — D112). Sem elas, `resolveEntitlements` cai em `source: 'fallback'`
 *      e o painel mostra o selo "padrão" onde deveria mostrar o valor do plano.
 *   3. **A view `ai_monthly_spend`** (D133). Sem ela, o teto global de gasto
 *      falha ABERTO — o produto continua funcionando e ninguém mede.
 *
 * ⚠️ Nenhuma das três quebra o app quando falta. É por isso que se confere.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * ⛔ SOMENTE LEITURA. Nenhum `INSERT`, `UPDATE`, `ALTER` ou `DROP` — e é por
 * isso que ele pode rodar com o bloco de produção do `.env` ativo sem o risco
 * que o `migrate-prod.mts` documenta no cabeçalho dele.
 *
 * Uso (com o bloco de produção do `packages/db/.env` descomentado):
 *   pnpm --filter @repo/db exec tsx scripts/conferir-sprint4-prod.mts <host>
 *
 * O host é obrigatório e tem de bater com o do `.env`, pelo mesmo motivo do
 * `migrate-prod`: digitar o host obriga a olhar para onde se está mirando.
 */
import { PrismaClient } from "@prisma/client";
import { resolve } from "node:path";

try {
  process.loadEnvFile(resolve(process.cwd(), ".env"));
} catch {
  /* Sem arquivo: as variáveis podem vir exportadas no shell. */
}

const vermelho = (s: string) => `\x1b[31m${s}\x1b[0m`;
const amarelo = (s: string) => `\x1b[33m${s}\x1b[0m`;
const verde = (s: string) => `\x1b[32m${s}\x1b[0m`;

const url = process.env.DIRECT_URL ?? process.env.DATABASE_URL;
if (!url) {
  console.error(vermelho("\n  ⛔ Nem DIRECT_URL nem DATABASE_URL estão definidas.\n"));
  process.exit(1);
}
const host = new URL(url).hostname.split(".")[0]!.replace("-pooler", "");
const pedido = process.argv[2] ?? process.env.CONFIRMO_HOST;

console.log("");
console.log(`  banco: ${amarelo(host)}`);
if (!pedido || pedido !== host) {
  console.error(
    vermelho(`\n  ⛔ Nomeie o host para confirmar que é o certo.\n`) +
      `\n     pnpm --filter @repo/db exec tsx scripts/conferir-sprint4-prod.mts ${verde(host)}\n`,
  );
  process.exit(1);
}

const prisma = new PrismaClient({ datasources: { db: { url } } });

/** As migrations do sprint 4, na ordem em que precisam ter sido aplicadas. */
const MIGRATIONS = [
  "20260821120000_assistant_threads",
  "20260821130000_assistant_message_tenant_fk",
  "20260821140000_ai_monthly_spend_view",
] as const;

let falhou = false;
const conferir = (ok: boolean, titulo: string, detalhe: string) => {
  console.log(`  ${ok ? verde("✓") : vermelho("✗")} ${titulo}`);
  if (!ok) {
    falhou = true;
    console.log(`      ${amarelo(detalhe)}`);
  }
};

try {
  console.log("");

  /* 1. As migrations, pelo registro do próprio Prisma. */
  const aplicadas = await prisma.$queryRaw<{ migration_name: string; finished_at: Date | null }[]>`
    SELECT migration_name, finished_at FROM "_prisma_migrations"
     WHERE migration_name = ANY(${[...MIGRATIONS]}::text[])
  `;
  for (const nome of MIGRATIONS) {
    const linha = aplicadas.find((a) => a.migration_name === nome);
    conferir(
      !!linha?.finished_at,
      `migration \`${nome}\``,
      linha ? "registrada mas NÃO terminou — rode o migrate:prod de novo" : "não está no banco",
    );
  }

  /*
   * 2. A FK composta. Confere o nome E as duas colunas: uma constraint com o
   *    nome certo e uma coluna só seria pior que ausência, porque passaria numa
   *    conferência por nome.
   */
  const [fk] = await prisma.$queryRaw<{ colunas: string }[]>`
    SELECT string_agg(a.attname, ',' ORDER BY a.attnum) AS colunas
      FROM pg_constraint c
      JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY(c.conkey)
     WHERE c.conname = 'AssistantMessage_threadId_tenantId_fkey' AND c.contype = 'f'
  `;
  conferir(
    (fk?.colunas ?? "").split(",").sort().join(",") === "tenantId,threadId",
    "FK composta `(threadId, tenantId)` em `AssistantMessage`",
    `achei: ${fk?.colunas ?? "(nenhuma)"} — ☠️ SEM ELA, escrita cross-tenant passa`,
  );

  /* 3. As três linhas de franquia semeadas (D112). */
  const planos = await prisma.$queryRaw<{ plan: string; value: number }[]>`
    SELECT "plan"::text AS plan, "value" FROM "PlanEntitlement"
     WHERE "key" = 'ai_assistant_messages_per_month' ORDER BY "plan"
  `;
  const esperado: Record<string, number> = { SOLO: 150, CLINICA: 500, PRO: 1500 };
  for (const [plano, valor] of Object.entries(esperado)) {
    const linha = planos.find((p) => p.plan === plano);
    /*
     * ☠️ `Number()` NÃO É ENFEITE: `$queryRaw` devolve coluna inteira do
     * Postgres como **BigInt**, e `150n === 150` é `false`. A primeira versão
     * deste script imprimia *"achei: 150"* e REPROVAVA na mesma linha —
     * conferência que acusa falha inexistente é pior que nenhuma, porque
     * mandaria alguém rodar o `migrate:prod` de novo à toa. Pego rodando contra
     * DEV, onde as três já estavam.
     */
    conferir(
      Number(linha?.value) === valor,
      `PlanEntitlement ${plano} = ${valor}`,
      `achei: ${linha ? linha.value : "(nenhuma)"} — sem isto o painel cai no selo "padrão"`,
    );
  }

  /* 4. A view do teto global (D133). */
  const [view] = await prisma.$queryRaw<{ n: bigint }[]>`
    SELECT count(*) AS n FROM pg_views WHERE viewname = 'ai_monthly_spend'
  `;
  conferir(
    Number(view?.n ?? 0) === 1,
    "view `ai_monthly_spend`",
    "☠️ sem ela o teto global de gasto falha ABERTO e ninguém mede",
  );

  console.log("");
  console.log(
    falhou
      ? vermelho("  ⛔ FALTA COISA em produção — ver as linhas acima.")
      : verde("  ✓ o sprint 4 está inteiro em produção."),
  );
  console.log("");
} finally {
  await prisma.$disconnect();
}

process.exit(falhou ? 1 : 0);
