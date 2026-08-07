import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * SABOTAGEM DAS SERVER ACTIONS DOS AVISOS (SPEC-ADMIN-OPERACAO Sprint 2, 2.1/2.2).
 *
 * ─────────────────────────────────────────────────────────────────────────
 * POR QUE ESTE ARQUIVO EXISTE, E POR QUE ELE PODE EXISTIR
 *
 * O `vitest.config.ts` diz que nada aqui importa `business-data-access.ts`,
 * porque ele carrega `server-only` e o cliente do Prisma. Isso continua valendo
 * para o CAMINHO FELIZ — mas os casos alternativos deste sprint são todos de
 * MÁQUINA DE ESTADO e de código de erro, e nenhum deles se prova lendo o
 * arquivo: "publicar duas vezes é 422", "arquivar arquivado é 422",
 * "auditoria falhou ⇒ a escrita NÃO acontece". Conferidos à mão, os três passam
 * hoje e ninguém sabe deles na terça-feira seguinte.
 *
 * A técnica é a mesma já usada em `apps/web/test/announcements-fanout.test.ts`:
 * `server-only` vira um módulo vazio e `@repo/db` vira um dublê. NENHUM banco é
 * tocado — o teste continua rodando no runner de sempre, sem `RUN_DB_TESTS`.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * O DUBLÊ IMITA A TRANSAÇÃO DE VERDADE, E ISSO É O PONTO
 *
 * `prisma.$transaction(fn)` aqui trabalha sobre uma CÓPIA do estado e só a
 * publica se `fn` resolver. Um dublê que escrevesse direto no estado passaria no
 * teste de fail-closed sem provar nada: a escrita "sumiria" só porque o erro
 * subiu, e não porque a transação desfez. A garantia que a SPEC pede — auditoria
 * e escrita na MESMA transação — só é testável se o rollback existir no dublê.
 */

/* ── Estado do banco falso ────────────────────────────────────────────────── */

interface AvisoFalso {
  id: string;
  title: string;
  body: string;
  linkLabel: string | null;
  linkUrl: string | null;
  kind: string;
  audience: unknown;
  state: "RASCUNHO" | "PUBLICADO" | "ARQUIVADO";
  startsAt: Date;
  endsAt: Date | null;
  createdByAdminId: string;
  createdAt: Date;
}

interface AuditoriaFalsa {
  adminUserId: string;
  action: string;
  metadata: unknown;
}

interface EstadoDb {
  avisos: AvisoFalso[];
  auditoria: AuditoriaFalsa[];
}

const h = vi.hoisted(() => ({
  db: { avisos: [], auditoria: [] } as EstadoDb,
  orgs: [] as { id: string }[],
  subs: [] as { tenantId: string; plan: string | null; status: string | null }[],
  /** Sabotagem: a gravação da trilha explode. */
  falhaAuditoria: null as Error | null,
  /** Sabotagem: a escrita do aviso explode DEPOIS da auditoria. */
  falhaEscrita: null as Error | null,
  seq: 0,
}));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/lib/admin-context", () => ({
  requireAdminContext: async () => ({ adminUserId: "adm_1", email: "op@zyma.app" }),
}));

vi.mock("@repo/db", () => {
  const clone = (e: EstadoDb): EstadoDb => ({
    avisos: e.avisos.map((a) => ({ ...a })),
    auditoria: e.auditoria.map((x) => ({ ...x })),
  });

  /** As operações que as funções de aviso usam, ligadas a um estado qualquer. */
  const clienteSobre = (estado: EstadoDb) => ({
    announcement: {
      findUnique: async ({ where }: { where: { id: string } }) =>
        estado.avisos.find((a) => a.id === where.id) ?? null,
      findMany: async ({ where }: { where?: { state?: string } } = {}) =>
        estado.avisos.filter((a) => (where?.state ? a.state === where.state : true)),
      count: async () => estado.avisos.length,
      create: async ({ data }: { data: Omit<AvisoFalso, "id" | "createdAt"> }) => {
        if (h.falhaEscrita) throw h.falhaEscrita;
        const novo: AvisoFalso = {
          ...data,
          id: `av_${++h.seq}`,
          state: data.state ?? "RASCUNHO",
          createdAt: new Date(),
        };
        estado.avisos.push(novo);
        return novo;
      },
      update: async ({ where, data }: { where: { id: string }; data: Partial<AvisoFalso> }) => {
        if (h.falhaEscrita) throw h.falhaEscrita;
        const alvo = estado.avisos.find((a) => a.id === where.id);
        if (!alvo) throw new Error("registro não encontrado");
        Object.assign(alvo, data);
        return alvo;
      },
    },
    announcementRead: {
      groupBy: async () => [],
    },
    organization: { findMany: async () => h.orgs.map((o) => ({ ...o })) },
    subscription: { findMany: async () => h.subs.map((s) => ({ ...s })) },
    adminAuditLog: {
      create: async ({ data }: { data: AuditoriaFalsa }) => {
        if (h.falhaAuditoria) throw h.falhaAuditoria;
        estado.auditoria.push({ ...data });
        return data;
      },
    },
  });

  const base = clienteSobre(h.db);

  return {
    Prisma: {},
    prisma: {
      ...base,
      /**
       * Transação de verdade em miniatura: roda sobre uma cópia e só troca o
       * estado real se o callback resolver. Erro dentro ⇒ NADA persiste.
       */
      $transaction: async <T,>(fn: (tx: ReturnType<typeof clienteSobre>) => Promise<T>) => {
        const rascunho = clone(h.db);
        const r = await fn(clienteSobre(rascunho));
        h.db.avisos = rascunho.avisos;
        h.db.auditoria = rascunho.auditoria;
        return r;
      },
    },
  };
});

