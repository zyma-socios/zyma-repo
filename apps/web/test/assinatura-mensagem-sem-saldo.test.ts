// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { dublarRetomada } from "./helpers/dublar-retomada";

/**
 * A MENSAGEM DE SEM-SALDO, PELO CAMINHO DA ACTION — sprint 2.
 *
 * Cada bloco aqui existe porque uma sabotagem do gate `testar-sistema:features`
 * SOBREVIVEU. O padrão delas, nas palavras do próprio gate: *"as travas estão
 * no consumidor, nenhuma em quem decide"*.
 *
 *   A8   trocar a chamada de `mensagemSemCreditoNoPsc` por "Fale com o suporte
 *        da Zyma" deixava tudo verde — eu testava o FORMATADOR, ninguém testava
 *        que a action o usa.
 *
 * ⚠️ ARQUIVO PRÓPRIO, e não é organização: este caso precisa de `vi.doMock` em
 * `@/lib/signature`, e `vi.resetModules()` limpa o registro de MÓDULOS, não o
 * de MOCKS. Convivendo com os outros blocos, este dublê vazava para eles — a
 * lista de PSCs virava `["BIRDID"]` e o `modoTeste` ficava preso em `true`,
 * com mensagens de falha que apontavam para o lugar errado.
 */

const TENANT = "org_1";
const USUARIO = "user_1";

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  vi.unstubAllEnvs();
});

/* ── A8 — a action USA o formatador ───────────────────────────────────── */

describe("a mensagem de sem-saldo chega pela action, não só pelo formatador", () => {
  it("🔴 sem crédito no PSC → a action devolve a frase que aponta para o provedor @spec:AC-2.3.2", async () => {
    /*
     * A trava do A8. O `signDocument` recebe um `SignatureNoCreditsError` do
     * adapter e precisa devolver ao médico a frase da 2.3 — nomeando o
     * provedor DELE e sem oferecer o nosso suporte.
     *
     * ⚠️ A asserção compara com o resultado de `mensagemSemCreditoNoPsc` —
     * não com um literal que eu digitaria aqui. Um literal envelheceria em
     * silêncio quando a copy mudasse; a comparação prova a AMARRAÇÃO.
     */
    const { SignatureNoCreditsError } = await import("@repo/core");
    const { mensagemSemCreditoNoPsc } = await import("@repo/contracts");

    const sessao = {
      id: "sess_1",
      userId: USUARIO,
      provider: "BIRDID",
      status: "ATIVA",
      expiresAt: new Date(Date.now() + 3600_000),
      credential: { accessToken: "tok", expiresAt: new Date(Date.now() + 3600_000).toISOString(), subjectName: null, cpf: null },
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
            update: async () => ({}),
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
    vi.doMock("@/lib/signature", () => ({
      signatureProviders: { certillion: false },
      signatureRedirectUri: () => "https://app/cb",
      buildSignature: () => ({}),
      listarPscsDisponiveis: async () => ({ providers: ["BIRDID"], aoVivo: false }),
      lerCredencialDaSessao: () => sessao.credential,
      /* O passo que estoura: a conta do médico no PSC ficou sem saldo. */
    }));
    /* A action BAIXA os bytes do PDF pela URL presigned antes de assinar —
       sem este dublê o caso morre em `getaddrinfo ENOTFOUND x`, que é erro da
       bancada e não do produto. */
    vi.stubGlobal("fetch", async () => ({
      ok: true,
      arrayBuffer: async () => new Uint8Array([37, 80, 68, 70]).buffer,
    }));
    /* A orquestração dos 3 passos mudou de casa no sprint 4: as actions
       chamam `assinarComRetomada` (`@/lib/signature-attempt`), e não mais
       o `assinarPdf` que foi REMOVIDO. A lista de exports do módulo mora
       no helper — sete cópias dela divergiriam no primeiro export novo. */
    vi.doMock("@/lib/signature-attempt", dublarRetomada(async () => {
        throw new SignatureNoCreditsError();
      }));
    vi.doMock("@/lib/scribe-services", () => ({
      buildStorage: () => ({
        getDownloadUrl: async () => ({ url: "https://x/y.pdf" }),
        putObject: async () => {},
      }),
    }));

    const { signDocument } = await import("@/lib/actions/signature");
    const res = await signDocument({ documentId: "doc_1" });

    expect(res.ok).toBe(false);
    if (res.ok) return;
    /* A amarração: é EXATAMENTE a frase do formatador, para o provedor dele. */
    expect(res.error).toBe(mensagemSemCreditoNoPsc("BIRDID"));
    /* E a proibição, dita sobre o que a ACTION devolve — não sobre a função. */
    expect(res.error.toLowerCase()).not.toMatch(/fale com o suporte|entre em contato/);
    expect(res.error).toContain("Bird ID");
  });
});


describe("erro DESCONHECIDO não vaza detalhe de infraestrutura", () => {
  it("🔴 a mensagem que chega ao navegador é genérica @spec:AC-2.3.2", async () => {
    /*
     * Achado A4 do gate `verificar-seguranca:full`. `friendlySignatureError`
     * devolvia `error.message` verbatim para qualquer `Error` — e a PoC do
     * auditor entregou ao NAVEGADOR o nome das envs da Certillion e
     * `ep-falling-mouse-…neon.tech:5432`.
     *
     * ⚠️ A fixture usa uma mensagem que CONTÉM os dois padrões reais, para a
     * asserção separar o certo do errado: se o verbatim voltar, ela reprova.
     */
    const segredo =
      "connect ECONNREFUSED ep-falling-mouse-ac8j4kxb.sa-east-1.aws.neon.tech:5432 " +
      "(CERTILLION_CLIENT_SECRET ausente)";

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
            update: async () => ({}),
          },
          signatureSession: {
            findFirst: async () => ({
              id: "s1",
              userId: USUARIO,
              provider: "BIRDID",
              status: "ATIVA",
              expiresAt: new Date(Date.now() + 3600_000),
              credential: { accessToken: "t", expiresAt: new Date().toISOString() },
            }),
            update: async () => ({}),
          },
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
    vi.doMock("@/lib/signature", () => ({
      signatureProviders: { certillion: false },
      signatureRedirectUri: () => "https://app/cb",
      buildSignature: () => ({}),
      listarPscsDisponiveis: async () => ({ providers: ["BIRDID"], aoVivo: false }),
      lerCredencialDaSessao: () => ({ accessToken: "t", expiresAt: new Date() }),
    }));
    vi.doMock("@/lib/scribe-services", () => ({
      buildStorage: () => ({
        getDownloadUrl: async () => ({ url: "https://x/y.pdf" }),
        putObject: async () => {},
      }),
    }));
    /* A orquestração dos 3 passos mudou de casa no sprint 4: as actions
       chamam `assinarComRetomada` (`@/lib/signature-attempt`), e não mais
       o `assinarPdf` que foi REMOVIDO. A lista de exports do módulo mora
       no helper — sete cópias dela divergiriam no primeiro export novo. */
    vi.doMock("@/lib/signature-attempt", dublarRetomada(async () => {
        throw new Error(segredo);
      }));

    const { signDocument } = await import("@/lib/actions/signature");
    const res = await signDocument({ documentId: "doc_1" });

    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.error).not.toContain("neon.tech");
    expect(res.error).not.toContain("CERTILLION_CLIENT_SECRET");
    expect(res.error).not.toContain("ECONNREFUSED");
    /* E diz o que fazer — a metade de produto do conserto. */
    expect(res.error.toLowerCase()).toMatch(/tente de novo/);
  });
});
