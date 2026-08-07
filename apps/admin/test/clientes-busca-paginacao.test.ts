import { beforeEach, describe, expect, it, vi } from "vitest";
import { buildSearchKey } from "@repo/db/search-key";
import { ListClientsSchema, CLIENTS_PAGE_SIZE } from "@repo/contracts";
import { MAX_PAGE, MAX_SEARCH, parseClientsState } from "@/app/(admin)/clientes/_components/list-url";

/**
 * BUSCA E PAGINAÇÃO DA LISTA DE CLIENTES (SPEC-ADMIN-OPERACAO sprint 7, 7.2/7.3).
 *
 * ─────────────────────────────────────────────────────────────────────────
 * POR QUE ESTE ARQUIVO EXISTE, E POR QUE ELE PODE EXISTIR
 *
 * `business-data-access.ts` carrega `server-only` e o cliente do Prisma, então
 * o `vitest.config.ts` diz que nada aqui o importa. A exceção já aberta no
 * sprint 2 (`avisos-acoes.test.ts`) vale igual aqui: `server-only` vira um
 * módulo vazio e `@repo/db` vira um dublê. NENHUM banco é tocado.
 *
 * E é preciso: os dois defeitos que este sprint fecha são invisíveis a olho nu.
 * O B48 devolve resultado PARCIAL (não erro), e a paginação em memória devolve
 * a página CERTA com o custo errado. Nenhum dos dois se prova abrindo a tela.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * O DUBLÊ É UM BANCO POBRE, MAS HONESTO NAS DUAS COISAS QUE IMPORTAM
 *
 * 1. `contains` respeita o curinga do LIKE, com escape. Um dublê que fizesse
 *    `String.includes` passaria no teste do `?q=%` sem provar nada — e `%` como
 *    curinga é exatamente o defeito que o sprint 1 corrigiu.
 * 2. `skip`/`take` só existem se quem chama os mandar. Se a paginação voltar a
 *    ser `.slice()` em memória, o dublê devolve a base inteira e a contagem da
 *    página denuncia.
 *
 * Chave de `where` que o dublê não conheça DERRUBA o teste em vez de ser
 * ignorada: filtro novo que ninguém modelou passaria despercebido como "casa
 * com tudo".
 */

/* ── Estado do banco falso ────────────────────────────────────────────────── */

interface OrgFalsa {
  id: string;
  name: string;
  slug: string;
  cnpj: string | null;
  createdAt: Date;
  searchKey: string | null;
}

interface SubFalsa {
  tenantId: string;
  plan: string | null;
  status: string;
  currentPeriodEnd: Date | null;
  createdAt: Date;
}

interface Auditoria {
  adminUserId: string;
  action: string;
  metadata: Record<string, unknown> | null;
}

interface ArgsFindMany {
  where?: Record<string, unknown>;
  orderBy?: Record<string, string>[];
  skip?: number;
  take?: number;
}

const h = vi.hoisted(() => ({
  orgs: [] as OrgFalsa[],
  subs: [] as SubFalsa[],
  membros: [] as { organizationId: string }[],
  auditoria: [] as Auditoria[],
  chamadas: {
    orgFindMany: [] as ArgsFindMany[],
    orgCount: [] as ArgsFindMany[],
    subFindMany: [] as Record<string, unknown>[],
  },
}));

vi.mock("server-only", () => ({}));

