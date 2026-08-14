import { useState } from "react";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * SONDAS DO GATE DE ACESSIBILIDADE — sprint 12 (custos variáveis).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ ESTE ARQUIVO NÃO PROVA QUE A TELA É ACESSÍVEL. ELE INTERROGA O DOM.
 *
 * O painel vive atrás de `requireAdminContext()` com 2FA e não há sessão nesta
 * máquina, então leitor de tela real, foco visível renderizado e zoom a 200%
 * ficaram FORA. O que dá para provar sem navegador é o que está aqui: nome
 * acessível, `aria-describedby` com alvo existente, `required` dos dois lados,
 * e — o que motivou o arquivo — PARA ONDE O FOCO VAI.
 *
 * Os dois casos marcados 🔴/🟡 abaixo estão escritos como o comportamento
 * OBSERVADO hoje, não como o desejado: eles são a evidência do relatório, e
 * viram trava de regressão quando o dono decidir a correção.
 */

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));
vi.mock("@/lib/actions/costs", () => ({
  salvarCustoAction: async () => ({ ok: true, data: { ruleId: "r1" } }),
}));

const { EditorDeFaixas } = await import(
  "@/app/(admin)/financeiro/custos/_components/editor-de-faixas"
);
const { CustoDialog } = await import(
  "@/app/(admin)/financeiro/custos/_components/custo-dialog"
);

afterEach(cleanup);

/** O editor com estado de VERDADE, como o diálogo o usa. */
function EditorVivo({ inicial }: { inicial: { minQty: string; preco: string }[] }) {
  const [linhas, setLinhas] = useState(inicial);
  return (
    <EditorDeFaixas
      linhas={linhas}
      onChange={setLinhas}
      porFaixa
      unidade="por documento assinado"
    />
  );
}

