import { z } from "zod";

/**
 * O HISTÓRICO DE COBRANÇA DO CLIENTE (Sprint 14) — vocabulário, tradução da
 * recusa e o classificador da duplicata.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * POR QUE O CLASSIFICADOR MORA AQUI, E NÃO NO PAINEL
 *
 * Ele é a regra que decide quando o sistema manda um humano DEVOLVER DINHEIRO.
 * Regra dessa consequência precisa ser função pura, exercitável sem banco, sem
 * sessão e sem tela — e precisa estar no mesmo lugar em que o resto das réguas
 * de fronteira vive, junto do `SUSPENSION_REASON_LABEL` e do `formatBRL`.
 *
 * A camada de dados devolve CÓDIGO e número; a frase em português é montada na
 * tela, a partir dos rótulos daqui. É a mesma divisão da linha do tempo do
 * sprint 10.
 */

/* ── Vocabulário ──────────────────────────────────────────────────────────── */

/**
 * O desfecho de UMA movimentação no cartão. Espelha o enum `TenantChargeKind`
 * do Prisma — e o espelhamento é de propósito: o classificador abaixo não pode
 * depender do client do Prisma, senão deixa de rodar em teste puro.
 */
export const TenantChargeKindSchema = z.enum(["SUCESSO", "FALHA", "ESTORNO"]);
export type TenantChargeKind = z.infer<typeof TenantChargeKindSchema>;

/**
 * O FATO de cobrança normalizado que o adapter do Stripe extrai de um evento de
 * webhook. O route handler só persiste — mesma divisão do
 * `BillingSubscriptionSnapshot`.
 */
export const BillingChargeFactSchema = z.object({
  kind: TenantChargeKindSchema,
  /** SEMPRE positivo. Quem dá o sinal é o `kind`. */
  amountCents: z.number().int().min(0),
  currency: z.string().min(1),
  stripeInvoiceId: z.string().nullable(),
  stripeChargeId: z.string().nullable(),
  /** Período de SERVIÇO da fatura — a âncora da duplicata entre faturas. */
  periodStart: z.date().nullable(),
  periodEnd: z.date().nullable(),
  /** Código cru do Stripe. A frase em português é montada na borda. */
  failureCode: z.string().nullable(),
  failureMessage: z.string().nullable(),
});
export type BillingChargeFact = z.infer<typeof BillingChargeFactSchema>;

/* ── A recusa, em português ───────────────────────────────────────────────── */

/**
 * ⚠️ `card_declined` NÃO É RESPOSTA. Quem lê isto não é o dono.
 *
 * O sprint 15 existe justamente porque quem responde ao cliente não vai ser quem
 * escreveu o código. Guardar o código cru (para escalar ao Stripe) e MOSTRAR o
 * código cru são coisas diferentes: a segunda transfere para o atendente a
 * tarefa de traduzir, que é o trabalho que este mapa faz uma vez.
 *
 * Cobre `decline_code` e `failure_code` do Stripe na mesma tabela — os dois
 * chegam pelo mesmo campo e nunca colidem em valor.
 */
export const MOTIVO_DE_RECUSA: Record<string, string> = {
  card_declined: "O banco do cliente recusou o cartão.",
  generic_decline: "O banco do cliente recusou o cartão, sem dizer o motivo.",
  do_not_honor: "O banco do cliente recusou o cartão, sem dizer o motivo.",
  insufficient_funds: "Saldo ou limite insuficiente no cartão.",
  expired_card: "O cartão está vencido.",
  incorrect_cvc: "O código de segurança (CVV) não confere.",
  invalid_cvc: "O código de segurança (CVV) não confere.",
  incorrect_number: "O número do cartão está errado.",
  invalid_number: "O número do cartão está errado.",
  invalid_expiry_month: "O mês de validade do cartão está errado.",
  invalid_expiry_year: "O ano de validade do cartão está errado.",
  processing_error: "Houve um erro no processamento — vale tentar de novo.",
  try_again_later: "O banco do cliente pediu para tentar mais tarde.",
  authentication_required:
    "O banco exigiu autenticação (3-D Secure) e ela não foi concluída.",
  card_not_supported: "O cartão não aceita este tipo de compra.",
  currency_not_supported: "O cartão não aceita cobrança em reais.",
  transaction_not_allowed: "O banco não permite esta transação neste cartão.",
  lost_card: "O cartão foi reportado como perdido.",
  stolen_card: "O cartão foi reportado como roubado.",
  invalid_account: "A conta ligada ao cartão está inválida no banco.",
  withdrawal_count_limit_exceeded:
    "O cartão estourou o limite de operações do período.",
};

