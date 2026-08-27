import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * SABOTAGEM DA SUSPENSÃO DE CLÍNICA (Sprint 8, feature 8.3) —
 * GATE `testar-sistema:falhas`.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * POR QUE ESTE ARQUIVO É O SPRINT, E NÃO UM EXTRA
 *
 * A `gates_razao` da SPEC é explícita: "o caso central deste sprint é o Stripe
 * fora NO MEIO da operação". Suspender acontece em DOIS sistemas — a cobrança
 * de um terceiro e o nosso banco — e transação distribuída não existe. O que
 * existe é ORDEM e IDEMPOTÊNCIA, e as duas só se provam sabotando.
 *
 * A regra única que os dez cenários abaixo verificam, em uma linha:
 *
 *   ⚠️ A CLÍNICA NUNCA PODE FICAR SEM ACESSO **E** SENDO COBRADA.
 *
 *   suspender → Stripe primeiro, banco depois → falha do banco: pausada, acesso intacto
 *   reativar  → banco primeiro, Stripe depois → falha do Stripe: acesso de volta, ainda pausada
 *
 * ─────────────────────────────────────────────────────────────────────────
 * O QUE É DUBLÊ E O QUE É REAL — a fronteira decide o que o teste prova
 *
 * REAIS: `lib/actions/suspension.ts` (a orquestração), `lib/stripe-admin.ts`
 * (classificação do erro e as duas escritas), `lib/business-data-access.ts`
 * (a tradução P2002 → `TenantAlreadySuspendedError`, o CAS do `updateMany`, a
 * atomicidade com a trilha), `lib/admin-audit.ts`, `lib/observability.ts`
 * (`capturarFalha` de verdade) e `lib/rate-limit.ts`.
 *
 * DUBLÊS: o SDK do `stripe`, o `@repo/db` (Prisma), o `@sentry/nextjs`, o
 * enviador de e-mail e o contexto de sessão.
 *
 * Nenhuma chamada de rede, nenhum recurso criado em conta nenhuma, nenhum banco
 * tocado — nem o de dev.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * OS TRÊS DETALHES QUE FAZEM O DUBLÊ SER PROVA, E NÃO CENÁRIO
 *
 *  1. A CONTA STRIPE FALSA TEM ESTADO E HONRA A `idempotencyKey`. Reenviar a
 *     MESMA chave devolve a resposta guardada SEM produzir segunda pausa. Sem
 *     isso, o cenário 4 ("duplo-submit") passaria por acidente, e o cenário 5
 *     ("carimbo novo pausa de novo") não distinguiria uma chave boa de uma
 *     chave derivada só do `tenantId`.
 *
 *  2. O ÍNDICE ÚNICO PARCIAL É RESERVA, NÃO VARREDURA NO COMMIT. Um `create`
 *     reserva o `tenantId` no ato — como o índice do Postgres, que trava a
 *     segunda inserção antes de a primeira commitar — e a reserva é desfeita se
 *     a transação rolar de volta. Um dublê que só olhasse o estado já commitado
 *     deixaria dois `Promise.all` simultâneos criarem duas linhas e o teste de
 *     duplo-submit mediria a ordem do event loop, não a idempotência.
 *
 *  3. A TRANSAÇÃO DESFAZ DE VERDADE. `$transaction(fn)` trabalha sobre uma
 *     CÓPIA e só publica se `fn` resolver — o mesmo molde de
 *     `test/avisos-acoes.test.ts`. É o que permite afirmar "a trilha e a
 *     suspensão entram juntas ou não entram".
 */

/* ══════════════════════════════════════════════════════════════════════════
 * ESTADO DOS DUBLÊS
 * ══════════════════════════════════════════════════════════════════════════ */

interface SuspensaoFalsa {
  id: string;
  tenantId: string;
  reason: string;
  suspendedByAdminId: string;
  stripeSubId: string | null;
  suspendedAt: Date;
  reactivatedAt: Date | null;
  reactivatedByAdminId: string | null;
}

interface AuditoriaFalsa {
  adminUserId: string;
  action: string;
  targetTenantId: string | null;
  metadata: unknown;
}

interface EstadoDb {
  suspensoes: SuspensaoFalsa[];
  auditoria: AuditoriaFalsa[];
}

interface AssinaturaFalsa {
  id: string;
  /** O que está no campo `pause_collection` da assinatura no Stripe. */
  pause_collection: { behavior: string } | null;
  /**
   * O `status` da assinatura na conta. Ausente = `"active"`, que é o que todos
   * os cenários anteriores a este campo assumiam.
   *
   * ⚠️ Entrou com o ACHADO S8-D: `subscriptions.list` do Stripe FILTRA por
   * status, e `acharAssinaturaAtivaDoCliente` pede só `"active"`. Um dublê que
   * ignorasse o filtro devolveria a assinatura inadimplente do mesmo jeito e
   * provaria o contrário do que acontece na conta real.
   */
  status?: string;
}

interface ChamadaStripe {
  metodo: string;
  args: unknown[];
}

const h = vi.hoisted(() => ({
  /* ── banco ── */
  db: { suspensoes: [], auditoria: [] } as EstadoDb,
  orgs: [] as { id: string }[],
  subs: [] as { tenantId: string; stripeSubId: string | null }[],
  admins: [] as { id: string; name: string; email: string }[],
  /**
   * O índice único PARCIAL `(tenantId) WHERE reactivatedAt IS NULL`, modelado
   * como reserva imediata — ver o item 2 do cabeçalho.
   */
  reservas: new Set<string>(),

  /* ── Stripe ── */
  assinaturas: [] as AssinaturaFalsa[],
  chamadas: [] as ChamadaStripe[],
  /** Respostas já produzidas por chave de idempotência. */
  idempotencia: new Map<string, unknown>(),
  /** Quantas vezes a cobrança foi REALMENTE pausada/retomada (replay não conta). */
  pausasEfetivas: 0,
  retomadasEfetivas: 0,

  /* ── ordem cronológica dos dois sistemas: o coração do sprint ── */
  ordem: [] as string[],

  /* ── e-mail ── */
  emails: [] as { to: string; subject: string; text: string }[],
  falhaEmailClinica: null as Error | null,
  falhaEmailAdmins: null as Error | null,

  /* ── Sentry ── */
  sentry: [] as { erro: unknown; contexto: unknown }[],

  /* ── sabotagens ── */
  sabotagemStripe: null as null | (() => Error | null),
  /** Sabota a LEITURA DE VOLTA (o `retrieve` do conserto do B78). */
  sabotagemRetrieve: null as null | (() => Error | null),
  falhaCreateSuspensao: null as Error | null,
  falhaUpdateManySuspensao: null as Error | null,
  /** Ações de auditoria cuja gravação explode. */
  falhaAuditoriaPara: new Set<string>(),

  adminUserId: "adm_0",
  seq: 0,
}));

/* ── Bordas do Next e do ambiente ─────────────────────────────────────────── */

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/server", () => ({ after: (fn: () => unknown) => void fn() }));

vi.mock("@/lib/env", () => ({
  getAdminEnv: () => ({ STRIPE_ADMIN_RESTRICTED_KEY: "sk_test_chave_falsa_do_teste" }),
  getAvgCostCentsPerConsult: () => 0,
}));

vi.mock("@/lib/admin-context", () => ({
  requireAdminContext: async () => ({
    adminUserId: h.adminUserId,
    adminUser: { id: h.adminUserId, name: "Operador de Plantão", email: "op@zyma.app" },
  }),
}));

/**
 * O enviador de e-mail. Falha por DESTINO, e não globalmente, porque o cenário
 * 10 precisa distinguir "o aviso da clínica não saiu" de "o aviso dos admins não
 * saiu": são dois `try/catch` diferentes na action, e um cobrindo o outro
 * esconderia se o segundo laço nem chegou a rodar.
 */
vi.mock("@/lib/email", () => ({
  sendEmail: async (msg: { to: string; subject: string; text: string }) => {
    if (h.falhaEmailAdmins && msg.to.endsWith("@zyma.app")) throw h.falhaEmailAdmins;
    if (h.falhaEmailClinica && !msg.to.endsWith("@zyma.app")) throw h.falhaEmailClinica;
    h.emails.push(msg);
  },
}));

/**
 * O Sentry. `capturarFalha` é a função REAL — o que se dubla é só a saída dela,
 * como manda o princípio de sabotar o vizinho e não o código sob teste. O DSN é
 * plantado no `process.env` porque `capturarFalha` sai cedo sem ele (e aí
 * "Sentry chamado" seria intestável).
 */
process.env.NEXT_PUBLIC_SENTRY_DSN = "https://falso@sentry.invalid/1";
vi.mock("@sentry/nextjs", () => ({
  captureException: (erro: unknown, contexto: unknown) => {
    h.sentry.push({ erro, contexto });
  },
}));

/* ── O SDK do Stripe ──────────────────────────────────────────────────────── */

