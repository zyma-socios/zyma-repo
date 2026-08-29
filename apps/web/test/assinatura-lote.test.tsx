// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import {
  SignatureAuthExpiredError,
  SignatureCertificateInvalidError,
  SignatureDocumentRejectedError,
  SignatureNoCreditsError,
  SignatureRejectedError,
  SignatureTimeoutError,
  classificarFalhaDeAssinatura,
} from "@repo/core";
import type { SignableDocument } from "@/components/scribe/signature-panel";

/**
 * O LOTE DE ASSINATURAS — feature 4.3 da `SPEC-ICP-CERTILLION`.
 *
 * Carrega AC-4.3.1 a AC-4.3.12. (O AC-4.3.13 é `:manual` — 375px e passada de
 * acessibilidade em navegador real.)
 *
 * 🔴 **B424 — CONFIRA POR ARQUIVO**: a tag `@spec` (com o número do criterion) não tem namespace e
 * colide com outras SPECs. As deste arquivo são todas da `SPEC-ICP-CERTILLION`.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ O DOMÍNIO É UMA GRADE, NÃO UMA CRUZ — E A SPEC DIZ QUAL
 *
 * A `nota_de_dominio_do_lote` é explícita: a regra de abortar/seguir é uma
 * PROPRIEDADE, e o domínio dela é
 *
 *     {posição da falha} × {classe do erro} × {quantidade de itens}
 *
 * *"Um caso com 4 artefatos idênticos e falha sempre no 2º prova UM PONTO."*
 * Lastro: **B442**, quatro episódios num lote só em que a trava era honesta e o
 * espaço de entrada era uma CRUZ — o par que importava não existia em nenhum
 * caso. Aqui o produto cartesiano é montado de verdade: **7 classes × 3
 * posições × 3 quantidades**.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ O `code` VEM DA FUNÇÃO REAL, NÃO DE UMA STRING QUE EU DIGITEI
 *
 * Cada classe do domínio é um ERRO DE VERDADE (`SignatureAuthExpiredError`,
 * `SignatureDocumentRejectedError`…) passado por
 * `classificarFalhaDeAssinatura` — a mesma função que a action usa para
 * produzir o `code`. Escrever `code: "item_recusado"` à mão faria a bancada
 * concordar com a minha crença sobre o mapeamento, e é assim que fixture
 * escrita a partir da crença do código concorda com o defeito (regra
 * permanente, lastro B388/B351/B402).
 *
 * ⚠️ Consequência prática: se alguém trocar o raio de um erro em
 * `@repo/core/assinatura/falha.ts`, os casos daqui MUDAM de expectativa
 * sozinhos — e o que continua guardado é a propriedade, não o mapeamento.
 * Quem guarda o mapeamento é `packages/core/src/assinatura/falha.test.ts`, no
 * pacote onde ele mora.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ FUROS DECLARADOS (o `AGENTS.md` exige de toda trava)
 *
 *  1. **jsdom não decide o que é do navegador.** Foco e visibilidade divergem,
 *     e a divergência concorda com o código bugado. O que se afirma aqui é o
 *     que ele representa com honestidade: quais actions foram chamadas e em que
 *     ordem, que texto está no documento, e se um evento teve
 *     `preventDefault()`. A passada de teclado REAL e os 375px são o
 *     AC-4.3.13, `:manual`.
 *  2. **O `beforeunload` do jsdom não pergunta nada ao usuário.** O que se mede
 *     é o `defaultPrevented`, que é a decisão do nosso código; se o navegador
 *     honra, é do navegador.
 *  3. **As actions são dublê.** Elas têm trava própria contra a orquestração
 *     real em `test/assinatura-trava-da-corrida.test.ts` — dublê cobre a
 *     FIAÇÃO, e o contrato do colaborador precisa de um caso contra ele mesmo.
 */

/* ═══════════════════════ AS CLASSES DO DOMÍNIO ═══════════════════════ */

