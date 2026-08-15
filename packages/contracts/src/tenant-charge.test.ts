import { describe, expect, it } from "vitest";
import {
  MOTIVO_DE_RECUSA,
  classificarCobrancas,
  traduzirRecusa,
  type CobrancaLinha,
} from "./tenant-charge";

/**
 * O CLASSIFICADOR DA DUPLICATA (Sprint 14, D73 + D74).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * POR QUE ESTE ARQUIVO É O MAIS IMPORTANTE DO SPRINT
 *
 * É a única regra do repositório que faz o sistema mandar um humano DEVOLVER
 * DINHEIRO. Ela erra de duas formas, e as duas custam:
 *
 *   · não alertar quando o cartão foi debitado duas vezes → o cliente descobre
 *     antes de nós, e a conversa começa perdida;
 *   · alertar quando só houve tentativa recusada → o suporte estorna dinheiro
 *     que NUNCA SAIU. Este é o pior dos dois, e é o que a D73 nomeia.
 *
 * Os dois lados estão exercidos aqui, e o segundo tem teste próprio (o critério
 * 4 do sprint existe só para provar que as duas leituras não colapsaram numa).
 */

const T = (iso: string) => new Date(iso);

let seq = 0;
function linha(over: Partial<CobrancaLinha> = {}): CobrancaLinha {
  seq += 1;
  return {
    id: `tc_${seq}`,
    kind: "SUCESSO",
    amountCents: 24_900,
    currency: "brl",
    stripeInvoiceId: "in_agosto",
    stripeChargeId: null,
    periodStart: T("2026-08-01T00:00:00Z"),
    periodEnd: T("2026-09-01T00:00:00Z"),
    failureCode: null,
    failureMessage: null,
    ocorridoEm: T("2026-08-01T10:00:00Z"),
    ...over,
  };
}

/* ══════════════════════════════════════════════════════════════════════════
 * AGRUPAMENTO — o mecanismo da EXPLICAÇÃO
 * ══════════════════════════════════════════════════════════════════════════ */

describe("agrupamento por fatura", () => {
  it("duas tentativas da MESMA fatura ficam no mesmo grupo", () => {
    const { grupos } = classificarCobrancas([
      linha({ kind: "FALHA", failureCode: "card_declined", ocorridoEm: T("2026-08-01T10:00:00Z") }),
      linha({ kind: "SUCESSO", ocorridoEm: T("2026-08-01T11:00:00Z") }),
    ]);

    expect(grupos).toHaveLength(1);
    expect(grupos[0]!.sucessos).toBe(1);
    expect(grupos[0]!.falhas).toBe(1);
  });

  it("dentro do grupo, as linhas vão da MAIS ANTIGA para a mais nova — o grupo se lê como história", () => {
    const { grupos } = classificarCobrancas([
      linha({ id: "depois", kind: "SUCESSO", ocorridoEm: T("2026-08-01T11:00:00Z") }),
      linha({ id: "antes", kind: "FALHA", ocorridoEm: T("2026-08-01T10:00:00Z") }),
    ]);

    expect(grupos[0]!.linhas.map((l) => l.id)).toEqual(["antes", "depois"]);
  });

  it("os GRUPOS vêm do fato mais recente para o mais antigo", () => {
    const { grupos } = classificarCobrancas([
      linha({ stripeInvoiceId: "in_julho", ocorridoEm: T("2026-07-01T10:00:00Z") }),
      linha({ stripeInvoiceId: "in_agosto", ocorridoEm: T("2026-08-01T10:00:00Z") }),
    ]);

    expect(grupos.map((g) => g.stripeInvoiceId)).toEqual(["in_agosto", "in_julho"]);
  });

  /**
   * ⚠️ Linha SEM fatura NÃO cai num balaio comum. Se caísse, duas cobranças sem
   * relação nenhuma virariam um grupo com 2 sucessos — e a porta 1 da duplicata
   * dispararia um alerta inventado, mandando estornar sem incidente.
   */
  it("linhas sem fatura viram grupos SEPARADOS, nunca um balaio de 'sem fatura'", () => {
    const { grupos, duplicatas } = classificarCobrancas([
      linha({ stripeInvoiceId: null, periodStart: null, periodEnd: null }),
      linha({ stripeInvoiceId: null, periodStart: null, periodEnd: null }),
    ]);

    expect(grupos).toHaveLength(2);
    expect(duplicatas).toEqual([]);
  });

  /**
   * O estorno costuma chegar sem a fatura, mas sempre com o `ch_...`. Sem esta
   * herança ele viraria grupo solto — e o saldo continuaria mandando estornar
   * depois de já termos devolvido (o segundo erro que a D74 fecha).
   */
  it("estorno sem fatura entra no grupo da cobrança que ele devolveu, pelo `stripeChargeId`", () => {
    const { grupos } = classificarCobrancas([
      linha({ kind: "SUCESSO", stripeInvoiceId: "in_agosto", stripeChargeId: "ch_1" }),
      linha({
        kind: "ESTORNO",
        stripeInvoiceId: null,
        stripeChargeId: "ch_1",
        ocorridoEm: T("2026-08-05T10:00:00Z"),
      }),
    ]);

    expect(grupos).toHaveLength(1);
    expect(grupos[0]!.stripeInvoiceId).toBe("in_agosto");
    expect(grupos[0]!.estornos).toBe(1);
  });
});

