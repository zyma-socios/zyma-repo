/**
 * compile-knowledge.mjs — transforma `knowledge/*.md` no módulo TS que o
 * runtime importa (D106).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * POR QUE EXISTE UM PASSO DE COMPILAÇÃO EM VEZ DE LER O DISCO
 *
 * `@repo/core` não tem build: o `package.json` exporta `./src/index.ts` cru, e
 * quem consome é o bundler do Next. Ler `.md` com `fs` em tempo de execução
 * funcionaria no `vitest` e falharia na Vercel, porque o arquivo não é
 * rastreado para dentro do bundle da função. O sintoma seria o pior possível:
 * verde em teste, pacote vazio em produção, e um assistente que responde sobre
 * o produto sem saber nada dele.
 *
 * A D106 já mandava "compilados num módulo TS". Este script é esse passo.
 *
 * ⚠️ A ORDEM É ALFABÉTICA POR NOME DE ARQUIVO, E ISSO É CONTRATO. O pacote
 * inteiro entra no prefixo CONGELADO do prompt (D107) e cache de prompt é
 * casamento de prefixo: reordenar as fatias troca bytes e zera o desconto sem
 * dar erro. Não troque por ordem de leitura do diretório, que varia por
 * sistema de arquivos.
 *
 * Rode: node packages/core/scripts/compile-knowledge.mjs
 * O teste `pacote.test.ts` reprova se o gerado estiver defasado do `.md`.
 */
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const AQUI = dirname(fileURLToPath(import.meta.url));
const PASTA = join(AQUI, "..", "src", "assistant", "knowledge");
const DESTINO = join(PASTA, "pacote.generated.ts");

/**
 * Lê o frontmatter simples de uma fatia.
 *
 * Simples de propósito: `chave: valor` em linhas, sem YAML de verdade. Trazer
 * um parser de YAML para 25 arquivos com três chaves seria dependência nova
 * num pacote que roda em produção, e a régua do projeto é não inventar
 * ferramenta para problema que não existe.
 */
function separarFrontmatter(bruto, arquivo) {
  const texto = bruto.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");
  if (!texto.startsWith("---\n")) {
    throw new Error(`${arquivo}: falta o frontmatter (--- na primeira linha).`);
  }
  const fim = texto.indexOf("\n---\n", 4);
  if (fim === -1) {
    throw new Error(`${arquivo}: frontmatter aberto e nunca fechado.`);
  }
  const cabecalho = texto.slice(4, fim);
  const corpo = texto.slice(fim + 5).trim();
  const campos = {};
  for (const linha of cabecalho.split("\n")) {
    if (!linha.trim()) continue;
    const sep = linha.indexOf(":");
    if (sep === -1) throw new Error(`${arquivo}: linha de frontmatter sem ':' -> ${linha}`);
    campos[linha.slice(0, sep).trim()] = linha.slice(sep + 1).trim();
  }
  return { campos, corpo };
}

export function compilarFatias() {
  const arquivos = readdirSync(PASTA)
    .filter((n) => n.endsWith(".md"))
    .sort(); // ver o aviso de ordem no topo

  return arquivos.map((arquivo) => {
    const { campos, corpo } = separarFrontmatter(
      readFileSync(join(PASTA, arquivo), "utf8"),
      arquivo,
    );
    const id = arquivo.replace(/\.md$/, "");
    if (!campos.titulo) throw new Error(`${arquivo}: frontmatter sem 'titulo'.`);
    if (!corpo) throw new Error(`${arquivo}: fatia sem texto.`);

    const ehPrompt = campos.uso === "prompt";
    if (!ehPrompt && !campos.href) {
      throw new Error(
        `${arquivo}: fatia de ajuda sem 'href'. Toda fatia que a busca devolve ` +
          `precisa apontar para a tela onde o assunto mora (AC-3.1.2/D123). ` +
          `Se esta fatia é só para o prompt, declare 'uso: prompt'.`,
      );
    }
    return { id, titulo: campos.titulo, href: campos.href ?? null, uso: ehPrompt ? "prompt" : "ajuda", texto: corpo };
  });
}

export function gerarModulo(fatias) {
  const linhas = fatias.map(
    (f) =>
      `  {\n    id: ${JSON.stringify(f.id)},\n    titulo: ${JSON.stringify(f.titulo)},\n` +
      `    href: ${JSON.stringify(f.href)},\n    uso: ${JSON.stringify(f.uso)},\n` +
      `    texto: ${JSON.stringify(f.texto)},\n  },`,
  );
  return `/* GERADO por scripts/compile-knowledge.mjs. NÃO EDITE À MÃO.
 *
 * A fonte é \`knowledge/*.md\`. Rode o script depois de mexer nos markdown;
 * \`pacote.test.ts\` reprova se este arquivo estiver defasado.
 */
import type { FatiaCompilada } from "./tipos";

export const FATIAS_COMPILADAS: readonly FatiaCompilada[] = [
${linhas.join("\n")}
] as const;
`;
}

/**
 * Só grava quando o script é CHAMADO, nunca quando é importado.
 *
 * O teste de sincronia (`pacote.test.ts`) importa `compilarFatias`/`gerarModulo`
 * para comparar o gerado com os `.md`. Sem esta guarda, importar o módulo
 * REESCREVERIA o arquivo que o teste ia conferir, e a comparação passaria
 * sempre: a trava viraria decoração exatamente no caso que ela existe para pegar.
 */
const chamadoDireto =
  process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1]);

if (chamadoDireto) {
  const fatias = compilarFatias();
  writeFileSync(DESTINO, gerarModulo(fatias), "utf8");
  console.log(`pacote de conhecimento: ${fatias.length} fatias -> ${DESTINO}`);
}