vi.mock("stripe", () => {
  class FakeStripe {
    subscriptions = {
      update: async (
        id: string,
        corpo: { pause_collection?: unknown },
        opcoes?: { idempotencyKey?: string },
      ) => {
        h.chamadas.push({ metodo: "subscriptions.update", args: [id, corpo, opcoes] });
        h.ordem.push("stripe.update");

        /*
         * A sabotagem pode devolver `null` para DEIXAR PASSAR esta chamada — é
         * o que permite falhar só a SEGUNDA escrita (o ACHADO S8-E precisa de
         * um 404 real na primeira e um timeout na segunda). Quem devolve Error
         * sempre, como todos os cenários anteriores, não muda de comportamento.
         */
        const falha = h.sabotagemStripe?.();
        if (falha) throw falha;

        const chave = opcoes?.idempotencyKey;
        // Replay: a MESMA chave devolve a MESMA resposta, sem segundo efeito.
        if (chave && h.idempotencia.has(chave)) {
          h.chamadas.push({ metodo: "subscriptions.update:replay", args: [id, chave] });
          return h.idempotencia.get(chave);
        }

        const assinatura = h.assinaturas.find((a) => a.id === id);
        if (!assinatura) {
          const e = new Error(`No such subscription: '${id}'`);
          Object.assign(e, {
            rawType: "invalid_request_error",
            code: "resource_missing",
            statusCode: 404,
          });
          throw e;
        }

        if (corpo.pause_collection === "") {
          assinatura.pause_collection = null;
          h.retomadasEfetivas += 1;
        } else {
          assinatura.pause_collection = corpo.pause_collection as { behavior: string };
          h.pausasEfetivas += 1;
        }

        const saida = { id: assinatura.id, pause_collection: assinatura.pause_collection };
        if (chave) h.idempotencia.set(chave, saida);
        return saida;
      },

      /*
       * ⚠️ `retrieve` NÃO passa pelo cache de idempotência — e é isso que o
       * conserto do B78 explora.
       *
       * O `update` acima replica fielmente o Stripe: chave repetida devolve a
       * resposta guardada SEM aplicar efeito. Antes do conserto, a action
       * concluía "pausada" dessa resposta. Agora ela lê o estado de volta por
       * aqui, e esta leitura enxerga `h.assinaturas` — o mundo real do dublê —,
       * não o cache. É o que faz o replay ser pego em vez de virar uma mentira
       * na tela.
       */
      /*
       * `list` entrou com o conserto do B82. O 404 no NOSSO `stripeSubId` tem
       * duas causas OPOSTAS — assinatura cancelada (não há o que pausar) ou id
       * defasado com assinatura ATIVA que o 404 não menciona — e a action passou
       * a perguntar pelo CLIENTE para não concluir a errada. Aqui "existir em
       * `h.assinaturas`" É ser ativa: é o mundo real da conta falsa.
       */
      list: async (params: { customer?: string; status?: string; limit?: number }) => {
        h.chamadas.push({ metodo: "subscriptions.list", args: [params] });
        h.ordem.push("stripe.list");
        // O filtro por `status` é do STRIPE, não nosso: pedir `active` NÃO
        // devolve a assinatura em `past_due`. Ver o docblock de `status` em
        // `AssinaturaFalsa`.
        const visiveis = h.assinaturas.filter(
          (a) => !params.status || params.status === "all" || (a.status ?? "active") === params.status,
        );
        // O `status` VAI na resposta: o conserto do S8-D pergunta `status: "all"`
        // e filtra do nosso lado pelos quatro que COBRAM. Um dublê que omitisse
        // o campo faria o filtro descartar tudo e mediria o mundo errado.
        return {
          data: visiveis
            .slice(0, params.limit ?? 10)
            .map((a) => ({ id: a.id, status: a.status ?? "active" })),
        };
      },

      retrieve: async (id: string) => {
        h.chamadas.push({ metodo: "subscriptions.retrieve", args: [id] });
        h.ordem.push("stripe.retrieve");
        const falhaDaLeitura = h.sabotagemRetrieve?.();
        if (falhaDaLeitura) throw falhaDaLeitura;
        const assinatura = h.assinaturas.find((a) => a.id === id);
        if (!assinatura) {
          const e = new Error(`No such subscription: '${id}'`);
          Object.assign(e, {
            rawType: "invalid_request_error",
            code: "resource_missing",
            statusCode: 404,
          });
          throw e;
        }
        return { id: assinatura.id, pause_collection: assinatura.pause_collection };
      },
    };
  }
  return { default: FakeStripe };
});

/* ── O Prisma ─────────────────────────────────────────────────────────────── */

vi.mock("@repo/db", () => {
  const clone = (e: EstadoDb): EstadoDb => ({
    suspensoes: e.suspensoes.map((s) => ({ ...s })),
    auditoria: e.auditoria.map((a) => ({ ...a })),
  });

  /** Entrada do diário de reservas do índice único parcial. */
  type Reserva = { tipo: "reserva" | "liberacao"; tenantId: string };

  const clienteSobre = (estado: EstadoDb, diario: Reserva[]) => ({
    organization: {
      findUnique: async ({ where }: { where: { id: string } }) =>
        h.orgs.find((o) => o.id === where.id) ?? null,
    },
    subscription: {
      findUnique: async ({ where }: { where: { tenantId: string } }) => {
        const s = h.subs.find((x) => x.tenantId === where.tenantId);
        // `stripeCustomerId` é o fio que sobra quando o Stripe devolve 404 no
        // nosso `stripeSubId` (B82) — sem ele o dublê mediria o mundo antigo.
        return s ? { stripeSubId: s.stripeSubId, stripeCustomerId: "cus_sabotagem" } : null;
      },
    },
    tenantSuspension: {
      create: async ({ data }: { data: Omit<SuspensaoFalsa, "id" | "suspendedAt"> }) => {
        if (h.falhaCreateSuspensao) throw h.falhaCreateSuspensao;

        // O índice único parcial. A reserva vale JÁ — antes do commit — porque
        // é assim que o Postgres se comporta com duas inserções em voo.
        if (h.reservas.has(data.tenantId)) {
          const e = new Error(
            "Unique constraint failed on the fields: (`tenantId`)",
          );
          Object.assign(e, { code: "P2002", meta: { target: ["tenantId"] } });
          throw e;
        }
        h.reservas.add(data.tenantId);
        diario.push({ tipo: "reserva", tenantId: data.tenantId });

        h.ordem.push("db.create");
        const nova: SuspensaoFalsa = {
          id: `sus_${++h.seq}`,
          tenantId: data.tenantId,
          reason: data.reason,
          suspendedByAdminId: data.suspendedByAdminId,
          stripeSubId: data.stripeSubId ?? null,
          suspendedAt: new Date(),
          reactivatedAt: null,
          reactivatedByAdminId: null,
        };
        estado.suspensoes.push(nova);
        return nova;
      },
      updateMany: async ({
        where,
        data,
      }: {
        where: { id?: string; tenantId?: string; reactivatedAt: null };
        data: { reactivatedAt: Date; reactivatedByAdminId: string };
      }) => {
        if (h.falhaUpdateManySuspensao) throw h.falhaUpdateManySuspensao;
        /*
         * O CAS reivindica a LINHA que o `findFirst` leu (`id`), e não "a aberta
         * deste tenant" — é o par que o conserto do B85 introduziu. O dublê
         * aceita as duas formas de `where` porque a reserva do índice parcial
         * continua sendo por `tenantId`.
         */
        const alvos = estado.suspensoes.filter(
          (s) =>
            (where.id ? s.id === where.id : s.tenantId === where.tenantId) &&
            s.reactivatedAt === null,
        );
        for (const s of alvos) {
          s.reactivatedAt = data.reactivatedAt;
          s.reactivatedByAdminId = data.reactivatedByAdminId;
        }
        if (alvos.length > 0) {
          h.ordem.push("db.updateMany");
          for (const s of alvos) {
            h.reservas.delete(s.tenantId);
            diario.push({ tipo: "liberacao", tenantId: s.tenantId });
          }
        }
        return { count: alvos.length };
      },
      findFirst: async ({
        where,
        select,
      }: {
        where: { tenantId: string; reactivatedAt: null };
        select?: Record<string, boolean>;
      }) => {
        const linha =
          estado.suspensoes.find(
            (s) => s.tenantId === where.tenantId && s.reactivatedAt === null,
          ) ?? null;
        if (!linha || !select) return linha;
        const saida: Record<string, unknown> = {};
        for (const k of Object.keys(select)) saida[k] = linha[k as keyof SuspensaoFalsa];
        return saida;
      },
      findMany: async () => estado.suspensoes.filter((s) => s.reactivatedAt === null),
    },
    adminUser: {
      findMany: async ({ where }: { where?: { id?: { not?: string } } } = {}) =>
        h.admins
          .filter((a) => (where?.id?.not ? a.id !== where.id.not : true))
          .map((a) => ({ ...a })),
    },
    adminAuditLog: {
      create: async ({ data }: { data: AuditoriaFalsa }) => {
        if (h.falhaAuditoriaPara.has(data.action)) {
          throw new Error(`trilha indisponível para ${data.action}`);
        }
        h.ordem.push(`db.audit:${data.action}`);
        estado.auditoria.push({ ...data, targetTenantId: data.targetTenantId ?? null });
        return data;
      },
    },
  });

  const base = clienteSobre(h.db, []);

  return {
    Prisma: {},
    prisma: {
      ...base,
      $transaction: async <T,>(fn: (tx: ReturnType<typeof clienteSobre>) => Promise<T>) => {
        const rascunho = clone(h.db);
        const diario: Reserva[] = [];
        try {
          const r = await fn(clienteSobre(rascunho, diario));
          h.db.suspensoes = rascunho.suspensoes;
          h.db.auditoria = rascunho.auditoria;
          return r;
        } catch (erro) {
          // ROLLBACK: a cópia é descartada, e as reservas do índice voltam ao
          // que eram. Sem isto, uma transação que falhasse depois do `create`
          // deixaria o `tenantId` travado para sempre e o teste seguinte mediria
          // lixo do anterior.
          for (const passo of diario.reverse()) {
            if (passo.tipo === "reserva") h.reservas.delete(passo.tenantId);
            else h.reservas.add(passo.tenantId);
          }
          throw erro;
        }
      },
    },
    resolveTenantAdminEmails: async (tenantId: string) => {
      if (h.falhaEmailClinica && h.falhaEmailClinica.message === "resolver-explodiu") {
        throw h.falhaEmailClinica;
      }
      return { emails: [`gestor@${tenantId}.exemplo.br`], clinicName: "Clínica Andorinha" };
    },
    recordAdminSupportReply: async () => ({}),
    searchTermVariants: (t: string) => [t],
  };
});

/* ── O código sob teste, importado DEPOIS dos dublês ──────────────────────── */

const { reactivateTenantAction, suspendTenantAction } = await import("@/lib/actions/suspension");
const { suspensionIdempotencyKey } = await import("@repo/contracts");

/* ══════════════════════════════════════════════════════════════════════════
 * FALHAS DO SDK, NA FORMA QUE `classificarErroStripe` LÊ
 * ══════════════════════════════════════════════════════════════════════════ */

/** O texto cru que NÃO pode chegar à tela em nenhum cenário. */
const TEXTO_CRU_DA_API =
  "Request failed: connect ETIMEDOUT api.stripe.com:443 (request-id req_sus_001)";

const timeoutDeRede = () => {
  const e = new Error(TEXTO_CRU_DA_API);
  Object.assign(e, { type: "StripeConnectionError" });
  return e;
};

const erro5xx = () => {
  const e = new Error("Stripe is temporarily unavailable (request-id req_sus_002)");
  Object.assign(e, { rawType: "api_error", statusCode: 503 });
  return e;
};

/* ══════════════════════════════════════════════════════════════════════════
 * FIXTURES E UTILITÁRIOS
 * ══════════════════════════════════════════════════════════════════════════ */

const TENANT = "org_andorinha";
const SUB = "sub_andorinha";

/** Uma clínica com assinatura ativa — o ponto de partida da maioria dos cenários. */
function semearClinicaComAssinatura(tenantId = TENANT, subId: string | null = SUB) {
  h.orgs.push({ id: tenantId });
  h.subs.push({ tenantId, stripeSubId: subId });
  if (subId) h.assinaturas.push({ id: subId, pause_collection: null });
}

function payloadSuspender(over: Record<string, unknown> = {}) {
  return {
    tenantId: TENANT,
    reason: "VIOLACAO_DOS_TERMOS",
    caseRef: "CH-2026-0810",
    criadoEm: new Date().toISOString(),
    ...over,
  };
}