vi.mock("@repo/db", async () => {
  // A normalização de verdade, do módulo puro — dublar a régua da busca dentro
  // do teste da busca seria testar o dublê.
  const { searchTermVariants } = await import("@repo/db/search-key");

  /**
   * `LIKE` com `ESCAPE '\'`, traduzido para regex.
   *
   * Preserva a diferença entre curinga e literal: `%` casa com qualquer coisa,
   * `\%` casa com um por-cento. É essa diferença que o teste do `?q=%` mede.
   */
  const like = (valor: string, padrao: string): boolean => {
    const escaparRegex = (c: string) => c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    let regex = "";
    for (let i = 0; i < padrao.length; i++) {
      const c = padrao[i]!;
      if (c === "\\") {
        const proximo = padrao[++i];
        regex += proximo === undefined ? "\\\\" : escaparRegex(proximo);
      } else if (c === "%") regex += ".*";
      else if (c === "_") regex += ".";
      else regex += escaparRegex(c);
    }
    return new RegExp(regex).test(valor);
  };

  type Filtro = Record<string, unknown>;

  const casaTexto = (valor: string | null, cond: Filtro): boolean => {
    if (valor === null) return false;
    const alvo = cond.mode === "insensitive" ? valor.toLowerCase() : valor;
    const padrao = cond.mode === "insensitive"
      ? String(cond.contains).toLowerCase()
      : String(cond.contains);
    return like(alvo, padrao);
  };

  const casa = (org: OrgFalsa, where: Filtro | undefined): boolean => {
    if (!where) return true;
    return Object.entries(where).every(([chave, valor]) => {
      if (chave === "AND") return (valor as Filtro[]).every((w) => casa(org, w));
      if (chave === "OR") return (valor as Filtro[]).some((w) => casa(org, w));
      if (chave === "id") return (valor as { in: string[] }).in.includes(org.id);
      if (chave === "searchKey") {
        if (valor === null) return org.searchKey === null;
        return casaTexto(org.searchKey, valor as Filtro);
      }
      if (chave === "name" || chave === "slug" || chave === "cnpj") {
        return casaTexto(org[chave], valor as Filtro);
      }
      throw new Error(`dublê: chave de where não modelada — "${chave}"`);
    });
  };

  const ordenar = (linhas: OrgFalsa[], orderBy?: Record<string, string>[]): OrgFalsa[] => {
    if (!orderBy?.length) return linhas;
    return [...linhas].sort((a, b) => {
      for (const criterio of orderBy) {
        const [campo, dir] = Object.entries(criterio)[0]!;
        const va = a[campo as keyof OrgFalsa];
        const vb = b[campo as keyof OrgFalsa];
        if (va === vb) continue;
        const menor = (va as never) < (vb as never) ? -1 : 1;
        return dir === "desc" ? -menor : menor;
      }
      return 0;
    });
  };

  return {
    Prisma: {},
    prisma: {
      organization: {
        findMany: async (args: ArgsFindMany = {}) => {
          h.chamadas.orgFindMany.push(args);
          const filtradas = ordenar(
            h.orgs.filter((o) => casa(o, args.where)),
            args.orderBy,
          );
          // `skip`/`take` SÓ se quem chamou os mandou: é assim que voltar ao
          // `.slice()` em memória aparece como página cheia demais.
          const inicio = args.skip ?? 0;
          const fim = args.take === undefined ? undefined : inicio + args.take;
          return filtradas.slice(inicio, fim).map((o) => ({ ...o }));
        },
        count: async (args: ArgsFindMany = {}) => {
          h.chamadas.orgCount.push(args);
          return h.orgs.filter((o) => casa(o, args.where)).length;
        },
      },
      subscription: {
        findMany: async (args: { where?: Filtro } = {}) => {
          h.chamadas.subFindMany.push(args as Record<string, unknown>);
          const where = args.where ?? {};
          const status = (where.status as { in?: string[] } | undefined)?.in;
          const tenants = (where.tenantId as { in?: string[] } | undefined)?.in;
          return h.subs
            .filter((s) => (status ? status.includes(s.status) : true))
            .filter((s) => (tenants ? tenants.includes(s.tenantId) : true))
            .map((s) => ({ ...s }));
        },
      },
      member: {
        groupBy: async ({ where }: { where: { organizationId: { in: string[] } } }) => {
          const ids = where.organizationId.in;
          const contagem = new Map<string, number>();
          for (const m of h.membros) {
            if (!ids.includes(m.organizationId)) continue;
            contagem.set(m.organizationId, (contagem.get(m.organizationId) ?? 0) + 1);
          }
          return [...contagem].map(([organizationId, n]) => ({
            organizationId,
            _count: { _all: n },
          }));
        },
      },
      adminAuditLog: {
        create: async ({ data }: { data: Auditoria }) => {
          h.auditoria.push({ ...data });
          return data;
        },
      },
    },
    searchTermVariants,
  };
});