/**
 * O que a action devolve — ou faz — quando falha.
 *
 * `rejeita` é a classe que **não tem código nenhum** (D76): a promessa da
 * server action rejeita, o cliente não recebeu resposta, e não há como saber se
 * a assinatura anterior aconteceu.
 */
type ClasseDeFalha = {
  nome: string;
  /** `undefined` = a promessa REJEITA (não há resposta). */
  erro?: unknown;
  /** O lote deve seguir depois desta falha? */
  segue: boolean;
};

const CLASSES: ClasseDeFalha[] = [
  { nome: "249 sessão do certificado", erro: new SignatureAuthExpiredError(), segue: false },
  { nome: "400 cancelamento do médico", erro: new SignatureRejectedError(), segue: false },
  { nome: "301 timeout do provedor", erro: new SignatureTimeoutError(), segue: false },
  { nome: "212 sem crédito no PSC", erro: new SignatureNoCreditsError(), segue: false },
  {
    nome: "600 certificado inválido",
    erro: new SignatureCertificateInvalidError(),
    segue: false,
  },
  {
    nome: "713 documento recusado",
    erro: new SignatureDocumentRejectedError(),
    /* 🔴 A ÚNICA que segue. Um documento recusado pelo provedor não invalida a
       sessão, e o próximo item tem chance real de passar. */
    segue: true,
  },
  { nome: "🔴 rejeição da promessa (sem código — D76)", erro: undefined, segue: false },
];

/* ═══════════════════════════ A BANCADA ═══════════════════════════ */

interface Registro {
  /** TODA chamada, em ORDEM. É o que torna o AC-4.3.10 mensurável. */
  chamadas: string[];
  toasts: string[];
  refreshes: number;
  /** O `n` com que `podeAssinar` foi consultado. */
  franquiaPara: number[];
  /** Os alvos com que o resumo foi pedido. */
  resumoPedidoPara: { kind: string; id: string }[][];
}

interface OpcoesDaBancada {
  /** Quantos artefatos PENDENTES montar (1 prontuário + N-1 documentos). */
  quantidade: number;
  /** Em que posição (1-based) a falha acontece. Sem isso, tudo passa. */
  posicaoDaFalha?: number;
  classe?: ClasseDeFalha;
  /** O que a action de resumo devolve. Sem isso, é derivado do que aconteceu. */
  resumo?: { assinados: number; falharam: number; naoTentados: number };
  /** A franquia recusa? (o corpo real da 5.1; na 4.3 sempre libera). */
  franquiaRecusa?: boolean;
  /**
   * PRENDE o lote neste item (1-based) até a promessa devolvida ser resolvida.
   *
   * ⚠️ Sem isto o lote inteiro termina dentro do mesmo `act`, e um caso que
   * medisse o estado "em curso" leria o estado de REPOUSO — passando por
   * vácuo sobre um aviso que nunca existiu.
   */
  segurarNoItem?: number;
}

