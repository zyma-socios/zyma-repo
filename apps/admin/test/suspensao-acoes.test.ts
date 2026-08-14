import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  SUSPENSION_REASON_EMAIL_LABEL,
  SUSPENSION_REASON_LABEL,
  SuspensionReasonSchema,
} from "@repo/contracts";

/**
 * AS SERVER ACTIONS DA SUSPENSÃO (Sprint 8, feature 8.3 — D61 a D66).
 * GATE `testar-sistema:features`.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * POR QUE ESTE ARQUIVO PRECISOU EXISTIR
 *
 * O sprint 8 entrou com o gate `testar-sistema:features` e SEM um único teste
 * sobre `lib/actions/suspension.ts`. O que existia cobria as pontas: o guard do
 * `apps/web` (`app-context-suspensao.test.ts`) e o schema em
 * `@repo/contracts`. O MIOLO — a ordem entre os dois sistemas — não tinha nada.
 *
 * E a ordem é o sprint inteiro. Ela é uma linha de código em cada sentido, o
 * instinto empurra para o lado errado ("escreve local, depois integra"), e o
 * custo de inverter é o desfecho que a D61 existe para impedir: clínica SEM
 * acesso e SENDO cobrada. Um comentário de 40 linhas pede para não inverter;
 * este arquivo REPROVA quem inverter.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * O DUBLÊ, E ONDE ELE FICA
 *
 * O pacote `stripe` INTEIRO é dublado — na fronteira do PACOTE, não na de
 * `lib/stripe-admin.ts`, pelo mesmo motivo de `cupons-acoes.test.ts`. Assim
 * `pausarCobrancaDaAssinatura` roda de verdade, e as duas decisões de DINHEIRO
 * do sprint ficam sob teste em vez de sob comentário:
 *
 *   • `behavior: "void"` ao pausar — `keep_as_draft` mandaria a fatura do mês
 *     sem acesso na reativação, que é a D61 adiada;
 *   • `pause_collection: ""` ao retomar — `null` seria "não mexa neste campo",
 *     e a reativação passaria sem erro e SEM EFEITO.
 *
 * O banco não é tocado: `lib/business-data-access` é dublado no limite do
 * módulo (a transação e o índice parcial são exercitados em
 * `suspensao-banco.test.ts`).
 *
 * `h.ordem` é o coração do arquivo: um log ÚNICO onde Stripe e banco escrevem
 * na sequência em que foram chamados. Sem ele, "Stripe primeiro" seria uma
 * afirmação do nome do teste.
 *
 * O rate-limit é o MÓDULO REAL, com estado em memória entre testes — daí o
 * `adminUserId` novo a cada `it`.
 */

/* ── Estado do dublê ──────────────────────────────────────────────────────── */

interface ChamadaStripe {
  metodo: string;
  args: unknown[];
}

/**
 * As classes de erro de negócio moram aqui porque o `instanceof` da action
 * compara com o que o MÓDULO exporta — e o módulo, neste arquivo, é o dublê.
 * Definir as classes fora do `vi.hoisted` faria cada `throw` do teste ser uma
 * classe diferente da que a action testa, e todo P2002 cairia no ramo de 500.
 */
const h = vi.hoisted(() => {
  class SuspensionTenantNotFoundError extends Error {
    constructor(readonly tenantId: string) {
      super(`Clínica não encontrada: ${tenantId}`);
      this.name = "SuspensionTenantNotFoundError";
    }
  }
  class TenantAlreadySuspendedError extends Error {
    constructor(readonly tenantId: string) {
      super(`Clínica já está suspensa: ${tenantId}`);
      this.name = "TenantAlreadySuspendedError";
    }
  }
  class TenantNotSuspendedError extends Error {
    constructor(readonly tenantId: string) {
      super(`Clínica não está suspensa: ${tenantId}`);
      this.name = "TenantNotSuspendedError";
    }
  }

  return {
    Erros: {
      SuspensionTenantNotFoundError,
      TenantAlreadySuspendedError,
      TenantNotSuspendedError,
    },
    /** TUDO que aconteceu, na ordem — Stripe E banco no MESMO log. */
    ordem: [] as string[],
    chamadas: [] as ChamadaStripe[],
    handlers: new Map<string, (args: unknown[]) => Promise<unknown>>(),
    /**
     * Estado da pausa no Stripe, como o Stripe o guardaria.
     *
     * Existe porque o conserto do B78 fez a action LER o estado de volta
     * (`subscriptions.retrieve`) em vez de concluir "pausada" da ausência de
     * exceção. Um dublê sem estado devolveria sempre "pausado" e mediria um
     * mundo em que a verificação não pode falhar.
     */
    pausaNoStripe: null as { behavior: string } | null,
    auditoria: [] as { adminUserId: string; action: string; metadata?: unknown }[],
    emails: [] as { to: string; subject: string; text: string }[],
    sentry: [] as { mensagem: string; campos?: Record<string, unknown>; erro?: unknown }[],
    falhaDeEmail: null as Error | null,

    /* Programação do banco dublado */
    alvo: {
      existe: true,
      stripeSubId: "sub_1" as string | null,
      stripeCustomerId: "cus_1" as string | null,
    },
    /**
     * Qual assinatura a suspensão ABERTA registrou — a que a reativação retoma.
     *
     * Separado de `alvo.stripeSubId` de propósito: o B85 era exatamente os dois
     * divergirem (o Stripe troca ou zera a nossa cópia durante uma suspensão
     * longa) e a reativação seguir a cópia viva em vez da linha.
     */
    stripeSubIdPausado: "sub_1" as string | null,
    erroDeLeitura: null as Error | null,
    erroAoSuspender: null as Error | null,
    erroAoReativar: null as Error | null,
    suspendTenantArgs: [] as Record<string, unknown>[],
    reactivateTenantArgs: [] as Record<string, unknown>[],
    admins: [{ id: "adm_2", nome: "Bruno", email: "bruno@zyma.app" }],
    avisoDaClinica: {
      emails: ["gestor@clinica.test"],
      clinicName: "Clínica São Lucas" as string | null,
    },

    adminUserId: "adm_0",
  };
});

vi.mock("server-only", () => ({}));

vi.mock("@/lib/env", () => ({
  getAdminEnv: () => ({ STRIPE_ADMIN_RESTRICTED_KEY: "sk_test_chave_falsa_do_teste" }),
}));

