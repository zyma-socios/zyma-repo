/**
 * LEITOR DE CAUDA DA `AdminAuditLog` — a trilha que ninguém consegue ver.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * POR QUE ELE EXISTE
 *
 * A invariante 8 do AGENTS.md é "auditoria do admin é fail-closed: sem
 * `recordAdminAudit`, sem dado". A tabela é gravada em toda ação do painel — e
 * NÃO EXISTE TELA QUE A LEIA (dívida DIV7). Ou seja: a garantia mais forte do
 * painel era, na prática, inverificável. Quem quisesse conferir que criar um
 * cupom virou linha, com o payload completo e o `adminUserId` certo, não tinha
 * por onde. Este script é essa conferência, à mão, até a tela existir.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * ⚠️ SOMENTE LEITURA — E ESTE LIMITE NÃO É DECORATIVO
 *
 * A única operação de banco aqui é `findMany`. Nada de `create`, `update`,
 * `delete`, `$executeRaw` nem migration. O banco deste projeto já foi APAGADO
 * uma vez (06/08/2026) por um comando de migration mal apontado; existe hook
 * barrando `--shadow-database-url`, `prisma migrate reset` e `prisma db push`.
 * Um leitor de auditoria que escreve é uma contradição em si — a trilha vale
 * justamente por ninguém conseguir mexer nela.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * ⚠️ O ESCOPO DELE NÃO PODE CRESCER (invariante 7)
 *
 * Este arquivo importa `@repo/db` direto, o que o `check-admin-access.mjs`
 * proíbe fora de `lib/business-data-access.ts`. Ele é uma EXCEÇÃO REGISTRADA
 * lá, com motivo, autorizada pelo dono — e é ESTREITA de propósito:
 *
 *   · uma tabela só, a `AdminAuditLog`, que é a trilha do próprio painel;
 *   · leitura só;
 *   · fora do runtime da app (roda no terminal do operador, não em request).
 *
 * A exceção libera apenas TOCAR o banco. As outras regras do guard continuam
 * valendo aqui: model fora do allowlist, SQL cru e relação clínica em
 * `select`/`include` reprovam o lint neste arquivo como em qualquer outro. Se
 * um dia a conferência precisar de dado de NEGÓCIO (nome da clínica, plano,
 * e-mail do admin), o caminho é a tela da DIV7 — não engordar este script.
 *
 * Por que não passar por `lib/business-data-access.ts`, que seria o certo: ele
 * (e o `lib/admin-audit.ts`) começam com `import "server-only"`, pacote que só
 * resolve dentro do bundler do Next. De um processo Node o import falha com
 * `Cannot find package 'server-only'` antes da primeira linha rodar. Não havia
 * caminho autorizado importável daqui — daí a decisão de abrir a exceção.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * USO (a partir de apps/admin/)
 *
 *   pnpm admin:audit-tail                      últimas 20 linhas
 *   pnpm admin:audit-tail -n 50                últimas 50
 *   pnpm admin:audit-tail --action coupon      só as ações de cupom
 *   pnpm admin:audit-tail --action coupon --json
 *
 * `--action` casa por PREFIXO, então `coupon` pega `coupon.created`,
 * `coupon.deactivated`, `coupons.viewed` e `coupons.reconciliation_viewed` de
 * uma vez — que é como a conferência de um fluxo inteiro costuma ser feita.
 *
 * Roda sob tsx (como os outros scripts daqui) e carrega `apps/admin/.env.local`
 * para ter a `DATABASE_URL`.
 */

import process from "node:process";
import path from "node:path";
import { parseArgs } from "node:util";
import { fileURLToPath } from "node:url";

const out = (linha = "") => process.stdout.write(`${linha}\n`);
const errOut = (linha = "") => process.stderr.write(`${linha}\n`);

const scriptDir = path.dirname(fileURLToPath(import.meta.url));

const LIMITE_PADRAO = 20;
const LIMITE_MAX = 500;

// ── 1. Argumentos ───────────────────────────────────────────────────────────
let values;
try {
  ({ values } = parseArgs({
    options: {
      limit: { type: "string", short: "n" },
      action: { type: "string", short: "a" },
      json: { type: "boolean" },
      help: { type: "boolean", short: "h" },
    },
    allowPositionals: false,
  }));
} catch (err) {
  errOut(`Argumento inválido: ${err.message}`);
  errOut("Rode com --help para ver as opções.");
  process.exit(2);
}

if (values.help) {
  out("Últimas linhas da AdminAuditLog — a trilha de auditoria do painel.");
  out("");
  out("Uso (a partir de apps/admin/):");
  out("  pnpm admin:audit-tail [-n <N>] [--action <prefixo>] [--json]");
  out("");
  out("Opções:");
  out(`  -n, --limit <N>        quantas linhas (padrão ${LIMITE_PADRAO}, máx ${LIMITE_MAX})`);
  out("  -a, --action <prefixo> só ações que começam com <prefixo>, ex.: coupon");
  out("  --json                 uma linha JSON por registro, para script/diff");
  out("  -h, --help             esta ajuda");
  out("");
  out("Somente LEITURA. Mais recente primeiro.");
  process.exit(0);
}

let limite = LIMITE_PADRAO;
if (values.limit !== undefined) {
  limite = Number(values.limit);
  if (!Number.isInteger(limite) || limite < 1 || limite > LIMITE_MAX) {
    errOut(`--limit precisa ser um inteiro entre 1 e ${LIMITE_MAX}. Recebi: ${values.limit}`);
    process.exit(2);
  }
}

const prefixoAcao = (values.action ?? "").trim();