const { readOrganizations } = await import("@/lib/business-data-access");

/* ── Fixtures ─────────────────────────────────────────────────────────────── */

const BASE = new Date("2026-01-01T12:00:00Z");

function org(
  id: string,
  name: string,
  slug: string,
  cnpj: string | null = null,
  diasAtras = 0,
): OrgFalsa {
  return {
    id,
    name,
    slug,
    cnpj,
    createdAt: new Date(BASE.getTime() - diasAtras * 86_400_000),
    // Gravada pela extensão do Prisma Client no banco de verdade; aqui é a
    // MESMA função, para o dublê não inventar uma chave que o banco não teria.
    searchKey: buildSearchKey({ name, slug, cnpj }),
  };
}

function sub(tenantId: string, status: string): SubFalsa {
  return {
    tenantId,
    plan: "CLINICA",
    status,
    currentPeriodEnd: new Date("2026-02-01T12:00:00Z"),
    createdAt: BASE,
  };
}

/** Recorte pequeno, com os dois defeitos do B48 representados. */
function semearAcentos() {
  h.orgs = [
    org("o1", "Clínica Órion", "qa-clinica-orion", "11.222.333/0001-55", 1),
    org("o2", "Clinica Orion Sem Acento", "qa-clinica-orion-sem", null, 2),
    org("o3", "Centro Médico Aurora", "qa-centro-medico-aurora", "10.014.443/0001-23", 3),
    org("o4", "Day Hospital Ipê", "qa-day-hospital-ipe", null, 4),
  ];
  h.subs = h.orgs.map((o) => sub(o.id, "ACTIVE"));
}

/** 25 clínicas ATIVAS + 5 em outros status — três páginas com filtro. */
function semearVolume() {
  h.orgs = [];
  h.subs = [];
  for (let i = 0; i < 25; i++) {
    const id = `a${String(i).padStart(2, "0")}`;
    // Nomes DUPLICADOS de propósito: é o cenário em que a falta de desempate
    // no `orderBy` faz uma linha fechar uma página e abrir a seguinte.
    h.orgs.push(org(id, i % 2 === 0 ? "Clínica Repetida" : "Clínica Repetida", `s-${id}`, null, i));
    h.subs.push(sub(id, "ACTIVE"));
  }
  for (let i = 0; i < 5; i++) {
    const id = `c${i}`;
    h.orgs.push(org(id, "Clínica Cancelada", `s-${id}`, null, 40 + i));
    h.subs.push(sub(id, "CANCELED"));
  }
}

const ADMIN = "adm_1";

beforeEach(() => {
  h.orgs = [];
  h.subs = [];
  h.membros = [];
  h.auditoria = [];
  h.chamadas = { orgFindMany: [], orgCount: [], subFindMany: [] };
});

/* ══ B48(a) — acento ══════════════════════════════════════════════════════ */

