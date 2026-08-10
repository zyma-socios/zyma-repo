import { existsSync, readdirSync, readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * CLÍNICA SUSPENSA NO GUARD DO APP — `requireAppContext` (Sprint 8, D61–D66).
 *
 * ─────────────────────────────────────────────────────────────────────────
 * POR QUE ESTE ARQUIVO EXISTE, E POR QUE ELE É CITADO NA PRÓPRIA DECISÃO
 *
 * A D65 manda que a clínica suspensa CONTINUE podendo exportar o acervo, e
 * explica o porquê: reter registro médico por bloqueio comercial é risco
 * jurídico maior que o problema que a suspensão resolve — o prontuário é do
 * paciente, e a clínica tem dever de guarda por 20 anos (CFM 1.821/2007).
 *
 * A implementação disso é uma PORTA QUE FICA ABERTA ENQUANTO TODAS AS OUTRAS
 * FECHAM. E porta assim morre sozinha: a próxima pessoa que acrescentar um gate
 * vai fechá-la por simetria, sem má intenção e sem perceber o que quebrou —
 * porque nada no código grita. Este teste é o grito.
 *
 * Ele prova as duas metades, e a segunda é tão importante quanto a primeira:
 *
 *   1. COMPORTAMENTO — clínica suspensa é barrada; com a exceção passa; e a
 *      suspensão vence a checagem de assento, que é a ordem que faz a mensagem
 *      certa aparecer.
 *   2. ALCANCE — a exceção aparece em exatamente os arquivos previstos. Um teste
 *      de comportamento não pega o dia em que alguém copia `allowSuspendedTenant`
 *      para /agenda porque "estava dando redirect"; um teste de alcance pega.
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

/**
 * `redirect()` do Next LANÇA para interromper o render. O dublê preserva isso —
 * um mock que devolvesse `undefined` deixaria o guard "redirecionar" e continuar
 * executando, e o teste passaria verde sobre um app que vaza.
 */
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
  },
}));

const { requireAppContext } = await import("@/lib/app-context");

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

describe("requireAppContext — clínica suspensa", () => {
  it("clínica SEM suspensão passa como sempre", async () => {
    const ctx = await requireAppContext();
    expect(ctx.tenantId).toBe("t1");
  });

  it("clínica SUSPENSA é barrada, e o destino NÃO é a tela de assento", async () => {
    h.suspensao = { id: "s1" };
    await expect(requireAppContext()).rejects.toThrow("REDIRECT:/clinica-suspensa");
  });

  it("com `allowSuspendedTenant` a clínica suspensa PASSA — é o export e o chamado", async () => {
    h.suspensao = { id: "s1" };
    const ctx = await requireAppContext({
      skipBillingGate: true,
      allowSuspendedTenant: true,
    });
    expect(ctx.tenantId).toBe("t1");
  });

  /**
   * A ordem importa e não é detalhe de implementação.
   *
   * Um médico com assento inativo NUMA clínica suspensa precisa ler "a clínica
   * está suspensa, fale com a Zyma" — e não "a sua gestão te desativou, fale
   * com ela", que o mandaria cobrar de quem não pode resolver.
   */
  it("suspensão VENCE assento inativo — a mensagem certa é a da clínica", async () => {
    h.suspensao = { id: "s1" };
    h.membership = { role: "MEDICO", seatState: "INACTIVE" };
    await expect(requireAppContext()).rejects.toThrow("REDIRECT:/clinica-suspensa");
  });

  it("sem suspensão, assento inativo continua indo para /acesso-suspenso", async () => {
    h.membership = { role: "MEDICO", seatState: "INACTIVE" };
    await expect(requireAppContext()).rejects.toThrow("REDIRECT:/acesso-suspenso");
  });

  /**
   * `allowSuspendedTenant` libera SÓ a suspensão. Se ele passasse a valer como
   * um "deixa entrar" genérico, a exceção do export viraria um buraco no gate
   * de assento sem ninguém pedir.
   */
  it("`allowSuspendedTenant` NÃO afrouxa o gate de assento", async () => {
    h.membership = { role: "MEDICO", seatState: "INACTIVE" };
    await expect(
      requireAppContext({ allowSuspendedTenant: true }),
    ).rejects.toThrow("REDIRECT:/acesso-suspenso");
  });

  it("`allowSuspendedTenant` NÃO afrouxa o gate de cobrança", async () => {
    h.suspensao = { id: "s1" };
    await requireAppContext({ allowSuspendedTenant: true });
    expect(h.gateDeCobranca).toBe(1);
  });
});

describe("alcance de allowSuspendedTenant", () => {
  const raiz = [process.cwd(), `${process.cwd()}/apps/web`]
    .map((base) => base.replace(/\\/g, "/").replace(/\/$/, ""))
    .find((base) => existsSync(`${base}/lib/app-context.ts`));

  /** Só código de produção do app: `test/` fala da opção o tempo todo. */
  const PASTAS = ["app", "lib", "components"];

  const PERMITIDOS = [
    // Onde a opção é DEFINIDA e aplicada.
    "lib/app-context.ts",
    // A EXPORTAÇÃO DO ACERVO — a razão de a D65 existir. São DOIS arquivos, e
    // o segundo custou o B87: ter a exceção nas actions não adianta se a PÁGINA
    // que as renderiza redireciona antes de elas serem chamadas.
    "lib/actions/clinical-export.ts",
    "app/(app)/ajustes/cobranca/page.tsx",
    // As portas do suporte: é como a clínica contesta uma suspensão errada.
    "lib/actions/support.ts",
    "lib/support-service.ts",
    // O layout do grupo (app): roda ANTES da página, então sem ele as portas
    // acima nunca seriam alcançadas.
    "app/(app)/layout.tsx",
  ];

  function arquivosComAOpcao(): string[] {
    const achados: string[] = [];
    const percorrer = (dir: string, prefixo: string) => {
      for (const item of readdirSync(dir, { withFileTypes: true })) {
        const caminho = `${dir}/${item.name}`;
        const relativo = prefixo ? `${prefixo}/${item.name}` : item.name;
        if (item.isDirectory()) {
          if (item.name === "node_modules" || item.name === ".next") continue;
          percorrer(caminho, relativo);
          continue;
        }
        if (!/\.(ts|tsx)$/.test(item.name)) continue;
        if (item.name.includes(".test.")) continue;
        if (readFileSync(caminho, "utf8").includes("allowSuspendedTenant")) {
          achados.push(relativo);
        }
      }
    };
    for (const pasta of PASTAS) percorrer(`${raiz}/${pasta}`, pasta);
    return achados.sort();
  }

  it("a varredura encontrou o código do app (senão o teste passaria vazio)", () => {
    expect(raiz).toBeDefined();
  });

  it("aparece em exatamente seis arquivos — guard, export (action E página), suporte e layout", () => {
    expect(arquivosComAOpcao()).toEqual([...PERMITIDOS].sort());
  });

  /**
   * O teste que a D65 pede nominalmente: se alguém tirar a exceção da
   * exportação, ISTO reprova — com o nome do arquivo na mensagem.
   */
  it("a EXPORTAÇÃO está na lista, e sair dela reprova (D65)", () => {
    expect(arquivosComAOpcao()).toContain("lib/actions/clinical-export.ts");
  });
});