/**
 * A recusa como a tela deve mostrá-la.
 *
 * ⚠️ SEM FRASE INVENTADA — mesma disciplina do `default` da linha do tempo. Um
 * código sem tradução aparece CRU, com o aviso de que não há tradução: essa
 * forma faz alguém abrir este arquivo e traduzir; "falha no pagamento" faria
 * todo mundo ignorar, e a pessoa do suporte responderia sem saber o que houve.
 *
 * `codigo` volta SEMPRE, traduzido ou não: ele é o que se leva ao Stripe para
 * escalar, e sumir com ele para "ficar bonito" tiraria a saída de quem precisa
 * dela.
 */
export function traduzirRecusa(
  failureCode: string | null,
  failureMessage: string | null,
): { frase: string; codigo: string | null; temTraducao: boolean } {
  const codigo = failureCode && failureCode.length > 0 ? failureCode : null;
  if (codigo && MOTIVO_DE_RECUSA[codigo]) {
    return { frase: MOTIVO_DE_RECUSA[codigo]!, codigo, temTraducao: true };
  }
  /*
   * Sem tradução: a mensagem do Stripe é melhor que nada (ela é em inglês, mas
   * é específica), e o código fica à vista. Nem uma nem outra é apresentada como
   * a resposta — a tela marca que falta tradução.
   */
  const bruta = failureMessage && failureMessage.length > 0 ? failureMessage : null;
  return {
    frase: bruta ?? "O Stripe não informou o motivo da recusa.",
    codigo,
    temTraducao: false,
  };
}

/* ── O classificador (D73 + D74) ──────────────────────────────────────────── */

/** Uma linha do histórico, já lida do banco e normalizada. */
export interface CobrancaLinha {
  id: string;
  kind: TenantChargeKind;
  amountCents: number;
  currency: string;
  stripeInvoiceId: string | null;
  stripeChargeId: string | null;
  periodStart: Date | null;
  periodEnd: Date | null;
  failureCode: string | null;
  failureMessage: string | null;
  /** O instante do FATO no Stripe (`occurredAt`), nunca o da gravação. */
  ocorridoEm: Date;
}

/**
 * As linhas de UMA fatura, juntas. O agrupamento por fatura é o mecanismo de
 * EXPLICAÇÃO — "houve UMA cobrança e N tentativas" —, e continua valendo depois
 * da D73: o que a D73 mudou foi o CLASSIFICADOR, não o agrupamento.
 */
export interface GrupoDeCobranca {
  chave: string;
  stripeInvoiceId: string | null;
  /** Da mais ANTIGA para a mais nova: o grupo se lê como uma história. */
  linhas: CobrancaLinha[];
  sucessos: number;
  falhas: number;
  estornos: number;
  /** O fato mais recente do grupo — é por ele que os grupos se ordenam. */
  ocorridoEm: Date;
  periodStart: Date | null;
  periodEnd: Date | null;
}

/** Por que o painel está chamando isto de duplicata. */
export type MotivoDaDuplicata = "MESMA_FATURA" | "PERIODO_SOBREPOSTO";

export interface Duplicata {
  motivo: MotivoDaDuplicata;
  /** As faturas envolvidas, para a tela nomear o que o cliente vai conferir. */
  faturas: (string | null)[];
  sucessos: number;
  estornos: number;
  /**
   * ⚠️ O SALDO É O QUE DECIDE O TEXTO (D74). Duas cobranças já estornadas não
   * podem continuar dizendo "estorne" — senão o suporte devolve duas vezes.
   */
  saldo: number;
  /** `true` = ainda há dinheiro do cliente parado aqui. */
  exigeEstorno: boolean;
  /**
   * Quanto SAIU e quanto VOLTOU, em centavos, nas faturas envolvidas.
   *
   * ⚠️ De propósito NÃO existe aqui um "valor a estornar". Ele pareceria a
   * resposta e seria um palpite: numa duplicata de valores diferentes
   * (proporcional, cupom vencido, assento a mais) não há regra que diga qual das
   * duas cobranças é a sobrando. O painel entrega os dois fatos e quem decide o
   * valor é a pessoa que abre o Stripe — que é quem tem a fatura na frente.
   */
  debitadoCents: number;
  devolvidoCents: number;
}