describe("busca acento-insensível", () => {
  it("'clinica orion' e 'clínica órion' devolvem o MESMO conjunto", async () => {
    semearAcentos();
    const sem = await readOrganizations({ adminUserId: ADMIN, search: "clinica orion" });
    const com = await readOrganizations({ adminUserId: ADMIN, search: "clínica órion" });

    const ids = (r: { items: { tenantId: string }[] }) => r.items.map((i) => i.tenantId).sort();
    expect(ids(sem)).toEqual(["o1", "o2"]);
    expect(ids(com)).toEqual(ids(sem));
    expect(sem.total).toBe(com.total);
  });

  it("acha o nome acentuado digitando sem acento, e vice-versa", async () => {
    semearAcentos();
    const r1 = await readOrganizations({ adminUserId: ADMIN, search: "medico aurora" });
    expect(r1.items.map((i) => i.tenantId)).toEqual(["o3"]);

    const r2 = await readOrganizations({ adminUserId: ADMIN, search: "IPÊ" });
    expect(r2.items.map((i) => i.tenantId)).toEqual(["o4"]);
  });
});

/* ══ B48(b) — CNPJ ════════════════════════════════════════════════════════ */

describe("busca de CNPJ", () => {
  it("com e sem pontuação devolvem o MESMO conjunto", async () => {
    semearAcentos();
    const pontuado = await readOrganizations({
      adminUserId: ADMIN,
      search: "11.222.333/0001-55",
    });
    const cru = await readOrganizations({ adminUserId: ADMIN, search: "11222333000155" });

    expect(pontuado.items.map((i) => i.tenantId)).toEqual(["o1"]);
    expect(cru.items.map((i) => i.tenantId)).toEqual(pontuado.items.map((i) => i.tenantId));
  });

  it("pedaço do CNPJ também acha", async () => {
    semearAcentos();
    const r = await readOrganizations({ adminUserId: ADMIN, search: "0001-23" });
    expect(r.items.map((i) => i.tenantId)).toEqual(["o3"]);
  });
});

/* ══ Curinga de LIKE (herança do sprint 1, agora contra a coluna nova) ════ */

describe("curinga de LIKE continua neutralizado", () => {
  it("`?q=%` e `?q=_` devolvem ZERO, não a base inteira", async () => {
    semearAcentos();
    for (const termo of ["%", "_", "%%", "a%"]) {
      const r = await readOrganizations({ adminUserId: ADMIN, search: termo });
      expect({ termo, total: r.total }).toEqual({ termo, total: 0 });
    }
  });

  it("busca em branco não vira busca por vazio — devolve a base", async () => {
    semearAcentos();
    const r = await readOrganizations({ adminUserId: ADMIN, search: "   " });
    expect(r.total).toBe(4);
    // E não sobrou cláusula de busca nenhuma na consulta.
    expect(JSON.stringify(h.chamadas.orgFindMany)).not.toContain("searchKey");
  });
});

/* ══ Paginação REAL no caminho com filtro de status ═══════════════════════ */