const {
  archiveAnnouncement,
  countAnnouncementReach,
  publishAnnouncement,
  saveAnnouncement,
} = await import("@/lib/actions/announcements");

/* ── Fixtures ─────────────────────────────────────────────────────────────── */

const ONTEM = new Date(Date.now() - 24 * 3600_000);
const AMANHA = new Date(Date.now() + 24 * 3600_000);
const DEPOIS = new Date(Date.now() + 48 * 3600_000);

/** Payload válido do editor — o ponto de partida de toda sabotagem. */
function payload(over: Record<string, unknown> = {}) {
  return {
    id: null,
    title: "Manutenção programada",
    body: "O sistema fica fora do ar no domingo, das 2h às 4h.",
    linkLabel: null,
    linkUrl: null,
    kind: "MANUTENCAO",
    audience: { tipo: "TODOS" },
    startsAt: AMANHA.toISOString(),
    endsAt: null,
    ...over,
  };
}

function semear(over: Partial<AvisoFalso> = {}): AvisoFalso {
  const a: AvisoFalso = {
    id: `av_${++h.seq}`,
    title: "Aviso",
    body: "Corpo do aviso com tamanho suficiente.",
    linkLabel: null,
    linkUrl: null,
    kind: "AVISO",
    audience: { tipo: "TODOS" },
    state: "RASCUNHO",
    startsAt: ONTEM,
    endsAt: null,
    createdByAdminId: "adm_1",
    createdAt: ONTEM,
    ...over,
  };
  h.db.avisos.push(a);
  return a;
}

beforeEach(() => {
  h.db = { avisos: [], auditoria: [] };
  h.orgs = [{ id: "org_1" }, { id: "org_2" }, { id: "org_3" }];
  h.subs = [
    { tenantId: "org_1", plan: "SOLO", status: "ACTIVE" },
    { tenantId: "org_2", plan: "PRO", status: "PAST_DUE" },
    // org_3 em onboarding: sem assinatura, só alcançada por TODOS.
  ];
  h.falhaAuditoria = null;
  h.falhaEscrita = null;
  h.seq = 0;
});

/* ── 400 × 422: os dois erros que é fácil achatar ─────────────────────────── */

describe("endsAt < startsAt é 422 (unprocessable), NUNCA 400", () => {
  it("fim antes do início é recusado como unprocessable", async () => {
    const r = await saveAnnouncement(
      payload({ startsAt: DEPOIS.toISOString(), endsAt: AMANHA.toISOString() }),
    );
    expect(r.ok).toBe(false);
    if (r.ok) return;
    // A distinção importa: 400 faria a UI dizer "campo inválido" para um
    // formulário em que nenhum campo está inválido — as duas datas são datas.
    expect(r.code).toBe("unprocessable");
    expect(r.code).not.toBe("validation");
  });

  it("fim IGUAL ao início também é 422 — o fim é exclusivo, nasceria invisível", async () => {
    const r = await saveAnnouncement(
      payload({ startsAt: AMANHA.toISOString(), endsAt: AMANHA.toISOString() }),
    );
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.code).toBe("unprocessable");
  });

  it("nada é gravado quando o 422 dispara — nem aviso, nem trilha", async () => {
    await saveAnnouncement(
      payload({ startsAt: DEPOIS.toISOString(), endsAt: AMANHA.toISOString() }),
    );
    expect(h.db.avisos).toHaveLength(0);
    expect(h.db.auditoria).toHaveLength(0);
  });

  it("fim DEPOIS do início passa", async () => {
    const r = await saveAnnouncement(
      payload({ startsAt: AMANHA.toISOString(), endsAt: DEPOIS.toISOString() }),
    );
    expect(r.ok).toBe(true);
  });
});