function payloadReativar(over: Record<string, unknown> = {}) {
  return { tenantId: TENANT, criadoEm: new Date().toISOString(), ...over };
}

const suspensoesAbertas = () => h.db.suspensoes.filter((s) => s.reactivatedAt === null);
const trilhaDe = (acao: string) => h.db.auditoria.filter((a) => a.action === acao);
const chamadasDe = (metodo: string) => h.chamadas.filter((c) => c.metodo === metodo);

let logErro: ReturnType<typeof vi.spyOn>;

/** Tudo que foi para `console.error`, concatenado — para procurar por termo. */
function logCompleto(): string {
  return logErro.mock.calls
    .map((args) =>
      args
        .map((a) => {
          if (typeof a === "string") return a;
          if (a instanceof Error) return `${a.name}: ${a.message}`;
          return JSON.stringify(a, (_k, v) => (v instanceof Error ? v.message : v));
        })
        .join(" "),
    )
    .join("\n");
}

/**
 * Teto generoso, e o motivo é concreto: na PRIMEIRA execução do arquivo (cache
 * do vite frio) a resolução de `stripe`, `@repo/db` e do `@sentry/nextjs`
 * importado dinamicamente por `capturarFalha` acontece DENTRO do primeiro teste
 * que as usa. Estourar o teto ali não reprova só aquele teste: o vitest segue
 * para o próximo enquanto a chamada abandonada continua mexendo no estado
 * compartilhado — e o arquivo inteiro vira flaky, com a culpa no teste errado.
 * O detector de vazamento do `afterEach` é a segunda linha da mesma defesa.
 */
vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });

let seq = 0;
beforeEach(() => {
  h.db.suspensoes = [];
  h.db.auditoria = [];
  h.orgs.length = 0;
  h.subs.length = 0;
  h.admins.length = 0;
  h.reservas.clear();
  h.assinaturas.length = 0;
  h.chamadas.length = 0;
  h.idempotencia.clear();
  h.pausasEfetivas = 0;
  h.retomadasEfetivas = 0;
  h.ordem.length = 0;
  h.emails.length = 0;
  h.falhaEmailClinica = null;
  h.falhaEmailAdmins = null;
  h.sentry.length = 0;
  h.sabotagemStripe = null;
  h.sabotagemRetrieve = null;
  h.falhaCreateSuspensao = null;
  h.falhaUpdateManySuspensao = null;
  h.falhaAuditoriaPara.clear();
  h.seq = 0;
  // Balde novo do rate-limit real a cada teste.
  h.adminUserId = `sus_adm_${++seq}`;
  logErro = vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "info").mockImplementation(() => {});
});

/**
 * DETECTOR DE VAZAMENTO ENTRE TESTES.
 *
 * Toda a sabotagem daqui mora num estado compartilhado (`h`), e o pior modo de
 * falhar de um arquivo assim não é reprovar — é uma promessa SOLTA de um teste
 * continuar rodando durante o seguinte e mover o contador que o seguinte está
 * medindo. O sintoma é uma suite que passa cinco vezes e reprova na sexta, com
 * a culpa recaindo sobre o teste errado.
 *
 * Este `afterEach` cede o event loop uma vez e confere que NADA se mexeu depois
 * do fim do teste. Se alguma coisa se mexeu, a falha aparece no teste que a
 * soltou, com nome — que é a diferença entre um flaky e um achado.
 */
function retrato(): string {
  return JSON.stringify({
    chamadas: h.chamadas.length,
    pausas: h.pausasEfetivas,
    retomadas: h.retomadasEfetivas,
    suspensoes: h.db.suspensoes.length,
    trilha: h.db.auditoria.length,
    emails: h.emails.length,
    sentry: h.sentry.length,
    reservas: h.reservas.size,
  });
}

afterEach(async () => {
  const antes = retrato();
  await new Promise((r) => setTimeout(r, 0));
  expect(
    retrato(),
    "trabalho assíncrono continuou DEPOIS do fim do teste (promessa solta) — " +
      "o próximo teste mediria o resíduo deste",
  ).toBe(antes);
  vi.restoreAllMocks();
});

/* ══════════════════════════════════════════════════════════════════════════
 * CENÁRIO 1 — STRIPE FORA AO SUSPENDER
 *
 * O caso alternativo da SPEC: "banco INTOCADO, clínica ativa e cobrada — o
 * estado de hoje, ruim mas conhecido. Nunca sem acesso e cobrada."
 * ══════════════════════════════════════════════════════════════════════════ */

/*
 * ⚠️ CARIMBOS RELATIVOS A AGORA, nunca datas fixas (B78, segunda metade).
 *
 * `criadoEm` ganhou janela de 10 minutos: carimbo velho só chega à action por
 * replay de payload ou aba parada desde ontem, e nos dois casos a decisão é
 * velha. Data fixa fazia a suíte reprovar com `validation` assim que o relógio
 * passasse — teste que depende do dia em que roda é teste que expira.
 *
 * `agoraMenos(ms)` mantém a INTENÇÃO dos casos (carimbos distintos, ordem entre
 * eles) sem amarrar a suíte a um instante do calendário.
 */
const agoraMenos = (ms: number) => new Date(Date.now() - ms).toISOString();

describe("1. Stripe fora AO SUSPENDER: a clínica continua ativa e o banco intocado", () => {
  it("timeout de rede: 502, nenhuma linha em TenantSuspension, nenhuma trilha", async () => {
    semearClinicaComAssinatura();
    h.sabotagemStripe = timeoutDeRede;

    const r = await suspendTenantAction(payloadSuspender());

    expect(r).toMatchObject({ ok: false, code: "bad_gateway" });
    // A SUSPENSÃO não aconteceu: nem linha, nem `tenant.suspended`.
    expect(h.db.suspensoes).toEqual([]);
    expect(trilhaDe("tenant.suspended")).toEqual([]);
    /*
     * ⚠️ MAS a trilha registra a DÚVIDA (B83), e a mudança é deliberada.
     *
     * Timeout é o único erro em que "falhou" não quer dizer "não aconteceu": o
     * `update` pode ter aplicado e a resposta se perdeu. A versão anterior deste
     * teste exigia trilha VAZIA aqui — ou seja, exigia o silêncio que deixava uma
     * assinatura pausada no Stripe sem registro nenhum do nosso lado.
     */
    const duvida = trilhaDe("tenant.suspension_partial");
    expect(duvida).toHaveLength(1);
    expect(duvida[0]!.metadata).toMatchObject({
      etapa: "stripe",
      cobrancaPausada: "indeterminado",
    });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/pode ter sido aplicada/i);
    // E a reserva do índice não ficou pendurada.
    expect(h.reservas.size).toBe(0);
    // Nada foi pausado na conta.
    expect(h.pausasEfetivas).toBe(0);
    expect(h.assinaturas[0]!.pause_collection).toBeNull();
  });

  it("5xx do Stripe: mesmo desfecho, e o Sentry recebe a exceção", async () => {
    semearClinicaComAssinatura();
    h.sabotagemStripe = erro5xx;

    const r = await suspendTenantAction(payloadSuspender());

    expect(r).toMatchObject({ ok: false, code: "bad_gateway" });
    expect(h.db.suspensoes).toEqual([]);
    expect(h.sentry).toHaveLength(1);
  });

  it("a mensagem diz o estado REAL (nada foi alterado) e não vaza a string do SDK", async () => {
    semearClinicaComAssinatura();
    h.sabotagemStripe = timeoutDeRede;

    const r = await suspendTenantAction(payloadSuspender());

    if (r.ok) throw new Error("deveria ter falhado");
    expect(r.error).toContain("NÃO foi suspensa");
    expect(r.error).toMatch(/continua com acesso/i);
    expect(r.error).not.toContain(TEXTO_CRU_DA_API);
    expect(r.error).not.toMatch(/ETIMEDOUT|api\.stripe\.com|req_/);
  });

  it("nenhum e-mail sai quando a suspensão não aconteceu", async () => {
    semearClinicaComAssinatura();
    h.admins.push({ id: "adm_outro", name: "Outra Pessoa", email: "outra@zyma.app" });
    h.sabotagemStripe = timeoutDeRede;

    await suspendTenantAction(payloadSuspender());

    expect(h.emails).toEqual([]);
  });
});

/* ══════════════════════════════════════════════════════════════════════════
 * CENÁRIO 2 — STRIPE OK, BANCO FALHANDO (o estado meio-aplicado)
 *
 * O que a SPEC exige: `tenant.suspension_partial` com os DOIS ids, Sentry, e a
 * tela com o estado REAL. Nada de sucesso otimista — a família do B70.
 * ══════════════════════════════════════════════════════════════════════════ */

describe("2. Stripe pausou e o banco falhou: trilha parcial, Sentry e erro honesto", () => {
  beforeEach(() => {
    semearClinicaComAssinatura();
    h.falhaCreateSuspensao = new Error("could not connect to server: Connection refused");
  });

  it("a cobrança FOI pausada de verdade, e a action NÃO devolve sucesso", async () => {
    const r = await suspendTenantAction(payloadSuspender());

    expect(r.ok).toBe(false);
    expect(r).toMatchObject({ code: "internal" });
    expect(h.pausasEfetivas).toBe(1);
    expect(h.assinaturas[0]!.pause_collection).toEqual({ behavior: "void" });
    expect(suspensoesAbertas()).toEqual([]);
  });

  it("`tenant.suspension_partial` é gravada COM os dois identificadores", async () => {
    await suspendTenantAction(payloadSuspender());

    const parcial = trilhaDe("tenant.suspension_partial");
    expect(parcial).toHaveLength(1);
    // Identificador 1: a clínica, no alvo da linha.
    expect(parcial[0]!.targetTenantId).toBe(TENANT);
    // Identificador 2: a assinatura que ficou pausada no Stripe.
    expect(parcial[0]!.metadata).toMatchObject({
      stripeSubId: SUB,
      cobrancaPausada: true,
      reason: "VIOLACAO_DOS_TERMOS",
    });
    // E NUNCA a linha que afirmaria uma suspensão que não existe.
    expect(trilhaDe("tenant.suspended")).toEqual([]);
  });

  it("o Sentry recebe a inconsistência, nomeada", async () => {
    await suspendTenantAction(payloadSuspender());

    expect(h.sentry).toHaveLength(1);
    expect(logCompleto()).toMatch(/INCONSIST[ÊE]NCIA/i);
  });

  it("a mensagem da tela diz que a cobrança FOI pausada — o oposto do sucesso otimista", async () => {
    const r = await suspendTenantAction(payloadSuspender());

    if (r.ok) throw new Error("deveria ter falhado");
    // O ponto do B70: quem lê precisa saber que o Stripe MUDOU.
    expect(r.error).toMatch(/cobran[çc]a FOI pausada/i);
    expect(r.error).toMatch(/continua com acesso/i);
    expect(r.error).toMatch(/à m[ãa]o|manual/i);
  });

  it("o `tenantId` NÃO fica reservado: o operador consegue tentar de novo", async () => {
    await suspendTenantAction(payloadSuspender());
    expect(h.reservas.size).toBe(0);

    // Banco de volta; a segunda tentativa (carimbo novo) tem que passar.
    h.falhaCreateSuspensao = null;
    const r = await suspendTenantAction(payloadSuspender({ criadoEm: new Date().toISOString() }));

    expect(r.ok).toBe(true);
    expect(suspensoesAbertas()).toHaveLength(1);
  });
});

