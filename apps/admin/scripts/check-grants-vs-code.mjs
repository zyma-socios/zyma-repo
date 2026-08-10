#!/usr/bin/env node
/**
 * GUARD DO GRANT × CÓDIGO — a assimetria que o sprint 3 fechou.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * POR QUE ELE EXISTE
 *
 * Até aqui, duas listas diziam o que o painel pode tocar e NINGUÉM as cruzava:
 *
 *   • `MODELS_PERMITIDOS`, em `check-admin-access.mjs`, que roda no lint;
 *   • os `GRANT` de `packages/db/prisma/sql/grant-admin-write.sql`, que é a
 *     ÚNICA parede de banco do painel (a role tem BYPASSRLS) e que não é lido
 *     por ferramenta nenhuma.
 *
 * O resultado previsível: o lint dizia sim, o banco dizia não, e a divergência
 * só apareceria no corte para produção. Foi exatamente o que aconteceu no
 * sprint 3 — o gate `verificar-seguranca:full` achou SEIS privilégios que o
 * código executa e o GRANT nega, incluindo as quatro escritas da transação de
 * resposta a chamado. Nenhuma delas falha em dev, porque em dev o painel
 * conecta como `neondb_owner`.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * O QUE ELE COBRE, E O QUE NÃO COBRE
 *
 * Cobre a direção que QUEBRA PRODUÇÃO: código que usa privilégio não concedido.
 * Essa direção falha o lint.
 *
 * A direção inversa — privilégio concedido e não exercido — sai como AVISO e
 * não reprova, por dois motivos honestos: (1) o allowlist é intencionalmente
 * mais largo em auth (`Admin*` precisa de DML completo para o Better Auth
 * operar, e nada disso aparece como `prisma.<model>` no nosso código); (2) o
 * casamento é por regex sobre `prisma.<model>.<op>` / `tx.<model>.<op>`, então
 * chamada indireta escapa — `recordAdminAudit(input, tx)` é o caso conhecido, e
 * está anotado abaixo. Reprovar por excesso com essa precisão produziria ruído,
 * e guard barulhento é guard que alguém desliga.
 *
 * ⚠️ A LISTA `ARQUIVOS` É O CORAÇÃO DISTO. Ela inclui
 * `packages/db/src/support-reply.ts`, que roda sob a conexão do painel e que o
 * `check-admin-access.mjs` NÃO enxerga (aquele só varre `apps/admin`). Quem
 * mover mais alguma coisa do painel para um pacote precisa acrescentá-la aqui —
 * senão a capacidade some das duas listas ao mesmo tempo.
 *
 * SOMENTE LEITURA de arquivo. Não conecta em banco nenhum.
 */
import process from "node:process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseGrantLine } from "./grant-line.mjs";

const AQUI = dirname(fileURLToPath(import.meta.url)); // apps/admin/scripts
const RAIZ = join(AQUI, "..", "..", ".."); // raiz do monorepo

/**
 * Os arquivos que rodam SOB A CONEXÃO DO PAINEL (`zyma_admin` em produção).
 * Caminho relativo à raiz do monorepo.
 */
const ARQUIVOS = [
  join("apps", "admin", "lib", "business-data-access.ts"),
  join("apps", "admin", "lib", "admin-audit.ts"),
  // Alcançado pelo painel via `writeSupportReply` → `recordAdminSupportReply`.
  // É exatamente este que o `check-admin-access.mjs` não varre.
  join("packages", "db", "src", "support-reply.ts"),
];

/**
 * Uso que o regex não enxerga, declarado à mão.
 *
 * `recordAdminAudit(input, db)` recebe o cliente como PARÂMETRO e chama
 * `db.adminAuditLog.create` — em `admin-audit.ts` isso aparece como
 * `db.adminAuditLog`, não como `prisma.`/`tx.`. Sem esta linha, `AdminAuditLog`
 * apareceria como "concedido e não exercido", que é falso.
 */
const USO_CONHECIDO = [
  { tabela: "AdminAuditLog", priv: "INSERT", origem: "recordAdminAudit(input, db)" },
  /*
   * A view do destinatário do aviso de resposta é lida por `$queryRaw`, e o
   * regex abaixo só enxerga `prisma.<model>` / `tx.<model>`. Sem esta linha o
   * uso ficaria invisível para o guard — e o dia em que alguém apagasse o
   * `GRANT SELECT ON support_reply_recipient` do SQL, nada avisaria.
   *
   * É a mesma classe de ponto cego que criou o achado original do sprint 3:
   * acesso que existe no código e não aparece em lista nenhuma.
   */
  {
    tabela: "support_reply_recipient",
    priv: "SELECT",
    origem: "resolverDestinatario ($queryRaw na view — packages/db/src/support-reply.ts)",
  },
];

