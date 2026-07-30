#!/usr/bin/env node
/**
 * GUARD DE ACESSO A DADO CLÍNICO — implementa o item 4 de
 * `docs/REGRA-ACESSO-DADO-CLINICO.md`.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * POR QUE UM SCRIPT E NÃO UMA REGRA DE ESLINT
 *
 * A regra que interessa é "este MODELO do Prisma só é lido em UM arquivo".
 * Isso é uma restrição de arquitetura, não de sintaxe: uma regra de ESLint
 * precisaria de plugin próprio no monorepo para dizer a mesma coisa, e o custo
 * de manter o plugin é maior do que o de manter estas quarenta linhas.
 *
 * O que ele cobra (as formas pelas quais os bugs dos épicos 14/29/30/31
 * nasceram, + a extração importada do sprint 2):
 *
 *   1. LER `ProntuarioDraft`/`ProntuarioEntry` fora de `lib/clinical-access.ts`;
 *   2. `include` de `draft`/`entry`, que traz o conteúdo inteiro sem digitar o
 *      nome de nenhum campo clínico — a armadilha do §4 do doc;
 *   3. nome de campo clínico dentro de página ou rota, que é onde o payload é
 *      montado e portanto onde ele vaza;
 *   4. `ImportedRecord.extraction` (F4): os mesmos 13 campos do prontuário num
 *      campo Json. Pego como campo clínico em select E como `find*` sem select
 *      explícito (que devolveria a extração inteira). Leitor: readImportedRecord.
 *
 * O que ele NÃO cobra, de propósito: ESCRITA. Criar ou atualizar um rascunho
 * não vaza nada, e proibir escrita fora do helper obrigaria a mover metade do
 * `scribe.ts` para cá sem ganho nenhum de segurança.
 * ─────────────────────────────────────────────────────────────────────────
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";

const RAIZ = process.cwd();

/** Só código de SERVIDOR: é lá que a consulta acontece. */
const ESCOPO = ["apps/web/app", "apps/web/lib"];

/** O ponto único. É o único lugar autorizado a ler os modelos clínicos. */
const HELPER = join("apps", "web", "lib", "clinical-access.ts");

/**
 * Exceções, cada uma com o motivo. Uma exceção sem motivo escrito é uma
 * exceção que ninguém revisa depois.
 */
const EXCECOES = new Map([
  [
    join("apps", "web", "lib", "clinical-export.ts"),
    "Exportação clínica (Épicos 23/27): lê conteúdo POR DESENHO, sob o gate próprio de `prontuario:read_content` verificado em actions/clinical-export.ts.",
  ],
  [
    join("apps", "web", "lib", "actions", "share.ts"),
    "Link do paciente (/p/[token]): não tem sessão nem papel — quem autoriza é o token de uso restrito + segundo fator, antes da leitura.",
  ],
]);

/** Campos que revelam saúde do paciente (espelha CLINICAL_CONTENT_FIELDS). */
const CAMPOS_CLINICOS = [
  "transcript",
  "structured",
  "audioKey",
  "queixaPrincipal",
  "historiaDoencaAtual",
  "evolucao",
  "antecedentes",
  "medicacoesEmUso",
  "alergias",
  "sinaisVitais",
  "exameFisico",
  "resultados",
  "hipotesesDiagnosticas",
  "conduta",
  "prescricoes",
  // Sprint 2 (F4): a extração da IA de um prontuário importado carrega os MESMOS
  // 13 campos canônicos. `extraction: true` num select fora do helper = conteúdo
  // clínico solto. Só apps/web/lib/clinical-access.ts pode selecioná-lo.
  "extraction",
];

