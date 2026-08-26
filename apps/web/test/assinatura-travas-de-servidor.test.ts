// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * AS TRAVAS DE SERVIDOR QUE FALTAVAM — sprint 2 da `SPEC-ICP-CERTILLION`.
 *
 * Cada bloco aqui existe porque uma sabotagem do gate `testar-sistema:features`
 * SOBREVIVEU. O padrão delas, nas palavras do próprio gate: *"as travas estão
 * no consumidor, nenhuma em quem decide"*.
 *
 *   A9   `adapterEmUso` sem trava: o mock carimbava "certillion" na coluna
 *        DURÁVEL, sem sintoma nenhum.
 *   A10  `listarPscsDisponiveis` sem caso nenhum.
 *   A11  a guarda anti-CSRF do callback podia ser APAGADA com a suíte verde
 *        (inverter o comparador morria; apagar sobrevivia).
 *
 * (O A8 mora em `assinatura-mensagem-sem-saldo.test.ts`: ele precisa de
 * `vi.doMock` em `@/lib/signature`, que vazaria para os blocos daqui.)
 */

const TENANT = "org_1";
const USUARIO = "user_1";

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  vi.unstubAllEnvs();
});

/* ── A9 — quem DECIDE o que vai para a coluna durável ─────────────────── */

describe("o adapter gravado na coluna é o que realmente assinou", () => {
  async function carregarEstado(envs: Record<string, string | undefined>) {
    for (const [k, v] of Object.entries(envs)) vi.stubEnv(k, v);
    vi.doMock("@repo/db", () => ({
      withTenant: async (_t: string, fn: (tx: unknown) => unknown) =>
        fn({ signatureSession: { findFirst: async () => null } }),
      prisma: { user: { findUnique: async () => ({ crm: "CRM/SP 1" }) } },
    }));
    vi.doMock("@/lib/app-context", () => ({
      requireAppContext: async () => ({
        tenantId: TENANT,
        userId: USUARIO,
        memberRole: "MEDICO",
      }),
    }));
    const { getSignatureState } = await import("@/lib/actions/signature");
    return getSignatureState();
  }

  it("🔴 mock ⇒ modoTeste true — o aviso das 3 superfícies depende disto @spec:AC-2.2.1", async () => {
    const estado = await carregarEstado({ SIGNATURE_ADAPTER: "mock" });
    expect(estado.modoTeste).toBe(true);
  });

  it("🔴 certillion SEM credencial ⇒ modoTeste CONTINUA true @spec:AC-2.2.1", async () => {
    /*
     * O caso que separa "ler a env" de "saber se assina de verdade".
     * `SIGNATURE_ADAPTER=certillion` sem as duas credenciais NÃO assina —
     * `buildSignature` lança. Tratar isso como certillion apagaria o aviso de
     * uma tela que continua produzindo documento sem validade.
     */
    const estado = await carregarEstado({
      SIGNATURE_ADAPTER: "certillion",
      CERTILLION_CLIENT_ID: undefined,
      CERTILLION_CLIENT_SECRET: undefined,
    });
    expect(estado.modoTeste).toBe(true);
  });

  it("certillion COM as duas credenciais ⇒ modoTeste false @spec:AC-2.2.1", async () => {
    /* A contraprova: sem ela, "modoTeste true" passaria num código que
       devolve `true` sempre — e o aviso viraria permanente. */
    const estado = await carregarEstado({
      SIGNATURE_ADAPTER: "certillion",
      CERTILLION_CLIENT_ID: "id",
      CERTILLION_CLIENT_SECRET: "segredo",
    });
    expect(estado.modoTeste).toBe(false);
  });
});

/* ── A10 — a lista de PSCs ────────────────────────────────────────────── */

