/**
 * REGRAS DO GUARD DE ACESSO A DADO CLÍNICO — o coração do
 * `check-clinical-access.mjs`, extraído para um módulo importável.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * POR QUE ESTE ARQUIVO EXISTE SEPARADO DO ENTRYPOINT
 *
 * O `.mjs` original fazia tudo no escopo de módulo — varria o disco e dava
 * `process.exit` na hora do import. Assim ele não tinha como ser exercido por
 * um teste: importá-lo já derrubava o processo. O pentest do sprint 5 (B37)
 * mostrou que um guard sem teste é um guard que ninguém prova — três formas de
 * ler conteúdo clínico passavam por ele em silêncio.
 *
 * Aqui mora a DETECÇÃO, em duas funções puras e testáveis:
 *   - `analisar(bruto)`  → dado o texto de UM arquivo, devolve os achados;
 *   - `varrer(raiz)`     → aplica `analisar` em todo o ESCOPO, com as exceções.
 *
 * O entrypoint (`check-clinical-access.mjs`) só chama `varrer`, imprime e sai.
 * O teste (`apps/web/test/clinical-access-guard.test.ts`) chama as duas.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * O QUE O GUARD COBRA (implementa o item 4 de `docs/REGRA-ACESSO-DADO-CLINICO.md`
 * e a invariante 3 do AGENTS.md — "o build fiscaliza"):
 *
 *   1. LER `ProntuarioDraft`/`ProntuarioEntry` fora de `lib/clinical-access.ts`
 *      — tanto por ponto (`prisma.prontuarioEntry.find…`) quanto por COLCHETE
 *      (`prisma["prontuarioEntry"].find…`), que era o furo 1 do B37;
 *   2. `include` de `draft`/`entry`, que traz o conteúdo inteiro sem digitar o
 *      nome de nenhum campo clínico — a armadilha do §4 do doc;
 *   3. nome de campo clínico dentro de um `select`/`include`, que é onde o
 *      payload é montado e portanto onde ele vaza;
 *   4. `ImportedRecord.extraction` (F4): os mesmos 13 campos do prontuário num
 *      campo Json. Pego como campo clínico em select, como `find*` sem select
 *      explícito, e por colchete. Leitor: readImportedRecord;
 *   5. SQL CRU (`$queryRaw*`/`$executeRaw*`) que toque tabela ou coluna clínica
 *      — o furo 2 do B37: o SQL some na neutralização de strings e o guard não
 *      olhava dentro dele.
 *
 * O que ele NÃO cobra, de propósito: ESCRITA por ORM. Criar ou atualizar um
 * rascunho não vaza nada, e proibir escrita fora do helper obrigaria a mover
 * metade do `scribe.ts` para cá sem ganho nenhum de segurança. (SQL cru é
 * exceção consciente — ver `sqlCruClinico` abaixo.)
 * ─────────────────────────────────────────────────────────────────────────
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

/**
 * Escopo: onde uma consulta a modelo clínico pode nascer.
 *
 * `apps/web/components` entrou no B37: um RSC de `components/**` consulta o
 * banco igual a uma página de `app/**` (a ficha do paciente monta boa parte da
 * tela por lá), então o mesmo vazamento cabe aqui.
 *
 * `packages/core/src` e `packages/contracts/src` entram como BACKSTOP de graça:
 * hoje não têm cliente Prisma (core usa ports/repositório; contracts é Zod) e
 * varridos dão zero achado — as regras só casam `select`/`include`/`.find`, não
 * o nome do tipo `ProntuarioEntry` nem a chave Zod `structured:`. Incluí-los
 * fecha a porta de alguém amanhã importar `prisma` para dentro do domínio.
 *
 * FICAM DE FORA, com motivo: `apps/admin` tem guard próprio
 * (`check-admin-access.mjs`); `packages/db` É a camada Prisma — incluí-lo
 * acusaria o repositório legítimo (`prontuario.repository.ts`), o helper de
 * export e os testes de RLS que leem clínico por desenho.
 */
export const ESCOPO = [
  "apps/web/app",
  "apps/web/lib",
  "apps/web/components",
  "packages/core/src",
  "packages/contracts/src",
];

/** O ponto único. É o único lugar autorizado a ler os modelos clínicos. */
export const HELPER = join("apps", "web", "lib", "clinical-access.ts");

/**
 * Exceções, cada uma com o motivo. Uma exceção sem motivo escrito é uma
 * exceção que ninguém revisa depois.
 */
