#!/usr/bin/env node
/**
 * GUARD DE CÓDIGO DESLIGADO EM SILÊNCIO.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * O QUE ACONTECEU (por isso este arquivo existe)
 *
 * O sprint 4 (cupons do painel) deixou na árvore de trabalho, em
 * `packages/contracts/src/coupon.ts`, um:
 *
 *     if (false && percentual != null && valor != null) { … }
 *
 * — resíduo de um teste de mutação. Aquele `false &&` desligava a regra
 * "percentual XOR valor", que é um dos dois acceptance criteria centrais do
 * sprint. Não foi commitado porque ALGUÉM OLHOU o diff.
 *
 * Se tivesse passado, a validação estaria morta em produção **com a suíte
 * verde**. Esse é o ponto inteiro deste guard: teste de regra desligada PASSA.
 * É uma classe de defeito que os testes não podem pegar, por construção — o
 * mesmo vale para um `.only` que reduz o arquivo a um caso, um `.skip` que
 * apaga o caso que incomodava e um `@ts-nocheck` que apaga o type-check.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * O QUE ELE COBRA
 *
 *   · `if (false`, `&& false`, `|| true` — curto-circuito que congela uma
 *     condição. Em TS/JS não existe motivo legítimo: se a intenção é desligar
 *     por ambiente, isso é flag de env validada no schema, não literal.
 *   · `.only(` / `.skip(` (inclusive `describe.only`, `it.only`, `test.only`,
 *     `.only.each(`, `.skip.each(`) e `xit(` / `xtest(` / `xdescribe(`.
 *     EM ARQUIVO DE TESTE TAMBÉM BARRA — e é justamente lá que dói: teste
 *     ligado só na máquina de quem escreveu é a mesma classe de problema, e o
 *     CI reporta "verde" sobre uma suíte que rodou um caso.
 *   · `@ts-nocheck` — desliga o compilador no arquivo inteiro. `pnpm
 *     check-types` continua verde e não checou nada ali.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * O QUE ELE **NÃO** COBRE (leia antes de confiar demais)
 *
 *   · REGRA APAGADA. Ele acha código desligado no lugar, não código removido.
 *     Quem deletar o `.refine()` inteiro passa por aqui — contra isso o que
 *     vale é review de diff e teste, não análise estática.
 *   · `@ts-expect-error`, `@ts-ignore`, `eslint-disable`, `test.todo` e
 *     asserção comentada. São ruidosos demais para reprovar build (o
 *     `@ts-expect-error` tem uso legítimo e o ESLint já governa o resto).
 *   · O interior de `${…}` em template literal — a neutralização apaga o
 *     template inteiro (ver abaixo). Mesmo compromisso já aceito nos outros
 *     guards da casa.
 *   · Roda no `lint`, NÃO no `build`.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * FALSO POSITIVO É O RISCO REAL AQUI, NÃO O FALSO NEGATIVO
 *
 * Guard barulhento é guard que alguém desliga — e aí ele não protege nada.
 * O caso concreto que derrubaria a confiança logo no primeiro dia é SQL:
 * `current_setting('app.current_tenant', true)` e afins vivem dentro de
 * template literal de `$queryRaw`/`$executeRaw`, onde `||` é CONCATENAÇÃO e
 * `true` é argumento — não é JS, e não pode reprovar ninguém.
 *
 * A defesa é neutralizar strings, templates e comentários antes de casar os
 * padrões de CÓDIGO. Isso já estava resolvido no repo, então este arquivo
 * **não escreve um neutralizador próprio**: importa `neutralizar` de
 * `clinical-access-rules.mjs`, que já o exporta como API pública e tem teste
 * (`apps/web/test/clinical-access-guard.test.ts`). Ele preserva a CONTAGEM DE
 * LINHAS — sem isso o número da linha no erro sai errado, o que é pior que não
 * avisar, porque queima a ferramenta.
 *
 * (Sim, o nome do módulo de origem é clínico e o uso aqui é genérico. Há hoje
 * TRÊS cópias deste neutralizador no repo — aqui, em `check-admin-access.mjs`
 * e em `check-grants-vs-code.mjs`. Consolidar as três é um trabalho próprio,
 * que mexeria em dois guards de invariante; importar de quem já exporta é o
 * caminho que não cria a quarta cópia nem toca em guard alheio.)
 *
 * `@ts-nocheck` é a exceção deliberada: ele VIVE em comentário, então é
 * procurado na fonte BRUTA. Para não acusar prosa ("não use @ts-nocheck
 * aqui"), o padrão exige que só haja espaço entre o abridor do comentário e a
 * diretiva — que é a forma que o compilador reconhece.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * ONDE ELE RODA, E POR QUÊ NA RAIZ
 *
 * O critério é onde o `lint` já entra. O `check-clinical-access.mjs` protege
 * `apps/web` e pendura no `lint` do web; o `check-admin-access.mjs` protege
 * `apps/admin` e pendura no `lint` do admin. Este aqui atravessa QUATRO
 * workspaces, então o único ponto onde `lint` alcança todos de uma vez é o
 * `lint` da RAIZ, antes do `turbo run lint`. Pendurá-lo em cada workspace
 * significaria sete edições e um pacote novo nascendo descoberto — que é a
 * mesma falha por esquecimento que o guard combate. Como consequência, uma
 * invocação filtrada (`pnpm --filter admin lint`) NÃO passa por aqui; `pnpm
 * lint` na raiz passa.
 *
 * SOMENTE LEITURA de arquivo. Não conecta em banco nenhum.
 */
