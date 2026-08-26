// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * COMPARTILHAR COM O PACIENTE UM DOCUMENTO SEM VALIDADE — sprint 2.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 O ACHADO QUE ORIGINOU ISTO, e ele era o único 🔴 do gate
 *
 * `testar-sistema:features`, achado A1: o share serve o PDF ASSINADO
 * (`signedPdfKey ?? pdfKey`, `share.ts`) e não avisava nada quando a
 * assinatura era do mock. O caso alternativo está escrito na feature 2.2
 * **palavra por palavra** — *"E se o médico tentar compartilhar documento
 * assinado por mock: avisar antes, porque o share serve o assinado"* — e eu
 * simplesmente não o implementei. Não havia `Q*` nem gap registrando adiamento:
 * foi omissão.
 *
 * Quem paga é o PACIENTE, que é a pessoa com menos condição de saber que
 * aquele PDF é de teste e a que levaria o papel à farmácia.
 *
 * ⚠️ São DUAS pontas, e as duas têm caso aqui:
 *   1. o MÉDICO, ao gerar o link ("avisar ANTES" — a palavra do caso);
 *   2. o PACIENTE, na página do link, porque a tarja mora DENTRO do arquivo e
 *      quem só olha a lista de documentos não vê nada.
 */

const TENANT = "org_1";
const USUARIO = "user_1";
/** 16+ caracteres — o schema do portal recusa token curto. */
const TOKEN = "tok3nDeTeste123456";

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
});

/**
 * Monta o mundo de `createShareLink` com N documentos assinados por mock.
 *
 * ☠️ REGISTRA O `where` DO `count`, e a ausência disto foi um achado do gate.
 *
 * O dublê original era `count: async () => docsDeMock` — ele DESCARTAVA o
 * predicado. O caso provava que a action PROPAGA o número e não provava nada
 * sobre QUAIS documentos foram contados: apagar o filtro
 * `signatureAdapter: "mock"`, ou o `signedPdfKey: { not: null }`, ou o escopo
 * do prontuário, deixava tudo verde.
 *
 * ⚠️ É a mesma família que o teste do saneamento evita explicitamente ("um
 * `where` imitado num dublê é a fixture escrita a partir da minha crença") —
 * e aqui era pior: o `where` não era imitado, era jogado fora.
 *
 * A saída não é reimplementar o predicado (isso seria a crença de novo): é
 * REGISTRAR o que a action pediu e assertar a FORMA. Se o filtro certo foi
 * enviado, quem responde certo é o Postgres.
 */
function bancadaDeCriacao(docsDeMock: number) {
  const contagens: Record<string, unknown>[] = [];
  vi.doMock("@repo/db", () => ({
    withTenant: async (_t: string, fn: (tx: unknown) => unknown) =>
      fn({
        patient: {
          findUnique: async () => ({ id: "pac_1", birthDate: new Date("1990-01-01") }),
        },
        prontuarioEntry: { findFirst: async () => ({ id: "ent_1" }) },
        patientShareLink: { create: async () => ({ id: "link_1" }) },
        auditLog: { create: async () => ({}) },
        document: {
          count: async ({ where }: { where: Record<string, unknown> }) => {
            contagens.push(where);
            return docsDeMock;
          },
        },
      }),
  }));
  vi.doMock("@/lib/app-context", () => ({
    requireAppContext: async () => ({
      tenantId: TENANT,
      userId: USUARIO,
      memberRole: "MEDICO",
    }),
  }));
  return { contagens };
}

describe("o médico é avisado ANTES de mandar o link", () => {
  it("🔴 a contagem pergunta pelos documentos CERTOS @spec:AC-2.2.1", async () => {
    /*
     * A trava que faltava. O aviso depende de uma contagem, e uma contagem
     * depende de um `where` — sem assertar o `where`, três sabotagens
     * diferentes sobreviviam (apagar o filtro de adapter, apagar o de
     * assinado, apagar o escopo do prontuário).
     */
    const { contagens } = bancadaDeCriacao(1);
    const { createShareLink } = await import("@/lib/actions/share");
    await createShareLink({
      patientId: "pac_1",
      entryId: "ent_1",
      scope: "PRONTUARIO",
      expiresInDays: 7,
      secondFactorType: "CODIGO",
    });

    expect(contagens).toHaveLength(1);
    const onde = contagens[0]!;
    /* Só do paciente deste link. */
    expect(onde.patientId).toBe("pac_1");
    /* Só o que FOI assinado — documento não assinado não tem validade a
       perder, e contá-lo faria o aviso aparecer sem motivo. */
    expect(onde.signedPdfKey).toEqual({ not: null });
    /* 🔴 E só o que o MOCK assinou: é este filtro que separa "há documento de
       teste aqui" de "há documento aqui". */
    expect(onde.signatureAdapter).toBe("mock");
    /* No escopo PRONTUARIO, restrito ao registro compartilhado — senão o
       médico é avisado sobre documento que o paciente não vai receber (B8). */
    expect(onde.entryId).toBe("ent_1");
  });

  it("🔴 com documento de mock no escopo, o retorno avisa @spec:AC-2.2.1", async () => {
    bancadaDeCriacao(1);
    const { createShareLink } = await import("@/lib/actions/share");
    const res = await createShareLink({
      patientId: "pac_1",
      scope: "DOCUMENTOS",
      expiresInDays: 7,
      secondFactorType: "CODIGO",
    });

    expect(res.ok).toBe(true);
    if (!res.ok || !res.data) return;
    expect(res.data.temDocumentoSemValidade).toBe(true);
    /* O link EXISTE mesmo assim: é aviso, não bloqueio — compartilhar
       documento de teste é legítimo enquanto o produto está em teste. */
    expect(res.data.url).toContain("/p/");
  });

  it("sem documento de mock, NÃO avisa @spec:AC-2.2.1", async () => {
    /* A contraprova. Sem ela, "avisa" passaria num código que avisa sempre —
       e um aviso permanente é um aviso que ninguém lê. */
    bancadaDeCriacao(0);
    const { createShareLink } = await import("@/lib/actions/share");
    const res = await createShareLink({
      patientId: "pac_1",
      scope: "DOCUMENTOS",
      expiresInDays: 7,
      secondFactorType: "CODIGO",
    });

    expect(res.ok).toBe(true);
    if (!res.ok || !res.data) return;
    expect(res.data.temDocumentoSemValidade).toBe(false);
  });
});

