import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

/**
 * REGRESSÃO DO B37 — o guard de acesso clínico agora fecha os furos que o
 * pentest do sprint 5 encontrou, e continua verde no código real.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * POR QUE ISTO PRECISA EXISTIR
 *
 * O B37 provou a pior categoria de defeito num guard: ele passava exatamente
 * onde deveria barrar. Três formas de ler conteúdo clínico escapavam —
 * notação de colchete (`prisma["prontuarioEntry"].findFirst`), SQL cru
 * (`$queryRawUnsafe('SELECT … FROM "ProntuarioEntry"')`) e a invocação do
 * próprio script com o cwd errado, que fazia a varredura não achar arquivo
 * nenhum e passar VAZIO. Um guard sem teste é um guard que ninguém prova; por
 * isso a detecção saiu para `scripts/clinical-access-rules.mjs`, importável, e
 * é exercida aqui contra amostras que ANTES passavam.
 *
 * Mesmo raciocínio estrutural do `app-guard-cobertura.test.ts`: regra que não
 * pode depender de alguém lembrar vira teste executável.
 */

/**
 * A raiz do MONOREPO (onde vivem `apps/`, `packages/` e `scripts/`). O runner
 * roda com cwd em `apps/web` (via turbo/pnpm) ou na raiz — como no
 * `app-guard-cobertura.test.ts`, testamos os dois e ficamos com o que tem o
 * script do guard.
 */
const RAIZ =
  [process.cwd(), join(process.cwd(), "..", "..")]
    .map((base) => base.replace(/\\/g, "/").replace(/\/$/, ""))
    .find((base) => existsSync(join(base, "scripts", "clinical-access-rules.mjs"))) ??
  process.cwd();

const { analisar, varrer, ESCOPO } = await import(
  "../../../scripts/clinical-access-rules.mjs"
);

const regras = (achados: { regra: string }[]) => achados.map((a) => a.regra);

/* ══ Parte 1 — os furos do B37 estão fechados ═════════════════════════════ */

describe("furo 1 (B37): acesso a modelo clínico por notação de colchete", () => {
  it("pega os três modelos por colchete — a forma que escapava do regex de ponto", () => {
    for (const modelo of ["prontuarioEntry", "prontuarioDraft", "importedRecord"]) {
      const amostra = `const r = await prisma["${modelo}"].findFirst({ where: { id } });`;
      expect(regras(analisar(amostra))).toContain("acesso-por-colchete");
    }
  });

  it("pega mesmo com `as any` no meio e aspas simples", () => {
    const amostra = `const r = await (prisma as any)['prontuarioEntry'].findUnique({ where });`;
    expect(regras(analisar(amostra))).toContain("acesso-por-colchete");
  });
});

describe("furo 2 (B37): SQL cru tocando tabela/coluna clínica", () => {
  it("pega `$queryRawUnsafe` literal sobre ProntuarioEntry", () => {
    const amostra = `const r = await prisma.$queryRawUnsafe('SELECT content FROM "ProntuarioEntry" WHERE id = $1', id);`;
    expect(regras(analisar(amostra))).toContain("sql-cru-clinico");
  });

  it("pega `$queryRaw` template sobre ProntuarioDraft (por tabela E por coluna)", () => {
    const amostra = "const r = await prisma.$queryRaw`SELECT structured FROM \"ProntuarioDraft\" WHERE id = ${id}`;";
    expect(regras(analisar(amostra))).toContain("sql-cru-clinico");
  });

  it("pega as quatro variantes ($query/$execute, Raw/RawUnsafe) sobre tabela clínica", () => {
    for (const metodo of ["$queryRaw", "$queryRawUnsafe", "$executeRaw", "$executeRawUnsafe"]) {
      const amostra = `await prisma.${metodo}(\`DELETE FROM "ImportedRecord" WHERE id = \${id}\`);`;
      expect(regras(analisar(amostra))).toContain("sql-cru-clinico");
    }
  });
});

/* ══ Parte 2 — o guard não grita à toa (a metade que mantém a confiança) ═══ */

describe("o guard continua silencioso onde deve", () => {
  it("SQL cru sobre tabela NÃO clínica (UsageCounter) não é acusado", () => {
    const amostra = 'await tx.$queryRaw`INSERT INTO "UsageCounter" ("count") VALUES (1) RETURNING "count"`;';
    expect(analisar(amostra)).toHaveLength(0);
  });

  it("ler a propriedade de um objeto já devolvido pelo helper não é acusado", () => {
    const amostra = "const s = draft.content?.structured; const q = entry.queixaPrincipal;";
    expect(analisar(amostra)).toHaveLength(0);
  });

  it("contagem é metadado: `.count` do modelo clínico não é acusado", () => {
    const amostra = "const n = await prisma.prontuarioEntry.count({ where: { patientId } });";
    expect(analisar(amostra)).toHaveLength(0);
  });

  it("menção em comentário não é uma consulta", () => {
    const amostra = `// evite prisma["prontuarioEntry"].findFirst — use o helper\nconst x = 1;`;
    expect(analisar(amostra)).toHaveLength(0);
  });
});

/* ══ Parte 3 — a varredura de fato anda (guarda contra o furo 3: cwd/vazio) ═ */

describe("varrer percorre o ESCOPO e detecta pelo caminho de arquivo", () => {
  let tmp: string;

  beforeAll(() => {
    tmp = mkdtempSync(join(tmpdir(), "guard-b37-"));
    const dir = join(tmp, "apps", "web", "lib");
    mkdirSync(dir, { recursive: true });
    writeFileSync(
      join(dir, "vaza.ts"),
      `import { prisma } from "@repo/db";\nexport const f = (id: string) => prisma["prontuarioDraft"].findFirst({ where: { id } });\n`,
    );
  });

  afterAll(() => rmSync(tmp, { recursive: true, force: true }));

  /**
   * O furo 3 do B37 não era só "o guard roda no lint e não no build": rodando de
   * `apps/web`, a varredura procurava `apps/web/apps/web/app` e passava vazia. Um
   * teste que só chama `analisar` em string não pega isso — precisa provar que a
   * varredura ANDA no disco a partir de uma raiz e acha o arquivo plantado.
   */
  it("acha um vazamento plantado numa árvore de fixture", () => {
    const achados = varrer(tmp);
    expect(achados.map((a: { regra: string }) => a.regra)).toContain("acesso-por-colchete");
    expect(achados.some((a: { rel: string }) => a.rel.includes("vaza.ts"))).toBe(true);
  });
});

/* ══ Parte 4 — o código real continua verde sob o escopo ampliado ═════════ */

describe("código real está limpo sob o escopo do B37", () => {
  it("todos os diretórios do ESCOPO existem (senão a varredura passaria vazia)", () => {
    expect(existsSync(join(RAIZ, "scripts", "clinical-access-rules.mjs"))).toBe(true);
    for (const base of ESCOPO as string[]) {
      expect(existsSync(join(RAIZ, base))).toBe(true);
    }
  });

  it("varrer não acha nenhum acesso clínico fora do ponto único", () => {
    const achados = varrer(RAIZ);
    // Mensagem rica se algo acender, para o diff não virar caça ao fantasma.
    expect(achados, JSON.stringify(achados, null, 2)).toHaveLength(0);
  });
});
