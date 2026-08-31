import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ENTITLEMENT_KEYS,
  ZERO_ENTITLEMENTS,
  classificarCobrancas,
  type CobrancaLinha,
  type EntitlementKey,
  type EntitlementSource,
} from "@repo/contracts";
import type { ClientDetailData } from "@/lib/actions/clients";
import type { HistoricoDeCobrancaDoCliente } from "@/lib/business-data-access";

/**
 * ✅ TRAVA — A FICHA DO CLIENTE MOSTRA A COBRANÇA (Sprint 14).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * A CLASSE DE DEFEITO QUE ESTE ARQUIVO EXISTE PARA IMPEDIR
 *
 * *Feature só está entregue quando existe uma mutação que a APAGA da tela e
 * reprova.* Foi a lição que dominou a sessão de 14/08/2026, com quatro
 * ocorrências (B141, B190, B303 e B320 — este último com a aba inteira em
 * branco e 972 testes verdes) e uma quinta ainda aberta (B329).
 *
 * `cobrancas-render.test.tsx` prova que o BLOCO desenha certo. `timeline-
 * pagina-liga.test.tsx` prova que a página passa o dado à ficha. Faltava o elo
 * do meio: a FICHA colocar o bloco na tela. Sem este arquivo,
 *
 *     <Section title="Histórico de cobrança">…</Section>   →   (removido)
 *     <AvisoDeDuplicataNoTopo historico={cobrancas} />      →   (removido)
 *
 * some com o sprint inteiro da interface e a suíte continua verde.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * O QUE É DUBLADO, E POR QUÊ
 *
 * `ClientTabs` (Radix) só monta a aba ATIVA — o conteúdo do "Histórico" nem
 * chegaria ao DOM, e o teste mediria a ausência de um componente por um motivo
 * que não é o defeito. Aqui ele vira um invólucro que renderiza os quatro
 * slots, e o que se mede é a COMPOSIÇÃO da ficha.
 *
 * Os dois diálogos de mutação são dublados porque arrastam server actions —
 * eles não têm nada que ver com cobrança.
 */

vi.mock("server-only", () => ({}));

vi.mock("@/app/(admin)/clientes/[tenantId]/_components/client-tabs", () => ({
  ClientTabs: ({
    visaoGeral,
    assinatura,
    capacidades,
    historico,
  }: Record<string, React.ReactNode>) => (
    <div>
      {visaoGeral}
      {assinatura}
      {capacidades}
      {historico}
    </div>
  ),
}));
vi.mock("@/app/(admin)/clientes/[tenantId]/_components/suspension-dialog", () => ({
  SuspensionDialog: () => null,
}));
vi.mock("@/app/(admin)/clientes/[tenantId]/_components/entitlement-editor", () => ({
  EntitlementEditor: () => null,
}));

const { ClientDetail } = await import(
  "@/app/(admin)/clientes/[tenantId]/_components/client-detail"
);

afterEach(cleanup);

/* ── Fixtures ─────────────────────────────────────────────────────────────── */

const T = (iso: string) => new Date(iso);

const sources = Object.fromEntries(
  ENTITLEMENT_KEYS.map((k) => [k, "plan" as EntitlementSource]),
) as Record<EntitlementKey, EntitlementSource>;

const DADOS: ClientDetailData = {
  organization: {
    id: "org_1",
    name: "Clínica São Lucas",
    slug: "sao-lucas",
    cnpj: "12.345.678/0001-90",
    createdAt: T("2026-01-10T12:00:00Z"),
  },
  subscription: null,
  planChangeHistory: [],
  memberCount: 3,
  usage: { period: "2026-08", aiConsultsCount: 12 },
  entitlements: { planId: "CLINICA", values: ZERO_ENTITLEMENTS, sources, overrides: [] },
  suspensao: null,
  /*
   * O consumo MEDIDO POR CHAMADA do mês (sprint 7, D116). Este arquivo é sobre
   * a aba de COBRANÇA, então o medido entra no estado neutro — sem chamada, que
   * é o ramo "sem medição no período" e o mais barato de montar.
   *
   * ⚠️ Ele é obrigatório de propósito na prop do `ApiCostBlock`: um `medido?`
   * faria a coluna sumir em silêncio, e a informação que a D116 existe para dar
   * é a DIFERENÇA entre as duas — que só se lê com as duas na tela. Foi este
   * arquivo que reprovou quando a prop entrou, o que é o mecanismo funcionando.
   */
  medido: {
    chave: "t1",
    chamadas: 0,
    chamadasSemPreco: 0,
    custoMicros: 0,
    inputTokens: 0,
    outputTokens: 0,
    cacheWriteTokens: 0,
    cacheReadTokens: 0,
    thinkingTokens: 0,
  },
} as unknown as ClientDetailData;

