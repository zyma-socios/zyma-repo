import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Cobertura do RLS: todo model com `tenantId` está no array de `enable-rls.sql`?
 *
 * Esquecer uma tabela nova nesse array **não falha e não avisa** — o Prisma
 * cria a tabela, o app grava e lê normalmente, e o isolamento multi-tenant
 * simplesmente não existe ali. É a falha mais silenciosa e mais grave possível
 * neste schema, e até agora nada a detectava.
 *
 * Não precisa de banco: lê os dois arquivos e compara. Roda sempre, inclusive
 * sem RUN_DB_TESTS.
 */

const PRISMA_DIR = join(__dirname, "..", "prisma");

const schema = readFileSync(join(PRISMA_DIR, "schema.prisma"), "utf8");
const rlsSql = readFileSync(join(PRISMA_DIR, "sql", "enable-rls.sql"), "utf8");

/**
 * Exceções deliberadas: tabelas SEM `tenantId` na policy porque são acessadas
 * por request anônima (webhook/token), guardam só identificadores opacos e têm
 * o motivo documentado no docblock do model.
 */
const INTENTIONALLY_OUTSIDE_RLS = new Set([
  "CalendarFeed", // lookup anônimo por token na rota ICS
  "PatientShareLink", // lookup anônimo por hash do token na rota pública /p/[token]
  "WhatsAppThreadIndex", // roteamento wa_id → tenant no webhook da Meta
  "WhatsAppConnection", // roteamento phone_number_id → tenant no webhook da Meta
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
 * Nomes listados no array `tenant_tables` do SQL.
 *
 * Remove comentários `--` antes de extrair: o bloco documenta quais tabelas
 * ficam FORA do RLS, citando-as entre aspas, e sem essa limpeza elas seriam
 * lidas como se estivessem dentro.
 */
function tablesInRlsArray(sql: string): string[] {
  const arrayBlock = /tenant_tables\s+text\[\]\s*:=\s*ARRAY\[([\s\S]*?)\n\s*\];/.exec(sql);
  if (!arrayBlock?.[1]) return [];

  const withoutComments = arrayBlock[1].replace(/--[^\n]*/g, "");
  return [...withoutComments.matchAll(/'([^']+)'/g)].map((m) => m[1]!);
}

describe("cobertura do RLS", () => {
  const withTenantId = modelsWithTenantId(schema);
  const protectedTables = tablesInRlsArray(rlsSql);

  it("o parser encontrou os models e o array (sanidade)", () => {
    expect(withTenantId.length).toBeGreaterThan(5);
    expect(protectedTables.length).toBeGreaterThan(5);
    expect(withTenantId).toContain("Patient");
    expect(protectedTables).toContain("Patient");
  });

  it("todo model com tenantId está protegido, ou é exceção documentada", () => {
    const desprotegidos = withTenantId.filter(
      (model) => !protectedTables.includes(model) && !INTENTIONALLY_OUTSIDE_RLS.has(model),
    );

    expect(
      desprotegidos,
      `Model(s) com tenantId fora do RLS: ${desprotegidos.join(", ")}. ` +
        "Some ao array tenant_tables em prisma/sql/enable-rls.sql (e rode " +
        "`pnpm --filter @repo/db db:rls`), ou declare a exceção neste teste " +
        "com o motivo no docblock do model.",
    ).toEqual([]);
  });

  it("o array não lista tabela que não existe mais no schema", () => {
    const orfas = protectedTables.filter((table) => !withTenantId.includes(table));
    expect(orfas, `Tabela no enable-rls.sql sem model correspondente: ${orfas.join(", ")}`).toEqual(
      [],
    );
  });

  it("a WhatsAppThread entrou na proteção", () => {
    expect(protectedTables).toContain("WhatsAppThread");
  });

  it("a conexão da clínica fica fora do RLS — o webhook a lê sem tenant", () => {
    // Ela guarda só identificadores públicos da conta (WABA, número), nunca
    // token e nunca dado de paciente. Se um dia guardar, esta linha tem que
    // ser revista junto.
    expect(protectedTables).not.toContain("WhatsAppConnection");
  });

  it("a tabela de roteamento NÃO tem tenantId sob policy — é a exceção", () => {
    // Ela tem a coluna tenantId (é o que ela resolve), mas não pode entrar na
    // policy: o webhook chega sem app.current_tenant e não leria nada.
    expect(protectedTables).not.toContain("WhatsAppThreadIndex");
  });
});