describe("paginação com filtro de status", () => {
  it("manda skip/take ao banco em vez de cortar em memória", async () => {
    semearVolume();
    const r = await readOrganizations({
      adminUserId: ADMIN,
      statusFilter: ["ACTIVE"],
      page: 2,
    });

    expect(r.items).toHaveLength(10);
    expect(r.total).toBe(25);

    const consulta = h.chamadas.orgFindMany.at(0);
    expect(consulta?.skip).toBe(10);
    expect(consulta?.take).toBe(10);
    // A contagem também é do banco: sem isto, contar é carregar tudo.
    expect(h.chamadas.orgCount).toHaveLength(1);
  });

  it("não carrega a assinatura da base inteira, só a da página", async () => {
    semearVolume();
    await readOrganizations({ adminUserId: ADMIN, statusFilter: ["ACTIVE"], page: 1 });

    // 1ª: resolve os tenants do status, e só a coluna de id.
    const resolucao = h.chamadas.subFindMany.at(0) as { select?: Record<string, boolean> };
    expect(resolucao.select).toEqual({ tenantId: true });

    // 2ª: recortada pelos ids DESTA página.
    const daPagina = h.chamadas.subFindMany.at(1) as {
      where: { tenantId: { in: string[] } };
    };
    expect(daPagina.where.tenantId.in).toHaveLength(10);
  });

  it("varrer TODAS as páginas não perde nem duplica nenhuma clínica", async () => {
    semearVolume();
    const vistos: string[] = [];
    for (let pagina = 1; pagina <= 3; pagina++) {
      const r = await readOrganizations({
        adminUserId: ADMIN,
        statusFilter: ["ACTIVE"],
        page: pagina,
      });
      vistos.push(...r.items.map((i) => i.tenantId));
    }

    const esperados = h.subs
      .filter((s) => s.status === "ACTIVE")
      .map((s) => s.tenantId)
      .sort();
    expect(vistos).toHaveLength(esperados.length);
    expect(new Set(vistos).size).toBe(esperados.length); // zero duplicata
    expect([...vistos].sort()).toEqual(esperados); // zero perda
  });

  it("página além do fim devolve vazio com o total do recorte intacto", async () => {
    semearVolume();
    const r = await readOrganizations({
      adminUserId: ADMIN,
      statusFilter: ["ACTIVE"],
      page: 9,
    });
    expect(r.items).toEqual([]);
    expect(r.total).toBe(25);
  });

  it("status sem nenhuma assinatura não vira consulta com IN vazio", async () => {
    semearVolume();
    const r = await readOrganizations({ adminUserId: ADMIN, statusFilter: ["PAST_DUE"] });
    expect(r).toMatchObject({ items: [], total: 0 });
    expect(h.chamadas.orgFindMany).toHaveLength(0);
  });

  it("busca E filtro juntos são interseção, e a contagem é a do recorte", async () => {
    semearAcentos();
    h.subs = [sub("o1", "ACTIVE"), sub("o2", "CANCELED"), sub("o3", "ACTIVE")];
    const r = await readOrganizations({
      adminUserId: ADMIN,
      statusFilter: ["ACTIVE"],
      search: "clínica órion",
    });
    expect(r.items.map((i) => i.tenantId)).toEqual(["o1"]);
    expect(r.total).toBe(1);
  });
});

/* ══ Desempate do orderBy (herança do sprint 1) ═══════════════════════════ */

describe("desempate de ordenação", () => {
  it("`{ id: 'asc' }` fecha o orderBy nos DOIS caminhos", async () => {
    semearVolume();
    await readOrganizations({ adminUserId: ADMIN, sortBy: "name" });
    await readOrganizations({ adminUserId: ADMIN, statusFilter: ["ACTIVE"], sortBy: "name" });

    expect(h.chamadas.orgFindMany).toHaveLength(2);
    for (const chamada of h.chamadas.orgFindMany) {
      expect(chamada.orderBy?.at(-1)).toEqual({ id: "asc" });
    }
  });
});

/* ══ Rede para a chave nula (janela entre migration e deploy) ═════════════ */

describe("linha com searchKey nula", () => {
  it("continua encontrável pelo caminho antigo, sem sumir em silêncio", async () => {
    semearAcentos();
    h.orgs.push({
      id: "velha",
      name: "Clínica Legada",
      slug: "qa-legada",
      cnpj: null,
      createdAt: BASE,
      searchKey: null, // criada entre a migration e o deploy da extensão
    });
    h.subs.push(sub("velha", "ACTIVE"));

    const r = await readOrganizations({ adminUserId: ADMIN, search: "Legada" });
    expect(r.items.map((i) => i.tenantId)).toEqual(["velha"]);
  });

  it("a rede é ESCOPADA às linhas de chave nula, não solta na base inteira", async () => {
    /*
     * Sem o `searchKey: null` dentro do ramo legado, o OR de name/slug/cnpj
     * passa a valer para TODA linha. O resultado continua correto (é um
     * superconjunto do que a chave já achava), e é por isso que isso escapa:
     * nada quebra, ninguém reclama, e a busca volta a fazer três `ILIKE` sem
     * índice na tabela inteira a cada tecla — que é exatamente o custo que a
     * coluna derivada existe para eliminar (D58).
     *
     * O gatilho de remoção documentado em `business-data-access.ts` ("quando
     * não houver mais linha com chave nula, este ramo vira código morto") só
     * faz sentido enquanto o ramo estiver preso às linhas nulas. Este teste é o
     * que impede a "simplificação" que apaga a condição e mantém o OR.
     */
    semearAcentos();
    await readOrganizations({ adminUserId: ADMIN, search: "aurora" });

    const where = h.chamadas.orgFindMany.at(0)?.where as { OR: Record<string, unknown>[] };
    const legado = where.OR.find((ramo) => "OR" in ramo);
    expect(legado).toBeDefined();
    expect(legado).toHaveProperty("searchKey", null);
  });

  it("a rede não afrouxa o escape de curinga", async () => {
    semearAcentos();
    h.orgs.push({
      id: "velha",
      name: "Clínica Legada",
      slug: "qa-legada",
      cnpj: null,
      createdAt: BASE,
      searchKey: null,
    });
    const r = await readOrganizations({ adminUserId: ADMIN, search: "%" });
    expect(r.total).toBe(0);
  });
});

