// @vitest-environment jsdom
/**
 * SONDA DO GATE `testar-sistema:falhas` — o BOTÃO INDIVIDUAL.
 *
 * ⛔ Arquivo de MEDIÇÃO, não trava permanente. Removido ao fim do gate.
 *
 * A pergunta: o AC-4.3.1 blinda o botão do LOTE com um `ref` (`loteRodando`).
 * Os botões individuais "PERMANECEM" por decisão da SPEC (item 2 do caso
 * positivo da 4.3) — e cada clique deles gasta a MESMA assinatura real.
 * Eles têm a mesma blindagem?
 *
 * ⚠️ INSTRUMENTO: exatamente o do AC-4.3.1 — dois `fireEvent.click` no MESMO
 * tick, antes de qualquer re-render. Não é uma régua nova: é a régua que este
 * repositório já aceitou para o botão do lote, aplicada ao botão vizinho.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { SignableDocument } from "@/components/scribe/signature-panel";

interface Registro {
  documento: string[];
  prontuario: string[];
  lote: string[];
}

async function bancada(quantidade: number) {
  cleanup();
  vi.resetModules();
  const registro: Registro = { documento: [], prontuario: [], lote: [] };

  /* As actions PENDURAM — é o que acontece de verdade: a assinatura espera o
     PIN no celular do médico. Sem pendurar, a primeira resolveria e o segundo
     clique viraria uma retentativa legítima em vez de uma corrida. */
  const pendurada = new Promise<never>(() => {});

  vi.doMock("sonner", () => ({
    toast: { success: () => {}, error: () => {}, warning: () => {}, info: () => {} },
  }));
  vi.doMock("next/navigation", () => ({
    useRouter: () => ({ refresh: () => {}, push: () => {}, replace: () => {} }),
    usePathname: () => "/encontros/enc_1/revisao",
    useSearchParams: () => new URLSearchParams(),
  }));
  vi.doMock("@/lib/actions/signature", () => ({
    startSignatureAuth: async () => ({ ok: true, data: { url: "https://psc/x" } }),
    signProntuario: ({ entryId }: { entryId: string }) => {
      registro.prontuario.push(entryId);
      return pendurada;
    },
    signDocument: ({ documentId }: { documentId: string }) => {
      registro.documento.push(documentId);
      return pendurada;
    },
    lerResumoDoLote: async () => ({
      ok: true,
      data: { assinados: 0, falharam: 0, naoTentados: 0 },
    }),
  }));
  vi.doMock("@/lib/signature-quota", () => ({
    podeAssinar: async () => {
      registro.lote.push("franquia");
      return { ok: true, restante: null };
    },
  }));
  vi.doMock("@/lib/actions/profile", () => ({ updateMyCrm: async () => ({ ok: true }) }));

  const { SignaturePanel } = await import("@/components/scribe/signature-panel");
  const documentos: SignableDocument[] = Array.from(
    { length: Math.max(0, quantidade - 1) },
    (_, i) => ({
      id: `doc_${i + 1}`,
      kind: (["RECEITA", "ATESTADO", "PEDIDO_EXAME"] as const)[i % 3]!,
      title: `Documento ${i + 1}`,
      status: "NAO_ASSINADO" as const,
      signedAtISO: null,
    }),
  );

  render(
    <SignaturePanel
      sessionId="enc_1"
      entry={{ id: "entry_1", icpSignedAtISO: null }}
      documents={documentos}
      connected
      provider="BIRDID"
      expiresAtISO="2026-08-29T23:00:00.000Z"
      hasCrm
      pscs={{ providers: ["BIRDID"], aoVivo: true }}
      modoTeste={false}
    />,
  );
  return registro;
}

/**
 * ☠️ SELETOR CORRIGIDO no meio do gate. A 1ª versão filtrava `/^assinar$/i` e
 * o botão do prontuário se chama **"Assinar prontuário"** — o índice 0 era o
 * primeiro DOCUMENTO, e dois casos mediram o objeto errado. Classe dominante
 * deste repositório (*asserção sobre o objeto errado*), pega pela âncora.
 */
