import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  KNOWN_PSC_PROVIDERS,
  LOCAL_CERTIFICATE_PSC,
  PscProviderSchema,
  SIGNATURE_PROFILE_BY_KIND,
  SIGNATURE_SESSION_OPTIONS,
  SignatureCredentialSchema,
  SignatureProfileSchema,
  pscLabel,
  situacaoDaVerificacao,
} from "./signature";

/**
 * Contratos da assinatura ICP-Brasil.
 *
 * ☠️ ESTE ARQUIVO NASCEU DE UM ERRO MEU, e é o SEGUNDO da mesma família neste
 * sprint. O `AC-1.3.6` foi escrito por mim, marcado como **provado** na SPEC —
 * e não tinha teste nenhum. O primeiro foi o `AC-1.3.4`, derrubado pelo sensor
 * de discriminação. Este foi derrubado pelo `spec_audit`, cruzando criteria
 * contra tags de teste.
 *
 * ⚠️ A lição não é "escreva mais testes": é que **"eu li o código e está
 * certo" não é uma prova**, e eu registrei duas vezes como se fosse.
 */

/* ── AC-3.3.5 — a situação que a rota ANÔNIMA anuncia ────────────────── */

describe("situacaoDaVerificacao — só o adapter de produção vale", () => {
  /**
   * ☠️ ACHADO M21 DO GATE `testar-sistema:discriminacao`, faixa 5 🟡, sobrevivente
   * das DUAS rodadas: *"a trava do AC-3.3.5 enumera três valores (`certillion`,
   * `mock`, `null`). Um adapter `certillion-sandbox` passaria por válido. Falta o
   * contra-caso do valor desconhecido."*
   *
   * ⚠️ E ELA MORAVA NO LUGAR ERRADO. Os quatro casos do AC-3.3.5 vivem em
   * `apps/web/test/verificacao-rota-publica.test.tsx`, que monta a PÁGINA — mas
   * quem decide é esta função, e ela não tinha teste NENHUM. A regra permanente
   * do `AGENTS.md` diz que a trava vai onde a decisão é tomada; a página é
   * consumidora. Os casos da página continuam valendo (é lá que se prova que o
   * veredito chega à tela), e estes provam a decisão.
   *
   * 🔴 O QUE ESTÁ EM JOGO: quem lê o veredito está decidindo se dispensa um
   * remédio. O lado seguro do erro é dizer "sem validade" sobre um documento
   * válido — nunca o contrário. Por isso a comparação é POSITIVA e a régua
   * abaixo é sobre TUDO que não for o valor de produção, não sobre uma lista de
   * valores ruins conhecidos (que envelhece a cada fornecedor novo).
   */
  const ADAPTER_DE_PRODUCAO = "certillion";

  it("🔴 assinado pelo adapter de produção é o ÚNICO caminho para `valido` @spec:AC-3.3.5", () => {
    expect(
      situacaoDaVerificacao({ signatureStatus: "ASSINADO", signatureAdapter: ADAPTER_DE_PRODUCAO }),
    ).toBe("valido");
  });

  it("🔴 assinado por QUALQUER outro adapter não é anunciado como válido @spec:AC-3.3.5", () => {
    /*
     * ☠️ CADA LINHA MATA UMA FORMA DIFERENTE DE AFROUXAR A COMPARAÇÃO, e as do
     * meio são as que o gate usou: `includes` morre em `certillion-sandbox` e em
     * `x-certillion`; comparar sem caixa morre em `Certillion` e `CERTILLION`;
     * comparar depois de `trim()` morre no espaçado. Nenhuma é hipótese — a M21
     * trocou `=== "certillion"` por `?.includes("certillion")` e os 61 casos do
     * AC-3.3.5 ficaram verdes.
     *
     * ⚠️ Um `it` com laço dentro, e não um `it.each`: `check-spec-tags.mjs` só
     * enxerga a tag `@spec:` num título literal de `it(`.
     */
    const OUTROS: [string, string | null][] = [
      ["o mock do beta", "mock"],
      ["nulo — o acervo anterior à migration do sprint 2 (D63)", null],
      ["sandbox do MESMO fornecedor", "certillion-sandbox"],
      ["prefixado", "x-certillion"],
      ["outra caixa", "Certillion"],
      ["caixa alta", "CERTILLION"],
      ["com espaço em volta", " certillion "],
      ["o fornecedor anterior (D50)", "bry"],
      ["vazio", ""],
      ["fornecedor que ainda não existe", "psc-novo-2027"],
    ];
    for (const [rotulo, adapter] of OUTROS) {
      expect(
        situacaoDaVerificacao({ signatureStatus: "ASSINADO", signatureAdapter: adapter }),
        `adapter ${JSON.stringify(adapter)} (${rotulo}) foi anunciado como assinatura válida`,
      ).toBe("sem-validade");
    }
  });

  it("🔴 sem assinatura, o adapter não importa — nem o de produção @spec:AC-3.3.5", () => {
    /*
     * A ordem das duas perguntas é o que impede um documento NÃO assinado com
     * `signatureAdapter` preenchido (o que acontece quando uma assinatura falha
     * no meio) de ser anunciado como válido.
     */
    for (const status of ["NAO_ASSINADO", "EM_ANDAMENTO", "FALHOU", "REVOGADA", ""]) {
      expect(
        situacaoDaVerificacao({ signatureStatus: status, signatureAdapter: ADAPTER_DE_PRODUCAO }),
        `status "${status}" com adapter de produção`,
      ).toBe("sem-assinatura");
    }
  });
});

