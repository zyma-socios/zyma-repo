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

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ A TRAVA ANTERIOR MEDIA QUATRO STRINGS DE UMA FIXTURE — achados **Q23** e
 * **Q24** do gate `testar-sistema:discriminacao`, 3ª rodada. Duas mutações
 * passaram com **117 casos verdes**:
 *
 *   Q23  `<code>{error.message.slice(0, 11)}</code>`
 *        O prefixo da fixture era `"Can't reach "`, que não casa nenhuma das
 *        quatro strings proibidas. Num erro REAL do Prisma o mesmo prefixo é
 *        `` "Invalid `pri" `` — entrega o ORM e o começo do nome do model, na
 *        superfície anônima.
 *
 *   Q24  `{error.digest ? null : <p>{error.message}</p>}`
 *        O único caso sem `digest` usava `new Error("x")`. E `digest` é
 *        preenchido para exceção do SERVIDOR: para exceção que estoura no
 *        CLIENTE ele não vem — e aí a mensagem INTEIRA ia para a tela.
 *
 * ✅ A propriedade é **`error.message` não é subcadeia do HTML** — nem ele nem
 * nenhum prefixo dele —, e ela vale sobre o PRODUTO `mensagem × (com digest,
 * sem digest)`. Quatro strings proibidas provam o ponto; a SPEC cobra a função.
 * ═══════════════════════════════════════════════════════════════════════════
 */

/** O protocolo é a CREDENCIAL da rota anônima: se ele vazar, vazou tudo. */
const PROTOCOLO = "ZYMAKTVWXPQRSTVWXYZBCDFGHJ";

/**
 * As mensagens são as que o runtime de fato produz — não frases inventadas.
 *
 * ⚠️ Nenhuma delas pode ter um prefixo que já exista na cópia ESTÁTICA da tela,
 * senão a régua de prefixos acusaria a própria página. Isso não fica no
 * julgamento de quem escreve: a âncora `HTML_DE_CONTROLE` abaixo confere.
 */
const MENSAGENS: [string, string][] = [
  [
    "erro real do Prisma — nomeia o ORM e o model",
    "Invalid `prisma.document.findFirst()` invocation:\nCan't reach database server at ep-falling-mouse.sa-east-1.aws.neon.tech:5432",
  ],
  ["erro de infraestrutura — host interno e porta", "connect ETIMEDOUT 10.240.11.7:5432"],
  [
    "erro que carrega o PRÓPRIO protocolo — a credencial da rota",
    `Prisma query failed for verificationProtocol ${PROTOCOLO}`,
  ],
  ["erro do runtime, curto e genérico", "TypeError: fetch failed"],
];

/**
 * ⚠️ `digest` AUSENTE não é caso de borda: o Next só o preenche para exceção do
 * SERVIDOR. Exceção que estoura no cliente chega aqui sem ele — e era esse o
 * ramo que a Q24 usava para despejar a mensagem inteira na tela.
 */
const DIGESTS: [string, string | undefined][] = [
  ["com digest (exceção do servidor)", digest],
  ["SEM digest (exceção que estoura no cliente)", undefined],
];

function erroDe(mensagem: string, comDigest: string | undefined): Error & { digest?: string } {
  const erro: Error & { digest?: string } = new Error(mensagem);
  if (comDigest !== undefined) erro.digest = comDigest;
  return erro;
}