/**
 * PENDÊNCIAS DECLARADAS — lacunas conhecidas, com motivo e dono da decisão.
 *
 * Mesmo espírito das `EXCECOES` do `check-admin-access.mjs`: pendência sem
 * motivo escrito é pendência que ninguém revisa. Cada entrada aqui é uma
 * concessão que o código PRECISA e que alguém decidiu, conscientemente, não
 * conceder ainda — e ela sai em AVISO ALTO a cada `lint`, nunca em silêncio.
 *
 * ⚠️ Isto NÃO é uma lista de "coisas que a gente aceita". É uma lista de coisas
 * QUEBRADAS EM PRODUÇÃO, esperando decisão. Entrar aqui exige dizer o que para
 * de funcionar.
 */
const PENDENCIAS_DO_DONO = [
  // Vazia — e que continue assim. A última entrada foi o `SELECT ON "user"`,
  // fechada em 07/08/2026 pela decisão do dono de criar a view
  // `support_reply_recipient` em vez de conceder a tabela.
];

const OPERACAO_PARA_PRIV = {
  findUnique: "SELECT",
  findUniqueOrThrow: "SELECT",
  findFirst: "SELECT",
  findFirstOrThrow: "SELECT",
  findMany: "SELECT",
  count: "SELECT",
  groupBy: "SELECT",
  aggregate: "SELECT",
  create: "INSERT",
  createMany: "INSERT",
  update: "UPDATE",
  updateMany: "UPDATE",
  // `upsert` pode inserir OU atualizar: exige os dois.
  upsert: "INSERT,UPDATE",
  delete: "DELETE",
  deleteMany: "DELETE",
};

const mesmasLinhas = (t) => "\n".repeat((t.match(/\n/g) ?? []).length);

/** Remove comentários E strings, preservando a contagem de linhas. */
function neutralizar(src) {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, mesmasLinhas)
    .replace(/(^|[^:])\/\/.*$/gm, "$1")
    .replace(/"(?:[^"\\]|\\.)*"/g, '""')
    .replace(/'(?:[^'\\]|\\.)*'/g, "''")
    .replace(/`(?:[^`\\]|\\.)*`/g, (t) => `\`${mesmasLinhas(t)}\``);
}

/* ── Lado A: o que o GRANT concede ───────────────────────────────────────── */

const sql = readFileSync(join(RAIZ, "packages", "db", "prisma", "sql", "grant-admin-write.sql"), "utf8");
const concedido = new Map(); // tabela -> Set(privilégio)
for (const linha of sql.split("\n")) {
  /*
   * O parser mora em `grant-line.mjs` desde o B86 — ele precisava ficar
   * TESTÁVEL, e este arquivo é um CLI que roda no import e termina em
   * `process.exit()`. Ler o cabeçalho de lá antes de mexer no regex.
   *
   * ⚠️ GRANT POR COLUNA conta como concessão do privilégio: `GRANT UPDATE
   * ("reactivatedAt", "reactivatedByAdminId") ON "TenantSuspension"` concede
   * UPDATE — restrito, mas concede. O regex antigo não lia a lista entre
   * parênteses e ignorava a linha inteira, acusando falta de um privilégio que
   * estava lá (B86), justamente na sintaxe que o critério 8.1 EXIGE.
   *
   * O que este guard AINDA não faz, e está registrado no B86: conferir se a
   * COLUNA que o código escreve está entre as concedidas. Hoje ele responde "o
   * privilégio existe?"; a pergunta completa é "existe PARA ESTA COLUNA?".
   */
  const g = parseGrantLine(linha);
  if (!g) continue;
  if (!concedido.has(g.alvo)) concedido.set(g.alvo, new Set());
  for (const p of g.privilegios) concedido.get(g.alvo).add(p);
}

/* ── Lado B: o que o código executa ──────────────────────────────────────── */

const schema = readFileSync(join(RAIZ, "packages", "db", "prisma", "schema.prisma"), "utf8");

/** Nome real da tabela: o `@@map` quando existe, senão o nome do model. */
const cacheDeTabela = new Map();
function tabelaDe(model) {
  if (cacheDeTabela.has(model)) return cacheDeTabela.get(model);
  // O model do schema é PascalCase; a propriedade do client é camelCase.
  const pascal = model.charAt(0).toUpperCase() + model.slice(1);
  const bloco = schema.match(new RegExp(`(?:^|\\n)model\\s+(${pascal}|${model})\\s*\\{[\\s\\S]*?\\n\\}`));
  const mapeado = bloco?.[0].match(/@@map\("([^"]+)"\)/);
  const tabela = mapeado ? mapeado[1] : (bloco ? bloco[1] : pascal);
  cacheDeTabela.set(model, tabela);
  return tabela;
}

