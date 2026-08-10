import { existsSync, readdirSync, readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * ASSENTO INATIVO NO GUARD DO APP — `requireAppContext` (achado BAIXA-3 do gate
 * de segurança do sprint 4).
 *
 * ─────────────────────────────────────────────────────────────────────────
 * O QUE MUDOU, E POR QUE ESTE ARQUIVO EXISTE
 *
 * Quem perde o assento (downgrade de plano, Épico 21 §1.3.5) é mandado para
 * `/acesso-suspenso` na porta. Só que a D45 nomeia "removeram meu acesso" (os
 * bugs B3 e B11) como um dos motivos mais comuns de abrir chamado — e essa
 * pessoa era exatamente quem não conseguia abrir um. O canal de suporte existe
 * para quando algo deu errado; ficar de fora dele por ter dado errado é o
 * oposito do que ele serve.
 *
 * A saída é uma opção EXPLÍCITA (`allowInactiveSeat`), no espírito do
 * `skipBillingGate` que já existia. E é aqui que mora o risco: `requireAppContext`
 * é o caminho de auth de TODO o app. Uma opção nova nele vale o que valer a
 * garantia de que ninguém mais a use.
 *
 * Por isso este arquivo prova as duas metades, e a segunda é tão importante
 * quanto a primeira:
 *
 *   1. COMPORTAMENTO — com a opção passa, sem a opção redireciona, e nenhum
 *      outro gate do guard foi afrouxado junto.
 *   2. ALCANCE — a opção aparece em exatamente cinco arquivos do app. Um teste
 *      de comportamento não pega o dia em que alguém copia o `allowInactiveSeat`
 *      para /financeiro porque "estava dando redirect"; um teste de alcance pega.
 */

const h = vi.hoisted(() => ({
  sessao: null as { user: { id: string; name: string; email: string }; session: { activeOrganizationId: string | null } } | null,
  membership: null as { role: string; seatState: string } | null,
  org: null as { id: string; name: string } | null,
  /** Quantas vezes o gate de assinatura foi cobrado — os dois gates são independentes. */
  gateDeCobranca: 0,
}));

vi.mock("server-only", () => ({}));

/**
 * `redirect()` do Next LANÇA para interromper o render. O dublê preserva isso —
 * um mock que só devolvesse `undefined` deixaria o guard "redirecionar" e
 * continuar executando, e o teste passaria verde sobre um app que vaza.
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
    // Sprint 8: o guard passou a ler a suspensão da clínica na mesma rodada.
    // Sempre `null` aqui — este arquivo é sobre o ASSENTO, e o gate de suspensão
    // tem o teste dele em `app-context-suspensao.test.ts`.
    tenantSuspension: { findFirst: async () => null },
  },
}));

vi.mock("@/lib/tenant", () => ({ getSession: async () => h.sessao }));

vi.mock("@/lib/billing", () => ({
  enforceSubscriptionGate: async () => {
    h.gateDeCobranca += 1;
  },
}));

const { requireAppContext } = await import("@/lib/app-context");

/** Devolve o destino do redirect, ou `null` se o guard deixou passar. */
async function destinoDoRedirect(
  opcoes?: Parameters<typeof requireAppContext>[0],
): Promise<string | null> {
  try {
    await requireAppContext(opcoes);
    return null;
  } catch (erro) {
    const encontrado = /^REDIRECT:(.*)$/.exec((erro as Error).message);
    if (!encontrado) throw erro;
    return encontrado[1] ?? "";
  }
}

/** Estado feliz: sessão, clínica e vínculo. `seatState` é o que cada teste move. */
function semear(seatState: "ACTIVE" | "INACTIVE" = "ACTIVE") {
  h.sessao = {
    user: { id: "u_medico", name: "Dra. Ana", email: "ana@clinica.com.br" },
    session: { activeOrganizationId: "org_1" },
  };
  h.membership = { role: "MEDICO", seatState };
  h.org = { id: "org_1", name: "Clínica Aurora" };
  h.gateDeCobranca = 0;
}

beforeEach(() => semear());

/* ── O suporte passa; o resto do app, não ─────────────────────────────────── */

describe("requireAppContext — assento pausado", () => {
  it("assento ATIVO passa como sempre, e `seatInactive` é false", async () => {
    const ctx = await requireAppContext();
    expect(ctx.seatInactive).toBe(false);
    expect(ctx.memberRole).toBe("MEDICO");
  });

  /**
   * O CASO QUE NÃO PODE MUDAR. Uma rota qualquer do grupo `(app)` — que chama o
   * guard sem opção nenhuma — continua mandando o assento pausado para
   * /acesso-suspenso. É a metade "nada mais foi afrouxado" da mudança.
   */
  it("assento INATIVO sem a opção continua indo para /acesso-suspenso", async () => {
    h.membership = { role: "MEDICO", seatState: "INACTIVE" };
    expect(await destinoDoRedirect()).toBe("/acesso-suspenso");
  });

  /** Nem o `skipBillingGate` sozinho serve de atalho: as opções são separadas. */
  it("assento INATIVO com skipBillingGate (e só ele) também continua barrado", async () => {
    h.membership = { role: "MEDICO", seatState: "INACTIVE" };
    expect(await destinoDoRedirect({ skipBillingGate: true })).toBe("/acesso-suspenso");
  });

  it("assento INATIVO com allowInactiveSeat passa, e o contexto DIZ que está pausado", async () => {
    h.membership = { role: "ADMIN,MEDICO", seatState: "INACTIVE" };
    const ctx = await requireAppContext({ skipBillingGate: true, allowInactiveSeat: true });

    expect(ctx.seatInactive).toBe(true);
    expect(ctx.userId).toBe("u_medico");
    expect(ctx.tenantId).toBe("org_1");
    // O papel é preservado: assento é acesso, papel é autoria (Épico 21 §1.3.5).
    // Sem isto a D45 desmontaria — quem era ADMIN leria menos do que lia ontem.
    expect(ctx.memberRole).toBe("ADMIN,MEDICO");
  });

  /**
   * A opção destrava UM gate, não o guard. Sem sessão, sem clínica na sessão ou
   * sem vínculo, o suporte é tão barrado quanto qualquer outra tela — senão a
   * porta do suporte viraria a porta dos fundos.
   */
  it("allowInactiveSeat não substitui sessão, clínica nem vínculo", async () => {
    const opcoes = { skipBillingGate: true, allowInactiveSeat: true } as const;

    semear("INACTIVE");
    h.sessao = null;
    expect(await destinoDoRedirect(opcoes)).toBe("/login");

    semear("INACTIVE");
    h.sessao!.session.activeOrganizationId = null;
    expect(await destinoDoRedirect(opcoes)).toBe("/onboarding");

    semear("INACTIVE");
    h.membership = null;
    expect(await destinoDoRedirect(opcoes)).toBe("/onboarding");

    semear("INACTIVE");
    h.org = null;
    expect(await destinoDoRedirect(opcoes)).toBe("/onboarding");
  });

  /** Os dois gates são independentes: liberar assento não libera cobrança. */
  it("allowInactiveSeat sozinho NÃO pula o gate de assinatura", async () => {
    h.membership = { role: "MEDICO", seatState: "INACTIVE" };
    await requireAppContext({ allowInactiveSeat: true });
    expect(h.gateDeCobranca).toBe(1);

    h.gateDeCobranca = 0;
    await requireAppContext({ allowInactiveSeat: true, skipBillingGate: true });
    expect(h.gateDeCobranca).toBe(0);
  });
});

/* ── O alcance da opção é uma lista fechada ───────────────────────────────── */

/**
 * A GUARDA QUE IMPORTA A LONGO PRAZO.
 *
 * `allowInactiveSeat` é seguro enquanto for do suporte. O dia em que alguém
 * estiver depurando um redirect chato em /financeiro e colar a opção lá, nenhum
 * teste de comportamento acusa — a tela passa a funcionar, que é o que a pessoa
 * queria. Este teste acusa.
 *
 * Mesma ideia dos guards de script do projeto (`check-clinical-access.mjs`,
 * `check-admin-access.mjs`): a regra que não pode depender de alguém lembrar
 * vira allowlist executável.
 */
describe("alcance de allowInactiveSeat", () => {
  /**
   * A raiz do `apps/web`. Descoberta pelo cwd (que é a raiz do pacote quando o
   * turbo roda a tarefa) com o repositório como plano B — `import.meta.url` não
   * serve: no ambiente jsdom ele não é uma URL `file:`.
   */
  const raiz = [process.cwd(), `${process.cwd()}/apps/web`]
    .map((base) => base.replace(/\\/g, "/").replace(/\/$/, ""))
    .find((base) => existsSync(`${base}/lib/app-context.ts`));

  /** Só código de produção do app: `test/` fala da opção o tempo todo. */
  const PASTAS = ["app", "lib", "components"];

  const PERMITIDOS = [
    // Onde a opção é DEFINIDA e aplicada.
    "lib/app-context.ts",
    // As quatro portas do suporte.
    "lib/actions/support.ts",
    "lib/support-service.ts",
    // O layout do grupo (app): roda ANTES da página, então sem ele as quatro
    // portas acima nunca seriam alcançadas. Ele renderiza o quadro REDUZIDO
    // nesse caso, e cada página do grupo segue chamando o guard por conta.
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
        if (readFileSync(caminho, "utf8").includes("allowInactiveSeat")) {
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

  it("aparece em exatamente quatro arquivos — o guard, o suporte e o layout", () => {
    expect(arquivosComAOpcao()).toEqual([...PERMITIDOS].sort());
  });
});
