import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AdminCouponRow } from "@repo/contracts";

/**
 * A TABELA DE CUPONS — `planos/_components/coupons-section.tsx`.
 *
 * As actions são dubladas porque a linha monta o diálogo de desativação, que as
 * importa; nada aqui exercita servidor. O que se testa é a leitura da tela:
 *
 *   1. as SEIS colunas que a SPEC cobra existem e trazem o dado certo;
 *   2. os três avisos silenciosos — esgotado, vencido e "criado fora do painel"
 *      — aparecem em TEXTO, e não só em cor. São os três motivos pelos quais um
 *      cupom "ativo" para de funcionar sem nada na tela mudar de cor;
 *   3. cupom desativado NÃO oferece o botão de desativar (afordância órfã: a
 *      action não sabe reativar, e não deveria).
 *
 * `agora` entra por parâmetro — a mesma disciplina do componente. Um teste que
 * dependesse do relógio de parede para decidir o que está "vencido" é um teste
 * que um dia discorda de si mesmo.
 */

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));
vi.mock("@/lib/actions/coupons", () => ({
  deactivateCoupon: async () => ({ ok: true, data: null }),
}));

const { CouponsTable } = await import("@/app/(admin)/planos/_components/coupons-section");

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
     */
    render(
      <CouponsTable
        rows={[linha({ validoAte: "2026-01-01T23:59:59.000-03:00" })]}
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
