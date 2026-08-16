import { useState } from "react";
import type { LinhaDeFaixa } from "@/app/(admin)/financeiro/custos/_components/editor-de-faixas";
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
 * ⚠️ ESTE ARQUIVO NASCEU COM TRAVAS INVERTIDAS, E ELAS FORAM VIRADAS EM 15/08.
 *
 * Os casos marcados 🔴/🟡 estavam escritos como o comportamento OBSERVADO, não
 * como o desejado — evidência de relatório congelada em asserção. O custo disso
 * só aparece no dia do conserto: enquanto o defeito existia eles ficavam verdes,
 * e ao consertar eles ficavam VERMELHOS. Ou seja, a suíte empurrava de volta
 * quem tentasse corrigir.
 *
 * Com o dono aprovando as correções de design (15/08/2026), o B264 (identidade
 * da linha sob o foco) e o B266 (nome do botão com campo vazio) foram
 * consertados, e os dois testes passaram a afirmar o que DEVE valer.
 *
 * A régua que fica: teste de gate documenta achado na forma do comportamento
 * CORRETO, com o achado explicado no docblock. A evidência do que estava errado
 * mora no relatório do gate e no `BUGS.md` — não numa asserção que precisa ser
 * derrubada para o código melhorar.
 */

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));
vi.mock("@/lib/actions/costs", () => ({
  salvarCustoAction: async () => ({ ok: true, data: { ruleId: "r1" } }),
}));

const { EditorDeFaixas, novaLinhaDeFaixa } = await import(
  "@/app/(admin)/financeiro/custos/_components/editor-de-faixas"
);
const { CustoDialog } = await import(
  "@/app/(admin)/financeiro/custos/_components/custo-dialog"
);

afterEach(cleanup);

