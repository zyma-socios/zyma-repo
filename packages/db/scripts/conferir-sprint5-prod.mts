#!/usr/bin/env -S node --import tsx
/**
 * CONFERE, SEM ESCREVER NADA, se o sprint 5 do assistente chegou em produção.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * ☠️ POR QUE ELE EXISTE
 *
 * O `migrate:prod` só sabe APLICAR — e "eu rodei" não é o mesmo que "está lá".
 * Quatro coisas deste sprint só existem se a migration passou, e **todas falham
 * em silêncio**:
 *
 *   1. **A TABELA** `AssistantProposal`. Sem ela a IA não escreve nada — o que
 *      é seguro, mas o produto anuncia uma feature que não existe: a ferramenta
 *      propõe, a gravação estoura e a conversa morre com erro genérico.
 *   2. **A FK COMPOSTA** `(threadId, tenantId)`. Sem ela, a checagem de
 *      integridade referencial do Postgres — que **não passa por RLS** — deixa
 *      gravar proposta dentro da conversa de OUTRA clínica. Foi medido na
 *      `AssistantMessage` no sprint 4; a policy e a FK aprovam cada uma por si,
 *      e o furo passa pelo meio das duas.
 *   3. **A RLS com FORCE + a policy `tenant_isolation`**. Sem `FORCE`, o owner
 *      ignora a policy — e migrations e scripts de manutenção rodam como owner.
 *   4. **O ÍNDICE `(state, expiresAt)`**. Sem ele nada quebra hoje: a varredura
 *      de expiradas vira scan de tabela conforme a base cresce, e o sintoma
 *      aparece em latência meses depois, longe da causa.
 *
 * ⚠️ Nenhuma das quatro derruba o app quando falta. É por isso que se confere.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * ⛔ SOMENTE LEITURA. Nenhum `INSERT`, `UPDATE`, `ALTER` ou `DROP` — e é por
 * isso que ele pode rodar com o bloco de produção do `.env` ativo sem o risco
 * que o `migrate-prod.mts` documenta no cabeçalho dele.
 *
 * Uso (com o bloco de produção do `packages/db/.env` descomentado):
 *   pnpm --filter @repo/db exec tsx scripts/conferir-sprint5-prod.mts <host>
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
      `\n     pnpm --filter @repo/db exec tsx scripts/conferir-sprint5-prod.mts ${verde(host)}\n`,
  );
  process.exit(1);
}

const prisma = new PrismaClient({ datasources: { db: { url } } });

/** A migration do sprint 5. Uma só — a feature inteira cabe nela. */
const MIGRATIONS = ["20260822150000_assistant_proposal"] as const;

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

  /* 1. A migration, pelo registro do próprio Prisma. */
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

  /* 2. A tabela existe mesmo (e não só o registro da migration). */
  const [tabela] = await prisma.$queryRaw<{ n: bigint }[]>`
    SELECT count(*) AS n FROM pg_class WHERE relname = 'AssistantProposal' AND relkind = 'r'
  `;
  conferir(
    Number(tabela?.n ?? 0) === 1,
    "tabela `AssistantProposal`",
    "sem ela a ferramenta propõe e a gravação estoura — feature anunciada e ausente",
  );

  /*
   * 3. A FK composta. Confere o nome E as duas colunas: uma constraint com o
   *    nome certo e uma coluna só seria PIOR que ausência, porque passaria numa
   *    conferência por nome. (A lição é do script do sprint 4.)
   */
  const [fk] = await prisma.$queryRaw<{ colunas: string }[]>`
    SELECT string_agg(a.attname, ',' ORDER BY a.attnum) AS colunas
      FROM pg_constraint c
      JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY(c.conkey)
     WHERE c.conname = 'AssistantProposal_threadId_tenantId_fkey' AND c.contype = 'f'
  `;
  conferir(
    (fk?.colunas ?? "").split(",").sort().join(",") === "tenantId,threadId",
    "FK composta `(threadId, tenantId)` em `AssistantProposal`",
    `achei: ${fk?.colunas ?? "(nenhuma)"} — ☠️ SEM ELA, escrita cross-tenant passa`,
  );

  /* 4. RLS ligada, FORÇADA, e a policy no lugar. */
  const [rls] = await prisma.$queryRaw<{ rls: boolean; forcada: boolean }[]>`
    SELECT relrowsecurity AS rls, relforcerowsecurity AS forcada
      FROM pg_class WHERE relname = 'AssistantProposal'
  `;
  conferir(rls?.rls === true, "RLS habilitada", "a tabela está aberta para qualquer tenant");
  conferir(
    rls?.forcada === true,
    "RLS FORÇADA",
    "☠️ sem FORCE o owner ignora a policy — e migrations e manutenção rodam como owner",
  );

  const [policy] = await prisma.$queryRaw<{ n: bigint }[]>`
    SELECT count(*) AS n FROM pg_policies
     WHERE tablename = 'AssistantProposal' AND policyname = 'tenant_isolation'
  `;
  conferir(
    Number(policy?.n ?? 0) === 1,
    "policy `tenant_isolation`",
    "sem ela a RLS está ligada e não filtra nada",
  );

  /* 5. O índice da varredura de expiradas (AC-5.1.1). */
  const indices = await prisma.$queryRaw<{ indexdef: string }[]>`
    SELECT indexdef FROM pg_indexes WHERE tablename = 'AssistantProposal'
  `;
  conferir(
    indices.some((i) => /\("?state"?[^)]*"?expiresAt"?/i.test(i.indexdef)),
    "índice `(state, expiresAt)`",
    "a varredura de expiradas vira scan de tabela conforme a base cresce",
  );

  /*
   * 6. O GRANT de escrita do `zyma_app` — que aqui é o CERTO, e por isso se
   *    confere igual. A tabela nasce gravável pelo `ALTER DEFAULT PRIVILEGES`, e
   *    um REVOKE feito por engano deixaria a proposta falhar só em produção.
   */
  const [privs] = await prisma.$queryRaw<{ ins: boolean; upd: boolean }[]>`
    SELECT has_table_privilege('zyma_app', '"AssistantProposal"', 'INSERT') AS ins,
           has_table_privilege('zyma_app', '"AssistantProposal"', 'UPDATE') AS upd
  `;
  conferir(
    privs?.ins === true && privs?.upd === true,
    "`zyma_app` escreve na tabela (INSERT + UPDATE)",
    "o runtime da clínica é quem grava a proposta e quem a toma na confirmação",
  );

  console.log("");
  console.log(
    falhou
      ? vermelho(`  ⛔ FALTA COISA em ${host} — ver as linhas acima.`)
      /* ⚠️ O HOST no veredito, e não a palavra "produção": este script roda
         contra os dois bancos, e um "está em produção" impresso depois de uma
         rodada em dev é a frase que alguém cola no relatório do gate. */
      : verde(`  ✓ o sprint 5 está inteiro em ${host}.`),
  );
  console.log("");
} finally {
  await prisma.$disconnect();
}

process.exit(falhou ? 1 : 0);
