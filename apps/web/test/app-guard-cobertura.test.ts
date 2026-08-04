import { existsSync, readdirSync, readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * A METADE QUE FALTAVA DA MUDANÇA DE `allowInactiveSeat` (BAIXA-3).
 *
 * ─────────────────────────────────────────────────────────────────────────
 * O QUE MUDOU DE VERDADE, E POR QUE ISTO PRECISA EXISTIR
 *
 * `test/app-context-seat.test.ts` guarda o ALCANCE da opção nova: ela só pode
 * aparecer em quatro arquivos. Ótimo, e insuficiente — porque a mudança tem uma
 * segunda metade, e ela é a mais silenciosa das duas.
 *
 * ANTES, o `layout.tsx` do grupo `(app)` redirecionava o assento inativo. Isso
 * fazia dele um BACKSTOP: uma página nova que esquecesse `requireAppContext`
 * ainda assim ficava protegida, porque o layout roda antes. Errado por sorte,
 * mas protegido.
 *
 * DEPOIS, o layout deixa o assento inativo passar (de propósito, senão /suporte
 * seria inalcançável). O backstop sumiu. A partir de agora, uma página nova que
 * esqueça o guard fica REALMENTE aberta para quem teve o acesso removido — e o
 * esquecimento não dá erro, não dá tela quebrada, não dá nada: a página
 * simplesmente funciona para quem não deveria vê-la.
 *
 * Nenhum teste de comportamento pega isso, porque o defeito é uma AUSÊNCIA num
 * arquivo que ainda não foi escrito. Só um teste de estrutura pega. É o mesmo
 * raciocínio dos guards de script do projeto (`check-clinical-access.mjs`,
 * `check-admin-access.mjs`): regra que não pode depender de alguém lembrar vira
 * allowlist executável.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * E A PORTA PARALELA
 *
 * `requireAppContext` é o guard de páginas e server actions. As rotas de API têm
 * `getApiContext`, que é outra função e já barrava o assento inativo desde o
 * Épico 21 §1.3.5 — mas essa garantia também não tinha teste, e agora ela é a
 * única barreira de um caminho inteiro. A segunda metade deste arquivo a
 * segura.
 */

/* ══ Parte 1 — toda página de (app) chama o guard ═════════════════════════ */

describe("cobertura do guard nas páginas de (app)", () => {
  const raiz = [process.cwd(), `${process.cwd()}/apps/web`]
    .map((base) => base.replace(/\\/g, "/").replace(/\/$/, ""))
    .find((base) => existsSync(`${base}/lib/app-context.ts`));

  /**
   * As ÚNICAS páginas que podem não chamar o guard diretamente: as duas do
   * suporte, cuja porta de dados já o chama com `allowInactiveSeat` — que é
   * justamente o ponto da BAIXA-3. Cada exceção declara QUEM a protege, e o
   * teste seguinte confere que esse alguém existe e chama o guard.
   */
  const EXCECOES: Record<string, { protegidaPor: string; funcao: string }> = {
    "suporte/page.tsx": {
      protegidaPor: "lib/actions/support.ts",
      funcao: "listSupportTickets",
    },
    "suporte/[ticketId]/page.tsx": {
      protegidaPor: "lib/support-service.ts",
      funcao: "getSupportThread",
    },
  };

  function paginas(): string[] {
    const achadas: string[] = [];
    const percorrer = (dir: string, prefixo: string) => {
      for (const item of readdirSync(dir, { withFileTypes: true })) {
        const caminho = `${dir}/${item.name}`;
        const relativo = prefixo ? `${prefixo}/${item.name}` : item.name;
        if (item.isDirectory()) {
          percorrer(caminho, relativo);
          continue;
        }
        if (item.name === "page.tsx") achadas.push(relativo);
      }
    };
    percorrer(`${raiz}/app/(app)`, "");
    return achadas.sort();
  }

  /**
   * A CHAMADA, não a menção. `grep requireAppContext` casa com o comentário que
   * explica por que a página NÃO o chama — e um teste que passa por causa de um
   * comentário é pior do que não ter teste.
   */
  function chamaOGuard(caminhoRelativo: string): boolean {
    const fonte = readFileSync(`${raiz}/app/(app)/${caminhoRelativo}`, "utf8");
    return /(?:await|=)\s*requireAppContext\s*\(/.test(fonte);
  }

  it("a varredura encontrou as páginas (senão o teste passaria vazio)", () => {
    expect(raiz).toBeDefined();
    expect(paginas().length).toBeGreaterThan(15);
  });

  it("toda página chama requireAppContext, salvo as exceções declaradas", () => {
    const semGuard = paginas().filter((p) => !chamaOGuard(p));
    expect(semGuard.sort()).toEqual(Object.keys(EXCECOES).sort());
  });

  /**
   * A exceção só vale enquanto a porta que a protege existir E chamar o guard.
   * O dia em que `getSupportThread` deixar de chamá-lo, a página do chamado fica
   * sem gate nenhum — e é uma página que renderiza conversa de outra pessoa.
   */
  it("cada exceção é de fato protegida pela porta que ela declara", () => {
    for (const [pagina, { protegidaPor, funcao }] of Object.entries(EXCECOES)) {
      const fontePagina = readFileSync(`${raiz}/app/(app)/${pagina}`, "utf8");
      expect(fontePagina).toContain(funcao);

      const fonteGuardia = readFileSync(`${raiz}/${protegidaPor}`, "utf8");
      expect(fonteGuardia).toMatch(/(?:await|=)\s*requireAppContext\s*\(/);
      expect(fonteGuardia).toContain(`export async function ${funcao}`);
    }
  });

  /**
   * O layout NÃO é mais backstop, e isso precisa estar escrito onde alguém
   * olharia: se ele voltasse a redirecionar, /suporte ficaria inalcançável para
   * quem perdeu o acesso — desfazendo a BAIXA-3 sem que nenhum outro teste
   * notasse, porque tudo o mais continuaria funcionando.
   */
  it("o layout deixa o assento inativo passar (senão /suporte fica inalcançável)", () => {
    const layout = readFileSync(`${raiz}/app/(app)/layout.tsx`, "utf8");
    expect(layout).toMatch(/requireAppContext\(\s*\{[^}]*allowInactiveSeat:\s*true/s);
  });
});

/* ══ Parte 2 — a porta paralela: rotas de API ═════════════════════════════ */

const h = vi.hoisted(() => ({
  sessao: null as
    | null
    | { user: { id: string }; session: { activeOrganizationId: string | null } },
  membership: null as null | { role: string; seatState: string },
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
    organization: { findUnique: async () => ({ id: "org_1", name: "Clínica Aurora" }) },
  },
}));
vi.mock("@/lib/tenant", () => ({ getSession: async () => h.sessao }));
vi.mock("@/lib/billing", () => ({ enforceSubscriptionGate: async () => {} }));

const { getApiContext } = await import("@/lib/app-context");

beforeEach(() => {
  h.sessao = { user: { id: "u_medico" }, session: { activeOrganizationId: "org_1" } };
  h.membership = { role: "MEDICO", seatState: "ACTIVE" };
});

describe("getApiContext — o assento inativo não entra pela porta de API", () => {
  it("assento ATIVO passa e devolve o papel cru para o can()", async () => {
    const r = await getApiContext();
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.ctx).toEqual({ userId: "u_medico", tenantId: "org_1", memberRole: "MEDICO" });
  });

  /**
   * `allowInactiveSeat` é uma opção de `requireAppContext` e NÃO existe aqui —
   * de propósito. Rota de API não é o canal de suporte: um médico desativado num
   * downgrade cunhava token do Deepgram na conta paga da clínica (Épico 21
   * §1.3.5). Este teste é o que impede a opção de "vazar" para cá no dia em que
   * alguém quiser simetria entre as duas portas.
   */
  it("assento INATIVO recebe 403, sem contexto nenhum", async () => {
    h.membership = { role: "MEDICO", seatState: "INACTIVE" };

    const r = await getApiContext();
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.response.status).toBe(403);
    await expect(r.response.json()).resolves.toEqual({ error: "forbidden" });
  });

  it("assento INATIVO de papel ADMIN também é 403 (papel não compra assento)", async () => {
    h.membership = { role: "ADMIN,MEDICO", seatState: "INACTIVE" };

    const r = await getApiContext();
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.response.status).toBe(403);
  });

  it("sem sessão, sem clínica ativa ou sem vínculo: 401/403, nunca contexto", async () => {
    h.sessao = null;
    expect((await getApiContext()) as { ok: false; response: Response }).toMatchObject({
      ok: false,
    });

    h.sessao = { user: { id: "u_medico" }, session: { activeOrganizationId: null } };
    const semClinica = await getApiContext();
    expect(semClinica.ok).toBe(false);
    if (!semClinica.ok) expect(semClinica.response.status).toBe(401);

    h.sessao = { user: { id: "u_medico" }, session: { activeOrganizationId: "org_1" } };
    h.membership = null;
    const semVinculo = await getApiContext();
    expect(semVinculo.ok).toBe(false);
    if (!semVinculo.ok) expect(semVinculo.response.status).toBe(403);
  });
});