export interface HistoricoDeCobranca {
  grupos: GrupoDeCobranca[];
  duplicatas: Duplicata[];
}

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * A RÉGUA, E ELA É DO DONO (D73, 14/08/2026).
 *
 * *"a cobrança duplicada é quando cobra duas vezes, seja na cobrança automática
 * ou na primeira vez assinando que deu erro e o usuario tentou de novo e
 * descontou do cartão duas vezes"*
 *
 * DUPLICATA = O CARTÃO FOI DEBITADO DUAS VEZES. O que classifica é a contagem de
 * cobranças BEM-SUCEDIDAS — não a fatura a que elas pertencem.
 *
 * ⚠️ ONDE ISSO CORRIGE A RECOMENDAÇÃO ANTERIOR, E POR QUE A FRESTA ERA CARA
 *
 * A recomendação era classificar por FATURA: mesma fatura com uma paga e N
 * falhas → "tentativa recusada", a tela EXPLICA; faturas distintas com período
 * sobreposto → "duplicada", a tela ALERTA.
 *
 * O segundo cenário do dono escapava por uma fresta: quando a retentativa
 * acontece sobre a MESMA fatura e as DUAS passam, a primeira regra não se aplica
 * (ela exige "uma paga e as outras falhas") e a segunda também não (a fatura é
 * uma só). O caso cairia em nenhuma das duas — ou, pior, seria lido como
 * "tentativa recusada", e o suporte responderia EXPLICANDO um dinheiro que de
 * fato saiu duas vezes. É o espelho exato do erro que a separação queria evitar.
 *
 * Daí as TRÊS portas abaixo, e a primeira é a que fecha a fresta.
 *
 * ⚠️ E TENTATIVA RECUSADA NÃO É DUPLICATA, EM HIPÓTESE NENHUMA. Ela não move
 * dinheiro: deixa uma autorização pendente no cartão, que cai sozinha. Fundir as
 * duas leituras faria o suporte devolver dinheiro que nunca saiu — que é pior
 * que não alertar.
 */
export function classificarCobrancas(linhas: CobrancaLinha[]): HistoricoDeCobranca {
  const grupos = agrupar(linhas);
  return { grupos, duplicatas: acharDuplicatas(grupos) };
}

/**
 * Agrupa por FATURA. Linha sem fatura vira grupo de uma linha só — nunca cai
 * num balaio "sem fatura" comum, que juntaria cobranças sem relação alguma e
 * produziria duplicata inventada pela porta 1.
 *
 * ⚠️ O ESTORNO SE LIGA PELA COBRANÇA QUANDO NÃO TEM FATURA. O evento
 * `charge.refunded` nem sempre carrega a fatura, mas sempre carrega o `ch_...`.
 * Sem esta resolução, o estorno viraria um grupo solto e o saldo da duplicata
 * continuaria dizendo "estorne" depois de já termos devolvido — que é
 * exatamente o segundo erro que a D74 existe para impedir.
 */
function agrupar(linhas: CobrancaLinha[]): GrupoDeCobranca[] {
  /** `ch_...` → chave do grupo, montado a partir das linhas QUE TÊM fatura. */
  const grupoDoCharge = new Map<string, string>();
  for (const l of linhas) {
    if (l.stripeChargeId && l.stripeInvoiceId) {
      grupoDoCharge.set(l.stripeChargeId, `fatura:${l.stripeInvoiceId}`);
    }
  }

  const chaveDe = (l: CobrancaLinha): string => {
    if (l.stripeInvoiceId) return `fatura:${l.stripeInvoiceId}`;
    if (l.stripeChargeId) {
      const herdada = grupoDoCharge.get(l.stripeChargeId);
      if (herdada) return herdada;
      return `cobranca:${l.stripeChargeId}`;
    }
    return `linha:${l.id}`;
  };

  const porChave = new Map<string, CobrancaLinha[]>();
  for (const l of linhas) {
    const chave = chaveDe(l);
    const lista = porChave.get(chave);
    if (lista) lista.push(l);
    else porChave.set(chave, [l]);
  }

  const grupos: GrupoDeCobranca[] = [];
  for (const [chave, doGrupo] of porChave) {
    // Dentro do grupo, do mais antigo para o mais novo: "tentou, falhou, pagou"
    // se lê nessa ordem, e é a ordem em que o cliente viveu o fato.
    const ordenadas = [...doGrupo].sort(
      (a, b) => a.ocorridoEm.getTime() - b.ocorridoEm.getTime() || (a.id < b.id ? -1 : 1),
    );
    const comFatura = ordenadas.find((l) => l.stripeInvoiceId !== null);
    // O período vem da primeira linha que o tiver: tentativa e recobrança da
    // mesma fatura cobrem o MESMO período de serviço, e a falha às vezes chega
    // sem ele.
    const comPeriodo = ordenadas.find((l) => l.periodStart !== null && l.periodEnd !== null);

    grupos.push({
      chave,
      stripeInvoiceId: comFatura?.stripeInvoiceId ?? null,
      linhas: ordenadas,
      sucessos: ordenadas.filter((l) => l.kind === "SUCESSO").length,
      falhas: ordenadas.filter((l) => l.kind === "FALHA").length,
      estornos: ordenadas.filter((l) => l.kind === "ESTORNO").length,
      ocorridoEm: ordenadas.reduce(
        (max, l) => (l.ocorridoEm > max ? l.ocorridoEm : max),
        ordenadas[0]!.ocorridoEm,
      ),
      periodStart: comPeriodo?.periodStart ?? null,
      periodEnd: comPeriodo?.periodEnd ?? null,
    });
  }

  // Os grupos, do fato mais recente para o mais antigo.
  return grupos.sort(
    (a, b) => b.ocorridoEm.getTime() - a.ocorridoEm.getTime() || (a.chave < b.chave ? 1 : -1),
  );
}

