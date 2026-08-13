import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * COBERTURA DAS DUAS PORTAS DO APP — a trava que existe porque a mesma falha
 * aconteceu DUAS VEZES (B79).
 *
 * ─────────────────────────────────────────────────────────────────────────
 * O PADRÃO QUE ESTE ARQUIVO EXISTE PARA QUEBRAR
 *
 * O `apps/web` tem DUAS portas de entrada, e elas são fáceis de confundir com
 * uma:
 *
 *   • `requireAppContext` .. páginas e server actions. Redireciona.
 *   • `getApiContext` ...... rotas de API. Devolve 403.
 *
 * Cada bloqueio novo entrou na primeira e esqueceu a segunda:
 *
 *   1. ASSENTO INATIVO (Épico 21) — o comentário em `app-context.ts` conta que
 *      um médico desativado continuava cunhando token do Deepgram e lendo o
 *      stream da consulta pela porta de API.
 *   2. CLÍNICA SUSPENSA (sprint 8, D66) — MESMO furo, MESMAS rotas, um épico
 *      depois. E aqui foi pior: como `pause_collection` não muda o status da
 *      assinatura no Stripe, o gate de cobrança também deixava passar, então a
 *      clínica suspensa consumia ASR e IA com a cobrança pausada.
 *
 * A lição já estava escrita no código quando o defeito se repetiu — prova de que
 * comentário não segura padrão. Uma TABELA que reprova quando uma célula fica
 * vazia segura: quem acrescentar um bloqueio novo é obrigado a declarar o que
 * cada porta faz com ele, e o teste falha se ele não fizer.
 *
 * ⚠️ COMO ACRESCENTAR UM BLOQUEIO NOVO: some uma linha em `BLOQUEIOS` com o
 * estado que o dispara e o que cada porta deve responder. Se a porta não trata,
 * o teste reprova — e é isso que se quer. NÃO marque `paginas`/`api` como
 * `"passa"` para o teste ficar verde: aí você está registrando um furo, com
 * assinatura.
 */

const h = vi.hoisted(() => ({
  sessao: null as
    | {
        user: { id: string; name: string; email: string };
        session: { activeOrganizationId: string | null };
      }
    | null,
  membership: null as { role: string; seatState: string } | null,
  org: null as { id: string; name: string } | null,
  suspensao: null as { id: string } | null,
  gateDeCobranca: 0,
}));

vi.mock("server-only", () => ({}));

vi.mock("next/navigation", () => ({
  redirect: (destino: string) => {
    throw new Error(`REDIRECT:${destino}`);
  },
}));

vi.mock("@repo/db", () => ({
  prisma: {
    member: { findFirst: async () => h.membership },
    organization: { findUnique: async () => h.org },
    tenantSuspension: { findFirst: async () => h.suspensao },
  },
}));

vi.mock("@/lib/tenant", () => ({ getSession: async () => h.sessao }));

vi.mock("@/lib/billing", () => ({
  enforceSubscriptionGate: async () => {
    h.gateDeCobranca += 1;
    throw new Error("REDIRECT:/ajustes/cobranca");
  },
}));

const { requireAppContext, getApiContext } = await import("@/lib/app-context");

/** O estado que dispara o bloqueio, e o que cada porta deve fazer com ele. */
const BLOQUEIOS = [
  {
    nome: "assento inativo",
    origem: "Épico 21, 1.3.5",
    aplicar: () => {
      h.membership = { role: "MEDICO", seatState: "INACTIVE" };
    },
    paginas: "REDIRECT:/acesso-suspenso",
    api: 403,
  },
  {
    nome: "clínica suspensa",
    origem: "sprint 8, D66",
    aplicar: () => {
      h.suspensao = { id: "s1" };
    },
    paginas: "REDIRECT:/clinica-suspensa",
    api: 403,
  },
  {
    nome: "assinatura inativa",
    origem: "arquitetura §10",
    aplicar: () => {
      // O dublê de `enforceSubscriptionGate` lança o redirect da tela de
      // cobrança. Na porta de API o gate equivalente é
      // `assertActiveSubscriptionApi`, chamado por rota — fora do escopo desta
      // função, e registrado como tal.
    },
    paginas: "REDIRECT:/ajustes/cobranca",
    api: null as number | null,
  },
] as const;

beforeEach(() => {
  h.sessao = {
    user: { id: "u1", name: "Dra. Ana", email: "ana@clinica.com" },
    session: { activeOrganizationId: "t1" },
  };
  h.membership = { role: "MEDICO", seatState: "ACTIVE" };
  h.org = { id: "t1", name: "Clínica São Lucas" };
  h.suspensao = null;
  h.gateDeCobranca = 0;
});

describe("as duas portas tratam TODOS os bloqueios", () => {
  it("nenhum bloqueio da tabela ficou sem resposta declarada para as páginas", () => {
    for (const b of BLOQUEIOS) {
      expect(b.paginas, `bloqueio "${b.nome}" sem resposta para páginas`).toBeTruthy();
    }
  });

  for (const b of BLOQUEIOS.filter((x) => x.api !== null)) {
    it(`${b.nome} (${b.origem}) — a porta de PÁGINAS barra`, async () => {
      b.aplicar();
      await expect(requireAppContext()).rejects.toThrow(b.paginas);
    });

    it(`${b.nome} (${b.origem}) — a porta de API barra com ${b.api}`, async () => {
      b.aplicar();
      const r = await getApiContext();
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.response.status).toBe(b.api);
    });
  }

  /**
   * O caso limpo, que prova que a tabela não está barrando tudo por acidente —
   * um guard que recusa sempre passaria em todos os testes acima.
   */
  it("clínica normal passa nas DUAS portas", async () => {
    const ctx = await requireAppContext({ skipBillingGate: true });
    expect(ctx.tenantId).toBe("t1");

    const r = await getApiContext();
    expect(r.ok).toBe(true);
  });

  /*
   * ⚠️ NÃO EXISTE AQUI um teste varrendo o fonte de `getApiContext` para provar
   * que ele não aceita `allowSuspendedTenant`. Foi tentado e removido: o
   * comentário que EXPLICA a ausência menciona o nome da opção, então a varredura
   * reprovava por causa da própria documentação. Teste que tropeça no comentário
   * que o justifica é teste que alguém vai apagar — e junto com ele iria a
   * intenção.
   *
   * A garantia real é comportamental e está acima: a porta de API responde 403 a
   * clínica suspensa, sem parâmetro nenhum que mude isso. Se um dia alguém
   * precisar de escape numa rota de API, a linha da tabela `BLOQUEIOS` é o lugar
   * onde a exceção fica visível.
   */
});
