import {
  IntentExtractionResultSchema,
  type IntentExtractionRequest,
  type IntentExtractionResult,
} from "@repo/contracts";
import type { IntentPort } from "../ports/intent";
import { isAffirmative, isNegative } from "../whatsapp/affirmation";

/**
 * IntentPort determinístico para dev e teste — sem rede, sem chave.
 *
 * Não é um segundo provedor: é o dublê que permite rodar o fluxo inteiro
 * (webhook → intenção → disponibilidade → resposta) numa máquina sem
 * `DEEPSEEK_API_KEY`, do mesmo jeito que o `StubLLMAdapter` faz pelo scribe.
 *
 * Cobre só o que dá para cobrir sem modelo de linguagem: as respostas puras
 * que o matcher determinístico já reconhece, e uma hora explícita no texto.
 * Qualquer outra coisa sai como ambígua — que é exatamente o comportamento
 * seguro (o fluxo pergunta de volta em vez de supor).
 */

/**
 * Formas de hora que o stub reconhece, em ordem de tentativa. Exigem marcador
 * explícito ("às", "h" ou ":") de propósito: um número solto ("sou o paciente
 * 2") viraria 02:00, e o modo de falha seguro é sair ambíguo e perguntar.
 */
const TIME_PATTERNS = [
  // (?:^|\s) e não \b: "à" não é caractere de palavra em ASCII, então não
  // existe fronteira entre o espaço e o "à" de "às".
  /(?:^|\s)[àa]s\s*(\d{1,2})(?::(\d{2}))?/i, // às 16 · às 16:30
  /\b(\d{1,2}):(\d{2})\b/, // 16:30
  /\b(\d{1,2})()\s*h(?:oras|rs)?\b/i, // 16h · 16 horas
];

// Sem \b no fim: \b é ASCII, e entre "ã" e "?" não existe fronteira de palavra.
const MORNING = /manh[ãa]/i;
const AFTERNOON = /\btarde/i;
const EVENING = /\bnoite/i;

// Sem \b no fim: são prefixos — "remarc" precisa casar dentro de "remarcar".
const RESCHEDULE_HINT =
  /\b(remarc|reagend|adiar|antecipar|mudar|trocar|outro dia|outro hor[áa]rio|pode ser|d[áa] pra)/i;

export class StubIntentAdapter implements IntentPort {
  async extract(request: IntentExtractionRequest): Promise<IntentExtractionResult> {
    return IntentExtractionResultSchema.parse(classify(request));
  }
}

function classify(request: IntentExtractionRequest): IntentExtractionResult {
  const { message } = request;

  if (isAffirmative(message)) {
    return { intent: "CONFIRMAR", date: null, time: null, period: null, ambiguous: false };
  }

  if (isNegative(message)) {
    return { intent: "CANCELAR", date: null, time: null, period: null, ambiguous: false };
  }

  const time = extractTime(message);
  const period = extractPeriod(message);
  const wantsReschedule = RESCHEDULE_HINT.test(message) || time !== null || period !== null;

  if (!wantsReschedule) {
    return { intent: "OUTRO", date: null, time: null, period: null, ambiguous: true };
  }

  // O stub não resolve "quinta" — data fica nula e o fluxo pergunta de volta.
  return {
    intent: "REMARCAR",
    date: null,
    time,
    period,
    ambiguous: time === null && period === null,
  };
}

function extractTime(message: string): string | null {
  for (const pattern of TIME_PATTERNS) {
    const match = pattern.exec(message);
    if (!match) continue;

    const hour = Number(match[1]);
    const minute = Number(match[2] || "0");
    if (Number.isNaN(hour) || hour > 23 || minute > 59) continue;

    return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
  }
  return null;
}

function extractPeriod(message: string): IntentExtractionResult["period"] {
  if (MORNING.test(message)) return "MANHA";
  if (AFTERNOON.test(message)) return "TARDE";
  if (EVENING.test(message)) return "NOITE";
  return null;
}