/* ══════════════════════════════════════════════════════════════════════════
 * CENÁRIO 3 — A TRILHA DO PARCIAL TAMBÉM FALHANDO
 *
 * Último anel da corrente: se nem a linha de inconsistência entra, tem que
 * sobrar `console.error` NOMEANDO o estado. Só o Sentry sabe — e o log.
 * ══════════════════════════════════════════════════════════════════════════ */

describe("3. O parcial falha E a trilha do parcial falha: sobra console.error nomeado", () => {
  it("o log nomeia a inconsistência crítica, com tenant e assinatura", async () => {
    semearClinicaComAssinatura();
    h.falhaCreateSuspensao = new Error("deadlock detected");
    h.falhaAuditoriaPara.add("tenant.suspension_partial");

    const r = await suspendTenantAction(payloadSuspender());

    expect(r).toMatchObject({ ok: false, code: "internal" });
    // Nada em lugar nenhum do banco.
    expect(h.db.suspensoes).toEqual([]);
    expect(h.db.auditoria).toEqual([]);

    const log = logCompleto();
    expect(log).toMatch(/INCONSIST[ÊE]NCIA CR[ÍI]TICA/i);
    expect(log).toMatch(/suspension_partial/);
    expect(log).toContain(TENANT);
    expect(log).toContain(SUB);
  });

  it("mesmo sem trilha, a cobrança pausada é dita ao operador na tela", async () => {
    semearClinicaComAssinatura();
    h.falhaCreateSuspensao = new Error("deadlock detected");
    h.falhaAuditoriaPara.add("tenant.suspension_partial");

    const r = await suspendTenantAction(payloadSuspender());

    if (r.ok) throw new Error("deveria ter falhado");
    expect(r.error).toMatch(/cobran[çc]a FOI pausada/i);
  });
});

/* ══════════════════════════════════════════════════════════════════════════
 * CENÁRIO 4 — DUPLO-SUBMIT (mesma confirmação, mesmo carimbo)
 *
 * Uma pausa só e uma linha só. O índice único parcial recusa a segunda
 * (P2002 → 409, erro de NEGÓCIO e não 500).
 * ══════════════════════════════════════════════════════════════════════════ */

describe("4. Duplo-submit com o MESMO carimbo: uma pausa, uma linha, 409", () => {
  it("sequencial: a segunda vira conflict, e o Stripe não pausa duas vezes", async () => {
    semearClinicaComAssinatura();
    const p = payloadSuspender();

    const primeira = await suspendTenantAction(p);
    const segunda = await suspendTenantAction(p);

    expect(primeira.ok).toBe(true);
    expect(segunda).toMatchObject({ ok: false, code: "conflict" });
    if (segunda.ok) throw new Error("deveria ter falhado");
    expect(segunda.error).toMatch(/j[áa] est[áa] suspensa/i);

    // UMA linha só.
    expect(h.db.suspensoes).toHaveLength(1);
    expect(trilhaDe("tenant.suspended")).toHaveLength(1);
    // UMA pausa só — a segunda chamada bateu no replay da chave.
    expect(h.pausasEfetivas).toBe(1);
    expect(chamadasDe("subscriptions.update:replay")).toHaveLength(1);
  });

  it("409 é erro de NEGÓCIO: nada de `internal`, e o Sentry não é acionado", async () => {
    semearClinicaComAssinatura();
    const p = payloadSuspender();

    await suspendTenantAction(p);
    h.sentry.length = 0;
    const segunda = await suspendTenantAction(p);

    expect(segunda).toMatchObject({ code: "conflict" });
    expect(segunda).not.toMatchObject({ code: "internal" });
    // Duplo-submit é caminho NORMAL. Escalar para o Sentry treinaria o time a
    // ignorar o alerta que importa.
    expect(h.sentry).toEqual([]);
  });

  it("simultâneo (`Promise.all`): exatamente 1 sucesso + 1 conflito", async () => {
    semearClinicaComAssinatura();
    const p = payloadSuspender();

    const [a, b] = await Promise.all([suspendTenantAction(p), suspendTenantAction(p)]);

    const oks = [a, b].filter((r) => r.ok);
    const conflitos = [a, b].filter((r) => !r.ok && r.code === "conflict");
    expect(oks).toHaveLength(1);
    expect(conflitos).toHaveLength(1);
    expect(h.db.suspensoes).toHaveLength(1);
    expect(h.pausasEfetivas).toBe(1);
  });
});

/* ══════════════════════════════════════════════════════════════════════════
 * CENÁRIO 5 — CONFIRMAÇÃO NOVA DEPOIS DE UMA REATIVAÇÃO
 *
 * Se a chave fosse derivada só do `tenantId`, o Stripe engoliria a segunda
 * suspensão como duplicata e a clínica ficaria SEM ACESSO E SENDO COBRADA — o
 * desfecho exato que a D61 existe para impedir.
 * ══════════════════════════════════════════════════════════════════════════ */

describe("5. Suspender de novo depois de reativar: o Stripe NÃO engole a segunda pausa", () => {
  it("carimbo novo ⇒ chave nova ⇒ segunda pausa REAL", async () => {
    semearClinicaComAssinatura();

    const um = await suspendTenantAction(payloadSuspender({ criadoEm: agoraMenos(180_000) }));
    expect(um.ok).toBe(true);
    expect(h.assinaturas[0]!.pause_collection).toEqual({ behavior: "void" });

    const volta = await reactivateTenantAction(
      payloadReativar({ criadoEm: agoraMenos(120_000) }),
    );
    expect(volta.ok).toBe(true);
    expect(h.assinaturas[0]!.pause_collection).toBeNull();

    // Confirmação NOVA: outro carimbo.
    const dois = await suspendTenantAction(
      payloadSuspender({ criadoEm: agoraMenos(60_000) }),
    );

    expect(dois.ok).toBe(true);
    expect(h.pausasEfetivas).toBe(2);
    expect(h.assinaturas[0]!.pause_collection).toEqual({ behavior: "void" });
    // Nenhuma das três chamadas caiu no replay.
    expect(chamadasDe("subscriptions.update:replay")).toEqual([]);
    // Duas suspensões no histórico, UMA aberta — o histórico é o produto numa
    // denúncia (`restricao_de_modelo` da SPEC).
    expect(h.db.suspensoes).toHaveLength(2);
    expect(suspensoesAbertas()).toHaveLength(1);
  });

  it("prova direta: a chave carrega o carimbo, e não só o `tenantId`", () => {
    const a = suspensionIdempotencyKey("pausar", TENANT, "2026-08-10T12:00:00.000Z");
    const b = suspensionIdempotencyKey("pausar", TENANT, "2026-08-10T14:00:00.000Z");

    expect(a).not.toBe(b);
    expect(a).toContain(TENANT);
    // E pausar ≠ retomar, senão a reativação viraria replay da suspensão.
    expect(suspensionIdempotencyKey("retomar", TENANT, "2026-08-10T12:00:00.000Z")).not.toBe(a);
  });
});

/* ══════════════════════════════════════════════════════════════════════════
 * CENÁRIO 6 — ASSINATURA INEXISTENTE NO STRIPE (`not_found`)
 *
 * NÃO é falha: a suspensão segue, e o metadata registra que seguiu sem pausa.
 * ══════════════════════════════════════════════════════════════════════════ */

describe("6. Assinatura sumiu do Stripe: a suspensão segue, e a trilha diz que seguiu sem pausa", () => {
  beforeEach(() => {
    // A nossa cópia tem o id; a conta do Stripe, não (cancelada / id defasado).
    h.orgs.push({ id: TENANT });
    h.subs.push({ tenantId: TENANT, stripeSubId: "sub_defasado" });
  });

  it("suspende com sucesso e devolve `cobrancaPausada: false`", async () => {
    const r = await suspendTenantAction(payloadSuspender());

    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error("inalcançável");
    expect(r.data.cobrancaPausada).toBe(false);
    expect(suspensoesAbertas()).toHaveLength(1);
    // Tentou de verdade — não é um caminho que pula o Stripe por precaução.
    expect(chamadasDe("subscriptions.update")).toHaveLength(1);
  });

  it("o metadata da trilha registra que NÃO houve pausa", async () => {
    await suspendTenantAction(payloadSuspender());

    const linha = trilhaDe("tenant.suspended")[0]!;
    expect(linha.metadata).toMatchObject({ cobrancaPausada: false, stripeSubId: null });
  });

  it("o e-mail da clínica diz que não havia assinatura para pausar", async () => {
    await suspendTenantAction(payloadSuspender());

    const paraClinica = h.emails.find((e) => !e.to.endsWith("@zyma.app"))!;
    expect(paraClinica.text).toMatch(/N[ãa]o havia assinatura ativa para pausar/i);
    // E nunca afirma uma pausa que não houve.
    expect(paraClinica.text).not.toMatch(/foi PAUSADA/);
  });
});

/* ══════════════════════════════════════════════════════════════════════════
 * B82 FECHADO — O MESMO 404, A CAUSA OPOSTA
 *
 * O cenário 6 acima é o 404 BENIGNO: a assinatura sumiu e o cliente não tem
 * outra. Este é o 404 com a causa contrária — o NOSSO id está defasado (webhook
 * perdido, cliente que cancelou e reassinou) e existe assinatura ATIVA que o 404
 * não menciona.
 *
 * A inferência antiga era "404 no nosso id ⇒ não há cobrança em lugar nenhum". Ela
 * cortava o acesso e deixava a clínica FATURANDO — o desfecho que a ordem dos
 * dois sistemas existe para impedir, chegando pela porta que ninguém olhou.
 * ══════════════════════════════════════════════════════════════════════════ */