/* ══════════════════════════════════════════════════════════════════════════
 * A DUPLICATA — critérios 3 e 4 do sprint
 * ══════════════════════════════════════════════════════════════════════════ */

describe("duplicata — porta 1: a MESMA fatura debitada duas vezes (a fresta que a D73 fechou)", () => {
  /**
   * ☠️ O CENÁRIO 2 DO DONO, com as palavras dele: *"na primeira vez assinando
   * que deu erro e o usuario tentou de novo e descontou do cartão duas vezes"*.
   *
   * A recomendação anterior classificava por FATURA e este caso caía em NENHUMA
   * das duas leituras — ou, pior, era lido como "tentativa recusada" e o suporte
   * responderia EXPLICANDO um dinheiro que de fato saiu duas vezes.
   */
  it("dois SUCESSOS na mesma fatura são duplicata", () => {
    const { duplicatas } = classificarCobrancas([
      linha({ kind: "SUCESSO", ocorridoEm: T("2026-08-01T10:00:00Z") }),
      linha({ kind: "SUCESSO", ocorridoEm: T("2026-08-01T10:02:00Z") }),
    ]);

    expect(duplicatas).toHaveLength(1);
    expect(duplicatas[0]!.motivo).toBe("MESMA_FATURA");
    expect(duplicatas[0]!.exigeEstorno).toBe(true);
    expect(duplicatas[0]!.debitadoCents).toBe(49_800);
  });

  it("um sucesso e N falhas na mesma fatura NÃO é duplicata — é explicação", () => {
    const { duplicatas, grupos } = classificarCobrancas([
      linha({ kind: "FALHA", failureCode: "insufficient_funds" }),
      linha({ kind: "FALHA", failureCode: "insufficient_funds" }),
      linha({ kind: "SUCESSO" }),
    ]);

    expect(duplicatas).toEqual([]);
    expect(grupos[0]!.falhas).toBe(2);
  });
});

describe("duplicata — porta 2: faturas distintas cobrindo o mesmo período", () => {
  it("duas faturas PAGAS com período sobreposto são duplicata", () => {
    const { duplicatas } = classificarCobrancas([
      linha({ stripeInvoiceId: "in_a" }),
      linha({
        stripeInvoiceId: "in_b",
        periodStart: T("2026-08-15T00:00:00Z"),
        periodEnd: T("2026-09-15T00:00:00Z"),
      }),
    ]);

    expect(duplicatas).toHaveLength(1);
    expect(duplicatas[0]!.motivo).toBe("PERIODO_SOBREPOSTO");
    expect(duplicatas[0]!.faturas.sort()).toEqual(["in_a", "in_b"]);
  });

  /**
   * ☠️ A MUTAÇÃO MAIS PROVÁVEL DESTE ARQUIVO: trocar `<` por `<=` na comparação
   * de períodos.
   *
   * Faturas consecutivas compartilham o instante da virada — agosto termina
   * exatamente quando setembro começa. Com `<=`, TODA renovação viraria alerta
   * de duplicata, e em duas semanas ninguém mais leria a tela de alarme (DIV9).
   */
  it("faturas CONSECUTIVAS (agosto e setembro) NÃO são duplicata — a borda não conta", () => {
    const { duplicatas } = classificarCobrancas([
      linha({ stripeInvoiceId: "in_ago" }),
      linha({
        stripeInvoiceId: "in_set",
        periodStart: T("2026-09-01T00:00:00Z"),
        periodEnd: T("2026-10-01T00:00:00Z"),
      }),
    ]);

    expect(duplicatas).toEqual([]);
  });

  /**
   * A âncora é o PERÍODO, não o valor. Upgrade seguido de downgrade volta ao
   * mesmo preço e é sequência legítima; recobrança sai com valor diferente e é
   * duplicata. "Mesmo valor em N dias" erra nos dois sentidos.
   */
  it("mesmo VALOR em períodos diferentes não é duplicata; valor DIFERENTE no mesmo período é", () => {
    const mesmoValorOutroPeriodo = classificarCobrancas([
      linha({ stripeInvoiceId: "in_ago", amountCents: 24_900 }),
      linha({
        stripeInvoiceId: "in_set",
        amountCents: 24_900,
        periodStart: T("2026-09-01T00:00:00Z"),
        periodEnd: T("2026-10-01T00:00:00Z"),
      }),
    ]);
    expect(mesmoValorOutroPeriodo.duplicatas).toEqual([]);

    const valorDiferenteMesmoPeriodo = classificarCobrancas([
      linha({ stripeInvoiceId: "in_ago", amountCents: 24_900 }),
      linha({ stripeInvoiceId: "in_ago2", amountCents: 31_200 }),
    ]);
    expect(valorDiferenteMesmoPeriodo.duplicatas).toHaveLength(1);
  });

  it("fatura sem período não entra na regra de sobreposição (nunca vira palpite)", () => {
    const { duplicatas } = classificarCobrancas([
      linha({ stripeInvoiceId: "in_a", periodStart: null, periodEnd: null }),
      linha({ stripeInvoiceId: "in_b", periodStart: null, periodEnd: null }),
    ]);

    expect(duplicatas).toEqual([]);
  });
});

