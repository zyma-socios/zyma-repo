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
 * O TETO DE ASSINATURAS DIGITAIS APARECE NOS DOIS EDITORES DO ADMIN
 * (SPEC-ICP-CERTILLION, feature 5.1 — item 3 do caso positivo: "os editores
 * do admin, indexados por ENTITLEMENT_KEYS, passam a exibir a chave nova sem
 * alteração manual — confirmar que exibem").
 *
 * 🔴 B424: `AC-5.1.1` sem namespace é da SPEC-ASSISTENTE-IA — as tags daqui
 * carregam o slug `icp-certillion:` (notas.colisao_de_tags_B424 da SPEC).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * A MESMA RAZÃO DO ARQUIVO IRMÃO (`planos-editor-capacidade-nova.test.tsx`)
 *
 * A afirmação sob teste é incomum — o painel ganhou o controle **sem uma
 * linha de código nova no admin**, porque os dois editores iteram
 * `ENTITLEMENT_KEYS` — e "o admin compila" não é "aparece na tela". O caso de
 * derivação do arquivo irmão (`opcoes.length === ENTITLEMENT_KEYS.length`) já
 * cobre a chave nova DE GRAÇA; estes casos existem porque o AC-5.1.1 exige a
 * confirmação NOMEADA (a chave certa, com o número certo do plano), e a
 * exigência tem tag própria de outra SPEC.
 *
 * ⚠️ Dois editores, e os dois se confirmam: o de PLANO (`/planos`, muda o
 * catálogo inteiro) e o de EXCEÇÃO por cliente (detalhe do cliente, D46 — o
 * caminho do override que o AC-5.1.8 prova prevalecer no runtime).
 */

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));
vi.mock("@/lib/actions/plans", () => ({
  salvarEntitlementDePlanoAction: async () => ({ ok: true, data: { value: 700 } }),
  updatePlanEntitlement: async () => ({ ok: true, data: { value: 700 } }),
}));
vi.mock("@/lib/actions/entitlements", () => ({
  setEntitlementOverride: async () => ({ ok: true }),
}));

const { PlanEntitlementEditor } = await import(
  "@/app/(admin)/planos/_components/plan-entitlement-editor"
);
const { EntitlementEditor } = await import(
  "@/app/(admin)/clientes/[tenantId]/_components/entitlement-editor"
);

afterEach(cleanup);

/** O que o server component de /planos monta: TODA chave, na ordem do catálogo. */
const entitlementsDoPlano = ENTITLEMENT_KEYS.map((key: EntitlementKey) => ({
  key,
  value: PLAN_ENTITLEMENT_SEED.CLINICA[key],
  source: "db" as const,
}));

const ROTULO = ENTITLEMENTS.max_signatures_per_month.label;

async function abrirSeletorDoEditorDePlano() {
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

describe("editor de capacidade de plano — o teto de assinaturas digitais", () => {
  it("@spec:icp-certillion:AC-5.1.1 a chave nova aparece no seletor de /planos sem alteração manual", async () => {
    await abrirSeletorDoEditorDePlano();
    expect(ROTULO).toBe("Assinaturas digitais por mês");
    // `getAllByText`: o Radix mantém cópia do item selecionado no trigger.
    expect(screen.getAllByText(ROTULO).length).toBeGreaterThan(0);
  });

  it("@spec:icp-certillion:AC-5.1.1 e ela é SELECIONÁVEL, com o número do plano chegando ao editor", async () => {
    const user = await abrirSeletorDoEditorDePlano();
    const item = screen.getByRole("option", { name: ROTULO });
    expect(item.getAttribute("data-disabled")).toBeNull();
    expect(item.getAttribute("aria-disabled")).not.toBe("true");
    await user.click(item);
    expect(
      screen.getByText(ENTITLEMENTS.max_signatures_per_month.description),
    ).toBeTruthy();

    /*
     * O MESMO número em contracts, seed e editor é a metade "exibem o MESMO
     * número" do AC-5.1.1 — a fonte independente é a Q2 (700 para CLINICA),
     * não o código.
     */
    expect(PLAN_ENTITLEMENT_SEED.CLINICA.max_signatures_per_month).toBe(700);
    const daLista = entitlementsDoPlano.find((e) => e.key === "max_signatures_per_month");
    expect(daLista?.value).toBe(700);
  });
});

describe("editor de exceção por cliente — o caminho do override (D46)", () => {
  it("@spec:icp-certillion:AC-5.1.8 a chave nova é listada e selecionável no editor de exceção do cliente", async () => {
    const user = userEvent.setup();
    render(
      <EntitlementEditor
        tenantId="tenant-teste"
        currentValues={PLAN_ENTITLEMENT_SEED.CLINICA}
      />,
    );
    await user.click(screen.getByRole("button", { name: /editar exceção/i }));
    await user.click(screen.getAllByRole("combobox")[0]!);

    const item = screen.getByRole("option", { name: ROTULO });
    expect(item.getAttribute("data-disabled")).toBeNull();
    expect(item.getAttribute("aria-disabled")).not.toBe("true");
    await user.click(item);
    expect(
      screen.getByText(ENTITLEMENTS.max_signatures_per_month.description),
    ).toBeTruthy();
  });
});
