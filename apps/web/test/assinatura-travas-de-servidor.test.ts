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
