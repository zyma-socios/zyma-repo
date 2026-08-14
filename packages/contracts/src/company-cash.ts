import { z } from "zod";

/**
 * Capital de giro da Zyma (Sprint 13).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ O ÚNICO NÚMERO DESTA TELA QUE NÃO É MEDIDO
 *
 * O Financeiro sabe o que entra e o que sai. Não sabe quanto tem no banco —
 * não há integração bancária, então o saldo vem de alguém olhando o extrato e
 * digitando. Tudo o que se calcula a partir dele é tão fresco quanto a data em
 * que ele foi observado, e por isso `MESES_DE_FOLGA` devolve a data junto.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ A RECARGA DE IA DISTORCE A MÉDIA, E ISSO NÃO É DETALHE
 *
 * O divisor de "quantos meses eu aguento" é o custo médio mensal. Com crédito
 * pré-pago, um mês de recarga grande dobra o custo daquele mês sem que nada
 * tenha piorado — e a folga despenca de 8 para 4 meses por causa de uma compra
 * que era estoque.
 *
 * Não dá para consertar isso na aritmética sem inventar uma regra de rateio que
 * o contador não deu. O que dá é ser HONESTO sobre a base: toda leitura carrega
 * sobre quantos meses a média foi tirada, e a tela diz. "Média de 2 meses" é
 * informação; "média mensal" sozinho seria pretensão.
 */

/* ── Informar o saldo ─────────────────────────────────────────────────── */

/**
 * Teto de R$ 100.000.000 — rede contra dedo escorregado, não limite de negócio.
 *
 * Um zero a mais no saldo faz a folga saltar de 4 meses para 40, e a leitura
 * errada aqui autoriza um repasse que não devia acontecer.
 */
export const SALDO_MAX_CENTS = 10_000_000_000;

export const InformarSaldoSchema = z.object({
  amountCents: z
    .number()
    .int("o valor é em centavos — sem decimal")
    .positive("informe um saldo positivo; conta negativa é outro assunto")
    .max(SALDO_MAX_CENTS, "saldo acima do teto — confira se não sobrou um zero"),
  /** O DIA a que o saldo se refere — não o dia em que se digitou. */
  observedAt: z.string().datetime({
    message: "Data do saldo inválida — escolha o dia a que o extrato se refere",
  }),
  /**
   * ⚠️ A META TEM PISO E TETO, e os dois existem para a conta significar algo.
   *
   * Zero desligaria a comparação sem dizer que desligou. E "guardar 120 meses"
   * não é meta de reserva, é outro assunto — provavelmente um erro de digitação
   * que faria a tela dizer que faltam milhões.
   */
  metaMeses: z
    .number()
    .int("a meta é em meses inteiros")
    .min(1, "a meta começa em 1 mês")
    .max(36, "meta acima de 36 meses — confira se é isso mesmo"),
  note: z.string().trim().max(280).optional(),
});
export type InformarSaldoInput = z.infer<typeof InformarSaldoSchema>;

/** A meta que a tela sugere quando ainda não há nenhuma. */
export const META_MESES_PADRAO = 6;

/* ── A leitura ────────────────────────────────────────────────────────── */

export interface CapitalDeGiro {
  /** `null` quando ninguém informou saldo ainda. */
  saldoCents: number | null;
  /** O dia a que o saldo se refere. `null` junto com o saldo. */
  observadoEm: Date | null;
  /** Quantos dias entre a observação e hoje — a tela avisa quando envelhece. */
  diasDesdeAObservacao: number | null;
  metaMeses: number;
  /** O custo médio mensal que serve de divisor. `null` sem meses fechados. */
  custoMedioMensalCents: number | null;
  /** Sobre quantos meses a média foi tirada. A tela é obrigada a dizer. */
  mesesNaMedia: number;
  /** Quantos meses o saldo cobre no ritmo atual. `null` sem um dos dois. */
  mesesDeFolga: number | null;
  /**
   * Quanto falta para a meta (positivo) ou quanto sobra além dela (negativo).
   * `null` quando não há como comparar.
   */
  faltaParaMetaCents: number | null;
}

/**
 * Quantos meses o saldo cobre.
 *
 * ⚠️ AS DUAS AUSÊNCIAS NÃO SÃO ZERO. Sem saldo informado, não há o que dividir
 * — e "0 meses de folga" diria que a empresa quebrou, quando o que houve foi
 * ninguém ter digitado. Sem custo médio (nenhum mês fechado), não há divisor, e
 * dividir por zero não dá infinito útil: dá um número que a tela não deveria
 * mostrar.
 */
export function mesesDeFolga(
  saldoCents: number | null,
  custoMedioMensalCents: number | null,
): number | null {
  if (saldoCents === null || custoMedioMensalCents === null) return null;
  if (custoMedioMensalCents <= 0) return null;
  return saldoCents / custoMedioMensalCents;
}