describe("B82 fechado: 404 no nosso id, assinatura VIVA na conta", () => {
  beforeEach(() => {
    h.orgs.push({ id: TENANT });
    h.subs.push({ tenantId: TENANT, stripeSubId: "sub_defasado" });
    // A conta tem OUTRA assinatura, que o 404 do id defasado não menciona.
    h.assinaturas.push({ id: "sub_viva", pause_collection: null });
  });

  it("pausa a VIVA em vez de concluir que não há cobrança", async () => {
    const r = await suspendTenantAction(payloadSuspender());

    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error("inalcançável");
    expect(r.data.cobrancaPausada).toBe(true);
    expect(h.assinaturas.find((a) => a.id === "sub_viva")!.pause_collection).toEqual({
      behavior: "void",
    });
    // Perguntou pelo CLIENTE — não chutou a partir do 404.
    expect(chamadasDe("subscriptions.list")).toHaveLength(1);
  });

  it("a linha grava o id que foi de fato pausado, não o defasado", async () => {
    await suspendTenantAction(payloadSuspender());

    // É este id que a reativação vai retomar (o par com o conserto do B85). Se
    // gravasse `sub_defasado`, a reativação erraria o alvo de novo.
    expect(h.db.suspensoes[0]!.stripeSubId).toBe("sub_viva");
  });

  it("e a reativação devolve a cobrança da VIVA", async () => {
    await suspendTenantAction(payloadSuspender());
    const r = await reactivateTenantAction(payloadReativar());

    expect(r.ok).toBe(true);
    expect(h.assinaturas.find((a) => a.id === "sub_viva")!.pause_collection).toBeNull();
  });

  it("mais de uma COBRANDO recusa a suspensão — não escolhe em silêncio", async () => {
    h.assinaturas.push({ id: "sub_outra", pause_collection: null });

    const r = await suspendTenantAction(payloadSuspender());

    /*
     * A versão anterior pausava a primeira, avisava o Sentry e SEGUIA: gravava
     * a suspensão dizendo "cobrança pausada" enquanto a outra continuava
     * faturando. Qual das duas é a legítima é informação que só quem olha a
     * conta tem — e recusar deixa a clínica no estado de hoje (com acesso e
     * sendo cobrada) em vez de sem acesso e cobrada.
     */
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error("inalcançável");
    expect(r.code).toBe("conflict");
    expect(suspensoesAbertas()).toHaveLength(0);
    expect(h.pausasEfetivas).toBe(0);
    /*
     * ⚠️ Era `l.erro.message === "multiplas_assinaturas_cobrando"` — a mensagem
     * exata do `Error` sintético. Passou a reprovar quando o achado **V2** do
     * gate `verificar-seguranca:full` (4ª rodada) mandou `capturarFalha` REDUZIR
     * o erro antes de entregá-lo ao Sentry: a mensagem de um objeto de erro é
     * texto livre e não atravessa mais, porque é nela que o Prisma ecoa a linha
     * lida — e o painel lê `user` e `Organization`.
     *
     * A propriedade que este caso sempre quis: alarme ÚNICO, e quem o abrir
     * consegue nomear a condição. A razão viaja pela frase do call-site.
     */
    expect(h.sentry, "avisou zero vezes, ou avisou duas").toHaveLength(1);
    expect((h.sentry[0]!.erro as Error).message).toMatch(/COBRANDO/);
  });
});

/* ══════════════════════════════════════════════════════════════════════════
 * CENÁRIO 7 — `stripeSubId` NULO (onboarding / INCOMPLETE)
 *
 * Suspende normalmente, sem chamar o Stripe. Tratar como falha deixaria sem
 * suspender justamente quem nunca pagou.
 * ══════════════════════════════════════════════════════════════════════════ */

describe("7. Clínica sem assinatura: suspende sem tocar no Stripe", () => {
  it("`stripeSubId` nulo: sucesso, zero chamadas ao Stripe", async () => {
    semearClinicaComAssinatura(TENANT, null);

    const r = await suspendTenantAction(payloadSuspender());

    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error("inalcançável");
    expect(r.data.cobrancaPausada).toBe(false);
    expect(h.chamadas).toEqual([]);
    expect(suspensoesAbertas()).toHaveLength(1);
    expect(trilhaDe("tenant.suspended")[0]!.metadata).toMatchObject({
      stripeSubId: null,
      cobrancaPausada: false,
    });
  });

  it("clínica sem NENHUMA linha de Subscription: mesmo caminho", async () => {
    h.orgs.push({ id: TENANT }); // sem `subs`

    const r = await suspendTenantAction(payloadSuspender());

    expect(r.ok).toBe(true);
    expect(h.chamadas).toEqual([]);
  });

  it("reativar também não chama o Stripe quando não há assinatura", async () => {
    semearClinicaComAssinatura(TENANT, null);
    await suspendTenantAction(payloadSuspender());
    h.chamadas.length = 0;

    const r = await reactivateTenantAction(payloadReativar());

    expect(r.ok).toBe(true);
    expect(h.chamadas).toEqual([]);
    expect(suspensoesAbertas()).toEqual([]);
  });
});

/* ══════════════════════════════════════════════════════════════════════════
 * CENÁRIO 8 — REATIVAR COM O STRIPE FORA
 *
 * O acesso VOLTA e a action diz que a cobrança continua pausada. O erro precisa
 * ser honesto sobre os DOIS lados.
 * ══════════════════════════════════════════════════════════════════════════ */

describe("8. Reativar com o Stripe fora: acesso volta, cobrança fica, e a tela diz os dois", () => {
  async function suspenderEDerrubarOStripe() {
    semearClinicaComAssinatura();
    await suspendTenantAction(payloadSuspender());
    h.sabotagemStripe = timeoutDeRede;
    return reactivateTenantAction(payloadReativar());
  }

  it("o acesso volta MESMO com a falha (o banco já commitou)", async () => {
    const r = await suspenderEDerrubarOStripe();

    expect(r).toMatchObject({ ok: false, code: "bad_gateway" });
    // A prova de que o acesso voltou: nenhuma suspensão aberta.
    expect(suspensoesAbertas()).toEqual([]);
    expect(h.db.suspensoes[0]!.reactivatedAt).toBeInstanceOf(Date);
    expect(trilhaDe("tenant.reactivated")).toHaveLength(1);
  });

  it("a mensagem é honesta sobre os DOIS lados e diz o que fazer", async () => {
    const r = await suspenderEDerrubarOStripe();

    if (r.ok) throw new Error("deveria ter falhado");
    expect(r.error).toMatch(/acesso .*foi devolvido/i);
    expect(r.error).toMatch(/cobran[çc]a continua pausada/i);
    expect(r.error).toMatch(/painel do Stripe/i);
    expect(r.error).not.toContain(TEXTO_CRU_DA_API);
  });

  it("a assinatura continua pausada na conta, e o Sentry sabe", async () => {
    await suspenderEDerrubarOStripe();

    expect(h.assinaturas[0]!.pause_collection).toEqual({ behavior: "void" });
    expect(h.retomadasEfetivas).toBe(0);
    expect(h.sentry).toHaveLength(1);
  });

  it("o operador consegue reativar de novo? NÃO — e é o esperado (409 pelo CAS)", async () => {
    await suspenderEDerrubarOStripe();
    h.sabotagemStripe = null;

    // ⚠️ O acesso já voltou, então o CAS recusa. Retomar a cobrança é trabalho
    // manual no Stripe — que é exatamente o que a mensagem manda fazer.
    const denovo = await reactivateTenantAction(payloadReativar());

    expect(denovo).toMatchObject({ ok: false, code: "conflict" });
    expect(h.assinaturas[0]!.pause_collection).toEqual({ behavior: "void" });
  });
});

/* ══════════════════════════════════════════════════════════════════════════
 * CENÁRIO 9 — REATIVAR ALGO QUE NÃO ESTÁ SUSPENSO
 *
 * 409 pelo CAS (`updateMany` com `count === 0`), nunca "reativar de novo" em
 * silêncio.
 * ══════════════════════════════════════════════════════════════════════════ */

describe("9. Reativar o que não está suspenso: 409 pelo CAS, nunca em silêncio", () => {
  it("clínica nunca suspensa: conflict, e o Stripe não é chamado", async () => {
    semearClinicaComAssinatura();

    const r = await reactivateTenantAction(payloadReativar());

    expect(r).toMatchObject({ ok: false, code: "conflict" });
    if (r.ok) throw new Error("deveria ter falhado");
    expect(r.error).toMatch(/n[ãa]o est[áa] suspensa/i);
    expect(h.chamadas).toEqual([]);
    expect(h.retomadasEfetivas).toBe(0);
    expect(trilhaDe("tenant.reactivated")).toEqual([]);
  });

  it("duplo-submit de REATIVAR: a segunda é conflict, e não retoma de novo", async () => {
    semearClinicaComAssinatura();
    await suspendTenantAction(payloadSuspender());
    const p = payloadReativar();

    const primeira = await reactivateTenantAction(p);
    const segunda = await reactivateTenantAction(p);

    expect(primeira.ok).toBe(true);
    expect(segunda).toMatchObject({ ok: false, code: "conflict" });
    expect(h.retomadasEfetivas).toBe(1);
    expect(trilhaDe("tenant.reactivated")).toHaveLength(1);
  });

  it("reativar já reativada não escreve segunda linha de trilha", async () => {
    semearClinicaComAssinatura();
    await suspendTenantAction(payloadSuspender());
    await reactivateTenantAction(payloadReativar());
    const antes = h.db.auditoria.length;

    await reactivateTenantAction(payloadReativar({ criadoEm: new Date().toISOString() }));

    expect(h.db.auditoria).toHaveLength(antes);
  });
});

/* ══════════════════════════════════════════════════════════════════════════
 * CENÁRIO 10 — E-MAIL FALHANDO
 *
 * O aviso é o ÚLTIMO passo, e falhar nele não pode desfazer o que já aconteceu
 * nos dois sistemas. Trocar um problema de comunicação por um de acesso seria
 * a pior troca possível.
 * ══════════════════════════════════════════════════════════════════════════ */

