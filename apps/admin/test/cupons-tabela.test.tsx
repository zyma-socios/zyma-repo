import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AdminCouponRow, OrphanCouponRow } from "@repo/contracts";

/**
 * A TABELA DE CUPONS — `planos/_components/coupons-section.tsx` — e o BLOCO DE
 * ÓRFÃOS, que desde o sprint 4 mora em `planos/_components/coupons-orfaos.tsx`.
 *
 * As actions são dubladas porque a linha monta o diálogo de desativação, que as
 * importa; nada aqui exercita servidor. O que se testa é a leitura da tela:
 *
 *   1. as SEIS colunas que a SPEC cobra existem e trazem o dado certo;
 *   2. os três avisos silenciosos — esgotado, vencido e "criado fora do painel"
 *      — aparecem em TEXTO, e não só em cor. São os três motivos pelos quais um
 *      cupom "ativo" para de funcionar sem nada na tela mudar de cor;
 *   3. cupom desativado NÃO oferece o botão de desativar (afordância órfã: a
 *      action não sabe reativar, e não deveria);
 *   4. os DOIS tipos de órfão são apresentados como problemas diferentes.
 *
 * `agora` entra por parâmetro — a mesma disciplina do componente. Um teste que
 * dependesse do relógio de parede para decidir o que está "vencido" é um teste
 * que um dia discorda de si mesmo.
 */

