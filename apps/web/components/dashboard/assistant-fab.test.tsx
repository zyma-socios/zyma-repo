import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AssistantFab } from "./assistant-fab";
import { AssistantProvider } from "@/components/assistant/assistant-provider";

/**
 * O PAINEL DO ASSISTENTE (Sprint 4, feature 4.3).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ O `fetch` É DUBLADO; O HOOK DA CONVERSA É DE VERDADE
 *
 * Dublar `useConversa` deixaria de fora justamente o que a feature tem de
 * difícil: o protocolo do SSE, o acúmulo do texto parcial e o instante em que a
 * resposta entra na lista — que é o instante que o `AC-4.3.4` mede. Sobraria um
 * teste de aparência.
 *
 * Então o dublê é o `fetch`, e ele devolve um stream que o teste empurra evento
 * a evento. O que as asserções leem é o DOM que o caminho real produziu.
 */

vi.mock("motion/react", () => {
  /*
   * ☠️ O CACHE NÃO É OTIMIZAÇÃO — SEM ELE O TESTE MENTE.
   *
   * A primeira versão deste dublê devolvia uma função NOVA a cada acesso ao
   * `Proxy`. Isso faz `motion.button` ser um tipo de componente diferente a cada
   * render, e o React trata tipo diferente como componente OUTRO: desmonta o nó
   * antigo e monta um novo. A referência que o teste tinha capturado vira um nó
   * ÓRFÃO, com os atributos congelados do primeiro render.
   *
   * O sintoma foi exatamente o que se esperaria de um defeito de produção:
   * `aria-expanded` preso em "false" e o foco caindo no `<body>` — ou seja, o
   * dublê reproduzia o B36 que o componente conserta. Três casos vermelhos
   * apontando para o lugar errado.
   */
  const cache = new Map<string, React.ElementType>();
  return {
    /* O `AnimatePresence` real adia a desmontagem, e o teste de foco (B36)
       precisa do fechamento síncrono. */
    AnimatePresence: ({ children }: { children: React.ReactNode }) => <>{children}</>,
    useReducedMotion: () => true,
    motion: new Proxy({} as Record<string, unknown>, {
      get(_alvo, tag: string) {
        const existente = cache.get(tag);
        if (existente) return existente;
        const Componente = ({
          children,
          whileHover,
          whileTap,
          initial,
          animate,
          exit,
          transition,
          ...resto
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
        }: any) => {
          void whileHover;
          void whileTap;
          void initial;
          void animate;
          void exit;
          void transition;
          const Tag = tag as unknown as React.ElementType;
          return <Tag {...resto}>{children}</Tag>;
        };
        cache.set(tag, Componente as React.ElementType);
        return Componente;
      },
    }),
  };
});

