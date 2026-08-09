import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { StripeKeyMode } from "@repo/contracts";
import { CouponModeBadge } from "@/app/(admin)/planos/_components/coupon-mode-badge";

/**
 * O SELO DE MODO DA CHAVE DO STRIPE — e o ramo `live`, que nenhuma sessão desta
 * base consegue renderizar.
 *
 * ⚠️ MESMO MOTIVO DE `test/stripe-modo-da-chave.test.ts`, um passo adiante.
 *
 * `lib/env.ts:52-62` recusa o boot com `sk_live_`/`rk_live_` (finding Y1), então
 * hoje não existe caminho de execução que produza `modo: "live"` na tela.
 * Relaxar essa recusa é decisão de D8 — checklist de go-live, fora deste sprint.
 * Aquele teste provou que `stripeKeyMode` CLASSIFICA a chave certo; este prova
 * que a tela DESENHA o resultado certo, que é a metade que sobrou sem cobertura.
 *
 * Um ramo que só existe em produção e nunca foi renderizado é um ramo que
 * ninguém sabe se funciona — e este é o que avisa que o cupom vai descontar
 * dinheiro de verdade. É por isso que o componente é puro e recebe `modo` por
 * prop em vez de ler o env: é o único jeito de cobrir os dois lados.
 *
 * ⚠️ O selo NÃO tem `role`. É decisão, documentada no componente: como conteúdo
 * permanente, `role="status"` não anunciaria nada na carga, e daria dois efeitos
 * ruins — releitura a cada remonte do `<Suspense key={recorte}>` e duas regiões
 * vivas idênticas quando o diálogo abre. Por isso os testes abaixo alcançam o
 * elemento pelo container, e não por papel.
 */

afterEach(cleanup);

/** O `<span>` do Badge: único filho do que o componente renderiza. */
function selo(modo: StripeKeyMode): HTMLElement {
  const { container } = render(<CouponModeBadge modo={modo} />);
  return container.firstElementChild as HTMLElement;
}

describe("modo live", () => {
  it("diz, em TEXTO, que o desconto é real", () => {
    render(<CouponModeBadge modo="live" />);
    // Texto e não só cor: quem não distingue vermelho precisa ler a mesma coisa,
    // e quem usa leitor de tela precisa ouvi-la.
    expect(screen.getByText(/modo real/i)).toBeTruthy();
    expect(screen.getByText(/dinheiro de verdade/i)).toBeTruthy();
  });

  it("usa a superfície de perigo inteira, não o chip neutro", () => {
    /*
     * Assertiva de CLASSE, que normalmente é um cheiro ruim — e aqui é a
     * tradução direta do acceptance criterion "o Badge é visualmente alarmante,
     * não decorativo". `bg-surface-2` (o `neutral` do Badge) é o cinza que o
     * olho aprende a ignorar na terceira visita à tela; `bg-danger` é a
     * superfície que o DS reserva para destruição.
     *
     * Sem esta trava, alguém "padroniza" o selo para `variant="neutral"` num
     * passe de polimento visual e o aviso mais caro do painel vira decoração —
     * sem quebrar nenhum outro teste, porque o texto continuaria lá.
     */
    const el = selo("live");
    expect(el.className).toMatch(/\bbg-danger\b/);
    expect(el.className).toMatch(/\btext-on-danger\b/);
    expect(el.className).not.toMatch(/\bbg-surface-2\b/);
  });

  it("quebra linha — a frase inteira não cabe em 375px", () => {
    // O Badge nasce `whitespace-nowrap`. Com esta frase, isso viraria scroll
    // horizontal na página inteira: um selo impossível de LER, não de não ver.
    expect(selo("live").className).toMatch(/\bwhitespace-normal\b/);
  });
});

describe("modo test", () => {
  it("diz que nenhuma cobrança real é afetada", () => {
    render(<CouponModeBadge modo="test" />);
    expect(screen.getByText(/modo de teste/i)).toBeTruthy();
    expect(screen.getByText(/nenhuma cobrança real/i)).toBeTruthy();
  });

  it("NÃO usa a superfície de perigo — os dois modos precisam ser distinguíveis", () => {
    // Se os dois ramos parecessem iguais, o selo pararia de informar: ver
    // vermelho sempre é o mesmo que não ver vermelho nunca.
    expect(selo("test").className).not.toMatch(/\bbg-danger\b/);
  });

  it("também não é o chip cinza padrão", () => {
    expect(selo("test").className).not.toMatch(/\bbg-surface-2\b/);
  });

  it("quebra linha pelo mesmo motivo do ramo live", () => {
    expect(selo("test").className).toMatch(/\bwhitespace-normal\b/);
  });
});

describe("os dois ramos", () => {
  it.each([["test"], ["live"]] as const)(
    "modo %s nomeia o modo em palavras (não só por cor ou ícone)",
    (modo) => {
      expect(selo(modo).textContent).toMatch(/modo/i);
    },
  );
});