vi.mock("@/lib/admin-context", () => ({
  requireAdminContext: async () => ({
    adminUserId: h.adminUserId,
    adminUser: {
      id: h.adminUserId,
      email: "ana@zyma.app",
      name: "Ana Operação",
      twoFactorEnabled: true,
    },
  }),
}));

vi.mock("@/lib/admin-audit", () => ({
  recordAdminAudit: async (linha: { adminUserId: string; action: string; metadata?: unknown }) => {
    h.ordem.push(`audit:${linha.action}`);
    h.auditoria.push(linha);
  },
}));

vi.mock("@/lib/email", () => ({
  sendEmail: async (m: { to: string; subject: string; text: string }) => {
    if (h.falhaDeEmail) throw h.falhaDeEmail;
    h.ordem.push(`email:${m.to}`);
    h.emails.push(m);
  },
}));

vi.mock("@/lib/observability", () => ({
  capturarFalha: async (mensagem: string, erro: unknown, campos?: Record<string, unknown>) => {
    // O ERRO entra também: é onde mora a mensagem que o operador vai ler, e há
    // teste que a lê (a permissão nomeada do B80).
    h.sentry.push({ mensagem, campos, erro });
  },
  log: { suporte: { error: () => {}, info: () => {} } },
}));

vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

vi.mock("@/lib/business-data-access", () => ({
  ...h.Erros,
  readSubscriptionForSuspension: async (tenantId: string) => {
    h.ordem.push("db:readSubscription");
    if (h.erroDeLeitura) throw h.erroDeLeitura;
    void tenantId;
    return { ...h.alvo };
  },
  suspendTenant: async (input: Record<string, unknown>) => {
    h.ordem.push("db:suspendTenant");
    h.suspendTenantArgs.push(input);
    if (h.erroAoSuspender) throw h.erroAoSuspender;
    return { suspensionId: "susp_1", suspendedAt: new Date("2026-08-10T12:00:00.000Z") };
  },
  reactivateTenant: async (input: Record<string, unknown>) => {
    h.ordem.push("db:reactivateTenant");
    h.reactivateTenantArgs.push(input);
    if (h.erroAoReativar) throw h.erroAoReativar;
    /*
     * ⚠️ `stripeSubIdPausado` sai da LINHA de suspensão que está sendo fechada,
     * não de uma releitura da `Subscription` (B85). É por isso que a reativação
     * NÃO chama `readSubscriptionForSuspension` — se voltar a chamar, os testes
     * de ordem abaixo reprovam.
     */
    return {
      reactivatedAt: new Date("2026-08-11T12:00:00.000Z"),
      stripeSubIdPausado: h.stripeSubIdPausado,
    };
  },
  readAdminUsersParaAviso: async (exceptAdminId: string) =>
    h.admins.filter((a) => a.id !== exceptAdminId),
  resolverAvisoDaClinica: async () => ({ ...h.avisoDaClinica }),
}));

/**
 * O SDK do Stripe, dublado na fronteira do PACOTE. `lib/stripe-admin.ts` roda de
 * verdade: `pause_collection`, `idempotencyKey`, `maxNetworkRetries: 0` e a
 * classificação de erro por `code`/`rawType` são todas DE LÁ.
 */
vi.mock("stripe", () => {
  function espiao(metodo: string) {
    return async (...args: unknown[]) => {
      h.ordem.push(`stripe:${metodo}`);
      h.chamadas.push({ metodo, args });
      const fn = h.handlers.get(metodo);
      if (!fn) throw new Error(`[teste] chamada não programada ao Stripe: ${metodo}`);
      return fn(args);
    };
  }
  class FakeStripe {
    subscriptions = {
      update: espiao("subscriptions.update"),
      /*
       * `retrieve` entrou com o conserto do B78: a action deixou de concluir
       * "pausada" da ausência de exceção e passou a LER o estado de volta, porque
       * o Stripe repete a resposta de uma `idempotencyKey` já usada SEM executar.
       * O dublê precisa modelar isso — sem `retrieve` aqui, o teste mediria um
       * mundo em que o conserto não existe.
       */
      retrieve: espiao("subscriptions.retrieve"),
      /*
       * `list` entrou com o conserto do B82. O 404 no NOSSO id tem duas causas
       * opostas — assinatura cancelada (não há o que pausar) ou id defasado com
       * assinatura ATIVA que o 404 não menciona — e a action passou a perguntar
       * pelo CLIENTE para distinguir. Sem `list` aqui, o teste do 404 mediria o
       * mundo em que a inferência errada continua de pé.
       */
      list: espiao("subscriptions.list"),
      // Oferecidos SÓ para poder serem reprovados: suspender nunca cancela nem
      // apaga assinatura, e a única forma de testar uma ausência é ter o método.
      cancel: espiao("subscriptions.cancel"),
      del: espiao("subscriptions.del"),
    };
  }
  return { default: FakeStripe };
});

const { suspendTenantAction, reactivateTenantAction } = await import("@/lib/actions/suspension");

/* ── Fábricas ─────────────────────────────────────────────────────────────── */

/** Mensagem crua do SDK, em inglês, que NÃO pode vazar para a tela. */
const MENSAGEM_CRUA_DA_API = "No such subscription: 'sub_1'";

function erroStripe(over: {
  rawType?: string;
  type?: string;
  code?: string;
  statusCode?: number;
  message?: string;
}): Error {
  const e = new Error(over.message ?? MENSAGEM_CRUA_DA_API);
  Object.assign(e, over);
  return e;
}

/*
 * ⚠️ O CARIMBO É RELATIVO A AGORA, e não uma data fixa (B78, segunda metade).
 *
 * `criadoEm` passou a ter janela de validade de 10 minutos: carimbo velho só
 * chega à action por replay de payload ou aba parada desde ontem, e nos dois
 * casos a decisão é velha. Uma constante fixa como "2026-08-10T11:59:00.000Z"
 * fazia a suíte inteira reprovar com `validation` assim que o relógio passou —
 * teste que depende da data em que roda é teste que expira.
 */
const CARIMBO = new Date().toISOString();

/**
 * As chaves de idempotência das ESCRITAS, na ordem.
 *
 * Filtra por método de propósito: desde o B78 a action também chama
 * `subscriptions.retrieve` para conferir o estado, e `retrieve` não recebe
 * options — ler `args[2]` dele estoura. Um `map` sobre todas as chamadas
 * misturava leitura com escrita e quebrava por motivo que não era o do teste.
 */