describe("10. E-mail falhando: a suspensão, que já aconteceu nos dois sistemas, fica de pé", () => {
  beforeEach(() => {
    semearClinicaComAssinatura();
    h.admins.push({ id: "adm_outro", name: "Outra Pessoa", email: "outra@zyma.app" });
  });

  it("aviso da CLÍNICA falhando: sucesso mesmo assim, e o admin ainda é avisado", async () => {
    h.falhaEmailClinica = new Error("Resend: 503 Service Unavailable");

    const r = await suspendTenantAction(payloadSuspender());

    expect(r.ok).toBe(true);
    expect(suspensoesAbertas()).toHaveLength(1);
    expect(h.pausasEfetivas).toBe(1);
    // O segundo laço NÃO foi engolido pelo primeiro.
    expect(h.emails.map((e) => e.to)).toEqual(["outra@zyma.app"]);
    expect(h.sentry).toHaveLength(1);
  });

  it("aviso dos ADMINS falhando: sucesso mesmo assim, e a clínica ainda é avisada", async () => {
    h.falhaEmailAdmins = new Error("Resend: 429 Too Many Requests");

    const r = await suspendTenantAction(payloadSuspender());

    expect(r.ok).toBe(true);
    expect(suspensoesAbertas()).toHaveLength(1);
    expect(h.emails.map((e) => e.to)).toEqual([`gestor@${TENANT}.exemplo.br`]);
  });

  it("os DOIS avisos falhando: continua sucesso, com dois registros no Sentry", async () => {
    h.falhaEmailClinica = new Error("Resend fora");
    h.falhaEmailAdmins = new Error("Resend fora");

    const r = await suspendTenantAction(payloadSuspender());

    expect(r.ok).toBe(true);
    expect(suspensoesAbertas()).toHaveLength(1);
    expect(h.emails).toEqual([]);
    expect(h.sentry).toHaveLength(2);
  });

  it("resolver QUEM avisar explodindo (o passo antes do envio) também não derruba", async () => {
    h.falhaEmailClinica = new Error("resolver-explodiu");

    const r = await suspendTenantAction(payloadSuspender());

    expect(r.ok).toBe(true);
    expect(suspensoesAbertas()).toHaveLength(1);
  });

  it("CONTA_DE_TESTE: a clínica não é avisada, mas os admins são (D62/D64)", async () => {
    const r = await suspendTenantAction(payloadSuspender({ reason: "CONTA_DE_TESTE" }));

    expect(r.ok).toBe(true);
    expect(h.emails.map((e) => e.to)).toEqual(["outra@zyma.app"]);
  });
});

/* ══════════════════════════════════════════════════════════════════════════
 * A ORDEM — o invariante que os dez cenários existem para proteger
 * ══════════════════════════════════════════════════════════════════════════ */

describe("A ordem dos dois sistemas, observada e não presumida", () => {
  it("suspender: STRIPE antes do banco", async () => {
    semearClinicaComAssinatura();

    await suspendTenantAction(payloadSuspender());

    expect(h.ordem.indexOf("stripe.update")).toBeGreaterThanOrEqual(0);
    expect(h.ordem.indexOf("stripe.update")).toBeLessThan(h.ordem.indexOf("db.create"));
  });

  it("reativar: BANCO antes do Stripe", async () => {
    semearClinicaComAssinatura();
    await suspendTenantAction(payloadSuspender());
    h.ordem.length = 0;

    await reactivateTenantAction(payloadReativar());

    expect(h.ordem.indexOf("db.updateMany")).toBeGreaterThanOrEqual(0);
    expect(h.ordem.indexOf("db.updateMany")).toBeLessThan(h.ordem.indexOf("stripe.update"));
  });

  it("a pausa usa `behavior: void`, e a retomada usa string VAZIA (nunca null)", async () => {
    semearClinicaComAssinatura();

    await suspendTenantAction(payloadSuspender());
    const pausa = chamadasDe("subscriptions.update")[0]!.args[1] as Record<string, unknown>;
    expect(pausa.pause_collection).toEqual({ behavior: "void" });
    // `keep_as_draft` finalizaria as faturas do período pausado na reativação —
    // a D61 adiada, não cumprida.
    expect(JSON.stringify(pausa)).not.toContain("keep_as_draft");

    await reactivateTenantAction(payloadReativar());
    const retoma = chamadasDe("subscriptions.update")[1]!.args[1] as Record<string, unknown>;
    // `null` seria "não mexa neste campo": passaria sem erro e sem efeito.
    expect(retoma.pause_collection).toBe("");
    expect(retoma.pause_collection).not.toBeNull();
  });

  it("a trilha e a suspensão entram JUNTAS: trilha falhando ⇒ nada é gravado", async () => {
    semearClinicaComAssinatura();
    h.falhaAuditoriaPara.add("tenant.suspended");

    const r = await suspendTenantAction(payloadSuspender());

    expect(r.ok).toBe(false);
    // A linha da tabela foi desfeita junto com a trilha — atomicidade real.
    expect(h.db.suspensoes).toEqual([]);
    expect(h.reservas.size).toBe(0);
    // E o Stripe? Pausado. Este é o caminho do CENÁRIO 2, pelo outro gatilho.
    expect(h.pausasEfetivas).toBe(1);
    expect(trilhaDe("tenant.suspension_partial")).toHaveLength(1);
  });

  it("a trilha da REATIVAÇÃO falhando ⇒ o acesso NÃO volta pela metade", async () => {
    semearClinicaComAssinatura();
    await suspendTenantAction(payloadSuspender());
    h.falhaAuditoriaPara.add("tenant.reactivated");

    const r = await reactivateTenantAction(payloadReativar());

    expect(r).toMatchObject({ ok: false, code: "internal" });
    // A suspensão continua ABERTA — o rollback desfez o `updateMany`.
    expect(suspensoesAbertas()).toHaveLength(1);
    // E a cobrança continua pausada, coerente com o acesso ainda cortado.
    expect(h.retomadasEfetivas).toBe(0);
    expect(h.assinaturas[0]!.pause_collection).toEqual({ behavior: "void" });
  });
});

/* ══════════════════════════════════════════════════════════════════════════
 * DADOS SUJOS E TETO — a borda antes dos dois sistemas
 * ══════════════════════════════════════════════════════════════════════════ */

describe("Borda: entrada inválida morre antes de qualquer sistema ser tocado", () => {
  it("motivo fora do enum: 400, e nem o Stripe nem o banco são tocados", async () => {
    semearClinicaComAssinatura();

    const r = await suspendTenantAction(payloadSuspender({ reason: "PORQUE_SIM" }));

    expect(r).toMatchObject({ ok: false, code: "validation" });
    expect(h.chamadas).toEqual([]);
    expect(h.db.suspensoes).toEqual([]);
  });

  it("`caseRef` com prosa (o campo que não pode virar motivo livre): 400", async () => {
    semearClinicaComAssinatura();

    const r = await suspendTenantAction(
      payloadSuspender({ caseRef: "a paciente Maria reclamou do Dr. Silva" }),
    );

    expect(r).toMatchObject({ ok: false, code: "validation" });
    expect(h.chamadas).toEqual([]);
  });

  it("carimbo que não é ISO: 400 — a chave de idempotência não nasce de lixo", async () => {
    semearClinicaComAssinatura();

    const r = await suspendTenantAction(payloadSuspender({ criadoEm: "ontem à tarde" }));

    expect(r).toMatchObject({ ok: false, code: "validation" });
    expect(h.chamadas).toEqual([]);
  });

  it("clínica inexistente: 404 antes de falar com o Stripe", async () => {
    const r = await suspendTenantAction(payloadSuspender({ tenantId: "org_fantasma" }));

    expect(r).toMatchObject({ ok: false, code: "not_found" });
    expect(h.chamadas).toEqual([]);
  });

  it("confirmação NOVA disparada com a primeira ainda em voo: 2 escritas no Stripe, 1 linha", async () => {
    semearClinicaComAssinatura();

    // O operador volta à etapa 1 e reconfirma antes de a primeira responder:
    // carimbos DIFERENTES, logo chaves de idempotência diferentes. O Stripe
    // recebe duas escritas de verdade — e pausar o que já está pausado é
    // inócuo, o que torna este caminho seguro por acidente feliz, não por
    // desenho. Fica sob teste para continuar assim.
    const [a, b] = await Promise.all([
      suspendTenantAction(payloadSuspender({ criadoEm: agoraMenos(30_000) })),
      suspendTenantAction(payloadSuspender({ criadoEm: agoraMenos(25_000) })),
    ]);

    expect([a, b].filter((r) => r.ok)).toHaveLength(1);
    expect([a, b].filter((r) => !r.ok && r.code === "conflict")).toHaveLength(1);
    expect(h.pausasEfetivas).toBe(2);
    expect(chamadasDe("subscriptions.update:replay")).toEqual([]);
    // O que importa: UMA linha, e a assinatura pausada uma vez só no efeito.
    expect(h.db.suspensoes).toHaveLength(1);
    expect(h.assinaturas[0]!.pause_collection).toEqual({ behavior: "void" });
  });

  it("o teto de escrita responde 429 antes de tocar nos dois sistemas", async () => {
    semearClinicaComAssinatura();
    // `ADMIN_COUPON_WRITE_LIMIT` = 10 escritas / 5 min por admin.
    for (let i = 0; i < 10; i += 1) {
      await suspendTenantAction(payloadSuspender({ tenantId: "org_fantasma" }));
    }
    h.chamadas.length = 0;

    const r = await suspendTenantAction(payloadSuspender());

    expect(r).toMatchObject({ ok: false, code: "rate_limit" });
    expect(h.chamadas).toEqual([]);
    expect(h.db.suspensoes).toEqual([]);
  });
});

/* ══════════════════════════════════════════════════════════════════════════
 * B85 FECHADO — A REATIVAÇÃO RETOMA A ASSINATURA QUE **NÓS** PAUSAMOS
 *
 * Este bloco nasceu fora do roteiro da SPEC, descrevendo o defeito: a reativação
 * lia `Subscription.stripeSubId` de novo e retomava "a assinatura de agora". É o
 * modo de falhar que a `risco_razao` do sprint nomeia como um dos dois caros —
 * "pausar a cobrança sem cortar acesso (produto de graça em silêncio)".
 *
 * Enquanto a clínica está suspensa ela não mexe no próprio plano — mas o Stripe
 * mexe: `INADIMPLENCIA` é um dos seis motivos, e é justamente o caso em que a
 * assinatura é cancelada durante a suspensão e a nossa cópia trocada (ou zerada)
 * por webhook. A assinatura que pausamos com `void` ficava pausada para sempre,
 * sem tela nenhuma que mostrasse — porque as telas leem o nosso banco, e nele a
 * clínica está ativa.
 *
 * O CONSERTO: `reactivateTenant` LÊ a linha aberta (`findFirst`), reivindica
 * AQUELA linha pelo `id` (o CAS), e devolve o `stripeSubId` dela. A action retoma
 * esse id e nunca mais consulta a `Subscription` viva.
 *
 * Os testes abaixo eram `it.fails` descrevendo o comportamento correto. Agora são
 * `it` comuns, e a troca é o registro de que o conserto entrou.
 * ══════════════════════════════════════════════════════════════════════════ */

