// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * A ESCOLHA DO ADAPTER DE ASSINATURA — `buildSignature()`.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ POR QUE ESTE ARQUIVO EXISTE, e a lição é sobre MIM
 *
 * O `AC-1.3.4` diz: *"NODE_ENV=production sem SIGNATURE_ADAPTER lança erro no
 * boot, não cai em mock"*. Eu o marquei como **provado** na SPEC — por
 * LEITURA. O sensor de discriminação do gate `testar-sistema` derrubou isso:
 * **seis mutações sobreviveram** em `lib/signature.ts`, inclusive negar a
 * guarda inteira da linha 48, que é literalmente o critério. Suíte verde,
 * critério sem trava nenhuma.
 *
 * ⚠️ É a classe de erro dominante desta base: afirmar sobre o objeto errado.
 * A suíte de sabotagem cobria `assinarPdf` e a leitura da credencial, e eu li
 * "assinatura coberta". `buildSignature` não tinha um caso sequer.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ `isProd` É LIDO NA CARGA DO MÓDULO (`const isProd = ...` no topo), não
 * dentro da função. Por isso cada caso faz `vi.resetModules()` e reimporta:
 * mudar `process.env.NODE_ENV` depois do import não moveria nada, e o teste
 * daria verde por não estar medindo o que diz medir.
 */

/*
 * ⚠️ `vi.stubEnv` e NÃO `process.env.X = ...`. O tipo de `NODE_ENV` é
 * somente-leitura no `@types/node` desta versão, então a atribuição direta
 * REPROVA no `tsc` — e passa no vitest, porque o esbuild apaga os tipos.
 * Foi assim que este arquivo ficou verde e vermelho ao mesmo tempo por uns
 * minutos: suíte passando, `pnpm check-types` quebrado.
 */
afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

beforeEach(() => {
  vi.resetModules();
});

/**
 * Reimporta o módulo DEPOIS de mexer nas envs — ver o aviso do cabeçalho.
 *
 * ⚠️ Devolve TAMBÉM as classes, carregadas do MESMO registro. `resetModules`
 * cria uma cópia nova do grafo, e a classe importada no topo do arquivo
 * deixa de ser a mesma IDENTIDADE que a instância construída aqui dentro —
 * `toBeInstanceOf` falha com a mensagem absurda "expected
 * MockSignatureAdapter to be an instance of MockSignatureAdapter".
 * Comparar contra `constructor.name` esconderia o problema em vez de
 * resolvê-lo; pegar a classe do mesmo registro resolve.
 */
async function carregar() {
  vi.resetModules();
  const [mod, adapters] = await Promise.all([
    import("@/lib/signature"),
    import("@repo/core/adapters"),
  ]);
  return { ...mod, ...adapters };
}

describe("produção sem escolha explícita", () => {
  it("🔴 NODE_ENV=production sem SIGNATURE_ADAPTER LANÇA — nunca cai em mock @spec:AC-1.3.4", async () => {
    /*
     * O critério inteiro. Se esta guarda cair, produção emite receita com a
     * tarja "ASSINATURA DE TESTE — SEM VALIDADE JURÍDICA", e quem descobre é
     * o farmacêutico, não nós.
     */
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("SIGNATURE_ADAPTER", undefined);
    const { buildSignature } = await carregar();
    expect(() => buildSignature()).toThrow(/sem adapter configurado em produção/i);
  });

  it("NODE_ENV=production com valor DESCONHECIDO também lança @spec:AC-1.3.4", async () => {
    /* `SIGNATURE_ADAPTER=bry` é o caso real: o valor que ficou em alguma env
       da Vercel depois da D50. Não pode virar mock silencioso. */
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("SIGNATURE_ADAPTER", "bry");
    const { buildSignature } = await carregar();
    expect(() => buildSignature()).toThrow(/sem adapter configurado em produção/i);
  });

  it("produção com SIGNATURE_ADAPTER=mock é ESCOLHA e passa @spec:AC-1.3.4", async () => {
    /*
     * O outro lado, e ele importa: sem este caso, "lança em produção" poderia
     * ser implementado lançando SEMPRE, e a guarda passaria por excesso.
     */
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("SIGNATURE_ADAPTER", "mock");
    const { buildSignature, MockSignatureAdapter } = await carregar();
    expect(buildSignature()).toBeInstanceOf(MockSignatureAdapter);
  });

  it("fora de produção, sem env nenhuma, o default é o mock @spec:AC-1.3.3", async () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("SIGNATURE_ADAPTER", undefined);
    const { buildSignature, MockSignatureAdapter } = await carregar();
    expect(buildSignature()).toBeInstanceOf(MockSignatureAdapter);
  });
});