const usado = new Map(); // tabela -> Map(privilégio -> Set(origem))
function registrar(tabela, priv, origem) {
  if (!usado.has(tabela)) usado.set(tabela, new Map());
  const porPriv = usado.get(tabela);
  if (!porPriv.has(priv)) porPriv.set(priv, new Set());
  porPriv.get(priv).add(origem);
}

const RE_CHAMADA = /\b(?:prisma|tx)\.([a-z][A-Za-z0-9_]*)\.([a-zA-Z]+)\(/g;

for (const rel of ARQUIVOS) {
  const bruto = readFileSync(join(RAIZ, rel), "utf8");
  const src = neutralizar(bruto);
  const linhaDe = (i) => src.slice(0, i).split("\n").length;
  for (const m of src.matchAll(RE_CHAMADA)) {
    const [, model, op] = m;
    const privs = OPERACAO_PARA_PRIV[op];
    if (!privs) continue; // `$transaction`, `$executeRaw` etc. não são de tabela
    const tabela = tabelaDe(model);
    const origem = `${rel.split(/[\\/]/).join("/")}:${linhaDe(m.index)}`;
    for (const p of privs.split(",")) registrar(tabela, p, origem);
  }
}
for (const u of USO_CONHECIDO) registrar(u.tabela, u.priv, u.origem);

/* ── O diff ──────────────────────────────────────────────────────────────── */

const ehPendencia = (tabela, priv) =>
  PENDENCIAS_DO_DONO.find((p) => p.tabela === tabela && p.priv === priv);

const faltando = [];
const pendentes = [];
for (const [tabela, porPriv] of usado) {
  const tem = concedido.get(tabela);
  for (const [priv, origens] of porPriv) {
    if (tem?.has(priv)) continue;
    const declarada = ehPendencia(tabela, priv);
    if (declarada) {
      pendentes.push({ ...declarada, origens: [...origens] });
      continue;
    }
    faltando.push({ tabela, priv, origens: [...origens] });
  }
}

/**
 * As pendências gritam a cada lint, e de propósito: elas estão QUEBRADAS em
 * produção. O que elas não fazem é reprovar — senão o único caminho para o CI
 * voltar ao verde seria apagar a linha, que é o oposto de revisar.
 */
if (pendentes.length > 0) {
  console.warn("");
  console.warn("  ⚠️  PENDÊNCIA DE GRANT — decisão do dono, QUEBRADA em produção:");
  for (const p of pendentes) {
    console.warn("");
    console.warn(`     FALTA ${p.priv} ON "${p.tabela}"  ← ${p.origens[0]}`);
    console.warn(`     Sem isso: ${p.quebra}`);
    console.warn(`     ${p.porque}`);
  }
  console.warn("");
}

const naoExercido = [];
for (const [tabela, privs] of concedido) {
  // Tabelas de auth do Admin: o Better Auth as opera pelo `prismaAdapter`, fora
  // do nosso código. Excesso aparente por construção.
  if (tabela.startsWith("Admin") && tabela !== "AdminAuditLog") continue;
  for (const priv of privs) {
    if (usado.get(tabela)?.has(priv)) continue;
    naoExercido.push(`${tabela} ${priv}`);
  }
}

if (naoExercido.length > 0) {
  console.warn("");
  console.warn("  ⚠️  concedido e não exercido pelo código varrido (AVISO, não reprova):");
  console.warn(`     ${naoExercido.join(" · ")}`);
  console.warn("     Pode ser folga deliberada, uso indireto, ou GRANT a remover.");
}

if (faltando.length === 0) {
  console.log(
    `✓ GRANT × código: os ${usado.size} alvos que o painel toca estão concedidos ao zyma_admin`,
  );
  process.exit(0);
}

console.error("");
console.error("  ⛔ O CÓDIGO DO PAINEL USA PRIVILÉGIO QUE O GRANT NEGA");
console.error("");
console.error("  Isto NÃO falha em dev: lá o painel conecta como `neondb_owner`.");
console.error("  Falha no corte para produção, com a tela cega ou a escrita em rollback.");
console.error("");
for (const f of faltando) {
  console.error(`  FALTA  ${f.priv} ON "${f.tabela}"`);
  for (const o of f.origens.slice(0, 4)) console.error(`         ← ${o}`);
  if (f.origens.length > 4) console.error(`         ← (+${f.origens.length - 4})`);
  console.error("");
}
console.error(`  ${faltando.length} privilégio(s) faltando.`);
console.error("");
console.error("  Conceda em packages/db/prisma/sql/grant-admin-write.sql COM o motivo,");
console.error("  ou tire o uso do código. Se a tabela não deve mesmo ser acessível ao");
console.error("  painel, o acesso é que está errado — não o GRANT.");
console.error("");
process.exit(1);
