import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PLANS, formatBRL, type PlanId } from "@repo/contracts";
import type { PlanChangePreview, ProfessionalPending } from "@/lib/plan-change";
import { PlanChangeDialog } from "./plan-change-dialog";

/**
 * TROCA DE PLANO sob teste de componente — regressão do B67.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * O CRITÉRIO É A CONTAGEM, NÃO A OCORRÊNCIA
 *
 * O B67 era um LAÇO: `startTransition` chamado na renderização disparava
 * `planChangePreview` a cada ~460ms enquanto o diálogo estivesse aberto. Um
 * teste que afirmasse `toHaveBeenCalled()` PASSARIA nesse laço e não provaria
 * nada — este projeto já se queimou duas vezes com asserção que passa no
 * defeito. Por isso todo caso aqui afirma o NÚMERO EXATO de chamadas, e o caso
 * principal afirma que ele CONTINUA o mesmo depois de vários flushes: um laço
 * precisa de mais de uma volta para existir, e é isso que a repetição pega.
 *
 * O quarto caso cobre RESPOSTA FORA DE ORDEM, que nenhuma contagem pegaria:
 * a promessa do destino abandonado resolve DEPOIS da do destino atual, e a tela
 * tem que continuar mostrando o preço do destino atual. Isto é cobrança — preço
 * de um plano sob o nome de outro é o pior desfecho da tela.
 *
 * Runner jsdom: nada aqui toca banco, rede ou server action de verdade.
 */

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }),
}));

const planChangePreview = vi.fn();
const confirmPlanChange = vi.fn();
vi.mock("@/lib/actions/plan-change", () => ({
  planChangePreview: (input: unknown) => planChangePreview(input),
  confirmPlanChange: (input: unknown) => confirmPlanChange(input),
}));

const toastError = vi.fn();
vi.mock("sonner", () => ({
  toast: { error: (m: string) => toastError(m), success: vi.fn() },
}));

/* ── Fixtures ─────────────────────────────────────────────────────────── */

function profissional(over: Partial<ProfessionalPending> = {}): ProfessionalPending {
  return {
    userId: "usr_1",
    name: "Dra. Helena Prado",
    email: "helena@clinica.test",
    draftsAwaitingReview: 2,
    entriesAwaitingSignature: 1,
    lastAdmin: false,
    seatState: "ACTIVE",
    ...over,
  };
}

function previewDe(
  toPlan: PlanId,
  over: Partial<PlanChangePreview> = {},
): PlanChangePreview {
  return {
    fromPlan: "PRO",
    toPlan,
    activeDoctors: 2,
    outcome: { kind: "fits" },
    newMonthlyCents: PLANS[toPlan].monthlyCents,
    timing: "immediate",
    effectiveAt: null,
    professionals: [],
    ...over,
  };
}

/** Destino que NÃO cabe: rende a etapa "quem permanece" com consentimento. */
function previewApertado(toPlan: PlanId): PlanChangePreview {
  return previewDe(toPlan, {
    outcome: { kind: "requires_choice", excess: 1, maxDoctors: 1 },
    professionals: [
      profissional(),
      profissional({ userId: "usr_2", name: "Dr. Ivo Sales", email: "ivo@clinica.test" }),
    ],
  });
}

function Dialogo({ target }: { target: PlanId | null }) {
  return (
    <PlanChangeDialog target={target} interval="month" onOpenChange={() => {}} />
  );
}

/** Deixa React e microtasks assentarem — inclusive renders que um laço geraria. */
async function assentar() {
  await act(async () => {
    await Promise.resolve();
  });
}

/**
 * O texto da mensalidade como a Testing Library o enxerga.
 *
 * `formatBRL` usa `toLocaleString`, que separa "R$" do número com ESPAÇO
 * INQUEBRÁVEL (U+00A0); o normalizador padrão das queries colapsa isso em
 * espaço comum. Sem a troca, o esperado e o encontrado divergem em um
 * caractere invisível — e o teste falharia por motivo errado. O `\s` do
 * JavaScript inclui o U+00A0, então o mesmo normalizador vale aqui sem
 * precisar do caractere literal no código-fonte.
 */
function precoNaTela(plano: PlanId) {
  return `${formatBRL(PLANS[plano].monthlyCents)}/mês`.replace(/\s/g, " ");
}

/**
 * Espião do `console.error` — é por onde o React denuncia o defeito EXATO do
 * B67, com estas palavras: "Cannot call startTransition while rendering".
 *
 * Vale a pena afirmar sobre ele porque nenhuma contagem pega a causa raiz: sob
 * jsdom o React descarta a atualização feita na renderização em vez de laçar
 * como lançou no navegador. A contagem trava o SINTOMA (o laço), esta asserção
 * trava a CAUSA. `spyOn` sem implementação continua imprimindo — não engole
 * erro de verdade.
 */