function chavesDeIdempotencia(): string[] {
  return h.chamadas
    .filter((c) => c.metodo === "subscriptions.update")
    .map((c) => (c.args[2] as { idempotencyKey: string }).idempotencyKey);
}

const suspender = (over: Record<string, unknown> = {}) => ({
  tenantId: "t1",
  reason: "INADIMPLENCIA",
  criadoEm: CARIMBO,
  ...over,
});

const reativar = (over: Record<string, unknown> = {}) => ({
  tenantId: "t1",
  criadoEm: CARIMBO,
  ...over,
});

/** Só as linhas do Stripe e do banco — descarta e-mail e auditoria. */
const trilhaDeSistemas = () => h.ordem.filter((l) => l.startsWith("stripe:") || l.startsWith("db:"));

let seq = 0;

beforeEach(() => {
  seq += 1;
  h.adminUserId = `adm_${seq}`;
  h.ordem = [];
  h.chamadas = [];
  h.auditoria = [];
  h.emails = [];
  h.sentry = [];
  h.falhaDeEmail = null;
  h.alvo = { existe: true, stripeSubId: "sub_1", stripeCustomerId: "cus_1" };
  h.stripeSubIdPausado = "sub_1";
  h.erroDeLeitura = null;
  h.erroAoSuspender = null;
  h.erroAoReativar = null;
  h.suspendTenantArgs = [];
  h.reactivateTenantArgs = [];
  h.admins = [{ id: "adm_2", nome: "Bruno", email: "bruno@zyma.app" }];
  h.avisoDaClinica = { emails: ["gestor@clinica.test"], clinicName: "Clínica São Lucas" };
  h.handlers = new Map();
  /*
   * ⚠️ O DUBLÊ PASSOU A TER ESTADO, e isso é o conserto do B78 refletido aqui.
   *
   * A action deixou de concluir "pausada" da ausência de exceção: ela LÊ o estado
   * de volta com `subscriptions.retrieve`, porque o Stripe repete a resposta de
   * uma `idempotencyKey` já usada SEM executar. Um dublê sem estado — `update`
   * devolvendo `{id}` e `retrieve` devolvendo sempre pausado — mediria um mundo em
   * que a verificação não pode falhar, que é o oposto do que ela existe para
   * pegar.
   *
   * Aqui `update` GRAVA o que foi pedido e `retrieve` DEVOLVE o que está gravado.
   * Um teste que queira o cenário do cache sobrescreve o `update` para não
   * gravar — e a verificação reprova, como reprovaria de verdade.
   */
  h.pausaNoStripe = null;
  h.handlers.set("subscriptions.update", async (args: unknown[]) => {
    const params = args[1] as { pause_collection?: unknown } | undefined;
    if (params && "pause_collection" in params) {
      const pc = params.pause_collection;
      h.pausaNoStripe = pc === "" || pc === null ? null : (pc as { behavior: string });
    }
    return { id: "sub_1" };
  });
  h.handlers.set("subscriptions.retrieve", async () => ({
    id: "sub_1",
    pause_collection: h.pausaNoStripe,
  }));
  // Default: o cliente NÃO tem outra assinatura viva. Cada teste do B82 que
  // precisar do contrário programa a sua.
  h.handlers.set("subscriptions.list", async () => ({ data: [] }));
});

