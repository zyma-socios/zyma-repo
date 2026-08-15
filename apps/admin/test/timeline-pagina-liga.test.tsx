import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * ✅ TRAVA — A PÁGINA LIGA A AÇÃO NA ABA (Sprint 10, 10.2 · 10.3).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * O FIO QUE NINGUÉM SEGURAVA
 *
 * `readClientTimeline` tem 35 testes. `getClientTimeline` ganhou 14. `Timeline`
 * ganhou 15. E ainda assim a rerodada do gate (14/08/2026) trocou, em
 * `page.tsx`,
 *
 *     timeline={timeline.ok ? timeline.data : null}   →   timeline={null}
 *
 * e a suíte inteira continuou verde: a aba passava a mostrar *"Não foi possível
 * carregar o histórico desta clínica"* para todo mundo, sempre, e nada
 * reprovava. É a mesma classe do B141 — as duas pontas escritas, testadas e
 * corretas, e a LIGAÇÃO entre elas sem dono.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * POR QUE O TESTE INSPECIONA O ELEMENTO EM VEZ DE RENDERIZAR A FICHA
 *
 * A página é um Server Component `async`: ela devolve JSX depois de resolver
 * quatro leituras. Renderizar a ficha inteira exigiria montar um
 * `ClientDetailData` completo — dezenas de campos que nada têm a ver com o
 * sprint 10, e que passariam a quebrar este arquivo a cada mudança de outra
 * aba. Chamar a função e olhar as PROPS que ela compôs responde exatamente a
 * pergunta que a mutação faz: *o resultado da ação chega à aba?*
 */

const h = vi.hoisted(() => ({
  timeline: {
    ok: true,
    data: { eventos: [{ id: "assinatura:e1" }], temMais: true, proximoCursor: null },
  } as { ok: boolean; data?: unknown; code?: string; error?: string },
  cursorRecebido: undefined as unknown,
  detalhe: { ok: true, data: { tenantId: "org_abc123" } } as {
    ok: boolean;
    data?: unknown;
    code?: string;
    error?: string;
  },
  /** Sprint 14 — o histórico de cobrança percorre o mesmo fio. */
  cobrancas: {
    ok: true,
    data: { grupos: [], duplicatas: [], total: 0, truncado: false, registroDesde: null },
  } as { ok: boolean; data?: unknown; code?: string; error?: string },
}));

vi.mock("server-only", () => ({}));

vi.mock("@/lib/actions/clients", () => ({
  getClientDetail: async () => h.detalhe,
  getEstimatedApiCost: async () => ({ ok: true, data: null }),
  getClientTimeline: async (_tenantId: unknown, ate: unknown) => {
    h.cursorRecebido = ate;
    return h.timeline;
  },
  getTenantCharges: async () => h.cobrancas,
}));

/*
 * Os componentes viram marcadores inertes: este arquivo mede a COMPOSIÇÃO da
 * página, não o que cada peça desenha — isso é dos outros arquivos de timeline.
 */
vi.mock("@/app/(admin)/clientes/[tenantId]/_components/client-detail", () => ({
  ClientDetail: () => null,
}));
vi.mock("@/app/(admin)/_components/page-header", () => ({ PageHeader: () => null }));
vi.mock("@/app/(admin)/clientes/_components/retry-button", () => ({ RetryButton: () => null }));

const Pagina = (await import("@/app/(admin)/clientes/[tenantId]/page")).default;

const TENANT = "org_abc123";

/** Chama a página como o Next a chamaria, com os dois `Promise` de entrada. */
const abrir = (qs: Record<string, string | string[] | undefined> = {}) =>
  Pagina({ params: Promise.resolve({ tenantId: TENANT }), searchParams: Promise.resolve(qs) });

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const props = (el: any) => el.props as Record<string, unknown>;