async function bancada(opts: OpcoesDaBancada) {
  cleanup();
  vi.resetModules();

  const registro: Registro = {
    chamadas: [],
    toasts: [],
    refreshes: 0,
    franquiaPara: [],
    resumoPedidoPara: [],
  };

  let assinaturasFeitas = 0;
  const assinados = new Set<string>();
  let liberar = () => {};
  const preso = new Promise<void>((r) => {
    liberar = r;
  });

  /** Uma chamada de assinatura, do jeito que a action responderia. */
  const responder = async (rotulo: string): Promise<{ ok: boolean; error?: string; code?: string }> => {
    registro.chamadas.push(rotulo);
    assinaturasFeitas += 1;

    if (opts.segurarNoItem === assinaturasFeitas) await preso;

    if (opts.posicaoDaFalha === assinaturasFeitas && opts.classe) {
      if (opts.classe.erro === undefined) {
        /* ☠️ A promessa REJEITA. A mensagem carrega vocabulário de dev de
           propósito: se a superfície a jogar na tela, a régua de jargão
           reprova. */
        throw new Error("TypeError: Failed to fetch — POST /encontros (server action)");
      }
      const code = classificarFalhaDeAssinatura(opts.classe.erro);
      return {
        ok: false,
        error: (opts.classe.erro as Error).message,
        ...(code ? { code } : {}),
      };
    }
    assinados.add(rotulo);
    return { ok: true };
  };

  vi.doMock("sonner", () => ({
    toast: {
      success: (t: string) => registro.toasts.push(t),
      error: (t: string) => registro.toasts.push(t),
      warning: (t: string) => registro.toasts.push(t),
      info: (t: string) => registro.toasts.push(t),
    },
  }));

  vi.doMock("next/navigation", () => ({
    useRouter: () => ({
      refresh: () => {
        registro.refreshes += 1;
      },
      push: () => {},
      replace: () => {},
    }),
    usePathname: () => "/encontros/enc_1/revisao",
    useSearchParams: () => new URLSearchParams(),
  }));

  vi.doMock("@/lib/actions/signature", () => ({
    startSignatureAuth: async () => ({ ok: true, data: { url: "https://psc/x" } }),
    signProntuario: async ({ entryId }: { entryId: string }) =>
      responder(`PRONTUARIO|${entryId}`),
    signDocument: async ({ documentId }: { documentId: string }) =>
      responder(`DOCUMENT|${documentId}`),
    lerResumoDoLote: async ({ alvos }: { alvos: { kind: string; id: string }[] }) => {
      registro.chamadas.push("resumo");
      registro.resumoPedidoPara.push(alvos);
      if (opts.resumo) return { ok: true, data: opts.resumo };
      /* Derivado do que a bancada VIU acontecer — é o papel do
         `SignatureAttempt` no mundo real. */
      const assinadosNoLote = alvos.filter((a) => assinados.has(`${a.kind}|${a.id}`)).length;
      const tentados = Math.min(assinaturasFeitas, alvos.length);
      return {
        ok: true,
        data: {
          assinados: assinadosNoLote,
          falharam: tentados - assinadosNoLote,
          naoTentados: alvos.length - tentados,
        },
      };
    },
  }));

  vi.doMock("@/lib/signature-quota", () => ({
    podeAssinar: async (n: number) => {
      registro.chamadas.push("franquia");
      registro.franquiaPara.push(n);
      return opts.franquiaRecusa
        ? { ok: false, restante: 0, mensagem: "Sua franquia do mês acabou." }
        : { ok: true, restante: null };
    },
  }));

  vi.doMock("@/lib/actions/profile", () => ({ updateMyCrm: async () => ({ ok: true }) }));

  const { SignaturePanel } = await import("@/components/scribe/signature-panel");

  /*
   * O prontuário é SEMPRE o item 1 — é a ordem que o item 4 do caso positivo
   * exige. Os documentos completam a quantidade pedida.
   */
  const documentos: SignableDocument[] = Array.from(
    { length: Math.max(0, opts.quantidade - 1) },
    (_, i) => ({
      id: `doc_${i + 1}`,
      kind: (["RECEITA", "ATESTADO", "PEDIDO_EXAME"] as const)[i % 3]!,
      title: `Documento ${i + 1}`,
      /* Horas DISTINTAS por item: o rótulo desempata por elas, e uma fixture com
         a mesma hora em todos esconderia justamente o defeito que o desempate
         existe para fechar. */
      createdAtISO: `2026-08-29T1${i % 3}:05:00.000Z`,
      status: "NAO_ASSINADO" as const,
      signedAtISO: null,
    }),
  );

  render(
    <SignaturePanel
      sessionId="enc_1"
      entry={opts.quantidade >= 1 ? { id: "entry_1", icpSignedAtISO: null } : null}
      documents={documentos}
      connected
      provider="BIRDID"
      expiresAtISO="2026-08-29T23:00:00.000Z"
      hasCrm
      pscs={{ providers: ["BIRDID"], aoVivo: true }}
      modoTeste={false}
    />,
  );

  /** A ordem esperada das chamadas de assinatura, do 1º ao N-ésimo. */
  const ordem = [
    "PRONTUARIO|entry_1",
    ...documentos.map((d) => `DOCUMENT|${d.id}`),
  ];

  return { registro, ordem, liberar: () => liberar() };
}