describe("⚠️ tentativa recusada NÃO dispara alerta de duplicata (critério 4)", () => {
  /**
   * ☠️ O CRITÉRIO QUE EXISTE PARA PROVAR QUE AS DUAS LEITURAS NÃO COLAPSARAM.
   *
   * Falhar aqui significa mandar o suporte estornar dinheiro que não saiu — que
   * a D73 classifica como pior que não alertar.
   */
  it("uma recusada SOZINHA não é duplicata", () => {
    const { duplicatas, grupos } = classificarCobrancas([
      linha({ kind: "FALHA", failureCode: "card_declined" }),
    ]);

    expect(duplicatas).toEqual([]);
    expect(grupos[0]!.sucessos).toBe(0);
  });

  it("DUAS recusadas da mesma fatura não são duplicata — nenhum dinheiro saiu", () => {
    const { duplicatas } = classificarCobrancas([
      linha({ kind: "FALHA", failureCode: "card_declined" }),
      linha({ kind: "FALHA", failureCode: "card_declined" }),
    ]);

    expect(duplicatas).toEqual([]);
  });

  it("recusadas em faturas DISTINTAS com período sobreposto também não são duplicata", () => {
    const { duplicatas } = classificarCobrancas([
      linha({ kind: "FALHA", stripeInvoiceId: "in_a" }),
      linha({ kind: "FALHA", stripeInvoiceId: "in_b" }),
    ]);

    expect(duplicatas).toEqual([]);
  });
});

describe("o estorno muda a leitura da duplicata (D74)", () => {
  /**
   * ☠️ Uma duplicata JÁ ESTORNADA não pode continuar dizendo "estorne" — senão
   * o suporte devolve duas vezes, que é um erro mais caro que o primeiro.
   */
  it("duplicata com estorno deixa de exigir estorno, e continua aparecendo", () => {
    const { duplicatas } = classificarCobrancas([
      linha({ kind: "SUCESSO", ocorridoEm: T("2026-08-01T10:00:00Z") }),
      linha({ kind: "SUCESSO", ocorridoEm: T("2026-08-01T10:02:00Z") }),
      linha({ kind: "ESTORNO", ocorridoEm: T("2026-08-03T10:00:00Z") }),
    ]);

    expect(duplicatas).toHaveLength(1);
    expect(duplicatas[0]!.saldo).toBe(1);
    expect(duplicatas[0]!.exigeEstorno).toBe(false);
    expect(duplicatas[0]!.devolvidoCents).toBe(24_900);
  });

  it("TRÊS cobranças com UM estorno ainda exigem estorno — sobra dinheiro parado", () => {
    const { duplicatas } = classificarCobrancas([
      linha({ kind: "SUCESSO" }),
      linha({ kind: "SUCESSO" }),
      linha({ kind: "SUCESSO" }),
      linha({ kind: "ESTORNO" }),
    ]);

    expect(duplicatas[0]!.saldo).toBe(2);
    expect(duplicatas[0]!.exigeEstorno).toBe(true);
  });

  /**
   * ⚠️ O DENOMINADOR É O INCIDENTE, NÃO A VIDA DO CLIENTE. Somar todos os
   * sucessos do histórico faria uma clínica com doze mensalidades pagas ter
   * saldo doze, e qualquer estorno isolado pareceria "não cobre".
   */
  it("mensalidades de meses anteriores não entram na conta do incidente", () => {
    const { duplicatas } = classificarCobrancas([
      // Junho e julho, pagas e legítimas.
      linha({
        stripeInvoiceId: "in_jun",
        periodStart: T("2026-06-01T00:00:00Z"),
        periodEnd: T("2026-07-01T00:00:00Z"),
        ocorridoEm: T("2026-06-01T10:00:00Z"),
      }),
      linha({
        stripeInvoiceId: "in_jul",
        periodStart: T("2026-07-01T00:00:00Z"),
        periodEnd: T("2026-08-01T00:00:00Z"),
        ocorridoEm: T("2026-07-01T10:00:00Z"),
      }),
      // Agosto, cobrada duas vezes na mesma fatura e já estornada uma.
      linha({ kind: "SUCESSO", ocorridoEm: T("2026-08-01T10:00:00Z") }),
      linha({ kind: "SUCESSO", ocorridoEm: T("2026-08-01T10:02:00Z") }),
      linha({ kind: "ESTORNO", ocorridoEm: T("2026-08-02T10:00:00Z") }),
    ]);

    expect(duplicatas).toHaveLength(1);
    expect(duplicatas[0]!.sucessos).toBe(2);
    expect(duplicatas[0]!.exigeEstorno).toBe(false);
  });
});

