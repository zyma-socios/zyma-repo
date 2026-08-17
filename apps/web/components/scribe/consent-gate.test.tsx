import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

/**
 * ✅ O AVISO ANTES DE GRAVAR DIZ AS DUAS COISAS (D79, opção 2 — critério 8 do
 * sprint 3 da SPEC-PRE-PENTEST).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * O QUE FALTAVA, E POR QUE A SEGUNDA METADE IMPORTA
 *
 * A primeira metade — "o áudio não é guardado" — já estava na tela desde o Épico
 * 29. A segunda não: **como o áudio não fica salvo, uma falha irrecuperável leva
 * ao registro manual.**
 *
 * ⚠️ Vai existir caso irrecuperável de qualquer jeito, e a D79 é explícita sobre
 * ele: se a conexão cair durante o upload, o áudio NUNCA chegou ao nosso lado —
 * não há o que reter nem o que tentar de novo. Dizer isso antes é escolha
 * informada; dizer depois é desculpa. E a pessoa que sabe pode anotar o essencial
 * durante a consulta.
 *
 * ☠️ A mutação que estes casos reprovam: apagar qualquer uma das duas frases da
 * lista do consentimento. A primeira tem trava porque ela é a que já existia e
 * ninguém guardava — e o texto de consentimento é a superfície onde apagar uma
 * linha por descuido tem consequência legal (LGPD art. 5º, II).
 *
 * ⚠️ O que este teste NÃO afirma: que o texto do termo tem valor jurídico. O
 * `CHECKLIST-LANCAMENTO.md` (A1) registra que a cláusula de gravação de áudio
 * ainda está pendente de revisão. Aqui só se prova que a tela diz o que o produto
 * decidiu dizer.
 */

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/actions/scribe", () => ({
  startConsultationWithConsent: vi.fn(),
}));

import { ConsentGate } from "./consent-gate";

function renderGate() {
  return render(
    <ConsentGate
      patientId="pac_1"
      appointmentId={null}
      patientPicker={null}
      patientChip={null}
    />,
  );
}

/** A copy é escrita em pedaços (JSX aninhado com <strong>), então o texto é colado. */
function textoDaTela(): string {
  return (document.body.textContent ?? "").replace(/\s+/g, " ");
}

describe("consentimento de gravação: o que a tela promete antes de gravar", () => {
  it("diz que o áudio não é guardado", () => {
    renderGate();

    expect(textoDaTela()).toMatch(/o áudio não é guardado/i);
    expect(textoDaTela()).toMatch(/descartado automaticamente/i);
  });

  /** ☠️ A metade que faltava. */
  it("diz que, se a transcrição falhar, o caminho é o registro manual", () => {
    renderGate();

    const texto = textoDaTela();
    // A consequência é ligada à CAUSA — não é um aviso solto sobre falhas.
    expect(texto).toMatch(/como o áudio não fica salvo/i);
    expect(texto).toMatch(/se a transcrição falhar o caminho é o registro manual/i);
    // E diz que o sistema tenta antes de desistir (o retry da D79), para o médico
    // não achar que a primeira demora já é falha.
    expect(texto).toMatch(/tenta algumas vezes/i);
  });

  it("o botão só libera depois do consentimento marcado", () => {
    renderGate();

    expect(
      screen.getByRole("button", { name: /confirmar consentimento e continuar/i }),
    ).toBeDisabled();
  });
});