describe("forma errada é 400 (validation)", () => {
  it("corpo vazio é recusado POR CAMPO, não num alerta genérico", async () => {
    // A SPEC é literal: "E se o corpo estiver vazio: erro por campo, não alert
    // genérico". A action devolve `campos`, e a mensagem do corpo fica ligada
    // ao `<Textarea>` por `aria-describedby` no editor.
    const r = await saveAnnouncement(payload({ body: "" }));
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.code).toBe("validation");
    expect(r.campos.body).toMatch(/caracteres/i);
    expect(h.db.avisos).toHaveLength(0);
  });

  it("TODAS as issues voltam de uma vez, não só a primeira", async () => {
    // Sem isto, quem erra título E corpo conserta um, reenvia, e só então
    // descobre o outro — dois round-trips para um formulário só.
    const r = await saveAnnouncement(payload({ title: "ab", body: "" }));
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.campos.title).toBeDefined();
    expect(r.campos.body).toBeDefined();
  });

  it("o par de link quebrado acende o campo que falta", async () => {
    const semRotulo = await saveAnnouncement(
      payload({ linkUrl: "https://status.exemplo.com", linkLabel: null }),
    );
    expect(semRotulo.ok).toBe(false);
    if (!semRotulo.ok) expect(semRotulo.campos.linkLabel).toBeDefined();

    const semUrl = await saveAnnouncement(payload({ linkLabel: "Ver status", linkUrl: null }));
    expect(semUrl.ok).toBe(false);
    if (!semUrl.ok) expect(semUrl.campos.linkUrl).toBeDefined();
  });

  it("erro que NÃO é de forma vem sem campos — a frase geral é tudo que há", async () => {
    // 422: as duas datas são válidas, o que não fecha é a relação entre elas.
    // O campo `endsAt` acende (é o que a pessoa mexe) e a explicação completa
    // fica no alerta do topo, porque não cabe embaixo do input.
    const r = await saveAnnouncement(
      payload({ startsAt: "2026-08-10T00:00:00.000Z", endsAt: "2026-08-01T00:00:00.000Z" }),
    );
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.code).toBe("unprocessable");
    expect(r.campos.endsAt).toBeDefined();
    expect(r.error).toMatch(/depois do início/i);
  });

  it("corpo só com espaços é vazio — o trim vem antes do mínimo", async () => {
    const r = await saveAnnouncement(payload({ body: "            " }));
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.code).toBe("validation");
  });

  it("audiência PLANO sem nenhum plano marcado é recusada (não vira 'ninguém')", async () => {
    const r = await saveAnnouncement(payload({ audience: { tipo: "PLANO", planos: [] } }));
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.code).toBe("validation");
  });

  it("audiência de tipo desconhecido é recusada inteira", async () => {
    const r = await saveAnnouncement(payload({ audience: { tipo: "REGIAO", uf: ["SP"] } }));
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.code).toBe("validation");
  });

  it("link javascript: é recusado na escrita", async () => {
    const r = await saveAnnouncement(
      payload({ linkLabel: "Clique", linkUrl: "javascript:alert(1)" }),
    );
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.code).toBe("validation");
    expect(h.db.avisos).toHaveLength(0);
  });

  it("link http: (sem TLS) é recusado", async () => {
    const r = await saveAnnouncement(
      payload({ linkLabel: "Status", linkUrl: "http://status.exemplo.com" }),
    );
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.code).toBe("validation");
  });

  it("URL sem rótulo é recusada (o par anda junto)", async () => {
    const r = await saveAnnouncement(payload({ linkUrl: "https://status.exemplo.com" }));
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.code).toBe("validation");
  });

  /**
   * O FORMATO do erro, que é o contrato de que o editor depende.
   *
   * (Este teste substitui um que descrevia o comportamento ANTERIOR ao erro por
   * campo — as asserções continuavam passando, mas o nome dizia o oposto do que
   * o código faz hoje. Teste cujo nome mente é pior que teste ausente: ele
   * documenta errado e ninguém desconfia porque está verde.)
   *
   * Duas garantias:
   *   · erro de FORMA vem com `campos` preenchido, e a frase geral some — o
   *     "Confira os campos destacados" seria ruído em cima dos campos já
   *     destacados, e o editor usa exatamente essa distinção para decidir se
   *     mostra o alerta do topo;
   *   · erro que NÃO é de forma vem com `campos` VAZIO e uma frase — não há
   *     campo a destacar quando o aviso sumiu do banco.
   */
  it("erro de forma: `campos` preenchido, uma mensagem por campo", async () => {
    const r = await saveAnnouncement(payload({ title: "x", body: "" }));
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.code).toBe("validation");
    expect(Object.keys(r.campos).sort()).toEqual(["body", "title"]);
    expect(typeof r.campos.title).toBe("string");
    expect(typeof r.campos.body).toBe("string");
    expect(typeof r.error).toBe("string");
  });

  it("erro que NÃO é de forma: `campos` vazio e só a frase", async () => {
    const r = await saveAnnouncement(payload({ id: "av_fantasma" }));
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.code).toBe("not_found");
    expect(r.campos).toEqual({});
    expect(r.error).toMatch(/não existe/i);
  });

  it("o 422 de data aponta o campo E mantém a explicação geral", async () => {
    const r = await saveAnnouncement(
      payload({ startsAt: DEPOIS.toISOString(), endsAt: AMANHA.toISOString() }),
    );
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.code).toBe("unprocessable");
    // O campo que a pessoa precisa mexer…
    expect(r.campos.endsAt).toMatch(/depois do início/i);
    // …e a explicação, que não caberia embaixo dele.
    expect(r.error).toMatch(/nunca aparece/i);
  });
});