describe("pscLabel — o enum aberto não pode virar `undefined` na tela", () => {
  it("PSC conhecido tem rótulo humano @spec:AC-1.3.6", () => {
    expect(pscLabel("VIDAAS")).toBe("VIDaaS (Valid)");
    expect(pscLabel(LOCAL_CERTIFICATE_PSC)).toBe("Certificado no seu computador");
  });

  it("🔴 PSC DESCONHECIDO nunca devolve `undefined` @spec:AC-1.3.6", () => {
    /*
     * O caso inteiro. `PscProviderSchema` deixou de ser enum fechado porque a
     * lista verdadeira vem de `/psc-info` e cresce sem alteração de código —
     * o próprio OpenAPI do fornecedor lista cinco no enum e sete no exemplo.
     *
     * Um `Record<PscProvider, string>` indexado por `string` devolveria
     * `undefined` **sem erro de tipo**, e o rótulo faltante apareceria na
     * mensagem que o médico lê: "seu certificado no undefined está sem
     * crédito". É por isso que `pscLabel` é FUNÇÃO e não mapa.
     */
    const resultado = pscLabel("PSC_QUE_AINDA_NAO_EXISTE");
    expect(resultado).toBe("seu provedor de certificado");
    expect(resultado).not.toContain("undefined");
  });

  it("o rótulo do /psc-info tem precedência sobre o texto genérico @spec:AC-1.3.6", () => {
    /* A ordem importa: conhecido > o que a API mandou > genérico. */
    expect(pscLabel("PSC_NOVO", "PSC Novo (Fulano)")).toBe("PSC Novo (Fulano)");
    // Mas o conhecido continua ganhando do que a API mandar.
    expect(pscLabel("VIDAAS", "outro nome qualquer")).toBe("VIDaaS (Valid)");
  });

  it("`null` vindo da API cai no genérico, não vira o texto 'null' @spec:AC-1.3.6", () => {
    expect(pscLabel("PSC_NOVO", null)).toBe("seu provedor de certificado");
  });

  it("🔴 chave de PROTÓTIPO devolve string, não função @spec:AC-1.3.6", () => {
    /*
     * ☠️ ACHADO DO `evaluator`. Indexar objeto literal por string vinda de fora
     * alcança a cadeia de protótipo: `pscLabel("toString")` devolvia uma
     * FUNÇÃO, e o `: string` da assinatura era mentira para essas entradas.
     *
     * Hoje é inalcançável — só chamamos sobre `KNOWN_PSC_PROVIDERS`, e o schema
     * barra essas chaves. ⛔ Vira alcançável na feature 2.2, quando a lista vem
     * do `/psc-info`, que é resposta de TERCEIRO. Este caso existe para que a
     * 2.2 não precise descobrir isso em produção.
     */
    for (const chave of ["toString", "__proto__", "constructor", "valueOf", "hasOwnProperty"]) {
      const r = pscLabel(chave);
      expect(typeof r, chave).toBe("string");
      expect(r, chave).toBe("seu provedor de certificado");
    }
  });

  it("e o schema barra essas chaves hoje — as duas defesas, não uma @spec:AC-1.3.6", () => {
    /* Metade da razão de o caso acima ser 'latente' é esta. Se o schema parar
       de barrar, o caso acima passa a ser a única defesa — e continua de pé. */
    for (const chave of ["toString", "__proto__", "constructor"]) {
      expect(PscProviderSchema.safeParse(chave).success, chave).toBe(false);
    }
  });
});

