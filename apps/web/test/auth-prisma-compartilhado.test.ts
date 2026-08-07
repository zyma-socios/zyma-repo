import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * O Better Auth precisa escrever pelo cliente ESTENDIDO (sprint 7, D58).
 *
 * ─────────────────────────────────────────────────────────────────────────
 * POR QUE UM TESTE QUE LÊ CÓDIGO-FONTE
 *
 * `organization.searchKey` é preenchida por uma extensão do Prisma Client
 * (`packages/db/src/client.ts`), e o caminho de escrita mais usado do sistema —
 * criar clínica — não passa por código nosso: é o plugin `organization` do
 * Better Auth, via `prismaAdapter`. A extensão só o alcança porque o adapter
 * recebe o MESMO cliente exportado por `@repo/db`.
 *
 * Trocar isso é um deslize de uma linha (`prismaAdapter(new PrismaClient())`,
 * um `$extends` local, um segundo cliente "só para o auth") e não quebra nada:
 * o login continua funcionando, as clínicas continuam sendo criadas, e apenas
 * param de aparecer na busca do painel. Não há teste de comportamento que pegue
 * isso sem subir o Better Auth inteiro contra um banco.
 *
 * O que este arquivo trava é a LIGAÇÃO. Que a extensão realmente preenche a
 * coluna nessa forma de escrita é provado contra o banco em
 * `packages/db/test/organization-search-key.test.ts`. Os dois juntos fecham o
 * acceptance criterion "criar organização pelo caminho do Better Auth preenche
 * searchKey"; nenhum deles sozinho fecha.
 */
/**
 * Raiz do app pelo `cwd` (o normal quando o turbo roda a tarefa) com o
 * repositório como plano B — mesmo idioma de `app-guard-cobertura.test.ts`,
 * porque `import.meta.url` não é uma URL `file:` sob o transform do runner.
 */
const raiz = [process.cwd(), `${process.cwd()}/apps/web`]
  .map((base) => base.replace(/\\/g, "/").replace(/\/$/, ""))
  .find((base) => existsSync(`${base}/lib/auth.ts`));

const authFonte = readFileSync(`${raiz}/lib/auth.ts`, "utf8");

describe("apps/web/lib/auth.ts — cliente compartilhado", () => {
  it("importa o `prisma` do @repo/db", () => {
    expect(authFonte).toMatch(/import\s*\{[^}]*\bprisma\b[^}]*\}\s*from\s*"@repo\/db"/);
  });

  it("passa esse mesmo `prisma` ao prismaAdapter, sem embrulho", () => {
    expect(authFonte).toMatch(/prismaAdapter\(\s*prisma\s*,/);
  });

  it("não constrói um segundo PrismaClient nem re-estende o cliente", () => {
    // Um cliente próprio aqui não teria a extensão: as clínicas nasceriam com
    // `searchKey` nula e sumiriam da busca do painel, sem erro nenhum.
    expect(authFonte).not.toMatch(/new\s+PrismaClient\s*\(/);
    expect(authFonte).not.toMatch(/prisma\.\$extends\s*\(/);
  });
});