describe("certillion", () => {
  it("sem as credenciais, LANÇA em vez de construir um adapter mudo @spec:AC-1.3.4", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("SIGNATURE_ADAPTER", "certillion");
    vi.stubEnv("CERTILLION_CLIENT_ID", undefined);
    vi.stubEnv("CERTILLION_CLIENT_SECRET", undefined);
    const { buildSignature } = await carregar();
    expect(() => buildSignature()).toThrow(/CERTILLION_CLIENT_ID/);
  });

  it("com só METADE das credenciais, também lança @spec:AC-1.3.4", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("SIGNATURE_ADAPTER", "certillion");
    vi.stubEnv("CERTILLION_CLIENT_ID", "cid");
    vi.stubEnv("CERTILLION_CLIENT_SECRET", undefined);
    const { buildSignature } = await carregar();
    expect(() => buildSignature()).toThrow(/CERTILLION_CLIENT_SECRET/);
  });

  it("com as duas, constrói o adapter real @spec:AC-1.3.4", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("SIGNATURE_ADAPTER", "certillion");
    vi.stubEnv("CERTILLION_CLIENT_ID", "cid");
    vi.stubEnv("CERTILLION_CLIENT_SECRET", "csec");
    vi.stubEnv("CERTILLION_ENV", "production");
    const { buildSignature, CertillionSignatureAdapter } = await carregar();
    expect(buildSignature()).toBeInstanceOf(CertillionSignatureAdapter);
  });

  it("⚠️ CERTILLION_ENV só decide o AVISO — o adapter real é o mesmo", async () => {
    /*
     * Guarda contra a leitura errada mais provável desta env: alguém tratar
     * `test` como sandbox. Não existe sandbox na Certillion. Se um dia
     * `CERTILLION_ENV=test` passar a devolver o mock, este caso fica vermelho
     * — e é para ficar: seria assinatura de mentira sob um nome que sugere
     * "ambiente de teste".
     */
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("SIGNATURE_ADAPTER", "certillion");
    vi.stubEnv("CERTILLION_CLIENT_ID", "cid");
    vi.stubEnv("CERTILLION_CLIENT_SECRET", "csec");
    vi.stubEnv("CERTILLION_ENV", "test");
    const { buildSignature, CertillionSignatureAdapter } = await carregar();
    expect(buildSignature()).toBeInstanceOf(CertillionSignatureAdapter);
  });

  it("🔴 mas o AVISO tem de sair do lado certo — é o guardrail R1 @spec:AC-1.2.3", async () => {
    /*
     * ☠️ MUTAÇÃO SOBREVIVENTE. O caso acima prova que o TIPO do adapter não
     * muda com `CERTILLION_ENV` — e inverter o comparador desta linha passava
     * por ele liso, porque o tipo realmente não muda. O que muda é o `env`
     * que chega ao adapter, e com ele o aviso da regra R1.
     *
     * A consequência de perder o aviso não é cosmética: ele é a única coisa
     * que diz "esta credencial vence 90 dias depois de 20/08/2026". Sem ele,
     * o sistema para no dia 91 sem explicação — que é, palavra por palavra, o
     * sintoma que o `certillion-troubleshooting.md` lista para a regra R1.
     */
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      vi.stubEnv("NODE_ENV", "production");
      vi.stubEnv("SIGNATURE_ADAPTER", "certillion");
      vi.stubEnv("CERTILLION_CLIENT_ID", "cid");
      vi.stubEnv("CERTILLION_CLIENT_SECRET", "csec");

      vi.stubEnv("CERTILLION_ENV", "test");
      (await carregar()).buildSignature();
      expect(warn).toHaveBeenCalledTimes(1);
      expect(String(warn.mock.calls[0]![0])).toContain("200 assinaturas");

      warn.mockClear();
      vi.stubEnv("CERTILLION_ENV", "production");
      (await carregar()).buildSignature();
      expect(warn).not.toHaveBeenCalled();
    } finally {
      warn.mockRestore();
    }
  });
});

describe("🔴 signatureRedirectUri — a FONTE ÚNICA das duas pontas do OAuth", () => {
  /*
   * Achado do gate `verificar-seguranca:full`. A action montava a URL a partir
   * de `NEXT_PUBLIC_APP_URL` e o callback a partir de `req.nextUrl.origin` —
   * iguais em localhost, diferentes em qualquer deploy com domínio próprio.
   * O `/token` responde `invalid_grant` DEPOIS de o médico ter autenticado no
   * celular, queimando a autorização, e a mensagem não diz qual ponta errou.
   */
  it("sai de NEXT_PUBLIC_APP_URL, nunca do cabeçalho da requisição", async () => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://dashboard.zymaclinic.com.br");
    const { signatureRedirectUri } = await carregar();
    expect(signatureRedirectUri()).toBe(
      "https://dashboard.zymaclinic.com.br/api/assinatura/callback",
    );
  });

  it("barra final na env não muda o resultado — é byte a byte que o /token compara", async () => {
    /* O modo de falha mais chato desta regra: `.../` e `...` são URLs
       diferentes para o fornecedor, e a env é digitada à mão na Vercel. */
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://dashboard.zymaclinic.com.br/");
    const { signatureRedirectUri } = await carregar();
    expect(signatureRedirectUri()).toBe(
      "https://dashboard.zymaclinic.com.br/api/assinatura/callback",
    );
  });

  it("🔒 TRAVA: o callback não pode montar o redirect_uri por conta própria", async () => {
    const { readFileSync } = await import("node:fs");
    const { fileURLToPath } = await import("node:url");
    const rota = readFileSync(
      fileURLToPath(new URL("../app/api/assinatura/callback/route.ts", import.meta.url)),
      "utf8",
    );
    expect(rota).not.toMatch(/nextUrl\.origin/);
    expect(rota).toMatch(/signatureRedirectUri\(\)/);
  });
});

describe("signatureProviders", () => {
  it("só diz `true` quando o adapter é certillion E as duas credenciais existem", async () => {
    vi.stubEnv("SIGNATURE_ADAPTER", "certillion");
    vi.stubEnv("CERTILLION_CLIENT_ID", "cid");
    vi.stubEnv("CERTILLION_CLIENT_SECRET", "csec");
    expect((await carregar()).signatureProviders.certillion).toBe(true);

    vi.stubEnv("SIGNATURE_ADAPTER", "mock");
    expect((await carregar()).signatureProviders.certillion).toBe(false);

    vi.stubEnv("SIGNATURE_ADAPTER", "certillion");
    vi.stubEnv("CERTILLION_CLIENT_SECRET", undefined);
    expect((await carregar()).signatureProviders.certillion).toBe(false);
  });
});
