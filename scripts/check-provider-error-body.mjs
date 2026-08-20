#!/usr/bin/env node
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
 *  2. **Só olha `await res.text()` e `await res.json()`.** Um `res.body`
 *     consumido por stream, ou um SDK que já entrega o corpo parseado no objeto
 *     de erro (foi o caso do `@anthropic-ai/sdk`), não casa nada.
 *  3. **Não sabe o que é PHI.** Ela reprova a FORMA. Um adapter cujo provedor
 *     nunca ecoa payload é reprovado igual, e a saída é a lista de exceções
 *     abaixo — com o motivo escrito, nunca um silêncio.
 *  4. **Escopo fixo.** Varre `packages/core/src/adapters/`. Adapter que nascer
 *     fora dessa pasta não é visto.
 *
 * O que ela pega, e é o que justifica existir: a forma COPIADA. Todos os cinco
 * sites da B373 eram o mesmo trecho colado, e o sexto seria também.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const PASTA = "packages/core/src/adapters";

/** Interpolação do corpo lido direto no argumento de um `throw new XError(...)`. */
const PADROES = [
  {
    nome: "corpo interpolado na mensagem do erro",
    // `${detail}` / `${await res.text()}` / `${body.slice(...)}` dentro de um throw
    re: /throw new \w*Error\(\s*`[^`]*\$\{[^}]*\b(detail|body|corpo|texto|raw|payload|await res\.(text|json)\(\))\b[^}]*\}/,
  },
  {
    nome: "corpo lido e lançado na mesma expressão",
    re: /throw new \w*Error\([^)]*await res\.(text|json)\(\)/,
  },
];

/**
 * Exceções, com o MOTIVO. Lista vazia é o estado saudável — cada linha aqui é
 * uma dívida com nome.
 */
const EXCECOES = new Map([
  // (nenhuma hoje: os cinco sites da B373 foram fechados ou removidos do escopo)
]);

let achados = 0;
const arquivos = readdirSync(PASTA).filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts"));

for (const arquivo of arquivos) {
  if (EXCECOES.has(arquivo)) continue;
  const caminho = join(PASTA, arquivo);
  const linhas = readFileSync(caminho, "utf8").split("\n");

  linhas.forEach((linha, i) => {
    for (const { nome, re } of PADROES) {
      if (re.test(linha)) {
        achados += 1;
        console.error(`\n🔴 ${caminho}:${i + 1} — ${nome}`);
        console.error(`   ${linha.trim().slice(0, 120)}`);
      }
    }
  });
}

if (achados > 0) {
  console.error(`
─────────────────────────────────────────────────────────────────────
${achados} ocorrência(s) do padrão da B373.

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

console.log(`✓ check-provider-error-body: ${arquivos.length} adapter(s) sem o padrão da B373`);