/* ── Máquina de estado: publicar e arquivar ───────────────────────────────── */

describe("publicar", () => {
  it("rascunho → publicado, com a contagem de clínicas alcançadas", async () => {
    const a = semear();
    const r = await publishAnnouncement({ id: a.id });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.clinicasAlcancadas).toBe(3); // TODOS = as três clínicas
    expect(h.db.avisos[0]?.state).toBe("PUBLICADO");
  });

  it("publicar DUAS VEZES é 422 na segunda — não um no-op silencioso", async () => {
    const a = semear();
    expect((await publishAnnouncement({ id: a.id })).ok).toBe(true);

    const r = await publishAnnouncement({ id: a.id });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.code).toBe("unprocessable");
    expect(r.error).toMatch(/já está publicado/i);
  });

  it("publicar ARQUIVADO é 422 — arquivar é decisão, não rascunho", async () => {
    const a = semear({ state: "ARQUIVADO" });
    const r = await publishAnnouncement({ id: a.id });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.code).toBe("unprocessable");
    expect(r.error).toMatch(/arquivado/i);
    expect(h.db.avisos[0]?.state).toBe("ARQUIVADO");
  });

  it("id que não existe é 404, não 500", async () => {
    const r = await publishAnnouncement({ id: "av_fantasma" });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.code).toBe("not_found");
  });

  it("id ausente é 400", async () => {
    const r = await publishAnnouncement({});
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.code).toBe("validation");
  });

  it("audiência que não alcança NINGUÉM publica assim mesmo, com contagem 0", async () => {
    // Nenhuma clínica está CANCELED nas fixtures.
    const a = semear({ audience: { tipo: "STATUS_ASSINATURA", status: ["CANCELED"] } });
    const r = await publishAnnouncement({ id: a.id });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.clinicasAlcancadas).toBe(0);
    expect(h.db.avisos[0]?.state).toBe("PUBLICADO");
  });

  it("audiência ILEGÍVEL no banco publica com contagem 0 em vez de estourar", async () => {
    const a = semear({ audience: { tipo: "REGIAO" } });
    const r = await publishAnnouncement({ id: a.id });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.clinicasAlcancadas).toBe(0);
  });
});

describe("arquivar", () => {
  it("publicado → arquivado, e a LINHA permanece", async () => {
    const a = semear({ state: "PUBLICADO" });
    const r = await archiveAnnouncement({ id: a.id });
    expect(r.ok).toBe(true);
    expect(h.db.avisos).toHaveLength(1);
    expect(h.db.avisos[0]?.state).toBe("ARQUIVADO");
  });

  it("arquivar RASCUNHO é permitido — é como se aposenta um rascunho", async () => {
    const a = semear({ state: "RASCUNHO" });
    expect((await archiveAnnouncement({ id: a.id })).ok).toBe(true);
    expect(h.db.avisos[0]?.state).toBe("ARQUIVADO");
  });

  it("arquivar JÁ ARQUIVADO é 422", async () => {
    const a = semear({ state: "ARQUIVADO" });
    const r = await archiveAnnouncement({ id: a.id });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.code).toBe("unprocessable");
  });

  it("arquivar o que não existe é 404, não 500", async () => {
    const r = await archiveAnnouncement({ id: "av_fantasma" });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.code).toBe("not_found");
  });
});

