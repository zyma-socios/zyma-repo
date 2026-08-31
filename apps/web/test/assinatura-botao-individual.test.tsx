// @vitest-environment jsdom
/**
 * OS BOTÕES INDIVIDUAIS DE ASSINATURA — cada clique deles é uma assinatura
 * ICP-Brasil real.
 *
 * Sprint 4 da `SPEC-ICP-CERTILLION`. Promovido da sonda do gate
 * `testar-sistema:falhas` de 29/08/2026 (achado **F7**).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ O QUE ESTE ARQUIVO AFIRMA — E O QUE ELE DELIBERADAMENTE NÃO AFIRMA
 *
 * O AC-4.3.1 blinda o botão do LOTE com um `ref` (`loteRodando`), porque
 * `setState` só vale no render seguinte e dois cliques no MESMO tick leem o
 * estado antigo. Os botões individuais PERMANECEM na tela por decisão da SPEC
 * (item 2 do caso positivo da 4.3) e são protegidos por ESTADO, não por `ref`.
 *
 * ⛔ **A janela do mesmo tick nos botões individuais continua ABERTA** — o gate
 * mediu 2 disparos, e ela é o 🟡 F7, fora do escopo do lote de correções de
 * 29/08. Este arquivo NÃO finge que ela está fechada: ele trava o que já é
 * verdade (um clique dispara uma vez; dois cliques com re-render no meio
 * disparam uma vez) para que isso não regrida enquanto o F7 espera triagem.
 *
 * ✅ **O que mudou de lado, e é o motivo de o F7 ter deixado de custar
 * dinheiro**: a trava do ato cobrado passou a viver dentro de
 * `assinarComRetomada` (conserto do F2). Dois disparos simultâneos do mesmo
 * artefato chegam ao servidor, e o segundo é recusado com
 * `SignatureInFlightError` — **uma cobrança, não duas**. O que sobra do F7 é
 * ruído de interface, não crédito queimado. Quem prova isso é
 * `test/assinatura-concorrencia.db.test.ts`, contra o Postgres; aqui não há
 * servidor para provar coisa nenhuma.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ A ARMADILHA DA BANCADA, que já mediu o objeto errado duas vezes
 *
 * 1. O botão do prontuário se chama **"Assinar prontuário"**; filtrar
 *    `/^assinar$/i` devolve o primeiro DOCUMENTO. A 1ª versão da sonda mediu
 *    doc_1 achando que media a entry.
 * 2. A REFERÊNCIA do elemento é capturada UMA vez. Re-consultar por texto
 *    depois do 1º clique devolve OUTRO elemento — com `loading` ligado o
 *    rótulo vira "AssinarCarregando…" e o filtro deixa de casar. Foi assim que
 *    a 1ª versão leu "2 disparos" sobre comportamento correto.
 *
 * É a classe dominante deste repositório (*asserção sobre o objeto errado*).
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { SignableDocument } from "@/components/scribe/signature-panel";

interface Registro {
  documento: string[];
  prontuario: string[];
}

async function bancada(): Promise<Registro> {
  cleanup();
  vi.resetModules();
  const registro: Registro = { documento: [], prontuario: [] };

  /* As actions PENDURAM — é o que acontece de verdade: a assinatura espera o
     PIN no celular do médico. Sem pendurar, a primeira resolveria e o segundo
     clique viraria uma retentativa legítima em vez de um segundo disparo. */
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
    podeAssinar: async () => ({ ok: true, restante: null }),
  }));
  vi.doMock("@/lib/actions/profile", () => ({ updateMyCrm: async () => ({ ok: true }) }));

  const { SignaturePanel } = await import("@/components/scribe/signature-panel");
  const documentos: SignableDocument[] = [1, 2, 3].map((i) => ({
    id: `doc_${i}`,
    kind: (["RECEITA", "ATESTADO", "PEDIDO_EXAME"] as const)[i - 1]!,
    title: `Documento ${i}`,
    createdAtISO: `2026-08-29T1${i}:05:00.000Z`,
    status: "NAO_ASSINADO" as const,
    signedAtISO: null,
  }));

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

describe("os botões individuais de assinatura", () => {
  it("ÂNCORA: um clique no botão de um DOCUMENTO chama a action uma vez, para aquele documento", async () => {
    const r = await bancada();
    expect(botoesDeDocumento().length, "a bancada não montou os botões").toBe(3);
    await act(async () => {
      fireEvent.click(botoesDeDocumento()[0]!);
    });
    expect(r.documento).toEqual(["doc_1"]);
    expect(r.prontuario, "clicou no documento e assinou o prontuário").toEqual([]);
  });

  it("ÂNCORA: um clique no botão do PRONTUÁRIO chama a action uma vez, para a entry", async () => {
    const r = await bancada();
    await act(async () => {
      fireEvent.click(botaoDoProntuario());
    });
    expect(r.prontuario).toEqual(["entry_1"]);
    expect(r.documento, "clicou no prontuário e assinou um documento").toEqual([]);
  });

  it("dois cliques SEPARADOS por um re-render disparam UMA assinatura só", async () => {
    /*
     * É o clique humano impaciente — ~100 ms entre um e outro, com o React já
     * tendo renderizado o estado `loading`. A trava por estado cobre esta
     * janela, e é ela que este caso guarda contra regressão.
     */
    const r = await bancada();
    const alvo = botoesDeDocumento()[0]!;
    await act(async () => {
      fireEvent.click(alvo);
    });
    await act(async () => {
      await new Promise((res) => setTimeout(res, 20));
    });
    await act(async () => {
      fireEvent.click(alvo);
    });
    expect(r.documento, "🔴 duas assinaturas do mesmo documento").toEqual(["doc_1"]);
  });

  it("dois cliques separados por re-render no PRONTUÁRIO disparam UMA assinatura só", async () => {
    const r = await bancada();
    const alvo = botaoDoProntuario();
    await act(async () => {
      fireEvent.click(alvo);
    });
    await act(async () => {
      await new Promise((res) => setTimeout(res, 20));
    });
    await act(async () => {
      fireEvent.click(alvo);
    });
    expect(r.prontuario, "🔴 duas assinaturas do mesmo prontuário").toEqual(["entry_1"]);
  });
});
