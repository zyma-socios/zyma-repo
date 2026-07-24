import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Cobertura do RLS: todo model com `tenantId` tem policy de isolamento?
 *
 * Esquecer uma tabela nova **não falha e não avisa** — o Prisma cria a tabela,
 * o app grava e lê, e o isolamento multi-tenant simplesmente não existe ali. É
 * a falha mais silenciosa e mais grave possível neste schema.
 *
 * A regra da casa (README do @repo/db) é: tabela com tenantId nasce com policy
 * na MESMA migration. Este teste varre os DO-blocks `novas text[] := ARRAY[...]`
 * de todas as migrations e compara com os models que têm `tenantId` no schema.
 * Não precisa de banco — lê arquivos. Roda sempre.
 */

const PRISMA_DIR = join(__dirname, "..", "prisma");
const schema = readFileSync(join(PRISMA_DIR, "schema.prisma"), "utf8");

/**
 * Exceções deliberadas: tabelas com `tenantId` fora do RLS porque são lidas
 * por request anônima (webhook/token), guardam só identificadores opacos e têm
 * o motivo documentado no docblock do model.
 */
const INTENTIONALLY_OUTSIDE_RLS = new Set([
  "PatientShareLink", // lookup anônimo por hash do token na rota pública /p/[token]
  "WhatsAppThreadIndex", // roteamento wa_id → tenant no webhook da Meta
]);

/** Models declarados no schema que possuem coluna `tenantId`. */
function modelsWithTenantId(source: string): string[] {
  const found: string[] = [];
  const modelRe = /^model\s+(\w+)\s*\{([\s\S]*?)^\}/gm;
  let match: RegExpExecArray | null;
  while ((match = modelRe.exec(source)) !== null) {
    const [, name, body] = match;
    if (name && body && /^\s*tenantId\s+String/m.test(body)) found.push(name);
  }
  return found;
}

/**
 * Tabelas com policy `tenant_isolation`, em qualquer migration.
 *
 * A política é criada de duas formas neste repo, e as duas contam:
 *  1. em massa, por DO-block `FOREACH t IN ARRAY[...]` (o caminho comum);
 *  2. direto, `CREATE POLICY tenant_isolation ON "Tabela"` (caso especial —
 *     ex.: CalendarFeed, que ganha uma 2ª policy de token e por isso sai do
 *     laço).
 */
function protectedTables(): Set<string> {
  const migrations = join(PRISMA_DIR, "migrations");
  const files = readdirSync(migrations, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => join(migrations, d.name, "migration.sql"));

  const protectedSet = new Set<string>();
  for (const file of files) {
    let sql: string;
    try {
      sql = readFileSync(file, "utf8");
    } catch {
      continue;
    }

    // Forma 1: DO-block com ARRAY[...] que cria tenant_isolation.
    if (sql.includes("tenant_isolation")) {
      for (const doBlock of sql.matchAll(/ARRAY\[([^\]]*)\]/g)) {
        for (const name of doBlock[1]!.matchAll(/'([^']+)'/g)) protectedSet.add(name[1]!);
      }
    }

    // Forma 2: CREATE POLICY tenant_isolation ON "Tabela" — SQL direto.
    for (const direct of sql.matchAll(/CREATE POLICY tenant_isolation ON "(\w+)"/g)) {
      protectedSet.add(direct[1]!);
    }
  }
  return protectedSet;
}

describe("cobertura do RLS", () => {
  const withTenantId = modelsWithTenantId(schema);
  const covered = protectedTables();

  it("o parser encontrou models e tabelas protegidas (sanidade)", () => {
    expect(withTenantId.length).toBeGreaterThan(5);
    expect(covered.size).toBeGreaterThan(5);
    expect(withTenantId).toContain("Patient");
    expect(covered.has("Patient")).toBe(true);
  });

  it("todo model com tenantId tem policy, ou é exceção documentada", () => {
    const desprotegidos = withTenantId.filter(
      (m) => !covered.has(m) && !INTENTIONALLY_OUTSIDE_RLS.has(m),
    );
    expect(
      desprotegidos,
      `Model(s) com tenantId sem policy de RLS: ${desprotegidos.join(", ")}. ` +
        "Adicione a tabela ao DO-block da migration que a cria (ARRAY[...] com " +
        "tenant_isolation), ou declare a exceção neste teste com o motivo no " +
        "docblock do model.",
    ).toEqual([]);
  });

  it("a WhatsAppThread entrou na proteção", () => {
    expect(covered.has("WhatsAppThread")).toBe(true);
  });

  it("a tabela de roteamento fica fora do RLS — o webhook a lê sem tenant", () => {
    expect(covered.has("WhatsAppThreadIndex")).toBe(false);
  });
});