let erros: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  planChangePreview.mockReset();
  confirmPlanChange.mockReset();
  toastError.mockReset();
  erros = vi.spyOn(console, "error");
});

afterEach(() => {
  erros.mockRestore();
});

function semAvisoDeRenderizacao() {
  const suspeitos = erros.mock.calls
    .flat()
    .filter((a) => typeof a === "string" && /startTransition while rendering/i.test(a));
  expect(suspeitos).toEqual([]);
}

describe("PlanChangeDialog — carga do preview (B67)", () => {
  it("chama planChangePreview EXATAMENTE uma vez, e continua uma depois de novos flushes", async () => {
    planChangePreview.mockResolvedValue({ ok: true, data: previewDe("PRO") });

    render(<Dialogo target="PRO" />);
    await assentar();

    expect(planChangePreview).toHaveBeenCalledTimes(1);
    expect(planChangePreview).toHaveBeenCalledWith("PRO");

    /*
     * A prova do B67 mora aqui. Com a carga na renderização, cada volta do
     * React acrescentava uma chamada; com a carga no efeito e `[target]` na
     * lista de dependências, o número não se mexe por mais que se flushe.
     */
    for (let volta = 0; volta < 5; volta += 1) await assentar();
    expect(planChangePreview).toHaveBeenCalledTimes(1);

    semAvisoDeRenderizacao();
    expect(screen.getByText(precoNaTela("PRO"))).toBeInTheDocument();
  });

  it("troca de destino chama a segunda vez, com o plano novo", async () => {
    planChangePreview.mockImplementation((plano: PlanId) =>
      Promise.resolve({ ok: true, data: previewDe(plano) }),
    );

    const { rerender } = render(<Dialogo target="PRO" />);
    await assentar();
    expect(planChangePreview).toHaveBeenCalledTimes(1);

    rerender(<Dialogo target="CLINICA" />);
    await assentar();

    expect(planChangePreview).toHaveBeenCalledTimes(2);
    expect(planChangePreview).toHaveBeenLastCalledWith("CLINICA");

    for (let volta = 0; volta < 5; volta += 1) await assentar();
    expect(planChangePreview).toHaveBeenCalledTimes(2);

    expect(screen.getByText(precoNaTela("CLINICA"))).toBeInTheDocument();
  });

  it("com target null (diálogo fechado) não chama nada", async () => {
    planChangePreview.mockResolvedValue({ ok: true, data: previewDe("PRO") });

    render(<Dialogo target={null} />);
    for (let volta = 0; volta < 5; volta += 1) await assentar();

    expect(planChangePreview).not.toHaveBeenCalled();
  });

  it("resposta fora de ordem: a do destino ABANDONADO não sobrescreve o preview certo", async () => {
    const pendentes = new Map<string, (valor: unknown) => void>();
    planChangePreview.mockImplementation(
      (plano: PlanId) =>
        new Promise((resolve) => {
          pendentes.set(plano, resolve);
        }),
    );

    const { rerender } = render(<Dialogo target="PRO" />);
    await assentar();
    rerender(<Dialogo target="CLINICA" />);
    await assentar();

    expect(planChangePreview).toHaveBeenCalledTimes(2);

    // O destino ATUAL responde primeiro...
    await act(async () => {
      pendentes.get("CLINICA")?.({ ok: true, data: previewDe("CLINICA") });
    });
    // ...e o ABANDONADO chega atrasado, depois.
    await act(async () => {
      pendentes.get("PRO")?.({ ok: true, data: previewDe("PRO") });
    });

    expect(screen.getByText(precoNaTela("CLINICA"))).toBeInTheDocument();
    expect(screen.queryByText(precoNaTela("PRO"))).toBeNull();
  });

  it("trocar de destino zera as escolhas: consentimento não se herda", async () => {
    planChangePreview.mockImplementation((plano: PlanId) =>
      Promise.resolve({ ok: true, data: previewApertado(plano) }),
    );

    const { rerender } = render(<Dialogo target="PRO" />);
    await assentar();

    /*
     * Marca alguém para sair. Isso liga o consentimento reforçado ("esse
     * trabalho fica preso"), que a gestão dá olhando ESTA lista — levá-lo para
     * outro destino seria consentimento herdado.
     */
    const caixas = screen.getAllByRole("checkbox");
    await act(async () => {
      caixas[0]?.click();
    });
    expect(screen.getAllByRole("checkbox").some((c) => c.getAttribute("aria-checked") === "true")).toBe(true);

    rerender(<Dialogo target="CLINICA" />);
    await assentar();

    for (const caixa of screen.getAllByRole("checkbox")) {
      expect(caixa).toHaveAttribute("aria-checked", "false");
    }
  });
});
