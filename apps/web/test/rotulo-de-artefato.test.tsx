// @vitest-environment jsdom
/**
 * DOIS ARTEFATOS DO MESMO TIPO E DO MESMO PACIENTE PRECISAM SER DISTINGUÍVEIS.
 *
 * Sprint 4 da `SPEC-ICP-CERTILLION`. Conserto do achado 🔴 1 do gate
 * `conserta-design-ruim` de 29/08/2026.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 O DEFEITO, E POR QUE ELE NÃO É ESTÉTICO
 *
 * O `title` de um documento é `` `${DOCUMENT_KIND_LABEL[kind]} de ${paciente}` ``
 * e nada impede dois do mesmo tipo na mesma consulta — receita comum e receita
 * de controle especial é o caso do dia a dia. Medido a 375px: as duas linhas
 * comparam **iguais campo a campo** (mesmo texto, mesma largura visível de
 * 203px, mesmo checkbox marcado, mesmo botão), e como truncam no mesmo ponto,
 * rolar o texto não ajuda — os títulos são iguais na ORIGEM.
 *
 * Marcar a caixa errada custa uma assinatura ICP-Brasil real e cobrada (sem
 * sandbox na Certillion, R2) sobre um PDF que não se reescreve (invariante 6),
 * não se apaga (invariante 4) e não tem backfill (D56).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ A PROPRIEDADE É "DISTINGUÍVEL", NÃO "TEM UM PONTO E UMA HORA"
 *
 * Nenhum caso aqui exige o separador ` · `, o formato `HH:mm` ou a função
 * `rotuloDeArtefato`. O que eles cobram é que **dois artefatos diferentes não
 * apareçam com o mesmo rótulo** — um desempate por outro dado (o corpo, um
 * apelido, o número da prescrição) passa por este arquivo inteiro, e deve
 * passar.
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
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { formatClinicTime } from "@/lib/date-format";
import { rotuloDeArtefato } from "@/lib/rotulo-de-artefato";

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

const KINDS = ["RECEITA", "ATESTADO", "PEDIDO_EXAME"] as const;

afterEach(cleanup);

describe("o rótulo que desempata dois artefatos iguais", () => {
  /* ══════════ A regra, sobre TODO o domínio de tipo de documento ══════════ */

  for (const kind of KINDS) {
    it(`dois ${kind} do mesmo paciente na mesma consulta têm rótulos DIFERENTES`, () => {
      const titulo = `${kind} de ${PACIENTE}`;
      const a = rotuloDeArtefato({ title: titulo, createdAtISO: EMITIDO_AS_1442 });
      const b = rotuloDeArtefato({ title: titulo, createdAtISO: EMITIDO_AS_1615 });
      /* ÂNCORA ANTI-VÁCUO: os títulos de ENTRADA são iguais. Sem isto, um
         gerador que devolvesse strings distintas por acidente passaria sem que
         o desempate existisse. */
      expect(titulo, "a fixture não montou o empate").toBe(`${kind} de ${PACIENTE}`);
      expect(a).not.toBe(b);
    });
  }

  it("o rótulo ainda IDENTIFICA o artefato — o desempate não substitui o título", () => {
    /* Um desempate que apagasse o título (só a hora, ou um ordinal) trocaria um
       defeito por outro: o médico precisa saber o que é, não só que são dois. */
    expect(rotuloDeArtefato({ title: TITULO, createdAtISO: EMITIDO_AS_1442 })).toContain(
      TITULO,
    );
  });

  it("a hora é a da CLÍNICA, não a do servidor — a Vercel roda em UTC (B9)", () => {
    const rotulo = rotuloDeArtefato({ title: TITULO, createdAtISO: EMITIDO_AS_1442 });
    expect(formatClinicTime(new Date(EMITIDO_AS_1442)), "a bancada mudou de fuso").toBe(
      "14:42",
    );
    expect(rotulo).toContain("14:42");
    expect(rotulo, "carimbou o relógio do servidor").not.toContain("17:42");
  });

  /* ══════════ E a regra vale nas DUAS superfícies, não em uma ══════════ */

  it("o painel de ASSINATURA não renderiza duas linhas com o mesmo rótulo", async () => {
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
       lista vazia e o `new Set` teria o mesmo tamanho da lista — verde por
       vácuo sobre uma tela que ninguém olhou. */
    expect(rotulos.length, "a bancada não achou as duas linhas").toBe(2);
    expect(new Set(rotulos).size, "🔴 as duas receitas aparecem idênticas").toBe(2);
  });

  it("o painel de DOCUMENTOS não renderiza duas linhas com o mesmo rótulo", async () => {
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
    expect(new Set(rotulos).size, "🔴 os dois documentos aparecem idênticos").toBe(2);

    /* ⚠️ E quem usa leitor de tela precisa do mesmo desempate: dois botões
       "Baixar Receita de Maria…" são indistinguíveis por voz. */
    const nomesDosBotoes = screen
      .getAllByRole("button", { name: /^Baixar / })
      .map((b) => b.getAttribute("aria-label") ?? "");
    expect(nomesDosBotoes.length, "a bancada não achou os dois botões").toBe(2);
    expect(new Set(nomesDosBotoes).size, "🔴 dois botões com o mesmo nome acessível").toBe(
      2,
    );
  });
});
