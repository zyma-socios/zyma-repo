import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AskAboutButton } from "./ask-about-button";
import { AssistantProvider, useAssistente } from "./assistant-provider";

/**
 * O BOTÃO "PEDIR AJUDA COM ISTO" (Sprint 6, feature 6.1).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ O `fetch` É DUBLADO PARA SER INSPECIONADO, NÃO PARA SER IGNORADO
 *
 * O `AC-6.1.2` é sobre o que SAI daqui. Um teste que só afirmasse "o painel
 * abriu" passaria com o botão mandando o faturamento inteiro no corpo. Então o
 * dublê GRAVA o corpo, e as asserções leem o que foi gravado.
 *
 * ⚠️ E o hook da conversa é o de VERDADE. Dublar `useConversa` provaria que
 * este componente chama o que eu mandei chamar, e não que o payload sai certo:
 * o corpo do POST é montado LÁ DENTRO, e é ele que o critério mede. Dublê
 * confirma a forma que você escreveu.
 */

vi.mock("motion/react", () => ({
  AnimatePresence: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  useReducedMotion: () => true,
  motion: new Proxy({} as Record<string, unknown>, { get: () => "div" }),
}));

/** Os corpos de todo POST que o botão disparou, já desserializados. */
let corposEnviados: unknown[] = [];

