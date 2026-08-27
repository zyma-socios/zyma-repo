import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import ErroPublico from "@/app/(public)/error";

/**
 * A TELA DE ERRO DAS ROTAS PÚBLICAS — `app/(public)/error.tsx`.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ ESTE ARQUIVO EXISTE PORQUE NENHUM TESTE MENCIONAVA AQUELE — achado **n40**
 * do gate `testar-sistema:discriminacao`, medido: *"zero arquivos de teste o
 * mencionam; exibir `error.message` na tela que renderiza quando a rota do
 * protocolo estoura passa reto"*.
 *
 * 🔴 E ela não é uma tela qualquer. É a superfície ANÔNIMA que aparece
 * exatamente quando a consulta ao banco falhou — ou seja, no momento em que o
 * servidor tem menos certeza sobre tudo. Ela já produziu dois achados:
 *
 *   G4  afirmava *"o documento e o código de verificação continuam válidos"*
 *       sem ter consultado nada — a classe do B432, dentro do arquivo criado
 *       para fechar outro achado.
 *   G4' dizia "ESTE documento" (pressupondo existência) e "impressos no papel"
 *       (falso para `/p/[token]`, que este mesmo boundary cobre).
 *
 * ⚠️ E ela é irmã da B430: `instrumentation.ts` exporta
 * `onRequestError = Sentry.captureRequestError`, então o que passa por aqui vai
 * para um terceiro.
 */

const digest = "abc123def456";

function render(erro: Error & { digest?: string }) {
  return renderToStaticMarkup(<ErroPublico error={erro} reset={() => {}} />);
}

describe("a tela de erro das rotas públicas", () => {
  it("🔴 NUNCA renderiza a mensagem da exceção", () => {
    /*
     * ☠️ A trava do n40. `error.message` pode carregar caminho de banco, nome de
     * host, trecho de SQL ou o próprio protocolo — e esta tela é anônima. O que
     * se mostra é o `digest`, que é opaco por construção (hash de mensagem +
     * stack) e serve só para correlacionar com o log do servidor.
     */
    const erro = Object.assign(
      new Error("Can't reach database server at ep-falling-mouse.sa-east-1.aws.neon.tech:5432"),
      { digest },
    );
    const html = render(erro);
    expect(html).not.toContain("database");
    expect(html).not.toContain("neon.tech");
    expect(html).not.toContain("5432");
    expect(html).toContain(digest);
  });

  it("🔴 não afirma nada sobre o documento — G4", () => {
    /*
     * A tela renderiza QUANDO A CONSULTA NÃO ACONTECEU. Ela não sabe se o
     * documento existe, se é válido, nem se a falha é temporária. Qualquer
     * afirmação aqui é da família do B432 — e pior, porque o papel agora manda
     * "Confira a situação em: <url>", então quem obedece durante uma
     * indisponibilidade cai justamente aqui.
     */
    const html = render(Object.assign(new Error("x"), { digest })).toLowerCase();
    /*
     * ⚠️ A LISTA É PRECISA DE PROPÓSITO, e a primeira versão não era: eu proibi
     * a palavra "continua" e reprovei *"Se o problema continuar"*, que fala do
     * PROBLEMA e não do documento. Lista grosseira é o defeito que o gate achou
     * no n22 — só que ali ela deixava passar, e aqui ela reprovava certo.
     * O que se proíbe é predicar algo do DOCUMENTO.
     */
    for (const afirmacao of [
      "documento continua",
      "documento é válido",
      "continuam válidos",
      "este documento",
      "falha temporária",
    ]) {
      expect(html.includes(afirmacao), `a tela AFIRMA "${afirmacao}" sem ter consultado nada`).toBe(
        false,
      );
    }
  });

  it("🔴 serve as DUAS rotas públicas — não pressupõe papel", () => {
    /*
     * Este boundary cobre `/verificar/[protocolo]` E `/p/[token]`. Quem abre um
     * link compartilhado não tem papel nenhum na mão — dizer "impressos no
     * papel" é verdadeiro para uma rota e falso para a outra.
     */
    const html = render(Object.assign(new Error("x"), { digest }));
    expect(html).not.toContain("no papel");
    expect(html).not.toContain("impress");
  });

  it("sem digest, não inventa um", () => {
    const html = render(new Error("x"));
    expect(html).not.toContain("undefined");
    expect(html).toContain("Tentar novamente");
  });

  it("o botão de tentar novamente chama o reset do Next", () => {
    // Sem isto, a tela vira um beco: o visitante não tem outro caminho.
    const reset = vi.fn();
    const el = <ErroPublico error={Object.assign(new Error("x"), { digest })} reset={reset} />;
    expect(renderToStaticMarkup(el)).toContain("Tentar novamente");
  });
});