describe("o schema do PSC aceita provedor novo e recusa lixo", () => {
  it("aceita identificador que ainda não existe na lista conhecida", () => {
    expect(PscProviderSchema.safeParse("PSC_DO_FUTURO").success).toBe(true);
  });

  it("recusa minúscula, espaço e vazio — é identificador, não texto livre", () => {
    for (const ruim of ["vidaas", "PSC NOVO", "", "psc-novo"]) {
      expect(PscProviderSchema.safeParse(ruim).success, ruim).toBe(false);
    }
  });

  it("todos os provedores da lista de emergência passam no próprio schema", () => {
    /* Sem este caso, a lista de fallback poderia conter um valor que o schema
       recusa — e a tela de conectar certificado quebraria justamente quando o
       `/psc-info` estivesse fora do ar, que é quando ela é usada. */
    for (const p of KNOWN_PSC_PROVIDERS) {
      expect(PscProviderSchema.safeParse(p).success, p).toBe(true);
    }
  });
});

describe("o mapa de perfil cobre TODOS os artefatos assináveis", () => {
  it("os quatro estão no mapa, e PRONTUARIO é um deles @spec:AC-1.3.6", () => {
    /*
     * `PRONTUARIO` **não** é membro de `DocumentKind` (o enum tem só RECEITA,
     * ATESTADO e PEDIDO_EXAME). Se a chave do mapa fosse só `DocumentKind`, o
     * prontuário ficaria de fora e o perfil dele viria `undefined` na hora de
     * montar o corpo do `/signature`.
     */
    expect(Object.keys(SIGNATURE_PROFILE_BY_KIND).sort()).toEqual(
      ["ATESTADO", "PEDIDO_EXAME", "PRONTUARIO", "RECEITA"],
    );
  });

  it("na v1 todos são AD_RB (D51), e o valor é do enum da API", () => {
    for (const [kind, perfil] of Object.entries(SIGNATURE_PROFILE_BY_KIND)) {
      expect(perfil, kind).toBe("AD_RB");
      expect(SignatureProfileSchema.safeParse(perfil).success, kind).toBe(true);
    }
  });

  it("o enum de perfil é o da API, não o antigo ADRB/ADRT", () => {
    /* A forma antiga vinha moldada na BRy. O esperado sai do
       `SignaturePolicy` do `certillion-openapi.yaml`, não de lembrança. */
    expect(SignatureProfileSchema.options).toEqual([
      "AD_RB",
      "AD_RT",
      "AD_RV",
      "AD_RC",
      "AD_RA",
    ]);
    expect(SignatureProfileSchema.safeParse("ADRB").success).toBe(false);
  });
});

describe("a credencial de sessão", () => {
  it("exige accessToken e expiresAt; os outros dois são opcionais", () => {
    const ok = SignatureCredentialSchema.safeParse({
      accessToken: "tok",
      expiresAt: new Date().toISOString(),
    });
    expect(ok.success).toBe(true);
    expect(ok.success && ok.data.subjectName).toBeNull();
    expect(SignatureCredentialSchema.safeParse({ expiresAt: new Date() }).success).toBe(false);
    expect(SignatureCredentialSchema.safeParse({ accessToken: "" }).success).toBe(false);
  });

  it("as três durações de sessão são 1 h, 4 h e 12 h", () => {
    expect(SIGNATURE_SESSION_OPTIONS).toEqual([3600, 14400, 43200]);
  });
});

