/**
 * Leitura determinística da resposta do paciente.
 *
 * **Por que isto não é trabalho do LLM.** A remarcação só é gravada no
 * `Appointment` depois de um "sim" explícito. Se essa decisão dependesse da
 * classificação do modelo, uma alucinação escreveria no banco — e o
 * enquadramento do projeto é o oposto: a IA auxilia, a decisão é humana e
 * verificável. Aqui o LLM não entra: é comparação de string, testável sem
 * chave de API e auditável linha a linha.
 *
 * **Por que exige correspondência exata.** "sim, mas às 16" contém "sim" e
 * NÃO é confirmação — é contraproposta. Qualquer casamento por substring
 * confirmaria o horário errado. Por isso a mensagem inteira, normalizada,
 * precisa ser uma das expressões conhecidas; qualquer conteúdo a mais faz cair
 * para o caminho do LLM (que extrai intenção) ou para tentativa frustrada.
 */

/** Marcas de acento que o NFD separa das letras. */
const COMBINING_MARKS = /[̀-ͯ]/g;

/** Seletores de variação (texto/emoji) e modificadores de tom de pele. */
const EMOJI_MODIFIERS = /︎|️|[\u{1F3FB}-\u{1F3FF}]/gu;

/**
 * minúsculas, sem acento, sem pontuação/emoji, espaços colapsados.
 * "Sim, confirmo!" → "sim confirmo"
 */
export function normalizeReply(text: string): string {
  return text
    .normalize("NFD")
    .replace(COMBINING_MARKS, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ") // pontuação e emoji viram espaço
    .replace(/\s+/g, " ")
    .trim();
}

/** Confirmações puras. Nada aqui pode admitir complemento. */
const AFFIRMATIVE = new Set([
  "sim",
  "s",
  "si",
  "sim sim",
  "isso",
  "isso mesmo",
  "confirmo",
  "confirmado",
  "confirmada",
  "confirmar",
  "sim confirmo",
  "pode ser",
  "pode sim",
  "pode",
  "ok",
  "okay",
  "ta",
  "ta bom",
  "ta certo",
  "tudo bem",
  "certo",
  "claro",
  "positivo",
  "combinado",
  "fechado",
  "beleza",
  "blz",
  "perfeito",
  "otimo",
  "por mim tudo bem",
  "por mim ok",
  "estarei la",
  "vou sim",
  "vou estar la",
  "confirmo presenca",
]);

/** Recusas puras — o paciente diz não, sem dizer o que quer no lugar. */
const NEGATIVE = new Set([
  "nao",
  "n",
  "nao posso",
  "nao vou poder",
  "nao consigo",
  "nao da",
  "nao vou",
  "nao poderei",
  "negativo",
  "infelizmente nao",
  "nao sera possivel",
  "cancela",
  "cancelar",
  "quero cancelar",
  "pode cancelar",
  "desmarcar",
  "quero desmarcar",
  "pode desmarcar",
]);

/**
 * Pedido de parar de receber mensagens — LGPD, vira `consent.revoked`.
 *
 * Note que "cancelar" ficou em NEGATIVE, não aqui: no contexto de um lembrete
 * de consulta, "cancelar" quer dizer cancelar a CONSULTA, não o canal. Quem
 * quer sair do canal escreve "parar", "sair" ou "não quero receber".
 */
const OPT_OUT = new Set([
  "parar",
  "pare",
  "stop",
  "sair",
  "descadastrar",
  "remover",
  "nao quero receber",
  "nao quero receber mensagens",
  "nao quero mais receber",
  "nao me mande mais mensagens",
  "nao envie mais mensagens",
]);

/** Emoji que valem por um "sim" quando vêm sozinhos na mensagem. */
const AFFIRMATIVE_EMOJI = ["\u{1F44D}", "\u{1F44C}", "✅", "☑", "✔"];

function isLoneEmoji(text: string, allowed: readonly string[]): boolean {
  const stripped = text.replace(EMOJI_MODIFIERS, "").trim();
  if (!stripped) return false;
  // Repetição ("👍👍") é ênfase, não conteúdo novo.
  return allowed.some((emoji) => stripped === emoji.repeat(stripped.length / emoji.length || 1));
}

/**
 * A mensagem é um "sim" e **nada além disso**?
 *
 * É o único predicado autorizado a destravar a gravação da remarcação.
 */
export function isAffirmative(text: string | null | undefined): boolean {
  if (!text) return false;
  if (isLoneEmoji(text, AFFIRMATIVE_EMOJI)) return true;
  return AFFIRMATIVE.has(normalizeReply(text));
}

/** A mensagem é uma recusa pura, sem contraproposta? */
export function isNegative(text: string | null | undefined): boolean {
  if (!text) return false;
  return NEGATIVE.has(normalizeReply(text));
}

/** O paciente pediu para sair do canal? */
export function isOptOut(text: string | null | undefined): boolean {
  if (!text) return false;
  return OPT_OUT.has(normalizeReply(text));
}