/* ═══════════════════════════════════════════════════════════════════════════
 * 1. NOME ACESSÍVEL — o botão de remover, faixa a faixa
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("nome acessível", () => {
  it("cada botão de remover diz QUAL faixa remove", () => {
    render(
      <EditorDeFaixas
        linhas={[
          { minQty: "1", preco: "2,90" },
          { minQty: "500", preco: "2,40" },
          { minQty: "2000", preco: "1,95" },
        ]}
        onChange={() => {}}
        porFaixa
        unidade="por documento assinado"
      />,
    );
    const nomes = screen
      .getAllByRole("button", { name: /remover/i })
      .map((b) => b.getAttribute("aria-label"));
    expect(nomes).toEqual([
      "Remover a faixa que começa em 1",
      "Remover a faixa que começa em 500",
      "Remover a faixa que começa em 2000",
    ]);
    // distintos entre si — a lista de botões do leitor de tela não repete
    expect(new Set(nomes).size).toBe(nomes.length);
  });

  /**
   * 🟡 O nome acessível é montado com o valor CRU do campo. Esvaziar o "A
   * partir de" deixa o botão chamado "Remover a faixa que começa em " — nome
   * truncado, e o estado em que a pessoa mais precisa saber qual linha está
   * apagando é justamente aquele em que ela ainda não digitou o número.
   */
  it("com o campo vazio, o nome do botão fica pendurado", () => {
    render(
      <EditorDeFaixas
        linhas={[
          { minQty: "1", preco: "2,90" },
          { minQty: "", preco: "" },
        ]}
        onChange={() => {}}
        porFaixa
        unidade="por documento assinado"
      />,
    );
    const nomes = screen
      .getAllByRole("button", { name: /remover/i })
      .map((b) => b.getAttribute("aria-label"));
    expect(nomes[1]).toBe("Remover a faixa que começa em ");
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
 * 2. describedby COM ALVO EXISTENTE — describedby órfão é silêncio
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("aria-describedby", () => {
  it("todo describedby do editor aponta para um elemento que existe", () => {
    const { container } = render(
      <EditorDeFaixas
        linhas={[
          { minQty: "1", preco: "2,90" },
          { minQty: "500", preco: "" },
        ]}
        onChange={() => {}}
        porFaixa
        unidade="por documento assinado"
      />,
    );
    const comDescricao = Array.from(container.querySelectorAll("[aria-describedby]"));
    expect(comDescricao.length).toBeGreaterThan(0);
    for (const el of comDescricao) {
      for (const id of el.getAttribute("aria-describedby")!.split(/\s+/)) {
        expect(container.querySelector(`[id="${id}"]`), `describedby órfão: ${id}`).not.toBeNull();
      }
    }
  });

  it("o 'até' derivado é a descrição do campo, e acompanha a faixa seguinte", () => {
    const { rerender, container } = render(
      <EditorDeFaixas
        linhas={[
          { minQty: "1", preco: "2,90" },
          { minQty: "500", preco: "2,40" },
        ]}
        onChange={() => {}}
        porFaixa
        unidade="por documento assinado"
      />,
    );
    const primeiro = screen.getAllByLabelText(/A partir de/)[0]!;
    const idAte = primeiro.getAttribute("aria-describedby")!;
    expect(container.querySelector(`[id="${idAte}"]`)!.textContent).toBe("até 499");

    // a faixa SEGUINTE muda -> a descrição da PRIMEIRA muda junto
    rerender(
      <EditorDeFaixas
        linhas={[
          { minQty: "1", preco: "2,90" },
          { minQty: "800", preco: "2,40" },
        ]}
        onChange={() => {}}
        porFaixa
        unidade="por documento assinado"
      />,
    );
    expect(container.querySelector(`[id="${idAte}"]`)!.textContent).toBe("até 799");
  });

  /**
   * 🟡 O texto derivado muda, e NADA o anuncia — nem é região viva, nem é a
   * descrição do campo que a pessoa está editando. Quem digita "800" no campo
   * da faixa 2 altera a descrição da faixa 1 e não tem como perceber.
   */
  it("o 'até' que muda não é região viva nem descreve o campo que o alterou", () => {
    const { container } = render(
      <EditorDeFaixas
        linhas={[
          { minQty: "1", preco: "2,90" },
          { minQty: "500", preco: "2,40" },
        ]}
        onChange={() => {}}
        porFaixa
        unidade="por documento assinado"
      />,
    );
    const ate = Array.from(container.querySelectorAll("p")).find((p) => /^até /.test(p.textContent ?? ""))!;
    expect(ate.getAttribute("aria-live")).toBeNull();
    expect(ate.getAttribute("role")).toBeNull();

    // o campo da faixa 2 (quem CAUSA a mudança) é descrito por "daí para cima",
    // e não pelo intervalo que ele acabou de fechar na faixa 1
    const segundo = screen.getAllByLabelText(/A partir de/)[1]!;
    const idDoSegundo = segundo.getAttribute("aria-describedby")!;
    expect(container.querySelector(`[id="${idDoSegundo}"]`)!.textContent).toBe("daí para cima");
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
 * 3. O FOCO — o achado que motivou este arquivo (WCAG 2.4.3)
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("gestão de foco", () => {
  /**
   * ✅ **B260, fechado em `8f29521`.**
   *
   * Ir de DUAS faixas para UMA desmonta TODOS os botões de remover
   * (`porFaixa && linhas.length > 1`), inclusive aquele que acabou de ser
   * acionado e que está com o foco. Sem destino, o foco caía no `<body>` e a
   * próxima tabulação recomeçava do topo do documento. O conserto manda o foco
   * para "Acrescentar faixa": o controle que continua existindo, fica logo
   * abaixo, e é a ação inversa da que acabou de acontecer.
   *
   * ═══════════════════════════════════════════════════════════════════════════
   * ⚠️ ESTE TESTE AFIRMAVA O DEFEITO, E SOBREVIVEU 40 MINUTOS AO CONSERTO
   *
   * Ele nasceu em `89e7e7a` documentando o B260 como aberto
   * (`expect(document.activeElement).toBe(document.body)`), e `8f29521`
   * corrigiu o B260 sem apagá-lo. O que manteve a suíte verde foi uma CORRIDA:
   * o conserto move o foco dentro de um `requestAnimationFrame`, e a asserção
   * lia `document.activeElement` sem esperar por ele. Medido com sonda de 25
   * rodadas: **12 vezes o foco já estava em "Acrescentar faixa" (teste
   * reprovava) e 13 vezes ainda no `<body>` (teste passava)**.
   *
   * Ou seja: ele passava exatamente quando o conserto NÃO tinha surtido efeito.
   * Trava invertida é pior que trava ausente — ela reprova quem consertar de
   * novo e absolve quem quebrar. Duas leituras da mesma suíte discordarem é o
   * sintoma; a causa é asserção sem `waitFor` sobre efeito assíncrono.
   */
  it("removendo a penúltima faixa, o foco vai para 'Acrescentar faixa'", async () => {
    const u = userEvent.setup();
    render(
      <EditorVivo
        inicial={[
          { minQty: "1", preco: "2,90" },
          { minQty: "500", preco: "2,40" },
        ]}
      />,
    );
    const botoes = screen.getAllByRole("button", { name: /remover/i });
    expect(botoes).toHaveLength(2);

    botoes[1]!.focus();
    expect(document.activeElement).toBe(botoes[1]);

    await u.click(botoes[1]!);

    // Sobra uma faixa, e ela não é removível: os dois botões saíram juntos.
    expect(screen.queryAllByRole("button", { name: /remover/i })).toHaveLength(0);

    /* ⚠️ `waitFor` NÃO É ENFEITE: o destino é escolhido num
       `requestAnimationFrame`, e ler sem esperar foi o que produziu a corrida
       descrita acima. */
    await vi.waitFor(() => {
      expect(document.activeElement).toBe(
        screen.getByRole("button", { name: /acrescentar faixa/i }),
      );
    });
    expect(document.activeElement).not.toBe(document.body);
  });

  /**
   * 🟡 `key={i}` no `.map`: remover uma faixa do MEIO faz o React reaproveitar
   * o mesmo nó de DOM para a faixa seguinte. O foco permanece no elemento — mas
   * o elemento passou a comandar OUTRA faixa, com outro `aria-label`, e nada é
   * anunciado. O próximo Enter apaga uma linha diferente da que a pessoa
   * pensava estar apagando.
   */
  it("remover uma faixa do meio troca a identidade do botão sob o foco", async () => {
    const u = userEvent.setup();
    render(
      <EditorVivo
        inicial={[
          { minQty: "1", preco: "2,90" },
          { minQty: "500", preco: "2,40" },
          { minQty: "2000", preco: "1,95" },
        ]}
      />,
    );
    const antes = screen.getAllByRole("button", { name: /remover/i });
    const noMeio = antes[1]!;
    expect(noMeio.getAttribute("aria-label")).toBe("Remover a faixa que começa em 500");

    noMeio.focus();
    await u.click(noMeio);

    // o MESMO nó continua com o foco, mas agora é o botão de outra faixa
    expect(document.activeElement).toBe(noMeio);
    expect(noMeio.getAttribute("aria-label")).toBe("Remover a faixa que começa em 2000");
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
 * 4. 🟡 `disabled={isPending}` — o padrão que o sprint 9 fechou, de volta
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("estado salvando", () => {
  /**
   * `pendente.tsx`, no diretório irmão, existe para dizer por que isto NÃO se
   * faz: `disabled` derruba o foco e o `disabled:opacity-40` leva a borda do
   * campo a 1,50:1. O editor reintroduziu o padrão em quatro controles.
   */
  it("os controles do editor usam disabled, não aria-busy", () => {
    const { container } = render(
      <EditorDeFaixas
        linhas={[
          { minQty: "1", preco: "2,90" },
          { minQty: "500", preco: "2,40" },
        ]}
        onChange={() => {}}
        porFaixa
        unidade="por documento assinado"
        disabled
      />,
    );
    const desabilitados = Array.from(
      container.querySelectorAll("input:disabled, button:disabled"),
    );
    // 2 preços + 2 mínimos (o da 1ª faixa já nasce inerte) + 2 remover
    // + 1 acrescentar = 7 controles retirados da árvore de acessibilidade
    expect(desabilitados.length).toBe(7);
    expect(container.querySelectorAll("[aria-busy]")).toHaveLength(0);
    expect(container.querySelector('[class*="aria-busy"]')).toBeNull();
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
 * 5. FORMULÁRIO — obrigatório dos dois lados, e o erro
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("o formulário do diálogo", () => {
  async function abrir() {
    const u = userEvent.setup();
    render(<CustoDialog chave="ASSINATURA_DIGITAL" faixasAtuais={[{ minQty: 1, unitCents: 290 }]} />);
    await u.click(screen.getByRole("button", { name: /definir/i }));
    return u;
  }

  it("os obrigatórios são anunciados E marcados (WCAG 3.3.2)", async () => {
    await abrir();
    const dlg = screen.getByRole("dialog");
    const mes = within(dlg).getByLabelText(/vale a partir de/i);
    expect(mes.hasAttribute("required")).toBe(true);
    const preco = within(dlg).getByLabelText(/pre[çc]o/i);
    expect(preco.hasAttribute("required")).toBe(true);
    // o asterisco é visual e aria-hidden — o leitor ouve "obrigatório" pelo required
    const asteriscos = dlg.querySelectorAll('[aria-hidden="true"]');
    expect(asteriscos.length).toBeGreaterThan(0);
  });

  it("o erro é falado e recebe o foco", async () => {
    const u = await abrir();
    const dlg = screen.getByRole("dialog");
    await u.clear(within(dlg).getByLabelText(/pre[çc]o/i));
    await u.click(within(dlg).getByRole("button", { name: /salvar/i }));
    const alerta = await screen.findByRole("alert");
    expect(alerta.textContent).toMatch(/informe o pre[çc]o/i);
    expect(document.activeElement).toBe(alerta);
  });

  /**
   * 🟡 O sprint 9 fechou o B165 com `focarPrimeiroErro` + `aria-invalid` +
   * erro POR CAMPO nos dois diálogos irmãos. Aqui o erro é global: o foco vai
   * para o alerta, nenhum campo fica `aria-invalid`, e com cinco faixas a
   * mensagem não diz QUAL preço falta.
   */
  it("nenhum campo é marcado como inválido — o erro é só global", async () => {
    const u = await abrir();
    const dlg = screen.getByRole("dialog");
    await u.clear(within(dlg).getByLabelText(/pre[çc]o/i));
    await u.click(within(dlg).getByRole("button", { name: /salvar/i }));
    await screen.findByRole("alert");
    expect(dlg.querySelectorAll('[aria-invalid="true"]')).toHaveLength(0);
  });

  it("o rodapé oferece Cancelar, e o envio usa loading (não disabled)", async () => {
    await abrir();
    const dlg = screen.getByRole("dialog");
    expect(within(dlg).getByRole("button", { name: /cancelar/i }).hasAttribute("disabled")).toBe(false);
    const salvar = within(dlg).getByRole("button", { name: /salvar/i });
    expect(salvar.hasAttribute("disabled")).toBe(false);
    // o envio NÃO nasce inerte — B164, fechado no sprint 9 e mantido aqui
    expect(salvar.getAttribute("aria-disabled")).toBeNull();
  });
});
