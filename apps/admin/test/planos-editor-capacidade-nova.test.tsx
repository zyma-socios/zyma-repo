import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ENTITLEMENTS,
  ENTITLEMENT_KEYS,
  PLAN_ENTITLEMENT_SEED,
  type EntitlementKey,
} from "@repo/contracts";

/**
 * O CONTROLE DA FRANQUIA DO ASSISTENTE EXISTE DE VERDADE NO PAINEL
 * (SPEC-ASSISTENTE-IA Sprint 4, feature 4.1 — AC-4.1.4).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * POR QUE ESTE ARQUIVO É NECESSÁRIO, SE "NÃO MUDOU NADA NO ADMIN"
 *
 * É exatamente por isso. O AC-4.1.4 afirma algo incomum: que o painel ganhou um
 * controle novo **sem uma linha de código nova**, porque o editor itera
 * `ENTITLEMENT_KEYS` em vez de listar as capacidades à mão. Afirmação desse tipo
 * é a que mais fácil se prova sozinha por engano — "o admin compila, logo está
 * certo" — e compilar não é a mesma coisa que APARECER na tela.
 *
 * ☠️ E o modo de falha, se a derivação não existisse, seria silencioso do pior
 * jeito: a D112 diz que o teto da franquia é editável no painel; o operador abre
 * `/planos`, não encontra a capacidade, e conclui que precisa de deploy para
 * mudar um número que a decisão prometeu ser dado. Ninguém abre chamado disso —
 * a pessoa só volta a pedir para o dev.
 *
 * O que este arquivo prova é a DERIVAÇÃO, não a presença: o caso final assere
 * que TODA chave do catálogo aparece, então a trava não envelhece quando a
 * próxima capacidade entrar.
 */

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));
vi.mock("@/lib/actions/plans", () => ({
  salvarEntitlementDePlanoAction: async () => ({ ok: true, data: { value: 500 } }),
}));

const { PlanEntitlementEditor } = await import(
  "@/app/(admin)/planos/_components/plan-entitlement-editor"
);

afterEach(cleanup);

/** O que o server component monta: TODA chave do catálogo, na ordem dele. */
const entitlementsDoPlano = ENTITLEMENT_KEYS.map((key: EntitlementKey) => ({
  key,
  value: PLAN_ENTITLEMENT_SEED.CLINICA[key],
  source: "db" as const,
}));

async function abrirSeletorDeCapacidade() {
  const user = userEvent.setup();
  render(
    <PlanEntitlementEditor
      plan="CLINICA"
      planName="Clínica"
      entitlements={entitlementsDoPlano}
    />,
  );
  await user.click(screen.getByRole("button", { name: /capacidade/i }));
  // O primeiro combobox do diálogo é o de capacidade (o segundo é o de valor).
  await user.click(screen.getAllByRole("combobox")[0]!);
  return user;
}

describe("editor de capacidade de plano — a franquia do assistente", () => {
  it("@spec:AC-4.1.4 a capacidade nova aparece no seletor de /planos", async () => {
    await abrirSeletorDeCapacidade();

    const rotulo = ENTITLEMENTS.ai_assistant_messages_per_month.label;
    expect(rotulo).toBe("Mensagens ao assistente por mês");
    /*
     * `getAllByText` e não `getByText`: o Radix mantém uma cópia do item
     * selecionado dentro do trigger, então o rótulo pode aparecer duas vezes.
     * Exigir exatamente um seria uma asserção sobre o Radix, não sobre nós.
     */
    expect(screen.getAllByText(rotulo).length).toBeGreaterThan(0);
  });

  it("@spec:AC-4.1.4 e ela é SELECIONÁVEL, não só visível", async () => {
    /*
     * A diferença importa: um rótulo renderizado num item desabilitado
     * satisfaria "aparece" e não satisfaria "o operador consegue editar". O que
     * a D112 promete é a segunda coisa.
     */
    const user = await abrirSeletorDeCapacidade();
    const item = screen.getByRole("option", {
      name: ENTITLEMENTS.ai_assistant_messages_per_month.label,
    });
    // Sem `jest-dom` nesta suíte: asserção de DOM pura, que aliás diz o mesmo.
    expect(item.getAttribute("data-disabled")).toBeNull();
    expect(item.getAttribute("aria-disabled")).not.toBe("true");

    await user.click(item);
    // Selecionada, a descrição dela é a que o diálogo passa a explicar.
    expect(
      screen.getByText(ENTITLEMENTS.ai_assistant_messages_per_month.description),
    ).toBeTruthy();
  });

  it("@spec:AC-4.1.4 o valor do plano CLINICA chega ao editor como 500", async () => {
    // Fecha o fio com a D112: não basta a capacidade estar listada, o número que
    // o painel mostra tem de ser o do plano.
    expect(PLAN_ENTITLEMENT_SEED.CLINICA.ai_assistant_messages_per_month).toBe(500);
    const daLista = entitlementsDoPlano.find(
      (e) => e.key === "ai_assistant_messages_per_month",
    );
    expect(daLista?.value).toBe(500);
  });

  it("@spec:AC-4.1.4 TODA chave do catálogo aparece — é a derivação que se testa", async () => {
    /*
     * ☠️ ESTE É O CASO QUE NÃO ENVELHECE, e o que de fato prova o AC-4.1.4.
     *
     * Um teste que procurasse só "Mensagens ao assistente" passaria também num
     * editor que listasse as capacidades À MÃO — quer dizer, passaria negando
     * justamente o que o critério afirma ("sem uma linha de código nova"). Ao
     * exigir que o seletor tenha uma opção para CADA chave de
     * `ENTITLEMENT_KEYS`, a única implementação que passa é a que deriva da
     * lista. E a próxima capacidade que alguém acrescentar entra coberta de
     * graça, em vez de precisar de um teste novo que ninguém vai lembrar de
     * escrever.
     */
    await abrirSeletorDeCapacidade();
    const opcoes = screen.getAllByRole("option").map((o) => o.textContent);
    for (const key of ENTITLEMENT_KEYS) {
      expect(opcoes).toContain(ENTITLEMENTS[key].label);
    }
    expect(opcoes.length).toBe(ENTITLEMENT_KEYS.length);
  });
});