const SEM_CUSTO = { ok: true, data: { available: false, period: "2026-08" } } as never;

let seq = 0;
function linha(over: Partial<CobrancaLinha> = {}): CobrancaLinha {
  seq += 1;
  return {
    id: `tc_${seq}`,
    kind: "SUCESSO",
    amountCents: 24_900,
    currency: "brl",
    stripeInvoiceId: "in_agosto",
    stripeChargeId: null,
    periodStart: T("2026-08-01T00:00:00Z"),
    periodEnd: T("2026-09-01T00:00:00Z"),
    failureCode: null,
    failureMessage: null,
    ocorridoEm: T("2026-08-01T13:00:00Z"),
    ...over,
  };
}

function historico(linhas: CobrancaLinha[]): HistoricoDeCobrancaDoCliente {
  return {
    ...classificarCobrancas(linhas),
    total: linhas.length,
    truncado: false,
    registroDesde: T("2026-08-15T03:00:00Z"),
  };
}

const abrir = (cobrancas: HistoricoDeCobrancaDoCliente | null) =>
  render(
    <ClientDetail
      data={DADOS}
      apiCostCurrent={SEM_CUSTO}
      apiCostPrevious={SEM_CUSTO}
      timeline={{ eventos: [], temMais: false, proximoCursor: null }}
      timelineCursor={null}
      cobrancas={cobrancas}
    />,
  );

const texto = () => document.body.textContent ?? "";

/* ══════════════════════════════════════════════════════════════════════════ */

describe("a ficha do cliente mostra o histórico de cobrança", () => {
  /** ☠️ Mata a remoção da `<Section title="Histórico de cobrança">`. */
  it("a seção existe, com título próprio", () => {
    abrir(historico([linha()]));

    expect(screen.getByRole("heading", { name: "Histórico de cobrança" })).toBeTruthy();
  });

  /** ☠️ Mata a remoção do `<HistoricoDeCobrancaBloco>` de dentro dela. */
  it("e a movimentação aparece dentro da ficha, não só no componente isolado", () => {
    abrir(
      historico([
        linha({ kind: "FALHA", failureCode: "insufficient_funds" }),
        linha({ kind: "SUCESSO" }),
      ]),
    );

    expect(screen.getByText("Paga")).toBeTruthy();
    expect(screen.getByText("Recusada")).toBeTruthy();
    expect(texto()).toContain("Saldo ou limite insuficiente no cartão.");
  });

  /**
   * ☠️ Mata a remoção do `<AvisoDeDuplicataNoTopo>`.
   *
   * Ele é o que faz a duplicata SALTAR fora da aba: quem abre a ficha para
   * investigar uma reclamação começa na visão geral e pode nunca trocar de aba.
   */
  it("uma duplicata pendente acende o aviso do TOPO, fora das abas", () => {
    abrir(
      historico([
        linha({ kind: "SUCESSO", ocorridoEm: T("2026-08-01T13:00:00Z") }),
        linha({ kind: "SUCESSO", ocorridoEm: T("2026-08-01T13:02:00Z") }),
      ]),
    );

    const avisos = screen
      .getAllByRole("alert")
      .filter((a) => /duplicada/i.test(a.textContent ?? ""));
    // Dois: o do topo (aviso + caminho) e o do bloco (números e faturas).
    expect(avisos).toHaveLength(2);
    expect(screen.getByRole("link", { name: /histórico de cobrança/i })).toBeTruthy();
  });

  /** ⚠️ E o contrário: ficha sem duplicata não tem alerta nenhum. */
  it("cliente saudável não ganha alerta", () => {
    abrir(historico([linha()]));

    expect(screen.queryAllByRole("alert")).toEqual([]);
  });

  it("a leitura de cobrança falhando NÃO derruba a ficha — o nome da clínica continua lá", () => {
    abrir(null);

    expect(screen.getByRole("heading", { name: "Clínica São Lucas" })).toBeTruthy();
    expect(texto()).toMatch(/Não foi possível carregar o histórico de cobrança/);
  });

  /**
   * A seção de cobrança vem ANTES da linha do tempo: é a pergunta que traz
   * alguém à aba hoje. Trocar a ordem não é erro grave, mas é decisão — e
   * decisão sem trava vira acidente na próxima edição.
   */
  it("a cobrança aparece antes da linha do tempo na aba", () => {
    abrir(historico([linha()]));

    const titulos = screen
      .getAllByRole("heading")
      .map((h) => h.textContent)
      .filter((t): t is string => t === "Histórico de cobrança" || t === "Histórico");
    expect(titulos).toEqual(["Histórico de cobrança", "Histórico"]);
  });
});