beforeEach(() => {
  corposEnviados = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init?: RequestInit) => {
      corposEnviados.push(JSON.parse(String(init?.body)));
      /* Recusa em JSON: o caminho mais curto que fecha o turno sem stream. O
         que este arquivo mede é o PEDIDO, não a resposta. */
      return {
        ok: false,
        status: 503,
        body: null,
        json: async () => ({ error: "disabled" }),
      } as unknown as Response;
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const GESTAO = "ADMIN";
const MEDICO = "MEDICO";
const RECEPCAO = "SECRETARIA";

function renderBotao(memberRole: string, extra?: Partial<Parameters<typeof AskAboutButton>[0]>) {
  return render(
    <AssistantProvider memberRole={memberRole}>
      <AskAboutButton
        superficie="financeiro.resumo"
        params={{ periodo: "2026-08" }}
        pergunta="O que explica o resultado de agosto?"
        rotulo="Pedir ajuda com a receita de agosto"
        {...extra}
      />
    </AssistantProvider>,
  );
}

async function clicar(nome: RegExp) {
  const botao = screen.getByRole("button", { name: nome });
  await act(async () => {
    fireEvent.click(botao);
  });
  return botao;
}

describe("o corpo leva APENAS {id, params} (AC-6.1.2, D108)", () => {
  it("@spec:AC-6.1.2 manda a REFERÊNCIA do recorte, e nada além dela", async () => {
    renderBotao(GESTAO);
    await clicar(/pedir ajuda com a receita de agosto/i);

    expect(corposEnviados).toHaveLength(1);
    const corpo = corposEnviados[0] as Record<string, unknown>;

    /*
     * ☠️ A ASSERÇÃO É SOBRE AS CHAVES, não sobre "contém o que eu quero".
     * `toMatchObject` passaria com um `receitaCents` extra pendurado no
     * envelope, que é exatamente o defeito que o critério proíbe.
     */
    expect(Object.keys(corpo).sort()).toEqual(["mensagem", "superficie", "threadId"]);
    expect(corpo.superficie).toEqual({
      id: "financeiro.resumo",
      params: { periodo: "2026-08" },
    });
  });

  it("@spec:AC-6.1.2 ☠️ o componente não INVENTA campo nenhum no corpo", async () => {
    /*
     * ☠️ O TÍTULO DESTE CASO ERA FALSO, e o `evaluator` apontou. Ele dizia
     * "nenhum NÚMERO da tela viaja" — e o `1234567` semeado **viaja**, porque
     * quem o mandou fui eu, via `params`. As três asserções procuravam as
     * strings `"receita"`, `"saldo"` e `"valor"`, que nunca casariam de jeito
     * nenhum. Um caso que não podia reprovar, com um título que prometia a
     * trava mais importante do sprint.
     *
     * ⚠️ O QUE ELE PODE PROVAR HONESTAMENTE é o que está no título novo: o
     * corpo tem EXATAMENTE os campos que o cliente monta, e um `params` extra
     * fica confinado dentro de `superficie.params` em vez de vazar para o
     * envelope. Quem barra o campo extra é o `.strict()` do SERVIDOR, e a prova
     * disso mora em `superficies-sprint6.test.ts` — contra o registro real.
     *
     * ⛔ O cliente não é trava, e um teste no cliente não pode fingir que é.
     */
    renderBotao(GESTAO, {
      params: { periodo: "2026-08", receitaCents: 1234567 },
      pergunta: "O que explica o resultado de agosto?",
    });
    await clicar(/pedir ajuda/i);

    const corpo = corposEnviados[0] as Record<string, unknown>;
    /* O envelope não cresce: três chaves, sempre as mesmas. */
    expect(Object.keys(corpo).sort()).toEqual(["mensagem", "superficie", "threadId"]);
    /* E o que eu mandei ficou CONFINADO em `params` — não subiu um nível. */
    expect(corpo.superficie).toEqual({
      id: "financeiro.resumo",
      params: { periodo: "2026-08", receitaCents: 1234567 },
    });
    expect(corpo).not.toHaveProperty("receitaCents");
  });

  it("@spec:AC-6.1.2 o `params` vazio continua sendo objeto, não `undefined`", async () => {
    renderBotao(GESTAO, {
      superficie: "dashboard.kpis",
      params: undefined,
      rotulo: "Pedir ajuda com os números da clínica",
    });
    await clicar(/números da clínica/i);

    const corpo = corposEnviados[0] as { superficie: { id: string; params: unknown } };
    expect(corpo.superficie).toEqual({ id: "dashboard.kpis", params: {} });
  });
});

describe("quem não pode ver a superfície não vê o botão (AC-6.1.3, metade 1)", () => {
  it("@spec:AC-6.1.3 a SECRETARIA não vê o botão do financeiro", () => {
    renderBotao(RECEPCAO);
    expect(screen.queryByRole("button", { name: /pedir ajuda/i })).toBeNull();
  });

  it("@spec:AC-6.1.3 o MEDICO puro também não — ele tem `read_own`, não `read_all`", () => {
    renderBotao(MEDICO);
    expect(screen.queryByRole("button", { name: /pedir ajuda/i })).toBeNull();
  });

  it("@spec:AC-6.1.3 e a gestão VÊ — a guarda anti-vácuo", () => {
    renderBotao(GESTAO);
    expect(screen.getByRole("button", { name: /pedir ajuda/i })).toBeTruthy();
  });

  it("@spec:AC-6.1.3 ☠️ esconder NÃO é proteger: sem clique, sem pedido", () => {
    /*
     * O complemento honesto do caso acima. A metade que PROTEGE é o 403 da
     * rota, e ele é medido em `test/assistant-superficie-403.test.ts`, contra a
     * rota de verdade. Aqui só se afirma o que o cliente faz.
     */
    renderBotao(RECEPCAO);
    expect(corposEnviados).toHaveLength(0);
  });

  it("☠️ sem provider (assistente desligado) o botão some, e sem a tela saber", () => {
    /*
     * O mesmo interruptor da D122 apagando os botões dos cartões de graça.
     * Renderizado FORA do provider de propósito: é o que acontece quando
     * `deveMostrarAssistente` é falso no layout.
     */
    render(
      <AskAboutButton
        superficie="financeiro.resumo"
        params={{ periodo: "2026-08" }}
        pergunta="O que explica o resultado de agosto?"
        rotulo="Pedir ajuda com a receita de agosto"
      />,
    );
    expect(screen.queryByRole("button", { name: /pedir ajuda/i })).toBeNull();
  });
});

describe("rótulo acessível próprio de cada cartão (AC-6.1.4)", () => {
  /** Os quatro do sprint, como eles aparecem nas telas. */
  const OS_QUATRO = [
    {
      superficie: "dashboard.kpis" as const,
      rotulo: "Pedir ajuda com os números da clínica",
      pergunta: "O que estes números dizem sobre a clínica agora?",
    },
    {
      superficie: "financeiro.resumo" as const,
      rotulo: "Pedir ajuda com a receita de agosto",
      pergunta: "O que explica o resultado de agosto?",
    },
    {
      superficie: "agenda.dia" as const,
      rotulo: "Pedir ajuda com a agenda do dia",
      pergunta: "Como está a agenda deste dia?",
    },
    {
      superficie: "pacientes.funil" as const,
      rotulo: "Pedir ajuda com o funil de pacientes",
      pergunta: "O que o funil de pacientes está mostrando?",
    },
  ];

  it("@spec:AC-6.1.4 são QUATRO rótulos e eles são todos DIFERENTES", () => {
    render(
      <AssistantProvider memberRole="ADMIN">
        {OS_QUATRO.map((c) => (
          <AskAboutButton
            key={c.superficie}
            superficie={c.superficie}
            params={c.superficie === "financeiro.resumo" ? { periodo: "2026-08" } : {}}
            pergunta={c.pergunta}
            rotulo={c.rotulo}
          />
        ))}
      </AssistantProvider>,
    );

    const rotulos = screen
      .getAllByRole("button")
      .map((b) => b.getAttribute("aria-label") ?? "");

    expect(rotulos).toHaveLength(4);
    /*
     * ☠️ O `Set` É A ASSERÇÃO INTEIRA. "Pedir ajuda" quatro vezes é um leitor de
     * tela lendo a mesma coisa quatro vezes, e quem navega por eles não tem como
     * saber qual é qual. Contar os botões sem comparar os rótulos deixaria esse
     * defeito passar verde.
     */
    expect(new Set(rotulos).size).toBe(4);
    /* E nenhum deles é o genérico que o critério nomeia. */
    expect(rotulos).not.toContain("Pedir ajuda");
  });

  it("@spec:AC-6.1.4 o ícone não entra no nome acessível", () => {
    renderBotao(GESTAO);
    const botao = screen.getByRole("button", { name: /pedir ajuda com a receita de agosto/i });
    /* O glifo é decoração: quem anuncia é o `aria-label`. Sem o `aria-hidden`,
       o leitor lê o nome do ícone antes do rótulo. */
    expect(botao.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
    expect(botao.textContent).toBe("");
  });
});

describe("a pergunta pronta chega junto com a abertura (o entregável)", () => {
  it("@spec:AC-6.1.2 um clique manda a pergunta do cartão, sem a pessoa digitar", async () => {
    renderBotao(GESTAO);
    await clicar(/pedir ajuda com a receita de agosto/i);

    const corpo = corposEnviados[0] as { mensagem: string };
    expect(corpo.mensagem).toBe("O que explica o resultado de agosto?");
  });

  it("☠️ o painel abre no MESMO clique, não num efeito depois", async () => {
    /*
     * A corrida que a D146 evita. Se abrir e enviar fossem dois efeitos, este
     * caso poderia ver o pedido sem o painel (ou o contrário) dependendo da
     * ordem em que o React os agendasse. Como `abrirCom` faz as duas coisas na
     * mesma função, um `act` só basta para os dois serem verdade.
     */
    render(
      <AssistantProvider memberRole={GESTAO}>
        <AskAboutButton
          superficie="financeiro.resumo"
          params={{ periodo: "2026-08" }}
          pergunta="O que explica o resultado de agosto?"
          rotulo="Pedir ajuda com a receita de agosto"
        />
        <Espiao />
      </AssistantProvider>,
    );
    await clicar(/pedir ajuda/i);

    expect(screen.getByTestId("espiao-aberto").textContent).toBe("sim");
    expect(corposEnviados).toHaveLength(1);
  });
});

/** Lê o `aberto` do contexto sem depender do painel inteiro. */
function Espiao() {
  const v = useAssistente();
  return <span data-testid="espiao-aberto">{v?.aberto ? "sim" : "nao"}</span>;
}

/**
 * O CONTRATO DE FOCO DA PONTE (D146) — gate `acessibilidade` do sprint 6.
 *
 * ☠️ O JSDOM NÃO DECIDE O QUE É DO NAVEGADOR — terceira ocorrência registrada
 * no "Não repetir", e ela morde aqui: `fireEvent.click` **não move o foco para
 * o botão** (o navegador move, no `mousedown`). Um caso que abrisse pelo clique
 * e depois afirmasse "o foco voltou" passaria pelo foco de MONTAGEM, sem provar
 * nada. Por isso cada caso abaixo **coloca o foco à mão antes e assere que ele
 * está lá** — reproduzir o navegador é trabalho do teste.
 */
describe("o foco volta para QUEM ABRIU, não para o FAB (D146, B36)", () => {
  function Painel() {
    const a = useAssistente();
    if (!a) return null;
    return (
      <>
        <span data-testid="aberto">{a.aberto ? "sim" : "nao"}</span>
        <button data-testid="fab" onClick={() => a.fechar(document.getElementById("fab-real") ?? null)}>
          fechar
        </button>
      </>
    );
  }

  it("@spec:AC-6.1.3 ☠️ fechar devolve o foco ao botão DO CARTÃO", async () => {
    render(
      <AssistantProvider memberRole={GESTAO}>
        <AskAboutButton
          superficie="financeiro.resumo"
          params={{ periodo: "2026-08" }}
          pergunta="O que explica o resultado de agosto?"
          rotulo="Pedir ajuda com a receita de agosto"
        />
        <button id="fab-real" data-testid="fab-real">FAB</button>
        <Painel />
      </AssistantProvider>,
    );

    const doCartao = screen.getByRole("button", { name: /pedir ajuda/i });
    /* ☠️ O FOCO À MÃO, e a asserção de que ele está lá: sem isto o caso
       mediria o foco de montagem em vez do que ele afirma medir. */
    doCartao.focus();
    expect(document.activeElement).toBe(doCartao);

    await clicar(/pedir ajuda/i);
    expect(screen.getByTestId("aberto").textContent).toBe("sim");

    await act(async () => {
      fireEvent.click(screen.getByTestId("fab"));
      /* O `requestAnimationFrame` do provider precisa correr. */
      await new Promise((r) => requestAnimationFrame(() => r(null)));
    });

    expect(document.activeElement).toBe(doCartao);
  });

  it("☠️ se o cartão SAIU da tela, o foco vai para o FAB e NÃO para o `<body>`", async () => {
    /*
     * ☠️ ESTE CASO NASCEU DO GATE DE ACESSIBILIDADE, e o defeito que ele guarda
     * é o B36 voltando por uma porta nova. O painel é NÃO-MODAL: dá para
     * navegar com ele aberto. Abrir pelo cartão, trocar de tela e fechar
     * deixava o `origemRef` apontando para um nó DESANEXADO — e `focus()` fora
     * do documento não faz nada, então o foco cai no `<body>`.
     *
     * A mutação que ele mata: tirar o `isConnected` do provider.
     */
    function Tela({ mostrarCartao }: { mostrarCartao: boolean }) {
      return (
        <AssistantProvider memberRole={GESTAO}>
          {mostrarCartao && (
            <AskAboutButton
              superficie="financeiro.resumo"
              params={{ periodo: "2026-08" }}
              pergunta="O que explica o resultado de agosto?"
              rotulo="Pedir ajuda com a receita de agosto"
            />
          )}
          <button id="fab-real" data-testid="fab-real">FAB</button>
          <Painel />
        </AssistantProvider>
      );
    }

    const tela = render(<Tela mostrarCartao />);
    const doCartao = screen.getByRole("button", { name: /pedir ajuda/i });
    doCartao.focus();
    expect(document.activeElement).toBe(doCartao);

    await clicar(/pedir ajuda/i);
    /* A pessoa navega: o cartão sai do DOM com o painel ainda aberto. */
    await act(async () => {
      tela.rerender(<Tela mostrarCartao={false} />);
    });
    expect(doCartao.isConnected).toBe(false);

    await act(async () => {
      fireEvent.click(screen.getByTestId("fab"));
      await new Promise((r) => requestAnimationFrame(() => r(null)));
    });

    expect(document.activeElement).toBe(screen.getByTestId("fab-real"));
    expect(document.activeElement).not.toBe(document.body);
  });
});