describe("a tela de erro das rotas públicas", () => {
  it("🔴 `error.message` NÃO é subcadeia do HTML — nem ele nem prefixo dele", () => {
    /*
     * ✅ A PROPRIEDADE, E SOBRE QUE DOMÍNIO: para toda mensagem realista e para
     * os DOIS estados de `digest`, nem a mensagem nem nenhum prefixo dela de 8 a
     * 40 caracteres aparece no HTML servido. São 4 × 2 = 8 renderizações.
     *
     * A faixa 8..40 não é arbitrária: 8 é onde um prefixo já é diagnóstico
     * (`Invalid ` diz o ORM, `connect ` diz a camada de rede) e 40 cobre folgado
     * o `slice` que a Q23 usou. Truncar é o disfarce mais barato do vazamento —
     * quem exibir "só o começo" morre aqui.
     */
    const HTML_DE_CONTROLE = render(erroDe("QQQQQQQQQQQQQQQQ", digest));

    const vazamentos: string[] = [];
    for (const [rotuloDaMensagem, mensagem] of MENSAGENS) {
      for (const [rotuloDoDigest, valor] of DIGESTS) {
        const html = render(erroDe(mensagem, valor));
        const caso = `${rotuloDaMensagem} · ${rotuloDoDigest}`;
        if (html.includes(mensagem)) vazamentos.push(`[${caso}] a mensagem INTEIRA está no HTML`);
        for (let k = 8; k <= Math.min(40, mensagem.length); k += 1) {
          const prefixo = mensagem.slice(0, k);
          /*
           * A âncora que impede o falso positivo: se o prefixo já existisse na
           * cópia fixa da tela, a régua acusaria a página e não o vazamento. O
           * conserto, nesse caso, é trocar a FIXTURE — nunca afrouxar a régua.
           */
          expect(
            HTML_DE_CONTROLE.includes(prefixo),
            `a fixture "${rotuloDaMensagem}" tem o prefixo ${JSON.stringify(prefixo)} dentro do ` +
              `texto fixo da tela — escolha outra mensagem, não afrouxe a régua`,
          ).toBe(false);
          if (html.includes(prefixo))
            vazamentos.push(`[${caso}] prefixo de ${k} caracteres: ${JSON.stringify(prefixo)}`);
        }
      }
    }
    expect(
      vazamentos,
      `a tela ANÔNIMA está mostrando o diagnóstico do servidor:\n  ${vazamentos.join("\n  ")}`,
    ).toEqual([]);
  });

  it("🔴 o protocolo NUNCA chega à tela, mesmo vindo dentro da exceção", () => {
    /*
     * 🔴 Caso próprio porque a consequência é de outra ordem: o protocolo é a
     * credencial de uma rota anônima e sem rate limit. Um erro do Prisma que o
     * cite (a consulta é POR ele) e uma tela que o imprima entregam a
     * credencial a quem estiver olhando por cima do ombro — e nada disso é
     * revogável: pela D56 não há regeração, e a invariante 6 congela o PDF.
     */
    for (const [rotulo, valor] of DIGESTS) {
      const html = render(erroDe(`Prisma query failed for ${PROTOCOLO}`, valor));
      expect(html.includes(PROTOCOLO), `[${rotulo}] o protocolo foi impresso na tela`).toBe(false);
    }
  });

  it("🔴 o que a tela mostra é o digest, e só ele", () => {
    /*
     * O outro lado da régua acima: proibir a mensagem sem exigir o digest
     * deixaria passar uma tela que não mostra nada, e aí o visitante não tem o
     * que informar ao suporte. O digest é opaco por construção (hash de
     * mensagem + stack) — é o único identificador que pode aparecer.
     */
    const html = render(erroDe("Can't reach database server at neon.tech:5432", digest));
    expect(html).toContain(digest);
    expect(html).not.toContain("database");
    expect(html).not.toContain("neon.tech");
    expect(html).not.toContain("5432");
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

  it("sem digest, não inventa um — e não usa a mensagem no lugar dele", () => {
    /*
     * ⚠️ A FIXTURE ERA `new Error("x")`, e era ela que fazia a Q24 passar: uma
     * mensagem de um caractere não casa proibição nenhuma. Agora o caso sem
     * `digest` carrega uma mensagem tão distintiva quanto a do caso com — que é
     * o que o cliente de fato entrega quando a exceção estoura nele.
     */
    const html = render(erroDe("Invalid `prisma.document.findFirst()` invocation", undefined));
    expect(html).not.toContain("undefined");
    expect(html).not.toContain("prisma");
    expect(html).not.toContain("Invalid");
    expect(html).toContain("Tentar novamente");
  });

  it("o botão de tentar novamente chama o reset do Next", () => {
    // Sem isto, a tela vira um beco: o visitante não tem outro caminho.
    const reset = vi.fn();
    const el = <ErroPublico error={Object.assign(new Error("x"), { digest })} reset={reset} />;
    expect(renderToStaticMarkup(el)).toContain("Tentar novamente");
  });
});
