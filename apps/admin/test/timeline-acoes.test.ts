import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { ACOES_DA_TIMELINE, CLASSE_DA_ACAO } from "@/lib/timeline-acoes";

/**
 * A lista fechada de ações da linha do tempo (Sprint 10).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * O QUE ESTE ARQUIVO DEFENDE
 *
 * Uma aba que mostra "Fulano visualizou o cliente" a cada abertura de ficha vira
 * scroll em uma semana, e o registro que ia servir numa denúncia deixa de ser
 * lido. A lista fechada é o que impede isso — e ela só continua fechada se
 * alguma coisa reprovar quando ela abrir.
 *
 * O TypeScript já reprova a ação NÃO CLASSIFICADA (o `Record` é exaustivo). O
 * que ele não pega é a classificação ERRADA: marcar `client.viewed` como fato
 * compila perfeitamente. É esse lado que os testes abaixo fecham.
 */

// Caminho a partir da raiz do pacote (o vitest roda com `cwd` em `apps/admin`).
// `new URL(..., import.meta.url)` não serve: sob Windows o vitest entrega a
// `import.meta.url` com esquema próprio, e o `readFileSync` recusa.
const FONTE = readFileSync(resolve(process.cwd(), "lib/admin-audit.ts"), "utf8");

describe("a lista fechada não deixa visita virar fato", () => {
  /**
   * A regra de nome tem exceção — `announcement.published` é ação de escrita
   * cujo nome não termina em `.viewed`/`.listed` — mas a recíproca não: NENHUMA
   * ação cujo nome anuncia leitura pode ser fato. Se alguém precisar quebrar
   * isto um dia, vai ter que apagar este teste, que é exatamente o momento em
   * que a decisão volta a ser consciente.
   */
  it("nada que termine em `.viewed` ou `.listed` é fato", () => {
    for (const acao of ACOES_DA_TIMELINE) {
      expect(acao.endsWith(".viewed"), acao).toBe(false);
      expect(acao.endsWith(".listed"), acao).toBe(false);
    }
  });

  it("as ações de suspensão estão na linha do tempo", () => {
    // O pedido do dono, literal: quando foi suspensa, quando foi reativada.
    expect(ACOES_DA_TIMELINE).toContain("tenant.suspended");
    expect(ACOES_DA_TIMELINE).toContain("tenant.reactivated");
    // E o meio-caminho, que é onde alguém vai procurar quando a cobrança não
    // bater com o acesso.
    expect(ACOES_DA_TIMELINE).toContain("tenant.suspension_partial");
  });

  it("a edição de exceção — o 'editar' do pedido — está lá", () => {
    expect(ACOES_DA_TIMELINE).toContain("entitlement.overridden");
  });

  it("ação sem cliente alvo (preço, aviso, cupom) não é fato de cliente", () => {
    for (const acao of ["plan.price_changed", "announcement.published", "coupon.created"] as const) {
      expect(CLASSE_DA_ACAO[acao], acao).toBe("global");
    }
  });
});

/**
 * ⚠️ A VARREDURA QUE PEGA O CAMINHO QUE NINGUÉM PREVIU.
 *
 * O `Record` exaustivo garante que toda literal de `AdminAuditAction` tem uma
 * classe. Este teste garante o contrário: que toda chave classificada aqui
 * EXISTE de verdade na união. Sem ele, uma ação renomeada deixaria para trás uma
 * entrada órfã — que compila (a chave sobrando não viola o `Record`... até o dia
 * em que viola) e mente sobre o que a aba mostra.
 */
describe("as duas listas não se descolam", () => {
  it("toda ação classificada existe em `AdminAuditAction`", () => {
    for (const acao of Object.keys(CLASSE_DA_ACAO)) {
      expect(FONTE.includes(`"${acao}"`), `${acao} não existe mais em admin-audit.ts`).toBe(true);
    }
  });

  it("toda literal de `AdminAuditAction` está classificada", () => {
    // Lê as literais direto da união no arquivo-fonte: se alguém acrescentar uma
    // e esquecer daqui, o `tsc` já reprova — este teste dá a MENSAGEM, que é o
    // que faz a pessoa entender o que fazer em vez de só ver um erro de tipo.
    const bloco = FONTE.slice(
      FONTE.indexOf("export type AdminAuditAction"),
      FONTE.indexOf(";", FONTE.indexOf('| "tenant.reactivated"')),
    );
    const literais = [...bloco.matchAll(/\|\s*"([a-z_]+\.[a-z_]+)"/g)].map((m) => m[1]!);

    expect(literais.length).toBeGreaterThan(20); // sanidade do parser
    for (const l of literais) {
      expect(
        Object.hasOwn(CLASSE_DA_ACAO, l),
        `\`${l}\` entrou na trilha e ninguém decidiu se ela é fato do cliente ou visita. ` +
          `Classifique em lib/timeline-acoes.ts.`,
      ).toBe(true);
    }
  });
});