/* ══ Página menor (7.3) e trilha de auditoria ═════════════════════════════ */

describe("tamanho de página e auditoria", () => {
  it("o padrão da lista é 10 por página", async () => {
    semearVolume();
    const r = await readOrganizations({ adminUserId: ADMIN });
    expect(r.pageSize).toBe(10);
    expect(r.items).toHaveLength(10);
    // A contagem do cabeçalho é a do RECORTE, não a da página.
    expect(r.total).toBe(30);
  });

  it("a trilha continua gravando o termo buscado, antes de qualquer leitura", async () => {
    semearAcentos();
    await readOrganizations({
      adminUserId: ADMIN,
      search: "clínica órion",
      statusFilter: ["ACTIVE"],
      page: 2,
    });

    expect(h.auditoria).toHaveLength(1);
    expect(h.auditoria[0]).toMatchObject({
      adminUserId: ADMIN,
      action: "organizations.listed",
    });
    expect(h.auditoria[0]?.metadata).toMatchObject({
      // O termo é gravado COMO DIGITADO, não normalizado: a auditoria existe
      // para saber o que a pessoa procurou, não o que o banco comparou.
      search: "clínica órion",
      page: 2,
      pageSize: 10,
      statusFilter: ["ACTIVE"],
    });
  });
});

