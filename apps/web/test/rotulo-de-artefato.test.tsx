// @vitest-environment jsdom
/**
 * DOIS ARTEFATOS DO MESMO TIPO E DO MESMO PACIENTE PRECISAM SER DISTINGUÍVEIS
 * **NA TELA** — não na string.
 *
 * Sprint 4 da `SPEC-ICP-CERTILLION`. Conserto do achado 🔴 1 do gate
 * `conserta-design-ruim` (1ª e 2ª rodadas, 29/08/2026).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 O DEFEITO, E POR QUE ELE NÃO É ESTÉTICO
 *
 * O `title` de um documento é `` `${DOCUMENT_KIND_LABEL[kind]} de ${paciente}` ``
 * e nada impede dois do mesmo tipo na mesma consulta — receita comum e receita
 * de controle especial é o caso do dia a dia. Marcar a caixa errada custa uma
 * assinatura ICP-Brasil real e cobrada (sem sandbox na Certillion, R2) sobre um
 * PDF que não se reescreve (invariante 6), não se apaga (invariante 4) e não
 * tem backfill (D56).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ ESTE ARQUIVO JÁ FICOU VERDE SOBRE O DEFEITO — E FOI POR AFIRMAR SOBRE A
 * STRING
 *
 * A 1ª versão comparava `textContent`. O desempate estava no FIM do rótulo, e
 * os dois painéis o renderizam dentro de `min-w-0 truncate` — que corta
 * justamente o fim. Resultado medido pela 2ª rodada do gate: **6 rótulos na
 * tela, 4 deles exibidos idênticos**, com esta suíte inteira verde.
 *
 * ✅ Agora toda comparação passa por `comoApareceNaTela`, que corta o rótulo no
 * orçamento visível ANTES de comparar. A propriedade é *"o médico consegue
 * distinguir o que está vendo"*, e a string é só o insumo dela.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ A PROPRIEDADE É "DISTINGUÍVEL", NÃO "TEM UM PONTO E UMA HORA"
 *
 * Nenhum caso aqui exige o separador ` · `, o formato `HH:mm`, a POSIÇÃO da
 * hora ou a função `rotuloDeArtefato`. O que eles cobram é que dois artefatos
 * diferentes não apareçam iguais **depois do corte** — um desempate por outro
 * dado (um apelido, o número da prescrição) passa por este arquivo inteiro, e
 * deve passar, desde que caiba no orçamento.
 *
 * A EXCEÇÃO é o caso do fuso: ali a asserção é sobre o VALOR, porque um rótulo
 * que desempata pela hora errada desempata pelo valor errado.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⛔ O QUE ESTE ARQUIVO NÃO COBRE, declarado no primeiro dia
 *
 * Ele varre as DUAS superfícies que existem hoje (o painel de assinatura e o de
 * documentos, que ficam na mesma tela). Uma TERCEIRA lista de documentos criada
 * amanhã nasceria fora desta varredura — não há inventário que a obrigue a
 * entrar aqui.
 *
 * ⛔ E o corte é um MODELO, não uma medição de layout: o jsdom não tem layout, e
 * `getBoundingClientRect` devolve zero. Quem mede pixel de verdade é o gate, com
 * a folha compilada e a fonte real. O que este arquivo garante é que o desempate
 * cabe num orçamento **mais apertado** que o pior já medido.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { formatClinicTime } from "@/lib/date-format";
import { rotuloDeArtefato } from "@/lib/rotulo-de-artefato";

/**
 * ☠️ O ORÇAMENTO VISÍVEL, EM CARACTERES — derivado de medição, e a derivação
 * está escrita porque número sem origem envelhece em silêncio.
 *
 * O gate `conserta-design-ruim` mediu, com a Inter real e a folha compilada, no
 * PIOR viewport (1280px, onde o `aside` é fixo em `20rem`): o rótulo recebe
 * **175px**. Mediu também que `Receita de Maria Aparecida dos S…` — **33
 * caracteres** — ocupa **198px**, o que dá ≈6,0px por caractere nesse texto.
 * 175 ÷ 6,0 ≈ **29 caracteres**.
 *
 * ⚠️ **24 e não 29**, de propósito: a média por caractere depende do texto (a
 * Inter é proporcional, e `MMM` é muito mais largo que `iii`), então a conversão
 * px→caractere é uma APROXIMAÇÃO e o erro dela tem de cair para o lado seguro. O
 * número aqui é um TETO de segurança sobre a medição do gate — quem cabe em 24
 * cabe em 29.
 *
 * ⛔ Não é medição minha. Eu não medi pixel nenhum: converti o que o gate mediu
 * e apertei. Subir daqui exige medir de novo, na bancada com a folha compilada.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * 🙋 A FAIXA QUE ESTA TRAVA COBRE: **≥ 375px** — decisão do dono, 29/08/2026
 *
 * O gate mediu o orçamento REAL em três viewports, com a Inter e a folha
 * compilada:
 *
 *   1280px → 27–28 caracteres
 *    375px → 27–33 caracteres
 *   ⚠️ 320px → **21–23 caracteres**
 *
 * A 320px o orçamento cai ABAIXO de 24, e a consequência é nominal: o
 * `Pedido de exame` perde a última letra, e esta trava — que corta em 24 —
 * **não vê**. O dono decidiu **manter o 24 e declarar a faixa** em vez de
 * apertar para 21: apertar tornaria o caso *"o tipo ainda se IDENTIFICA"*
 * impossível de satisfazer com o desempate atual, e 320px não é um viewport do
 * público deste produto (o scribe grava por celular, e o piso real do parque é
 * 375).
 *
 * ⛔ **Risco DECLARADO e NÃO COBERTO**, e é para isso que ele está escrito
 * aqui: abaixo de 375px este arquivo não afirma nada. Quem for suportar 320px
 * mede de novo e traz o número — não ajusta a constante por dedução.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ E O NÚMERO 24 **NÃO É O QUE PROTEGE O 🔴** — medido na própria trava
 *
 * O gate variou este orçamento de 14 a 34 e mediu qual caso morre em cada
 * valor. O resultado desmente o que o número sugere:
 *
 *   • no caso do 🔴 (*"dois artefatos aparecem DIFERENTES na tela"*), o
 *     desempate é a HORA e ela está no caractere 1 — **qualquer orçamento ≥ 6
 *     aprova**. Este 24 não é o que segura o defeito que originou o arquivo.
 *   • quem morde é o caso OPOSTO (*"o tipo ainda se IDENTIFICA"*), e o limiar
 *     real dele é **23**: com `Pedido de exame` no orçamento, 22 já reprova.
 *
 * ⚠️ Ou seja: a trava passa por um motivo DIFERENTE do que o número sugere, e
 * a margem que ela guarda é de **1 caractere**, não de cinco. Quem mexer aqui
 * precisa saber os dois fatos — sem eles, "24 é folgado, dá para apertar"
 * parece verdade e quebra o caso do tipo na primeira tentativa.
 */