export const EXCECOES = new Map([
  [
    join("apps", "web", "lib", "clinical-export.ts"),
    "Exportação clínica (Épicos 23/27): lê conteúdo POR DESENHO, sob o gate próprio de `prontuario:read_content` verificado em actions/clinical-export.ts.",
  ],
  [
    join("apps", "web", "lib", "actions", "share.ts"),
    "Link do paciente (/p/[token]): não tem sessão nem papel — quem autoriza é o token de uso restrito + segundo fator, antes da leitura.",
  ],
]);

/** Accessors do Prisma para os modelos clínicos (camelCase, como no cliente). */
export const MODELOS_CLINICOS = ["prontuarioDraft", "prontuarioEntry", "importedRecord"];

/** Nomes das tabelas no banco (PascalCase), para varrer SQL cru. */
export const TABELAS_CLINICAS = ["ProntuarioEntry", "ProntuarioDraft", "ImportedRecord"];

/** Campos que revelam saúde do paciente (espelha CLINICAL_CONTENT_FIELDS). */
export const CAMPOS_CLINICOS = [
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

const FIND = "findUnique|findFirst|findMany|findUniqueOrThrow|findFirstOrThrow";

const REGRAS = [
  {
    id: "leitura-direta",
    // `count`/`groupBy`/`aggregate` ficam de fora: não têm como devolver
    // conteúdo, e contagem é metadado (basta `read_metadata`).
    re: new RegExp(`\\.(prontuarioDraft|prontuarioEntry)\\.(${FIND})\\b`, "g"),
    msg: "lê ProntuarioDraft/ProntuarioEntry direto. Use os leitores de lib/clinical-access.ts.",
  },
  {
    id: "include-relacao",
    re: /(include\s*:\s*\{[^}]*\b(draft|entry)\s*:)|(\b(draft|entry)\s*:\s*true\b)/g,
    msg: "faz include de draft/entry — isso traz o conteúdo inteiro sem citar campo clínico nenhum (§4 do doc).",
  },
];

/* ── Neutralizações ───────────────────────────────────────────────────────
 *
 * Duas passadas diferentes, porque as regras têm necessidades opostas:
 *
 *   - As regras 1-4 (ponto, include, select) querem as STRINGS APAGADAS: uma
 *     menção a `prontuarioEntry` dentro de uma string de log não é uma query.
 *     Usam `neutralizar`.
 *   - As regras 5-6 (colchete e SQL cru) precisam do OPOSTO: o payload que
 *     interessa VIVE dentro de uma string — `prisma["prontuarioEntry"]` e
 *     `` $queryRaw`SELECT … FROM "ProntuarioEntry"` ``. Se apagássemos as
 *     strings, apagaríamos justamente o que o furo do B37 esconde. Usam
 *     `tirarComentarios`, que mata só comentário (menção em comentário nunca é
 *     execução) e preserva a string.
 *
 * Ambas PRESERVAM A CONTAGEM DE LINHAS: cada trecho removido vira a mesma
 * quantidade de quebras de linha. Sem isso o guard reporta a linha errada — o
 * que é pior que não avisar, porque queima a confiança na ferramenta.
 */

const mesmasLinhas = (trecho) => "\n".repeat((trecho.match(/\n/g) ?? []).length);

/** Apaga comentário E string/template. Para as regras que odeiam strings. */
export function neutralizar(src) {
  return tirarComentarios(src)
    .replace(/"(?:[^"\\]|\\.)*"/g, '""')
    .replace(/'(?:[^'\\]|\\.)*'/g, "''")
    .replace(/`(?:[^`\\]|\\.)*`/g, (t) => `\`${mesmasLinhas(t)}\``);
}

/** Apaga só comentário; string fica. Para as regras cujo alvo vive na string. */
export function tirarComentarios(src) {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, mesmasLinhas)
    .replace(/(^|[^:])\/\/.*$/gm, "$1");
}

/* ── Detecções por varredura (não regex solta) ────────────────────────────── */

/**
 * Terceira checagem: campo clínico DENTRO de um bloco `select:`/`include:`.
 *
 * A primeira versão disto era um regex pelo nome do campo em qualquer lugar de
 * uma página. Ele acusava `draft.content?.structured` — que é justamente a
 * leitura JÁ gateada pelo helper. Guard que grita à toa treina todo mundo a
 * ignorá-lo, então virou barulho com custo negativo. Agora só acusa o que
 * importa: pedir o campo ao BANCO.
 */
