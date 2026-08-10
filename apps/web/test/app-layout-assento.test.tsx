import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * O QUADRO REDUZIDO DO ASSENTO PAUSADO — `app/(app)/layout.tsx` (BAIXA-3).
 *
 * ─────────────────────────────────────────────────────────────────────────
 * POR QUE O LAYOUT VIROU CÓDIGO DE SEGURANÇA
 *
 * Ele deixou de redirecionar o assento inativo. A consequência é que, para essa
 * pessoa, o layout agora RENDERIZA — e o que ele renderizar é o que ela vê. Duas
 * coisas passaram a depender deste arquivo e de mais nada:
 *
 *   1. NÃO VAZAR o quadro da clínica para quem perdeu o acesso. Nav com doze
 *      links, sino com as notificações do dia, seletor de clínicas: nenhum deles
 *      é "só visual". O sino carrega consulta de hoje e retorno próximo — dado
 *      de agenda de uma clínica que essa pessoa não pode mais ver.
 *   2. NÃO ESCREVER no banco. `ensureDailyNotifications` GRAVA (geração lazy
 *      1×/dia). Rodar isso para quem está pausado é gerar aviso que ninguém vai
 *      ler, com custo de compute do Neon (free tier) atrás.
 *
 * O `TermsGate` também fica de fora, e por um motivo de produto: um diálogo
 * bloqueante por cima da única porta que sobrou transformaria "pausado" em "sem
 * canal" — que é exatamente o buraco que a BAIXA-3 fechou.
 *
 * Um teste de `requireAppContext` não vê nada disso: o guard devolve
 * `seatInactive: true` e termina o trabalho dele. Quem decide o que aparece é
 * este componente.
 *
 * O layout é um Server Component async. Aqui ele é chamado como função e o
 * elemento devolvido é renderizado — as dependências de servidor entram como
 * dublês, e as que ESCREVEM são dublês que CONTAM as chamadas.
 */

const h = vi.hoisted(() => ({
  ctx: {
    userId: "u_medico",
    userName: "Dra. Ana",
    userEmail: "ana@clinica.com.br",
    tenantId: "org_1",
    clinicName: "Clínica Aurora",
    role: "MEDICO",
    memberRole: "MEDICO",
    seatInactive: false,
  },
  opcoesDoGuard: [] as unknown[],
  /** Efeitos que NÃO podem acontecer no quadro reduzido. */
  geracaoDeNotificacoes: 0,
  leituraDeNotificacoes: 0,
  consultaDeTermos: 0,
  buscaDeClinicas: 0,
}));

vi.mock("server-only", () => ({}));

vi.mock("@/lib/app-context", () => ({
  requireAppContext: async (opcoes?: unknown) => {
    h.opcoesDoGuard.push(opcoes);
    return h.ctx;
  },
}));

vi.mock("@/lib/notifications", () => ({
  ensureDailyNotifications: async () => {
    h.geracaoDeNotificacoes += 1;
  },
  getNotifications: async () => {
    h.leituraDeNotificacoes += 1;
    return [];
  },
}));

vi.mock("@/lib/terms-acceptance", () => ({
  hasAcceptedCurrentTerms: async () => {
    h.consultaDeTermos += 1;
    return false; // pior caso: termos pendentes → o gate QUERERIA aparecer
  },
}));

vi.mock("@repo/db", () => ({
  prisma: {
    member: {
      findMany: async () => {
        h.buscaDeClinicas += 1;
        return [{ organization: { id: "org_1", name: "Clínica Aurora" } }];
      },
    },
  },
}));

/*
 * Marcadores no lugar das peças do quadro completo. O teste pergunta "isto
 * apareceu?", e um marcador responde melhor do que caçar um <nav> dentro do
 * AppShell inteiro — que traz Radix, motion e o design system junto.
 */
vi.mock("@/components/dashboard/app-shell", () => ({
  AppShell: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="app-shell">
      <nav aria-label="Navegação da clínica" />
      <button type="button">Notificações</button>
      {children}
    </div>
  ),
}));
vi.mock("@/components/legal/terms-gate", () => ({
  TermsGate: () => <div data-testid="terms-gate" />,
}));
vi.mock("@/components/dashboard/assistant-fab", () => ({
  AssistantFab: () => <div data-testid="assistant-fab" />,
}));