const ORCAMENTO_VISIVEL_EM_CARACTERES = 24;

/**
 * O que sobra do rótulo depois do `truncate` — o CSS corta o FIM.
 *
 * ⚠️ É um MODELO do corte, e o modelo importa mais que a precisão: qualquer
 * desempate que dependa do sufixo é comido, e é essa a única propriedade que
 * este helper precisa reproduzir.
 */
function comoApareceNaTela(rotulo: string): string {
  return rotulo.slice(0, ORCAMENTO_VISIVEL_EM_CARACTERES);
}

/** Quantas linhas DISTINTAS o médico enxerga, entre as que existem. */
function distintosNaTela(rotulos: string[]): number {
  return new Set(rotulos.map(comoApareceNaTela)).size;
}

vi.mock("sonner", () => ({
  toast: { success: () => {}, error: () => {}, warning: () => {}, info: () => {} },
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => {}, push: () => {}, replace: () => {} }),
  usePathname: () => "/encontros/enc_1/revisao",
  useSearchParams: () => new URLSearchParams(),
}));

const PACIENTE = "Maria Aparecida dos Santos Oliveira";
const TITULO = `Receita de ${PACIENTE}`;

/**
 * ☠️ INSTANTES ESCOLHIDOS PARA QUE O CERTO E O ERRADO SEJAM DIFERENTES.
 *
 * `17:42Z` vira `14:42` no fuso da clínica (-03) e `17:42` em UTC — um rótulo
 * carimbado com o relógio da Vercel sai visivelmente errado. `12:00Z` também
 * separaria; `00:00Z` não separaria dia nenhum, e foi assim que a B402
 * atravessou 40 canárias.
 *
 * ⚠️ E são absolutos DE PROPÓSITO aqui: nada neste arquivo compara com
 * `Date.now()`. Instante absoluto vira bomba-relógio quando é comparado com o
 * relógio — não quando é formatado.
 */
const EMITIDO_AS_1442 = "2026-08-29T17:42:00.000Z";
const EMITIDO_AS_1615 = "2026-08-29T19:15:00.000Z";

/** O rótulo do tipo, como o produto o escreve. É o que o médico procura. */
const KINDS = [
  { kind: "RECEITA", rotuloDoTipo: "Receita" },
  { kind: "ATESTADO", rotuloDoTipo: "Atestado" },
  { kind: "PEDIDO_EXAME", rotuloDoTipo: "Pedido de exame" },
] as const;

