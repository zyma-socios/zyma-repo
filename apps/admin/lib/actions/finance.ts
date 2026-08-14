"use server";

import { revalidatePath } from "next/cache";
import {
  CriarLancamentoSchema,
  EstornarLancamentoSchema,
  PeriodoSchema,
  RegistrarRepasseSchema,
  intervaloDoPeriodo,
  margemEmPontos,
  montarRelatorio,
  type Relatorio,
} from "@repo/contracts";
import { requireAdminContext } from "@/lib/admin-context";
import {
  StripeAdminError,
  getStripeMode,
  listarFaturasPagas,
} from "@/lib/stripe-admin";
import { capturarFalha } from "@/lib/observability";
import {
  ADMIN_COUPON_LIST_LIMIT,
  ADMIN_COUPON_RECONCILE_LIMIT,
  ADMIN_COUPON_WRITE_LIMIT,
  ADMIN_RATE_LIMIT_MSG,
  rateLimit,
} from "@/lib/rate-limit";
import {
  LancamentoJaEstornadoError,
  consumoDeIaNoPeriodo,
  criarLancamento,
  estornarLancamento,
  importarReceitaDoStripe,
  inicioDaBuscaDeFaturas,
  readLancamentosDoPeriodo,
  readRepassesDoPeriodo,
  type LancamentoNaTela,
  registrarRepasse,
} from "@/lib/business-data-access";
import type { AdminActionResult } from "./clients";

/*
 * Reexportado para os componentes da aba: eles não podem importar de
 * `business-data-access` (o guard `check-admin-access.mjs` reserva aquele
 * módulo para quem toca `@repo/db`), e o tipo é a forma do que esta action
 * devolve.
 */
export type { LancamentoNaTela } from "@/lib/business-data-access";

/**
 * As três escritas do Financeiro da Zyma (Sprint 9, features 9.3 e 9.5).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * O QUE ESTE ARQUIVO NÃO FAZ, E É DE PROPÓSITO
 *
 * Não lança RECEITA. Ela vem das faturas pagas do Stripe (9.2), e o contrato
 * recusa `ASSINATURA` lançada à mão — deixar um humano digitar receita abriria
 * a porta para o relatório divergir do que o Stripe cobrou, que é justamente o
 * erro que a escolha da D68 existe para não cometer.
 *
 * Não CALCULA repasse. Distribuição de lucros e pró-labore têm tratamento
 * fiscal distinto no Brasil; a tela registra o que já foi repassado e para aí.
 *
 * Não APAGA lançamento. Estorna — e o estorno exige motivo. Livro-caixa em que
 * se apaga linha não serve para transparência entre sócios.
 *
 * ⚠️ `requireAdminContext()` fica FORA de todo `try/catch`: ele sinaliza a
 * ausência de sessão com `redirect()` (exceção de controle do Next), e engoli-la
 * num catch transformaria "sem sessão" em "erro interno".
 */

/** Namespace próprio: o teto do financeiro não divide balde com cupom. */
const chave = (acao: string, adminUserId: string) => `financeiro:${acao}:${adminUserId}`;

function limiteEstourado<T>(): AdminActionResult<T> {
  return { ok: false, code: "rate_limit", error: ADMIN_RATE_LIMIT_MSG };
}

export async function criarLancamentoAction(
  input: unknown,
): Promise<AdminActionResult<{ entryId: string }>> {
  const ctx = await requireAdminContext();
  if (!rateLimit(chave("lancar", ctx.adminUserId), ADMIN_COUPON_WRITE_LIMIT)) {
    return limiteEstourado();
  }

  const parsed = CriarLancamentoSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      code: "validation",
      // A mensagem do Zod VAI para a tela aqui, ao contrário do resto do painel.
      // As regras deste formulário são de NEGÓCIO ("assinatura é receita, o
      // resto é custo"), e um "dados inválidos" genérico deixaria a pessoa
      // adivinhando qual das duas datas ou qual categoria recusou.
      error: parsed.error.issues[0]?.message ?? "Dados inválidos para o lançamento.",
    };
  }
  const d = parsed.data;

  try {
    const { id } = await criarLancamento({
      adminUserId: ctx.adminUserId,
      kind: d.kind,
      category: d.category,
      amountCents: d.amountCents,
      description: d.description,
      supplier: d.supplier,
      competenceDate: new Date(d.competenceDate),
      cashDate: new Date(d.cashDate),
    });
    revalidatePath("/financeiro");
    return { ok: true, data: { entryId: id } };
  } catch (error) {
    await capturarFalha("[admin] criarLancamento falhou", error, {
      kind: d.kind,
      category: d.category,
    });
    return { ok: false, code: "internal", error: "Não foi possível criar o lançamento." };
  }
}