/* ═══════════════════════════════════════════════════════════════════════════
 * A ORDEM — nos dois sentidos
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("a ordem dos dois sistemas", () => {
  it("SUSPENDER: Stripe ANTES do banco", async () => {
    const r = await suspendTenantAction(suspender());

    expect(r.ok).toBe(true);
    // `retrieve` faz parte da ordem desde o B78: escreve no Stripe, CONFERE o
    // estado (leitura não passa pelo cache de idempotência) e só então grava.
    expect(trilhaDeSistemas()).toEqual([
      "db:readSubscription",
      "stripe:subscriptions.update",
      "stripe:subscriptions.retrieve",
      "db:suspendTenant",
    ]);
  });

  it("REATIVAR: banco ANTES do Stripe — a ordem INVERSA", async () => {
    const r = await reactivateTenantAction(reativar());

    expect(r.ok).toBe(true);
    // ⚠️ NÃO há `db:readSubscription` aqui, e a ausência é o conserto do B85: o
    // id a retomar vem da LINHA de suspensão que o `reactivateTenant` fecha, não
    // de uma releitura da `Subscription` — que o Stripe pode ter trocado ou
    // zerado durante a suspensão.
    expect(trilhaDeSistemas()).toEqual([
      "db:reactivateTenant",
      "stripe:subscriptions.update",
      "stripe:subscriptions.retrieve",
    ]);
  });

  it("suspender PAUSA com behavior void — nunca keep_as_draft", async () => {
    await suspendTenantAction(suspender());

    const [, corpo] = h.chamadas[0]!.args as [string, Record<string, unknown>];
    expect(corpo.pause_collection).toEqual({ behavior: "void" });
  });

  /**
   * `null` seria "não mexa neste campo" no `Emptyable<T>` do SDK: a reativação
   * passaria sem erro e SEM EFEITO, deixando a clínica com acesso de volta e a
   * cobrança parada. Silencioso e caro — daí o `toBe("")` estrito.
   */
  it("reativar RETOMA com string vazia — nunca null", async () => {
    await reactivateTenantAction(reativar());

    const [, corpo] = h.chamadas[0]!.args as [string, Record<string, unknown>];
    expect(corpo.pause_collection).toBe("");
    expect(corpo.pause_collection).not.toBeNull();
  });

  it("nem suspender nem reativar CANCELAM a assinatura", async () => {
    await suspendTenantAction(suspender());
    await reactivateTenantAction(reativar());

    const metodos = h.chamadas.map((c) => c.metodo);
    expect(metodos).not.toContain("subscriptions.cancel");
    expect(metodos).not.toContain("subscriptions.del");
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
 * FALHA PARCIAL — o cenário central do sprint
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("Stripe fora NO MEIO da suspensão", () => {
  /*
   * ⚠️ "FALHOU" NÃO É O MESMO QUE "NÃO ACONTECEU" (B83).
   *
   * Timeout de 20s: o `update` PODE ter aplicado e a resposta se perdeu. Antes,
   * isso virava 502 com o banco intocado e nada em lugar nenhum — assinatura
   * pausada no Stripe sem registro nosso, produto de graça em silêncio, porque as
   * telas leem o nosso banco. Distinguir os dois casos é impossível (é justamente
   * a informação que se perdeu), então a trilha registra a DÚVIDA.
   */
  describe("o Stripe não RESPONDE — pode ter aplicado", () => {
    beforeEach(() => {
      h.handlers.set("subscriptions.update", async () => {
        throw erroStripe({ type: "StripeConnectionError", message: "socket hang up" });
      });
    });

    it("grava `tenant.suspension_partial` com etapa `stripe` e pausa indeterminada", async () => {
      await suspendTenantAction(suspender());

      const parcial = h.auditoria.find((l) => l.action === "tenant.suspension_partial")!;
      expect(parcial.metadata).toMatchObject({
        etapa: "stripe",
        cobrancaPausada: "indeterminado",
        kind: "indisponivel",
      });
    });

    it("a mensagem manda CONFERIR o Stripe — não afirma que nada mudou", async () => {
      const r = await suspendTenantAction(suspender());

      expect(r.ok).toBe(false);
      if (r.ok) return;
      expect(r.code).toBe("bad_gateway");
      expect(r.error).toContain("pode ter sido aplicada");
      // A clínica segue com acesso: a dúvida é sobre a COBRANÇA, não o acesso.
      expect(h.suspendTenantArgs).toHaveLength(0);
    });

    it("recusa por PERMISSÃO não gera linha de dúvida — nada foi aplicado", async () => {
      h.handlers.set("subscriptions.update", async () => {
        throw erroStripe({ rawType: "invalid_request_error", statusCode: 403 });
      });

      await suspendTenantAction(suspender());

      expect(h.auditoria.filter((l) => l.action === "tenant.suspension_partial")).toHaveLength(0);
    });

    /**
     * ⚠️ O FIXTURE DESTE TESTE ESTAVA INCOMPLETO, E FOI POR AÍ QUE O DEFEITO
     * ATRAVESSOU DOIS SPRINTS.
     *
     * Ele montava o erro só com `type: "StripePermissionError"` e `statusCode`,
     * SEM `rawType`. O SDK real manda os três: um 403 de chave restrita chega
     * como `{type:"StripePermissionError", rawType:"invalid_request_error",
     * statusCode:403}`. Com o `rawType` presente, o `switch` de
     * `classificarErroStripe` decidia primeiro e devolvia `"invalid"` — e as
     * duas funções que existem só para NOMEAR a permissão que falta começam com
     * `if (erro.kind !== "auth") return erro`.
     *
     * Ou seja: o teste passava, e a garantia que ele diz provar não existia em
     * produção. Dublê incompleto é pior que dublê ausente, porque ele
     * TRANQUILIZA. Achado por execução contra o SDK real, por dois caminhos
     * independentes (B172).
     */
    it("a chave restrita sem permissão NOMEIA `subscriptions.write` no log", async () => {
      h.handlers.set("subscriptions.update", async () => {
        throw erroStripe({
          type: "StripePermissionError",
          rawType: "invalid_request_error",
          statusCode: 403,
        });
      });

      await suspendTenantAction(suspender());

      // B80: a chave do painel é restrita e hoje não tem essa permissão, então a
      // feature quebra na PRIMEIRA suspensão real. O texto genérico mandava quem
      // estivesse de plantão investigar rede e id — qualquer coisa menos um campo
      // de formulário no dashboard do Stripe.
      const linha = h.sentry.find((l) => l.campos?.kind === "auth")!;
      expect((linha.erro as Error).message).toContain("subscriptions.write");
      // E diz ONDE mexer, senão nomear a permissão só troca um enigma por outro.
      expect((linha.erro as Error).message).toContain("chave restrita");
    });
  });

  it("banco INTOCADO, clínica ativa — e a mensagem diz isso", async () => {
    h.handlers.set("subscriptions.update", async () => {
      throw erroStripe({ type: "StripeConnectionError" });
    });

    const r = await suspendTenantAction(suspender());

    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.code).toBe("bad_gateway");
    expect(r.error).toContain("NÃO foi suspensa");
    // O que importa de verdade: o banco não foi tocado.
    expect(h.suspendTenantArgs).toHaveLength(0);
    // Sem `retrieve` aqui, de propósito: o `update` LANÇOU, então não há estado
    // a conferir — a trilha para na escrita que falhou, e o banco fica intocado.
    expect(trilhaDeSistemas()).toEqual([
      "db:readSubscription",
      "stripe:subscriptions.update",
    ]);
  });

  it("a mensagem CRUA do SDK não vaza para a tela", async () => {
    h.handlers.set("subscriptions.update", async () => {
      throw erroStripe({ rawType: "api_error", message: MENSAGEM_CRUA_DA_API });
    });

    const r = await suspendTenantAction(suspender());

    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error).not.toContain(MENSAGEM_CRUA_DA_API);
    expect(r.error).not.toContain("No such subscription");
  });

  it("chave restrita sem permissão de escrita (auth) também não grava nada", async () => {
    h.handlers.set("subscriptions.update", async () => {
      throw erroStripe({ rawType: "authentication_error", statusCode: 401 });
    });

    const r = await suspendTenantAction(suspender());

    expect(r.ok).toBe(false);
    expect(h.suspendTenantArgs).toHaveLength(0);
    expect(h.sentry.at(-1)?.campos?.kind).toBe("auth");
  });
});