import process from "node:process";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

import { neutralizar } from "./clinical-access-rules.mjs";

/** Raiz vinda da POSIÇÃO DO SCRIPT, não de `cwd` (o furo do B37). */
const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..");

/**
 * Escopo: para cada pasta em `base`, varre a subpasta `sub` recursivamente.
 * Pacote/app novo entra sozinho — não há lista de NOMES para alguém esquecer
 * de atualizar, só a lista de subpastas.
 *
 * As pastas `test/` DEDICADAS entram junto, e de propósito: é justamente ali
 * que `.only` e `.skip` moram. Um `.only` em `apps/web/test` faz o CI reportar
 * verde sobre uma suíte que rodou um caso — mesmo falso verde do `if (false)`,
 * e por isso teste NÃO é isento aqui (o `check-admin-access.mjs` isenta, mas
 * ele procura outra coisa: acesso a dado em caminho de request).
 */
const ESCOPO = [
  { base: "packages", sub: "src" },
  { base: "packages", sub: "test" },
  { base: "apps", sub: "lib" },
  { base: "apps", sub: "app" },
  { base: "apps", sub: "test" },
];

/** Pastas que nunca são fonte da casa. */
const IGNORAR_PASTA = new Set(["node_modules", ".next", ".turbo", "dist", "build", "coverage"]);

const EXTENSOES = /\.(?:[cm]?tsx?|[cm]?jsx?)$/;

/**
 * Exceções, na forma `"<caminho relativo à raiz>::<id da regra>"` → motivo.
 * Chave por ARQUIVO **E** REGRA de propósito: exceção de arquivo inteiro
 * apagaria as outras regras junto, em silêncio. Exceção sem motivo é exceção
 * que ninguém revisa depois.
 *
 * Vazio hoje, e o ideal é que continue: nenhum destes padrões tem uso legítimo
 * conhecido em `app/`, `lib/` ou `src/`.
 */
const EXCECOES = new Map();

/* ── Regras sobre a fonte só-código (sem string, sem comentário) ─────────── */