/* ══ PASSO 2 — falha bem ══════════════════════════════════════════════════
 *
 * Os casos alternativos da SPEC 7.2/7.3 que a suíte de features não cobria.
 * Nenhum deles é caminho feliz: são URL adulterada, teto de schema, recorte
 * vazio e dado torto. A pergunta aqui não é "acha?" — é "falha SEM estrago?".
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("teto do termo de busca (100 caracteres)", () => {
  it("a URL trunca em 100 e o schema aceita exatamente esse valor", () => {
    // A borda é escada, não muro: a URL trunca, o schema recusa acima. Se as
    // duas mudarem de opinião em sentidos opostos, um link colado vira 400.
    const truncado = parseClientsState((c) => (c === "q" ? "á".repeat(250) : undefined)).search;
    expect(truncado).toHaveLength(MAX_SEARCH);
    expect(ListClientsSchema.safeParse({ search: truncado }).success).toBe(true);
  });

  it("101 caracteres é recusado na BORDA, não silenciosamente cortado", () => {
    // Cortar em silêncio devolveria um recorte que o chamador não pediu, com
    // a contagem do rodapé "certa" para uma busca que não foi feita.
    const r = ListClientsSchema.safeParse({ search: "a".repeat(101) });
    expect(r.success).toBe(false);
  });

  it("o termo no teto não quebra a camada de dados — devolve zero, não erro", async () => {
    semearAcentos();
    const r = await readOrganizations({ adminUserId: ADMIN, search: "z".repeat(MAX_SEARCH) });
    expect(r).toMatchObject({ items: [], total: 0, page: 1, pageSize: CLIENTS_PAGE_SIZE });
    // E o termo inteiro chegou à trilha: auditoria truncada esconde o que
    // alguém procurou de verdade.
    expect(h.auditoria[0]?.metadata).toMatchObject({ search: "z".repeat(MAX_SEARCH) });
  });
});

describe("`?p=99999999999999999999` — página absurda pela URL", () => {
  it("o parser clampa em MAX_PAGE em vez de produzir NaN ou BigInt", () => {
    const estado = parseClientsState((c) => (c === "p" ? "99999999999999999999" : undefined));
    expect(estado.page).toBe(MAX_PAGE);
    expect(Number.isSafeInteger(estado.page)).toBe(true);
  });

  it("MAX_PAGE atravessa a camada de dados com skip FINITO e total intacto", async () => {
    // O `skip` derivado precisa continuar cabendo num int64 do Postgres —
    // estourar ali vira banner de erro numa tela que só foi aberta por link.
    semearVolume();
    const r = await readOrganizations({
      adminUserId: ADMIN,
      statusFilter: ["ACTIVE"],
      page: MAX_PAGE,
    });
    expect(r.items).toEqual([]);
    expect(r.total).toBe(25); // a contagem do rodapé é do RECORTE, não da página
    const skip = h.chamadas.orgFindMany.at(0)?.skip;
    expect(Number.isSafeInteger(skip)).toBe(true);
    expect(skip).toBe((MAX_PAGE - 1) * CLIENTS_PAGE_SIZE);
  });

  it("página negativa ou zero cai em 1, sem skip negativo", async () => {
    semearVolume();
    for (const page of [0, -1, -99999]) {
      h.chamadas.orgFindMany = [];
      const r = await readOrganizations({ adminUserId: ADMIN, page });
      expect(r.page).toBe(1);
      expect(h.chamadas.orgFindMany.at(0)?.skip).toBe(0);
    }
  });
});

describe("busca + filtro que NÃO se intersectam", () => {
  it("devolve vazio com total 0 — e não a união dos dois recortes", async () => {
    semearAcentos();
    // "Órion" existe, mas só com assinatura CANCELED. O filtro pede ACTIVE.
    h.subs = [sub("o1", "CANCELED"), sub("o2", "CANCELED"), sub("o3", "ACTIVE")];
    const r = await readOrganizations({
      adminUserId: ADMIN,
      statusFilter: ["ACTIVE"],
      search: "órion",
    });
    expect(r).toMatchObject({ items: [], total: 0 });
  });

  it("o recorte vazio ainda foi PERGUNTADO ao banco, com os dois filtros no AND", async () => {
    // Não pode virar atalho em memória: o dia em que houver interseção, ela
    // precisa sair da mesma consulta.
    semearAcentos();
    h.subs = [sub("o3", "ACTIVE")];
    await readOrganizations({ adminUserId: ADMIN, statusFilter: ["ACTIVE"], search: "órion" });
    const where = h.chamadas.orgFindMany.at(0)?.where as { AND?: unknown[] };
    expect(where.AND).toHaveLength(2);
    expect(JSON.stringify(where)).toContain("searchKey");
  });

  it("a trilha registra a tentativa que não achou nada", async () => {
    // Busca sem resultado é exatamente a que interessa à auditoria: é ela que
    // mostra alguém procurando um cliente que não existe.
    semearAcentos();
    h.subs = [sub("o3", "ACTIVE")];
    await readOrganizations({ adminUserId: ADMIN, statusFilter: ["ACTIVE"], search: "órion" });
    expect(h.auditoria).toHaveLength(1);
    expect(h.auditoria[0]?.metadata).toMatchObject({ search: "órion", statusFilter: ["ACTIVE"] });
  });
});

describe("duas clínicas com a MESMA searchKey", () => {
  /**
   * A SPEC diz que colisão "não é problema — a busca é `contains`, não chave
   * única". Não é problema DESDE QUE as duas apareçam e a paginação não as
   * embaralhe. Colisão é real: "Clínica São José" e "Clinica Sao Jose"
   * normalizam igual, e o slug só difere quando o cadastro caprichou.
   */
  it("as duas aparecem — colidir não faz uma sumir", async () => {
    h.orgs = [
      org("g1", "Clínica São José", "clinica-sao-jose", null, 1),
      org("g2", "Clinica Sao Jose", "clinica-sao-jose", null, 2),
    ];
    h.subs = h.orgs.map((o) => sub(o.id, "ACTIVE"));
    // Pré-condição do caso: as chaves são MESMO idênticas.
    expect(h.orgs[0]!.searchKey).toBe(h.orgs[1]!.searchKey);

    const r = await readOrganizations({ adminUserId: ADMIN, search: "sao jose" });
    expect(r.items.map((i) => i.tenantId).sort()).toEqual(["g1", "g2"]);
    expect(r.total).toBe(2);
  });

  it("colisão paginada não perde nem duplica — é o desempate por id trabalhando", async () => {
    // 12 linhas com a MESMA chave e o MESMO nome: sem `{ id: 'asc' }` no fim do
    // orderBy, é exatamente aqui que uma some entre a página 1 e a 2.
    h.orgs = [];
    h.subs = [];
    for (let i = 0; i < 12; i++) {
      const id = `g${String(i).padStart(2, "0")}`;
      h.orgs.push(org(id, "Clínica São José", "clinica-sao-jose", null, 0));
      h.subs.push(sub(id, "ACTIVE"));
    }
    expect(new Set(h.orgs.map((o) => o.searchKey)).size).toBe(1);

    const vistos: string[] = [];
    for (const page of [1, 2]) {
      const r = await readOrganizations({
        adminUserId: ADMIN,
        statusFilter: ["ACTIVE"],
        search: "sao jose",
        sortBy: "name",
        page,
      });
      vistos.push(...r.items.map((i) => i.tenantId));
    }
    expect(vistos).toHaveLength(12);
    expect(new Set(vistos).size).toBe(12);
  });
});

