// @vitest-environment node
import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * `startSignatureAuth` — o LADO QUE ESCREVE o par PKCE (feature 2.1).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ POR QUE ESTE ARQUIVO EXISTE, e a lição é sobre MIM (de novo)
 *
 * Eu escrevi a suíte do CALLBACK, rodei 8 casos verdes e ia seguir. O sensor
 * de mutação derrubou: das 9 sabotagens, **duas sobreviveram** — e as duas
 * viviam aqui, no `startSignatureAuth`, que não tinha um caso sequer:
 *
 *   M8  `codeVerifier: pkce.codeVerifier` → `null` — o verifier NUNCA é
 *       persistido. O callback recusaria tudo com `verifier_ausente`, e os
 *       oito casos do outro arquivo continuavam verdes porque eles SEMEIAM a
 *       linha do banco já preenchida.
 *   M9  `codeChallenge: pkce.codeChallenge` → `generatePKCE().codeChallenge`
 *       — desafio de um par, verifier de OUTRO. É a falha mais cara possível
 *       deste sprint: o `/token` responde `invalid_grant` DEPOIS de o médico
 *       ter autenticado no celular, a autorização dele queima, e o sintoma
 *       parece defeito do fornecedor.
 *
 * ⚠️ É a classe de erro dominante desta base: **asserção sobre o objeto
 * errado**. Eu testei o leitor e li "PKCE coberto".
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * COMO O CASO DA M9 DISCRIMINA
 *
 * Não basta ver que um `codeChallenge` foi enviado e um `codeVerifier` foi
 * gravado — com dois pares diferentes, os dois campos existem e parecem bons.
 * A asserção RECOMPUTA o desafio a partir do verifier guardado, com a mesma
 * fórmula que o RFC 7636 define para o método S256, e compara. Só o par certo
 * fecha a conta, e a conta não sai do código do produto: sai do `node:crypto`.
 */

const TENANT = "org_1";
const USUARIO = "user_1";

/** `base64url(SHA-256(verifier))` — a definição do S256, do RFC 7636. */
function desafioEsperadoPara(verifier: string) {
  return createHash("sha256").update(verifier).digest("base64url");
}

function montarBancada(opts: { crm?: string | null } = {}) {
  const criadas: Record<string, unknown>[] = [];
  const auditoria: { action: string; metadata: unknown }[] = [];
  /** O que foi entregue ao adapter para virar a URL do PSC. */
  const enviadoAoPsc: Record<string, unknown>[] = [];

  const tx = {
    signatureSession: {
      deleteMany: async () => ({ count: 0 }),
      create: async ({ data }: { data: Record<string, unknown> }) => {
        criadas.push(data);
        return data;
      },
    },
    auditLog: {
      create: async ({ data }: { data: { action: string; metadata: unknown } }) => {
        auditoria.push({ action: data.action, metadata: data.metadata });
        return data;
      },
    },
  };

  vi.doMock("@repo/db", () => ({
    withTenant: async (_t: string, fn: (t: typeof tx) => unknown) => fn(tx),
    prisma: {
      user: {
        findUnique: async () => ({ crm: opts.crm === undefined ? "CRM/SP 123456" : opts.crm }),
      },
    },
  }));

  vi.doMock("@/lib/app-context", () => ({
    requireAppContext: async () => ({
      tenantId: TENANT,
      userId: USUARIO,
      memberRole: "MEDICO",
    }),
  }));

  vi.doMock("@/lib/signature", () => ({
    signatureRedirectUri: () => "https://app.zyma.test/api/assinatura/callback",
    buildSignature: () => ({
      createAuthLink: async (req: Record<string, unknown>) => {
        enviadoAoPsc.push(req);
        return { url: "https://psc.exemplo/authorize?x=1" };
      },
    }),
  }));

  return { criadas, auditoria, enviadoAoPsc };
}

async function iniciar(input: Record<string, unknown> = {}) {
  const { startSignatureAuth } = await import("@/lib/actions/signature");
  return startSignatureAuth({ pscName: "VIDAAS", ...input });
}

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
});

describe("o par PKCE: uma metade vai ao PSC, a outra fica no banco", () => {
  it("🔴 o desafio enviado é o SHA-256 do verifier gravado — mesmo par @spec:AC-2.1.2", async () => {
    /*
     * A trava da M9. Se as duas metades vierem de pares diferentes, os dois
     * campos continuam preenchidos e plausíveis — e só esta conta reprova.
     */
    const { criadas, enviadoAoPsc } = montarBancada();
    const res = await iniciar();

    expect(res.ok).toBe(true);
    expect(enviadoAoPsc).toHaveLength(1);
    expect(criadas).toHaveLength(1);

    const verifierGravado = criadas[0]!.codeVerifier as string;
    const desafioEnviado = enviadoAoPsc[0]!.codeChallenge as string;

    expect(typeof verifierGravado).toBe("string");
    expect(verifierGravado.length).toBeGreaterThan(20);
    expect(desafioEnviado).toBe(desafioEsperadoPara(verifierGravado));
  });

  it("o verifier é PERSISTIDO, não descartado @spec:AC-2.1.2", async () => {
    /* A trava da M8, dita de forma direta: sem esta linha no banco, o
       callback recusa toda conexão com `verifier_ausente` — e a suíte do
       callback não veria, porque ela semeia a linha já preenchida. */
    const { criadas } = montarBancada();
    await iniciar();

    expect(criadas[0]!.codeVerifier).toBeTruthy();
  });

  it("dois fluxos seguidos usam pares DIFERENTES @spec:AC-2.1.2", async () => {
    /* Reaproveitar o par entre fluxos é o caminho mais curto para
       `invalid_grant`. Um `generatePKCE()` içado para fora da função (constante
       de módulo, por exemplo) passaria nos dois casos acima e cairia aqui. */
    const a = montarBancada();
    await iniciar();
    vi.resetModules();
    const b = montarBancada();
    await iniciar();

    expect(a.criadas[0]!.codeVerifier).not.toBe(b.criadas[0]!.codeVerifier);
  });
});