describe("banco falha DEPOIS de o Stripe pausar — o estado meio-aplicado", () => {
  beforeEach(() => {
    h.erroAoSuspender = new Error("connection terminated unexpectedly");
  });

  it("grava tenant.suspension_partial com os DOIS identificadores", async () => {
    const r = await suspendTenantAction(suspender());

    expect(r.ok).toBe(false);
    const parcial = h.auditoria.find((a) => a.action === "tenant.suspension_partial");
    expect(parcial).toBeDefined();
    const meta = parcial!.metadata as Record<string, unknown>;
    expect(meta.stripeSubId).toBe("sub_1");
    expect(meta.reason).toBe("INADIMPLENCIA");
    expect(meta.cobrancaPausada).toBe(true);
  });

  it("NÃO reusa a literal `tenant.suspended` para o caso parcial", async () => {
    await suspendTenantAction(suspender());

    expect(h.auditoria.map((a) => a.action)).not.toContain("tenant.suspended");
  });

  it("Sentry recebe a inconsistência", async () => {
    await suspendTenantAction(suspender());

    expect(h.sentry.some((s) => s.mensagem.includes("INCONSISTÊNCIA"))).toBe(true);
  });

  /** B70: nada de sucesso otimista — a tela diz o estado REAL. */
  it("a tela diz que a cobrança FOI pausada e o acesso NÃO foi cortado", async () => {
    const r = await suspendTenantAction(suspender());

    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error).toContain("FOI pausada");
    expect(r.error).toContain("continua com acesso");
  });

  /** A trilha é a única testemunha além do Sentry; se ELA falhar, o console. */
  it("nenhum aviso é enviado quando a suspensão não se completou", async () => {
    await suspendTenantAction(suspender());

    expect(h.emails).toHaveLength(0);
  });
});