const REGRAS_CODIGO = [
  {
    id: "if-false",
    re: /\bif\s*\(\s*false\b/g,
    msg:
      "condicional congelada em `false` — o bloco inteiro virou código morto e nenhum teste reprova, " +
      "porque teste de regra desligada PASSA. Foi assim que a regra XOR do cupom quase foi para produção. " +
      "Se a intenção é desligar por ambiente, use flag de env validada no schema, não literal.",
  },
  {
    id: "and-false",
    re: /&&\s*false\b/g,
    msg:
      "`&& false` zera a expressão inteira, mantendo a aparência da regra. É a forma exata do resíduo do " +
      "sprint 4 (`if (false && …)`). Remova o literal ou remova a regra de vez — meio-termo é validação morta com suíte verde.",
  },
  {
    id: "or-true",
    re: /\|\|\s*true\b/g,
    msg:
      "`|| true` força a expressão a passar sempre — guarda/validação que aceita tudo. " +
      "(SQL com `||` ou `true` dentro de string/template NÃO cai aqui: strings são neutralizadas antes.)",
  },
  {
    id: "teste-only",
    re: /\.only\s*(?:\.each\s*)?\(/g,
    msg:
      "`.only` reduz a suíte do arquivo a um caso e o CI reporta VERDE do mesmo jeito. " +
      "Depurando? Rode `vitest -t \"nome do caso\"` — o filtro fica no seu terminal, não no commit.",
  },
  {
    id: "teste-skip",
    re: /\.skip\s*(?:\.each\s*)?\(/g,
    msg:
      "`.skip` apaga o caso que incomodava sem deixar rastro no resultado. Se o teste está errado, conserte; " +
      "se a feature não existe mais, apague o teste; se é dívida, abra o item — pulado em silêncio não é nenhuma das três.",
  },
  {
    id: "teste-xit",
    re: /\bx(?:it|test)\s*\(/g,
    msg: "`xit`/`xtest` é `.skip` com outro nome — mesmo falso verde. Conserte, apague ou registre a dívida.",
  },
  {
    id: "teste-xdescribe",
    re: /\bxdescribe\s*\(/g,
    msg: "`xdescribe` pula o bloco inteiro — um arquivo de teste que não testa nada e não reprova nada.",
  },
];

/* ── Regra sobre a fonte BRUTA (a diretiva vive em comentário) ───────────── */

const REGRAS_BRUTAS = [
  {
    id: "ts-nocheck",
    // Só espaço entre o abridor do comentário e a diretiva: é a forma que o
    // compilador reconhece, e evita acusar prosa que MENCIONA a diretiva.
    re: /(?:\/\/|\/\*|^[ \t]*\*)[ \t]*@ts-nocheck\b/gm,
    msg:
      "desliga o type-check do ARQUIVO INTEIRO. `pnpm check-types` segue verde sem ter checado uma linha daqui. " +
      "Para um erro pontual e justificado existe `@ts-expect-error` na linha, com comentário do porquê.",
  },
];

/* ── Varredura ──────────────────────────────────────────────────────────── */

/** Arquivos de código sob `dir`, recursivo. */
function arquivos(dir) {
  const out = [];
  let nomes;
  try {
    nomes = readdirSync(dir);
  } catch {
    return out; // pasta ausente: nada a checar
  }
  for (const nome of nomes) {
    const caminho = join(dir, nome);
    let st;
    try {
      st = statSync(caminho);
    } catch {
      continue;
    }
    if (st.isDirectory()) {
      if (IGNORAR_PASTA.has(nome)) continue;
      out.push(...arquivos(caminho));
    } else if (EXTENSOES.test(nome) && !nome.endsWith(".d.ts")) {
      out.push(caminho);
    }
  }
  return out;
}

/** Expande o ESCOPO em caminhos concretos (`packages/<x>/src`, …). */
function pastasDoEscopo() {
  const out = [];
  for (const { base, sub } of ESCOPO) {
    let filhos;
    try {
      filhos = readdirSync(join(RAIZ, base));
    } catch {
      continue;
    }
    for (const filho of filhos) {
      const alvo = join(RAIZ, base, filho, sub);
      try {
        if (statSync(alvo).isDirectory()) out.push(alvo);
      } catch {
        // workspace sem essa subpasta (ex.: packages/typescript-config)
      }
    }
  }
  return out;
}

const linhaDe = (fonte, index) => fonte.slice(0, index).split("\n").length;

const achados = [];
const vistos = new Set();
let analisados = 0;

for (const pasta of pastasDoEscopo()) {
  for (const caminho of arquivos(pasta)) {
    const rel = relative(RAIZ, caminho);
    if (vistos.has(rel)) continue;
    vistos.add(rel);
    analisados++;

    const bruto = readFileSync(caminho, "utf8");
    // Duas fontes, de propósito: `neutralizar` apaga comentário E
    // string/template — é o que as regras de CÓDIGO precisam. A diretiva
    // `@ts-nocheck` precisa do oposto (ela VIVE em comentário), então roda
    // sobre o bruto.
    const codigo = neutralizar(bruto);

    const aplicar = (fonte, regras) => {
      for (const regra of regras) {
        if (EXCECOES.has(`${rel}::${regra.id}`)) continue;
        regra.re.lastIndex = 0;
        let m;
        while ((m = regra.re.exec(fonte)) !== null) {
          achados.push({
            rel,
            linha: linhaDe(fonte, m.index),
            regra: regra.id,
            msg: regra.msg,
            trecho: m[0].trim(),
          });
        }
      }
    };

    aplicar(codigo, REGRAS_CODIGO);
    aplicar(bruto, REGRAS_BRUTAS);
  }
}

/* ── Saída ──────────────────────────────────────────────────────────────── */

if (achados.length === 0) {
  console.log(
    `✓ código desligado: nenhum curto-circuito, .only/.skip ou @ts-nocheck em ${analisados} arquivo(s) ` +
      "de packages/*/{src,test} e apps/*/{lib,app,test}",
  );
  process.exit(0);
}

achados.sort((a, b) => a.rel.localeCompare(b.rel) || a.linha - b.linha);

console.error("");
console.error("  ⛔ CÓDIGO DESLIGADO EM SILÊNCIO");
console.error("");
console.error("  Cada ocorrência abaixo faz uma regra, um teste ou o compilador");
console.error("  PARAR DE VALER sem que nada fique vermelho. A suíte não pega isto:");
console.error("  teste de regra desligada passa.");
console.error("");
for (const a of achados) {
  console.error(`  ${a.rel.split(sep).join("/")}:${a.linha}  [${a.regra}]`);
  console.error(`    ${a.msg}`);
  console.error(`    trecho: ${a.trecho}`);
  console.error("");
}
console.error(`  ${achados.length} ocorrência(s) em ${analisados} arquivos analisados.`);
console.error("");
console.error("  Como sair daqui, em ordem de preferência:");
console.error("    1. apague o literal / o `.only` / o `.skip` e deixe a regra valer;");
console.error("    2. se a regra não deve mais existir, APAGUE a regra e o teste dela");
console.error("       — some do diff, e o review vê;");
console.error("    3. se é comportamento por ambiente, vire flag de env validada no");
console.error("       schema de `packages/contracts` — não literal no meio da condição.");
console.error("");
console.error("  Caso genuinamente legítimo? Acrescente a chave `<arquivo>::<regra>` a");
console.error("  EXCECOES em scripts/check-disabled-code.mjs COM o motivo. Exceção sem");
console.error("  motivo é exceção que ninguém revisa depois.");
console.error("");
process.exit(1);
