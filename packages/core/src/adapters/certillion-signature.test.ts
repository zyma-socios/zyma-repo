import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import {
  CERTILLION_DEFAULT_BASE_URL,
  CERTILLION_MAX_UPLOAD_BYTES,
  CERTILLION_SIGNER_BASE_URL,
  CERTILLION_STATUS,
  CertillionSignatureAdapter,
  SIGNATURE_TIMEOUT_MS,
  generatePKCE,
} from "./certillion-signature";
import {
  SignatureAuthExpiredError,
  SignatureCertificateInvalidError,
  SignatureDocumentRejectedError,
  SignatureError,
  SignatureNoCreditsError,
  SignatureRejectedError,
  SignatureTimeoutError,
} from "../errors";
import type { SignatureCredential } from "@repo/contracts";

/*
 * 🔴 NENHUM CASO AQUI CHAMA A API REAL, e isto não é preferência de estilo:
 * não existe sandbox na Certillion (gap G3). Toda assinatura é ICP-Brasil de
 * verdade, sai do balde ÚNICO de 200/mês e é cobrada. Uma suíte que chamasse
 * a API real deixaria o médico sem assinar por ter rodado `pnpm test` num
 * laço. O `fetchFn` é injetado em todos os casos.
 *
 * A contrapartida honesta: dublê confirma a forma que EU escrevi, não a que o
 * fornecedor entrega. Por isso os payloads abaixo foram conferidos contra
 * `docs/certillion/certillion-openapi.yaml` (o contrato dele), e não contra a
 * minha lembrança — e por isso o AC-1.2.1/AC-1.2.2 exigem uma rodada real com
 * validação em ferramenta externa antes de o sprint fechar.
 */

const CLIENT_TOKEN_OK = {
  ok: true,
  status: 200,
  json: async () => ({ access_token: "sys-token", expires_in: 300, token_type: "Bearer" }),
};

function resposta(body: unknown, init?: { ok?: boolean; status?: number }): Response {
  const payload = {
    ok: init?.ok ?? true,
    status: init?.status ?? 200,
    json: async () => body,
    arrayBuffer: async () => new ArrayBuffer(0),
  };
  return { ...payload, clone: () => payload } as unknown as Response;
}

function bytesResposta(bytes: Uint8Array): Response {
  const payload = {
    ok: true,
    status: 200,
    json: async () => {
      throw new Error("não é JSON");
    },
    arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
  };
  return { ...payload, clone: () => payload } as unknown as Response;
}

const logger = { warn: vi.fn(), error: vi.fn() };

function makeAdapter(
  handler: (url: string, init?: RequestInit) => Promise<Response> | Response,
  env: "test" | "production" = "production",
) {
  const fetchFn = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url.includes("/oauth/client_token")) return resposta(await CLIENT_TOKEN_OK.json());
    return handler(url, init);
  });
  const adapter = new CertillionSignatureAdapter({
    clientId: "cid",
    clientSecret: "csec",
    env,
    fetchFn: fetchFn as unknown as typeof fetch,
    logger,
  });
  return { adapter, fetchFn };
}

const credential: SignatureCredential = {
  accessToken: "signing-token",
  expiresAt: new Date(Date.now() + 3600_000),
  subjectName: "DR TESTE",
  cpf: null,
};

describe("generatePKCE", () => {
  it("o challenge é base64url(SHA-256(verifier)) — o par confere @spec:AC-1.2.3", () => {
    const { codeVerifier, codeChallenge } = generatePKCE();
    /* O esperado sai de uma fonte independente (node:crypto recalculando),
       não da mesma suposição que o código faz. */
    const esperado = createHash("sha256").update(codeVerifier).digest("base64url");
    expect(codeChallenge).toBe(esperado);
    // base64url: sem +, / ou =
    expect(codeChallenge).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(codeVerifier).toMatch(/^[A-Za-z0-9_-]+$/);
  });

  it("gera par NOVO a cada chamada — reaproveitar entre fluxos dá invalid_grant @spec:AC-1.2.3", () => {
    const a = generatePKCE();
    const b = generatePKCE();
    expect(a.codeVerifier).not.toBe(b.codeVerifier);
  });
});

