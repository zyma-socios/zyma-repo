"use server";

import { revalidatePath } from "next/cache";
import {
  CriarLancamentoSchema,
  EstornarLancamentoSchema,
  InformarSaldoSchema,
  PeriodoSchema,
  RegistrarRepasseSchema,
  type CapitalDeGiro,
  intervaloDoPeriodo,
  margemEmPontos,
  montarCapitalDeGiro,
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
  custoMensalDeCaixa,
  estornarLancamento,
  importarReceitaDoStripe,
  informarSaldo,
  inicioDaBuscaDeFaturas,
  readLancamentosDoPeriodo,
  readRepassesDoPeriodo,
  readSaldoMaisRecente,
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
 * ⚠️ Não lança receita de `ASSINATURA` — e essa palavra é a correção do B211.
 *
 * Este parágrafo dizia "não lança RECEITA", ponto, e o arquivo passou a lançar
 * receita em 14/08 com a **D69**. Doc que contradiz o código no mesmo arquivo é
 * pior que doc ausente: a próxima pessoa acredita no texto e procura o bug em
 * outro lugar.
 *
 * O que a D69 decidiu: receita de **`CONTRATO_DIRETO`** entra à mão, porque
 * contrato fechado fora do Stripe não tem de onde ser importado — e sem ele o
 * relatório mostraria menos receita do que a empresa teve.
 *
 * `ASSINATURA` continua fechada, e o motivo é o da D68: ela vem das faturas
 * pagas do Stripe (9.2), e aquele número existe para BATER com o que o Stripe
 * cobrou. Deixar um humano digitá-lo abriria a porta para o relatório divergir
 * da cobrança — que é o erro que a escolha existe para não cometer. O contrato
 * recusa `ASSINATURA` lançada à mão.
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
  if (!(await rateLimit(chave("lancar", ctx.adminUserId), ADMIN_COUPON_WRITE_LIMIT))) {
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
  if (!(await rateLimit(chave("estornar", ctx.adminUserId), ADMIN_COUPON_WRITE_LIMIT))) {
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
  if (!(await rateLimit(chave("repasse", ctx.adminUserId), ADMIN_COUPON_WRITE_LIMIT))) {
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

/* ── 13 — o saldo em caixa, que é digitado ────────────────────────────── */

/**
 * Informa o saldo em caixa e a meta de folga (Sprint 13).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ ISTO NÃO É "ATUALIZAR O SALDO". É "REGISTRAR UMA OBSERVAÇÃO".
 *
 * A palavra está no nome, no botão e na trilha (`cash_balance_reported`, nunca
 * `updated`). Informar de novo cria linha nova e a anterior fica: é a série que
 * responde a pergunta por trás de "quanto tenho" — se o caixa cresce ou mingua.
 * O GRANT do `zyma_admin` é `SELECT, INSERT`, sem `UPDATE` e sem `DELETE`.
 *
 * ⚠️ A DATA QUE IMPORTA É A DO EXTRATO, não a da digitação. `observedAt` vem do
 * formulário e `createdAt` é carimbado pelo banco; conferir o extrato de sexta
 * na segunda produz um saldo de SEXTA, e fundir os dois faria toda leitura
 * derivada parecer mais fresca do que é.
 *
 * ⚠️ `requireAdminContext()` fica FORA do try/catch, como as irmãs: ele sinaliza
 * ausência de sessão com `redirect()`, e engoli-la num catch transformaria "sem
 * sessão" em "erro interno".
 */
export async function informarSaldoAction(
  input: unknown,
): Promise<AdminActionResult<{ balanceId: string }>> {
  const ctx = await requireAdminContext();
  /* Teto ANTES do parse — a lição do B143, mantida. */
  if (!(await rateLimit(chave("saldo", ctx.adminUserId), ADMIN_COUPON_WRITE_LIMIT))) {
    return limiteEstourado();
  }

  const parsed = InformarSaldoSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      code: "validation",
      error: parsed.error.issues[0]?.message ?? "Dados inválidos para o saldo.",
    };
  }
  const d = parsed.data;

  /*
   * ⚠️ O FUTURO É RECUSADO NA ACTION, e não no Zod (B291, a mesma forma).
   *
   * O schema garante que `observedAt` é uma data; ele não pode saber que dia é
   * hoje sem carimbar "agora" dentro de um schema — que é compartilhado com o
   * cliente e vira teste dependente de relógio. Aqui o servidor tem o relógio
   * que vale.
   *
   * E o estrago de aceitar é silencioso: um extrato datado de 2027 vira o "mais
   * recente" para sempre, e como não há `DELETE`, nenhuma observação futura
   * consegue substituí-lo até a data chegar.
   */
  const observedAt = new Date(d.observedAt);
  if (observedAt.getTime() > Date.now()) {
    return {
      ok: false,
      code: "validation",
      error:
        "A data do saldo está no futuro. Informe o dia a que o extrato se refere — e ele não pode ser depois de hoje.",
    };
  }

  try {
    const { id } = await informarSaldo({
      adminUserId: ctx.adminUserId,
      amountCents: d.amountCents,
      observedAt,
      metaMeses: d.metaMeses,
      note: d.note,
    });
    revalidatePath("/financeiro");
    return { ok: true, data: { balanceId: id } };
  } catch (error) {
    await capturarFalha("[admin] informarSaldo falhou", error, {
      /* Sem o valor: a mensagem de falha não precisa carregar o caixa da empresa. */
      observedAt: d.observedAt,
      metaMeses: d.metaMeses,
    });
    return { ok: false, code: "internal", error: "Não foi possível registrar o saldo." };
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
  if (!(await rateLimit(chave("importar", ctx.adminUserId), ADMIN_COUPON_RECONCILE_LIMIT))) {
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
  /**
   * O capital de giro (Sprint 13).
   *
   * ⚠️ ESTE CAMPO NÃO É DO PERÍODO SELECIONADO, e é o único assim neste
   * payload. "Quanto tem no banco" é uma pergunta de HOJE: navegar para julho
   * não faz o saldo voltar a julho. Ele viaja aqui, e não numa action própria,
   * porque a abertura desta tela já grava `finance.viewed` fail-closed — uma
   * segunda action significaria uma segunda linha de trilha por abertura da
   * MESMA tela, que é o ruído que o `readRegrasDeCusto` foi desenhado para
   * evitar.
   *
   * Quem renderiza é obrigado a mostrar a data da observação junto, e é isso
   * que impede o número de ser lido como "do mês que está na tela".
   */
  capitalDeGiro: CapitalDeGiro;
}

/**
 * Sobre quantos meses fechados a média de custo é tirada.
 *
 * Seis, e não doze: doze meses atrás a Zyma tinha outro tamanho, e a pergunta
 * "quanto tempo o caixa aguenta" é sobre o ritmo ATUAL. Não é três porque uma
 * recarga de IA grande num trimestre dominaria a média inteira — e é justamente
 * a distorção que a `restricoes_inegociaveis` do sprint nomeia.
 */
const MESES_NA_MEDIA_DE_CUSTO = 6;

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
  if (!(await rateLimit(chave("painel", ctx.adminUserId), ADMIN_COUPON_LIST_LIMIT))) {
    return limiteEstourado();
  }

  const parsed = PeriodoSchema.safeParse(rawPeriodo);
  if (!parsed.success) {
    return { ok: false, code: "validation", error: "Período inválido — use AAAA-MM." };
  }
  const periodo = parsed.data;
  const { de, ate } = intervaloDoPeriodo(periodo);

  try {
    const [lancamentos, repasses, consultasDeIa, saldo, custoPorMes] = await Promise.all([
      readLancamentosDoPeriodo({ adminUserId: ctx.adminUserId, de, ate }),
      readRepassesDoPeriodo({ de, ate }),
      consumoDeIaNoPeriodo(periodo),
      readSaldoMaisRecente(),
      custoMensalDeCaixa(MESES_NA_MEDIA_DE_CUSTO),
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
        capitalDeGiro: montarCapitalDeGiro(saldo, custoPorMes, new Date()),
      },
    };
  } catch (error) {
    await capturarFalha("[admin] getPainelFinanceiro falhou", error, { periodo });
    return { ok: false, code: "internal", error: "Não foi possível montar o financeiro." };
  }
}