describe("B85 fechado: a reativação retoma a assinatura que a suspensão pausou", () => {
  /** Suspende com `sub_antiga` e simula o webhook trocando a nossa cópia. */
  async function suspenderETrocarAAssinatura(nova: string | null) {
    semearClinicaComAssinatura(TENANT, "sub_antiga");
    await suspendTenantAction(payloadSuspender());
    expect(h.assinaturas[0]!.pause_collection).toEqual({ behavior: "void" });

    if (nova) h.assinaturas.push({ id: nova, pause_collection: null });
    h.subs[0]!.stripeSubId = nova;

    return reactivateTenantAction(payloadReativar());
  }

  it("cópia TROCADA: retoma `sub_antiga`, e não a que o webhook pôs no lugar", async () => {
    const r = await suspenderETrocarAAssinatura("sub_nova");

    expect(r.ok).toBe(true);
    // A linha guardou o id certo o tempo todo — o defeito era não lê-lo.
    expect(h.db.suspensoes[0]!.stripeSubId).toBe("sub_antiga");
    // E é ELA que voltou a faturar.
    expect(h.assinaturas.find((a) => a.id === "sub_antiga")!.pause_collection).toBeNull();
    // A nova nunca foi tocada: ela não estava pausada por nós.
    expect(h.assinaturas.find((a) => a.id === "sub_nova")!.pause_collection).toBeNull();
    expect(chamadasDe("subscriptions.update").map((c) => c.args[0])).toEqual([
      "sub_antiga",
      "sub_antiga",
    ]);
  });

  it("cópia ZERADA: ainda retoma `sub_antiga` — não vira sucesso silencioso", async () => {
    // A pior variante: `Subscription.stripeSubId` virou null durante a suspensão.
    // Antes, a reativação não chamava o Stripe, devolvia `ok: true`, e a
    // assinatura pausada com `void` nunca mais faturava.
    const r = await suspenderETrocarAAssinatura(null);

    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error("inalcançável");
    expect(r.data.cobrancaRetomada).toBe(true);
    expect(h.retomadasEfetivas).toBe(1);
    expect(h.assinaturas.find((a) => a.id === "sub_antiga")!.pause_collection).toBeNull();
  });
});

/* ══════════════════════════════════════════════════════════════════════════
 * B78, EXECUTADO — o carimbo REUSADO faz o Stripe repetir a resposta antiga
 *
 * O gate `verificar-seguranca:full` deste sprint abriu o B78 por LEITURA. Aqui
 * ele é REPRODUZIDO: a conta falsa honra a `idempotencyKey` como o Stripe honra
 * (resposta guardada, operação não executada), e é o único ingrediente que a
 * teoria precisava.
 *
 * O `criadoEm` vem do CLIENTE e é validado só como ISO — sem frescor, sem
 * vínculo com a tentativa. O Stripe retém a chave por 24h. Então basta reenviar
 * o payload da etapa 2 (aba parada, replay da server action) DEPOIS de uma
 * reativação para a sequência abaixo acontecer.
 *
 * ⚠️ O desfecho é o que a D61 existe para proibir, e é o oposto do cenário 5:
 * lá o carimbo NOVO prova que a chave é boa; aqui o carimbo REUSADO prova que
 * ela não protege nada — pausar já é idempotente por natureza, e a chave só
 * consegue transformar um sucesso real num sucesso de mentira.
 * ══════════════════════════════════════════════════════════════════════════ */

describe("B78 fechado: carimbo reusado NÃO produz suspensão que mente", () => {
  /*
   * ⚠️ ESTE BLOCO ERA A REPRODUÇÃO DO BUG. Agora é a prova do conserto, e o
   * histórico fica porque ele explica o que a verificação compra.
   *
   * O DEFEITO: a `idempotencyKey` sai do `criadoEm`, que vem do CLIENTE. O Stripe
   * retém a chave por 24h e REPETE a resposta original SEM EXECUTAR. Então
   * suspender(T1) → reativar → suspender REUSANDO T1 devolvia um 200 antigo; a
   * action concluía "pausada" da ausência de exceção, gravava a suspensão e a
   * trilha — append-only — registrava a afirmação falsa. Clínica SEM acesso e
   * SENDO cobrada, que é o desfecho que a D61 existe para impedir.
   *
   * O CONSERTO: `subscriptions.retrieve` depois do `update`. Leitura não passa
   * pelo cache de idempotência, então ela vê o estado REAL — e o dublê modela
   * isso (ver o `retrieve` do mock).
   */

  /** suspende(T1) → reativa → suspende de novo REUSANDO T1. */
  async function cicloComCarimboReusado() {
    semearClinicaComAssinatura();
    const T1 = agoraMenos(120_000);
    await suspendTenantAction(payloadSuspender({ criadoEm: T1 }));
    await reactivateTenantAction(payloadReativar({ criadoEm: agoraMenos(60_000) }));
    expect(h.assinaturas[0]!.pause_collection).toBeNull(); // cobrança de volta
    return suspendTenantAction(payloadSuspender({ criadoEm: T1 }));
  }

  it("a segunda suspensão é RECUSADA — a action não afirma o que não conferiu", async () => {
    const r = await cicloComCarimboReusado();

    expect(r.ok).toBe(false);
    if (r.ok) throw new Error("inalcançável");
    // O replay ACONTECEU no Stripe (a chave é a mesma)…
    expect(chamadasDe("subscriptions.update:replay")).toHaveLength(1);
    // …e a verificação o pegou: uma pausa efetiva no ciclo, não duas.
    expect(h.pausasEfetivas).toBe(1);
  });

  it("a clínica NÃO fica sem acesso e sendo cobrada (D61)", async () => {
    await cicloComCarimboReusado();

    // O ponto inteiro do conserto: a assinatura segue ATIVA (não pausada) E não
    // há suspensão gravada. Antes, o banco dizia suspensa sobre uma cobrança
    // viva.
    expect(h.assinaturas[0]!.pause_collection).toBeNull();
    expect(trilhaDe("tenant.suspended")).toHaveLength(1); // só a do início
  });
});

/* ══════════════════════════════════════════════════════════════════════════
 * S8-D FECHADO — A ASSINATURA VIVA QUE O `status: "active"` NÃO ENXERGAVA
 *
 * ⚠️ ESTE BLOCO ERA A REPRODUÇÃO DO DEFEITO. Agora prova o conserto: a busca
 * pergunta `status: "all"` e filtra do NOSSO lado pelos quatro que cobram
 * (`active`, `trialing`, `past_due`, `unpaid`).
 *
 * O conserto do B82 pergunta pelo CLIENTE quando o nosso `stripeSubId` dá 404,
 * e está certo em perguntar. O filtro é que é estreito: `subscriptions.list`
 * pede `status: "active"`, e no Stripe `past_due`, `unpaid` e `trialing` são
 * status DIFERENTES de `active` — todos com cobrança viva. `past_due` é a
 * assinatura em RÉGUA DE COBRANÇA: o Stripe está reemitindo a fatura e vai
 * cobrar quando o cartão passar.
 *
 * E o cruzamento não é teórico: `INADIMPLENCIA` é um dos SEIS motivos de
 * suspensão da D62. A clínica que mais provavelmente será suspensa é
 * exatamente a que mais provavelmente está `past_due` — o único caso em que
 * este filtro erra é o caso mais comum da feature.
 *
 * Desfecho: clínica SEM acesso e SENDO cobrada. É a D61 pela terceira porta.
 * ══════════════════════════════════════════════════════════════════════════ */

describe("S8-D fechado: a cobrança viva do inadimplente é encontrada", () => {
  /** Nosso id está defasado; a assinatura que cobra hoje está em `past_due`. */
  function semearInadimplenteComIdDefasado() {
    h.orgs.push({ id: TENANT });
    h.subs.push({ tenantId: TENANT, stripeSubId: "sub_defasada" });
    // `sub_defasada` NÃO existe na conta (404 garantido). A que existe é esta:
    h.assinaturas.push({ id: "sub_em_cobranca", pause_collection: null, status: "past_due" });
  }

  it("a busca pergunta ao Stripe por TODOS os status, e filtra do nosso lado", async () => {
    semearInadimplenteComIdDefasado();
    await suspendTenantAction(payloadSuspender());

    // `subscriptions.list` aceita UM status por chamada; pedir os quatro que
    // cobram seriam quatro chamadas e quatro chances de falhar por um resultado
    // que cabe numa página.
    const [params] = chamadasDe("subscriptions.list")[0]!.args as [{ status?: string }];
    expect(params.status).toBe("all");
  });

  it("o acesso NÃO é cortado sobre uma cobrança viva", async () => {
    semearInadimplenteComIdDefasado();
    await suspendTenantAction(payloadSuspender());

    expect(suspensoesAbertas()).toHaveLength(1);
    // A régua de cobrança do Stripe PAROU antes de o acesso ser cortado.
    expect(h.assinaturas[0]!.pause_collection).toEqual({ behavior: "void" });
    expect(h.pausasEfetivas).toBe(1);
  });

  it("e o e-mail diz a verdade: a cobrança foi pausada", async () => {
    semearInadimplenteComIdDefasado();
    await suspendTenantAction(payloadSuspender());

    const paraClinica = h.emails.find((e) => !e.to.endsWith("@zyma.app"))!;
    expect(paraClinica.text).toContain("PAUSADA");
    expect(paraClinica.text).not.toContain("Não havia assinatura ativa para pausar");
  });

  it("S8-D: a cobrança viva em `past_due` é pausada antes de cortar o acesso", async () => {
    semearInadimplenteComIdDefasado();

    const r = await suspendTenantAction(payloadSuspender());

    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error("inalcançável");
    expect(r.data.cobrancaPausada).toBe(true);
    expect(h.assinaturas[0]!.pause_collection).toEqual({ behavior: "void" });
  });

  it("S8-D: `trialing` (trial que vira cobrança em 14 dias) também é encontrada", async () => {
    h.orgs.push({ id: TENANT });
    h.subs.push({ tenantId: TENANT, stripeSubId: "sub_defasada" });
    h.assinaturas.push({ id: "sub_trial", pause_collection: null, status: "trialing" });

    await suspendTenantAction(payloadSuspender());

    expect(h.assinaturas[0]!.pause_collection).toEqual({ behavior: "void" });
  });

  it("mas `canceled` NÃO é encontrada — ela não cobra, e pausar não faria sentido", async () => {
    h.orgs.push({ id: TENANT });
    h.subs.push({ tenantId: TENANT, stripeSubId: "sub_defasada" });
    h.assinaturas.push({ id: "sub_morta", pause_collection: null, status: "canceled" });

    const r = await suspendTenantAction(payloadSuspender());

    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error("inalcançável");
    expect(r.data.cobrancaPausada).toBe(false);
    expect(h.pausasEfetivas).toBe(0);
  });

  it("a assinatura ATIVA continua sendo encontrada — o conserto do B82 não regride", async () => {
    h.orgs.push({ id: TENANT });
    h.subs.push({ tenantId: TENANT, stripeSubId: "sub_defasada" });
    h.assinaturas.push({ id: "sub_viva", pause_collection: null, status: "active" });

    const r = await suspendTenantAction(payloadSuspender());

    expect(r.ok).toBe(true);
    expect(h.assinaturas[0]!.pause_collection).toEqual({ behavior: "void" });
  });
});