function botaoDoLote(): HTMLElement | null {
  return screen.queryByRole("button", { name: /assinar selecionados/i });
}

async function dispararLote(): Promise<void> {
  const botao = botaoDoLote();
  expect(botao, "o botão de lote não está na tela").not.toBeNull();
  await act(async () => {
    fireEvent.click(botao!);
  });
}

/** Só as chamadas de ASSINATURA, na ordem — sem `franquia` nem `resumo`. */
const assinaturas = (r: Registro) =>
  r.chamadas.filter((c) => c.startsWith("PRONTUARIO|") || c.startsWith("DOCUMENT|"));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/* ═════════════════════ A GRADE DO ABORTAR × SEGUIR ═════════════════════ */

describe("a regra de abortar × seguir, sobre TODO o domínio", () => {
  it("ÂNCORA: sem falha nenhuma, o lote assina TODOS na ordem exibida @spec:AC-4.3.6", async () => {
    /*
     * ☠️ Sem esta âncora, toda asserção de "parou no item k" passaria por
     * VÁCUO: uma bancada em que o botão não dispara nada tem `chamadas` vazio,
     * e "parou no 1º" seria indistinguível de "nunca começou".
     */
    const b = await bancada({ quantidade: 4 });
    await dispararLote();
    await waitFor(() => expect(assinaturas(b.registro)).toHaveLength(4));
    /* E na ordem EXIBIDA, com o prontuário primeiro (item 4 do caso positivo). */
    expect(assinaturas(b.registro)).toEqual(b.ordem);
  });

  /*
   * 7 classes × 3 posições × 3 quantidades = a GRADE, não a cruz.
   *
   * ⚠️ TRÊS laços e não um, e a razão é a TRAVA: `check-spec-tags.mjs` exige a
   * tag na MESMA LINHA que abre o `it(` — tag montada por ternário parece
   * cobertura e conta ZERO (é a mesma família da tag no `describe`, B424 à
   * parte). Um laço por criterion mantém o token literal onde a trava o vê.
   */
  const ABORTAM_POR_SESSAO = CLASSES.filter(
    (c) => !c.segue && !c.nome.includes("cancelamento"),
  );
  const CANCELAMENTO = CLASSES.filter((c) => c.nome.includes("cancelamento"));
  const SEGUEM = CLASSES.filter((c) => c.segue);

  /** As combinações {posição × quantidade} do domínio, sem duplicar. */
  const PONTOS: { posicao: number; quantidade: number }[] = [];
  for (const quantidade of [2, 3, 4]) {
    for (const posicao of new Set([1, 2, quantidade])) {
      if (posicao <= quantidade) PONTOS.push({ posicao, quantidade });
    }
  }

  /** Roda uma célula e afirma a propriedade inteira. */
  async function exercitar(classe: ClasseDeFalha, posicao: number, quantidade: number) {
    const b = await bancada({ quantidade, posicaoDaFalha: posicao, classe });
    await dispararLote();

    const esperadas = classe.segue ? quantidade : posicao;
    await waitFor(() => expect(assinaturas(b.registro)).toHaveLength(esperadas));

    /*
     * 🔴 A propriedade tem DUAS metades, e a contagem sozinha é a metade fraca:
     *   • parou/seguiu na quantidade certa;
     *   • e o que rodou foi exatamente o PREFIXO da ordem exibida — não um
     *     subconjunto qualquer. Um lote que PULASSE o item que falhou e
     *     continuasse teria a mesma contagem num caso de "segue".
     */
    expect(assinaturas(b.registro)).toEqual(b.ordem.slice(0, esperadas));
    /* Os itens ANTERIORES à falha permanecem: abortar não desfaz o que foi
       pago. */
    for (const chave of b.ordem.slice(0, posicao - 1)) {
      expect(assinaturas(b.registro)).toContain(chave);
    }
  }

  for (const classe of ABORTAM_POR_SESSAO) {
    for (const { posicao, quantidade } of PONTOS) {
      const caso = `${classe.nome} no item ${posicao} de ${quantidade}: ABORTA`;
      it(`${caso} @spec:AC-4.3.7`, () => exercitar(classe, posicao, quantidade));
    }
  }

  for (const classe of CANCELAMENTO) {
    for (const { posicao, quantidade } of PONTOS) {
      const caso = `${classe.nome} no item ${posicao} de ${quantidade}: ABORTA`;
      it(`${caso} @spec:AC-4.3.8`, () => exercitar(classe, posicao, quantidade));
    }
  }

  for (const classe of SEGUEM) {
    for (const { posicao, quantidade } of PONTOS) {
      const caso = `${classe.nome} no item ${posicao} de ${quantidade}: SEGUE`;
      it(`${caso} @spec:AC-4.3.9`, () => exercitar(classe, posicao, quantidade));
    }
  }
});

