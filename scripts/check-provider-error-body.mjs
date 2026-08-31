/*
 * ⛔ NÃO REPONHA O `#!/usr/bin/env node` NO TOPO DESTE ARQUIVO.
 *
 * Ele saiu em 20/08/2026, ao dar teste próprio a esta trava (B390), e a razão é
 * medida, não estética: o repositório normaliza para **CRLF** no Windows
 * (`autocrlf`), e um `.mjs` com **shebang + CRLF** quebra no transform do Vite
 * com `SyntaxError: Invalid or unexpected token` no instante em que um teste o
 * IMPORTA. O `node` puro engole numa boa — foi por isso que passou despercebido:
 * `node scripts/check-provider-error-body.mjs` seguia verde enquanto
 * `packages/core` ficava vermelho.
 *
 * ⚠️ E o shebang já estava QUEBRADO de qualquer forma: `#!/usr/bin/env node\r`
 * é *bad interpreter* em POSIX. Ele não era executabilidade, era enfeite com
 * custo.
 *
 * Ninguém chama este arquivo por caminho: o `lint` da raiz e o CI chamam
 * `node scripts/check-provider-error-body.mjs`. Sem shebang funciona igual, em
 * qualquer final de linha, importado ou executado.
 */
/**
 * check-provider-error-body — o corpo do erro do provedor não entra na exceção.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * O QUE ELA IMPEDE
 *
 * A B373: cinco adapters embutiam o corpo da resposta HTTP do provedor na
 * mensagem (ou no `cause`) da exceção que lançavam. A API do Google ECOA o
 * payload em 400 de schema, e o payload do `gemini-llm` é ditado clínico. Essa
 * mensagem ia parar em `ProntuarioDraft.errorMessage` e em
 * `ImportedRecord.extractionError` — dois campos do lado METADADO da fronteira
 * de autorização clínica, servidos a quem NÃO pode ler conteúdo, e publicados
 * no SSE.
 *
 * Os testes por adapter travam os que existem hoje. Esta varredura existe para
 * o adapter que ainda não foi escrito.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ A UNIDADE DE VARREDURA É O **BLOCO**, NÃO A LINHA FÍSICA (B390)
 *
 * Até 20/08/2026 esta trava fazia `split("\n")` e testava a regex **linha a
 * linha**. Consequência medida por execução, com seis variantes plantadas em
 * `gemini-llm.ts`: o MESMO código, com o MESMO comportamento e a MESMA AST,
 * recebia veredito OPOSTO conforme onde o Prettier tivesse posto a quebra de
 * linha. Uma linha → reprovava; três linhas → `exit 0`.
 *
 * Isso não é rigor com folga: `gemini-llm.ts:363` — o site que o parágrafo
 * acima nomeia como razão de existir desta trava — JÁ é um `throw` multilinha.
 * Bastava acrescentar `${await res.text()}` ao template que já está lá.
 * Inventário do dia: **16 `throw` multilinha em 9 adapters** fora do alcance.
 *
 * `blocosDeThrow()` extrai cada `throw new *Error(...)` como bloco balanceado
 * (respeitando aspas, template literals, interpolação e escape), achata os
 * espaços em UMA LINHA LÓGICA, e só então aplica as regexes. Por isso os
 * padrões abaixo NÃO têm mais a âncora `throw new \w*Error\(`: o bloco já é o
 * throw.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ OS FUROS DESTA TRAVA — declarados porque o AGENTS.md exige, e porque quem
 * confia numa trava sem saber o que ela NÃO pega está pior do que sem ela.
 *
 * Nesta base, trava por varredura de texto cobre **GRAFIA**, não
 * **COMPORTAMENTO**. O `check-fuso.mjs` é o precedente, com os furos dele
 * declarados. Os desta:
 *
 *  1. **Indireção derrota.** `const corpo = await lerCorpo(res)` seguido de
 *     `throw new X(corpo)` passa liso: a leitura e o `throw` estão em linhas e
 *     funções diferentes, e não há análise de fluxo aqui. Foi EXATAMENTE assim
 *     que o `bry-signature.ts` escondeu o defeito por trás de um `safeText()`.
 *     ⚠️ O padrão nº 3 (`cause`) fechou o CASO CONCRETO dele casando o NOME
 *     `safeText`, mas casar nome não é análise de fluxo: um auxiliar chamado
 *     `ler` escapa igual.
 *  2. **Só olha `await res.text()` e `await res.json()`.** Um `res.body`
 *     consumido por stream, ou um SDK que já entrega o corpo parseado no objeto
 *     de erro (foi o caso do `@anthropic-ai/sdk`), não casa nada.
 *  3. **Não sabe o que é PHI.** Ela reprova a FORMA. Um adapter cujo provedor
 *     nunca ecoa payload é reprovado igual, e a saída é a lista de exceções
 *     abaixo — com o motivo escrito, nunca um silêncio. As exceções são
 *     IMPRESSAS a cada execução, justamente para não virarem silêncio.
 *  4. **Escopo fixo.** Varre `packages/core/src/adapters/`. Adapter que nascer
 *     fora dessa pasta não é visto.
 *  5. **A unidade é o bloco do `throw`** (acrescentado com a correção da B390).
 *     Corpo que atravessa por chamada de função em OUTRA linha continua
 *     invisível — é o furo nº 1 visto pelo lado da unidade de varredura. E o
 *     extrator é um parser de chaves, não um parser de JavaScript: comentário
 *     com parêntese desbalanceado dentro do bloco, ou `}` de objeto literal
 *     dentro de uma interpolação, podem encurtar o bloco.
 *
 * O que ela pega, e é o que justifica existir: a forma COPIADA. Todos os cinco
 * sites da B373 eram o mesmo trecho colado, e o sexto seria também.
 *
 * ⚠️ **ESTA TRAVA TEM TESTE DELA MESMA** desde a correção da B390 —
 * `packages/core/src/adapters/check-provider-error-body.test.ts`. Foi a
 * AUSÊNCIA dele que deixou o furo da linha física sobreviver a duas rodadas do
 * gate `verificar-seguranca`. Mexeu aqui, roda lá.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

export const PASTA = "packages/core/src/adapters";

/**
 * Os padrões, aplicados ao BLOCO achatado de um `throw new *Error(...)`.
 * Sem âncora de `throw`: quem entrega o texto já garantiu que é um throw.
 */