beforeEach(() => {
  h.cursorRecebido = undefined;
  h.timeline = {
    ok: true,
    data: { eventos: [{ id: "assinatura:e1" }], temMais: true, proximoCursor: null },
  };
  h.detalhe = { ok: true, data: { tenantId: TENANT } };
  h.cobrancas = {
    ok: true,
    data: { grupos: [], duplicatas: [], total: 0, truncado: false, registroDesde: null },
  };
});

describe("a página entrega à ficha o que a ação leu", () => {
  /**
   * ☠️ Mata a mutação `timeline={null}`.
   *
   * Sem esta trava, a aba inteira podia ser desligada com uma palavra, e o
   * único sinal seria uma frase de erro que nenhum teste lia.
   */
  it("a linha do tempo lida chega à aba", async () => {
    const el = await abrir();

    expect(props(el).timeline).toBe(h.timeline.data);
  });

  /**
   * O outro lado da mesma linha, e ele é decisão de desenho: a aba falha
   * SOZINHA. Se a leitura do histórico derrubasse a ficha, um erro numa aba
   * secundária esconderia assinatura, capacidades e custos — que respondem
   * perguntas que não dependem dela.
   */
  it("histórico com erro não derruba a ficha: a aba recebe `null` e o resto vive", async () => {
    h.timeline = { ok: false, code: "internal", error: "Não foi possível carregar o histórico." };

    const el = await abrir();

    expect(props(el).timeline).toBeNull();
    expect(props(el).data).toBe(h.detalhe.data);
  });

  /**
   * O `ate=` é o cursor da paginação. A página é quem o tira da URL — se ela
   * parar de repassar, a paginação morre com a suíte da action verde, porque a
   * action nunca é chamada com cursor.
   */
  it("o `ate=` da URL é repassado à ação", async () => {
    await abrir({ ate: "2026-08-12T13:30:00.000Z|assinatura:e1" });

    expect(h.cursorRecebido).toBe("2026-08-12T13:30:00.000Z|assinatura:e1");
  });

  /**
   * `?ate=a&ate=b` chega como array. Sem o `typeof === "string"`, um array
   * viraria cursor e a action receberia lixo — a disciplina dos parâmetros de
   * lista, aplicada aqui.
   */
  it("`ate` repetido na URL não vira cursor", async () => {
    await abrir({ ate: ["um", "dois"] });

    expect(h.cursorRecebido).toBeUndefined();
  });

  /**
   * `temPaginaAnterior` sai do cursor, e é ele que decide se o estado vazio
   * oferece caminho de volta (B100) e se o aviso de início aparece. A ficha
   * precisa receber o cursor CRU para derivar isso.
   */
  it("a ficha recebe o cursor, que é o que distingue a primeira página das outras", async () => {
    const semCursor = await abrir();
    expect(props(semCursor).timelineCursor).toBeNull();

    const comCursor = await abrir({ ate: "2026-08-12T13:30:00.000Z|assinatura:e1" });
    expect(props(comCursor).timelineCursor).toBe("2026-08-12T13:30:00.000Z|assinatura:e1");
  });

  /**
   * ☠️ Mata a mutação `cobrancas={null}` (Sprint 14).
   *
   * Exatamente o mesmo fio da linha do tempo, e escrito no mesmo dia em que o
   * segundo consumidor nasceu — porque a lição do B320/B329 é que o fio novo é
   * o que fica sem dono. Com `cobrancas={null}`, o bloco inteiro passaria a
   * dizer "não foi possível carregar" para todo mundo, sempre, e o alerta de
   * duplicata nunca apareceria: o sprint estaria apagado da tela com a suíte
   * verde.
   */
  it("o histórico de cobrança lido chega à ficha", async () => {
    const el = await abrir();

    expect(props(el).cobrancas).toBe(h.cobrancas.data);
  });

  it("cobrança com erro não derruba a ficha: a ficha recebe `null` e o resto vive", async () => {
    h.cobrancas = { ok: false, code: "internal", error: "falhou" };

    const el = await abrir();

    expect(props(el).cobrancas).toBeNull();
    expect(props(el).data).toBe(h.detalhe.data);
  });
});