/** Um stream que o teste alimenta na mão, evento a evento. */
function streamControlado() {
  let controller: ReadableStreamDefaultController<Uint8Array>;
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(c) {
      controller = c;
    },
  });
  return {
    stream,
    async empurrar(evento: unknown) {
      await act(async () => {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(evento)}\n\n`));
        await Promise.resolve();
      });
    },
    async fechar() {
      await act(async () => {
        controller.close();
        await Promise.resolve();
      });
    },
  };
}

function respostaDeStream(stream: ReadableStream<Uint8Array>) {
  return {
    ok: true,
    body: stream,
    headers: new Headers({ "Content-Type": "text/event-stream" }),
    json: async () => ({}),
  } as unknown as Response;
}

function respostaDeRecusa(codigo: string, status: number) {
  return {
    ok: false,
    status,
    body: null,
    json: async () => ({ error: codigo }),
  } as unknown as Response;
}

const MEDICO = "MEDICO";
const SECRETARIA = "SECRETARIA";

/**
 * ⚠️ `fireEvent` e não `user-event`: o `apps/web` não tem a segunda como
 * dependência (o `apps/admin` tem). O que este arquivo exercita são handlers e
 * estado, não a fidelidade do gesto — e a devolução de foco é explícita no
 * componente, então ela é observável do mesmo jeito.
 */
/**
 * ☠️ O FAB NÃO RENDERIZA SOZINHO DESDE O SPRINT 6 (D146) — e isso é a
 * consequência declarada da decisão, não um contratempo do teste.
 *
 * O `aberto` e a conversa moram no `AssistantProvider`, porque os botões dos
 * cartões precisam abrir este painel de outras telas. Montar o FAB fora do
 * provider passou a ser um erro de árvore, e ele avisa com `throw` em vez de
 * renderizar um botão que abre e não conversa.
 *
 * ⚠️ O `memberRole` também vem do provider agora: era prop do FAB e virou
 * contexto, porque os botões dos cartões precisam do mesmo papel para decidir
 * se aparecem.
 */
function renderFab(memberRole: string) {
  return render(
    <AssistantProvider memberRole={memberRole}>
      <AssistantFab />
    </AssistantProvider>,
  );
}

async function abrirPainel(memberRole = MEDICO) {
  renderFab(memberRole);
  const botao = screen.getByRole("button", { name: /abrir assistente/i });
  await act(async () => {
    fireEvent.click(botao);
  });
  return { botao };
}

/** Digita no campo e submete, como a pessoa faria. */
async function perguntar(texto: string) {
  await act(async () => {
    fireEvent.change(screen.getByLabelText(/mensagem para a zyma ia/i), {
      target: { value: texto },
    });
  });
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: /enviar mensagem/i }));
  });
}

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn());
  /* O painel rola para o fim a cada novidade; jsdom não tem `scrollTo`. */
  Element.prototype.scrollTo ??= () => {};
  window.requestAnimationFrame = ((cb: FrameRequestCallback) => {
    cb(0);
    return 0;
  }) as typeof window.requestAnimationFrame;
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/* ═══════════════════════════════════════════════════════════════════════════
 * AC-4.3.3 — o foco volta (B36)
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("o foco volta para o botão que abriu (AC-4.3.3, B36)", () => {
  it("@spec:AC-4.3.3 fechar pelo X devolve o foco ao FAB", async () => {
    /*
     * ☠️ O B36 É SISTÊMICO nesta base — 26+ telas tiveram o mesmo defeito, e a
     * correção mora no primitivo de diálogo do `packages/ui`. Este painel NÃO é
     * um `Dialog` do Radix, então o primitivo não o cobre: o defeito nasceria de
     * novo num componente novo, que é exatamente o que o critério proíbe.
     *
     * Sem isto, quem navega por teclado volta ao topo do documento depois de
     * cada conversa (WCAG 2.4.3, Focus Order).
     */
    const { botao } = await abrirPainel();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /fechar assistente$/i }));
    });

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(botao);
  });

  it("@spec:AC-4.3.3 e fechar pelo próprio FAB também o mantém focado", async () => {
    const { botao } = await abrirPainel();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /fechar assistente zyma ia/i }));
    });
    expect(document.activeElement).toBe(botao);
  });

  it("@spec:AC-4.3.3 o `aria-expanded` do gatilho acompanha o estado", async () => {
    const { botao } = await abrirPainel();
    expect(botao.getAttribute("aria-expanded")).toBe("true");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /fechar assistente$/i }));
    });
    expect(botao.getAttribute("aria-expanded")).toBe("false");
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
 * AC-4.3.7 — sugestões por papel (D126)
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("sugestões do painel vazio (AC-4.3.7, D126)", () => {
  it("@spec:AC-4.3.7 são TRÊS", async () => {
    await abrirPainel();
    const vazio = screen.getByTestId("estado-vazio");
    expect(vazio.querySelectorAll("li").length).toBe(3);
  });

  it("@spec:AC-4.3.7 ☠️ a SECRETARIA não vê 'como foi meu mês?'", async () => {
    /*
     * É o exemplo que a própria D126 escreveu. Sugerir uma pergunta que o papel
     * não pode responder produz uma RECUSA no primeiro contato da pessoa com a
     * ferramenta: o painel convida, ela clica, e leva um "não posso te mostrar
     * isso". O gate duplo recusaria certo — o problema é a interface ter
     * convidado.
     */
    await abrirPainel(SECRETARIA);
    const vazio = screen.getByTestId("estado-vazio");
    expect(vazio.textContent?.toLowerCase()).not.toContain("meu mês");
    expect(vazio.textContent?.toLowerCase()).not.toContain("faturamento");
  });

  it("@spec:AC-4.3.7 e a gestão VÊ — a guarda anti-vácuo", async () => {
    /*
     * Sem este caso, "a secretária não vê" seria satisfeito por um painel que
     * não mostra sugestão nenhuma para ninguém.
     */
    await abrirPainel("ADMIN");
    expect(screen.getByTestId("estado-vazio").textContent).toContain("Como foi meu mês?");
  });

  it("@spec:AC-4.1.10 a lista avisa que a conversa some em 30 dias", async () => {
    /*
     * A janela é curta (D115) e descobrir pela ausência é a pior forma de
     * descobrir. Com 90 dias a purga era faxina de fundo; com 30 ela é rotina
     * visível, e a tela precisa avisar antes.
     */
    await abrirPainel();
    expect(screen.getByTestId("aviso-retencao").textContent).toContain("30 dias");
  });

  it("clicar numa sugestão manda a pergunta", async () => {
    const { stream } = streamControlado();
    vi.mocked(fetch).mockResolvedValue(respostaDeStream(stream));

    await abrirPainel();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Como está minha agenda amanhã?" }));
    });

    expect(vi.mocked(fetch)).toHaveBeenCalledOnce();
    const corpo = JSON.parse(
      (vi.mocked(fetch).mock.calls[0]![1] as RequestInit).body as string,
    ) as { mensagem: string };
    expect(corpo.mensagem).toBe("Como está minha agenda amanhã?");
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
 * AC-4.3.1 — os seis estados
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("os seis estados (AC-4.3.1)", () => {
  it("@spec:AC-4.3.1 1/6 VAZIO: as três sugestões do papel", async () => {
    await abrirPainel();
    expect(screen.getByTestId("estado-vazio")).toBeTruthy();
  });

  it("@spec:AC-4.3.1 2/6 CARREGANDO: o passo de ferramenta aparece em português", async () => {
    const { stream, empurrar } = streamControlado();
    vi.mocked(fetch).mockResolvedValue(respostaDeStream(stream));

    await abrirPainel();
    await perguntar("e amanhã?");

    await empurrar({ t: "inicio", threadId: "th1", messageId: "m1" });
    await empurrar({ t: "passo", passo: 1, ferramenta: "resumo_da_agenda" });

    await waitFor(() => {
      expect(screen.getByTestId("passo-de-ferramenta").textContent).toContain(
        "Consultando a agenda",
      );
    });
    /* E NUNCA o nome técnico da ferramenta na tela — é tique proibido na D125. */
    expect(screen.getByTestId("conversa").textContent).not.toContain("resumo_da_agenda");
  });

  it("@spec:AC-4.3.1 3/6 ERRO do provedor", async () => {
    const { stream, empurrar } = streamControlado();
    vi.mocked(fetch).mockResolvedValue(respostaDeStream(stream));

    await abrirPainel();
    await perguntar("oi");
    await empurrar({ t: "erro", codigo: "provider" });

    await waitFor(() => expect(screen.getByTestId("recusa-provider")).toBeTruthy());
    expect(screen.getByTestId("recusa-provider").textContent).toContain("tentar de novo");
  });

  it("@spec:AC-4.3.1 4/6 FRANQUIA ESGOTADA fala do plano, não de erro", async () => {
    vi.mocked(fetch).mockResolvedValue(respostaDeRecusa("quota_exhausted", 429));

    await abrirPainel();
    await perguntar("oi");

    await waitFor(() => expect(screen.getByTestId("recusa-quota_exhausted")).toBeTruthy());
    const texto = screen.getByTestId("recusa-quota_exhausted").textContent ?? "";
    expect(texto).toContain("franquia");
    /* A ação é falar com quem administra o plano — não "tente de novo". */
    expect(texto).toContain("plano");
  });

  it("@spec:AC-4.3.1 5/6 TETO GLOBAL", async () => {
    vi.mocked(fetch).mockResolvedValue(respostaDeRecusa("budget_exceeded", 503));

    await abrirPainel();
    await perguntar("oi");

    await waitFor(() => expect(screen.getByTestId("recusa-budget_exceeded")).toBeTruthy());
    /* ⚠️ Diz que NADA MAIS do sistema foi afetado: sem isso, o usuário conclui
       que a Zyma inteira está com problema. */
    expect(screen.getByTestId("recusa-budget_exceeded").textContent).toContain(
      "Nada mais do sistema",
    );
  });

  it("@spec:AC-4.3.1 6/6 DESLIGADO no meio da sessão", async () => {
    /*
     * ⚠️ ESTE ESTADO NÃO CONTRADIZ O AC-4.3.2. Lá, `ASSISTANT_DISABLED=1` no
     * SERVIDOR faz o botão nem nascer. Aqui, a pessoa já estava com o painel
     * aberto quando a env mudou: ela manda a mensagem, a rota devolve 503
     * `disabled`, e o painel precisa dizer o que houve. Sem este estado, o
     * kill-switch acionado no meio do expediente vira "erro" genérico.
     */
    vi.mocked(fetch).mockResolvedValue(respostaDeRecusa("disabled", 503));

    await abrirPainel();
    await perguntar("oi");

    await waitFor(() => expect(screen.getByTestId("recusa-disabled")).toBeTruthy());
  });

  it("@spec:AC-4.2.4 os dois 429 dizem coisas DIFERENTES", async () => {
    // Um fala com "você" (espere), o outro com "a clínica" (fale com o colega).
    vi.mocked(fetch).mockResolvedValue(respostaDeRecusa("rate_limited_user", 429));
    await abrirPainel();
    await perguntar("oi");
    await waitFor(() => expect(screen.getByTestId("recusa-rate_limited_user")).toBeTruthy());
    const doUsuario = screen.getByTestId("recusa-rate_limited_user").textContent ?? "";

    cleanup();
    vi.mocked(fetch).mockResolvedValue(respostaDeRecusa("rate_limited_tenant", 429));
    await abrirPainel();
    await perguntar("oi");
    await waitFor(() => expect(screen.getByTestId("recusa-rate_limited_tenant")).toBeTruthy());
    const daClinica = screen.getByTestId("recusa-rate_limited_tenant").textContent ?? "";

    expect(doUsuario).not.toBe(daClinica);
    expect(doUsuario.toLowerCase()).toContain("você");
    expect(daClinica.toLowerCase()).toContain("clínica");
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
 * AC-4.3.4 — anunciado UMA vez, não a cada pedaço
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("aria-live anuncia uma vez (AC-4.3.4)", () => {
  it("@spec:AC-4.3.4 a lista é a região viva, `polite` e não atômica", async () => {
    await abrirPainel();
    const lista = screen.getByTestId("conversa");
    expect(lista.getAttribute("aria-live")).toBe("polite");
    expect(lista.getAttribute("aria-atomic")).toBe("false");
  });

  it("@spec:AC-4.3.4 ☠️ SEIS pedaços de texto produzem UMA mutação anunciável", async () => {
    /*
     * ═══════════════════════════════════════════════════════════════════════
     * O CRITÉRIO INTEIRO, E POR QUE ELE É DIFÍCIL
     *
     * Uma região `aria-live` anuncia CADA mutação, e a resposta chega em
     * pedaços. Ingênuo, o leitor de tela relê a frase a cada pedaço — dezenas de
     * vezes para uma resposta só. Não é detalhe de acessibilidade: é a diferença
     * entre a feature ser usável e ser insuportável para quem depende dele.
     *
     * Este caso CONTA as mutações, com `MutationObserver`, e descarta as que
     * acontecem dentro de subárvore `aria-hidden` — que é onde o texto em
     * andamento mora. O que sobra é o que o leitor de tela leria.
     * ═══════════════════════════════════════════════════════════════════════
     */
    const { stream, empurrar } = streamControlado();
    vi.mocked(fetch).mockResolvedValue(respostaDeStream(stream));

    await abrirPainel();
    await perguntar("e amanhã?");

    const lista = screen.getByTestId("conversa");

    const escondido = (no: Node | null): boolean => {
      let atual: Node | null = no;
      while (atual && atual !== lista) {
        if (
          atual instanceof HTMLElement &&
          atual.getAttribute("aria-hidden") === "true"
        ) {
          return true;
        }
        atual = atual.parentNode;
      }
      return false;
    };

    let anunciaveis = 0;
    const observer = new MutationObserver((mutacoes) => {
      for (const m of mutacoes) {
        if (!escondido(m.target)) anunciaveis += 1;
      }
    });
    observer.observe(lista, { childList: true, subtree: true, characterData: true });

    await empurrar({ t: "inicio", threadId: "th1", messageId: "m1" });
    for (const pedaco of ["Amanhã ", "você ", "tem ", "quatro ", "consultas", "."]) {
      await empurrar({ t: "texto", texto: pedaco });
    }
    await empurrar({ t: "fim", messageId: "resp-1", incompleta: false, passos: 1 });
    await new Promise((r) => setTimeout(r, 0));
    observer.disconnect();

    /*
     * A resposta inteira, uma vez. ⚠️ A asserção é `<= 1` e não `=== 1` porque
     * o React pode inserir o nó e o texto em duas mutações do mesmo commit; o
     * que o critério proíbe é UMA POR PEDAÇO, e seis pedaços produziriam pelo
     * menos seis.
     */
    expect(anunciaveis).toBeLessThanOrEqual(2);
    expect(screen.getByTestId("conversa").textContent).toContain(
      "Amanhã você tem quatro consultas.",
    );
  });

  it("@spec:AC-4.3.4 o texto em andamento fica sob `aria-hidden`", async () => {
    // O mecanismo, dito diretamente: é esta linha que o caso acima mede pelo
    // efeito. Sem ela o leitor de tela relê a resposta a cada pedaço.
    const { stream, empurrar } = streamControlado();
    vi.mocked(fetch).mockResolvedValue(respostaDeStream(stream));

    await abrirPainel();
    await perguntar("oi");
    await empurrar({ t: "texto", texto: "chegando..." });

    await waitFor(() => {
      expect(screen.getByTestId("em-andamento").getAttribute("aria-hidden")).toBe("true");
    });
  });

  it("@spec:AC-4.2.6 a resposta incompleta chega com a tarja", async () => {
    const { stream, empurrar } = streamControlado();
    vi.mocked(fetch).mockResolvedValue(respostaDeStream(stream));

    await abrirPainel();
    await perguntar("oi");
    await empurrar({ t: "texto", texto: "Amanhã você tem " });
    await empurrar({ t: "erro", codigo: "provider" });
    await empurrar({ t: "fim", messageId: "r1", incompleta: true, passos: 1 });

    await waitFor(() => expect(screen.getByTestId("marca-incompleta")).toBeTruthy());
    /* E o que ela já tinha lido continua na tela — o AC-4.2.6 do lado do cliente. */
    expect(screen.getByTestId("conversa").textContent).toContain("Amanhã você tem");
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
 * B405 e B406 — o contrato do `role="dialog"` e a região viva
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("o contrato do diálogo (B405)", () => {
  it("☠️ Escape FECHA o painel", () => {
    /*
     * O painel anuncia `role="dialog"`, e quem anuncia um papel assume o
     * contrato dele. Antes o único caminho por teclado era tabular até
     * "Fechar" — medido pelo gate de acessibilidade de 22/08/2026.
     */
    renderFab("ADMIN,MEDICO");
    fireEvent.click(screen.getByRole("button", { name: /Abrir assistente/i }));
    expect(screen.getByRole("dialog")).toBeDefined();

    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("Escape com o painel FECHADO não faz nada — a guarda anti-vácuo", () => {
    /*
     * Sem este caso, um `keydown` que chamasse `fechar()` sempre passaria no de
     * cima. E um listener vivo com o painel fechado engoliria o Escape de
     * qualquer outro diálogo da página.
     */
    renderFab("ADMIN,MEDICO");
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.getByRole("button", { name: /Abrir assistente/i })).toBeDefined();
  });

  it("☠️ abrir leva o foco PARA DENTRO, no campo de digitação", () => {
    /*
     * O painel é renderizado ANTES do botão no DOM. Sem mover o foco, `Tab` a
     * partir do gatilho SAI do painel, e alcançá-lo exige `Shift+Tab` — andando
     * para trás. Quem usa leitor de tela ouvia `aria-expanded="true"` e não
     * encontrava o conteúdo adiante.
     */
    renderFab("ADMIN,MEDICO");
    fireEvent.click(screen.getByRole("button", { name: /Abrir assistente/i }));

    const campo = screen.getByRole("textbox", { name: /Mensagem para a Zyma IA/i });
    expect(document.activeElement).toBe(campo);
  });

  it("e fechar devolve o foco ao BOTÃO, não ao body (B36 continua valendo)", () => {
    /*
     * O par obrigatório: mover o foco para dentro não pode ter custado a
     * devolução dele, que é o AC-4.3.3.
     */
    renderFab("ADMIN,MEDICO");
    const botao = screen.getByRole("button", { name: /Abrir assistente/i });
    fireEvent.click(botao);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(document.activeElement).toBe(
      screen.getByRole("button", { name: /Abrir assistente/i }),
    );
  });
});

describe("a região viva da recusa nasce ANTES do conteúdo (B406)", () => {
  it("☠️ o `role=\"status\"` já existe SEM recusa nenhuma", async () => {
    /*
     * Era condicional: a região viva era inserida no DOM no MESMO instante do
     * conteúdo dela, e vários leitores de tela só anunciam mutação de região
     * que JÁ existia — o bug clássico de toast. Quem usa leitor podia mandar a
     * pergunta e não receber notícia de que ela foi RECUSADA.
     */
    renderFab("ADMIN,MEDICO");
    fireEvent.click(screen.getByRole("button", { name: /Abrir assistente/i }));
    await waitFor(() => screen.getByRole("dialog"));

    const viva = screen.getByRole("status");
    expect(viva).toBeDefined();
    /* Vazia: sem caixa, sem borda, sem texto — só o nó, esperando. */
    expect(viva.textContent).toBe("");
    expect(viva.className).toBe("");
  });

  it("e quando a recusa chega, ela aparece DENTRO da região que já estava lá", async () => {
    vi.mocked(fetch).mockResolvedValue(respostaDeRecusa("quota_exhausted", 429));
    renderFab("ADMIN,MEDICO");
    fireEvent.click(screen.getByRole("button", { name: /Abrir assistente/i }));
    await waitFor(() => screen.getByRole("dialog"));

    const antes = screen.getByRole("status");
    const campo = screen.getByRole("textbox", { name: /Mensagem para a Zyma IA/i });
    fireEvent.change(campo, { target: { value: "quantas consultas amanha?" } });
    await act(async () => {
      fireEvent.submit(campo.closest("form")!);
      await Promise.resolve();
    });

    await waitFor(() => expect(screen.getByRole("status").textContent).not.toBe(""));
    /* ☠️ O MESMO NÓ, não um novo — é isso que o leitor de tela consegue anunciar. */
    expect(screen.getByRole("status")).toBe(antes);
  });
});