export const PADROES = [
  {
    nome: "corpo interpolado na mensagem do erro",
    // `${detail}` / `${await res.text()}` / `${body.slice(...)}`
    re: /`[^`]*\$\{[^}]*\b(detail|body|corpo|texto|raw|payload|await res\.(text|json)\(\))\b[^}]*\}/,
  },
  {
    nome: "corpo lido e lançado na mesma expressão",
    re: /await res\.(text|json)\(\)/,
  },
  {
    /*
     * A SEGUNDA PORTA, e a mais fácil de esquecer: o Sentry SERIALIZA a cadeia
     * de `cause`. Tirar o corpo da string e pendurá-lo aqui reabre a mesma
     * porta por dentro. `cause` com erro LOCAL (`{ cause: error }`) é a forma
     * CERTA e não casa — o que casa é nome que denuncia corpo de provedor.
     *
     * ⚠️ É o mais fraco dos três: casa por NOME. Vale porque cobre a forma que
     * esta base realmente usa (`safeText`), não porque é completo — ver o furo
     * nº 1.
     */
    nome: "corpo do provedor pendurado no `cause`",
    re: /\bcause\s*:\s*[^,}]*(\bsafeText\b|\blerCorpo\b|\breadBody\b|\bbody\b|\bcorpo\b|\btexto\b|\braw\b|\bpayload\b|\bdetail\b|res\.text\(\)|res\.json\(\))/,
  },
];

/**
 * Exceções, com o MOTIVO. Lista vazia é o estado saudável — cada linha aqui é
 * uma dívida com nome, impressa a cada execução.
 */
export const EXCECOES = new Map([
  /* VAZIA — e este é o estado saudável.
     A única entrada que existiu (`bry-signature.ts`, B373/B374: 4 sites
     passando 500 chars do corpo do provedor no `cause`) saiu em 24/08/2026,
     junto com o arquivo, no sprint 1 da SPEC-ICP-CERTILLION. Ela dizia
     "a exceção MORRE junto com o arquivo", e foi o que aconteceu: o defeito
     não foi consertado aqui, o adapter deixou de existir (D50).
     ⚠️ Não confundir com "a trava melhorou" — os furos declarados no topo
     continuam todos de pé, inclusive a indireção que escondeu aquele caso. */
]);

