/**
 * O pacote de conhecimento e a busca lexical que o expõe (D106).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * O DESENHO EM UMA FRASE
 *
 * ~25 fatias de markdown sobre o produto viram um módulo TS; o pacote INTEIRO
 * entra no prefixo congelado do prompt (D107) e uma busca BM25 em memória
 * devolve a fatia certa com o `href` da tela onde o assunto mora (D123).
 *
 * ⚠️ POR QUE BUSCAR SE O PACOTE JÁ ESTÁ NO PROMPT: o `href`. O modelo tem o
 * texto todo à disposição e ainda assim não pode INVENTAR o link, porque link
 * alucinado é 404 na cara do usuário. O executor devolve o `href` que está no
 * pacote; o modelo cita o que recebeu.
 *
 * ⚠️ SEM EMBEDDINGS, E ISSO É DECISÃO (D106): 25 fatias curtas sobre um produto
 * que a própria equipe escreveu não têm problema de escala. Banco vetorial
 * introduziria um índice para reconstruir a cada deploy, que dessincroniza do
 * produto sem ninguém notar.
 */
import { FATIAS_COMPILADAS } from "./pacote.generated";
import type { AchadoDeAjuda, FatiaCompilada, FatiaDeAjuda } from "./tipos";

export type { AchadoDeAjuda, FatiaCompilada, FatiaDeAjuda, UsoDaFatia } from "./tipos";

/** Todas as fatias, na ordem alfabética que o compilador congelou. */
export const FATIAS: readonly FatiaCompilada[] = FATIAS_COMPILADAS;

/**
 * As fatias que a busca devolve. `href` já estreitado para `string`.
 *
 * O compilador reprova fatia de ajuda sem `href`, então este `filter` não
 * esconde nada: ele apenas conta ao compilador o que o script já garantiu.
 */
export const FATIAS_DE_AJUDA: readonly FatiaDeAjuda[] = FATIAS.filter(
  (f): f is FatiaDeAjuda => f.uso === "ajuda" && f.href !== null,
);

/** As fatias que existem só para o prompt: voz, registros de cargo e recusas. */
export const FATIAS_DE_PROMPT: readonly FatiaCompilada[] = FATIAS.filter(
  (f) => f.uso === "prompt",
);

/* ── A medida do pacote ───────────────────────────────────────────────── */

/**
 * Estimativa de tokens de um texto.
 *
 * ☠️ É ESTIMATIVA, e o número que ela produz decide um teste — então o método
 * está escrito aqui em vez de virar folclore. Quatro caracteres por token é a
 * regra de bolso da indústria e erra para pt-BR em torno de 10 a 15% (acentos
 * e palavras longas custam mais que em inglês). A faixa da D107 (4.500 a
 * 12.000) tem folga suficiente para absorver esse erro nos dois sentidos: o
 * piso REAL que importa é 4.096, o do cache, e 4.500 já é o piso com margem.
 *
 * ⚠️ NÃO troque por um tokenizador de verdade sem medir antes: os dois
 * provedores tokenizam DIFERENTE, o número passaria a depender de qual está
 * configurado, e um teste de tamanho que muda de resultado por variável de
 * ambiente é pior que uma estimativa honesta.
 */
export function estimarTokens(texto: string): number {
  return Math.ceil(texto.length / 4);
}

/**
 * O pacote inteiro como texto, na ordem congelada.
 *
 * ⚠️ É ESTE texto que entra no prefixo do prompt, e é ele que o teste de
 * tamanho mede. Montar em dois lugares diferentes seria a forma clássica de o
 * teste medir uma coisa e o prompt mandar outra.
 */
export function textoDoPacote(): string {
  return FATIAS.map((f) => `## ${f.titulo}\n\n${f.texto}`).join("\n\n");
}

/* ── A busca ──────────────────────────────────────────────────────────── */

/**
 * Palavras que não discriminam nada em pt-BR.
 *
 * Lista curta de propósito: o corte que realmente importa é o do
 * `LIMITE_DE_DF` abaixo, que sai do próprio corpus e não de uma lista que
 * alguém precisa lembrar de atualizar.
 */
const VAZIAS = new Set([
  "que", "com", "como", "para", "por", "uma", "uns", "umas", "dos", "das",
  "nos", "nas", "pelo", "pela", "meu", "minha", "seu", "sua", "isso", "isto",
  "aqui", "ali", "onde", "quando", "qual", "quais", "quem", "nao", "sim",
  "mas", "porque", "sobre", "esse", "essa", "este", "esta", "aquele", "aquela",
  "ser", "estar", "tem", "ter", "faz", "fazer", "fiz", "vai", "dar",
  "mais", "menos", "muito", "pouco", "todo", "toda", "todos", "todas",
  "ele", "ela", "eles", "elas", "voce", "voces", "meus", "minhas",
  /* Cortesia e interjeição. Entram aqui porque não são vocabulário do produto
     em NENHUMA leitura — ao contrário de "conta", "dia" e "sistema", que
     parecem ruído e são palavra de negócio ("contas a vencer", "próximos
     dias"). A régua para entrar nesta lista é essa, e não "apareceu numa
     consulta ruim". */
  "bom", "boa", "tudo", "bem", "obrigado", "obrigada", "favor", "oi", "ola",
]);

