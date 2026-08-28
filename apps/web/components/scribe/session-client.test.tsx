import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

/**
 * MethodChooser (tela "Como registrar?") — SEMÂNTICA DOS TÍTULOS DE CARTÃO.
 *
 * Cada um dos quatro métodos ("Pelo celular", "Pelo computador", "Por ditado",
 * "Sem gravação") é uma `<section>` cujo título agora é `<h3>`, não `<p>`
 * negrito: sem heading, o leitor de tela não lista o cartão como título e a
 * `<section>` fica sem nome acessível. Este teste trava essa regressão.
 *
 * Só o MethodChooser roda aqui — as dependências de módulo (server actions,
 * gravador, QR) são mockadas porque nenhuma entra no caminho da escolha.
 */

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("qrcode", () => ({ default: { toDataURL: vi.fn() } }));
vi.mock("./recorder", () => ({ Recorder: () => null }));
vi.mock("@/lib/actions/scribe", () => ({
  chooseCapture: vi.fn(),
  createPairingToken: vi.fn(),
  discardSession: vi.fn(),
  reopenMethodChoice: vi.fn(),
  retryProcessing: vi.fn(),
  startManualEntry: vi.fn(),
}));

import { MethodChooser } from "./session-client";

function renderChooser() {
  return render(
    <MethodChooser
      sessionId="sess_1"
      // Franquia esgotada evita renderizar QR/gravador — o teste é sobre os títulos.
      aiQuota={{ used: 50, limit: 50, exhausted: true }}
      isAdmin={false}
      onComputer={async () => {}}
      onCelular={async () => {}}
      onDitar={async () => {}}
      onManual={() => {}}
      /* B446 fatia 4c: ver a nota igual em `franquia-ia-tela.test.tsx`. */
      manualPending={false}
      onDiscard={() => {}}
    />,
  );
}

describe("MethodChooser — títulos dos cartões são headings nível 3", () => {
  it("os quatro métodos são <h3>, um por cartão", () => {
    renderChooser();

    /*
     * CINCO e não quatro: com a franquia esgotada a tela mostra a caixa de
     * bloqueio (D78, sprint 3 da SPEC-PRE-PENTEST), e o título dela também é
     * `h3` — é irmão dos cartões no documento, ambos filhos da seção sob o
     * `h2` "Como registrar?". A contagem exata continua valendo como trava:
     * um cartão que volte a ser `<p>` negrito derruba este número.
     */
    const titulos = screen.getAllByRole("heading", { level: 3 });
    expect(titulos).toHaveLength(5);

    // Cada método listável por título (o "Pelo celular" carrega o selo "Recomendado").
    expect(screen.getByRole("heading", { level: 3, name: /pelo celular/i })).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 3, name: /pelo computador/i }),
    ).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 3, name: /por ditado/i })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 3, name: /sem gravação/i })).toBeInTheDocument();
  });
});