function botaoDoProntuario(): HTMLElement {
  return screen.getByRole("button", { name: /^assinar prontu/i });
}
function botoesDeDocumento(): HTMLElement[] {
  return screen
    .getAllByRole("button")
    .filter((b) => /^assinar$/i.test((b.textContent ?? "").trim()));
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("sonda · a blindagem do botão individual", () => {
  it("ÂNCORA: UM clique no botão individual chama a action UMA vez", async () => {
    const r = await bancada(4);
    expect(botoesDeDocumento().length, "sem botão de documento").toBe(3);
    const primeiro = botoesDeDocumento()[0]!;
    await act(async () => {
      fireEvent.click(primeiro);
    });
    expect(r.documento, "um clique não chamou a action do documento").toEqual(["doc_1"]);
    const r2 = await bancada(4);
    await act(async () => {
      fireEvent.click(botaoDoProntuario());
    });
    expect(r2.prontuario, "um clique não chamou a action do prontuário").toEqual(["entry_1"]);
  });

  it("🔴 dois cliques no MESMO tick no botão do DOCUMENTO — quantas chamadas?", async () => {
    const r = await bancada(4);
    const alvo = botoesDeDocumento()[0]!;
    await act(async () => {
      fireEvent.click(alvo);
      fireEvent.click(alvo);
    });
    console.log(`[BOTAO-DOC] chamadas a signDocument = ${r.documento.length}`);
    expect(r.documento.length, "🔴 DOIS disparos = duas assinaturas reais").toBe(1);
  });

  it("🔴 dois cliques no MESMO tick no botão do PRONTUÁRIO — quantas chamadas?", async () => {
    const r = await bancada(4);
    const alvo = botaoDoProntuario();
    await act(async () => {
      fireEvent.click(alvo);
      fireEvent.click(alvo);
    });
    console.log(`[BOTAO-PRONT] chamadas a signProntuario = ${r.prontuario.length}`);
    expect(r.prontuario.length, "🔴 DOIS disparos no prontuário").toBe(1);
  });

  it("CALIBRAÇÃO: dois cliques COM re-render no meio, no MESMO elemento", async () => {
    /*
     * ☠️ A REFERÊNCIA É CAPTURADA UMA VEZ. Re-consultar por texto depois do
     * 1º clique devolve OUTRO documento: quando `loading` liga, o rótulo vira
     * "AssinarCarregando…" e o filtro `/^assinar$/` deixa de casar com ele.
     * Foi assim que a 1ª versão desta sonda mediu doc_1 e depois doc_2 e leu
     * "2 disparos" sobre comportamento CORRETO.
     */
    const r = await bancada(4);
    const alvo = botoesDeDocumento()[0]!;
    await act(async () => {
      fireEvent.click(alvo);
    });
    /* Deixa o React re-renderizar — é o que acontece entre dois cliques
       humanos separados por ~100 ms. */
    await act(async () => {
      await new Promise((res) => setTimeout(res, 20));
    });
    console.log(
      `[CALIBRACAO] aria-busy apos o 1o clique = ${alvo.getAttribute("aria-busy")}`,
    );
    await act(async () => {
      fireEvent.click(alvo);
    });
    console.log(
      `[CALIBRACAO] com re-render no meio, signDocument = ${r.documento.length}`,
    );
    expect(r.documento.length).toBe(1);
  });

  it("CONTROLE: o botão do LOTE, mesma régua, segura (AC-4.3.1)", async () => {
    const r = await bancada(4);
    const botao = screen.getByRole("button", { name: /assinar selecionados/i });
    await act(async () => {
      fireEvent.click(botao);
      fireEvent.click(botao);
    });
    console.log(`[LOTE] consultas de franquia = ${r.lote.length}`);
    expect(r.lote.length, "o controle também falhou: a régua não discrimina").toBe(1);
  });

  it("🔴 lote em curso + clique no botão INDIVIDUAL do mesmo artefato", async () => {
    const r = await bancada(4);
    const lote = screen.getByRole("button", { name: /assinar selecionados/i });
    await act(async () => {
      fireEvent.click(lote);
    });
    /* O lote está pendurado no 1º item (o prontuário). O médico, impaciente,
       clica no botão individual do MESMO prontuário. */
    const alvo = botaoDoProntuario();
    await act(async () => {
      fireEvent.click(alvo);
    });
    console.log(
      `[LOTE+INDIVIDUAL] signProntuario = ${r.prontuario.length} (1 = protegido · 2 = duas assinaturas)`,
    );
    expect(r.prontuario.length, "🔴 o lote e o botão individual assinaram o MESMO alvo").toBe(1);
  });
});