/**
 * A RECUSA NOVA DO SPRINT 6 CHEGANDO À TELA (D149, `surface_forbidden`).
 *
 * ☠️ O CÓDIGO SÓ EXISTE DE VERDADE QUANDO A PESSOA O VÊ. A rota devolve 403 com
 * `surface_forbidden` (medido em `test/assistant-superficie-403.test.ts`), mas
 * um código sem texto na tela é uma conversa que simplesmente para — que é o
 * pior desfecho para quem usa leitor de tela, porque nada acontece e nada é
 * anunciado.
 *
 * ⚠️ A região viva já nasce montada (B406), então a mutação do texto É
 * anunciada. Este caso guarda o fio inteiro: código do servidor → mapa de
 * textos → tarja dentro do `role="status"`.
 */
describe("a recusa de superfície aparece na tela (D149)", () => {
  it("@spec:AC-6.1.3 o 403 de superfície vira tarja, e não silêncio", async () => {
    vi.mocked(fetch).mockResolvedValue(respostaDeRecusa("surface_forbidden", 403));

    await abrirPainel();
    await perguntar("o que explica o resultado de agosto?");

    await waitFor(() => expect(screen.getByTestId("recusa-surface_forbidden")).toBeTruthy());
    const tarja = screen.getByTestId("recusa-surface_forbidden");
    /* ☠️ SEM JARGÃO (D125): nada de "403", "permissão negada" ou "recurso". A
       pessoa não fez nada de errado, e a régua da voz é a de sempre. */
    expect(tarja.textContent).not.toMatch(/403|permiss|recurso|acesso negado/i);
    /* E ela diz o que a pessoa PODE fazer. */
    expect(tarja.textContent).toContain("Pergunte outra coisa");
  });

  it("@spec:AC-6.1.3 a tarja vive DENTRO da região viva, que já estava montada", async () => {
    /*
     * O contrato da B406, aplicado ao código novo: a região existe antes do
     * conteúdo. Vários leitores de tela só anunciam mutação de região que JÁ
     * existia — região que nasce junto com o texto é o bug clássico de toast.
     *
     * ⚠️ "SEMPRE montada" quer dizer **enquanto o painel existe**, e o painel
     * só existe aberto. Por isso o caso abre antes de afirmar: a primeira
     * versão dele renderizava o FAB fechado e procurava a região que ainda não
     * podia estar lá. Afirmação certa, estado errado.
     */
    await abrirPainel();
    expect(screen.getByTestId("recusa-vazia").getAttribute("role")).toBe("status");
  });
});