describe("histórico saudável não inventa alerta", () => {
  it("doze mensalidades consecutivas: nenhuma duplicata", () => {
    const linhas = Array.from({ length: 12 }, (_, i) =>
      linha({
        stripeInvoiceId: `in_${i}`,
        periodStart: new Date(Date.UTC(2026, i, 1)),
        periodEnd: new Date(Date.UTC(2026, i + 1, 1)),
        ocorridoEm: new Date(Date.UTC(2026, i, 1, 10)),
      }),
    );

    expect(classificarCobrancas(linhas).duplicatas).toEqual([]);
  });

  it("histórico vazio devolve vazio, sem estourar", () => {
    expect(classificarCobrancas([])).toEqual({ grupos: [], duplicatas: [] });
  });
});

/* ══════════════════════════════════════════════════════════════════════════
 * A RECUSA EM PORTUGUÊS — critério 13
 * ══════════════════════════════════════════════════════════════════════════ */

describe("traduzirRecusa — `card_declined` não é resposta", () => {
  it("traduz o código conhecido e MANTÉM o código cru para escalar", () => {
    const r = traduzirRecusa("card_declined", "Your card was declined.");

    expect(r.frase).toBe(MOTIVO_DE_RECUSA.card_declined);
    expect(r.frase).toMatch(/recusou/);
    expect(r.codigo).toBe("card_declined");
    expect(r.temTraducao).toBe(true);
  });

  it("o `decline_code` mais específico tem frase própria — 'sem limite' e 'recusado' são conversas diferentes", () => {
    expect(traduzirRecusa("insufficient_funds", null).frase).not.toBe(
      traduzirRecusa("card_declined", null).frase,
    );
  });

  /**
   * ⚠️ SEM FRASE INVENTADA — mesma disciplina do `default` da linha do tempo.
   * "Falha no pagamento" seria mais bonito e faria todo mundo ignorar; o código
   * à vista, marcado como sem tradução, faz alguém abrir o arquivo e traduzir.
   */
  it("código DESCONHECIDO não ganha frase inventada: cai na mensagem do Stripe e se declara sem tradução", () => {
    const r = traduzirRecusa("codigo_do_futuro", "Something odd happened.");

    expect(r.temTraducao).toBe(false);
    expect(r.frase).toBe("Something odd happened.");
    expect(r.codigo).toBe("codigo_do_futuro");
  });

  it("sem código e sem mensagem, a tela diz que o Stripe não informou — nunca fica em branco", () => {
    const r = traduzirRecusa(null, null);

    expect(r.frase).toMatch(/não informou/);
    expect(r.codigo).toBeNull();
    expect(r.temTraducao).toBe(false);
  });

  it("string vazia é tratada como ausência, não como código", () => {
    expect(traduzirRecusa("", "").codigo).toBeNull();
  });

  /** Nenhuma frase pode sair em inglês por descuido de digitação no mapa. */
  it("todas as traduções são frases em português terminadas em ponto", () => {
    for (const [codigo, frase] of Object.entries(MOTIVO_DE_RECUSA)) {
      expect(frase, codigo).toMatch(/\.$/);
      expect(frase, codigo).not.toMatch(/\b(declined|card|the)\b/);
    }
  });
});
