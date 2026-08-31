#!/usr/bin/env node
/**
 * check-spec-tags — a tag `@spec:AC-…` mora no título do `it`, nunca no `describe`.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * POR QUE ELA EXISTE
 *
 * A convenção `@spec:AC-<sprint>.<n>` é o que liga acceptance criterion a teste
 * — é o que o `spec_audit.py` cruza e o que o `evaluator` filtra para rodar
 * criterion por criterion. Tag num `describe` **parece cobertura e não é**: o
 * filtro por nome de teste não a alcança, e a contagem sai como zero.
 *
 * ☠️ ESTA TRAVA NASCEU DE REINCIDÊNCIA MEDIDA, não de zelo.
 *
 * No sprint 4 da `SPEC-PRE-PENTEST` o mesmo erro aconteceu **quatro vezes na
 * mesma sessão**:
 *   1. seis dos oito criteria nasceram sem tag utilizável;
 *   2. o gate `testar-sistema:features` consertou e declarou pronto — e o
 *      bloco promovido a teste permanente logo depois nasceu com a tag no
 *      `describe` de novo;
 *   3. o gate `sincronizar-docs` pegou essa, corrigiu, e escreveu a REGRA no
 *      `AGENTS.md`;
 *   4. o arquivo escrito para consertar o achado do `evaluator` — o teste da
 *      fiação — nasceu com a tag no `describe`. De novo.
 *
 * Quatro vezes é o argumento inteiro: a regra escrita não segurou, porque
 * dependia de alguém lembrar dela no momento de digitar. Esta varredura é o
 * mecanismo que a regra não tinha.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ OS FUROS, declarados porque o AGENTS.md exige de toda trava por varredura
 *
 *  1. **Cobre GRAFIA, não SEMÂNTICA.** Ela confere ONDE a tag está, nunca se o
 *     teste realmente prova o criterion que a tag nomeia. Um `it` com a tag
 *     certa e `expect(true).toBe(true)` passa liso.
 *  2. **Só entende `it(` e `test(` no começo da linha (com indentação).** Um
 *     `it.each`, um `it` gerado em laço ou um título montado por template
 *     literal multi-linha pode escapar.
 *  3. **Não sabe se o criterion existe.** `@spec:AC-99.9` num `it` passa —
 *     quem cruza tag com SPEC é o `spec_audit.py`.
 *  4. **Escopo: `*.test.ts`/`*.test.tsx` em `apps/` e `packages/`.** Tag em
 *     arquivo fora disso não é vista.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const RAIZES = ["apps", "packages"];
const IGNORAR = new Set(["node_modules", ".next", ".turbo", "dist", ".git"]);

/** Linha que abre um caso de teste: `it("…"` / `test("…"` / `it.only(`… */
const ABRE_CASO = /^\s*(it|test)(\.\w+)?\s*\(\s*[`"']/;
/*
 * O namespace de slug é OPCIONAL (`@spec:icp-certillion:AC-5.1.4`): a
 * convenção nasceu em 30/08/2026 com o `meta.slug` da SPEC-ICP-CERTILLION
 * (resolução da B424 para o sprint 5 dela). Sem esta alternância, a tag com
 * slug num `describe` passaria INVISÍVEL por esta trava — que é exatamente o
 * furo que ela existe para fechar. As SPECs legadas seguem sem slug e o ramo
 * antigo continua casando.
 */
const TEM_TAG = /@spec:(?:[a-z][a-z0-9-]*:)?AC-[\d.]+/;

function* arquivos(dir) {
  for (const nome of readdirSync(dir)) {
    if (IGNORAR.has(nome)) continue;
    const caminho = join(dir, nome);
    if (statSync(caminho).isDirectory()) yield* arquivos(caminho);
    else if (/\.test\.tsx?$/.test(nome)) yield caminho;
  }
}

let achados = 0;

for (const raiz of RAIZES) {
  for (const caminho of arquivos(raiz)) {
    readFileSync(caminho, "utf8")
      .split("\n")
      .forEach((linha, i) => {
        if (!TEM_TAG.test(linha) || ABRE_CASO.test(linha)) return;
        achados += 1;
        console.error(`\n🔴 ${caminho}:${i + 1} — tag @spec: fora de um caso de teste`);
        console.error(`   ${linha.trim().slice(0, 110)}`);
      });
  }
}

if (achados > 0) {
  console.error(`
─────────────────────────────────────────────────────────────────────
${achados} tag(s) @spec: fora do título de um \`it\`/\`test\`.

A tag liga criterion a teste, e é por NOME DE CASO que o \`spec_audit\` e o
\`evaluator\` filtram. Num \`describe\`, num comentário ou solta numa linha,
ela parece cobertura e conta ZERO.

Mova para o título do caso:

    it("o que o criterion afirma @spec:AC-4.6", () => { … });

⚠️ Esta trava pega GRAFIA, não SEMÂNTICA: ela não sabe se o teste prova o
que a tag promete. Os furos dela estão declarados no topo deste arquivo.
─────────────────────────────────────────────────────────────────────`);
  process.exit(1);
}

console.log("✓ check-spec-tags: toda tag @spec: está no título de um caso de teste");