/** O editor com estado de VERDADE, como o diálogo o usa. */
function EditorVivo({ inicial }: { inicial: LinhaDeFaixa[] }) {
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
          novaLinhaDeFaixa({ minQty: "1", preco: "2,90" }),
          novaLinhaDeFaixa({ minQty: "500", preco: "2,40" }),
          novaLinhaDeFaixa({ minQty: "2000", preco: "1,95" }),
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
   * ☠️ B266 — E ESTE TESTE ERA UMA TRAVA INVERTIDA.
   *
   * Ele AFIRMAVA o defeito: `expect(nomes[1]).toBe("Remover a faixa que começa
   * em ")`. Enquanto o bug existisse, ele ficava verde; no dia do conserto, ele
   * ficaria VERMELHO — ou seja, o teste defendia o defeito contra a correção.
   *
   * Teste de gate que documenta um achado tem de ser escrito na forma do que
   * DEVE valer, não na do que vale hoje: senão a suíte passa a empurrar de volta
   * quem tenta consertar. É a mesma família registrada em
   * `travas-invertidas-e-dubles`.
   *
   * O que ele afirma agora: campo vazio cai no ORDINAL, e os nomes continuam
   * distintos entre si — que é a propriedade que importa para a lista de botões
   * do leitor de tela.
   */
  it("com o campo vazio, o nome cai no ordinal — e continua distinto", () => {
    render(
      <EditorDeFaixas
        linhas={[
          novaLinhaDeFaixa({ minQty: "1", preco: "2,90" }),
          novaLinhaDeFaixa({ minQty: "", preco: "" }),
        ]}
        onChange={() => {}}
        porFaixa
        unidade="por documento assinado"
      />,
    );
    const nomes = screen
      .getAllByRole("button", { name: /remover/i })
      .map((b) => b.getAttribute("aria-label"));
    expect(nomes[1]).toBe("Remover a faixa 2");
    expect(nomes[1]).not.toMatch(/começa em $/);
    expect(new Set(nomes).size).toBe(nomes.length);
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
          novaLinhaDeFaixa({ minQty: "1", preco: "2,90" }),
          novaLinhaDeFaixa({ minQty: "500", preco: "" }),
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

  /**
   * ✅ **B265, fechado.** ⚠️ ESTE TESTE AFIRMAVA O DEFEITO.
   *
   * A versão anterior travava que a descrição do campo da faixa 1 era "até 499"
   * e que ela mudava para "até 799" quando a faixa 2 mudava — descrevendo isso
   * como a garantia. É o contrário: o campo descrevia o efeito da linha DE
   * BAIXO, e quem digitava na 2 alterava a descrição da 1 sem ter como saber.
   *
   * Agora cada campo descreve o PRÓPRIO intervalo, fechado nos dois lados.
   */
  it("cada campo descreve o intervalo DELE, fechado nos dois lados", () => {
    const { container } = render(
      <EditorDeFaixas
        linhas={[
          novaLinhaDeFaixa({ minQty: "1", preco: "2,90" }),
          novaLinhaDeFaixa({ minQty: "500", preco: "2,40" }),
          novaLinhaDeFaixa({ minQty: "2000", preco: "2,10" }),
        ]}
        onChange={() => {}}
        porFaixa
        unidade="por documento assinado"
      />,
    );

    /* A 1ª não é campo (B315) — é texto, e diz o intervalo dela. */
    expect(screen.getByText("de 1 a 499")).toBeDefined();

    /* A 2ª: o campo que a pessoa edita diz o que ELE fecha. */
    const segundo = screen.getAllByLabelText(/A partir de/)[0]!;
    const idDoSegundo = segundo.getAttribute("aria-describedby")!;
    expect(container.querySelector(`[id="${idDoSegundo}"]`)!.textContent).toBe("de 500 a 1999");

    /* E a última é aberta, dizendo de onde começa. */
    const terceiro = screen.getAllByLabelText(/A partir de/)[1]!;
    const idDoTerceiro = terceiro.getAttribute("aria-describedby")!;
    expect(container.querySelector(`[id="${idDoTerceiro}"]`)!.textContent).toBe(
      "de 2000 daí para cima",
    );
  });

  /**
   * ⚠️ E CONTINUA SEM SER REGIÃO VIVA, de propósito. `aria-live` aqui
   * dispararia a cada tecla, em até cinco textos vivos no mesmo formulário — o
   * gate que achou o B265 recomendou explicitamente NÃO usar. O que consertou o
   * achado foi o campo passar a descrever o próprio efeito, lido no foco.
   */
  it("⚠️ e a descrição NÃO é região viva — seria ruído a cada tecla", () => {
    const { container } = render(
      <EditorDeFaixas
        linhas={[
          novaLinhaDeFaixa({ minQty: "1", preco: "2,90" }),
          novaLinhaDeFaixa({ minQty: "500", preco: "2,40" }),
        ]}
        onChange={() => {}}
        porFaixa
        unidade="por documento assinado"
      />,
    );

    const descricao = Array.from(container.querySelectorAll("p")).find((p) =>
      /^de \d/.test(p.textContent ?? ""),
    )!;
    expect(descricao.getAttribute("aria-live")).toBeNull();
    expect(descricao.getAttribute("role")).toBeNull();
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
          novaLinhaDeFaixa({ minQty: "1", preco: "2,90" }),
          novaLinhaDeFaixa({ minQty: "500", preco: "2,40" }),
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
   * ☠️ B264 — E ESTE TESTE TAMBÉM ERA UMA TRAVA INVERTIDA.
   *
   * Ele AFIRMAVA o defeito: com `key={i}`, remover uma faixa do MEIO fazia o
   * React reaproveitar o mesmo nó de DOM para a faixa seguinte. O foco
   * permanecia no elemento — mas o elemento passara a comandar OUTRA faixa, com
   * outro `aria-label`, e nada era anunciado. O próximo Enter apagaria uma linha
   * diferente da que a pessoa pensava estar apagando.
   *
   * Com identidade estável (`key={l.id}`), o React DESMONTA o nó removido. O
   * foco cai — o que é honesto e visível — em vez de continuar num botão que
   * mudou de significado por baixo. Silêncio com o alvo trocado é pior que
   * silêncio com o alvo ausente.
   *
   * ⚠️ O foco cair só é aceitável porque o B260 já trata o caso extremo: quando
   * sobra uma faixa só, o foco vai para "Acrescentar faixa".
   */
  it("remover uma faixa do meio NÃO troca a identidade do botão sob o foco", async () => {
    const u = userEvent.setup();
    render(
      <EditorVivo
        inicial={[
          novaLinhaDeFaixa({ minQty: "1", preco: "2,90" }),
          novaLinhaDeFaixa({ minQty: "500", preco: "2,40" }),
          novaLinhaDeFaixa({ minQty: "2000", preco: "1,95" }),
        ]}
      />,
    );
    const antes = screen.getAllByRole("button", { name: /remover/i });
    const noMeio = antes[1]!;
    expect(noMeio.getAttribute("aria-label")).toBe("Remover a faixa que começa em 500");

    noMeio.focus();
    await u.click(noMeio);

    // O nó foi DESMONTADO: ele não está mais no documento, e o rótulo dele
    // continua sendo o da faixa que ele comandava — não passou a comandar outra.
    expect(noMeio.isConnected).toBe(false);
    expect(document.activeElement).not.toBe(noMeio);

    // E as faixas que sobraram têm nomes coerentes com o que elas são.
    const depois = screen
      .getAllByRole("button", { name: /remover/i })
      .map((b) => b.getAttribute("aria-label"));
    expect(depois).toEqual([
      "Remover a faixa que começa em 1",
      "Remover a faixa que começa em 2000",
    ]);
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
 * 4. ✅ "SALVANDO" É `aria-busy` — e este era o TERCEIRO teste invertido
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("estado salvando", () => {
  /**
   * ☠️ B262 — A TERCEIRA TRAVA INVERTIDA DESTE ARQUIVO, e o nome dela denunciava:
   * *"os controles do editor usam disabled, não aria-busy"*.
   *
   * `pendente.tsx`, no diretório irmão, existe para dizer por que isso NÃO se
   * faz, com as duas razões medidas: `disabled` derruba o foco (o navegador joga
   * no `<body>`, e num diálogo a pessoa perde o lugar no formulário) e o
   * `disabled:opacity-40` leva a borda do campo a **1,50:1** — no tema claro a
   * borda é a única coisa que diz onde o campo começa e termina.
   *
   * ⚠️ E o conserto não era trocar por `GATILHO_PENDENTE`. Aquela constante age
   * em `[&>span]`/`[&>svg]`, e `<input>` é elemento VAZIO: os campos ficariam
   * com o `aria-busy` certo e **sinal visual nenhum** — que é o B204. Foi
   * preciso a regra `aria-busy:text-muted aria-busy:cursor-progress` no `Input`
   * de `packages/ui` primeiro, atenuando o TEXTO e nunca a borda.
   *
   * ⚠️ E DEPOIS DO B315 NÃO SOBRA `disabled` NENHUM. O último era o da primeira
   * faixa, que nunca foi estado de salvamento — ela sempre começa em 1, por
   * regra do formulário. Campo permanentemente apagado com asterisco de
   * obrigatório instruía a preencher o que ninguém pode preencher; virou texto.
   */
  it("os controles do editor usam aria-busy, e nenhum fica disabled", () => {
    const { container } = render(
      <EditorDeFaixas
        linhas={[
          novaLinhaDeFaixa({ minQty: "1", preco: "2,90" }),
          novaLinhaDeFaixa({ minQty: "500", preco: "2,40" }),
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
    /*
     * ☠️ ZERO. Era 1 (a primeira faixa) e o B315 tirou o campo da tela: o que
     * não pode ser preenchido não é campo. Os seis controles restantes
     * continuam na árvore de acessibilidade e alcançáveis pelo teclado.
     */
    expect(desabilitados.length).toBe(0);

    // 2 preços + 1 mínimo (a 1ª faixa não tem mais campo) + 2 remover + 1 acrescentar
    expect(container.querySelectorAll("[aria-busy]")).toHaveLength(6);

    /*
     * E o sinal VISUAL existe: sem isto o `aria-busy` estaria certo para o
     * leitor de tela e a tela ficaria muda para quem enxerga — que é o B204.
     */
    const campo = container.querySelector("input[aria-busy]")!;
    expect(campo.className).toMatch(/aria-busy:text-muted/);
    expect(campo.className).toMatch(/aria-busy:cursor-progress/);
    // ⚠️ E a BORDA não entra na atenuação: é ela que delimita o campo no claro.
    expect(campo.className).not.toMatch(/aria-busy:border/);
    expect(campo.className).not.toMatch(/aria-busy:opacity/);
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

  it("o erro é falado — o alerta continua sendo o resumo", async () => {
    const u = await abrir();
    const dlg = screen.getByRole("dialog");
    await u.clear(within(dlg).getByLabelText(/pre[çc]o/i));
    await u.click(within(dlg).getByRole("button", { name: /salvar/i }));
    const alerta = await screen.findByRole("alert");
    expect(alerta.textContent).toMatch(/informe o pre[çc]o/i);
  });

  /**
   * ✅ **B263, fechado.** ⚠️ ESTE TESTE AFIRMAVA O DEFEITO — o nome dele era
   * *"nenhum campo é marcado como inválido — o erro é só global"*, e ele estava
   * VERDE justamente porque o defeito existia. Viraria vermelho no conserto.
   *
   * O sprint 9 já tinha fechado a mesma classe (B165) nos dois diálogos irmãos,
   * com `aria-invalid` e erro por campo. Aqui o erro era global: o foco ia para
   * o alerta no topo e, com cinco faixas num diálogo que rola 864px, a mensagem
   * não dizia QUAL preço faltava.
   */
  it("o campo culpado fica inválido e RECEBE o foco", async () => {
    const u = await abrir();
    const dlg = screen.getByRole("dialog");
    const preco = within(dlg).getByLabelText(/pre[çc]o/i);
    await u.clear(preco);
    await u.click(within(dlg).getByRole("button", { name: /salvar/i }));
    await screen.findByRole("alert");

    expect(preco.getAttribute("aria-invalid")).toBe("true");
    /* ⚠️ O DESTINO É O CAMPO, não o alerta: é lá que a pessoa tem o que fazer. */
    expect(document.activeElement).toBe(preco);
  });

  /**
   * ⚠️ E A MARCA SOME QUANDO A PESSOA TENTA DE NOVO. Erro que fica pendurado
   * depois de corrigido é a forma de treinar a ignorá-lo.
   */
  it("a marca de inválido é limpa no envio seguinte", async () => {
    const u = await abrir();
    const dlg = screen.getByRole("dialog");
    const preco = within(dlg).getByLabelText(/pre[çc]o/i);
    await u.clear(preco);
    await u.click(within(dlg).getByRole("button", { name: /salvar/i }));
    await screen.findByRole("alert");
    expect(preco.getAttribute("aria-invalid")).toBe("true");

    await u.type(preco, "2,90");
    await u.click(within(dlg).getByRole("button", { name: /salvar/i }));

    expect(preco.getAttribute("aria-invalid")).toBeNull();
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