/**
 * Quanto falta para a meta — positivo falta, negativo sobra.
 *
 * A conta é `meta × custo médio − saldo`. `null` sem qualquer uma das pontas,
 * porque comparar com metade dos dados produz um número que PARECE resposta.
 */
export function faltaParaMeta(
  saldoCents: number | null,
  custoMedioMensalCents: number | null,
  metaMeses: number,
): number | null {
  if (saldoCents === null || custoMedioMensalCents === null) return null;
  if (custoMedioMensalCents <= 0) return null;
  return metaMeses * custoMedioMensalCents - saldoCents;
}

/**
 * O custo médio mensal, e sobre quantos meses ele foi tirado.
 *
 * ⚠️ MESES SEM CUSTO NENHUM FICAM DE FORA DA MÉDIA. Um mês em que a empresa não
 * gastou nada quase sempre significa "ainda não lançaram", não "não houve
 * custo" — e incluí-lo puxaria a média para baixo, inflando a folga na direção
 * otimista. Erra-se para o lado que faz conferir.
 *
 * Devolve `null` quando não sobrou mês nenhum: média de zero meses não é zero,
 * é ausência de média.
 */
export function custoMedioMensal(
  custoPorMesCents: number[],
): { mediaCents: number | null; meses: number } {
  const comCusto = custoPorMesCents.filter((c) => c > 0);
  if (comCusto.length === 0) return { mediaCents: null, meses: 0 };
  const soma = comCusto.reduce((t, c) => t + c, 0);
  return { mediaCents: Math.round(soma / comCusto.length), meses: comCusto.length };
}

/**
 * Quantos dias se passaram desde a observação — inteiro, para a tela avisar.
 *
 * ⚠️ SALDO DIGITADO ENVELHECE, e essa é a única defesa contra alguém decidir
 * repasse em novembro com o extrato de agosto. A tela mostra a data sempre; o
 * número de dias é o que permite ela ficar mais insistente quando passa do
 * razoável.
 */
export function diasDesde(observadoEm: Date, agora: Date): number {
  const MS = 24 * 60 * 60 * 1000;
  return Math.max(0, Math.floor((agora.getTime() - observadoEm.getTime()) / MS));
}

/** A partir de quantos dias a tela para de tratar o saldo como fresco. */
export const SALDO_VELHO_DIAS = 45;

/**
 * Monta as três leituras a partir do que o banco devolveu.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ ESTA FUNÇÃO É O FIO, E ELA MORA AQUI POR ISSO
 *
 * As quatro peças acima (`mesesDeFolga`, `faltaParaMeta`, `custoMedioMensal`,
 * `diasDesde`) já eram testáveis uma a uma. A montagem — quem recebe `null` de
 * quem, e qual ausência contamina qual leitura — não era, e ficaria dentro de
 * uma action que só roda com banco e sessão.
 *
 * O sprint 12 pagou exatamente essa conta: as duas pontas travadas e o fio não,
 * e o defeito morava no fio. Aqui a montagem inteira é exercitável com quatro
 * argumentos e nenhum mock.
 *
 * ⚠️ `agora` ENTRA COMO ARGUMENTO em vez de sair de `new Date()` aqui dentro.
 * Sem isso, "o saldo está velho?" seria intestável — e é a pergunta que evita
 * alguém decidir repasse em novembro com o extrato de agosto.
 */
export function montarCapitalDeGiro(
  saldo: { amountCents: number; observedAt: Date; metaMeses: number } | null,
  custoPorMesCents: number[],
  agora: Date,
): CapitalDeGiro {
  const { mediaCents, meses } = custoMedioMensal(custoPorMesCents);

  /*
   * ⚠️ SEM SALDO, A META CAI NO PADRÃO — e não em zero. A meta viaja junto com
   * a observação (ver o modelo), então "nenhuma observação" também significa
   * "nenhuma meta escolhida". Mostrar 0 diria que o dono decidiu não guardar
   * nada, quando o que houve foi ninguém ter respondido ainda.
   */
  const metaMeses = saldo?.metaMeses ?? META_MESES_PADRAO;
  const saldoCents = saldo?.amountCents ?? null;

  return {
    saldoCents,
    observadoEm: saldo?.observedAt ?? null,
    diasDesdeAObservacao: saldo ? diasDesde(saldo.observedAt, agora) : null,
    metaMeses,
    custoMedioMensalCents: mediaCents,
    mesesNaMedia: meses,
    mesesDeFolga: mesesDeFolga(saldoCents, mediaCents),
    faltaParaMetaCents: faltaParaMeta(saldoCents, mediaCents, metaMeses),
  };
}