const AppLayout = (await import("@/app/(app)/layout")).default;

async function renderLayout() {
  const elemento = await AppLayout({
    children: <main data-testid="conteudo">página</main>,
  });
  return render(elemento);
}

beforeEach(() => {
  h.ctx = { ...h.ctx, seatInactive: false };
  h.opcoesDoGuard = [];
  h.geracaoDeNotificacoes = 0;
  h.leituraDeNotificacoes = 0;
  h.consultaDeTermos = 0;
  h.buscaDeClinicas = 0;
});

/* ── Assento pausado: quadro reduzido ─────────────────────────────────────── */

describe("layout de (app) com o assento pausado", () => {
  beforeEach(() => {
    h.ctx = { ...h.ctx, seatInactive: true };
  });

  it("renderiza o conteúdo — a pessoa CHEGA ao suporte (é o ponto da BAIXA-3)", async () => {
    await renderLayout();
    expect(screen.getByTestId("conteudo")).toBeInTheDocument();
  });

  it("nada do quadro da clínica aparece: sem shell, sem nav, sem sino", async () => {
    await renderLayout();

    expect(screen.queryByTestId("app-shell")).toBeNull();
    expect(screen.queryByRole("navigation", { name: /clínica/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /notificações/i })).toBeNull();
  });

  /**
   * A asserção mais importante do arquivo: `ensureDailyNotifications` ESCREVE.
   * Um efeito de escrita disparado por quem não deveria estar ali é a diferença
   * entre "não mostra" e "não acontece" — e só a segunda é uma garantia.
   */
  it("não gera nem lê notificação (o sino ESCREVE no banco)", async () => {
    await renderLayout();

    expect(h.geracaoDeNotificacoes).toBe(0);
    expect(h.leituraDeNotificacoes).toBe(0);
  });

  it("não consulta termos nem monta o diálogo bloqueante", async () => {
    await renderLayout();

    expect(h.consultaDeTermos).toBe(0);
    expect(screen.queryByTestId("terms-gate")).toBeNull();
  });

  /** O seletor de clínicas listaria os vínculos da pessoa — nada disso aqui. */
  it("não busca a lista de clínicas do usuário", async () => {
    await renderLayout();
    expect(h.buscaDeClinicas).toBe(0);
  });

  it("explica onde a pessoa está e oferece a saída que conta a história", async () => {
    await renderLayout();

    expect(screen.getByText(/acesso a Clínica Aurora está pausado/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /entenda o que aconteceu/i })).toHaveAttribute(
      "href",
      "/acesso-suspenso",
    );
  });
});

/* ── Assento ativo: nada regrediu ─────────────────────────────────────────── */

describe("layout de (app) com o assento ativo", () => {
  it("monta o quadro completo, com sino, termos e a lista de clínicas", async () => {
    await renderLayout();

    expect(screen.getByTestId("app-shell")).toBeInTheDocument();
    expect(screen.getByTestId("conteudo")).toBeInTheDocument();
    expect(screen.getByTestId("terms-gate")).toBeInTheDocument();
    expect(h.geracaoDeNotificacoes).toBe(1);
    expect(h.leituraDeNotificacoes).toBe(1);
    expect(h.buscaDeClinicas).toBe(1);
  });

  /**
   * O layout pede as DUAS saídas do guard. Sem `allowInactiveSeat` aqui, ele
   * redirecionaria antes de a página do suporte existir, e a BAIXA-3 estaria
   * desfeita sem nenhuma outra tela mudar de comportamento.
   */
  it("chama o guard com as TRÊS saídas — e só elas", async () => {
    await renderLayout();
    /*
     * A terceira entrou no sprint 8 (D61-D66): o layout roda ANTES da página,
     * então sem `allowSuspendedTenant` aqui as portas do export e do suporte
     * nunca seriam alcançadas numa clínica suspensa. Cada página do grupo
     * continua chamando o guard por conta própria — o mesmo desenho das outras
     * duas saídas.
     */
    expect(h.opcoesDoGuard[0]).toEqual({
      skipBillingGate: true,
      allowInactiveSeat: true,
      allowSuspendedTenant: true,
    });
  });
});