describe("a duração pedida atravessa da tela até o PSC", () => {
  it("o que o médico escolhe é o que vai ao PSC e o que fica gravado @spec:AC-2.1.3", async () => {
    /* 1 h — deliberadamente NÃO o default de 12 h, senão o caso passaria
       também num código que ignora a escolha e manda a constante. */
    const { criadas, enviadoAoPsc } = montarBancada();
    await iniciar({ lifetimeSec: 3600 });

    expect(enviadoAoPsc[0]!.lifetimeSec).toBe(3600);
    expect(criadas[0]!.lifetimeSec).toBe(3600);
  });

  it("sem escolha explícita, o padrão é 12 h @spec:AC-2.1.3", async () => {
    /* O dia de consultas (feature 2.2, item 2). */
    const { enviadoAoPsc } = montarBancada();
    await iniciar();

    expect(enviadoAoPsc[0]!.lifetimeSec).toBe(43200);
  });

  it("duração fora de SIGNATURE_SESSION_OPTIONS é recusada @spec:AC-2.1.3", async () => {
    /* A validação é do Zod na borda. Um valor arbitrário chegaria ao PSC como
       pedido de sessão que não oferecemos. */
    const { enviadoAoPsc } = montarBancada();
    const res = await iniciar({ lifetimeSec: 999999 });

    expect(res.ok).toBe(false);
    expect(enviadoAoPsc).toHaveLength(0);
  });

  it("o pedido entra na trilha de auditoria — e o verifier NÃO @spec:AC-2.1.2", async () => {
    /* Trilha de auditoria não guarda segredo. */
    const { auditoria } = montarBancada();
    await iniciar({ lifetimeSec: 14400 });

    const inicio = auditoria.find((a) => a.action === "signature.auth_started");
    expect(inicio?.metadata).toMatchObject({ provider: "VIDAAS", lifetimeSec: 14400 });
    expect(JSON.stringify(inicio?.metadata)).not.toContain("codeVerifier");
  });
});

describe("o guarda do sprint 1 saiu", () => {
  it("🔴 com SIGNATURE_ADAPTER=certillion a conexão NÃO é mais recusada aqui", async () => {
    /*
     * O sprint 1 barrava `certillion` neste ponto porque a coluna
     * `codeVerifier` não existia. A 2.1 criou a coluna e o guarda tinha de
     * sair — esquecê-lo deixaria o fornecedor recusado com um sintoma que
     * parece defeito DELE.
     *
     * ⚠️ O `buildSignature` aqui é dublê, então o valor da env não troca
     * adapter nenhum: o que este caso mede é a AUSÊNCIA da recusa precoce.
     */
    vi.stubEnv("SIGNATURE_ADAPTER", "certillion");
    const { enviadoAoPsc } = montarBancada();
    const res = await iniciar();

    expect(res.ok).toBe(true);
    expect(enviadoAoPsc).toHaveLength(1);
    vi.unstubAllEnvs();
  });
});

describe("as guardas que NÃO saem", () => {
  it("sem CRM, nada é enviado ao PSC", async () => {
    /* Regra de produto anterior a este sprint, e ela continua de pé: o CRM
       sai no carimbo da assinatura. */
    const { enviadoAoPsc } = montarBancada({ crm: null });
    const res = await iniciar();

    expect(res.ok).toBe(false);
    expect(enviadoAoPsc).toHaveLength(0);
  });
});

describe("o freio de laço protege a cota do médico NO PROVEDOR", () => {
  it("🔴 depois de 6 tentativas em 5 min, a 7ª é recusada @spec:AC-2.1.2", async () => {
    /*
     * Achado A5 do gate `verificar-seguranca:full`.
     *
     * ☠️ O que este freio protege NÃO é o nosso servidor: cada chamada bate no
     * `/authorize` do PSC, e o fornecedor limita por CPF (regra R7, ~80/min).
     * Um laço aqui queima a cota do médico NO PROVEDOR DELE — e quem para de
     * conseguir assinar é ele, num limite que o nosso suporte não zera.
     *
     * ✅ Desde 31/08/2026 (B10) o `rateLimit` roda sobre Upstash Redis em
     * produção — compartilhado entre instâncias, não mais um `Map` por
     * processo. Este teste não configura as envs do Upstash, então mede o
     * fallback local (mesmo `Map`, ver docblock de `lib/rate-limit.ts`), que
     * continua correto para uma suíte de processo único.
     */
    const { enviadoAoPsc } = montarBancada();

    for (let i = 0; i < 6; i += 1) {
      const ok = await iniciar();
      expect(ok.ok, `tentativa ${i + 1} deveria passar`).toBe(true);
    }
    expect(enviadoAoPsc).toHaveLength(6);

    const setima = await iniciar();
    expect(setima.ok).toBe(false);
    /* E o principal: NÃO bateu no PSC de novo. */
    expect(enviadoAoPsc).toHaveLength(6);
    if (setima.ok) return;
    /* A mensagem explica de quem é o limite — senão o médico abre chamado. */
    expect(setima.error.toLowerCase()).toMatch(/provedor|aguarde/);
  });
});
