import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * DOIS ACCEPTANCE CRITERIA QUE ESTAVAM MARCADOS COMO "REVISÃO", VIRADOS EM
 * TESTE (sprint 4, features 4.1 e 4.2).
 *
 * Revisão é um humano lendo um diff uma vez. Isso funciona para julgar desenho;
 * não funciona para uma regra que precisa continuar valendo em todo commit
 * futuro. Os dois de baixo são exatamente desse tipo — a próxima tela de erro
 * que alguém escrever vai querer um `mailto:` de novo, porque é o reflexo
 * natural de quem precisa de "fale com a gente".
 *
 * A técnica é grosseira de propósito (lê arquivo, procura padrão): o que está
 * sendo protegido é uma propriedade do CÓDIGO-FONTE, e nenhuma quantidade de
 * render em jsdom prova que um `mailto:` não sobrou em outra página.
 */

/**
 * A raiz do `apps/web`. Vem de `process.cwd()` e não de `import.meta.url`
 * porque o ambiente é jsdom: ali `import.meta.url` não é uma URL `file:` e
 * `fileURLToPath` recusa. A raiz do vitest é o próprio app (ver
 * `vitest.config.ts`), então `cwd()` é exatamente esta pasta.
 */
const RAIZ = process.cwd().replace(/[\\/]+$/, "") + "/";

function arquivosSob(pasta: string, extensoes = [".tsx", ".ts"]): string[] {
  const alvo = join(RAIZ, pasta);
  const saida: string[] = [];
  const andar = (dir: string) => {
    for (const nome of readdirSync(dir)) {
      if (nome === "node_modules" || nome === ".next") continue;
      const caminho = join(dir, nome);
      if (statSync(caminho).isDirectory()) andar(caminho);
      else if (extensoes.some((e) => nome.endsWith(e))) saida.push(caminho);
    }
  };
  andar(alvo);
  return saida;
}

describe("nenhum mailto: de suporte sobrou no app (AC da 4.2)", () => {
  /**
   * O `mailto:` que PODE existir é um só: o contato de privacidade da página
   * pública, que é obrigação de LGPD e não passa pelo canal de suporte —
   * escrever para o encarregado de dados não é abrir um chamado.
   */
  const PERMITIDO = /app[\\/]privacidade[\\/]page\.tsx$/;

  it("as telas do app apontam para /suporte, não para um cliente de e-mail", () => {
    const ofensores = arquivosSob("app")
      .filter((caminho) => !PERMITIDO.test(caminho))
      .filter((caminho) => {
        const fonte = readFileSync(caminho, "utf8");
        // `href="mailto:` — o link de verdade. A palavra solta em comentário
        // (que explica POR QUE o link saiu) não é o que se está caçando.
        return /href=\{?["'`]mailto:/.test(fonte);
      })
      .map((c) => c.slice(RAIZ.length));

    expect(ofensores).toEqual([]);
  });

  it("os componentes também não trazem um de volta pela porta dos fundos", () => {
    const ofensores = arquivosSob("components")
      .filter((caminho) => /href=\{?["'`]mailto:/.test(readFileSync(caminho, "utf8")))
      .map((c) => c.slice(RAIZ.length));

    expect(ofensores).toEqual([]);
  });

  it("as duas telas que tinham `mailto:` levam ao canal de suporte", () => {
    for (const tela of ["app/(app)/ajuda/page.tsx", "app/(app)/ajustes/cobranca/page.tsx"]) {
      const fonte = readFileSync(join(RAIZ, tela), "utf8");
      expect(fonte).toMatch(/["'`]\/suporte["'`]/);
    }
  });
});

describe("o chamado sobrevive à pessoa que o abriu (AC da 4.1)", () => {
  const schema = readFileSync(
    join(RAIZ, "../../packages/db/prisma/schema.prisma"),
    "utf8",
  );
  const modelo = schema.slice(
    schema.indexOf("model SupportTicket {"),
    schema.indexOf("model SupportMessage {"),
  );

  /**
   * "E se o usuário que abriu for removido da clínica: o chamado PERMANECE, com
   * openedByUserId preservado."
   *
   * A garantia é ESTRUTURAL: `openedByUserId` é uma String solta, sem `@relation`
   * com `user`. Uma FK com `onDelete: Cascade` apagaria a conversa junto com o
   * vínculo — e "removeram meu acesso" é, pela própria D45, um dos motivos mais
   * comuns de abrir chamado. O chamado sobre a remoção sumindo com a remoção
   * seria perder exatamente o caso que mais importa.
   */
  it("openedByUserId não é FK — nada apaga o chamado junto com o vínculo", () => {
    expect(modelo).toContain("openedByUserId String");
    expect(modelo).not.toMatch(/openedByUserId.*@relation/);
    expect(modelo).not.toMatch(/onDelete:\s*Cascade/);
  });

  /** Mesma lógica para a clínica: cancelar assinatura não é apagar histórico. */
  it("o ticket não pende de uma relação que a saída da clínica derrube", () => {
    expect(modelo).toContain("tenantId       String");
    expect(modelo).not.toMatch(/organization\s+Organization\s+@relation/);
  });

  /** Os três índices que a SPEC pede, no schema (o banco real é o db test). */
  it("os índices da SPEC estão declarados", () => {
    expect(modelo).toContain("@@index([tenantId, status])");
    expect(modelo).toContain("@@index([status, lastMessageAt])");
    expect(schema).toContain("@@index([ticketId, createdAt])");
  });
});