/**
 * Extrai cada `throw new *Error(...)` como BLOCO balanceado, respeitando
 * aspas, template literals, interpolação e escape.
 *
 * Devolve `{ linha, texto }`, com `texto` já achatado em UMA LINHA LÓGICA —
 * que é exatamente o que faz A e B (o mesmo código, quebrado diferente) terem
 * o mesmo veredito.
 */
export function blocosDeThrow(src) {
  const out = [];
  const re = /throw new \w*Error\(/g;
  let m;
  while ((m = re.exec(src)) !== null) {
    const inicio = m.index;
    let i = re.lastIndex;
    let depth = 1;
    let modo = null;
    let cru = 0;
    while (i < src.length && depth > 0) {
      const c = src[i];
      if (c === "\\") {
        i += 2;
        continue;
      }
      if (modo) {
        if (c === modo && !(modo === "`" && cru > 0)) modo = null;
        else if (modo === "`" && c === "$" && src[i + 1] === "{") {
          cru += 1;
          i += 2;
          continue;
        } else if (modo === "`" && cru > 0 && c === "}") cru -= 1;
        i += 1;
        continue;
      }
      if (c === "'" || c === '"' || c === "`") {
        modo = c;
        i += 1;
        continue;
      }
      if (c === "(") depth += 1;
      else if (c === ")") depth -= 1;
      i += 1;
    }
    out.push({
      linha: src.slice(0, inicio).split("\n").length,
      texto: src.slice(inicio, i).replace(/\s+/g, " "),
    });
  }
  return out;
}

/**
 * Varre UM fonte e devolve os achados. Puro: não lê disco, não imprime, não
 * sai do processo — é esta função que o teste da trava exercita.
 */
export function varrerFonte(src) {
  const achados = [];
  for (const bloco of blocosDeThrow(src)) {
    for (const { nome, re } of PADROES) {
      if (re.test(bloco.texto)) {
        achados.push({ linha: bloco.linha, nome, trecho: bloco.texto.slice(0, 160) });
      }
    }
  }
  return achados;
}

/** Varre a pasta inteira, pulando as exceções declaradas. */
export function varrerPasta(pasta = PASTA) {
  const arquivos = readdirSync(pasta).filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts"));
  const achados = [];
  for (const arquivo of arquivos) {
    if (EXCECOES.has(arquivo)) continue;
    const caminho = join(pasta, arquivo);
    for (const a of varrerFonte(readFileSync(caminho, "utf8"))) {
      achados.push({ ...a, arquivo, caminho });
    }
  }
  return { arquivos, achados };
}

function main() {
  const { arquivos, achados } = varrerPasta();

  for (const a of achados) {
    console.error(`\n🔴 ${a.caminho}:${a.linha} — ${a.nome}`);
    console.error(`   ${a.trecho}`);
  }

  if (achados.length > 0) {
    console.error(`
─────────────────────────────────────────────────────────────────────
${achados.length} ocorrência(s) do padrão da B373.

O corpo da resposta do provedor NÃO entra na exceção — nem na mensagem,
nem no \`cause\` (o Sentry serializa a cadeia de \`cause\`). Deixe o status
HTTP, que é o que diz onde olhar:

    throw new LLMError(\`Gemini HTTP \${res.status}.\`);

Se o corpo for mesmo necessário para depurar, ele vai para log
estruturado com campo dedicado, que o \`scrubContext\` trata por
allowlist — nunca para uma string que atravessa a fronteira de
autorização clínica.

⚠️ Esta trava pega GRAFIA, não COMPORTAMENTO. Os furos dela estão
declarados no topo deste arquivo: indireção por função auxiliar passa
liso, e foi assim que o \`bry-signature.ts\` escondeu o mesmo defeito.
─────────────────────────────────────────────────────────────────────`);
    process.exit(1);
  }

  const varridos = arquivos.length - EXCECOES.size;
  console.log(`✓ check-provider-error-body: ${varridos} adapter(s) sem o padrão da B373`);

  // A exceção é dívida, e dívida em silêncio some. Imprime SEMPRE.
  for (const [arquivo, motivo] of EXCECOES) {
    console.log(`⚠️  exceção declarada: ${arquivo}\n    ${motivo}`);
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) main();