const REGRAS = [
  {
    id: "leitura-direta",
    // `count`/`groupBy`/`aggregate` ficam de fora: não têm como devolver
    // conteúdo, e contagem é metadado (basta `read_metadata`).
    re: /\.(prontuarioDraft|prontuarioEntry)\.(findUnique|findFirst|findMany|findUniqueOrThrow|findFirstOrThrow)\b/g,
    msg: "lê ProntuarioDraft/ProntuarioEntry direto. Use os leitores de lib/clinical-access.ts.",
  },
  {
    id: "include-relacao",
    re: /(include\s*:\s*\{[^}]*\b(draft|entry)\s*:)|(\b(draft|entry)\s*:\s*true\b)/g,
    msg: "faz include de draft/entry — isso traz o conteúdo inteiro sem citar campo clínico nenhum (§4 do doc).",
  },
];

/**
 * Terceira checagem, com varredura em vez de regex solta: campo clínico DENTRO
 * de um bloco `select:`/`include:`.
 *
 * A primeira versão disto era um regex pelo nome do campo em qualquer lugar de
 * uma página. Ele acusava `draft.content?.structured` — que é justamente a
 * leitura JÁ gateada pelo helper. Guard que grita à toa treina todo mundo a
 * ignorá-lo, então virou barulho com custo negativo.
 *
 * Agora só acusa o que importa: pedir o campo ao BANCO. Ler a propriedade de um
 * objeto que o helper devolveu está certo e não é mais acusado.
 */
function camposEmSelect(src) {
  const achados = [];
  const abre = /\b(select|include)\s*:\s*\{/g;
  let m;
  while ((m = abre.exec(src)) !== null) {
    // Percorre até fechar a chave, respeitando aninhamento.
    let profundidade = 1;
    let i = m.index + m[0].length;
    while (i < src.length && profundidade > 0) {
      if (src[i] === "{") profundidade++;
      else if (src[i] === "}") profundidade--;
      i++;
    }
    const bloco = src.slice(m.index, i);
    for (const campo of CAMPOS_CLINICOS) {
      // `campo: true` / `campo: {` — a forma de PEDIR o campo ao Prisma.
      const pedido = new RegExp(`\\b${campo}\\s*:\\s*(true|\\{)`);
      if (pedido.test(bloco)) {
        achados.push({
          indice: m.index,
          trecho: `${m[1]}: { … ${campo} … }`,
        });
      }
    }
  }
  return achados;
}

/**
 * Quarta checagem (F4, Sprint 2): `ImportedRecord.find*` SEM `select` explícito.
 *
 * `extraction` já está em CAMPOS_CLINICOS, então `select: { extraction: true }`
 * fora do helper é pego. Mas um `findUnique({ where })` SEM select devolve a
 * linha INTEIRA — `extraction` incluída — sem citar o campo. É a mesma armadilha
 * do `include: { draft: true }` do §4 do doc. Por isso: toda leitura de
 * `ImportedRecord` fora do helper tem de restringir o `select` (metadado), e a
 * extração só sai por `readImportedRecord(s)` de lib/clinical-access.ts.
 */
function importedRecordSemSelect(src) {
  const achados = [];
  const abre =
    /\bimportedRecord\.(findUnique|findFirst|findMany|findUniqueOrThrow|findFirstOrThrow)\s*\(/g;
  let m;
  while ((m = abre.exec(src)) !== null) {
    // Percorre os argumentos da chamada, respeitando parênteses aninhados.
    let profundidade = 1;
    let i = m.index + m[0].length;
    while (i < src.length && profundidade > 0) {
      if (src[i] === "(") profundidade++;
      else if (src[i] === ")") profundidade--;
      i++;
    }
    const args = src.slice(m.index, i);
    if (!/\bselect\s*:/.test(args)) {
      achados.push({ indice: m.index, trecho: `importedRecord.${m[1]}({ … sem select … })` });
    }
  }
  return achados;
}

/* ── Varredura ────────────────────────────────────────────────────────── */

function arquivos(dir) {
  const out = [];
  for (const nome of readdirSync(dir)) {
    const caminho = join(dir, nome);
    if (statSync(caminho).isDirectory()) {
      if (nome === "node_modules" || nome === ".next") continue;
      out.push(...arquivos(caminho));
    } else if (/\.tsx?$/.test(nome)) {
      out.push(caminho);
    }
  }
  return out;
}

/**
 * Neutraliza comentários e strings — menção em comentário não é uma consulta.
 *
 * ⚠️ PRESERVANDO A CONTAGEM DE LINHAS: cada trecho removido vira a mesma
 * quantidade de quebras de linha que tinha. Sem isso, o número reportado é o da
 * fonte já encolhida, e o guard manda a pessoa olhar a linha errada — o que é
 * pior que não avisar, porque queima a confiança na ferramenta.
 */
function neutralizar(src) {
  const mesmasLinhas = (trecho) => "\n".repeat((trecho.match(/\n/g) ?? []).length);
  return src
    .replace(/\/\*[\s\S]*?\*\//g, mesmasLinhas)
    .replace(/(^|[^:])\/\/.*$/gm, "$1")
    .replace(/"(?:[^"\\]|\\.)*"/g, '""')
    .replace(/'(?:[^'\\]|\\.)*'/g, "''")
    .replace(/`(?:[^`\\]|\\.)*`/g, (t) => `\`${mesmasLinhas(t)}\``);
}