/* ═════════════════════════ OS DEMAIS CRITERIA ═════════════════════════ */

describe("o disparo do lote", () => {
  it("🔴 dois cliques seguidos NÃO disparam dois lotes @spec:AC-4.3.1", async () => {
    /*
     * ☠️ A asserção é sobre o EFEITO — nenhuma segunda rodada de chamadas —,
     * nunca sobre o atributo `disabled`. A trava do `Button` neutraliza o
     * `onClick` quando `loading` mas **não** o `type="submit"`: foram 13 botões
     * achados assim (B446), e a trava pode ser PINTURA. Aqui os dois cliques
     * saem no MESMO tick, antes de qualquer re-render — que é justamente o
     * cenário em que um guarda por ESTADO falharia.
     */
    const b = await bancada({ quantidade: 4 });
    const botao = botaoDoLote()!;
    await act(async () => {
      fireEvent.click(botao);
      fireEvent.click(botao);
    });

    await waitFor(() => expect(b.registro.chamadas).toContain("resumo"));
    expect(assinaturas(b.registro)).toHaveLength(4);
    /* E a franquia foi consultada UMA vez: dois lotes a consultariam duas. */
    expect(b.registro.franquiaPara).toEqual([4]);
  });

  it("com 1 artefato pendente, o botão de lote NÃO é renderizado @spec:AC-4.3.12", async () => {
    await bancada({ quantidade: 1 });
    expect(botaoDoLote()).toBeNull();
    /* ÂNCORA: o painel montou mesmo — o botão individual está lá. */
    expect(screen.getByRole("button", { name: /assinar prontuário/i })).toBeTruthy();
  });

  it("com 2 pendentes, o botão APARECE — a fronteira é em 2 @spec:AC-4.3.12", async () => {
    /* A metade oposta: um painel que nunca mostrasse o botão passaria no caso
       de cima e apagaria a feature inteira. */
    await bancada({ quantidade: 2 });
    expect(botaoDoLote()).not.toBeNull();
  });

  it("desmarcar TUDO não dispara nada, e sem erro @spec:AC-4.3.1", async () => {
    /*
     * ☠️ A asserção é sobre o EFEITO, e não sobre `disabled` — que é
     * exatamente o que o AC-4.3.1 proíbe afirmar, porque o atributo pode ser
     * PINTURA. A primeira versão deste caso lia `aria-disabled` e reprovou
     * código correto: o `Button` do DS usa o `disabled` NATIVO. Era asserção
     * sobre o objeto errado, a classe dominante deste repositório.
     */
    const b = await bancada({ quantidade: 3 });
    for (const cx of screen.getAllByRole("checkbox")) {
      await act(async () => {
        fireEvent.click(cx);
      });
    }
    expect(botaoDoLote()?.textContent).toContain("(0)");

    await act(async () => {
      fireEvent.click(botaoDoLote()!);
    });
    /* Nada disparado — nem franquia, nem assinatura — e nenhum erro na cara do
       médico: desmarcar tudo é uma escolha legítima, não um engano. */
    expect(b.registro.chamadas).toHaveLength(0);
    expect(b.registro.toasts).toHaveLength(0);
  });
});