export async function estornarLancamentoAction(
  input: unknown,
): Promise<AdminActionResult<{ estornado: true }>> {
  const ctx = await requireAdminContext();
  if (!rateLimit(chave("estornar", ctx.adminUserId), ADMIN_COUPON_WRITE_LIMIT)) {
    return limiteEstourado();
  }

  const parsed = EstornarLancamentoSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      code: "validation",
      error: parsed.error.issues[0]?.message ?? "Dados inválidos para o estorno.",
    };
  }

  try {
    await estornarLancamento({
      adminUserId: ctx.adminUserId,
      entryId: parsed.data.entryId,
      voidReason: parsed.data.voidReason,
    });
    revalidatePath("/financeiro");
    return { ok: true, data: { estornado: true } };
  } catch (error) {
    /*
     * Duplo-submit, ou dois admins ao mesmo tempo. O compare-and-swap do banco
     * recusou o segundo, e isso é 409 de NEGÓCIO — não 500. Dizer "erro
     * interno" aqui convidaria a pessoa a tentar de novo uma operação que já
     * aconteceu.
     */
    if (error instanceof LancamentoJaEstornadoError) {
      return { ok: false, code: "conflict", error: "Este lançamento já estava estornado." };
    }
    await capturarFalha("[admin] estornarLancamento falhou", error, {
      entryId: parsed.data.entryId,
    });
    return { ok: false, code: "internal", error: "Não foi possível estornar o lançamento." };
  }
}

export async function registrarRepasseAction(
  input: unknown,
): Promise<AdminActionResult<{ payoutId: string }>> {
  const ctx = await requireAdminContext();
  if (!rateLimit(chave("repasse", ctx.adminUserId), ADMIN_COUPON_WRITE_LIMIT)) {
    return limiteEstourado();
  }

  const parsed = RegistrarRepasseSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      code: "validation",
      error: parsed.error.issues[0]?.message ?? "Dados inválidos para o repasse.",
    };
  }
  const d = parsed.data;

  try {
    const { id } = await registrarRepasse({
      adminUserId: ctx.adminUserId,
      partner: d.partner,
      amountCents: d.amountCents,
      paidAt: new Date(d.paidAt),
      note: d.note,
    });
    revalidatePath("/financeiro");
    return { ok: true, data: { payoutId: id } };
  } catch (error) {
    await capturarFalha("[admin] registrarRepasse falhou", error, { partner: d.partner });
    return { ok: false, code: "internal", error: "Não foi possível registrar o repasse." };
  }
}

/* ── 9.2 — a receita que vem do Stripe ────────────────────────────────── */

export interface ReceitaSincronizada {
  criados: number;
  jaExistiam: number;
  /** `false` = o teto de páginas cortou a varredura. A tela é obrigada a dizer. */
  varreduraCompleta: boolean;
  modo: string;
}

/**
 * Traz as faturas PAGAS do Stripe para o livro-caixa (feature 9.2).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ POR QUE ISTO É UM BOTÃO, E NÃO UM WEBHOOK OU UM CRON
 *
 * O webhook do `apps/web` existe e trata assinatura; estender ele para gravar
 * no livro-caixa da EMPRESA misturaria dois domínios que a D68 separou de
 * propósito — um é por tenant e sob RLS, o outro não tem tenant nenhum. E cron
 * este projeto não tem: não há CI, e um agendador que ninguém observa é o tipo
 * de peça que falha em silêncio por seis meses.
 *
 * Botão é a escolha honesta enquanto o volume é este: quem abre o mês para
 * decidir repasse clica antes de olhar, e a data da última importação fica
 * visível na trilha. Quando virar volume de verdade, aí é decisão nova.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * CLICAR DUAS VEZES É SEGURO, E ISSO NÃO DEPENDE DESTE ARQUIVO
 *
 * O que impede a receita de dobrar é o índice único parcial em `externalRef`,
 * no banco. O teto aqui é contra gastar cota do Stripe à toa — não é a defesa
 * contra duplicata, e não deve ser confundido com ela.
 */