afterEach(cleanup);

describe("o instrumento — o corte que o `truncate` faz", () => {
  it("META: com o desempate no SUFIXO, o corte deixa os dois IGUAIS", () => {
    /*
     * ☠️ A trava que não foi vista REPROVANDO não vale — e esta é a versão que
     * o repositório de fato teve, palavra por palavra: `${title} · ${hora}`.
     *
     * ⚠️ Ele usa `distintosNaTela`, a MESMA expressão dos casos de baixo, nunca
     * uma cópia: um helper que parasse de cortar aprovaria o sufixo aqui e
     * continuaria "provando" o desempate lá.
     */
    const sufixado = [EMITIDO_AS_1442, EMITIDO_AS_1615].map(
      (iso) => `${TITULO} · ${formatClinicTime(new Date(iso))}`,
    );
    expect(new Set(sufixado).size, "a fixture não montou dois rótulos").toBe(2);
    expect(
      distintosNaTela(sufixado),
      "o instrumento não corta: ele aprovaria o defeito que este arquivo existe para pegar",
    ).toBe(1);
  });

  it("META: e com o desempate no PREFIXO, o mesmo corte deixa os dois distintos", () => {
    /* A metade oposta: um helper que devolvesse sempre 1 reprovaria tudo e não
       discriminaria nada. */
    const prefixado = [EMITIDO_AS_1442, EMITIDO_AS_1615].map(
      (iso) => `${formatClinicTime(new Date(iso))} · ${TITULO}`,
    );
    expect(distintosNaTela(prefixado)).toBe(2);
  });
});