function camposEmSelect(src) {
  const achados = [];
  const abre = /\b(select|include)\s*:\s*\{/g;
  let m;
  while ((m = abre.exec(src)) !== null) {
    let profundidade = 1;
    let i = m.index + m[0].length;
    while (i < src.length && profundidade > 0) {
      if (src[i] === "{") profundidade++;
      else if (src[i] === "}") profundidade--;
      i++;
    }
    const bloco = src.slice(m.index, i);
    for (const campo of CAMPOS_CLINICOS) {
      const pedido = new RegExp(`\\b${campo}\\s*:\\s*(true|\\{)`);
      if (pedido.test(bloco)) {
        achados.push({ indice: m.index, trecho: `${m[1]}: { … ${campo} … }` });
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
  const abre = new RegExp(`\\bimportedRecord\\.(${FIND})\\s*\\(`, "g");
  let m;
  while ((m = abre.exec(src)) !== null) {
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

/**
 * Quinta checagem (B37, furo 1): acesso a modelo clínico por NOTAÇÃO DE COLCHETE.
 *
 * `prisma["prontuarioEntry"].findFirst({ where })` lê a linha inteira e escapava
 * todas as regras acima, que exigem PONTO. `(prisma as any)["prontuarioEntry"]`
 * idem — o `as any` fica antes do colchete e não atrapalha o casamento. Roda
 * sobre a fonte COM strings (o nome do modelo vive dentro das aspas), por isso
 * usa `tirarComentarios` e não `neutralizar`.
 *
 * Vale para os TRÊS modelos, inclusive `importedRecord`: ninguém escreve
 * `prisma["importedRecord"]` por acaso — a forma legítima é o ponto, coberto
 * pelas regras 1 e 4. Um colchete aqui é sempre um desvio, com ou sem select.
 */
function acessoPorColchete(fonte) {
  const achados = [];
  const modelos = MODELOS_CLINICOS.join("|");
  const re = new RegExp(`\\[\\s*["'](${modelos})["']\\s*\\]\\s*\\.\\s*(${FIND})\\b`, "g");
  let m;
  while ((m = re.exec(fonte)) !== null) {
    achados.push({
      indice: m.index,
      trecho: `["${m[1]}"].${m[2]}(…)`,
    });
  }
  return achados;
}

/**
 * Sexta checagem (B37, furo 2): SQL CRU tocando tabela ou coluna clínica.
 *
 * `$queryRawUnsafe('SELECT content FROM "ProntuarioEntry" …')` e
 * `` $queryRaw`SELECT structured FROM "ProntuarioDraft"` `` liam conteúdo
 * clínico e o guard não tinha regra nenhuma para SQL. Como o texto do SQL vive
 * dentro de string/template, roda sobre `tirarComentarios` (strings preservadas).
 *
 * COBRE OS QUATRO: `$queryRaw`, `$queryRawUnsafe`, `$executeRaw`,
 * `$executeRawUnsafe`. Os `$queryRaw*` devolvem linhas e vazam de fato; os
 * `$executeRaw*` devolvem só contagem e não vazariam — mas SQL cru contra uma
 * tabela clínica é desvio de arquitetura suficiente para exigir um "pare e
 * justifique" igual, e trava de antemão um `$executeRawUnsafe` mal usado. Onde
 * o SQL cru clínico for legítimo (reparo de dados), ele mora em `packages/db`
 * (fora do escopo) ou vira EXCECAO com motivo.
 *
 * LIMITE CONHECIDO: só enxerga SQL cujo texto é literal aqui. Se o SQL vier de
 * uma variável (`$queryRawUnsafe(sqlMontadoAntes)`), o nome da tabela não está
 * nesta chamada e não há como ver estaticamente. É o caso que a revisão humana
 * pega; o furo do B37 era o literal inline, que é o que de fato se escreve.
 */
function sqlCruClinico(fonte) {
  const achados = [];
  const termos = [...TABELAS_CLINICAS, ...CAMPOS_CLINICOS];
  const gatilho = /\.\$(queryRaw|queryRawUnsafe|executeRaw|executeRawUnsafe)\b/g;
  let m;
  while ((m = gatilho.exec(fonte)) !== null) {
    // Anda até o começo do payload — template `…` ou argumentos (…).
    let i = m.index + m[0].length;
    while (i < fonte.length && /\s/.test(fonte[i])) i++;

    let regiao = "";
    if (fonte[i] === "`") {
      let j = i + 1;
      while (j < fonte.length && fonte[j] !== "`") {
        if (fonte[j] === "\\") j++;
        j++;
      }
      regiao = fonte.slice(i, j + 1);
    } else if (fonte[i] === "(") {
      let profundidade = 1;
      let j = i + 1;
      while (j < fonte.length && profundidade > 0) {
        if (fonte[j] === "(") profundidade++;
        else if (fonte[j] === ")") profundidade--;
        j++;
      }
      regiao = fonte.slice(i, j);
    } else {
      continue; // forma inesperada (ex.: `Prisma.sql` guardado numa variável)
    }

    const alvo = termos.find((t) => new RegExp(`\\b${t}\\b`, "i").test(regiao));
    if (alvo) {
      achados.push({ indice: m.index, trecho: `$${m[1]}(… ${alvo} …)` });
    }
  }
  return achados;
}

/* ── analisar: a unidade testável ─────────────────────────────────────────── */

/**
 * Roda TODAS as detecções sobre o texto de um arquivo e devolve os achados com
 * número de linha. Pura: não toca disco, não sai do processo. É o que o teste
 * de regressão exercita com amostras e com o código real.
 */
export function analisar(bruto) {
  const semStrings = neutralizar(bruto); // regras 1-4 odeiam string
  const comStrings = tirarComentarios(bruto); // regras 5-6 vivem na string
  const linhaEm = (fonte, indice) => fonte.slice(0, indice).split("\n").length;
  const achados = [];

  for (const regra of REGRAS) {
    regra.re.lastIndex = 0;
    let m;
    while ((m = regra.re.exec(semStrings)) !== null) {
      achados.push({
        linha: linhaEm(semStrings, m.index),
        regra: regra.id,
        msg: regra.msg,
        trecho: m[0].trim(),
      });
    }
  }

  for (const a of camposEmSelect(semStrings)) {
    achados.push({
      linha: linhaEm(semStrings, a.indice),
      regra: "campo-clinico-em-select",
      msg: "pede campo clínico ao banco. Quem monta select de conteúdo é lib/clinical-access.ts.",
      trecho: a.trecho,
    });
  }

  for (const a of importedRecordSemSelect(semStrings)) {
    achados.push({
      linha: linhaEm(semStrings, a.indice),
      regra: "importado-sem-select",
      msg: "lê ImportedRecord sem select explícito — devolve `extraction` (conteúdo clínico) inteiro. Selecione só metadado, ou use readImportedRecord(s) de lib/clinical-access.ts.",
      trecho: a.trecho,
    });
  }

  for (const a of acessoPorColchete(comStrings)) {
    achados.push({
      linha: linhaEm(comStrings, a.indice),
      regra: "acesso-por-colchete",
      msg: "lê modelo clínico por notação de colchete — o desvio que escapa das regras de ponto (B37). Use os leitores de lib/clinical-access.ts.",
      trecho: a.trecho,
    });
  }

  for (const a of sqlCruClinico(comStrings)) {
    achados.push({
      linha: linhaEm(comStrings, a.indice),
      regra: "sql-cru-clinico",
      msg: "SQL cru toca tabela/coluna clínica (B37). Conteúdo de paciente só sai por lib/clinical-access.ts; SQL cru clínico legítimo mora em packages/db ou vira EXCECAO.",
      trecho: a.trecho,
    });
  }

  return achados;
}

/* ── varrer: aplica analisar em todo o ESCOPO ─────────────────────────────── */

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
 * Varre o ESCOPO a partir de `raiz`, aplica as exceções e devolve os achados
 * (cada um com `rel`, `linha`, `regra`, `msg`, `trecho`). Zero achados = verde.
 */
export function varrer(raiz) {
  const achados = [];
  for (const base of ESCOPO) {
    const dir = join(raiz, base);
    let lista;
    try {
      lista = arquivos(dir);
    } catch {
      continue; // diretório ausente: nada a checar
    }

    for (const caminho of lista) {
      const rel = relative(raiz, caminho);
      if (rel === HELPER) continue;
      if (EXCECOES.has(rel)) continue;
      // Testes descrevem o comportamento; não são caminho de request.
      if (/\.(test|spec)\.tsx?$/.test(rel)) continue;

      const bruto = readFileSync(caminho, "utf8");
      for (const a of analisar(bruto)) {
        achados.push({ rel, ...a });
      }
    }
  }
  return achados;
}