/**
 * Tamanho a que todo termo é truncado, depois de tirados os acentos.
 *
 * ☠️ É UM RADICALIZADOR POBRE, E DE PROPÓSITO. "cadastro" e "cadastre" só se
 * encontram se alguma coisa os aproximar, e um radicalizador de verdade para
 * pt-BR (RSLP) seria dependência nova num pacote de produção para resolver 25
 * documentos. Truncar em 6 aproxima os pares que importam aqui
 * (cadastr-, pacient-, assinat-, agend-, financ-) e é determinístico.
 *
 * ⚠️ O custo está medido e aceito: ele funde "consulta" com "consultório"
 * (`consul`). Neste corpus a fusão ajuda mais do que atrapalha, porque os dois
 * falam do mesmo assunto. Em outro corpus poderia não ser assim.
 */
const RADICAL = 6;

function normalizar(texto: string): string[] {
  return texto
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter((t) => t.length >= 3 && !VAZIAS.has(t))
    .map((t) => t.slice(0, RADICAL));
}

/**
 * O TÍTULO PESA 3 no índice.
 *
 * Quem pergunta "como vejo a agenda no celular" está descrevendo o TÍTULO da
 * fatia, não o corpo dela. Sem o peso, a fatia longa que MENCIONA o assunto
 * ganha da fatia curta que É sobre o assunto.
 */
const PESO_DO_TITULO = 3;

interface DocumentoIndexado {
  readonly fatia: FatiaDeAjuda;
  readonly frequencias: ReadonlyMap<string, number>;
  readonly tamanho: number;
}

/**
 * O índice, montado UMA vez na carga do módulo.
 *
 * São 25 documentos curtos: montar na carga custa menos que a primeira busca e
 * tira qualquer estado mutável do caminho da requisição.
 */
const DOCUMENTOS: readonly DocumentoIndexado[] = FATIAS_DE_AJUDA.map((fatia) => {
  const doTitulo: string[] = [];
  for (let i = 0; i < PESO_DO_TITULO; i += 1) doTitulo.push(...normalizar(fatia.titulo));
  const termos = [...doTitulo, ...normalizar(fatia.texto)];

  const frequencias = new Map<string, number>();
  for (const termo of termos) frequencias.set(termo, (frequencias.get(termo) ?? 0) + 1);
  return { fatia, frequencias, tamanho: termos.length };
});

const N = DOCUMENTOS.length;
const TAMANHO_MEDIO = N === 0 ? 0 : DOCUMENTOS.reduce((s, d) => s + d.tamanho, 0) / N;

/** Em quantos documentos cada termo aparece. */
const DF = new Map<string, number>();
for (const doc of DOCUMENTOS) {
  for (const termo of doc.frequencias.keys()) DF.set(termo, (DF.get(termo) ?? 0) + 1);
}

/**
 * Termo presente em mais da METADE do pacote não discrimina nada.
 *
 * ☠️ É ESTA a trava do AC-3.1.4, e ela é melhor que uma lista de palavras
 * vazias porque sai do CORPUS: "clínica", "paciente" e "sistema" aparecem em
 * quase toda fatia deste pacote e nenhuma lista genérica de pt-BR as teria.
 * Sem o corte, "me fala da clínica" casaria com tudo e a busca devolveria a
 * fatia mais próxima com score baixo, que é exatamente como um assistente
 * passa a inventar com confiança.
 *
 * ⚠️ O termo comum continua PONTUANDO (o BM25 já o desvaloriza pelo IDF); o
 * que ele não pode é ser a ÚNICA razão de um resultado existir.
 */
const LIMITE_DE_DF = 0.5;

function discrimina(termo: string): boolean {
  const df = DF.get(termo);
  return df !== undefined && df <= N * LIMITE_DE_DF;
}

const K1 = 1.2;
const B = 0.75;

function idf(termo: string): number {
  const df = DF.get(termo) ?? 0;
  if (df === 0) return 0;
  // Variante "plus": nunca negativa, então termo comum não SUBTRAI score.
  return Math.log(1 + (N - df + 0.5) / (df + 0.5));
}

/**
 * Quanto do score do primeiro um resultado precisa ter para aparecer.
 *
 * O rabo de resultados fracos é o que faz o modelo citar a fatia errada com
 * convicção. Trinta por cento corta o rabo sem apertar o caso legítimo em que
 * duas fatias falam do mesmo assunto (o financeiro e o glossário dele, por
 * exemplo, ficam as duas).
 */
const CORTE_RELATIVO = 0.3;

/**
 * Busca lexical no pacote. Lista VAZIA quando nada casa (AC-3.1.4).
 *
 * ☠️ NUNCA devolva "a mais próxima" quando o score é baixo. A ausência de
 * resposta é informação: ela faz o modelo dizer que não sabe (D124), que é o
 * comportamento certo. O resultado fraco faz o oposto, e com confiança.
 */
export function buscarNoConhecimento(pergunta: string, limite = 3): AchadoDeAjuda[] {
  const termos = normalizar(pergunta);
  if (termos.length === 0) return [];

  // Nenhum termo que discrimine = a pergunta não é sobre nada deste pacote.
  if (!termos.some(discrimina)) return [];

  const pontuados = DOCUMENTOS.map((doc) => {
    let score = 0;
    for (const termo of termos) {
      const tf = doc.frequencias.get(termo);
      if (!tf) continue;
      const norma = 1 - B + (B * doc.tamanho) / (TAMANHO_MEDIO || 1);
      score += idf(termo) * ((tf * (K1 + 1)) / (tf + K1 * norma));
    }
    return { fatia: doc.fatia, score };
  }).filter((a) => a.score > 0);

  if (pontuados.length === 0) return [];

  pontuados.sort((a, b) => b.score - a.score || a.fatia.id.localeCompare(b.fatia.id));
  const melhor = pontuados[0];
  if (!melhor) return [];
  const corte = melhor.score * CORTE_RELATIVO;
  return pontuados.filter((a) => a.score >= corte).slice(0, limite);
}