describe("clínica com CNPJ nulo", () => {
  it("continua achável por nome e por slug", async () => {
    semearAcentos(); // o2 e o4 nascem com cnpj null
    const porNome = await readOrganizations({ adminUserId: ADMIN, search: "Sem Acento" });
    expect(porNome.items.map((i) => i.tenantId)).toEqual(["o2"]);
    const porSlug = await readOrganizations({ adminUserId: ADMIN, search: "qa-day-hospital-ipe" });
    expect(porSlug.items.map((i) => i.tenantId)).toEqual(["o4"]);
  });

  it("a chave não guarda a string 'null' — buscar por ela não acha ninguém", async () => {
    semearAcentos();
    const semCnpj = h.orgs.filter((o) => o.cnpj === null);
    expect(semCnpj).not.toHaveLength(0);
    for (const o of semCnpj) {
      expect(o.searchKey).not.toContain("null");
      expect(o.searchKey).not.toContain("  "); // nem espaço duplo no lugar dele
    }
    const r = await readOrganizations({ adminUserId: ADMIN, search: "null" });
    expect(r.total).toBe(0);
  });

  it("buscar por CNPJ não traz as clínicas sem CNPJ como falso positivo", async () => {
    // O risco é o oposto do anterior: uma chave que terminasse com separador
    // faria o `contains` de um CNPJ curto casar com quem não tem CNPJ nenhum.
    semearAcentos();
    const r = await readOrganizations({ adminUserId: ADMIN, search: "0001-55" });
    expect(r.items.map((i) => i.tenantId)).toEqual(["o1"]);
  });
});