describe("o paciente vê a marca no documento", () => {
  /**
   * Monta o `validateShareAccess` inteiro com UM documento assinado por
   * `adapter`, e devolve o conteúdo que a página do paciente recebe.
   *
   * ⚠️ O 2º fator é comparado por hash, então a bancada usa o MESMO `sha256`
   * do produto para semear o `secondFactorHash` — inventar um hash aqui faria
   * o caso morrer na verificação, antes de chegar ao que ele mede.
   */
  async function conteudoDoPaciente(adapter: string | null) {
    const { createHash } = await import("node:crypto");
    const hash = (s: string) => createHash("sha256").update(s).digest("hex");
    const link = {
      id: "link_1",
      tenantId: TENANT,
      patientId: "pac_1",
      entryId: null,
      scope: "DOCUMENTOS" as const,
      /* 16+ chars: o  exige, e o token real tem
         128 bits em base64url. */
      tokenHash: hash(TOKEN),
      secondFactorType: "CODIGO" as const,
      secondFactorHash: hash("123456"),
      expiresAt: new Date(Date.now() + 86_400_000),
      revokedAt: null,
    };

    vi.doMock("next/headers", () => ({
      headers: async () => new Map([["x-forwarded-for", `1.2.3.${Math.random()}`]]),
    }));
    vi.doMock("@repo/db", () => ({
      withShareToken: async (_h: string, fn: (tx: unknown) => unknown) =>
        fn({ patientShareLink: { findUnique: async () => link } }),
      withTenant: async (_t: string, fn: (tx: unknown) => unknown) =>
        fn({
          shareAccessLog: { create: async () => ({}) },
          auditLog: { create: async () => ({}) },
          document: {
            findMany: async () => [
              {
                id: "doc_1",
                title: "Receita",
                kind: "RECEITA",
                pdfKey: "orig.pdf",
                signedPdfKey: "assinado.pdf",
                signatureAdapter: adapter,
              },
            ],
          },
          prontuarioEntry: { findUnique: async () => null },
          patient: { findUnique: async () => ({ name: "Maria" }) },
          organization: { findUnique: async () => ({ name: "Clínica" }) },
        }),
      prisma: { organization: { findUnique: async () => ({ name: "Clínica" }) } },
    }));
    vi.doMock("@/lib/scribe-services", () => ({
      buildStorage: () => ({ getDownloadUrl: async () => ({ url: "https://x/y.pdf" }) }),
    }));

    const { validateShareAccess } = await import("@/lib/actions/share");
    return validateShareAccess({ token: TOKEN, secondFactor: "123456" });
  }

  it("🔴 documento assinado por MOCK vem marcado @spec:AC-2.2.1", async () => {
    const res = await conteudoDoPaciente("mock");
    expect(res.ok, res.ok ? "" : res.error).toBe(true);
    if (!res.ok || !res.data) return;
    expect(res.data.documents[0]!.semValidade).toBe(true);
  });

  it("documento da Certillion NÃO vem marcado @spec:AC-2.2.1", async () => {
    /* A contraprova: marcar tudo apagaria o sinal. */
    const res = await conteudoDoPaciente("certillion");
    expect(res.ok).toBe(true);
    if (!res.ok || !res.data) return;
    expect(res.data.documents[0]!.semValidade).toBe(false);
  });

  it("documento ANTERIOR à migration não vem marcado @spec:AC-2.2.1", async () => {
    /* `null` é "não sabemos". Marcar por suposição carimbaria o acervo
       inteiro anterior ao sprint 2 como teste. */
    const res = await conteudoDoPaciente(null);
    expect(res.ok).toBe(true);
    if (!res.ok || !res.data) return;
    expect(res.data.documents[0]!.semValidade).toBe(false);
  });
});
