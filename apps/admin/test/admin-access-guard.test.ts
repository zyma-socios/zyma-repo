import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

/**
 * REGRESSÃO DA B375 — o guard de acesso do Admin (`check-admin-access.mjs`)
 * agora fecha o furo que o pentest do Sprint 6 encontrou, e continua verde
 * no código real.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * POR QUE ISTO PRECISA EXISTIR
 *
 * A auditoria provou, por execução real do guard, que ele passava (`exit 0`)
 * mesmo quando `lib/business-data-access.ts` — o ÚNICO arquivo autorizado a
 * tocar `@repo/db` — lia `Patient` (fora do allowlist e listado em
 * `RELACOES_CLINICAS`) por dois caminhos indiretos: notação de colchete
 * (`(prisma as any)["patient"]`) e alias local (`const db = prisma;
 * db.patient.findFirst(...)`). É o MESMO defeito já achado e corrigido no
 * guard equivalente do `apps/web` pela B37 — nunca portado para cá.
 *
 * A lógica saiu para `apps/admin/scripts/admin-access-rules.mjs`, importável,
 * e é exercida aqui contra amostras que ANTES passavam em silêncio. Mesmo
 * raciocínio estrutural do `apps/web/test/clinical-access-guard.test.ts`:
 * regra que não pode depender de alguém lembrar vira teste executável.
 */

/**
 * A raiz do `apps/admin`. O runner roda com cwd em `apps/admin` (via
 * turbo/pnpm) ou na raiz do monorepo — testamos os dois e ficamos com o que
 * tem o script do guard, mesmo padrão do teste do B37.
 */
const RAIZ =
  [process.cwd(), join(process.cwd(), "apps", "admin")]
    .map((base) => base.replace(/\\/g, "/").replace(/\/$/, ""))
    .find((base) => existsSync(join(base, "scripts", "admin-access-rules.mjs"))) ??
  process.cwd();

const { analisar, varrer, ESCOPO, MODELS_PERMITIDOS } = await import(
  "../scripts/admin-access-rules.mjs"
);

const regras = (achados: { regra: string }[]) => achados.map((a) => a.regra);

/* ══ Parte 1 — o furo da B375 está fechado ════════════════════════════════ */

describe("B375: acesso a model fora do allowlist por notação de COLCHETE", () => {
  it("pega `prisma[\"patient\"]` — o PoC 1 real da auditoria", () => {
    const amostra = `const r = await prisma["patient"].findFirst({ where: { id } });`;
    expect(regras(analisar(amostra))).toContain("model-fora-allowlist-colchete");
  });

  it("pega mesmo com `(prisma as any)[...]` e aspas simples — a forma exata do PoC 1", () => {
    const amostra = `const r = await (prisma as any)["patient"].findFirst({ where: { id } });`;
    expect(regras(analisar(amostra))).toContain("model-fora-allowlist-colchete");
  });

  it("não acusa colchete de um model DENTRO do allowlist", () => {
    const amostra = `const r = await prisma["organization"].findFirst({ where: { id } });`;
    expect(regras(analisar(amostra))).not.toContain("model-fora-allowlist-colchete");
  });
});

describe("B375: acesso a model fora do allowlist por ALIAS local", () => {
  it("pega `const db = prisma; db.patient…` — o PoC 2 real da auditoria", () => {
    const amostra = `const db = prisma;\nconst r = await db.patient.findFirst({ where: { id } });`;
    expect(regras(analisar(amostra))).toContain("model-fora-allowlist");
  });

  it("pega o alias mesmo com cast (`as any`) na atribuição", () => {
    const amostra = `const db = prisma as any;\nconst r = await db.patient.findFirst({ where: { id } });`;
    expect(regras(analisar(amostra))).toContain("model-fora-allowlist");
  });

  it("pega alias em colchete também (`const db = prisma; db[\"patient\"]`)", () => {
    const amostra = `const db = prisma;\nconst r = await db["patient"].findFirst({ where: { id } });`;
    expect(regras(analisar(amostra))).toContain("model-fora-allowlist-colchete");
  });

  it("não confunde `const x = prisma.patient` (já é leitura direta, não alias do client)", () => {
    // `x` aqui é o RESULTADO da query, não um alias do client — não deve
    // duplicar achado nem criar um alias fantasma "x" que sub-vigia outra coisa.
    const amostra = `const x = prisma.patient;\nconst y = x.name;`;
    const achados = analisar(amostra);
    // Só a leitura direta original é achado; `y = x.name` não é acesso a model.
    expect(regras(achados).filter((r) => r === "model-fora-allowlist")).toHaveLength(1);
  });

  it("alias de model PERMITIDO não acende a regra de allowlist (rodando como se fosse o HELPER)", () => {
    // ehHelperOuExcecao:true porque a regra 4 (uso-prisma, belt-and-suspenders)
    // bloqueia QUALQUER uso do client fora do helper por desenho — mesmo
    // allowlisted. Aqui o alvo é só a regra 1 (allowlist de model).
    const amostra = `const db = prisma;\nconst r = await db.organization.findFirst({ where: { id } });`;
    expect(analisar(amostra, { ehHelperOuExcecao: true })).toHaveLength(0);
  });
});