describe("getClientToken", () => {
  it("cacheia o token do sistema — dois uploads, UMA chamada de token @spec:AC-1.2.3", async () => {
    const { adapter, fetchFn } = makeAdapter(() =>
      resposta({ document_hash: "dh-1", status: { code: CERTILLION_STATUS.REQUEST_OK } }),
    );
    await adapter.uploadDocument({ pdf: new Uint8Array([1, 2, 3]) });
    await adapter.uploadDocument({ pdf: new Uint8Array([4, 5, 6]) });

    const chamadasDeToken = fetchFn.mock.calls.filter((c) =>
      String(c[0]).includes("/oauth/client_token"),
    );
    expect(chamadasDeToken).toHaveLength(1);
  });

  it("a validade do cache é a CONCEDIDA, não o default de 300 s @spec:AC-1.2.3", async () => {
    /*
     * ☠️ ESTE CASO NASCEU DE UMA MUTAÇÃO SOBREVIVENTE, e a causa é a
     * armadilha registrada no AGENTS.md: os outros casos usavam
     * `expires_in: 300` — o MESMO valor do fallback. Trocar
     * `typeof json.expires_in === "number"` por `!==` (ou seja: ignorar o
     * que o provedor mandou e usar sempre 300) produzia saída IDÊNTICA, e a
     * suíte ficava verde sobre um adapter que despreza a validade concedida.
     * O esperado tem de vir de um número em que o certo e o errado DIFEREM.
     *
     * Na vida real, a diferença é uma chamada de token por operação em vez
     * de uma por hora — e, no outro sentido (concedido MENOR que 300), um
     * token vencido indo para o upload e voltando 401.
     */
    vi.useFakeTimers();
    try {
      const fetchFn = vi.fn(async (input: RequestInfo | URL) => {
        if (String(input).includes("/oauth/client_token")) {
          return resposta({ access_token: "sys-token", expires_in: 3600 });
        }
        return resposta({ document_hash: "dh" });
      });
      const adapter = new CertillionSignatureAdapter({
        clientId: "cid",
        clientSecret: "csec",
        env: "production",
        fetchFn: fetchFn as unknown as typeof fetch,
        logger,
      });

      await adapter.uploadDocument({ pdf: new Uint8Array([1]) });
      // +1000 s: dentro de 3600, fora de 300. É aqui que os dois divergem.
      vi.advanceTimersByTime(1_000_000);
      await adapter.uploadDocument({ pdf: new Uint8Array([2]) });

      const chamadasDeToken = fetchFn.mock.calls.filter((c) =>
        String(c[0]).includes("/oauth/client_token"),
      );
      expect(chamadasDeToken).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("sem `expires_in` no corpo, cai no default de 300 s @spec:AC-1.2.3", async () => {
    /* O outro lado do caso acima: o fallback existe e é exercitado. Sem
       este, "usar o concedido" poderia ser implementado explodindo quando o
       campo falta — e o provedor não promete mandá-lo. */
    vi.useFakeTimers();
    try {
      const fetchFn = vi.fn(async (input: RequestInfo | URL) => {
        if (String(input).includes("/oauth/client_token")) {
          return resposta({ access_token: "sys-token" });
        }
        return resposta({ document_hash: "dh" });
      });
      const adapter = new CertillionSignatureAdapter({
        clientId: "cid",
        clientSecret: "csec",
        env: "production",
        fetchFn: fetchFn as unknown as typeof fetch,
        logger,
      });

      await adapter.uploadDocument({ pdf: new Uint8Array([1]) });
      vi.advanceTimersByTime(1_000_000);
      await adapter.uploadDocument({ pdf: new Uint8Array([2]) });

      const chamadasDeToken = fetchFn.mock.calls.filter((c) =>
        String(c[0]).includes("/oauth/client_token"),
      );
      // Passou muito de 300 s: o token TEM de ser pedido de novo.
      expect(chamadasDeToken).toHaveLength(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("pede o token com grant_type=client_credentials, form-urlencoded @spec:AC-1.2.3", async () => {
    const { adapter, fetchFn } = makeAdapter(() => resposta({ document_hash: "dh-1" }));
    await adapter.uploadDocument({ pdf: new Uint8Array([1]) });

    const [url, init] = fetchFn.mock.calls[0]!;
    expect(String(url)).toBe(`${CERTILLION_DEFAULT_BASE_URL}/oauth/client_token`);
    expect((init as RequestInit).method).toBe("POST");
    expect((init as RequestInit).headers).toMatchObject({
      "Content-Type": "application/x-www-form-urlencoded",
    });
    const body = (init as RequestInit).body as URLSearchParams;
    expect(body.get("grant_type")).toBe("client_credentials");
    expect(body.get("client_id")).toBe("cid");
    expect(body.get("client_secret")).toBe("csec");
  });
});

describe("listarPscs — o que dá para provar SEM certificado nenhum", () => {
  it("devolve a lista viva do /psc-info, com o token do SISTEMA @spec:AC-1.2.3", async () => {
    /*
     * ⚠️ Esta rota exige só o token do sistema — não depende de certificado de
     * pessoa nenhuma. É por isso que ela é o primeiro degrau exercitável
     * quando se tem a credencial de integração e não se tem e-CPF.
     */
    const { adapter, fetchFn } = makeAdapter((url) => {
      expect(url).toBe(`${CERTILLION_DEFAULT_BASE_URL}/oauth/psc-info`);
      return resposta(["VIDAAS", "SAFEID", "REMOTEID", "NEOID", "VAULTID", "BIRDID"]);
    });
    const lista = await adapter.listarPscs();
    expect(lista).toContain("VIDAAS");
    expect(lista).toHaveLength(6);

    const chamada = fetchFn.mock.calls.find((c) => String(c[0]).includes("/psc-info"))!;
    expect((chamada[1] as RequestInit).headers).toMatchObject({
      Authorization: "Bearer sys-token",
    });
  });

  it("a lista real pode trazer PSC fora da lista conhecida — e isso é o ponto @spec:AC-1.2.3", async () => {
    /* É a lacuna L4: o enum fechado ficaria desatualizado sozinho. */
    const { adapter } = makeAdapter(() => resposta(["VIDAAS", "PSC_QUE_NAO_CONHECIAMOS"]));
    await expect(adapter.listarPscs()).resolves.toContain("PSC_QUE_NAO_CONHECIAMOS");
  });

  it("resposta que não é lista vira erro, não lista vazia @spec:AC-1.2.3", async () => {
    /* Lista vazia deixaria a tela de conectar certificado em branco sem que
       ninguém soubesse por quê — falha silenciosa é pior que erro. */
    const { adapter } = makeAdapter(() => resposta({ psc: "VIDAAS" }));
    await expect(adapter.listarPscs()).rejects.toBeInstanceOf(SignatureError);
  });

  it("erro do fornecedor sobe traduzido @spec:AC-1.2.5", async () => {
    const { adapter } = makeAdapter(() =>
      resposta({ status: { code: CERTILLION_STATUS.TOKEN_VALIDITY_INVALID } }, { ok: false, status: 401 }),
    );
    await expect(adapter.listarPscs()).rejects.toBeInstanceOf(SignatureAuthExpiredError);
  });
});

describe("createAuthLink", () => {
  it("monta a URL do /authorize com PKCE, manager_id e signature_session @spec:AC-1.2.3", async () => {
    const { adapter } = makeAdapter(() => resposta({}));
    const { url } = await adapter.createAuthLink({
      pscName: "VIDAAS",
      redirectUri: "https://app.zyma.com.br/api/assinatura/callback",
      state: "s1",
      codeChallenge: "desafio-abc",
      lifetimeSec: 14400,
    });
    const parsed = new URL(url);
    expect(`${parsed.origin}${parsed.pathname}`).toBe(
      `${CERTILLION_DEFAULT_BASE_URL}/oauth/authorize`,
    );
    expect(parsed.searchParams.get("response_type")).toBe("code");
    // manager_id recebe o valor do client_id — omiti-lo devolve 404 (R14).
    expect(parsed.searchParams.get("manager_id")).toBe("cid");
    expect(parsed.searchParams.get("code_challenge")).toBe("desafio-abc");
    expect(parsed.searchParams.get("code_challenge_method")).toBe("S256");
    expect(parsed.searchParams.get("scope")).toBe("signature_session");
    expect(parsed.searchParams.get("lifetime")).toBe("14400");
    expect(parsed.searchParams.get("state")).toBe("s1");
    expect(parsed.searchParams.get("redirect_uri")).toBe(
      "https://app.zyma.com.br/api/assinatura/callback",
    );
  });

  it("CERTILLION_SIGNER troca o servidor para cloud-ws — o outro devolve 404 @spec:AC-1.2.3", async () => {
    const { adapter } = makeAdapter(() => resposta({}));
    const { url } = await adapter.createAuthLink({
      pscName: "CERTILLION_SIGNER",
      redirectUri: "https://app.zyma.com.br/cb",
      state: "s1",
      codeChallenge: "d",
      lifetimeSec: 3600,
    });
    expect(url.startsWith(`${CERTILLION_SIGNER_BASE_URL}/oauth/authorize`)).toBe(true);
  });
});

describe("completeAuth", () => {
  it("envia os 9 campos do /token, com manager_secret e o redirect_uri igual @spec:AC-1.2.3", async () => {
    const { adapter, fetchFn } = makeAdapter(() =>
      resposta({
        access_token: "signing-token",
        expires_in: 14400,
        authorized_identification: "00000000000",
      }),
    );
    await adapter.completeAuth({
      code: "code-1",
      codeVerifier: "verifier-1",
      pscName: "VIDAAS",
      redirectUri: "https://app.zyma.com.br/cb",
    });
    const chamada = fetchFn.mock.calls.find((c) => String(c[0]).includes("/oauth/token"))!;
    const body = (chamada[1] as RequestInit).body as URLSearchParams;
    expect(body.get("grant_type")).toBe("authorization_code");
    expect(body.get("code")).toBe("code-1");
    expect(body.get("code_verifier")).toBe("verifier-1");
    expect(body.get("manager_id")).toBe("cid");
    expect(body.get("manager_secret")).toBe("csec");
    expect(body.get("psc")).toBe("VIDAAS");
    expect(body.get("redirect_uri")).toBe("https://app.zyma.com.br/cb");
  });

  it("grava o expires_in CONCEDIDO, nunca o lifetime pedido @spec:AC-1.2.3", async () => {
    /*
     * R6: o PSC decide. O SerproID entrega 15 min mesmo quando se pede 12 h —
     * gravar o pedido faria o produto prometer uma janela que não existe.
     * 900 e 43200 são valores em que o certo e o errado DIFEREM.
     */
    const { adapter } = makeAdapter(() =>
      resposta({ access_token: "t", expires_in: 900 }),
    );
    const antes = Date.now();
    const { credential: cred } = await adapter.completeAuth({
      code: "c",
      codeVerifier: "v",
      pscName: "SERPROID",
      redirectUri: "https://x/cb",
    });
    const janelaMs = cred.expiresAt.getTime() - antes;
    expect(janelaMs).toBeGreaterThan(890_000);
    expect(janelaMs).toBeLessThan(910_000);
  });

  it("o CPF vem de authorized_identification, que só existe depois do /token @spec:AC-1.2.3", async () => {
    const { adapter } = makeAdapter(() =>
      resposta({ access_token: "t", expires_in: 300, authorized_identification: "12345678900" }),
    );
    const { credential: cred } = await adapter.completeAuth({
      code: "c",
      codeVerifier: "v",
      pscName: "VIDAAS",
      redirectUri: "https://x/cb",
    });
    expect(cred.cpf).toBe("12345678900");
  });
});

describe("uploadDocument", () => {
  it("manda multipart no campo `file` e devolve o document_hash @spec:AC-1.2.3", async () => {
    const { adapter, fetchFn } = makeAdapter((url) => {
      expect(url).toBe(`${CERTILLION_DEFAULT_BASE_URL}/oauth/document`);
      return resposta({ document_hash: "LaMjHB1oJjHlMtAcC9d4Fg==" });
    });
    const { documentHash } = await adapter.uploadDocument({
      pdf: new Uint8Array([1, 2, 3]),
      alias: "receita",
    });
    expect(documentHash).toBe("LaMjHB1oJjHlMtAcC9d4Fg==");

    const chamada = fetchFn.mock.calls.find((c) => String(c[0]).includes("/oauth/document"))!;
    const init = chamada[1] as RequestInit;
    expect(init.method).toBe("POST");
    expect(init.body).toBeInstanceOf(FormData);
    // O nome do campo é `file` — o OpenAPI o declara como required.
    expect((init.body as FormData).get("file")).toBeTruthy();
    // Content-Type do multipart é do runtime (boundary); não o fixamos.
    expect(init.headers).toMatchObject({ Authorization: "Bearer sys-token" });
  });

  it("acima de 100 KB falha ANTES de chamar — o limite é rígido @spec:AC-1.2.3", async () => {
    const { adapter, fetchFn } = makeAdapter(() => {
      throw new Error("não deveria chamar a API");
    });
    await expect(
      adapter.uploadDocument({ pdf: new Uint8Array(CERTILLION_MAX_UPLOAD_BYTES + 1) }),
    ).rejects.toBeInstanceOf(SignatureError);
    expect(fetchFn).not.toHaveBeenCalled();
  });
});

describe("requestSignature", () => {
  const respostaValida = {
    signatures: [
      { id: "1", transaction_id: "147169519", status: { code: CERTILLION_STATUS.SIGNATURE_VALID } },
    ],
  };

  it("manda PADES + policy do mapa + ICP_BR + hashes, com o token DE ASSINATURA @spec:AC-1.2.3", async () => {
    const { adapter, fetchFn } = makeAdapter(() => resposta(respostaValida));
    const { transactionId } = await adapter.requestSignature({
      credential,
      documentHash: "dh-1",
      profile: "AD_RB",
      alias: "receita",
    });
    expect(transactionId).toBe("147169519");

    const chamada = fetchFn.mock.calls.find((c) => String(c[0]).endsWith("/oauth/signature"))!;
    const init = chamada[1] as RequestInit;
    /* 250 INVALID_ACCESS_TOKEN é o que acontece quando se manda o token do
       SISTEMA aqui. O header tem que ser o da credencial. */
    expect(init.headers).toMatchObject({ Authorization: "Bearer signing-token" });
    const body = JSON.parse(String(init.body));
    expect(body.signature_standard).toBe("PADES");
    expect(body.signature_policy).toBe("AD_RB");
    expect(body.pki_name).toBe("ICP_BR");
    expect(body.detached).toBe(false);
    expect(body.hashes).toEqual([
      { id: "1", alias: "receita", hash: "dh-1", hash_algorithm: "SHA-256" },
    ]);
  });

  it("HTTP 200 com status.code != 140 é ERRO, não sucesso @spec:AC-1.2.4", async () => {
    /*
     * O modo de falha mais caro desta rota: aceitar o 200 sozinho grava um
     * documento "assinado" que não está. O código 110 é processamento em
     * andamento — 200 legítimo, assinatura inexistente.
     */
    const { adapter } = makeAdapter(() =>
      resposta({
        signatures: [
          { id: "1", transaction_id: "tx", status: { code: CERTILLION_STATUS.TRANSACTION_IN_PROGRESS } },
        ],
      }),
    );
    await expect(
      adapter.requestSignature({ credential, documentHash: "dh", profile: "AD_RB" }),
    ).rejects.toBeInstanceOf(SignatureError);
  });

  it("cada status.code do mapa vira o erro de domínio certo @spec:AC-1.2.5", async () => {
    const casos = [
      [CERTILLION_STATUS.TOKEN_VALIDITY_INVALID, SignatureAuthExpiredError],
      [CERTILLION_STATUS.INVALID_ACCESS_TOKEN, SignatureAuthExpiredError],
      [CERTILLION_STATUS.ACCOUNT_NO_CREDIT, SignatureNoCreditsError],
      [CERTILLION_STATUS.USERS_EXCEEDED_MAXIMUM_ALLOWED, SignatureNoCreditsError],
      [CERTILLION_STATUS.TRANSACTION_NOT_AUTHORIZED, SignatureRejectedError],
      [CERTILLION_STATUS.USER_CANCELED, SignatureRejectedError],
      [CERTILLION_STATUS.TIMEOUT, SignatureTimeoutError],
      [CERTILLION_STATUS.CERTIFICATE_INVALID, SignatureCertificateInvalidError],
      [CERTILLION_STATUS.CERTIFICATE_REVOKED, SignatureCertificateInvalidError],
      [CERTILLION_STATUS.CERTIFICATE_EXPIRED, SignatureCertificateInvalidError],
      [CERTILLION_STATUS.CERTIFICATE_NOT_FOUND, SignatureCertificateInvalidError],
      [CERTILLION_STATUS.DOCUMENT_NOT_FOUND, SignatureDocumentRejectedError],
      [CERTILLION_STATUS.WRONG_DOCUMENT_HASH, SignatureDocumentRejectedError],
      [CERTILLION_STATUS.WRONG_DOCUMENT_TYPE, SignatureDocumentRejectedError],
    ] as const;

    for (const [code, Erro] of casos) {
      const { adapter } = makeAdapter(() =>
        resposta({ signatures: [{ id: "1", status: { code } }] }),
      );
      await expect(
        adapter.requestSignature({ credential, documentHash: "dh", profile: "AD_RB" }),
        `status.code ${code}`,
      ).rejects.toBeInstanceOf(Erro);
    }
  });

  it("711/712/713 são a ÚNICA classe que a 4.3 deixa seguir o lote @spec:AC-1.2.5", async () => {
    /*
     * A distinção precisa sobreviver por `instanceof`, não por código dentro
     * de SignatureError: é ela que separa "falha daquele documento, segue o
     * lote" de "aborta tudo". Este caso assere os dois lados — senão um
     * refactor que colapsasse as classes passaria despercebido.
     */
    const { adapter: recusaDoc } = makeAdapter(() =>
      resposta({ signatures: [{ id: "1", status: { code: CERTILLION_STATUS.WRONG_DOCUMENT_TYPE } }] }),
    );
    await expect(
      recusaDoc.requestSignature({ credential, documentHash: "dh", profile: "AD_RB" }),
    ).rejects.toBeInstanceOf(SignatureDocumentRejectedError);

    const { adapter: semCredito } = makeAdapter(() =>
      resposta({ signatures: [{ id: "1", status: { code: CERTILLION_STATUS.ACCOUNT_NO_CREDIT } }] }),
    );
    const erro = await semCredito
      .requestSignature({ credential, documentHash: "dh", profile: "AD_RB" })
      .catch((e: unknown) => e);
    expect(erro).toBeInstanceOf(SignatureNoCreditsError);
    expect(erro).not.toBeInstanceOf(SignatureDocumentRejectedError);
  });

  it("credencial local vencida falha ANTES de chamar a API @spec:AC-1.2.3", async () => {
    const { adapter, fetchFn } = makeAdapter(() => {
      throw new Error("não deveria chamar");
    });
    await expect(
      adapter.requestSignature({
        credential: { ...credential, expiresAt: new Date(Date.now() - 1000) },
        documentHash: "dh",
        profile: "AD_RB",
      }),
    ).rejects.toBeInstanceOf(SignatureAuthExpiredError);
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("assinatura válida sem transaction_id é erro — sem ele não há download @spec:AC-1.2.3", async () => {
    const { adapter } = makeAdapter(() =>
      resposta({ signatures: [{ id: "1", status: { code: CERTILLION_STATUS.SIGNATURE_VALID } }] }),
    );
    await expect(
      adapter.requestSignature({ credential, documentHash: "dh", profile: "AD_RB" }),
    ).rejects.toBeInstanceOf(SignatureError);
  });
});

describe("downloadDocument", () => {
  it("baixa por transaction_id com o token do SISTEMA e devolve os bytes @spec:AC-1.2.3", async () => {
    const bytes = new Uint8Array([37, 80, 68, 70]); // "%PDF"
    const { adapter, fetchFn } = makeAdapter((url) => {
      expect(url).toBe(`${CERTILLION_DEFAULT_BASE_URL}/oauth/document/147169519`);
      return bytesResposta(bytes);
    });
    const { signedPdf } = await adapter.downloadDocument({ transactionId: "147169519" });
    expect(Array.from(signedPdf)).toEqual([37, 80, 68, 70]);

    const chamada = fetchFn.mock.calls.find((c) => String(c[0]).includes("/oauth/document/"))!;
    expect((chamada[1] as RequestInit).headers).toMatchObject({
      Authorization: "Bearer sys-token",
    });
  });

  it("documento vazio é erro, não sucesso silencioso @spec:AC-1.2.3", async () => {
    const { adapter } = makeAdapter(() => bytesResposta(new Uint8Array(0)));
    await expect(
      adapter.downloadDocument({ transactionId: "tx" }),
    ).rejects.toBeInstanceOf(SignatureError);
  });
});

describe("log do erro bruto", () => {
  it("registra código, nome e detalhe — e NENHUM segredo ou conteúdo @spec:AC-1.2.6", async () => {
    /*
     * R13 manda preservar o erro do fornecedor antes de traduzir. A B373
     * ensinou o outro lado: jogar o corpo inteiro no log/`cause` vaza o que
     * passar por ali. O log leva o ENVELOPE de status, nada mais.
     */
    logger.error.mockClear();
    const { adapter } = makeAdapter(() =>
      resposta(
        {
          status: {
            code: CERTILLION_STATUS.ACCOUNT_NO_CREDIT,
            name: "ACCOUNT_NO_CREDIT",
            detail: "No credits available",
          },
          access_token: "SEGREDO-QUE-NAO-PODE-VAZAR",
          documento: "conteudo-clinico-do-paciente",
        },
        { ok: false, status: 400 },
      ),
    );
    await adapter
      .requestSignature({ credential, documentHash: "dh", profile: "AD_RB" })
      .catch(() => undefined);

    expect(logger.error).toHaveBeenCalledWith("[certillion] resposta de erro", {
      http: 400,
      code: CERTILLION_STATUS.ACCOUNT_NO_CREDIT,
      name: "ACCOUNT_NO_CREDIT",
      detail: "No credits available",
      corpoNaoEraJson: false,
      rota: null,
    });
    const registrado = JSON.stringify(logger.error.mock.calls);
    expect(registrado).not.toContain("SEGREDO-QUE-NAO-PODE-VAZAR");
    expect(registrado).not.toContain("conteudo-clinico-do-paciente");
  });

  it("corpo que NÃO é JSON sai distinguível de JSON sem envelope @spec:AC-1.2.6", async () => {
    /*
     * ☠️ CASO NASCIDO DE MUTAÇÃO SOBREVIVENTE. A marca `__nao_era_json` era
     * gravada e nunca lida — trocá-la por `false` não movia nada, e a suíte
     * ficava verde. Um campo que ninguém consome não é diagnóstico, é lixo
     * que parece diagnóstico.
     *
     * A diferença é real na hora do plantão: HTML de gateway (servidor ou
     * URL errados — e a Certillion tem DOIS servidores, com 404 em quem
     * troca) contra JSON sem envelope de status (contrato divergindo). Sem
     * este campo os dois saem `code: null, name: null, detail: null`.
     */
    logger.error.mockClear();
    const corpoHtml = {
      ok: false,
      status: 502,
      json: async () => {
        throw new Error("<html>Bad Gateway</html> não é JSON");
      },
      arrayBuffer: async () => new ArrayBuffer(0),
    };
    const respostaHtml = {
      ...corpoHtml,
      clone: () => corpoHtml,
    } as unknown as Response;

    const { adapter } = makeAdapter(() => respostaHtml);
    await adapter.uploadDocument({ pdf: new Uint8Array([1]) }).catch(() => undefined);

    const campos = logger.error.mock.calls.at(-1)![1] as Record<string, unknown>;
    expect(campos.corpoNaoEraJson).toBe(true);
    // E diz em QUAL dos seis passos aconteceu.
    expect(campos.rota).toBe("document");
    expect(campos.http).toBe(502);
  });

  it("erro sem código interno reconhecido não some: vira SignatureError com o HTTP @spec:AC-1.2.6", async () => {
    const { adapter } = makeAdapter(() =>
      resposta({ status: { code: 999 } }, { ok: false, status: 500 }),
    );
    const erro = await adapter
      .uploadDocument({ pdf: new Uint8Array([1]) })
      .catch((e: unknown) => e);
    expect(erro).toBeInstanceOf(SignatureError);
    expect((erro as Error).message).toContain("500");
  });
});

describe("guardrail de ambiente (R1)", () => {
  it("com env=test avisa no boot os limites da credencial de integração", async () => {
    logger.warn.mockClear();
    makeAdapter(() => resposta({}), "test");
    expect(logger.warn).toHaveBeenCalledTimes(1);
    const aviso = String(logger.warn.mock.calls[0]![0]);
    expect(aviso).toContain("200 assinaturas");
    expect(aviso).toContain("100 KB");
  });

  it("com env=production o boot é silencioso", async () => {
    logger.warn.mockClear();
    makeAdapter(() => resposta({}), "production");
    expect(logger.warn).not.toHaveBeenCalled();
  });
});

describe("SIGNATURE_TIMEOUT_MS", () => {
  it("existe e é exportada — o sprint 4 consome a constante, não um relatório", () => {
    /*
     * ⚠️ Este caso prova EXISTÊNCIA e nada mais. Ele NÃO prova que o número é
     * medido, e nenhum teste pode provar isso — a medição é o passo humano do
     * AC-1.2.7. Enquanto o comentário da constante disser "NÃO MEDIDO AINDA",
     * o critério está aberto, mesmo com esta suíte verde.
     */
    expect(typeof SIGNATURE_TIMEOUT_MS).toBe("number");
    expect(SIGNATURE_TIMEOUT_MS).toBeGreaterThan(0);
  });
});