export async function importarReceitaAction(): Promise<AdminActionResult<ReceitaSincronizada>> {
  const ctx = await requireAdminContext();
  if (!rateLimit(chave("importar", ctx.adminUserId), ADMIN_COUPON_RECONCILE_LIMIT)) {
    return limiteEstourado();
  }

  try {
    /*
     * A janela começa no último lançamento vindo do Stripe, um dia para trás.
     * Repetir fatura é gratuito (o índice barra); PERDER uma é receita que some
     * do relatório sem ninguém notar — e o relatório é o que decide repasse.
     */
    const desde = await inicioDaBuscaDeFaturas();
    const varredura = await listarFaturasPagas(desde);

    const r = await importarReceitaDoStripe({
      adminUserId: ctx.adminUserId,
      faturas: varredura.faturas,
      varreduraCompleta: varredura.varreduraCompleta,
      modo: getStripeMode(),
    });

    revalidatePath("/financeiro");
    return { ok: true, data: { ...r, modo: getStripeMode() } };
  } catch (error) {
    /*
     * A mensagem do Stripe VAI para a tela quando ela nomeia a permissão que
     * falta (`invoices.read`). Trocá-la por "erro interno" mandaria alguém
     * caçar no log uma resposta que o próprio erro já dá — é a mesma conclusão
     * que a suspensão registrou no sprint 8.
     */
    if (error instanceof StripeAdminError) {
      await capturarFalha("[admin] importarReceita falhou no Stripe", error, {
        kind: error.kind,
      });
      return { ok: false, code: "internal", error: error.message };
    }
    await capturarFalha("[admin] importarReceita falhou", error);
    return {
      ok: false,
      code: "internal",
      error: "Não foi possível importar a receita do Stripe. Nenhum lançamento foi criado.",
    };
  }
}

/* ── 9.4 — os dois relatórios e a margem ──────────────────────────────── */

export interface PainelFinanceiro {
  periodo: string;
  /** Regime de COMPETÊNCIA — responde "o negócio dá lucro?". */
  dre: Relatorio;
  /** Regime de CAIXA — responde "sobrou dinheiro?". */
  dfc: Relatorio;
  /** `null` quando não há receita. Ver `margemEmPontos`. */
  margemEmPontos: number | null;
  /** Consumo de IA medido: queima de estoque, NÃO despesa. */
  consultasDeIa: number;
  /** Os lançamentos do mês, um a um — o agregado não substitui a lista. */
  lancamentos: LancamentoNaTela[];
  repasses: { id: string; partner: string; amountCents: number; paidAt: Date; note: string | null }[];
}

/**
 * O painel de um mês.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * OS DOIS RELATÓRIOS SAEM DOS MESMOS LANÇAMENTOS
 *
 * Uma leitura, duas montagens. Ler duas vezes abriria a porta para os dois
 * relatórios discordarem por terem visto o banco em instantes diferentes — e
 * discordância entre DRE e DFC é ESPERADA por regime, nunca por corrida.
 *
 * ⚠️ `consultasDeIa` vem junto e NÃO entra em nenhum dos dois. É queima de
 * estoque pré-pago: o dinheiro saiu na recarga, que já está lançada. Somar
 * contaria a mesma despesa duas vezes (decisão do dono, 13/08).
 */
export async function getPainelFinanceiro(
  rawPeriodo: unknown,
): Promise<AdminActionResult<PainelFinanceiro>> {
  const ctx = await requireAdminContext();
  /*
   * ⚠️ TETO NA LEITURA, e o motivo aqui não é custo de banco.
   *
   * Cada abertura grava `finance.viewed` numa tabela APPEND-ONLY. Segurar F5 na
   * navegação de mês — ou um link em loop — enche a trilha de auditoria com
   * milhares de linhas idênticas, e trilha inflada é trilha que ninguém lê:
   * o registro que importa some no meio do ruído. É o mesmo raciocínio que
   * `ADMIN_COUPON_LIST_LIMIT` usa nas listas do painel (B143).
   *
   * O teto é o de LISTA, não o de escrita: navegar entre meses é uso normal, e
   * dez aberturas em cinco minutos seria apertado demais para quem está
   * comparando julho com agosto.
   */
  if (!rateLimit(chave("painel", ctx.adminUserId), ADMIN_COUPON_LIST_LIMIT)) {
    return limiteEstourado();
  }

  const parsed = PeriodoSchema.safeParse(rawPeriodo);
  if (!parsed.success) {
    return { ok: false, code: "validation", error: "Período inválido — use AAAA-MM." };
  }
  const periodo = parsed.data;
  const { de, ate } = intervaloDoPeriodo(periodo);

  try {
    const [lancamentos, repasses, consultasDeIa] = await Promise.all([
      readLancamentosDoPeriodo({ adminUserId: ctx.adminUserId, de, ate }),
      readRepassesDoPeriodo({ de, ate }),
      consumoDeIaNoPeriodo(periodo),
    ]);

    const dre = montarRelatorio(lancamentos, periodo, "competencia");
    const dfc = montarRelatorio(lancamentos, periodo, "caixa");

    return {
      ok: true,
      data: {
        periodo,
        dre,
        dfc,
        margemEmPontos: margemEmPontos(dre),
        consultasDeIa,
        lancamentos,
        repasses,
      },
    };
  } catch (error) {
    await capturarFalha("[admin] getPainelFinanceiro falhou", error, { periodo });
    return { ok: false, code: "internal", error: "Não foi possível montar o financeiro." };
  }
}