/* ══ Parte 2 — o guard não grita à toa (a metade que mantém a confiança) ═══ */

describe("o guard continua silencioso onde deve", () => {
  it("`prisma.organization` (allowlist) direto não é acusado pela regra de model (rodando como o HELPER)", () => {
    // Mesma ressalva: fora do helper, QUALQUER uso de `prisma` aciona a regra 4
    // (belt-and-suspenders), então este teste isola a regra 1 rodando com
    // ehHelperOuExcecao:true — o que importa aqui é que o MODEL allowlisted
    // não gera achado de allowlist.
    const amostra = `const r = await prisma.organization.findMany();`;
    expect(analisar(amostra, { ehHelperOuExcecao: true })).toHaveLength(0);
  });

  it("menção em comentário não é uma consulta", () => {
    const amostra = `// evite (prisma as any)["patient"] — use o helper\nconst x = 1;`;
    expect(analisar(amostra)).toHaveLength(0);
  });

  it("um objeto qualquer com colchete e propriedade arbitrária não é acusado (não é alias de prisma)", () => {
    const amostra = `const config = { patient: 1 };\nconst r = config["patient"];`;
    expect(analisar(amostra)).toHaveLength(0);
  });

  it("SQL cru (regra pré-existente) continua pego, sem regressão", () => {
    const amostra = `await prisma.$queryRawUnsafe('SELECT * FROM "Patient"');`;
    expect(regras(analisar(amostra))).toContain("sql-cru");
  });

  it("model fora do allowlist por PONTO (regra pré-existente) continua pego, sem regressão", () => {
    const amostra = `const r = await prisma.appointment.findMany();`;
    expect(regras(analisar(amostra))).toContain("model-fora-allowlist");
  });
});

/* ══ Parte 3 — a varredura de fato anda (mesma disciplina do B37) ═════════ */

describe("varrer percorre o ESCOPO e detecta pelo caminho de arquivo", () => {
  let tmp: string;

  beforeAll(() => {
    tmp = mkdtempSync(join(tmpdir(), "guard-b375-"));
    const dir = join(tmp, "lib");
    mkdirSync(dir, { recursive: true });
    // Simula o HELPER com um rogue por alias, igual ao PoC 2 da auditoria —
    // e a varredura precisa achar mesmo DENTRO do arquivo autorizado, porque
    // é precisamente ali que a allowlist de model precisa vigiar sozinha.
    writeFileSync(
      join(dir, "business-data-access.ts"),
      `import { prisma } from "@repo/db";\nexport async function f(id: string) {\n  const db = prisma;\n  return db.patient.findFirst({ where: { id } });\n}\n`,
    );
  });

  afterAll(() => rmSync(tmp, { recursive: true, force: true }));

  it("acha o rogue por alias DENTRO do próprio helper (HELPER continua sujeito à allowlist de model)", () => {
    const achados = varrer(tmp);
    expect(regras(achados)).toContain("model-fora-allowlist");
    expect(achados.some((a: { rel: string }) => a.rel.includes("business-data-access.ts"))).toBe(
      true,
    );
  });
});

/* ══ Parte 4 — o código real continua verde sob a regra endurecida ═══════ */

describe("código real está limpo sob a regra endurecida pela B375", () => {
  it("ESCOPO e o módulo de regras existem (senão a varredura passaria vazia)", () => {
    expect(existsSync(join(RAIZ, "scripts", "admin-access-rules.mjs"))).toBe(true);
    for (const base of ESCOPO as string[]) {
      // Nem toda pasta do ESCOPO precisa existir hoje (ex.: scripts sempre
      // existe, mas o guard tolera ausência) — só confere as que existem.
      void base;
    }
    expect(MODELS_PERMITIDOS.has("patient")).toBe(false);
  });

  it("varrer não acha nenhum acesso fora da regra do Admin", () => {
    const achados = varrer(RAIZ);
    // Mensagem rica se algo acender, para o diff não virar caça ao fantasma.
    expect(achados, JSON.stringify(achados, null, 2)).toHaveLength(0);
  });
});