describe("a franquia é consultada ANTES da primeira assinatura", () => {
  it("🔴 `podeAssinar` vem primeiro, e pelo LOTE inteiro @spec:AC-4.3.10", async () => {
    const b = await bancada({ quantidade: 4 });
    await dispararLote();
    await waitFor(() => expect(assinaturas(b.registro)).toHaveLength(4));

    /*
     * 🔴 A asserção é sobre a ORDEM, não sobre a existência da função. Chamar
     * `podeAssinar` DEPOIS da primeira assinatura produziria exatamente o
     * desfecho que ela existe para impedir: assinar 2 e travar na 3ª, com o
     * médico já tendo pago pelas duas.
     */
    expect(b.registro.chamadas[0]).toBe("franquia");
    /* E pelo lote INTEIRO — perguntar "cabe mais uma?" por item é a mesma
       falha com outro nome. */
    expect(b.registro.franquiaPara).toEqual([4]);
  });

  it("franquia recusada: NENHUMA assinatura é disparada @spec:AC-4.3.10", async () => {
    /* A metade que prova que a resposta é LIDA. Uma chamada cujo resultado se
       ignora satisfaria o caso de ordem acima. */
    const b = await bancada({ quantidade: 4, franquiaRecusa: true });
    await dispararLote();
    await waitFor(() => expect(b.registro.toasts.length).toBeGreaterThan(0));
    expect(assinaturas(b.registro)).toHaveLength(0);
    expect(b.registro.toasts.join(" ")).toContain("franquia");
  });
});

describe("a seleção sobrevive ao erro", () => {
  it("erro em qualquer item NÃO perde os checkboxes marcados @spec:AC-4.3.2", async () => {
    const b = await bancada({
      quantidade: 4,
      posicaoDaFalha: 2,
      classe: CLASSES.find((c) => c.nome.includes("249"))!,
    });
    await dispararLote();
    await waitFor(() => expect(b.registro.chamadas).toContain("resumo"));

    /*
     * O lote abortou no 2º. O 1º foi assinado e SAI da seleção (AC-4.3.11); os
     * outros três continuam marcados, e é isso que permite retentar sem
     * remarcar nada.
     */
    const marcados = screen
      .getAllByRole("checkbox")
      .filter((c) => c.getAttribute("aria-checked") === "true");
    expect(marcados.length).toBe(3);
  });

  it("retentar NÃO reenvia o que já assinou @spec:AC-4.3.11", async () => {
    const b = await bancada({
      quantidade: 4,
      posicaoDaFalha: 2,
      classe: CLASSES.find((c) => c.nome.includes("249"))!,
    });
    await dispararLote();
    await waitFor(() => expect(b.registro.chamadas).toContain("resumo"));
    expect(assinaturas(b.registro)).toEqual(b.ordem.slice(0, 2));

    /* Segunda rodada: o prontuário JÁ foi assinado e não pode voltar. */
    await dispararLote();
    await waitFor(() => expect(assinaturas(b.registro).length).toBeGreaterThan(2));

    const daSegunda = assinaturas(b.registro).slice(2);
    expect(daSegunda).not.toContain("PRONTUARIO|entry_1");
    /* ⚠️ E ela recomeça pelo que FALHOU, não pelo primeiro do lote. */
    expect(daSegunda[0]).toBe("DOCUMENT|doc_1");
  });
});

