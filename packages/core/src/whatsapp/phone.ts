/**
 * Telefone brasileiro → identidade no WhatsApp.
 *
 * O banco guarda o telefone como o `PhoneSchema` de @repo/contracts normaliza:
 * só dígitos, 10 ou 11, **sem DDI** ("11987654321"). A Meta identifica o
 * usuário pelo `wa_id`, que é E.164 sem o "+" e **com DDI** ("5511987654321").
 * Comparar os dois exige normalizar, e no Brasil isso não é trivial:
 *
 * 1. **9º dígito.** Celulares ganharam um "9" na frente do assinante (8 → 9
 *    dígitos). Cadastro antigo pode estar sem ele, e a Meta às vezes devolve o
 *    `wa_id` na forma curta. Por isso a comparação nunca é igualdade simples:
 *    `waIdCandidates` gera as duas formas e o chamador casa por qualquer uma.
 * 2. **Fixo não recebe WhatsApp.** Telefone de 10 dígitos cujo assinante começa
 *    em 2-5 é fixo — mandar lembrete para ele queima mensagem paga e nunca é
 *    lido. `isMobileBR` é o gate que o sweeper usa antes de enfileirar.
 *
 * Tudo aqui é função pura: zero rede, zero env, 100% testável.
 */

const BR_COUNTRY_CODE = "55";

/** Menor DDD válido no Brasil (11 = São Paulo). Não existe DDD < 11. */
const MIN_AREA_CODE = 11;

export interface BrazilianPhone {
  /** DDD, sempre 2 dígitos. */
  areaCode: string;
  /** Assinante sem DDD: 8 dígitos (forma antiga/fixo) ou 9 (celular atual). */
  subscriber: string;
  /** `true` quando o número recebe WhatsApp (celular). */
  mobile: boolean;
}

/**
 * Normaliza qualquer forma de entrada — com máscara, com "+55", com ou sem o
 * 9º dígito — para as partes canônicas. Retorna `null` quando o número não é
 * um telefone brasileiro plausível (o chamador decide o que fazer com isso).
 */
export function parseBrazilianPhone(raw: string | null | undefined): BrazilianPhone | null {
  if (!raw) return null;

  let digits = raw.replace(/\D/g, "");

  // DDI presente: 55 + 10 (fixo/celular antigo) ou 55 + 11 (celular atual).
  if (digits.startsWith(BR_COUNTRY_CODE) && (digits.length === 12 || digits.length === 13)) {
    digits = digits.slice(BR_COUNTRY_CODE.length);
  }

  if (digits.length !== 10 && digits.length !== 11) return null;

  const areaCode = digits.slice(0, 2);
  const subscriber = digits.slice(2);

  if (Number(areaCode) < MIN_AREA_CODE) return null;

  if (subscriber.length === 9) {
    // Assinante de 9 dígitos SEMPRE começa com 9 — se não começa, é lixo.
    if (subscriber[0] !== "9") return null;
    return { areaCode, subscriber, mobile: true };
  }

  // 8 dígitos: 2-5 é fixo; 6-9 é celular na forma anterior ao 9º dígito.
  const mobile = ["6", "7", "8", "9"].includes(subscriber[0] ?? "");
  return { areaCode, subscriber, mobile };
}

/** O número recebe WhatsApp? Fixo e entrada inválida retornam `false`. */
export function isMobileBR(raw: string | null | undefined): boolean {
  return parseBrazilianPhone(raw)?.mobile ?? false;
}

/**
 * Forma canônica E.164 para **enviar** pela Meta: celular sempre com o 9º
 * dígito. Retorna `null` para entrada inválida.
 */
export function toE164BR(raw: string | null | undefined): string | null {
  const phone = parseBrazilianPhone(raw);
  if (!phone) return null;

  const subscriber =
    phone.mobile && phone.subscriber.length === 8 ? `9${phone.subscriber}` : phone.subscriber;

  return `+${BR_COUNTRY_CODE}${phone.areaCode}${subscriber}`;
}

/**
 * Todas as formas de `wa_id` sob as quais a Meta pode se referir a este
 * telefone — com e sem o 9º dígito, sem "+".
 *
 * Existe porque a igualdade simples falha: um paciente cadastrado com
 * "11987654321" pode chegar no webhook como `551187654321`. Casar por
 * `includes` nesta lista cobre os dois sentidos.
 */
export function waIdCandidates(raw: string | null | undefined): string[] {
  const phone = parseBrazilianPhone(raw);
  if (!phone) return [];

  const prefix = `${BR_COUNTRY_CODE}${phone.areaCode}`;
  const { subscriber, mobile } = phone;

  if (!mobile) return [`${prefix}${subscriber}`];

  const withNine = subscriber.length === 9 ? subscriber : `9${subscriber}`;
  const withoutNine = withNine.slice(1);

  return [`${prefix}${withNine}`, `${prefix}${withoutNine}`];
}

/** O `wa_id` que chegou no webhook corresponde a este telefone cadastrado? */
export function matchesWaId(raw: string | null | undefined, waId: string): boolean {
  const normalized = waId.replace(/\D/g, "");
  if (!normalized) return false;
  return waIdCandidates(raw).includes(normalized);
}
