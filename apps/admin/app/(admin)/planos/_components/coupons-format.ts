import type { AdminCouponRow } from "@repo/contracts";
import type { AdminActionErrorCode } from "@/lib/actions/clients";

/**
 * Vocabulário COMPARTILHADO da seção de cupons (Sprint 4, Feature 4.2).
 *
 * Sem `"use client"` e sem `"use server"` de propósito: os mesmos formatadores
 * são usados pelo server component da tabela e pelo client component do
 * diálogo. É a única forma de a frase da confirmação e a frase da linha da
 * tabela serem, literalmente, a mesma string — que é o contrato que
 * `resumoDoCupom` (em `@repo/contracts/coupon`) assume ao morar no contrato em
 * vez de morar na tela.
 */

/**
 * Data do cupom, no fuso da empresa.
 *
 * `timeZone` explícito porque a Vercel roda em UTC: sem ele, um `redeemBy`
 * gravado às 23:59:59 de São Paulo apareceria como o DIA SEGUINTE na tela
 * (foi o B9 do `apps/web`, em documento assinado). Locale explícito pelo mesmo
 * motivo — o locale do container não é o do usuário.
 */
const DATA_FMT = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  timeZone: "America/Sao_Paulo",
});

/**
 * ISO 8601 → "31/12/2026". É a função que vai como `formatarData` para
 * `resumoDoCupom`.
 *
 * Data ilegível NÃO estoura: `validoAte` vem do Stripe e `criadoEm` vem do
 * relógio de um navegador que não controlamos. Uma exceção aqui derrubaria a
 * seção inteira por causa de um campo decorativo de uma linha.
 */
export function formatarDataDoCupom(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "data inválida" : DATA_FMT.format(d);
}

/** Centavos → "R$ 1.234,56", no mesmo formato manual do contrato. */
export function formatarCentavosDoCupom(centavos: number): string {
  const inteiro = Math.trunc(centavos / 100);
  const resto = String(Math.abs(centavos) % 100).padStart(2, "0");
  const milhares = String(inteiro).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `R$ ${milhares},${resto}`;
}

/**
 * O cupom já passou do prazo?
 *
 * Recebe "agora" como parâmetro — mesma disciplina de `redeemByNoPassado` no
 * contrato: nenhum `Date.now()` escondido, e duas linhas do mesmo render nunca
 * enxergam relógios diferentes.
 */
export function cupomExpirado(cupom: AdminCouponRow, agora: Date): boolean {
  if (cupom.validoAte === null) return false;
  const prazo = new Date(cupom.validoAte).getTime();
  if (Number.isNaN(prazo)) return false;
  return prazo < agora.getTime();
}

/** O teto de resgates foi atingido? Um cupom cheio não resgata mais nada. */
export function cupomEsgotado(cupom: AdminCouponRow): boolean {
  return cupom.maxResgates !== null && cupom.resgates >= cupom.maxResgates;
}

/* ── Erros: TÍTULO por código, nunca um banner genérico ───────────────────── */

/**
 * O título do erro, por CÓDIGO.
 *
 * A mensagem em si vem do servidor (é ela que sabe o detalhe); o que a tela
 * acrescenta é a MOLDURA — e ela é diferente por código porque a providência é
 * diferente. Um título único para os sete faria a pessoa reenviar em três
 * situações onde reenviar é o pior desfecho possível:
 *
 *   - `bad_gateway` .. o Stripe falhou e NADA foi alterado. Reenviar é seguro,
 *                      e é o que a pessoa deve fazer — mas ela precisa saber
 *                      que não criou nada, senão fica com medo de duplicar.
 *   - `rate_limit` ... nada falhou e nada se perdeu. Reenviar AGORA só piora;
 *                      esperar resolve sozinho.
 *   - `conflict` ..... o formulário está perfeito e o mundo é que já tem esse
 *                      código. Não há campo para consertar — há outro código a
 *                      escolher.
 *   - `internal` ..... na criação, é o ÓRFÃO: o cupom PODE existir. É o único
 *                      caso em que a tela esconde o botão de tentar de novo.
 */
export const COUPON_ERROR_TITLE: Record<AdminActionErrorCode, string> = {
  validation: "Confira os dados do cupom",
  not_found: "Esse cupom não existe mais",
  unprocessable: "Esse valor não dá para aceitar",
  conflict: "Esse código já está em uso",
  bad_gateway: "O Stripe falhou — nada foi alterado",
  rate_limit: "Muitas ações seguidas — nada se perdeu",
  internal: "Não conseguimos concluir",
};

/**
 * Repetir a operação é seguro depois deste erro?
 *
 * `internal` na CRIAÇÃO é o caso do órfão (`createCoupon`, passo 5): o cupom
 * pode ter nascido no Stripe e a auditoria não gravou. Repetir com um carimbo
 * novo criaria um SEGUNDO desconto ativo — por isso a tela tira o botão de
 * confirmar do caminho e manda conferir a lista, que é o que a própria
 * mensagem do servidor pede.
 */
export function reenvioSeguroDepoisDe(code: AdminActionErrorCode): boolean {
  return code !== "internal";
}