function acharDuplicatas(grupos: GrupoDeCobranca[]): Duplicata[] {
  const achadas: Duplicata[] = [];

  /*
   * PORTA 1 — a mesma fatura debitada duas vezes.
   *
   * É o cenário 2 do dono ("assinou, deu erro, tentou de novo, debitou duas
   * vezes") quando a retentativa cai na mesma fatura. Era a fresta da
   * recomendação anterior, e é a razão de o classificador contar SUCESSOS.
   */
  for (const g of grupos) {
    if (g.sucessos >= 2) achadas.push(montar("MESMA_FATURA", [g]));
  }

  /*
   * PORTA 2 — faturas DISTINTAS pagas, cobrindo o mesmo período de serviço.
   *
   * É o cenário 1 do dono (a cobrança automática que rodou duas vezes).
   *
   * ⚠️ A ÂNCORA É O PERÍODO, NÃO O VALOR. "Me cobraram duas vezes por agosto" é
   * uma frase sobre período. "Mesmo valor em N dias" erra nos DOIS sentidos:
   * marca como duplicata um upgrade seguido de downgrade que voltou ao mesmo
   * preço, e deixa passar a recobrança que saiu com valor diferente
   * (proporcional, cupom vencido, assento a mais).
   *
   * ⚠️ E A COMPARAÇÃO É ESTRITA — `<`, nunca `<=`. Faturas consecutivas
   * compartilham o instante da virada (agosto termina exatamente quando setembro
   * começa). Com `<=`, TODA renovação viraria alerta de duplicata, e a tela de
   * alarme deixaria de ser lida na primeira semana (a lição da DIV9).
   */
  const pagos = grupos.filter((g) => g.sucessos >= 1);
  for (let i = 0; i < pagos.length; i += 1) {
    for (let j = i + 1; j < pagos.length; j += 1) {
      const a = pagos[i]!;
      const b = pagos[j]!;
      if (a.chave === b.chave) continue;
      // Já contada pela porta 1: um grupo com 2 sucessos não precisa aparecer de
      // novo por sobreposição consigo mesmo, e nunca aparece — chaves diferentes.
      if (!sobrepoe(a, b)) continue;
      achadas.push(montar("PERIODO_SOBREPOSTO", [a, b]));
    }
  }

  return achadas;
}

/** Interseção de períodos de serviço, ABERTA nas pontas. Ver o comentário acima. */
function sobrepoe(a: GrupoDeCobranca, b: GrupoDeCobranca): boolean {
  if (!a.periodStart || !a.periodEnd || !b.periodStart || !b.periodEnd) return false;
  return a.periodStart < b.periodEnd && b.periodStart < a.periodEnd;
}

/**
 * O saldo (D74): sucessos MENOS estornos, dentro do incidente.
 *
 * ⚠️ O DENOMINADOR É O INCIDENTE, NÃO A VIDA DO CLIENTE. Somar todos os
 * sucessos do histórico faria uma clínica com doze mensalidades pagas ter saldo
 * doze — e qualquer estorno isolado pareceria "não cobre". O que se abate é o
 * estorno das faturas ENVOLVIDAS nesta duplicata.
 */
function montar(motivo: MotivoDaDuplicata, envolvidos: GrupoDeCobranca[]): Duplicata {
  const sucessos = envolvidos.reduce((n, g) => n + g.sucessos, 0);
  const estornos = envolvidos.reduce((n, g) => n + g.estornos, 0);
  const debitado = envolvidos.reduce(
    (c, g) => c + soma(g.linhas.filter((l) => l.kind === "SUCESSO")),
    0,
  );
  const devolvido = envolvidos.reduce(
    (c, g) => c + soma(g.linhas.filter((l) => l.kind === "ESTORNO")),
    0,
  );
  const saldo = sucessos - estornos;

  return {
    motivo,
    faturas: envolvidos.map((g) => g.stripeInvoiceId),
    sucessos,
    estornos,
    saldo,
    /*
     * "Ainda há dinheiro a devolver" é `saldo >= 2`, e não `estornos === 0`: uma
     * duplicata de TRÊS cobranças com um estorno continua com uma cobrança a
     * mais parada no cartão do cliente.
     */
    exigeEstorno: saldo >= 2,
    debitadoCents: debitado,
    devolvidoCents: devolvido,
  };
}

const soma = (linhas: CobrancaLinha[]): number =>
  linhas.reduce((c, l) => c + l.amountCents, 0);