describe("🔒 o port e os contratos são NEUTROS de fornecedor", () => {
  /*
   * O `AC-1.3.5` diz "nenhum SÍMBOLO com nome de fornecedor". Símbolo — não
   * comentário, não valor de protocolo.
   *
   * ☠️ A primeira versão desta trava casava o arquivo inteiro e REPROVOU, com
   * razão do ponto de vista dela e errada do ponto de vista do critério: os
   * docblocks explicam o fluxo do fornecedor (é o assunto do módulo), e
   * `LOCAL_CERTIFICATE_PSC = "CERTILLION_SIGNER"` é um identificador que a API
   * define — não um nome que nós escolhemos. Uma trava que obrigasse a apagar
   * essas duas coisas tornaria o código pior para satisfazer a si mesma.
   *
   * Então ela mede o que o critério mede: o código **sem** comentários e
   * **sem** literais de string.
   *
   * ⚠️ O limite, declarado: ela casa GRAFIA de nome de EMPRESA. Um símbolo
   * chamado `uuidCert` (que era a forma da BRy) passa liso — a neutralidade
   * conceitual não é verificável por regex, e prometer isso seria mentira.
   */
  const aqui = dirname(fileURLToPath(import.meta.url));
  const RAIZ = resolve(aqui, "../../..");

  const ARQUIVOS = [
    "packages/core/src/ports/signature.ts",
    "packages/contracts/src/signature.ts",
  ];

  /*
   * ☠️ SEM `\b` NO FIM, E ISSO É O PONTO. A primeira versão era `/\bbry\b/i` —
   * e ela **não casava `BrySignatureOptions`**, que é literalmente o símbolo
   * que a D50 mandou remover: `\b` exige fronteira de palavra, e depois de
   * "Bry" vem "S", que é caractere de palavra. A trava não veria o que foi
   * escrita para ver.
   *
   * Quem descobriu foi o caso meta lá embaixo, plantando o símbolo de
   * propósito. É a quarta ocorrência da família guard-que-não-vê-o-que-foi-
   * feito-para-ver nesta base (B37 → B375 → B390 → esta), e a única barata,
   * porque morreu no minuto em que nasceu.
   */
  const NOMES_DE_FORNECEDOR = [/\bbry/i, /certillion/i, /\be-?sec/i];

  /** Tira comentários de bloco, de linha e literais de string/template. */
  function apenasCodigo(fonte: string): string {
    return fonte
      .replace(/\/\*[\s\S]*?\*\//g, " ")
      .replace(/\/\/[^\n]*/g, " ")
      .replace(/"(?:[^"\\]|\\.)*"/g, '""')
      .replace(/'(?:[^'\\]|\\.)*'/g, "''")
      .replace(/`(?:[^`\\]|\\.)*`/g, "``");
  }

  for (const rel of ARQUIVOS) {
    it(`${rel} não tem SÍMBOLO com nome de fornecedor @spec:AC-1.3.5`, () => {
      const codigo = apenasCodigo(readFileSync(resolve(RAIZ, rel), "utf8"));
      for (const rx of NOMES_DE_FORNECEDOR) {
        expect(codigo, `${rel} casa ${rx}`).not.toMatch(rx);
      }
    });
  }

  it("a trava enxerga os arquivos, e o filtro não comeu o código todo", () => {
    /*
     * O modo de falha mais caro deste tipo de trava: caminho errado, leitura
     * vazia, verde por nada. Pior ainda aqui, porque `apenasCodigo` PODERIA
     * apagar tudo se a regex de bloco casasse demais — e aí ela nunca mais
     * reprovaria. Os dois números medem as duas coisas.
     */
    for (const rel of ARQUIVOS) {
      const bruto = readFileSync(resolve(RAIZ, rel), "utf8");
      expect(bruto.length, rel).toBeGreaterThan(500);
      const codigo = apenasCodigo(bruto);
      expect(codigo.length, `${rel} depois do filtro`).toBeGreaterThan(300);
      // E o filtro preservou o que interessa: os símbolos exportados.
      expect(codigo).toMatch(/export/);
    }
  });

  it("🔒 e a trava REPROVA de verdade quando o símbolo aparece", () => {
    /*
     * Sem este caso, `apenasCodigo` poderia estar apagando o arquivo inteiro e
     * os dois casos acima passariam por ausência. Aqui a entrada é conhecida e
     * o veredito tem de ser vermelho.
     */
    const sabotado = apenasCodigo(
      'export interface BrySignatureOptions { url: string }\n/* certillion só no comentário */',
    );
    /* Usa as MESMAS regexes da trava, não uma cópia — senão este caso provaria
       um padrão que a trava não usa, que é a armadilha que ele existe para
       fechar. Foi assim que o `\b` do fim apareceu. */
    expect(NOMES_DE_FORNECEDOR.some((rx) => rx.test(sabotado))).toBe(true);
    // E o comentário, que é legítimo, sumiu no filtro.
    expect(sabotado).not.toMatch(/certillion/i);
  });
});