describe("o rótulo que desempata dois artefatos iguais", () => {
  /* ══════════ A regra, sobre TODO o domínio de tipo de documento ══════════ */

  for (const { kind, rotuloDoTipo } of KINDS) {
    it(`🔴 dois ${kind} do mesmo paciente aparecem DIFERENTES na tela`, () => {
      const titulo = `${rotuloDoTipo} de ${PACIENTE}`;
      const rotulos = [EMITIDO_AS_1442, EMITIDO_AS_1615].map((iso) =>
        rotuloDeArtefato({ title: titulo, createdAtISO: iso }),
      );
      /* ÂNCORA ANTI-VÁCUO: os títulos de ENTRADA são iguais. Sem isto, um
         gerador que devolvesse strings distintas por acidente passaria sem que
         o desempate existisse. */
      expect(titulo, "a fixture não montou o empate").toBe(`${rotuloDoTipo} de ${PACIENTE}`);
      expect(distintosNaTela(rotulos), "🔴 os dois aparecem idênticos na tela").toBe(2);
    });

    it(`o ${kind} ainda se IDENTIFICA no que aparece — desempate não é substituto`, () => {
      /*
       * ☠️ O defeito oposto, e ele é real: um desempate que empurrasse o TIPO
       * para fora do orçamento diria ao médico que são dois e não QUAL é qual —
       * exatamente o que condenou a proposta do ordinal. `Pedido de exame` é o
       * pior caso (o tipo mais comprido do produto) e por isso está no domínio.
       */
      const titulo = `${rotuloDoTipo} de ${PACIENTE}`;
      const visivel = comoApareceNaTela(
        rotuloDeArtefato({ title: titulo, createdAtISO: EMITIDO_AS_1442 }),
      );
      expect(visivel, `o tipo do documento não cabe no visível: "${visivel}"`).toContain(
        rotuloDoTipo,
      );
    });
  }

  it("a hora é a da CLÍNICA, não a do servidor — a Vercel roda em UTC (B9)", () => {
    const rotulo = rotuloDeArtefato({ title: TITULO, createdAtISO: EMITIDO_AS_1442 });
    expect(formatClinicTime(new Date(EMITIDO_AS_1442)), "a bancada mudou de fuso").toBe(
      "14:42",
    );
    expect(rotulo).toContain("14:42");
    expect(rotulo, "carimbou o relógio do servidor").not.toContain("17:42");
    /* 🔴 E ela chega ao VISÍVEL: a hora certa cortada da tela desempata tanto
       quanto a hora errada. */
    expect(comoApareceNaTela(rotulo)).toContain("14:42");
  });

  /* ══════════ E a regra vale nas DUAS superfícies, não em uma ══════════ */

  it("🔴 o painel de ASSINATURA não EXIBE duas linhas iguais", async () => {
    vi.resetModules();
    vi.doMock("@/lib/actions/signature", () => ({
      startSignatureAuth: async () => ({ ok: true, data: { url: "u" } }),
      signProntuario: async () => ({ ok: true }),
      signDocument: async () => ({ ok: true }),
      lerResumoDoLote: async () => ({
        ok: true,
        data: { assinados: 0, falharam: 0, naoTentados: 0 },
      }),
    }));
    vi.doMock("@/lib/signature-quota", () => ({
      podeAssinar: async () => ({ ok: true, restante: null }),
    }));
    vi.doMock("@/lib/actions/profile", () => ({ updateMyCrm: async () => ({ ok: true }) }));
    const { SignaturePanel } = await import("@/components/scribe/signature-panel");

    render(
      <SignaturePanel
        sessionId="enc_1"
        entry={{ id: "entry_1", icpSignedAtISO: null }}
        documents={[
          {
            id: "doc_1",
            kind: "RECEITA",
            title: TITULO,
            createdAtISO: EMITIDO_AS_1442,
            status: "NAO_ASSINADO",
            signedAtISO: null,
          },
          {
            id: "doc_2",
            kind: "RECEITA",
            title: TITULO,
            createdAtISO: EMITIDO_AS_1615,
            status: "NAO_ASSINADO",
            signedAtISO: null,
          },
        ]}
        connected
        provider="BIRDID"
        expiresAtISO="2026-08-29T23:00:00.000Z"
        hasCrm
        pscs={{ providers: ["BIRDID"], aoVivo: true }}
        modoTeste={false}
      />,
    );

    /* Os rótulos são os `<label>` dos checkboxes — é o texto que o médico lê
       ao lado da caixa que ele marca. */
    const rotulos = screen
      .getAllByText(new RegExp(TITULO.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")))
      .map((n) => (n.textContent ?? "").trim());
    /* ÂNCORA ANTI-VÁCUO: sem ela, um seletor que parasse de casar devolveria
       lista vazia e a contagem de distintos bateria com a da lista — verde por
       vácuo sobre uma tela que ninguém olhou. */
    expect(rotulos.length, "a bancada não achou as duas linhas").toBe(2);
    expect(distintosNaTela(rotulos), "🔴 as duas receitas APARECEM idênticas").toBe(2);

    /* ⚠️ E quem usa leitor de tela precisa do mesmo desempate: três botões
       "Assinar" na mesma lista são indistinguíveis por voz, e cada um é uma
       assinatura cobrada. O desempate tinha chegado ao checkbox e ao botão de
       download, e parado antes deste. */
    const nomesDosBotoes = screen
      .getAllByRole("button", {
        name: new RegExp(TITULO.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")),
      })
      .map((btn) => btn.getAttribute("aria-label") ?? btn.textContent ?? "");
    expect(nomesDosBotoes.length, "a bancada não achou os dois botões").toBe(2);
    expect(
      new Set(nomesDosBotoes).size,
      "🔴 dois botões de assinar com o mesmo nome acessível",
    ).toBe(2);
  });

  it("🔴 o painel de DOCUMENTOS não EXIBE duas linhas iguais", async () => {
    vi.resetModules();
    vi.doMock("@/lib/actions/documents", () => ({
      issueDocument: async () => ({ ok: true }),
      getDocumentUrl: async () => ({ ok: true, data: { url: "u" } }),
    }));
    const { DocumentsPanel } = await import("@/components/scribe/documents-panel");

    render(
      <DocumentsPanel
        sessionId="enc_1"
        patientId="pac_1"
        entryId="entry_1"
        structured={{}}
        enabled
        encounterType="CONSULTA"
        documents={[
          { id: "doc_1", kind: "RECEITA", title: TITULO, createdAtISO: EMITIDO_AS_1442 },
          { id: "doc_2", kind: "RECEITA", title: TITULO, createdAtISO: EMITIDO_AS_1615 },
        ]}
      />,
    );

    const rotulos = screen
      .getAllByText(new RegExp(TITULO.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")))
      .map((n) => (n.textContent ?? "").trim());
    expect(rotulos.length, "a bancada não achou as duas linhas").toBe(2);
    expect(distintosNaTela(rotulos), "🔴 os dois documentos APARECEM idênticos").toBe(2);

    /* ⚠️ E quem usa leitor de tela precisa do mesmo desempate: dois botões
       "Baixar Receita de Maria…" são indistinguíveis por voz.
       ⛔ Aqui NÃO se corta: o nome acessível não passa por `truncate`. Cortá-lo
       inventaria um defeito que a voz não tem. */
    const nomesDosBotoes = screen
      .getAllByRole("button", { name: /^Baixar / })
      .map((b) => b.getAttribute("aria-label") ?? "");
    expect(nomesDosBotoes.length, "a bancada não achou os dois botões").toBe(2);
    expect(new Set(nomesDosBotoes).size, "🔴 dois botões com o mesmo nome acessível").toBe(
      2,
    );
  });
});