// ── 2. Envs ─────────────────────────────────────────────────────────────────
// Carregadas ANTES do import de @repo/db: o módulo instancia o Prisma no load
// e lê a DATABASE_URL nesse momento. Best-effort — se a env já vier do
// ambiente, seguimos sem o arquivo.
if (typeof process.loadEnvFile === "function") {
  try {
    process.loadEnvFile(path.resolve(scriptDir, "../.env.local"));
  } catch {
    // Sem .env.local — validado logo abaixo.
  }
}
if (!process.env.DATABASE_URL) {
  errOut("Falta DATABASE_URL. Preencha apps/admin/.env.local antes de rodar. Nada foi lido.");
  process.exit(1);
}

// ── 3. Formatação ───────────────────────────────────────────────────────────

/** `2026-08-09 14:32:07` no fuso de quem roda — é o operador lendo, não a app. */
function formatarData(d) {
  const p = (n, casas = 2) => String(n).padStart(casas, "0");
  return (
    `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ` +
    `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`
  );
}

const valorCurto = (v) => (typeof v === "string" ? v : JSON.stringify(v));

/**
 * Metadata LEGÍVEL — o ponto do script é conferir payload de olho, então JSON
 * cru de uma linha só não serve.
 *
 * Objeto raso e curto vira `chave: valor · chave: valor` na mesma linha (o caso
 * comum: `{ couponId, origem, percentual }`). Qualquer coisa aninhada ou longa
 * sai indentada, porque espremer estrutura em uma linha é como se perde
 * justamente o campo que faltava.
 */
function formatarMetadata(metadata, recuo) {
  if (metadata === null || metadata === undefined) return "—";
  if (typeof metadata !== "object" || Array.isArray(metadata)) {
    return JSON.stringify(metadata);
  }

  const entradas = Object.entries(metadata);
  if (entradas.length === 0) return "{}";

  const raso = entradas.every(([, v]) => v === null || typeof v !== "object");
  if (raso) {
    const linha = entradas.map(([k, v]) => `${k}: ${valorCurto(v)}`).join(" · ");
    if (linha.length <= 100) return linha;
  }

  return `\n${JSON.stringify(metadata, null, 2)
    .split("\n")
    .map((l) => `${recuo}${l}`)
    .join("\n")}`;
}

// ── 4. Leitura ──────────────────────────────────────────────────────────────
// Import dinâmico DEPOIS das envs (o módulo instancia o Prisma no load).
let prisma;
try {
  ({ prisma } = await import("@repo/db"));
} catch (err) {
  errOut(`Não consegui carregar o cliente de banco: ${err.message}`);
  errOut("Rodou a partir de apps/admin/ e com `pnpm install` feito? Nada foi lido.");
  process.exit(1);
}

let linhas;
try {
  linhas = await prisma.adminAuditLog.findMany({
    where: prefixoAcao ? { action: { startsWith: prefixoAcao } } : undefined,
    orderBy: { createdAt: "desc" },
    take: limite,
    select: {
      createdAt: true,
      adminUserId: true,
      action: true,
      targetTenantId: true,
      metadata: true,
    },
  });
} catch (err) {
  errOut(`Falha ao ler a AdminAuditLog: ${err.message}`);
  errOut("Confira a DATABASE_URL de apps/admin/.env.local. Nada foi escrito.");
  await prisma.$disconnect();
  process.exit(1);
}

// Conexão devolvida assim que a leitura termina — o resto é só impressão, e um
// processo curto não deve segurar socket à toa. O `$disconnect` aparece nos
// DOIS caminhos de propósito: `process.exit()` não roda bloco `finally`.
await prisma.$disconnect();

// ── 5. Saída ────────────────────────────────────────────────────────────────

if (values.json) {
  for (const l of linhas) out(JSON.stringify(l));
  process.exit(0);
}

const filtro = prefixoAcao ? ` · filtro de ação: "${prefixoAcao}*"` : "";

if (linhas.length === 0) {
  out("");
  out(`  Nenhuma linha na AdminAuditLog${filtro}.`);
  out("");
  out("  Se você ACABOU de fazer a ação no painel, isto é notícia ruim: a");
  out("  invariante 8 diz que sem auditoria não sai dado. Confira se está");
  out("  lendo o mesmo banco que o painel (DATABASE_URL) antes de concluir.");
  out("");
  process.exit(0);
}

out("");
out(`  AdminAuditLog — ${linhas.length} linha(s), mais recente primeiro${filtro}`);
out("");

for (const l of linhas) {
  out(`  ${formatarData(l.createdAt)}  ${l.action}`);
  out(`    admin     ${l.adminUserId}`);
  out(`    tenant    ${l.targetTenantId ?? "— (ação sem alvo único)"}`);
  out(`    metadata  ${formatarMetadata(l.metadata, "    ")}`);
  out("");
}

/*
 * Resumo por admin: com uma tabela só não dá para trocar o id por e-mail (isso
 * seria ler `AdminUser`, e a exceção é estreita de propósito). O que responde à
 * pergunta "foi a minha conta?" sem sair da trilha é ver QUANTAS contas
 * distintas aparecem: uma só, e é a sua sessão; duas, e há outra pessoa (ou
 * outro ambiente) no meio das linhas que você está conferindo.
 */
const porAdmin = new Map();
for (const l of linhas) porAdmin.set(l.adminUserId, (porAdmin.get(l.adminUserId) ?? 0) + 1);

out(`  ${linhas.length} linha(s) de ${porAdmin.size} conta(s) de admin:`);
for (const [id, n] of porAdmin) out(`    ${id}  ${n} linha(s)`);
out("");

process.exit(0);
