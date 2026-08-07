#!/usr/bin/env -S node --import tsx
/**
 * APLICAR MIGRATIONS EM PRODUÇÃO — o único caminho, e ele só sabe fazer uma coisa.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * POR QUE ELE EXISTE
 *
 * O fluxo real é: descomentar o bloco de produção no `packages/db/.env`, rodar
 * a migration, comentar de volta. Nessa janela, TUDO que lê aquele arquivo fala
 * com produção como `neondb_owner` — fora da RLS, com DDL liberado. O
 * `migrate deploy` é seguro; o que roda ao lado dele por descuido não é.
 *
 * E há um comando que o hook `.claude/hooks/bloqueia-reset-de-banco.mjs` NÃO
 * alcança: `prisma migrate dev`. Ele cria um shadow database sozinho — sem a
 * flag que o hook procura — e, se detectar drift, OFERECE RESETAR O BANCO. Com
 * o bloco de produção ativo, um "sim" distraído ali apaga tudo.
 *
 * Este script fecha as duas frestas: ele roda EXCLUSIVAMENTE `migrate deploy`,
 * e exige que você digite o host de destino antes. Digitar o host é o ponto —
 * é o que obriga a olhar para onde se está mirando, em vez de confirmar um
 * "s/n" no automático.
 *
 * Uso:
 *   pnpm --filter @repo/db migrate:prod ep-solitary-paper-acgp34ew
 *   (ou com a env CONFIRMO_HOST, se preferir não deixar no histórico)
 *
 * Ele NÃO sabe rodar `migrate dev`, `migrate reset` nem `db push`. Não é
 * configurável: um script de produção que aceita verbo por parâmetro é um
 * script que um dia recebe o verbo errado.
 */
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";

/* O mesmo `.env` que o Prisma vai ler — para o host impresso ser o real. */
try {
  process.loadEnvFile(resolve(process.cwd(), ".env"));
} catch {
  // Sem arquivo: as variáveis podem vir exportadas no shell.
}

const vermelho = (s: string) => `\x1b[31m${s}\x1b[0m`;
const amarelo = (s: string) => `\x1b[33m${s}\x1b[0m`;
const verde = (s: string) => `\x1b[32m${s}\x1b[0m`;

function abortar(titulo: string, ...linhas: string[]): never {
  console.error(`\n  ${vermelho("⛔ " + titulo)}\n`);
  for (const l of linhas) console.error(`  ${l}`);
  console.error("");
  process.exit(1);
}

/* ── 1. Onde vamos mexer ──────────────────────────────────────────────── */

const direct = process.env.DIRECT_URL;
if (!direct) {
  abortar(
    "DIRECT_URL ausente",
    "O bloco de produção do packages/db/.env está comentado, ou as variáveis",
    "não foram exportadas neste terminal.",
  );
}

let alvo: URL;
try {
  alvo = new URL(direct);
} catch {
  abortar(
    "DIRECT_URL não é uma URL válida",
    "Causa mais comum: caractere especial na senha sem percent-encoding.",
    "`#` é o pior — ele trunca a string e nem chega a ser URL. Use %23.",
  );
}

const host = alvo.hostname.split(".")[0]!;
const papel = alvo.username;

if (alvo.hostname.includes("-pooler")) {
  abortar(
    "DIRECT_URL está apontando para o endpoint POOLED",
    "Migration não passa pelo pooler: o PgBouncer em modo transação não preserva",
    "sessão, e o advisory lock que impede duas migrations simultâneas se perde.",
    "Tire o `-pooler` do host.",
  );
}

/* ── 2. A confirmação, digitada ───────────────────────────────────────── */

const confirmado = process.argv[2] ?? process.env.CONFIRMO_HOST;

console.log("");
console.log(`  Banco alvo ....... ${amarelo(host)}`);
console.log(`  Papel ............ ${papel}`);
console.log(`  Endpoint ......... direto (sem pooler) ✓`);
console.log("");

if (confirmado !== host) {
  abortar(
    "Confirmação ausente ou diferente do alvo",
    `Para aplicar, repita o host acima:`,
    "",
    `    ${verde(`pnpm --filter @repo/db migrate:prod ${host}`)}`,
    "",
    confirmado
      ? `Você digitou "${confirmado}", e o alvo é "${host}". Confira qual dos dois`
      : "Digitar o host é o que obriga a olhar para onde se está mirando —",
    confirmado ? "está errado antes de seguir." : "um s/n vira reflexo.",
  );
}

/* ── 3. O que está pendente ───────────────────────────────────────────── */

const prisma = (...args: string[]) =>
  spawnSync("npx", ["prisma", ...args], { stdio: "inherit", shell: true });

console.log("  Migrations pendentes:\n");
const status = prisma("migrate", "status");
/*
 * `migrate status` sai com código ≠ 0 quando HÁ pendência — que é exatamente o
 * caso normal aqui. Só o erro de conexão interessa, e esse aparece na saída
 * acima; não abortamos por código.
 */
if (status.error) abortar("Não consegui falar com o banco", String(status.error));

/* ── 4. Aplicar. Só isto. ─────────────────────────────────────────────── */

console.log(`\n  Aplicando em ${amarelo(host)}…\n`);
const deploy = prisma("migrate", "deploy");

if (deploy.status !== 0) {
  abortar(
    "migrate deploy falhou",
    "NADA foi aplicado pela metade: cada migration roda em transação.",
    "Leia o erro acima antes de tentar de novo.",
  );
}

console.log(`\n  ${verde("✅ Migrations aplicadas em " + host)}`);
console.log("");
console.log("  Agora COMENTE o bloco de produção no packages/db/.env.");
console.log("  Enquanto ele estiver ativo, qualquer script que rode aqui fala");
console.log("  com produção como owner, fora da RLS.");
console.log("");
