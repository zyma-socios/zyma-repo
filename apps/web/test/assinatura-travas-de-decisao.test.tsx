// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

/**
 * AS TRAVAS ONDE A DECISÃO É TOMADA — não no consumidor.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ POR QUE ESTE ARQUIVO EXISTE, e o diagnóstico não é meu
 *
 * O gate `testar-sistema:features` do sprint 2 rodou 15 sabotagens DIFERENTES
 * das 37 minhas e matou **5 de 15**. As dez sobreviventes tinham todas o mesmo
 * padrão, e ele foi enunciado melhor do que eu teria enunciado:
 *
 *   *"as travas estão no CONSUMIDOR, nenhuma em quem DECIDE."*
 *
 * Eu havia testado `signatureCallbackErrorMessage` (a tradução) e lido
 * "AC-2.2.2 coberto" — mas desligar o bloco que a RENDERIZA deixava 58 casos
 * verdes. Eu havia testado `mensagemSemCreditoNoPsc` (o formatador) e lido
 * "AC-2.3.2 coberto" — mas trocar a linha que a CHAMA por "Fale com o suporte
 * da Zyma" deixava tudo verde.
 *
 * É a minha classe de erro dominante nesta base, e a terceira vez que ela
 * aparece: **asserção sobre o objeto errado**. Cada caso aqui existe porque
 * uma sabotagem específica sobreviveu.
 */

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
});

/* ── A4 — a mensagem do callback CHEGA à tela ─────────────────────────── */

describe("o retorno do PSC vira tela, não só tradução", () => {
  async function montar(props: { assinatura?: string; motivo?: string }) {
    const { AvisoRetornoDoPsc } = await import(
      "@/components/assinatura/aviso-retorno-do-psc"
    );
    return render(<AvisoRetornoDoPsc {...props} />);
  }

  it("🔴 cada motivo que a rota emite VIRA TEXTO na tela @spec:AC-2.2.2", async () => {
    /*
     * A trava que faltava. Percorre os motivos lidos do ARQUIVO DA ROTA —
     * fonte independente da minha lista — e exige que cada um RENDERIZE.
     * Apagar o componente, ou fazê-lo devolver `null`, reprova aqui.
     */
    const [fs, path] = await Promise.all([import("node:fs/promises"), import("node:path")]);
    const fonte = await fs.readFile(
      path.join(process.cwd(), "app/api/assinatura/callback/route.ts"),
      "utf8",
    );
    const naRota = [...fonte.matchAll(/fail\("([a-z_]+)"\)/g)].map((m) => m[1]!);
    expect(naRota.length).toBeGreaterThanOrEqual(7);

    for (const motivo of naRota) {
      const { unmount } = await montar({ assinatura: "erro", motivo });
      expect(
        screen.queryByText(/não foi possível conectar o certificado/i),
        `o motivo "${motivo}" não renderizou nada`,
      ).toBeTruthy();
      /* E o texto ESPECÍFICO dele, não só o cabeçalho genérico. */
      expect(screen.getByRole("alert").textContent!.length).toBeGreaterThan(60);
      unmount();
    }
  });

  it("o sucesso também chega @spec:AC-2.2.2", async () => {
    await montar({ assinatura: "conectada" });
    expect(screen.getByRole("status")).toBeTruthy();
    expect(screen.getByText(/certificado conectado/i)).toBeTruthy();
  });

  it("🔴 motivo desconhecido NÃO vira texto na tela @spec:AC-2.2.2", async () => {
    /* Trava de segurança: ecoar `?motivo=` seria conteúdo do cliente
       renderizado como se fosse nosso. Aqui é sobre o DOM, não sobre a
       função — é a metade que faltava. */
    const { container } = await montar({
      assinatura: "erro",
      motivo: "<script>alert(1)</script>",
    });
    expect(container.textContent).toBe("");
  });

  it("sem params, não renderiza nada @spec:AC-2.2.2", async () => {
    const { container } = await montar({});
    expect(container.textContent).toBe("");
  });
});

/* ── A2 — a 4ª superfície de download ─────────────────────────────────── */

describe("o painel de documentos da revisão também avisa", () => {
  async function montarPainel(docs: unknown[]) {
    vi.doMock("@/lib/actions/documents", () => ({
      getDocumentUrl: vi.fn(async () => ({ ok: true, data: { url: "https://x/y.pdf" } })),
      issueDocument: vi.fn(),
    }));
    vi.doMock("next/navigation", () => ({
      useRouter: () => ({ refresh: () => {}, push: () => {} }),
    }));
    const { DocumentsPanel } = await import("@/components/scribe/documents-panel");
    return render(
      <DocumentsPanel
        sessionId="s1"
        patientId="p1"
        entryId="e1"
        structured={{} as never}
        documents={docs as never}
        enabled
        encounterType={"CONSULTA" as never}
      />,
    );
  }

  const doc = {
    id: "d1",
    kind: "RECEITA" as const,
    title: "Receita",
    createdAtISO: "2026-08-25T12:00:00.000Z",
    signatureAdapter: "mock",
  };

  it("🔴 baixar do painel da revisão avisa que é teste @spec:AC-2.2.1", async () => {
    /*
     * Achado A2 do gate: esta é a QUARTA superfície de download, e fica na
     * MESMA TELA do painel de assinatura — o médico via o aviso de um lado e
     * baixava sem aviso do outro.
     */
    const avisos: string[] = [];
    vi.doMock("sonner", () => ({
      toast: { error: () => {}, success: () => {}, warning: (t: string) => avisos.push(t) },
    }));
    vi.stubGlobal("open", () => null);
    const { fireEvent, waitFor } = await import("@testing-library/react");

    await montarPainel([doc]);
    fireEvent.click(screen.getByRole("button", { name: /baixar/i }));

    await waitFor(() => expect(avisos).toHaveLength(1));
    expect(avisos[0]).toMatch(/sem validade/i);
  });

  it("documento da Certillion não avisa @spec:AC-2.2.1", async () => {
    const avisos: string[] = [];
    vi.doMock("sonner", () => ({
      toast: { error: () => {}, success: () => {}, warning: (t: string) => avisos.push(t) },
    }));
    vi.stubGlobal("open", () => null);
    const { fireEvent, waitFor } = await import("@testing-library/react");

    await montarPainel([{ ...doc, signatureAdapter: "certillion" }]);
    fireEvent.click(screen.getByRole("button", { name: /baixar/i }));

    await waitFor(() => expect(screen.getByRole("button", { name: /baixar/i })).toBeTruthy());
    expect(avisos).toHaveLength(0);
  });
});
