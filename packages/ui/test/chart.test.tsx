import * as React from "react";
import { render, screen, cleanup } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  ChartContainer,
  ChartTooltipContent,
  type ChartConfig,
} from "../src/chart";

/**
 * Travas do wrapper de gráfico (D55).
 *
 * O que jsdom NÃO consegue: o `ResponsiveContainer` mede o DOM e devolve 0×0,
 * então nenhum `<svg>` é renderizado aqui. Tudo que depende do desenho (barra,
 * eixo, cor aplicada no SVG) é verificado no navegador, não neste arquivo.
 *
 * O que dá para travar aqui é justamente o que o navegador não acusa sozinho:
 * a fronteira do critério inegociável do D55 (cor de série só por token) e a
 * escolha de acessibilidade entre `srFallback` e `role="img"`.
 */

afterEach(cleanup);

/** Só os avisos do nosso guard — o Recharts também usa `console.warn`. */
function avisosDoContainer(spy: { mock: { calls: unknown[][] } }): string[] {
  return spy.mock.calls
    .map((c) => String(c[0]))
    .filter((m) => m.startsWith("[ChartContainer]"));
}

const CONFIG = {
  novos: { label: "Novas clínicas", color: "var(--chart-1)" },
} satisfies ChartConfig;

function Grafico(props: Partial<React.ComponentProps<typeof ChartContainer>>) {
  return (
    <ChartContainer config={CONFIG} {...props}>
      <svg />
    </ChartContainer>
  );
}

describe("ChartContainer — o token é inviolável", () => {
  it("publica cada série como --color-<chave>", () => {
    const { container } = render(<Grafico />);
    const wrapper = container.firstElementChild as HTMLElement;
    expect(wrapper.style.getPropertyValue("--color-novos")).toBe("var(--chart-1)");
  });

  it("o call-site NÃO consegue sobrescrever a variável de série com um literal", () => {
    // O tipo barra hex no `config`; esta é a porta de trás — `style` no
    // container. Se `styleVars` não vier por último, o critério do D55 cai
    // sem que nada acuse.
    const { container } = render(
      <Grafico style={{ ["--color-novos" as string]: "#ff0000", height: 100 }} />,
    );
    const wrapper = container.firstElementChild as HTMLElement;
    expect(wrapper.style.getPropertyValue("--color-novos")).toBe("var(--chart-1)");
    // ...mas o resto do style continua valendo.
    expect(wrapper.style.height).toBe("100px");
  });

  it("avisa em desenvolvimento quando o token da série não existe", () => {
    const aviso = vi.spyOn(console, "warn").mockImplementation(() => {});
    // jsdom não carrega o theme.css, e o guard só opera onde o tema existe —
    // senão avisaria sobre TODA série em toda suíte. Aqui simulamos o tema
    // com o token que ele usa de sonda.
    document.documentElement.style.setProperty("--surface", "#ffffff");
    document.documentElement.style.setProperty("--chart-1", "#006948");

    render(
      <ChartContainer
        config={{
          ok: { label: "Existe", color: "var(--chart-1)" },
          quebrada: { label: "Não existe", color: "var(--chart-42)" },
        }}
      >
        <svg />
      </ChartContainer>,
    );

    // Filtra pelo prefixo: o próprio Recharts avisa que mediu 0x0 em jsdom,
    // e esse ruído não é do nosso guard.
    const nossos = avisosDoContainer(aviso);
    expect(nossos).toHaveLength(1);
    expect(nossos[0]).toContain("--chart-42");

    document.documentElement.style.removeProperty("--surface");
    document.documentElement.style.removeProperty("--chart-1");
    aviso.mockRestore();
  });

  it("fica calado onde o theme.css não está aplicado (suítes, SSR)", () => {
    const aviso = vi.spyOn(console, "warn").mockImplementation(() => {});
    render(<Grafico />);
    expect(avisosDoContainer(aviso)).toHaveLength(0);
    aviso.mockRestore();
  });
});

describe("ChartContainer — acessibilidade", () => {
  it("com srFallback: o desenho fica aria-hidden e o texto é a única versão anunciada", () => {
    const { container } = render(
      <Grafico srFallback={<ul><li>janeiro: 3 novas clínicas</li></ul>} />,
    );

    const desenho = container.querySelector("[aria-hidden='true']");
    expect(desenho).not.toBeNull();
    // Sem role=img junto: seriam duas leituras do mesmo gráfico.
    expect(container.querySelector("[role='img']")).toBeNull();
    expect(screen.getByText("janeiro: 3 novas clínicas")).toBeTruthy();
  });

  it("sem srFallback: cai para role=img com nome acessível", () => {
    const { container } = render(<Grafico ariaLabel="Novas clínicas por mês" />);
    const img = container.querySelector("[role='img']");
    expect(img?.getAttribute("aria-label")).toBe("Novas clínicas por mês");
    expect(container.querySelector("[aria-hidden='true']")).toBeNull();
  });
});

describe("ChartTooltipContent", () => {
  const payload = [{ dataKey: "novos", value: 1234, payload: { fullLabel: "janeiro de 2026" } }];

  it("mostra o valor EXATO no locale pt-BR", () => {
    render(<ChartTooltipContent active payload={payload} label="jan" config={CONFIG} />);
    expect(screen.getByText("1.234")).toBeTruthy();
    expect(screen.getByText("Novas clínicas")).toBeTruthy();
  });

  it("labelKey troca o rótulo abreviado do eixo pelo completo", () => {
    render(
      <ChartTooltipContent
        active
        payload={payload}
        label="jan"
        labelKey="fullLabel"
        config={CONFIG}
      />,
    );
    expect(screen.getByText("janeiro de 2026")).toBeTruthy();
    expect(screen.queryByText("jan")).toBeNull();
  });

  it("não renderiza nada quando inativo ou sem payload", () => {
    const { container: a } = render(
      <ChartTooltipContent payload={payload} config={CONFIG} />,
    );
    expect(a.innerHTML).toBe("");
    const { container: b } = render(<ChartTooltipContent active payload={[]} config={CONFIG} />);
    expect(b.innerHTML).toBe("");
  });

  it("explode com mensagem clara fora do ChartContainer", () => {
    const erro = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() => render(<ChartTooltipContent active payload={payload} />)).toThrow(
      /fora de <ChartContainer>/,
    );
    erro.mockRestore();
  });
});