describe("listarPscsDisponiveis", () => {
  async function carregar(opts: {
    envs?: Record<string, string | undefined>;
    listar?: () => Promise<string[]>;
  }) {
    for (const [k, v] of Object.entries(opts.envs ?? {})) vi.stubEnv(k, v);
    if (opts.listar) {
      const real = await vi.importActual<typeof import("@repo/core/adapters")>(
        "@repo/core/adapters",
      );
      class Espiao extends real.CertillionSignatureAdapter {
        override listarPscs = opts.listar!;
      }
      vi.doMock("@repo/core/adapters", () => ({ ...real, CertillionSignatureAdapter: Espiao }));
    }
    const { listarPscsDisponiveis } = await import("@/lib/signature");
    return listarPscsDisponiveis();
  }

  it("com o mock, cai na lista de emergência @spec:AC-2.2.4", async () => {
    const r = await carregar({ envs: { SIGNATURE_ADAPTER: "mock" } });
    expect(r.aoVivo).toBe(false);
    expect(r.providers.length).toBeGreaterThan(0);
  });

  it("🔴 a lista VIVA é usada quando a API responde @spec:AC-2.2.4", async () => {
    const r = await carregar({
      envs: {
        SIGNATURE_ADAPTER: "certillion",
        CERTILLION_CLIENT_ID: "id",
        CERTILLION_CLIENT_SECRET: "s",
      },
      listar: async () => ["SAFEID", "NEOID"],
    });
    expect(r.aoVivo).toBe(true);
    expect(r.providers).toEqual(["SAFEID", "NEOID"]);
  });

  it("🔴 API que FALHA cai na emergência, sem lançar @spec:AC-2.2.4", async () => {
    /* Indisponibilidade de terceiro não pode travar o formulário. */
    const r = await carregar({
      envs: {
        SIGNATURE_ADAPTER: "certillion",
        CERTILLION_CLIENT_ID: "id",
        CERTILLION_CLIENT_SECRET: "s",
      },
      listar: async () => {
        throw new Error("502");
      },
    });
    expect(r.aoVivo).toBe(false);
    expect(r.providers.length).toBeGreaterThan(0);
  });

  it("🔴 valor TORTO do fornecedor não vira opção @spec:AC-2.2.4", async () => {
    /*
     * Achado A3 do gate de segurança. A resposta é de terceiro e vira `value`
     * de `<SelectItem>` e depois `pscName` no `/authorize`. Sem o filtro, o
     * valor entrava na tela e era recusado pela nossa própria action depois,
     * com o médico sem entender por quê.
     */
    const r = await carregar({
      envs: {
        SIGNATURE_ADAPTER: "certillion",
        CERTILLION_CLIENT_ID: "id",
        CERTILLION_CLIENT_SECRET: "s",
      },
      listar: async () => ["SAFEID", "__proto__", "toString", "psc com espaço", ""],
    });
    expect(r.providers).toEqual(["SAFEID"]);
    expect(r.providers).not.toContain("__proto__");
  });

  it("🔴 lista VAZIA depois do filtro cai na emergência @spec:AC-2.2.4", async () => {
    /* Select vazio é tela que não deixa conectar o certificado, e a causa
       (terceiro) é a que o médico menos pode resolver. */
    const r = await carregar({
      envs: {
        SIGNATURE_ADAPTER: "certillion",
        CERTILLION_CLIENT_ID: "id",
        CERTILLION_CLIENT_SECRET: "s",
      },
      listar: async () => ["__proto__", ""],
    });
    expect(r.aoVivo).toBe(false);
    expect(r.providers.length).toBeGreaterThan(0);
  });
});

/* ── A2 e A11 do reteste de segurança ─────────────────────────────────── */

/**
 * Carrega `listarPscsDisponiveis` com um `listarPscs` sob controle e devolve
 * a FUNÇÃO, sem chamá-la.
 *
 * ⚠️ Devolver a função e não o resultado é o que permite ligar os fake timers
 * DEPOIS do carregamento. Com o relógio falso já ativo, o `await import()`
 * pendurava e o caso morria por timeout — erro da bancada, não do produto.
 */