/* ── Fail-closed: sem auditoria, sem escrita (G3 / invariante 8) ──────────── */

describe("auditoria falhou ⇒ a escrita NÃO acontece", () => {
  it("criar: nem o aviso nem a trilha sobram", async () => {
    h.falhaAuditoria = new Error("AdminAuditLog indisponível");
    const r = await saveAnnouncement(payload());
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.code).toBe("internal");
    expect(h.db.avisos).toHaveLength(0);
    expect(h.db.auditoria).toHaveLength(0);
  });

  it("editar: o aviso continua EXATAMENTE como estava", async () => {
    const a = semear({ title: "Título original" });
    h.falhaAuditoria = new Error("AdminAuditLog indisponível");

    const r = await saveAnnouncement(payload({ id: a.id, title: "Título novo" }));
    expect(r.ok).toBe(false);
    expect(h.db.avisos[0]?.title).toBe("Título original");
    expect(h.db.auditoria).toHaveLength(0);
  });

  it("publicar: o estado continua RASCUNHO", async () => {
    const a = semear();
    h.falhaAuditoria = new Error("AdminAuditLog indisponível");

    const r = await publishAnnouncement({ id: a.id });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.code).toBe("internal");
    expect(h.db.avisos[0]?.state).toBe("RASCUNHO");
  });

  it("arquivar: o aviso continua no ar", async () => {
    const a = semear({ state: "PUBLICADO" });
    h.falhaAuditoria = new Error("AdminAuditLog indisponível");

    const r = await archiveAnnouncement({ id: a.id });
    expect(r.ok).toBe(false);
    expect(h.db.avisos[0]?.state).toBe("PUBLICADO");
  });

  it("o contrário também vale: a escrita falhou ⇒ a trilha não fica órfã", async () => {
    h.falhaEscrita = new Error("deadlock");
    const r = await saveAnnouncement(payload());
    expect(r.ok).toBe(false);
    expect(h.db.auditoria).toHaveLength(0);
  });

  it("a mensagem de erro NÃO vaza o motivo interno para a tela", async () => {
    h.falhaAuditoria = new Error("relation \"AdminAuditLog\" does not exist");
    const r = await saveAnnouncement(payload());
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error).not.toMatch(/AdminAuditLog|relation/i);
  });
});

/* ── Trilha: toda ação aparece, com a ação certa ──────────────────────────── */

describe("trilha de auditoria", () => {
  it("criar, editar, publicar e arquivar deixam quatro linhas distintas", async () => {
    const criado = await saveAnnouncement(payload());
    expect(criado.ok).toBe(true);
    if (!criado.ok) return;
    const id = criado.data.id;

    await saveAnnouncement(payload({ id, title: "Corrigido" }));
    await publishAnnouncement({ id });
    await archiveAnnouncement({ id });

    expect(h.db.auditoria.map((l) => l.action)).toEqual([
      "announcement.created",
      "announcement.updated",
      "announcement.published",
      "announcement.archived",
    ]);
    expect(h.db.auditoria.every((l) => l.adminUserId === "adm_1")).toBe(true);
  });

  it("o CORPO do aviso não vai para a trilha (ela é append-only e vive para sempre)", async () => {
    const corpo = "Texto longo que não precisa ser copiado na auditoria.";
    await saveAnnouncement(payload({ body: corpo }));
    expect(JSON.stringify(h.db.auditoria)).not.toContain(corpo);
  });

  it("o LINK vai inteiro para a trilha — é o campo que um admin usaria para phishing", async () => {
    await saveAnnouncement(
      payload({ linkLabel: "Status", linkUrl: "https://status.exemplo.com/incidente" }),
    );
    expect(JSON.stringify(h.db.auditoria)).toContain("https://status.exemplo.com/incidente");
  });

  it("editar aviso PUBLICADO registra o estado em que ele estava", async () => {
    const a = semear({ state: "PUBLICADO" });
    const r = await saveAnnouncement(payload({ id: a.id, title: "Correção" }));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    // A UI usa isto para avisar que quem já leu não vê a correção.
    expect(r.data.jaEstavaPublicado).toBe(true);
    expect(h.db.auditoria[0]?.metadata).toMatchObject({ estadoNaEdicao: "PUBLICADO" });
  });
});