const h = vi.hoisted(() => ({
  orfaos: {
    ok: true,
    data: { orfaos: [] as OrphanCouponRow[], varreduraCompleta: true },
  } as
    | { ok: true; data: { orfaos: OrphanCouponRow[]; varreduraCompleta: boolean } }
    | { ok: false; code: string; error: string },
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));
vi.mock("@/lib/actions/coupons", () => ({
  deactivateCoupon: async () => ({ ok: true, data: null }),
  listOrphanCoupons: async () => h.orfaos,
}));

const { CouponsTable } = await import("@/app/(admin)/planos/_components/coupons-section");
const { CouponsOrfaos } = await import("@/app/(admin)/planos/_components/coupons-orfaos");

const AGORA = new Date("2026-08-08T12:00:00.000Z");

function linha(over: Partial<AdminCouponRow> = {}): AdminCouponRow {
  return {
    promotionCode: "LANCAMENTO20",
    promotionCodeId: "promo_1",
    couponId: "cpn_1",
    desconto: { tipo: "percentual", percentOff: 20 },
    duracao: { tipo: "once" },
    resgates: 3,
    maxResgates: 100,
    validoAte: "2026-12-31T23:59:59.000Z",
    // A trava do B42 (`restrictions.first_time_transaction`), lida do Stripe.
    primeiraCompraApenas: true,
    ativo: true,
    origem: "admin",
    criadoEm: "2026-08-01T10:00:00.000Z",
    ...over,
  };
}

const celulas = () => screen.getByRole("table").textContent ?? "";

afterEach(cleanup);

describe("as seis colunas", () => {
  it("percentual, duração, resgates/limite, validade e estado", () => {
    render(<CouponsTable rows={[linha()]} agora={AGORA} />);
    const texto = celulas();

    expect(texto).toMatch(/LANCAMENTO20/);
    expect(texto).toMatch(/20%/);
    expect(texto).toMatch(/Só na 1ª cobrança/);
    expect(texto).toMatch(/3 \/ 100/);
    expect(texto).toMatch(/31\/12\/2026/);
    expect(texto).toMatch(/Ativo/);
  });

  it("desconto em valor fixo sai em reais, não em centavos", () => {
    render(
      <CouponsTable
        rows={[linha({ desconto: { tipo: "valor", amountOffCents: 4990, moeda: "brl" } })]}
        agora={AGORA}
      />,
    );
    expect(celulas()).toMatch(/R\$ 49,90/);
  });

  it("duração `repeating` conta os meses, e o singular é singular", () => {
    render(
      <CouponsTable
        rows={[
          linha({ promotionCode: "TRES", duracao: { tipo: "repeating", meses: 3 } }),
          linha({
            promotionCode: "UM",
            promotionCodeId: "promo_2",
            duracao: { tipo: "repeating", meses: 1 },
          }),
        ]}
        agora={AGORA}
      />,
    );
    expect(celulas()).toMatch(/Por 3 meses/);
    expect(celulas()).toMatch(/Por 1 mês/);
  });

  it("sem teto e sem prazo são ditos, não deixados em branco", () => {
    // Célula vazia lê-se como dado faltando. "Sem limite" é uma informação.
    render(
      <CouponsTable
        rows={[linha({ maxResgates: null, validoAte: null })]}
        agora={AGORA}
      />,
    );
    expect(celulas()).toMatch(/sem limite/i);
    expect(celulas()).toMatch(/Sem prazo/);
  });
});

describe("os três avisos silenciosos — em TEXTO, nunca só em cor", () => {
  it("teto de resgates atingido: `(esgotado)`", () => {
    // É a primeira pergunta de quem vem investigar "o cliente diz que não pega":
    // o cupom continua ATIVO no Stripe e mesmo assim não resgata mais.
    render(<CouponsTable rows={[linha({ resgates: 100, maxResgates: 100 })]} agora={AGORA} />);
    expect(celulas()).toMatch(/\(esgotado\)/);
  });

  it("prazo vencido: diz `Venceu em`, não só pinta a data", () => {
    /*
     * O instante é o fim do dia 01/01 em São Paulo — exatamente o que
     * `fimDoDiaEmSaoPaulo` do editor produz. Em UTC ele é 02/01T02:59:59Z, e um
     * formatador sem `timeZone` mostraria o DIA SEGUINTE (o B9 do `apps/web`,
     * que já carimbou hora errada em documento assinado uma vez). A data que a
     * pessoa escolheu é a que tem que aparecer.
     *
     * ⚠️ A fixture está na forma Z desde 17/08/2026 (D77) — é o que
     * `.toISOString()` do `fimDoDiaNoFusoDoNegocio` produz. Antes ela trazia o
     * offset `-03:00` escrito na string, que descrevia a gravação ANTIGA do
     * `coupon-editor`. Mesmo instante, outra grafia.
     */
    render(
      <CouponsTable
        rows={[linha({ validoAte: "2026-01-02T02:59:59.000Z" })]}
        agora={AGORA}
      />,
    );
    expect(celulas()).toMatch(/Venceu em 01\/01\/2026/);
  });

  it("origem externa é marcada — é o FUNDADOR do script e o que vem do dashboard", () => {
    render(<CouponsTable rows={[linha({ origem: "externo" })]} agora={AGORA} />);
    expect(celulas()).toMatch(/criado fora do painel/i);
  });

  it("origem `admin` NÃO leva o selo — senão ele para de significar alguma coisa", () => {
    render(<CouponsTable rows={[linha({ origem: "admin" })]} agora={AGORA} />);
    expect(celulas()).not.toMatch(/criado fora do painel/i);
  });
});

describe("a ação da linha", () => {
  it("cupom ativo oferece desativar, com o código no nome acessível", () => {
    // Numa página de 20 linhas, vinte botões "Desativar" não dizem qual cupom
    // cada um fecha.
    render(<CouponsTable rows={[linha({ promotionCode: "PROMO10" })]} agora={AGORA} />);
    expect(
      screen.getByRole("button", { name: /Impedir novos usos do cupom PROMO10/ }),
    ).toBeTruthy();
  });

  it("cupom JÁ desativado não oferece nada — reativar não existe na action", () => {
    render(<CouponsTable rows={[linha({ ativo: false })]} agora={AGORA} />);
    expect(screen.queryByRole("button", { name: /Impedir novos usos/ })).toBeNull();
    expect(celulas()).toMatch(/Desativado/);
  });
});

describe("a tabela se explica para quem não a vê", () => {
  it("tem legenda dizendo o que cada coluna é e que o filtro é da página", () => {
    const { container } = render(<CouponsTable rows={[linha()]} agora={AGORA} />);
    const legenda = container.querySelector("caption");
    expect(legenda?.textContent).toMatch(/página carregada/);
    // A frase que a confirmação de desativar repete: quem já resgatou mantém.
    expect(legenda?.textContent).toMatch(/quem já resgatou mantém o desconto/i);
  });

  it("cada linha é uma `row` — o modo card não desmonta a semântica de tabela", () => {
    render(<CouponsTable rows={[linha(), linha({ promotionCode: "B", promotionCodeId: "promo_2" })]} agora={AGORA} />);
    const corpo = screen.getAllByRole("rowgroup").at(-1)!;
    expect(within(corpo).getAllByRole("row")).toHaveLength(2);
  });
});

/* ── O bloco de órfãos: dois problemas, duas gravidades ───────────────────── */

/**
 * `sem_trilha` × `sem_codigo` NÃO são o mesmo alarme.
 *
 *   - `sem_trilha` é um desconto RESGATÁVEL sem registro de quem o criou: o caso
 *     urgente de D51, dinheiro saindo sem ninguém saber.
 *   - `sem_codigo` é um Coupon cujo promotion code falhou: ninguém consegue
 *     resgatar, porque não há o que digitar no checkout. É lixo na conta.
 *
 * Tratar os dois com o mesmo vermelho treina a pessoa a ignorar a tela — e a
 * tela existe para ser olhada justamente no dia em que o primeiro aparecer.
 */
function orfao(over: Partial<OrphanCouponRow> = {}): OrphanCouponRow {
  return {
    couponId: "cpn_orf1",
    promotionCode: "SUMIU10",
    criadoEm: "2026-08-01T10:00:00.000Z",
    tipo: "sem_trilha",
    ...over,
  };
}

const secaoOrfaos = () => screen.getByRole("region", { name: /sem registro de auditoria/i });

describe("os dois tipos de órfão são problemas diferentes", () => {
  it("`sem_trilha` fala em desconto ATIVO que alguém pode estar resgatando", async () => {
    h.orfaos = { ok: true, data: { orfaos: [orfao()], varreduraCompleta: true } };
    render(<CouponsOrfaos modo="test" />);

    await waitFor(() => expect(secaoOrfaos()).toBeTruthy());
    const texto = secaoOrfaos().textContent ?? "";
    expect(texto).toMatch(/resgatável sem registro de quem criou/i);
    expect(texto).toMatch(/alguém pode estar resgatando agora/i);
    expect(texto).toMatch(/SUMIU10/);
  });

  it("`sem_codigo` é dito como LIMPEZA, e diz que ninguém consegue resgatar", async () => {
    h.orfaos = {
      ok: true,
      data: {
        orfaos: [orfao({ couponId: "cpn_orf2", promotionCode: null, tipo: "sem_codigo" })],
        varreduraCompleta: true,
      },
    };
    render(<CouponsOrfaos modo="test" />);

    await waitFor(() => expect(secaoOrfaos()).toBeTruthy());
    const texto = secaoOrfaos().textContent ?? "";
    expect(texto).toMatch(/limpeza/i);
    expect(texto).toMatch(/Ninguém consegue resgatar/i);
    // E o contraexemplo: o alarme do outro tipo NÃO aparece numa conta que só
    // tem faxina pendente.
    expect(texto).not.toMatch(/alguém pode estar resgatando agora/i);
  });

  it("`promotionCode` nulo vira frase, não buraco na tela", async () => {
    /*
     * Renderizar o campo cru deixava a linha começando com um vazio, que se lê
     * como "código em branco" — um cupom resgatável de nome vazio — em vez de
     * "não chegou a existir código". São conclusões opostas sobre risco.
     */
    h.orfaos = {
      ok: true,
      data: {
        orfaos: [orfao({ promotionCode: null, tipo: "sem_codigo" })],
        varreduraCompleta: true,
      },
    };
    render(<CouponsOrfaos modo="test" />);

    await waitFor(() => expect(secaoOrfaos()).toBeTruthy());
    expect(secaoOrfaos().textContent).toMatch(/Sem código de resgate/i);
    // O id do cupom continua visível: é o único identificador que sobrou.
    expect(secaoOrfaos().textContent).toMatch(/cpn_orf1/);
  });

  it("os dois juntos viram DOIS grupos, com o resgatável primeiro", async () => {
    // A ordem é a da urgência: quem abre a tela precisa ver o desconto solto
    // antes da faxina.
    h.orfaos = {
      ok: true,
      data: {
        orfaos: [
          orfao({ couponId: "cpn_lixo", promotionCode: null, tipo: "sem_codigo" }),
          orfao({ couponId: "cpn_solto", promotionCode: "SOLTO50", tipo: "sem_trilha" }),
        ],
        varreduraCompleta: true,
      },
    };
    render(<CouponsOrfaos modo="test" />);

    await waitFor(() => expect(secaoOrfaos()).toBeTruthy());
    const titulos = within(secaoOrfaos())
      .getAllByRole("heading", { level: 4 })
      .map((n) => n.textContent ?? "");
    expect(titulos).toHaveLength(2);
    expect(titulos[0]).toMatch(/resgatável sem registro/i);
    expect(titulos[1]).toMatch(/limpeza/i);
  });

  it("cada grupo conta quantos são — é o que decide por onde começar", async () => {
    h.orfaos = {
      ok: true,
      data: {
        orfaos: [
          orfao({ couponId: "a", promotionCode: "A" }),
          orfao({ couponId: "b", promotionCode: "B" }),
          orfao({ couponId: "c", promotionCode: null, tipo: "sem_codigo" }),
        ],
        varreduraCompleta: true,
      },
    };
    render(<CouponsOrfaos modo="test" />);

    await waitFor(() => expect(secaoOrfaos()).toBeTruthy());
    const texto = secaoOrfaos().textContent ?? "";
    expect(texto).toMatch(/2 cupons/);
    // Singular é singular — "1 cupons" é a marca de contador montado por
    // concatenação.
    expect(texto).toMatch(/1 cupom/);
  });

  it("conta limpa e varredura COMPLETA não desenha nada", async () => {
    h.orfaos = { ok: true, data: { orfaos: [], varreduraCompleta: true } };
    const { container } = render(<CouponsOrfaos modo="test" />);

    await waitFor(() => expect(container.textContent).toBe(""));
  });

  it("varredura INCOMPLETA aparece mesmo sem órfão — `zero` ali não quer dizer `não há`", async () => {
    // A única mentira que uma tela de reconciliação não pode contar: quando a
    // varredura bate no teto de páginas, "nenhum órfão" significa "nenhum entre
    // os que examinei".
    h.orfaos = { ok: true, data: { orfaos: [], varreduraCompleta: false } };
    render(<CouponsOrfaos modo="test" />);

    await waitFor(() => expect(secaoOrfaos()).toBeTruthy());
    expect(secaoOrfaos().textContent).toMatch(/NÃO foram examinados/i);
  });

  it("o link do Stripe leva ao espaço de TESTE quando a chave é de teste", async () => {
    // Sem o segmento `/test`, quem estiver em modo de teste cai num 404 do
    // dashboard e conclui que o órfão não existe — o oposto do que o bloco veio
    // dizer.
    h.orfaos = { ok: true, data: { orfaos: [orfao()], varreduraCompleta: true } };
    render(<CouponsOrfaos modo="test" />);

    await waitFor(() => expect(secaoOrfaos()).toBeTruthy());
    const link = within(secaoOrfaos()).getByRole("link", { name: /Investigar no Stripe/ });
    expect(link.getAttribute("href")).toBe(
      "https://dashboard.stripe.com/test/coupons/cpn_orf1",
    );
  });

  it("falhar a varredura NÃO some com o aviso — silêncio pareceria `está tudo em ordem`", async () => {
    h.orfaos = { ok: false, code: "bad_gateway", error: "O Stripe não respondeu." };
    render(<CouponsOrfaos modo="test" />);

    await waitFor(() =>
      expect(screen.getByText(/não consegue afirmar que não/i)).toBeTruthy(),
    );
  });
});