async function carregarListagem(listar: () => Promise<string[]>) {
  vi.stubEnv("SIGNATURE_ADAPTER", "certillion");
  vi.stubEnv("CERTILLION_CLIENT_ID", "id");
  vi.stubEnv("CERTILLION_CLIENT_SECRET", "s");
  const real = await vi.importActual<typeof import("@repo/core/adapters")>(
    "@repo/core/adapters",
  );
  class Espiao extends real.CertillionSignatureAdapter {
    override listarPscs = listar;
  }
  vi.doMock("@repo/core/adapters", () => ({ ...real, CertillionSignatureAdapter: Espiao }));
  const { listarPscsDisponiveis } = await import("@/lib/signature");
  return listarPscsDisponiveis;
}

describe("o fornecedor LENTO não pendura a página", () => {
  it("🔴 `/psc-info` que nunca responde cai na emergência dentro do prazo @spec:AC-2.2.4", async () => {
    /*
     * Achado A2 do gate `verificar-seguranca:full`, e o modo de falha é
     * específico: a Certillion **lenta**, não a Certillion fora do ar.
     *
     * Fora do ar, o `fetch` falha e caímos na emergência em milissegundos.
     * Lenta, esta função — que está no caminho de RENDER da revisão do
     * encontro — pendura a página de TODOS os médicos, por quanto tempo o
     * terceiro quiser. A PoC do auditor mediu 3009 ms sem deadline nenhum.
     *
     * ⚠️ O reteste apontou que apagar o `Promise.race` deixava a suíte verde:
     * o deadline não tinha guarda executável. Este caso é a guarda.
     */
    const listar = await carregarListagem(
      () => new Promise<string[]>(() => {}), // nunca resolve
    );
    vi.useFakeTimers();
    try {
      const promessa = listar();
      /* Empurra o relógio além do prazo de 4 s. */
      await vi.advanceTimersByTimeAsync(5000);
      const r = await promessa;

      expect(r.aoVivo).toBe(false);
      expect(r.providers.length).toBeGreaterThan(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it("resposta DENTRO do prazo continua sendo usada @spec:AC-2.2.4", async () => {
    /* A contraprova: um deadline curto demais transformaria toda chamada
       saudável em fallback, e ninguém notaria — a tela fica igual. */
    const listar = await carregarListagem(
      () =>
        new Promise<string[]>((resolver) => {
          setTimeout(() => resolver(["SAFEID"]), 500);
        }),
    );
    vi.useFakeTimers();
    try {
      const promessa = listar();
      await vi.advanceTimersByTimeAsync(600);
      const r = await promessa;

      expect(r.aoVivo).toBe(true);
      expect(r.providers).toEqual(["SAFEID"]);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("produção mal configurada GRITA, em vez de parecer saudável", () => {
  it("🔴 certillion sem credencial loga a causa, não a palavra `Error` @spec:AC-2.2.4", async () => {
    /*
     * Achado A11 do reteste. `buildSignature()` lança de propósito quando o
     * adapter é `certillion` e as envs estão vazias — e o `catch` reduzia isso
     * a `error.name`, que para um `Error` genérico é a palavra "Error".
     *
     * O resultado era o pior tipo de silêncio: o médico via um seletor com
     * cara de saudável (a lista de emergência), a assinatura não funcionava, e
     * o log não dizia por quê.
     *
     * ⚠️ A mensagem do erro de CONFIGURAÇÃO é nossa e não tem segredo dentro,
     * então pode ir para o log. A de terceiro continua reduzida ao envelope.
     */
    const erros: string[] = [];
    const original = console.error;
    console.error = (...args: unknown[]) => erros.push(args.join(" "));
    try {
      vi.stubEnv("SIGNATURE_ADAPTER", "certillion");
      vi.stubEnv("CERTILLION_CLIENT_ID", undefined);
      vi.stubEnv("CERTILLION_CLIENT_SECRET", undefined);
      const { listarPscsDisponiveis } = await import("@/lib/signature");
      const r = await listarPscsDisponiveis();

      /* Degrada, não derruba a página. */
      expect(r.aoVivo).toBe(false);
      /* E DIZ o que houve. */
      expect(erros.join(" ")).toMatch(/SEM credencial/i);
      expect(erros.join(" ")).toMatch(/CERTILLION_CLIENT_ID/);
    } finally {
      console.error = original;
    }
  });
});

/* ── A9 (metade que faltava) e B6 do reteste ──────────────────────────── */

describe("o adapter gravado na COLUNA é o que realmente assinou", () => {
  /**
   * ☠️ A METADE ABERTA DO A9, e o gate a nomeou com precisão: o docblock do
   * bloco anterior citava o A9, mas os casos dele testavam só `modoTeste`.
   * `adapterEmUso` — a função que decide o que vai para a coluna DURÁVEL —
   * tinha zero casos, e a sabotagem `M5` sobrevivia.
   *
   * O que `M5` fazia: o mock carimbava `"certillion"` na linha. Sem sintoma
   * nenhum, e durável — o documento do beta passaria a se declarar assinado
   * de verdade, para sempre.
   */
  async function assinarComEnvs(envs: Record<string, string | undefined>) {
    for (const [k, v] of Object.entries(envs)) vi.stubEnv(k, v);
    const gravado: Record<string, unknown>[] = [];
    const sessao = {
      id: "s1",
      userId: USUARIO,
      provider: "BIRDID",
      status: "ATIVA",
      expiresAt: new Date(Date.now() + 3600_000),
      credential: { accessToken: "t", expiresAt: new Date().toISOString() },
    };
    vi.doMock("@repo/db", () => ({
      withTenant: async (_t: string, fn: (tx: unknown) => unknown) =>
        fn({
          document: {
            findUnique: async () => ({
              id: "doc_1",
              patientId: "pac_1",
              kind: "RECEITA",
              createdBy: USUARIO,
              pdfKey: "k.pdf",
              signedPdfKey: null,
              signatureStatus: "NAO_ASSINADO",
            }),
            update: async ({ data }: { data: Record<string, unknown> }) => {
              gravado.push(data);
              return data;
            },
          },
          signatureSession: { findFirst: async () => sessao, update: async () => ({}) },
          auditLog: { create: async () => ({}) },
        }),
      prisma: { user: { findUnique: async () => ({ crm: "CRM/SP 1" }) } },
    }));
    vi.doMock("@/lib/app-context", () => ({
      requireAppContext: async () => ({
        tenantId: TENANT,
        userId: USUARIO,
        memberRole: "MEDICO",
      }),
    }));
    vi.stubGlobal("fetch", async () => ({
      ok: true,
      arrayBuffer: async () => new Uint8Array([37, 80, 68, 70]).buffer,
    }));
    vi.doMock("@/lib/scribe-services", () => ({
      buildStorage: () => ({
        getDownloadUrl: async () => ({ url: "https://x/y.pdf" }),
        putObject: async () => {},
      }),
    }));
    /*
     * ⚠️ Dublê PARCIAL, e a parte que fica REAL é o objeto sob teste.
     *
     * `signatureProviders` é lido de `importActual` DEPOIS do `stubEnv` — é
     * ele que `adapterEmUso` consulta, e substituí-lo aqui faria o caso provar
     * a minha crença em vez do código. O que sai é só o `assinarPdf`, que
     * tentaria assinar de verdade um PDF de quatro bytes.
     */
    const real = await vi.importActual<typeof import("@/lib/signature")>("@/lib/signature");
    vi.doMock("@/lib/signature", () => ({
      ...real,
      assinarPdf: async () => ({
        signedPdf: new Uint8Array([37, 80, 68, 70]),
        signatureId: "sig-1",
        signedAt: new Date(),
      }),
    }));
    /* `revalidatePath` exige o store de geração estática do Next, que não
       existe fora de um request real. */
    vi.doMock("next/cache", () => ({ revalidatePath: () => {} }));
    const { signDocument } = await import("@/lib/actions/signature");
    const res = await signDocument({ documentId: "doc_1" });
    return { res, gravado };
  }

  it("🔴 com o MOCK, a coluna recebe `mock` @spec:AC-2.2.3", async () => {
    const { res, gravado } = await assinarComEnvs({ SIGNATURE_ADAPTER: "mock" });
    expect(res.ok, res.ok ? "" : res.error).toBe(true);
    expect(gravado[0]?.signatureAdapter).toBe("mock");
  });

  it("🔴 certillion SEM credencial NÃO assina — não grava linha nenhuma @spec:AC-2.2.3", async () => {
    /*
     * ⚠️ ESTE CASO EU ESCREVI ERRADO PRIMEIRO, e a medição me corrigiu.
     *
     * Eu afirmava que aqui a coluna receberia `"mock"`. O produto faz algo
     * MELHOR: `signDocument` chama `buildSignature()` direto, que LANÇA sem as
     * credenciais — então não há assinatura, e portanto não há linha para
     * carimbar. Assinar com o mock quando a env pediu certillion seria
     * exatamente o fallback silencioso que a regra da casa proíbe.
     *
     * A trava certa é esta: a assinatura falha, e o que a linha recebe é
     * `signatureStatus: "ERRO"` — nunca um `signatureAdapter`, porque não
     * houve adapter nenhum. Marcar a tentativa como ERRO é o que faz o botão
     * virar "Tentar de novo" na lista.
     */
    const { res, gravado } = await assinarComEnvs({
      SIGNATURE_ADAPTER: "certillion",
      CERTILLION_CLIENT_ID: undefined,
      CERTILLION_CLIENT_SECRET: undefined,
    });
    expect(res.ok).toBe(false);
    expect(gravado).toHaveLength(1);
    expect(gravado[0]).toEqual({ signatureStatus: "ERRO" });
    expect(gravado[0]).not.toHaveProperty("signatureAdapter");
  });

  it("certillion COM as duas credenciais grava `certillion` @spec:AC-2.2.3", async () => {
    /* A contraprova: sem ela, "grava mock" passaria num código que grava
       `mock` sempre — e o aviso viraria permanente no acervo real. */
    const { gravado } = await assinarComEnvs({
      SIGNATURE_ADAPTER: "certillion",
      CERTILLION_CLIENT_ID: "id",
      CERTILLION_CLIENT_SECRET: "s",
    });
    expect(gravado[0]?.signatureAdapter).toBe("certillion");
  });
});

describe("sessão VENCIDA não conta como conectada", () => {
  it("🔴 `getSignatureState` filtra pela janela, não só pelo status @spec:AC-2.1.3", async () => {
    /*
     * Achado B6 do reteste: o código estava certo, a rede é que não existia —
     * remover `expiresAt: { gt: new Date() }` do `findFirst` deixava a suíte
     * inteira verde.
     *
     * É vizinho direto do B4: os dois terminam no painel afirmando uma conexão
     * que não há, e o médico só descobre ao tentar assinar.
     *
     * ⚠️ A trava é sobre o `where` que a action MONTA — o dublê registra o
     * filtro em vez de reimplementá-lo, porque reimplementar seria escrever a
     * fixture a partir da minha crença sobre ele.
     */
    const wheres: Record<string, unknown>[] = [];
    vi.doMock("@repo/db", () => ({
      withTenant: async (_t: string, fn: (tx: unknown) => unknown) =>
        fn({
          signatureSession: {
            findFirst: async ({ where }: { where: Record<string, unknown> }) => {
              wheres.push(where);
              return null;
            },
          },
        }),
      prisma: { user: { findUnique: async () => ({ crm: "CRM/SP 1" }) } },
    }));
    vi.doMock("@/lib/app-context", () => ({
      requireAppContext: async () => ({
        tenantId: TENANT,
        userId: USUARIO,
        memberRole: "MEDICO",
      }),
    }));
    vi.stubEnv("SIGNATURE_ADAPTER", "mock");

    const { getSignatureState } = await import("@/lib/actions/signature");
    await getSignatureState();

    expect(wheres).toHaveLength(1);
    const filtro = wheres[0]!;
    expect(filtro.status).toBe("ATIVA");
    /* A METADE QUE FALTAVA: sem isto, uma sessão ATIVA com janela vencida
       voltaria como conectada. */
    expect(filtro.expiresAt).toMatchObject({ gt: expect.any(Date) });
  });
});