const achados = [];

for (const base of ESCOPO) {
  const dir = join(RAIZ, base);
  let lista;
  try {
    lista = arquivos(dir);
  } catch {
    continue; // diretório ausente: nada a checar
  }

  for (const caminho of lista) {
    const rel = relative(RAIZ, caminho);
    if (rel === HELPER) continue;
    if (EXCECOES.has(rel)) continue;
    // Testes descrevem o comportamento; não são caminho de request.
    if (/\.(test|spec)\.tsx?$/.test(rel)) continue;

    const bruto = readFileSync(caminho, "utf8");
    const src = neutralizar(bruto);

    for (const regra of REGRAS) {
      regra.re.lastIndex = 0;
      let m;
      while ((m = regra.re.exec(src)) !== null) {
        const linha = src.slice(0, m.index).split("\n").length;
        achados.push({ rel, linha, regra: regra.id, msg: regra.msg, trecho: m[0].trim() });
      }
    }

    for (const a of camposEmSelect(src)) {
      achados.push({
        rel,
        linha: src.slice(0, a.indice).split("\n").length,
        regra: "campo-clinico-em-select",
        msg: "pede campo clínico ao banco. Quem monta select de conteúdo é lib/clinical-access.ts.",
        trecho: a.trecho,
      });
    }

    for (const a of importedRecordSemSelect(src)) {
      achados.push({
        rel,
        linha: src.slice(0, a.indice).split("\n").length,
        regra: "importado-sem-select",
        msg: "lê ImportedRecord sem select explícito — devolve `extraction` (conteúdo clínico) inteiro. Selecione só metadado, ou use readImportedRecord(s) de lib/clinical-access.ts.",
        trecho: a.trecho,
      });
    }
  }
}

/* ── Saída ────────────────────────────────────────────────────────────── */

if (achados.length === 0) {
  console.log("✓ acesso a dado clínico: nenhuma leitura fora de lib/clinical-access.ts");
  process.exit(0);
}

console.error("");
console.error("  ⛔ ACESSO A DADO CLÍNICO FORA DO PONTO ÚNICO");
console.error("");
console.error("  docs/REGRA-ACESSO-DADO-CLINICO.md — nenhuma consulta devolve conteúdo");
console.error("  clínico sem passar por lib/clinical-access.ts.");
console.error("");
for (const a of achados) {
  console.error(`  ${a.rel.split(sep).join("/")}:${a.linha}`);
  console.error(`    ${a.msg}`);
  console.error(`    trecho: ${a.trecho}`);
  console.error("");
}
console.error(`  ${achados.length} ocorrência(s).`);
console.error("");
console.error("  Se for um caminho legítimo com gate PRÓPRIO (como o link do");
console.error("  paciente), acrescente-o a EXCECOES neste script COM o motivo.");
console.error("");
process.exit(1);