/* ── DIV4: sem lock otimista — e o teste existe para NÃO fingir que há ────── */

describe("dois admins editando o mesmo aviso (DIV4)", () => {
  it("a SEGUNDA escrita vence, sem erro — é a dívida registrada, não um bug novo", async () => {
    const a = semear({ title: "Original" });

    const [r1, r2] = await Promise.all([
      saveAnnouncement(payload({ id: a.id, title: "Versão da Ana" })),
      saveAnnouncement(payload({ id: a.id, title: "Versão do Bruno" })),
    ]);

    // Nenhuma das duas é recusada: não há lock, e o painel não simula um.
    expect(r1.ok).toBe(true);
    expect(r2.ok).toBe(true);
    expect(["Versão da Ana", "Versão do Bruno"]).toContain(h.db.avisos[0]?.title);
  });

  it("as DUAS edições ficam na trilha — é a única reconstituição possível", async () => {
    const a = semear({ title: "Original" });
    await saveAnnouncement(payload({ id: a.id, title: "Versão da Ana" }));
    await saveAnnouncement(payload({ id: a.id, title: "Versão do Bruno" }));

    const titulos = h.db.auditoria
      .filter((l) => l.action === "announcement.updated")
      .map((l) => (l.metadata as { title: string }).title);
    expect(titulos).toEqual(["Versão da Ana", "Versão do Bruno"]);
  });

  it("editar um aviso que outro admin ARQUIVOU no meio ainda grava (o estado não é tocado)", async () => {
    const a = semear({ state: "ARQUIVADO", title: "Original" });
    const r = await saveAnnouncement(payload({ id: a.id, title: "Editado" }));
    // Salvar não mexe no estado: publicar e arquivar são atos próprios.
    expect(r.ok).toBe(true);
    expect(h.db.avisos[0]?.state).toBe("ARQUIVADO");
  });

  it("editar um aviso que sumiu do banco é 404, não 500", async () => {
    const r = await saveAnnouncement(payload({ id: "av_fantasma", title: "Editado" }));
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.code).toBe("not_found");
  });
});

/* ── A contagem mostrada antes de confirmar ───────────────────────────────── */

describe("contagem de alcance", () => {
  it("TODOS conta inclusive a clínica em onboarding (sem assinatura)", async () => {
    const r = await countAnnouncementReach({ tipo: "TODOS" });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.clinicasAlcancadas).toBe(3);
  });

  it("PLANO não alcança quem não tem plano — 'nenhum' não é um plano", async () => {
    const r = await countAnnouncementReach({ tipo: "PLANO", planos: ["SOLO", "CLINICA", "PRO"] });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.clinicasAlcancadas).toBe(2); // org_3 fica de fora
  });

  it("STATUS_ASSINATURA recorta pelo status", async () => {
    const r = await countAnnouncementReach({ tipo: "STATUS_ASSINATURA", status: ["PAST_DUE"] });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.clinicasAlcancadas).toBe(1);
  });

  it("segmento vazio devolve 0, e 0 é resposta — não erro", async () => {
    const r = await countAnnouncementReach({ tipo: "STATUS_ASSINATURA", status: ["CANCELED"] });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.clinicasAlcancadas).toBe(0);
  });

  it("audiência malformada é 400 — nunca um número inventado", async () => {
    const r = await countAnnouncementReach({ tipo: "PLANO", planos: [] });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.code).toBe("validation");
  });

  it("a contagem NÃO deixa linha na trilha (uma por tecla afogaria a auditoria)", async () => {
    await countAnnouncementReach({ tipo: "TODOS" });
    expect(h.db.auditoria).toHaveLength(0);
  });

  it("o número devolvido ao publicar é o MESMO da prévia, para a mesma audiência", async () => {
    const audience = { tipo: "PLANO" as const, planos: ["SOLO" as const] };
    const previa = await countAnnouncementReach(audience);
    const a = semear({ audience });
    const publicado = await publishAnnouncement({ id: a.id });

    expect(previa.ok && publicado.ok).toBe(true);
    if (!previa.ok || !publicado.ok) return;
    expect(publicado.data.clinicasAlcancadas).toBe(previa.data.clinicasAlcancadas);
  });
});