describe("Stripe fora ao REATIVAR — o acesso já voltou", () => {
  it("acesso devolvido, cobrança ainda pausada, e a tela diz os dois", async () => {
    h.handlers.set("subscriptions.update", async () => {
      throw erroStripe({ type: "StripeConnectionError" });
    });

    const r = await reactivateTenantAction(reativar());

    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.code).toBe("bad_gateway");
    expect(r.error).toContain("acesso da clínica foi devolvido");
    expect(r.error).toContain("continua pausada");
    // O banco JÁ gravou — é o lado recuperável, e de propósito.
    expect(h.reactivateTenantArgs).toHaveLength(1);
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
 * IDEMPOTÊNCIA
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("idempotência", () => {
  it("suspender DUAS vezes com o mesmo carimbo usa a MESMA idempotencyKey", async () => {
    await suspendTenantAction(suspender());
    h.erroAoSuspender = new h.Erros.TenantAlreadySuspendedError("t1");
    await suspendTenantAction(suspender());

    const chaves = chavesDeIdempotencia();
    expect(chaves).toHaveLength(2);
    expect(chaves[0]).toBe(chaves[1]);
    // A chave é composta NO SERVIDOR a partir do carimbo — o cliente nunca a manda.
    expect(chaves[0]).toBe(`tenant-pausar-t1-${CARIMBO}`);
  });

  it("o segundo submit vira 409 de NEGÓCIO, nunca 500", async () => {
    h.erroAoSuspender = new h.Erros.TenantAlreadySuspendedError("t1");

    const r = await suspendTenantAction(suspender());

    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.code).toBe("conflict");
    expect(r.code).not.toBe("internal");
    expect(r.error).toBe("Esta clínica já está suspensa.");
    // E o duplo-submit NÃO é tratado como inconsistência: nada de Sentry nem de
    // `tenant.suspension_partial`. É caminho normal.
    expect(h.auditoria.map((a) => a.action)).not.toContain("tenant.suspension_partial");
    expect(h.sentry).toHaveLength(0);
  });

  it("carimbo NOVO (voltar e reconfirmar) gera chave NOVA", async () => {
    await suspendTenantAction(suspender());
    await suspendTenantAction(suspender({ criadoEm: new Date(Date.now() - 60_000).toISOString() }));

    const chaves = chavesDeIdempotencia();
    expect(chaves[0]).not.toBe(chaves[1]);
  });

  it("pausar e retomar NÃO compartilham chave — senão o Stripe engoliria a segunda", async () => {
    await suspendTenantAction(suspender());
    await reactivateTenantAction(reativar());

    // Pelo helper, que filtra as ESCRITAS — o `retrieve` do B78 entra em
    // `h.chamadas` e não tem options.
    const [pausar, retomar] = chavesDeIdempotencia();
    expect(pausar).not.toBe(retomar);
    expect(retomar).toBe(`tenant-retomar-t1-${CARIMBO}`);
  });

  it("reativar o que não está suspenso é 409, e o Stripe não é chamado", async () => {
    h.erroAoReativar = new h.Erros.TenantNotSuspendedError("t1");

    const r = await reactivateTenantAction(reativar());

    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.code).toBe("conflict");
    expect(h.chamadas).toHaveLength(0);
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
 * `stripeSubId` NULO — não é erro
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("clínica sem assinatura", () => {
  it("suspende IGUAL, sem chamar o Stripe", async () => {
    h.alvo = { existe: true, stripeSubId: null, stripeCustomerId: "cus_1" };

    const r = await suspendTenantAction(suspender());

    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.cobrancaPausada).toBe(false);
    expect(h.chamadas).toHaveLength(0);
    expect(h.suspendTenantArgs[0]!.stripeSubId).toBeNull();
  });

  it("o e-mail da clínica DIZ que não havia assinatura — nada de 'pausamos' falso", async () => {
    h.alvo = { existe: true, stripeSubId: null, stripeCustomerId: "cus_1" };

    await suspendTenantAction(suspender());

    const daClinica = h.emails.find((e) => e.to === "gestor@clinica.test");
    expect(daClinica!.text).toContain("Não havia assinatura ativa para pausar.");
    expect(daClinica!.text).not.toContain("foi PAUSADA");
  });

  /**
   * A assinatura sumiu do Stripe e o CLIENTE também não tem outra viva — só aí
   * "não há cobrança" é conclusão, e não chute. Bloquear aqui deixaria sem
   * suspender justamente quem já não paga.
   */
  it("assinatura inexistente E cliente sem outra viva: suspende igual", async () => {
    h.handlers.set("subscriptions.update", async () => {
      throw erroStripe({ code: "resource_missing", statusCode: 404 });
    });

    const r = await suspendTenantAction(suspender());

    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.cobrancaPausada).toBe(false);
    // Perguntou pelo cliente ANTES de concluir — é o conserto do B82.
    expect(h.chamadas.filter((c) => c.metodo === "subscriptions.list")).toHaveLength(1);
    // E o banco grava `null`, para ninguém ler "suspensa" como "pausada".
    expect(h.suspendTenantArgs[0]!.stripeSubId).toBeNull();
  });

  /**
   * O MESMO 404, causa oposta (B82): o nosso id está defasado — webhook perdido,
   * ou cliente que cancelou e reassinou — e existe assinatura ATIVA que o 404 não
   * menciona. Concluir "não há cobrança" aqui deixava a clínica sem acesso e
   * SENDO COBRADA, que é o desfecho que a ordem dos dois sistemas existe para
   * impedir, chegando pela porta que ninguém olhou.
   */
  it("404 com assinatura ATIVA no cliente: pausa a viva e grava o id dela", async () => {
    h.handlers.set("subscriptions.update", async (args) => {
      const [id] = args as [string];
      if (id === "sub_1") throw erroStripe({ code: "resource_missing", statusCode: 404 });
      return { id, pause_collection: { behavior: "void" } };
    });
    // ⚠️ COM `status`: a busca filtra pelos quatro que COBRAM, e um dublê sem o
    // campo mediria um mundo onde o filtro não existe.
    h.handlers.set("subscriptions.list", async () => ({
      data: [{ id: "sub_nova", status: "active" }],
    }));
    h.handlers.set("subscriptions.retrieve", async (args) => ({
      id: (args as [string])[0],
      pause_collection: { behavior: "void" },
    }));

    const r = await suspendTenantAction(suspender());

    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.cobrancaPausada).toBe(true);
    // O id GRAVADO é o que foi de fato pausado — é ele que a reativação retoma.
    expect(h.suspendTenantArgs[0]!.stripeSubId).toBe("sub_nova");
  });

  /*
   * ⚠️ ESTE É O TESTE QUE FALTAVA QUANDO A BUSCA POR CLIENTE ENTROU.
   *
   * A primeira versão propagava qualquer erro do `list`, e isso quebrou a
   * PRIMEIRA suspensão testada no painel: a clínica semeada em dev tem
   * `stripeCustomerId = "seed_cus_…"`, o Stripe responde **400 `resource_missing`
   * — "No such customer"** (não uma lista vazia), a exceção subia e a suspensão
   * era recusada. Antes da busca existir, essa clínica suspendia normalmente.
   *
   * Cliente que não existe não tem assinatura: concluir "não há cobrança" aqui é
   * dedução, não chute. Só os erros em que a gente NÃO SABE é que derrubam.
   */
  it("cliente INEXISTENTE no Stripe não derruba a suspensão", async () => {
    h.handlers.set("subscriptions.update", async () => {
      throw erroStripe({ code: "resource_missing", statusCode: 404 });
    });
    h.handlers.set("subscriptions.list", async () => {
      throw erroStripe({
        rawType: "invalid_request_error",
        code: "resource_missing",
        statusCode: 400,
        message: "No such customer: 'seed_cus_fcd0f9fa-d28'",
      });
    });

    const r = await suspendTenantAction(suspender());

    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.cobrancaPausada).toBe(false);
    // E a trilha diz POR QUE seguiu sem pausar — "não achamos assinatura" e "nem
    // cliente existe" são fatos diferentes.
    expect(h.suspendTenantArgs[0]!.clienteInexistenteNoStripe).toBe(true);
  });

  it("mas erro de REDE ao procurar o cliente derruba — aí não sabemos", async () => {
    h.handlers.set("subscriptions.update", async () => {
      throw erroStripe({ code: "resource_missing", statusCode: 404 });
    });
    h.handlers.set("subscriptions.list", async () => {
      throw erroStripe({ type: "StripeConnectionError", message: "socket hang up" });
    });

    const r = await suspendTenantAction(suspender());

    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.code).toBe("bad_gateway");
    // Banco intocado: pode haver assinatura viva que não conseguimos ver.
    expect(h.suspendTenantArgs).toHaveLength(0);
  });

  /*
   * ⚠️ Ambiguidade PARA a operação — não escolhe em silêncio.
   *
   * A versão anterior pausava a primeira, avisava o Sentry e SEGUIA: gravava a
   * suspensão afirmando que a cobrança tinha sido pausada enquanto a outra
   * continuava faturando. Qual das duas é a legítima é informação que só quem
   * olha a conta tem.
   */
  it("duas assinaturas COBRANDO recusam a suspensão, e nada é alterado", async () => {
    h.handlers.set("subscriptions.update", async (args) => {
      const [id] = args as [string];
      if (id === "sub_1") throw erroStripe({ code: "resource_missing", statusCode: 404 });
      return { id, pause_collection: { behavior: "void" } };
    });
    h.handlers.set("subscriptions.list", async () => ({
      data: [
        { id: "sub_nova", status: "active" },
        { id: "sub_outra", status: "past_due" },
      ],
    }));
    h.handlers.set("subscriptions.retrieve", async (args) => ({
      id: (args as [string])[0],
      pause_collection: { behavior: "void" },
    }));

    const r = await suspendTenantAction(suspender());

    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.code).toBe("conflict");
    // Banco INTOCADO: a clínica segue com acesso e sendo cobrada — ruim, mas
    // conhecido — em vez de sem acesso e cobrada.
    expect(h.suspendTenantArgs).toHaveLength(0);
    expect(h.sentry.some((l) => l.mensagem.includes("mais de uma assinatura COBRANDO"))).toBe(true);
  });

  /*
   * O caso que o filtro `status: "active"` deixava passar, e que é o CAMINHO
   * MAIS PROVÁVEL da feature: `INADIMPLENCIA` é um dos seis motivos, e clínica
   * inadimplente está em `past_due` — que cobra igual e não é `active`.
   */
  it("assinatura em `past_due` conta como cobrando — e é pausada", async () => {
    h.handlers.set("subscriptions.update", async (args) => {
      const [id] = args as [string];
      if (id === "sub_1") throw erroStripe({ code: "resource_missing", statusCode: 404 });
      return { id, pause_collection: { behavior: "void" } };
    });
    h.handlers.set("subscriptions.list", async () => ({
      data: [{ id: "sub_atrasada", status: "past_due" }],
    }));
    h.handlers.set("subscriptions.retrieve", async (args) => ({
      id: (args as [string])[0],
      pause_collection: { behavior: "void" },
    }));

    const r = await suspendTenantAction(suspender({ reason: "INADIMPLENCIA" }));

    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.cobrancaPausada).toBe(true);
    expect(h.suspendTenantArgs[0]!.stripeSubId).toBe("sub_atrasada");
  });

  it("assinatura CANCELADA no cliente não conta — não há o que pausar", async () => {
    h.handlers.set("subscriptions.update", async () => {
      throw erroStripe({ code: "resource_missing", statusCode: 404 });
    });
    h.handlers.set("subscriptions.list", async () => ({
      data: [{ id: "sub_morta", status: "canceled" }],
    }));

    const r = await suspendTenantAction(suspender());

    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.cobrancaPausada).toBe(false);
    expect(h.suspendTenantArgs[0]!.stripeSubId).toBeNull();
  });

  it("clínica que não existe mais é 404, e o Stripe não é chamado", async () => {
    h.alvo = { existe: false, stripeSubId: null, stripeCustomerId: null };

    const r = await suspendTenantAction(suspender());

    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.code).toBe("not_found");
    expect(h.chamadas).toHaveLength(0);
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
 * MOTIVO É CÓDIGO — nenhuma prosa na trilha
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("motivo é código fechado (D62)", () => {
  it("os SEIS motivos passam, e nada além deles", async () => {
    for (const codigo of SuspensionReasonSchema.options) {
      h.suspendTenantArgs = [];
      const r = await suspendTenantAction(suspender({ reason: codigo, tenantId: `t_${codigo}` }));
      expect(r.ok, `motivo ${codigo}`).toBe(true);
      expect(h.suspendTenantArgs[0]!.reason).toBe(codigo);
    }
    expect(SuspensionReasonSchema.options).toHaveLength(6);
  });

  /**
   * O teste que o acceptance criterion pede nominalmente: NÃO EXISTE caminho
   * que grave prosa. Um motivo que não é código é recusado ANTES de qualquer
   * sistema ser tocado — nem Stripe, nem banco, nem trilha.
   */
  it("motivo em PROSA é recusado sem tocar em Stripe, banco nem trilha", async () => {
    const r = await suspendTenantAction(
      suspender({ reason: "A clínica cadastrou paciente falso, ver conversa com a Ana" }),
    );

    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.code).toBe("validation");
    expect(h.chamadas).toHaveLength(0);
    expect(h.suspendTenantArgs).toHaveLength(0);
    expect(h.auditoria).toHaveLength(0);
  });

  it("`caseRef` só aceita protocolo — narrativa é recusada", async () => {
    const r = await suspendTenantAction(
      suspender({ caseRef: "paciente Maria reclamou do Dr. Joao" }),
    );

    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.code).toBe("validation");
    expect(h.chamadas).toHaveLength(0);
  });

  it("`caseRef` de protocolo passa e chega ao banco como está", async () => {
    const r = await suspendTenantAction(suspender({ caseRef: "CHAMADO-1234" }));

    expect(r.ok).toBe(true);
    expect(h.suspendTenantArgs[0]!.caseRef).toBe("CHAMADO-1234");
  });

  /*
   * ⚠️ O B81. A trava de espaço em branco parecia fechar a porta da prosa, mas
   * PONTO é caractere legítimo de protocolo — e com ele a frase entra inteira,
   * separada por pontos. Num campo que grava em tabela append-only, isso é dado
   * de paciente que não se apaga (LGPD art. 18 vira impossível de atender).
   *
   * A trava que separa referência de frase é o DÍGITO: chamado, ofício,
   * protocolo e processo têm número — sempre. Frase montada com pontos, não.
   */
  it("`caseRef` sem NENHUM dígito é recusado, mesmo sem espaço", async () => {
    for (const prosa of [
      "paciente.joao.hiv.positivo",
      "MARIA.DA.SILVA",
      "denuncia/grave/urgente",
    ]) {
      const r = await suspendTenantAction(suspender({ caseRef: prosa }));
      expect(r.ok, prosa).toBe(false);
      if (r.ok) return;
      expect(r.code, prosa).toBe("validation");
      expect(h.chamadas, prosa).toHaveLength(0);
    }
  });

  it("`caseRef` vazio é AUSÊNCIA — não reprova a suspensão nem vira string vazia", async () => {
    for (const vazio of ["", "   "]) {
      h.suspendTenantArgs = [];
      const r = await suspendTenantAction(suspender({ caseRef: vazio }));
      expect(r.ok, JSON.stringify(vazio)).toBe(true);
      expect(h.suspendTenantArgs[0]!.caseRef).toBeUndefined();
    }
  });

  /**
   * A varredura que pega o caminho que ninguém previu: TODA linha de auditoria
   * escrita por estas actions só pode conter código, identificador ou booleano.
   * Se alguém acrescentar um campo de texto ao fluxo, ISTO reprova.
   */
  it("nenhuma linha de auditoria carrega texto que não seja código ou id", async () => {
    h.erroAoSuspender = new Error("banco fora");
    await suspendTenantAction(suspender({ caseRef: "OFICIO-99" }));

    for (const linha of h.auditoria) {
      for (const [campo, valor] of Object.entries(
        (linha.metadata ?? {}) as Record<string, unknown>,
      )) {
        if (typeof valor !== "string") continue;
        expect(valor, `${linha.action}.${campo}`).not.toMatch(/\s/);
      }
    }
  });

  it("o carimbo precisa ser ISO — lixo não vira idempotencyKey", async () => {
    const r = await suspendTenantAction(suspender({ criadoEm: "ontem de manhã" }));

    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.code).toBe("validation");
    expect(h.chamadas).toHaveLength(0);
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
 * OS DOIS E-MAILS
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("os dois e-mails não dizem a mesma coisa (D62 + D64)", () => {
  it("a clínica lê o rótulo NEUTRO, nunca o interno", async () => {
    await suspendTenantAction(suspender({ reason: "USO_ILICITO_OU_FRAUDE" }));

    const daClinica = h.emails.find((e) => e.to === "gestor@clinica.test")!;
    expect(daClinica.text).toContain(SUSPENSION_REASON_EMAIL_LABEL.USO_ILICITO_OU_FRAUDE);
    // "Uso ilícito ou fraude" é acusação; ela não sai daqui.
    expect(daClinica.text).not.toContain(SUSPENSION_REASON_LABEL.USO_ILICITO_OU_FRAUDE);
  });

  it("o e-mail da clínica nomeia as DUAS portas que continuam abertas", async () => {
    await suspendTenantAction(suspender());

    const daClinica = h.emails.find((e) => e.to === "gestor@clinica.test")!;
    expect(daClinica.text).toContain("exportação do acervo clínico");
    expect(daClinica.text).toContain("abertura de chamado");
  });

  it("os demais admins leem quem/quem/por quê, com o rótulo INTERNO", async () => {
    await suspendTenantAction(suspender({ reason: "USO_ILICITO_OU_FRAUDE" }));

    const dosAdmins = h.emails.find((e) => e.to === "bruno@zyma.app")!;
    expect(dosAdmins.subject).toContain("Ana Operação");
    expect(dosAdmins.text).toContain("Ana Operação");
    expect(dosAdmins.text).toContain("t1");
    expect(dosAdmins.text).toContain(SUSPENSION_REASON_LABEL.USO_ILICITO_OU_FRAUDE);
  });

  it("quem suspendeu NÃO recebe o próprio aviso", async () => {
    h.admins = [
      { id: h.adminUserId, nome: "Ana Operação", email: "ana@zyma.app" },
      { id: "adm_2", nome: "Bruno", email: "bruno@zyma.app" },
    ];

    await suspendTenantAction(suspender());

    expect(h.emails.map((e) => e.to)).not.toContain("ana@zyma.app");
  });

  it("CONTA_DE_TESTE não avisa a clínica — mas avisa os admins", async () => {
    await suspendTenantAction(suspender({ reason: "CONTA_DE_TESTE" }));

    expect(h.emails.map((e) => e.to)).not.toContain("gestor@clinica.test");
    expect(h.emails.map((e) => e.to)).toContain("bruno@zyma.app");
  });

  it("os outros CINCO motivos avisam a clínica", async () => {
    for (const codigo of SuspensionReasonSchema.options) {
      if (codigo === "CONTA_DE_TESTE") continue;
      h.emails = [];
      await suspendTenantAction(suspender({ reason: codigo, tenantId: `t_${codigo}` }));
      expect(h.emails.map((e) => e.to), codigo).toContain("gestor@clinica.test");
    }
  });

  /** Trocar um problema de comunicação por um de acesso seria pior. */
  it("e-mail que não sai NÃO derruba a suspensão", async () => {
    h.falhaDeEmail = new Error("Resend fora do ar");

    const r = await suspendTenantAction(suspender());

    expect(r.ok).toBe(true);
    expect(h.sentry.length).toBeGreaterThan(0);
  });

  /*
   * ⚠️ O AVISO NÃO É FAIL-CLOSED, E A TRILHA É O PREÇO DISSO (B84).
   *
   * Hoje existe UMA conta de admin, então a lista de destinatários do aviso
   * interno é vazia por construção; derrubar a suspensão por isso tornaria a
   * feature inutilizável. Mas engolir a falha em silêncio tirava a única forma de
   * saber se a mitigação que substitui os papéis do painel funcionou. Então: a
   * suspensão segue E a trilha registra o que saiu.
   */
  const notice = () => h.auditoria.find((l) => l.action === "tenant.suspension_notice");

  it("a trilha registra QUANTOS avisos saíram — clínica e admins", async () => {
    await suspendTenantAction(suspender());

    expect(notice()!.metadata).toMatchObject({ clinica: 1, admins: 1 });
  });

  it("aviso que FALHOU vira `falhou*: true` na trilha, e a suspensão segue", async () => {
    h.falhaDeEmail = new Error("Resend fora do ar");

    const r = await suspendTenantAction(suspender());

    expect(r.ok).toBe(true);
    expect(notice()!.metadata).toMatchObject({ falhouClinica: true, falhouAdmins: true });
  });

  it("sem OUTRO admin a quem avisar, a trilha diz `admins: 0` em vez de calar", async () => {
    h.admins = []; // o mundo de hoje: uma conta só

    await suspendTenantAction(suspender());

    expect(notice()!.metadata).toMatchObject({ admins: 0 });
  });

  it("motivo interno registra `nao_se_aplica` — distinto de 'mandei para zero'", async () => {
    await suspendTenantAction(suspender({ reason: "CONTA_DE_TESTE" }));

    // A diferença não é estética: `clinica: 0` seria um problema (clínica sem
    // e-mail cadastrado); `nao_se_aplica` é a regra funcionando.
    expect(notice()!.metadata).toMatchObject({ clinica: "nao_se_aplica" });
  });

  it("a trilha do aviso NÃO carrega a mensagem do erro", async () => {
    h.falhaDeEmail = new Error("550 mailbox unavailable for gestor@clinica.test");

    await suspendTenantAction(suspender());

    // A mensagem pode conter o e-mail que recusou entrega — dado de pessoa — e
    // esta tabela é append-only. O texto inteiro vai para o Sentry, que expira.
    expect(JSON.stringify(notice()!.metadata)).not.toContain("mailbox");
    expect(JSON.stringify(notice()!.metadata)).not.toContain("@");
  });

  it("os avisos só saem DEPOIS de os dois sistemas terem gravado", async () => {
    await suspendTenantAction(suspender());

    const primeiroEmail = h.ordem.findIndex((l) => l.startsWith("email:"));
    const gravouNoBanco = h.ordem.indexOf("db:suspendTenant");
    expect(primeiroEmail).toBeGreaterThan(gravouNoBanco);
  });

  /**
   * ⚠️ ACHADO REGISTRADO PELO GATE, NÃO UM BUG DE CÓDIGO: reativar NÃO avisa
   * ninguém. A D62 fala da suspensão e a D64 do aviso aos admins ao suspender;
   * nenhuma das duas manda avisar na reativação. Este teste FIXA o
   * comportamento de hoje para que, se a decisão mudar, a mudança seja
   * deliberada — e não um efeito colateral.
   */
  it("reativar não dispara e-mail nenhum (comportamento de hoje, fixado)", async () => {
    await reactivateTenantAction(reativar());

    expect(h.emails).toHaveLength(0);
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
 * RATE LIMIT e borda
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("teto de escrita", () => {
  it("o 11º submit do MESMO admin é recusado sem tocar o Stripe", async () => {
    for (let i = 0; i < 10; i++) {
      h.erroAoSuspender = null;
      await suspendTenantAction(suspender({ tenantId: `t${i}` }));
    }
    const antes = h.chamadas.length;

    const r = await suspendTenantAction(suspender({ tenantId: "t99" }));

    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.code).toBe("rate_limit");
    expect(h.chamadas).toHaveLength(antes);
  });

  /** Baldes separados: gastar o teto de suspender não pode travar a reversão. */
  it("suspender e reativar têm baldes SEPARADOS", async () => {
    for (let i = 0; i < 10; i++) await suspendTenantAction(suspender({ tenantId: `t${i}` }));

    const r = await reactivateTenantAction(reativar());

    expect(r.ok).toBe(true);
  });
});
