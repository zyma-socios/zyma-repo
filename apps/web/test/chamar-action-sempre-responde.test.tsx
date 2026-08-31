// @vitest-environment jsdom
import { Component, useTransition, type ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { FRASES_COM_GESTO, FRASES_SEM_GESTO } from "@repo/contracts";

/**
 * A BANCADA DO HELPER DO CLIQUE QUE SEMPRE RESPONDE — **B446**, fatia 0.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ A PROPRIEDADE, E SOBRE QUE DOMÍNIO
 *
 * **A propriedade**: `chamarAction` nunca deixa o médico sem resposta e nunca
 * rejeita — com UMA exceção nomeada, o sinal do framework, que tem de
 * atravessar intacto. O que ela devolve é o valor da action, intacto, ou
 * `null` depois de ter avisado.
 *
 * ⚠️ **A propriedade NÃO é a forma do conserto** (regra permanente do
 * `AGENTS.md`). Nenhum caso aqui confere se existe `try`, se existe `finally`,
 * se o `catch` chama tal função ou se o helper tem tal linha. A pergunta é
 * sempre *o que tem de ser verdade sobre a SAÍDA?* — e a saída é: o que o
 * médico leu, o que rodou, e o que o chamador recebeu de volta.
 *
 * **O domínio**: a irmã da regra acima cobra TODO o domínio, nunca um ponto.
 * Aqui o domínio é o produto de três eixos, e cada um é varrido inteiro:
 *
 *   1. **toda frase** — `FRASES_COM_GESTO` ∪ `FRASES_SEM_GESTO`, lidas do
 *      `@repo/contracts` em tempo de execução. Frase nova entra na varredura
 *      sozinha; lista escrita à mão aqui envelheceria em silêncio.
 *   2. **todo desfecho** — resolve · resolve `{ ok:false }` · rejeita com
 *      `Error` · lança o que não é `Error` · sinal do framework.
 *   3. **todo prefixo de sinal** do Next, e cada um também embrulhado em
 *      `cause`.
 *
 * ⚠️ **ÂNCORA ANTI-VÁCUO em cada eixo.** Varredura que não acha nada passa nos
 * dois sentidos: as listas são aferidas como não-vazias e disjuntas, o caminho
 * feliz é medido antes dos casos de falha, o espião de toast é provado
 * registrando num caso de controle, e o reconhecedor de sinal tem uma âncora
 * que o obriga a dizer NÃO. Sem elas, um `doMock` que não pegasse — ou um
 * `ehSinalDoFramework` que devolvesse `true` sempre — deixaria a suíte verde
 * sobre um helper que engole todas as respostas do médico.
 *
 * ⚠️ **Não casa COPY como comportamento.** O helper não decide nada por texto;
 * os casos de copy no fim afirmam propriedades DA copy — e essa varredura cobre
 * **grafia, não semântica**, furo declarado lá.
 *
 * ⚠️ **Sem tag `@spec:`**: não há acceptance criterion para esta janela, e tag
 * apontando para criterion de outro assunto é cobertura falsa (B424).
 */

/** Vocabulário que o médico com paciente na frente não pode ler na tela. */
const JARGAO = [
  "TypeError",
  "Failed to fetch",
  "server action",
  "undefined",
  "[object Object]",
  "Error:",
];

/** O que o médico percebeu, e o que saiu pela porta do alarme. */
interface Registro {
  toasts: { canal: string; texto: string }[];
  gestos: number;
  /** O que chegou ao `captureException` — o objeto, não uma cópia dele. */
  reportados: unknown[];
}

interface Bancada {
  registro: Registro;
  /** O `executarGesto` das opções, já contando. */
  gesto: () => void;
  chamarAction: typeof import("@/lib/chamar-action").chamarAction;
}

/**
 * Instala os dublês e importa o helper JÁ ligado a eles.
 *
 * `vi.resetModules()` antes de cada montagem: sem ele o segundo caso importa o
 * helper preso aos dublês do primeiro e mede o NADA.
 *
 * ⚠️ Os erros de cada caso são construídos DENTRO do caso, nunca aqui em cima:
 * com `resetModules` no meio, objeto criado antes do reset pode não ter a
 * identidade que o módulo recarregado enxerga — e as asserções que mais
 * importam neste arquivo são por identidade (`toBe`).
 */
async function bancada(opcoes: { dsn?: boolean; sentryLanca?: boolean } = {}): Promise<Bancada> {
  cleanup();
  vi.resetModules();
  vi.unstubAllEnvs();

  const registro: Registro = { toasts: [], gestos: 0, reportados: [] };

  vi.doMock("sonner", () => ({
    toast: {
      success: (texto: string) => registro.toasts.push({ canal: "success", texto }),
      error: (texto: string) => registro.toasts.push({ canal: "error", texto }),
      warning: (texto: string) => registro.toasts.push({ canal: "warning", texto }),
      info: (texto: string) => registro.toasts.push({ canal: "info", texto }),
    },
  }));

  vi.doMock("@sentry/nextjs", () => ({
    captureException: (erro: unknown) => {
      registro.reportados.push(erro);
      if (opcoes.sentryLanca) throw new Error("o reportador caiu");
    },
  }));

  /* O alarme só existe com DSN — é a mesma guarda de `lib/observability.ts`. */
  if (opcoes.dsn) vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", "https://chave@exemplo.ingest/1");

  const mod = await import("@/lib/chamar-action");
  return {
    registro,
    gesto: () => {
      registro.gestos += 1;
    },
    chamarAction: mod.chamarAction,
  };
}

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("chamarAction — o clique sempre responde ao médico", () => {
  /* ═══════════════════════ ÂNCORAS ANTI-VÁCUO ═══════════════════════ */

  it("ÂNCORA: o domínio de frases não está vazio, e as duas classes são disjuntas", () => {
    expect(FRASES_COM_GESTO.length).toBeGreaterThan(0);
    expect(FRASES_SEM_GESTO.length).toBeGreaterThan(0);
    /* Frase que caísse nas duas apagaria a distinção que o tipo existe para
       fazer — e o compilador deixaria passar leitura em call-site de escrita. */
    for (const frase of FRASES_COM_GESTO) {
      expect(FRASES_SEM_GESTO as readonly string[]).not.toContain(frase);
    }
  });

  it("ÂNCORA: o espião de toast registra — o dublê está de pé", async () => {
    const b = await bancada();
    await b.chamarAction(() => Promise.reject(new Error("controle")), {
      semResposta: FRASES_SEM_GESTO[0],
      rotulo: "ancora",
    });
    expect(b.registro.toasts).toHaveLength(1);
  });

  /* ═══════════════════════ O CAMINHO FELIZ ═══════════════════════ */

  it("resolve — devolve o valor INTACTO, sem toast e sem gesto", async () => {
    const b = await bancada();
    const resposta = { ok: true as const, data: { url: "https://bucket.exemplo/x.pdf" } };

    const r = await b.chamarAction(async () => resposta, {
      semResposta: FRASES_COM_GESTO[0],
      rotulo: "emitir-documento",
      executarGesto: b.gesto,
    });

    /* Por IDENTIDADE: um helper que "melhorasse" a resposta clonando-a passaria
       por igualdade estrutural e quebraria quem compara referência. */
    expect(r).toBe(resposta);
    expect(b.registro.toasts).toHaveLength(0);
    expect(b.registro.gestos).toBe(0);
  });

  it("resolve `{ ok: false }` — a RECUSA da action passa reta, sem toast do helper", async () => {
    /* A frase de recusa é da action: ela tem contexto que o helper não tem, e
       engoli-la aqui seria a mesma perda de informação que o helper combate. */
    const b = await bancada();
    const recusa = { ok: false as const, error: "Este encontro não emite receita." };

    const r = await b.chamarAction(async () => recusa, {
      semResposta: FRASES_COM_GESTO[0],
      rotulo: "emitir-documento",
      executarGesto: b.gesto,
    });

    expect(r).toBe(recusa);
    expect(b.registro.toasts).toHaveLength(0);
    expect(b.registro.gestos).toBe(0);
  });

  /* ═══════════ A REJEIÇÃO, SOBRE TODO O DOMÍNIO DE FRASES ═══════════ */

  for (const frase of FRASES_COM_GESTO) {
    it(`🔴 rejeita (escrita) — null, UM toast com a frase e o gesto roda: "${frase.slice(0, 30)}…"`, async () => {
      const b = await bancada();

      const r = await b.chamarAction(
        /* A mensagem carrega vocabulário de dev DE PROPÓSITO: se o helper a
           jogar na tela, a asserção de jargão reprova. */
        () => Promise.reject(new Error("TypeError: Failed to fetch — POST (server action)")),
        { semResposta: frase, rotulo: "escrita-qualquer", executarGesto: b.gesto },
      );

      expect(r).toBeNull();
      expect(b.registro.toasts).toEqual([{ canal: "error", texto: frase }]);
      /* UMA vez: gesto repetido é recarregar a tela duas vezes sob o médico. */
      expect(b.registro.gestos).toBe(1);
      for (const jargao of JARGAO) expect(frase).not.toContain(jargao);
    });
  }

  for (const frase of FRASES_SEM_GESTO) {
    it(`🔴 rejeita (leitura) — null e UM toast com a frase: "${frase.slice(0, 30)}…"`, async () => {
      const b = await bancada();

      const r = await b.chamarAction(
        () => Promise.reject(new Error("TypeError: Failed to fetch — POST (server action)")),
        { semResposta: frase, rotulo: "leitura-qualquer" },
      );

      expect(r).toBeNull();
      expect(b.registro.toasts).toEqual([{ canal: "error", texto: frase }]);
      expect(b.registro.gestos).toBe(0);
      for (const jargao of JARGAO) expect(frase).not.toContain(jargao);
    });
  }

  it("🔴 lança o que NÃO é `Error` — uma string ainda deixa o médico com resposta", async () => {
    /*
     * `throw "texto"` existe em código de terceiro e em resposta que não
     * desserializa. Um helper que lesse `erro.message` sem guarda quebraria
     * DENTRO do `catch` — e aí não sai toast nenhum, que é o defeito de volta
     * com um passo a mais.
     */
    const b = await bancada();

    const r = await b.chamarAction(
      () => Promise.reject("Failed to fetch") as Promise<{ ok: boolean }>,
      { semResposta: FRASES_COM_GESTO[0], rotulo: "escrita-qualquer", executarGesto: b.gesto },
    );

    expect(r).toBeNull();
    expect(b.registro.toasts).toHaveLength(1);
    expect(b.registro.gestos).toBe(1);
  });

  it("🔴 lança `null` — nem o mais degenerado dos valores derruba o catch", async () => {
    const b = await bancada();

    const r = await b.chamarAction(() => Promise.reject(null) as Promise<{ ok: boolean }>, {
      semResposta: FRASES_SEM_GESTO[0],
      rotulo: "leitura-qualquer",
    });

    expect(r).toBeNull();
    expect(b.registro.toasts).toHaveLength(1);
  });

  /* ═════════ 🔴 O SINAL DO FRAMEWORK ATRAVESSA — O RISCO MAIS CARO ═════════ */

  /**
   * ☠️ O QUE ESTE `catch` NÃO PODE ENGOLIR.
   *
   * `requireAppContext()` manda quem não tem sessão para o login, e o
   * `redirect()` do Next sinaliza POR EXCEÇÃO. Engoli-la trocaria a ida ao
   * login por um toast numa TELA MORTA — e num helper usado em 63 lugares isso
   * é pior que os 63 defeitos, porque cria um defeito novo em 63 de uma vez.
   *
   * É o espelho do caso irmão no servidor
   * (`documentos-acao-sempre-responde.test.ts`, *"o sinal de redirecionamento
   * do Next atravessa"*), com a mesma técnica: digest real e asserção por
   * IDENTIDADE — `rejects.toThrow(/NEXT_REDIRECT/)` passaria por um erro NOVO
   * com a mesma mensagem, que é justamente o que um helper "esperto" produz.
   *
   * ⚠️ Os digests vieram do pacote INSTALADO (`next@16.2.12`), não de memória:
   * `redirect-error.js`, `http-access-fallback/http-access-fallback.js` e
   * `lazy-dynamic/bailout-to-csr.js`. ☠️ E a leitura corrigiu uma crença do
   * repo: **`notFound()` neste Next emite `NEXT_HTTP_ERROR_FALLBACK;404`**, não
   * `NEXT_NOT_FOUND` — os dublês de `verificacao-rota-publica.test.tsx` usam o
   * nome antigo. Os dois estão cobertos, de propósito.
   */
  const SINAIS: { nome: string; digest: string }[] = [
    { nome: "redirect() — sessão morta", digest: "NEXT_REDIRECT;replace;/entrar;307;" },
    { nome: "notFound() deste Next", digest: "NEXT_HTTP_ERROR_FALLBACK;404" },
    { nome: "forbidden()", digest: "NEXT_HTTP_ERROR_FALLBACK;403" },
    { nome: "NEXT_NOT_FOUND (digest antigo, ainda usado por dublês)", digest: "NEXT_NOT_FOUND" },
    { nome: "bailout para CSR", digest: "BAILOUT_TO_CLIENT_SIDE_RENDERING" },
  ];

  for (const sinal of SINAIS) {
    it(`🔴 o sinal do Next ATRAVESSA intacto: ${sinal.nome}`, async () => {
      const b = await bancada({ dsn: true });
      const original = Object.assign(new Error("NEXT_SIGNAL"), { digest: sinal.digest });

      await expect(
        b.chamarAction(() => Promise.reject(original), {
          semResposta: FRASES_COM_GESTO[0],
          rotulo: "escrita-qualquer",
          executarGesto: b.gesto,
        }),
      ).rejects.toBe(original);

      /* E o médico NÃO lê um toast sobre uma tela que está indo embora — nem o
         alarme dispara sobre uma navegação que é o funcionamento normal. */
      expect(b.registro.toasts).toHaveLength(0);
      expect(b.registro.gestos).toBe(0);
      expect(b.registro.reportados).toHaveLength(0);
    });

    it(`🔴 o sinal EMBRULHADO em \`cause\` também atravessa: ${sinal.nome}`, async () => {
      const b = await bancada();
      const original = new Error("falhou ao chamar", {
        cause: Object.assign(new Error("NEXT_SIGNAL"), { digest: sinal.digest }),
      });

      await expect(
        b.chamarAction(() => Promise.reject(original), {
          semResposta: FRASES_SEM_GESTO[0],
          rotulo: "leitura-qualquer",
        }),
      ).rejects.toBe(original);
      expect(b.registro.toasts).toHaveLength(0);
    });
  }

  it("ÂNCORA do sinal: erro comum com `digest` que NÃO é sinal vira toast, não relance", async () => {
    /*
     * Sem esta, um `ehSinalDoFramework` que devolvesse `true` sempre passaria
     * em TODOS os casos acima — e engoliria a resposta do médico em 100% das
     * falhas, que é o defeito máximo deste desenho.
     */
    const b = await bancada();
    const erro = Object.assign(new Error("boom"), { digest: "1a2b3c4d5e" });

    const r = await b.chamarAction(() => Promise.reject(erro), {
      semResposta: FRASES_SEM_GESTO[0],
      rotulo: "leitura-qualquer",
    });

    expect(r).toBeNull();
    expect(b.registro.toasts).toHaveLength(1);
  });

  it("`cause` circular não trava a tela", async () => {
    const b = await bancada();
    const a = new Error("a");
    const c = new Error("c");
    (a as Error & { cause?: unknown }).cause = c;
    (c as Error & { cause?: unknown }).cause = a;

    const r = await b.chamarAction(() => Promise.reject(a), {
      semResposta: FRASES_SEM_GESTO[0],
      rotulo: "leitura-qualquer",
    });

    expect(r).toBeNull();
    expect(b.registro.toasts).toHaveLength(1);
  });

  /* ═══════════════════════ O ALARME ═══════════════════════ */

  it("🔴 o erro reportado é SINTETIZADO — o original nunca vai para o Sentry", async () => {
    /*
     * ☠️ A resposta que não desserializa pode carregar o payload ENVIADO
     * (prontuário, fala do paciente, nome), e o Sentry serializa a cadeia de
     * `cause` — foi por essa porta que a B441 passou. A asserção é dupla: o que
     * chega ao Sentry NÃO é o objeto original, e o nome do paciente não aparece
     * em canto nenhum do que chegou.
     */
    const b = await bancada({ dsn: true });
    const PACIENTE = "Maria Aparecida da Silva";
    const original = new Error(`falha ao gravar: title: "Receita de ${PACIENTE}"`, {
      cause: new Error(`payload: ${PACIENTE}`),
    });

    await b.chamarAction(() => Promise.reject(original), {
      semResposta: FRASES_COM_GESTO[0],
      rotulo: "emitir-documento",
      executarGesto: b.gesto,
    });

    await waitFor(() => expect(b.registro.reportados).toHaveLength(1));
    const enviado = b.registro.reportados[0] as Error;

    expect(enviado).not.toBe(original);
    expect(enviado.message).toContain("emitir-documento");
    expect(JSON.stringify([enviado.message, enviado.cause, enviado.stack])).not.toContain(
      PACIENTE,
    );
  });

  it("🔴 o reportador LANÇANDO não quebra o contrato: o médico lê do mesmo jeito", async () => {
    const b = await bancada({ dsn: true, sentryLanca: true });

    const r = await b.chamarAction(() => Promise.reject(new Error("boom")), {
      semResposta: FRASES_COM_GESTO[0],
      rotulo: "emitir-documento",
      executarGesto: b.gesto,
    });

    expect(r).toBeNull();
    expect(b.registro.toasts).toHaveLength(1);
    expect(b.registro.gestos).toBe(1);
    await waitFor(() => expect(b.registro.reportados).toHaveLength(1));
  });

  it("sem DSN o alarme não roda — e o médico lê exatamente igual", async () => {
    const b = await bancada({ dsn: false });

    const r = await b.chamarAction(() => Promise.reject(new Error("boom")), {
      semResposta: FRASES_SEM_GESTO[0],
      rotulo: "leitura-qualquer",
    });

    expect(r).toBeNull();
    expect(b.registro.toasts).toHaveLength(1);
    expect(b.registro.reportados).toHaveLength(0);
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
 * A COPY — propriedades sobre TODO o domínio de frases
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("a copy das duas classes", () => {
  /**
   * ⚠️ **Furo declarado**: isto cobre GRAFIA, não semântica. Redação nova que
   * afirmasse falha com outras palavras passa. O que a varredura pega é a
   * reincidência barata — copiar a frase de leitura para a classe de escrita —,
   * e é essa que já aconteceu três vezes neste repo (achado A14).
   */
  const AFIRMA_FALHA = [
    "não foi possível",
    "falhou",
    "não conseguimos",
    "tente de novo",
    "tente novamente",
  ];

  for (const frase of FRASES_COM_GESTO) {
    it(`escrita — NÃO afirma falha e não manda repetir: "${frase.slice(0, 30)}…"`, () => {
      /*
       * ⛔ B432: quando a promessa rejeita, o cliente sabe UMA coisa — não
       * recebeu resposta. Afirmar falha é a mentira que produz a segunda
       * receita sobre o mesmo ato clínico.
       */
      for (const proibido of AFIRMA_FALHA) {
        expect(`${frase.slice(0, 24)} → ${frase.toLowerCase()}`).not.toContain(proibido);
      }
      expect(frase.trim().length).toBeGreaterThan(0);
      for (const jargao of JARGAO) expect(frase).not.toContain(jargao);
      /* Manda CONFERIR: é a única informação acionável que sobra. */
      expect(frase.toLowerCase()).toContain("confira");
    });
  }

  for (const frase of FRASES_SEM_GESTO) {
    it(`leitura idempotente — PODE afirmar e manda tentar de novo: "${frase.slice(0, 30)}…"`, () => {
      /*
       * ÂNCORA do lado oposto: sem ela a varredura de cima passaria por VÁCUO —
       * uma lista de proibidos que não casa nada aprova qualquer copy.
       */
      expect(frase.toLowerCase()).toContain("tente de novo");
      expect(frase.trim().length).toBeGreaterThan(0);
      for (const jargao of JARGAO) expect(frase).not.toContain(jargao);
    });
  }
});

/* ═══════════════════════════════════════════════════════════════════════════
 * A MEDIÇÃO QUE FALTAVA — `useTransition` com callback `async` que REJEITA
 * ═══════════════════════════════════════════════════════════════════════════ */

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ A MEDIÇÃO QUE FALTAVA — E A PERGUNTA ESTAVA MAL POSTA
 *
 * Existem **11** call-sites na forma `startTransition(async () => { await
 * action() })` — contados em 28/08/2026 com
 * `grep -rn "startTransition(async" apps/web/{app,components,lib}` fora de
 * `*.test.*`, em 9 arquivos (3 em `ajustes/subscription-manager.tsx`, 2 em
 * `pacientes/patient-actions-menu.tsx`) — e ninguém tinha medido o `isPending`
 * quando essa callback REJEITA. A resposta
 * medida (28/08/2026, `react@19.2.7`, jsdom) é que **a pergunta não tem
 * resposta**, porque não sobra componente para ficar pendente:
 *
 *   • **sem fronteira de erro** — o React derruba a RAIZ inteira. O `<body>`
 *     mediu 63 → 11 caracteres: a tela fica em branco.
 *   • **com fronteira** — a fronteira captura, e o fallback SUBSTITUI a
 *     subárvore. Em `apps/web` existem três (`app/(app)/error.tsx`,
 *     `app/(public)/error.tsx`, `app/(app)/suporte/error.tsx`), então este é o
 *     caso real: o médico perde a tela e o que tinha digitado nela.
 *
 * ☠️ **A primeira medição deste caso mediu um CADÁVER** e por pouco não virou
 * veredito falso: eu segurei a referência do botão, li `aria-busy="true"` num
 * nó **já removido do documento** e quase relatei *"o isPending fica preso"*.
 * O que estava preso era o atributo de um nó órfão. Foi `document.body.contains`
 * que separou — é a classe de erro dominante deste repo, *asserção sobre o
 * objeto errado*.
 *
 * ✅ **O que isso decide para a fatia dos `startTransition`**: eles NÃO precisam
 * de estado próprio de "ocupado". Como `chamarAction` nunca rejeita, a callback
 * da transition passa a nunca rejeitar, a fronteira nunca é atingida e o
 * `isPending` fecha o ciclo normalmente — é o terceiro caso abaixo, medido.
 * O sinal do framework continua atravessando: a fronteira do Next relança o que
 * `isNextRouterError` reconhece (`error-boundary.js:55`), então relançá-lo de
 * dentro da transition preserva a ida ao login.
 *
 * ⛔ **O que estes casos NÃO provam** (regra permanente): jsdom não decide o
 * que é do navegador. O que se afere aqui é estado e montagem de React, que
 * jsdom representa com honestidade; foco, visibilidade e pintura ficam de fora.
 */
class FronteiraDeErro extends Component<{ children: ReactNode }, { erro: unknown }> {
  state: { erro: unknown } = { erro: null };
  static getDerivedStateFromError(erro: unknown) {
    return { erro };
  }
  render() {
    if (this.state.erro) return <p role="alert">a fronteira capturou</p>;
    return this.props.children;
  }
}

function BotaoComTransition({ acao }: { acao: () => Promise<unknown> }) {
  const [pendente, iniciar] = useTransition();
  return (
    <button
      type="button"
      aria-busy={pendente}
      onClick={() => {
        iniciar(async () => {
          await acao();
        });
      }}
    >
      agir
    </button>
  );
}

describe("useTransition com callback async — o que acontece quando ela rejeita", () => {
  it("ÂNCORA: resolvendo, o isPending sobe e volta a false", async () => {
    let liberar: (() => void) | undefined;
    const acao = () =>
      new Promise<void>((resolve) => {
        liberar = resolve;
      });

    render(<BotaoComTransition acao={acao} />);
    const botao = screen.getByRole("button", { name: "agir" });

    await act(async () => {
      fireEvent.click(botao);
    });
    expect(botao).toHaveAttribute("aria-busy", "true");

    await act(async () => {
      liberar?.();
    });
    await waitFor(() => expect(botao).toHaveAttribute("aria-busy", "false"));
  });

  it("🔴 MEDIÇÃO (sem fronteira): rejeitando, a RAIZ vem abaixo — a tela fica em branco", async () => {
    const silencio = vi.spyOn(console, "error").mockImplementation(() => {});
    const aoErrar = (e: Event) => e.preventDefault();
    window.addEventListener("error", aoErrar);

    try {
      let recusar: ((e: unknown) => void) | undefined;
      const acao = () =>
        new Promise<void>((_, reject) => {
          recusar = reject;
        });

      render(<BotaoComTransition acao={acao} />);
      expect(screen.getByRole("button", { name: "agir" })).toHaveAttribute("aria-busy", "false");

      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: "agir" }));
      });
      /* ÂNCORA: a transition entrou mesmo em curso antes de a rejeição chegar. */
      expect(screen.getByRole("button", { name: "agir" })).toHaveAttribute("aria-busy", "true");

      /* A rejeição fica FORA do `act`: dentro dele o erro sai pela borda do
         próprio `act` e o caso morre antes de medir qualquer coisa. */
      recusar?.(new Error("a action rejeitou"));

      /*
       * ☠️ A pergunta é sobre o DOCUMENTO, não sobre uma referência guardada.
       * Segurar o nó e reler `aria-busy` mede um órfão: o atributo fica em
       * "true" para sempre num elemento que não está mais na tela.
       */
      await waitFor(() => expect(screen.queryByRole("button", { name: "agir" })).toBeNull());
    } finally {
      window.removeEventListener("error", aoErrar);
      silencio.mockRestore();
    }
  });

  it("🔴 MEDIÇÃO (com fronteira): rejeitando, o fallback SUBSTITUI a tela do médico", async () => {
    /* É o caso real: `apps/web` tem `app/(app)/error.tsx`, então o segmento
       inteiro vira a página de erro — e o que o médico tinha digitado some. */
    const silencio = vi.spyOn(console, "error").mockImplementation(() => {});

    try {
      let recusar: ((e: unknown) => void) | undefined;
      const acao = () =>
        new Promise<void>((_, reject) => {
          recusar = reject;
        });

      render(
        <FronteiraDeErro>
          <BotaoComTransition acao={acao} />
        </FronteiraDeErro>,
      );
      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: "agir" }));
      });
      expect(screen.queryByRole("alert")).toBeNull();

      recusar?.(new Error("a action rejeitou"));

      await waitFor(() => expect(screen.getByRole("alert")).toBeInTheDocument());
      expect(screen.queryByRole("button", { name: "agir" })).toBeNull();
    } finally {
      silencio.mockRestore();
    }
  });

  it("✅ MEDIÇÃO que decide a fatia: com `chamarAction`, a fronteira NÃO é atingida e o médico lê", async () => {
    /*
     * A consequência prática das duas medições acima: como `chamarAction` nunca
     * rejeita, a callback da transition nunca rejeita, o botão continua na tela,
     * o `isPending` fecha o ciclo e o médico lê a frase. É por isso que a fatia
     * dos `startTransition` NÃO precisa de estado próprio de "ocupado".
     */
    const b = await bancada();

    const acao = () =>
      b.chamarAction(() => Promise.reject(new Error("boom")), {
        semResposta: FRASES_SEM_GESTO[0],
        rotulo: "leitura-qualquer",
      });

    render(
      <FronteiraDeErro>
        <BotaoComTransition acao={acao} />
      </FronteiraDeErro>,
    );

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "agir" }));
    });

    await waitFor(() =>
      expect(screen.getByRole("button", { name: "agir" })).toHaveAttribute("aria-busy", "false"),
    );
    expect(screen.queryByRole("alert")).toBeNull();
    expect(b.registro.toasts).toHaveLength(1);
  });
});