describe("o resumo do lote", () => {
  it("🔴 o número exibido vem do SERVIDOR, não de um contador do cliente @spec:AC-4.3.3", async () => {
    /*
     * ☠️ O CASO QUE SEPARA AS DUAS FONTES, e sem ele nenhum outro separa.
     *
     * As 4 actions respondem `ok` — um contador de cliente escreveria "4 de 4".
     * O servidor, lendo `SignatureAttempt`, diz que só 3 ficaram `BAIXADA`. A
     * tela tem de dizer **3**.
     *
     * É a lição da B432/D68: seis gates conferiram se a frase EXISTIA e nenhum
     * se ela era VERDADEIRA. Aqui a pergunta é literal — *"4 de 4 assinados" é
     * verdade no instante em que é escrito?* — e a única fonte que sabe é o
     * `SignatureAttempt`.
     */
    const b = await bancada({
      quantidade: 4,
      resumo: { assinados: 3, falharam: 1, naoTentados: 0 },
    });
    await dispararLote();
    await waitFor(() => expect(b.registro.chamadas).toContain("resumo"));

    const resumo = await screen.findByRole("status");
    expect(resumo.textContent).toContain("3 de 4");
    expect(resumo.textContent).not.toContain("4 de 4");
  });

  it("o resumo aparece TAMBÉM quando o lote abortou no meio @spec:AC-4.3.3", async () => {
    /* Abortado também é fim — e é aí que o médico mais precisa saber o que
       ficou de pé. Um resumo que só saísse no caminho feliz deixaria a tela
       muda justamente no desfecho caro. */
    const b = await bancada({
      quantidade: 4,
      posicaoDaFalha: 2,
      classe: CLASSES.find((c) => c.nome.includes("249"))!,
    });
    await dispararLote();
    await waitFor(() => expect(b.registro.chamadas).toContain("resumo"));

    const resumo = await screen.findByRole("status");
    expect(resumo.textContent).toContain("1 de 4");
    expect(resumo.textContent).toContain("não tentados");
  });

  it("o resumo é pedido para TODOS os alvos do lote, não só os que rodaram @spec:AC-4.3.3", async () => {
    /* Pedir só pelos tentados esconderia os não tentados — e "2 de 2" sobre um
       lote de 4 é a frase falsa outra vez, por outro caminho. */
    const b = await bancada({
      quantidade: 4,
      posicaoDaFalha: 2,
      classe: CLASSES.find((c) => c.nome.includes("249"))!,
    });
    await dispararLote();
    await waitFor(() => expect(b.registro.resumoPedidoPara.length).toBe(1));
    expect(b.registro.resumoPedidoPara[0]).toHaveLength(4);
  });

  it("4 pendentes, um clique, 4 assinaturas registradas @spec:AC-4.3.6", async () => {
    const b = await bancada({ quantidade: 4 });
    await dispararLote();
    await waitFor(() => expect(b.registro.chamadas).toContain("resumo"));

    const resumo = await screen.findByRole("status");
    /* 🔴 O "4 de 4" que a tela escreve é o que o SERVIDOR contou em
       `SignatureAttempt`, e o dublê o derivou do que realmente aconteceu. */
    expect(resumo.textContent).toContain("4 de 4");
    expect(assinaturas(b.registro)).toEqual(b.ordem);
  });
});

describe("sair da página com o lote em andamento", () => {
  it("🔴 dispara aviso enquanto o lote roda @spec:AC-4.3.4", async () => {
    /*
     * O análogo do *dirty state* neste painel: o que se perde de vista não é
     * texto não salvo — é assinatura PAGA em curso. Fechar a aba não cancela a
     * cobrança do provedor; só tira do médico a tela que diria o que foi
     * assinado.
     *
     * ☠️ O LOTE É PRESO NO 2º ITEM, e isso é obrigatório: sem prender, ele
     * termina dentro do mesmo `act` e o evento cairia sobre o painel em
     * REPOUSO — o caso passaria por vácuo, afirmando um aviso que nunca
     * existiu. É a mesma família do `waitFor` que fecha no "Carregando…" e dá
     * verde sobre código defeituoso.
     *
     * ⚠️ Furo declarado: o jsdom não pergunta nada ao usuário. O que se mede é
     * o `defaultPrevented`, que é a decisão do NOSSO código; se o navegador
     * honra o pedido, é do navegador.
     */
    const b = await bancada({ quantidade: 4, segurarNoItem: 2 });

    await act(async () => {
      fireEvent.click(botaoDoLote()!);
    });
    /* ÂNCORA: o lote está mesmo NO MEIO — 2 chamadas feitas, nenhum resumo. */
    await waitFor(() => expect(assinaturas(b.registro)).toHaveLength(2));
    expect(b.registro.chamadas).not.toContain("resumo");

    const durante = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(durante);
    expect(durante.defaultPrevented, "sair no meio do lote não avisou").toBe(true);

    await act(async () => {
      b.liberar();
    });
    await waitFor(() => expect(b.registro.chamadas).toContain("resumo"));

    /*
     * A METADE OPOSTA, e ela é obrigatória: terminado o lote, o aviso NÃO pode
     * mais disparar. Um `useEffect` que registrasse o ouvinte e nunca o
     * removesse passaria no caso de cima e daria ao médico o diálogo do
     * navegador em toda navegação seguinte.
     */
    await waitFor(() => {
      const depois = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(depois);
      expect(depois.defaultPrevented).toBe(false);
    });
  });

  it("ÂNCORA: sem lote nenhum, sair NÃO dispara aviso @spec:AC-4.3.4", async () => {
    await bancada({ quantidade: 4 });
    const evento = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(evento);
    expect(evento.defaultPrevented).toBe(false);
  });
});