/* ══════════════════════════════════════════════════════════════════════════
 * S8-E FECHADO — A LINHA DA DÚVIDA APONTAVA PARA A ASSINATURA ERRADA
 *
 * O B83 fez o ramo de falha do Stripe gravar `tenant.suspension_partial` com
 * `cobrancaPausada: "indeterminado"`. A linha existe para alguém CONFERIR a
 * assinatura no Stripe depois — é o único registro de que uma pausa pode ter
 * sido aplicada sem resposta.
 *
 * Só que no caminho do B82 há DUAS assinaturas em jogo: a nossa (que deu 404) e
 * a viva do cliente (que a busca encontrou). Se a segunda escrita — a que pode
 * ter aplicado — falha por timeout, o `catch` grava o `stripeSubId` que a
 * variável carrega naquele momento: o DEFASADO. Quem for conferir abre no
 * Stripe exatamente a assinatura que não existe, conclui "não tem nada aqui" e
 * fecha o caso. A viva fica pausada em silêncio.
 * ══════════════════════════════════════════════════════════════════════════ */

describe("S8-E fechado: a dúvida nomeia o id que a operação tocou", () => {
  /** 404 no nosso id, `sub_viva` encontrada, e a SEGUNDA escrita dá timeout. */
  async function timeoutNaSegundaEscrita() {
    h.orgs.push({ id: TENANT });
    h.subs.push({ tenantId: TENANT, stripeSubId: "sub_defasada" });
    h.assinaturas.push({ id: "sub_viva", pause_collection: null });

    let escritas = 0;
    h.sabotagemStripe = () => {
      escritas += 1;
      // A 1ª cai no 404 natural do dublê (a `sub_defasada` não existe).
      return escritas >= 2 ? timeoutDeRede() : null;
    };

    return suspendTenantAction(payloadSuspender());
  }

  it("as DUAS escritas aconteceram, e a segunda foi na assinatura viva", async () => {
    await timeoutNaSegundaEscrita();

    const updates = chamadasDe("subscriptions.update");
    expect(updates).toHaveLength(2);
    expect(updates[1]!.args[0]).toBe("sub_viva");
  });

  it("a suspensão é recusada com o banco intocado — o lado seguro", async () => {
    const r = await timeoutNaSegundaEscrita();

    expect(r.ok).toBe(false);
    if (r.ok) throw new Error("inalcançável");
    expect(r.code).toBe("bad_gateway");
    expect(suspensoesAbertas()).toHaveLength(0);
  });

  it("a linha da dúvida É gravada (o B83 funciona) — com a etapa `stripe`", async () => {
    await timeoutNaSegundaEscrita();

    const parcial = trilhaDe("tenant.suspension_partial");
    expect(parcial).toHaveLength(1);
    const meta = parcial[0]!.metadata as Record<string, unknown>;
    expect(meta.etapa).toBe("stripe");
    expect(meta.cobrancaPausada).toBe("indeterminado");
  });

  it("S8-E: a dúvida nomeia a assinatura que a operação de fato tocou", async () => {
    await timeoutNaSegundaEscrita();

    const meta = trilhaDe("tenant.suspension_partial")[0]!.metadata as Record<string, unknown>;
    expect(meta.stripeSubId).toBe("sub_viva");
  });

  it("S8-E: o Sentry também recebe o id certo", async () => {
    await timeoutNaSegundaEscrita();

    const contextos = JSON.stringify(h.sentry.map((s) => s.contexto));
    expect(contextos).toContain("sub_viva");
  });
});

/* ══════════════════════════════════════════════════════════════════════════
 * ⚠️ ACHADO S8-F — A LEITURA DE VOLTA NÃO TEM O BACKOFF QUE TODA LEITURA
 *    DESTE ARQUIVO TEM
 *
 * `comRetryDeLeitura` existe em `stripe-admin.ts` e envolve TODAS as leituras
 * do módulo (lista de cupons, busca por código, varredura), com o argumento
 * escrito no docblock: rate limit e indisponibilidade são transitórios, e
 * leitura é idempotente por natureza.
 *
 * O `retrieve` do conserto do B78 ficou de fora. E ele não é uma leitura
 * qualquer: é a que decide se uma ESCRITA JÁ APLICADA será registrada. Um único
 * 429 — numa conta cujo rate limit o checkout dos clientes divide com o painel
 * — transforma uma pausa REAL em suspensão recusada.
 *
 * O desfecho é do lado seguro (clínica com acesso), e a dúvida É registrada:
 * por isso é 🔵, e não 🔴. O que custa é o outro lado do B83 — a assinatura fica
 * pausada de verdade, produto de graça, esperando alguém ler a trilha.
 * ══════════════════════════════════════════════════════════════════════════ */

describe("ACHADO S8-F: um 429 na confirmação joga fora uma pausa que aconteceu", () => {
  function rateLimitNaConfirmacao() {
    semearClinicaComAssinatura();
    h.sabotagemRetrieve = () => {
      const e = new Error("Too many requests (request-id req_sus_429)");
      Object.assign(e, { rawType: "rate_limit", statusCode: 429 });
      return e;
    };
    return suspendTenantAction(payloadSuspender());
  }

  it("a pausa ACONTECEU de verdade na conta", async () => {
    await rateLimitNaConfirmacao();

    expect(h.pausasEfetivas).toBe(1);
    expect(h.assinaturas[0]!.pause_collection).toEqual({ behavior: "void" });
  });

  it("⚠️ e mesmo assim a clínica NÃO é suspensa — produto de graça até alguém ler a trilha", async () => {
    const r = await rateLimitNaConfirmacao();

    expect(r.ok).toBe(false);
    expect(suspensoesAbertas()).toHaveLength(0);
  });

  it("a dúvida do B83 cobre este caso (o `kind` é `rate_limit`)", async () => {
    await rateLimitNaConfirmacao();

    const meta = trilhaDe("tenant.suspension_partial")[0]!.metadata as Record<string, unknown>;
    expect(meta.kind).toBe("rate_limit");
    expect(meta.cobrancaPausada).toBe("indeterminado");
  });

  it("⚠️ a confirmação é tentada UMA vez só — sem o backoff das outras leituras", async () => {
    await rateLimitNaConfirmacao();

    expect(chamadasDe("subscriptions.retrieve")).toHaveLength(1);
  });

  it.fails("S8-F: a leitura de confirmação repete no 429, como toda leitura do módulo", async () => {
    await rateLimitNaConfirmacao();

    expect(chamadasDe("subscriptions.retrieve").length).toBeGreaterThan(1);
  });

  it.fails("S8-F: com a repetição, a suspensão que pausou de verdade é gravada", async () => {
    semearClinicaComAssinatura();
    let leituras = 0;
    h.sabotagemRetrieve = () => {
      leituras += 1;
      if (leituras > 1) return null; // a segunda tentativa passaria
      const e = new Error("Too many requests");
      Object.assign(e, { rawType: "rate_limit", statusCode: 429 });
      return e;
    };

    const r = await suspendTenantAction(payloadSuspender());
    expect(r.ok).toBe(true);
  });
});

/* ══════════════════════════════════════════════════════════════════════════
 * ⚠️ ACHADO S8-G — A REATIVAÇÃO AFIRMA O QUE NÃO CONFERIU, E NÃO REGISTRA A
 *    DÚVIDA
 *
 * A suspensão aprendeu a diferença entre "não aconteceu" e "não sei" (B83): a
 * mensagem manda CONFERIR e a trilha grava `tenant.suspension_partial`.
 *
 * A reativação ficou na versão anterior desse raciocínio. Quando o `update` de
 * retomada dá timeout — podendo ter aplicado —, ela afirma na tela que "a
 * cobrança CONTINUA pausada" e manda retomar à mão. Se a retomada tiver
 * aplicado, o operador vai ao Stripe, encontra a assinatura já ativa e aprende
 * a não confiar na mensagem. E não sobra registro nenhum do meio-caminho: a
 * trilha da reativação já foi gravada como sucesso, e nenhuma linha de dúvida a
 * acompanha.
 *
 * O lado do dano é o brando (clínica COM acesso), por isso 🔵 — mas é a mesma
 * classe do B70 e do B83: afirmar o que não se conferiu.
 * ══════════════════════════════════════════════════════════════════════════ */

describe("ACHADO S8-G: a reativação não distingue 'não retomou' de 'não sei'", () => {
  async function timeoutNaRetomada() {
    semearClinicaComAssinatura();
    await suspendTenantAction(payloadSuspender({ criadoEm: agoraMenos(120_000) }));
    h.sabotagemStripe = timeoutDeRede;
    return reactivateTenantAction(payloadReativar());
  }

  it("o acesso volta (o banco commitou primeiro) e a tela devolve 502", async () => {
    const r = await timeoutNaRetomada();

    expect(r.ok).toBe(false);
    if (r.ok) throw new Error("inalcançável");
    expect(r.code).toBe("bad_gateway");
    expect(suspensoesAbertas()).toHaveLength(0);
  });

  it("⚠️ a mensagem AFIRMA que a cobrança continua pausada — fato que ninguém conferiu", async () => {
    const r = await timeoutNaRetomada();

    if (r.ok) throw new Error("inalcançável");
    expect(r.error).toContain("continua pausada");
    // A mensagem gêmea do lado da suspensão diz "pode ter sido aplicada".
    expect(r.error).not.toContain("pode ter");
  });

  it("⚠️ e NENHUMA linha de dúvida é gravada — só o Sentry sabe", async () => {
    await timeoutNaRetomada();

    expect(trilhaDe("tenant.suspension_partial")).toHaveLength(0);
    expect(trilhaDe("tenant.reactivation_partial")).toHaveLength(0);
    expect(h.sentry.length).toBeGreaterThan(0);
  });

  it.fails("S8-G: o meio-caminho da reativação vira linha na trilha, como o da suspensão", async () => {
    await timeoutNaRetomada();

    const duvida = [
      ...trilhaDe("tenant.suspension_partial"),
      ...trilhaDe("tenant.reactivation_partial"),
    ];
    expect(duvida).toHaveLength(1);
  });

  it.fails("S8-G: a mensagem não afirma o estado do Stripe quando a resposta se perdeu", async () => {
    const r = await timeoutNaRetomada();

    if (r.ok) throw new Error("inalcançável");
    expect(r.error).toMatch(/pode ter|confira|não foi possível confirmar/i);
  });

  it("recusa por PERMISSÃO é diferente: aí a cobrança NÃO foi retomada mesmo", async () => {
    semearClinicaComAssinatura();
    await suspendTenantAction(payloadSuspender({ criadoEm: agoraMenos(120_000) }));
    h.sabotagemStripe = () => {
      const e = new Error("permissão insuficiente");
      Object.assign(e, { rawType: "authentication_error", statusCode: 403 });
      return e;
    };

    const r = await reactivateTenantAction(payloadReativar());

    expect(r.ok).toBe(false);
    expect(h.assinaturas[0]!.pause_collection).toEqual({ behavior: "void" });
  });
});
