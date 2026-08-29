// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import type { SignableDocument } from "@/components/scribe/signature-panel";

describe("diag", () => {
  it("estado do botão apos o 1o clique", async () => {
    vi.resetModules();
    const chamadas: string[] = [];
    const pendurada = new Promise<never>(() => {});
    vi.doMock("sonner", () => ({ toast: { success(){}, error(){}, warning(){}, info(){} } }));
    vi.doMock("next/navigation", () => ({
      useRouter: () => ({ refresh(){}, push(){}, replace(){} }),
      usePathname: () => "/x", useSearchParams: () => new URLSearchParams(),
    }));
    vi.doMock("@/lib/actions/signature", () => ({
      startSignatureAuth: async () => ({ ok: true, data: { url: "u" } }),
      signProntuario: () => { chamadas.push("P"); return pendurada; },
      signDocument: () => { chamadas.push("D"); return pendurada; },
      lerResumoDoLote: async () => ({ ok: true, data: { assinados:0, falharam:0, naoTentados:0 } }),
    }));
    vi.doMock("@/lib/signature-quota", () => ({ podeAssinar: async () => ({ ok: true, restante: null }) }));
    vi.doMock("@/lib/actions/profile", () => ({ updateMyCrm: async () => ({ ok: true }) }));
    const { SignaturePanel } = await import("@/components/scribe/signature-panel");
    const documentos: SignableDocument[] = [1,2,3].map((i) => ({
      id: `doc_${i}`, kind: (["RECEITA","ATESTADO","PEDIDO_EXAME"] as const)[i-1]!,
      title: `Documento ${i}`, status: "NAO_ASSINADO" as const, signedAtISO: null,
    }));
    render(<SignaturePanel sessionId="enc_1" entry={{ id: "entry_1", icpSignedAtISO: null }}
      documents={documentos} connected provider="BIRDID" expiresAtISO="2026-08-29T23:00:00.000Z"
      hasCrm pscs={{ providers: ["BIRDID"], aoVivo: true }} modoTeste={false} />);

    const alvo = () => screen.getAllByRole("button").filter(b => /^assinar$/i.test((b.textContent??"").trim()))[0]!;
    console.log("ANTES:", alvo().getAttribute("aria-busy")+" disabled="+(alvo() as HTMLButtonElement).disabled+" aria-disabled="+alvo().getAttribute("aria-disabled"));
    await act(async () => { fireEvent.click(alvo()); });
    await act(async () => { await new Promise(r => setTimeout(r, 20)); });
    console.log("DEPOIS 1o clique — chamadas:", chamadas.join(","));
    screen.getAllByRole("button").forEach((b,i)=>console.log(`DEPOIS BTN[${i}] "${(b.textContent??"").trim().slice(0,30)}" aria-busy=${b.getAttribute("aria-busy")} disabled=${(b as HTMLButtonElement).disabled}`));
    expect(true).toBe(true);
  });
});