describe("o painel é operável por teclado", () => {
  it("cada checkbox tem RÓTULO associado e nome acessível @spec:AC-4.3.5", async () => {
    /*
     * ⚠️ `getByRole("checkbox", { name })` só acha se a associação `label
     * htmlFor` → controle existir de verdade. Texto solto ao lado da caixa
     * passaria na inspeção visual e deixaria o leitor de tela anunciando
     * "caixa de seleção" sem dizer de quê.
     */
    await bancada({ quantidade: 4 });
    const caixas = screen.getAllByRole("checkbox");
    expect(caixas).toHaveLength(4);
    /* ⚠️ CONTÉM, e não prefixo nem igualdade: o rótulo de um documento carrega
       a HORA DE EMISSÃO — e desde 29/08/2026 ela vai NA FRENTE do título,
       porque o `truncate` come o fim e o desempate não chegava à tela. Um
       matcher ancorado no começo trava a POSIÇÃO do desempate, que é forma de
       conserto e não propriedade; o que este caso afirma é a ASSOCIAÇÃO
       rótulo→controle. Quem cobra o desempate é
       `test/rotulo-de-artefato.test.tsx`. */
    for (const nome of ["Prontuário", "Documento 1", "Documento 2", "Documento 3"]) {
      expect(screen.getByRole("checkbox", { name: new RegExp(nome) })).toBeTruthy();
    }
  });

  it("marcar e desmarcar funcionam pelo RÓTULO, não só pela caixa @spec:AC-4.3.5", async () => {
    /* O alvo de toque é o rótulo inteiro, não os 20px da caixa — é o que a
       associação compra, e é o que serve tanto ao teclado quanto ao dedo. */
    await bancada({ quantidade: 3 });
    const rotulo = screen.getByText(/Documento 1(?!\d)/);
    const caixa = screen.getByRole("checkbox", { name: /Documento 1(?!\d)/ });
    expect(caixa.getAttribute("aria-checked")).toBe("true");

    await act(async () => {
      fireEvent.click(rotulo);
    });
    expect(caixa.getAttribute("aria-checked")).toBe("false");
    expect(botaoDoLote()?.textContent).toContain("(2)");
  });

  it("nenhum controle sai da ordem natural de tabulação @spec:AC-4.3.5", async () => {
    /*
     * ⚠️ `tabindex` positivo quebra a ordem do documento para TODA a página, e
     * é o erro clássico de quem "conserta" foco à mão. O que se afirma é a
     * ausência dele — ordem previsível é a ordem do DOM.
     */
    await bancada({ quantidade: 4 });
    const focaveis = [
      ...document.querySelectorAll<HTMLElement>("button, input, [tabindex]"),
    ];
    expect(focaveis.length).toBeGreaterThan(0);
    for (const el of focaveis) {
      const t = el.getAttribute("tabindex");
      expect(t === null || Number(t) <= 0).toBe(true);
    }
  });
});
