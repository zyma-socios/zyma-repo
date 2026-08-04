import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Token anti-spam do formulário de contato (B45).
 *
 * Objetivo: barrar bot sem serviço externo (sem Upstash, sem captcha). O
 * servidor assina o instante em que renderizou o formulário; ao receber o
 * POST, confere quanto tempo passou. Bot que posta instantaneamente cai em
 * `too_fast`; bot que forja o carimbo não tem o segredo e cai em `forged`.
 *
 * Stateless de propósito: a assinatura HMAC carrega o próprio `issuedAtMs`,
 * então funciona entre instâncias serverless sem store compartilhado — o que
 * o rate-limit em `Map` (per-instância) não consegue. O `Map` continua como
 * barreira secundária barata.
 *
 * Estas funções são PURAS (recebem `secret` e `nowMs` por parâmetro): não leem
 * env nem relógio, para serem testáveis sem tocar em infra. A leitura do env
 * mora em `getContactFormSecret`, abaixo. Server-only: usa `node:crypto` e por
 * isso NÃO é reexportado pelo barrel `index.ts` (o formulário é um client
 * component e não pode arrastar `node:crypto` para o bundle do browser).
 */

/** Piso de tempo de preenchimento: humano não completa o formulário em <2s. */
export const MIN_CONTACT_FILL_MS = 2_000;

/** Validade do token: 1h. Recarregar a página gera um novo. */
export const CONTACT_TOKEN_MAX_AGE_MS = 60 * 60 * 1_000;

export type ContactTokenStatus = "ok" | "forged" | "too_fast" | "expired";

/** HMAC-SHA256 do instante, em hex. */
function signature(issuedAtMs: number, secret: string): string {
  return createHmac("sha256", secret).update(String(issuedAtMs)).digest("hex");
}

/**
 * Gera o token opaco `${issuedAtMs}.${hmac}`. Chamado no servidor, no render
 * do formulário. O cliente só carrega a string e a devolve no POST.
 */
export function signContactToken(issuedAtMs: number, secret: string): string {
  return `${issuedAtMs}.${signature(issuedAtMs, secret)}`;
}

/**
 * Verifica o token no servidor. Não confia em nada do cliente: primeiro
 * valida a assinatura (comparação em tempo constante), só depois olha o tempo.
 *
 * - `forged`: ausente, malformado ou assinatura inválida — inclui token vazio.
 * - `too_fast`: assinatura ok, mas veio rápido demais (bot).
 * - `expired`: assinatura ok, mas velho demais (página aberta há horas).
 * - `ok`: assinado por nós e dentro da janela.
 */
export function verifyContactToken(
  token: string | undefined | null,
  secret: string,
  nowMs: number,
): { status: ContactTokenStatus } {
  if (typeof token !== "string" || token.length === 0) {
    return { status: "forged" };
  }

  const dot = token.indexOf(".");
  if (dot <= 0) return { status: "forged" };

  const issuedRaw = token.slice(0, dot);
  const providedSig = token.slice(dot + 1);
  const issuedAtMs = Number(issuedRaw);
  // `issuedRaw` precisa ser um inteiro limpo: `Number` aceita "1e3", " 12 " e
  // outros formatos que não sairiam de `signContactToken`. Recusa qualquer
  // coisa que não bata exatamente com o número reconstruído.
  if (!Number.isInteger(issuedAtMs) || String(issuedAtMs) !== issuedRaw) {
    return { status: "forged" };
  }

  const expectedSig = signature(issuedAtMs, secret);
  // `timingSafeEqual` exige buffers do mesmo tamanho; tamanhos diferentes já
  // são prova de adulteração e não vazam timing útil.
  const a = Buffer.from(providedSig, "hex");
  const b = Buffer.from(expectedSig, "hex");
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return { status: "forged" };
  }

  const age = nowMs - issuedAtMs;
  if (age > CONTACT_TOKEN_MAX_AGE_MS) return { status: "expired" };
  // Carimbo no futuro (age negativo) também cai aqui: só bate se veio do nosso
  // segredo, e mesmo assim é rápido/impossível demais para ser humano.
  if (age < MIN_CONTACT_FILL_MS) return { status: "too_fast" };
  return { status: "ok" };
}

/**
 * Segredo de assinatura, lido do ambiente. Server-only.
 *
 * Sem `CONTACT_FORM_SECRET`, NÃO quebra: cai num fallback fixo e avisa UMA vez.
 * O fallback mantém o check funcional em dev/preview, mas é público (está no
 * código) — em produção o env DEVE ser setado para a assinatura valer entre
 * instâncias e não ser forjável.
 */
const FALLBACK_SECRET = "zyma-contact-form-fallback-secret-set-env-in-prod";
let warnedMissingSecret = false;

export function getContactFormSecret(): string {
  const secret = process.env.CONTACT_FORM_SECRET;
  if (secret) return secret;
  if (!warnedMissingSecret) {
    warnedMissingSecret = true;
    console.warn(
      "[contact-token] CONTACT_FORM_SECRET ausente — usando fallback público. " +
        "Em produção, defina CONTACT_FORM_SECRET para o check anti-spam valer entre instâncias.",
    );
  }
  return FALLBACK_SECRET;
}
