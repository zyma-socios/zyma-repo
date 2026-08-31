// @vitest-environment node
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";

/* O registry arrasta `../data` e, com ele, o cliente Prisma. Nada aqui toca
   banco: o dublê existe para o import não custar dois segundos e para o teste
   não depender do engine do Prisma estar livre nesta máquina. */
vi.mock("@repo/db", () => ({ withTenant: vi.fn() }));
vi.mock("@/lib/ai-quota", () => ({ getAiQuota: vi.fn(), getImportsQuota: vi.fn() }));
vi.mock("@/lib/entitlements", () => ({ entitlementLimit: vi.fn() }));
vi.mock("@/lib/billing", () => ({ countMedicoSeats: vi.fn() }));

/**
 * Testes ESTÁTICOS sobre `lib/assistant/tools/` (AC-3.2.5, D101).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ OS FUROS DESTA TRAVA, DECLARADOS NO PRIMEIRO DIA
 *
 * Regra permanente do AGENTS.md: trava por varredura de texto cobre GRAFIA, não
 * COMPORTAMENTO, e quem propõe uma declara os furos ou não a propõe. Os desta:
 *
 * 1. **Não pega indireção.** Um executor que importe um módulo intermediário
 *    que por sua vez abra `withTenant` passa verde. É o mesmo furo que deixou o
 *    `bry-signature.ts` esconder o defeito da B373.
 * 2. **Não entende alias.** `import { withTenant as wt }` some da varredura.
 * 3. **Cobre só `tools/`.** É o recorte que o AC-3.2.5 pede; a camada `data.ts`
 *    ao lado ABRE `withTenant` de propósito, e é ela que carrega o RLS.
 * 4. **Não sabe se a ferramenta faz sentido.** Ela prova que o executor não fala
 *    com o banco, não que ele leia a coisa certa.
 *
 * O que segura o comportamento de verdade é o `data.test.ts` ao lado, que roda
 * as leituras contra um dublê que devolve campo clínico e confere o que sai.
 */

const TOOLS = join(__dirname, "tools");

/*
 * ⚠️ Importado AQUI e não dentro do caso: com o `await import` lá dentro, este
 * arquivo estourou o `testTimeout` de 5 s numa rodada da suíte cheia — a B407
 * mordendo um teste que nem toca banco. Resolução de módulo é trabalho de
 * carregamento, e caso de teste não é lugar de fazê-lo.
 */
const { ASSISTANT_TOOLS } = await import("@repo/contracts");

function arquivosDeFerramenta(): string[] {
  return readdirSync(TOOLS).filter((n) => n.endsWith(".ts") && !n.endsWith(".test.ts"));
}

describe("os executores não falam com o banco", () => {
  it("nenhum arquivo de tools/ importa @repo/db nem usa withTenant @spec:AC-3.2.5", () => {
    const arquivos = arquivosDeFerramenta();
    // Sem esta linha o teste passaria vazio se a pasta mudasse de lugar.
    expect(arquivos.length, "não achei executor nenhum em tools/").toBeGreaterThanOrEqual(7);

    for (const arquivo of arquivos) {
      const fonte = readFileSync(join(TOOLS, arquivo), "utf8");
      expect(
        fonte,
        `tools/${arquivo} importa @repo/db. A ferramenta chama a mesma leitura ` +
          "que a tela chama (D101); ela não monta query própria. Uma ferramenta " +
          "com query própria nasceria sem o RLS, sem o can() e sem a validação " +
          "de borda, e a primeira que esquecesse uma delas seria um IDOR com " +
          "cara de conveniência.",
      ).not.toMatch(/from\s+["']@repo\/db["']/);

      expect(
        fonte,
        `tools/${arquivo} usa withTenant. Quem abre transação de tenant é a ` +
          "camada de leitura (lib/assistant/data.ts), nunca o executor (D101).",
      ).not.toMatch(/withTenant/);

      // `prisma` cru também não entra: é a outra porta para o mesmo lugar.
      expect(fonte, `tools/${arquivo} fala com o Prisma direto`).not.toMatch(
        /\bprisma\s*\./,
      );
    }
  });

  it("todo executor de tools/ está registrado no registry", async () => {
    /* Arquivo de ferramenta que ninguém registra é código morto que passa por
       revisão parecendo entrega. */
    const { TODOS_OS_EXECUTORES } = await import("./registry");
    /* ⚠️ Derivado do CATÁLOGO, não fixo em 10: o literal envelheceu no sprint 5,
       quando as sete de escrita entraram como propostas. Número que cresce por
       decisão de produto tem de sair da fonte da decisão. */
    expect(TODOS_OS_EXECUTORES).toHaveLength(ASSISTANT_TOOLS.length);
  });
});
