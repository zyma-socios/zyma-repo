// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SHA_DO_DUBLE, dublarRetomada } from "./helpers/dublar-retomada";

/**
 * NENHUM CAMINHO ESCREVE NO PDF DEPOIS DE ASSINADO — invariante 6 do AGENTS.md,
 * cobrada pelo AC-3.2.5 da feature 3.2 (sprint 3 da `SPEC-ICP-CERTILLION`).
 *
 * Carrega a tag AC-3.2.5.
 *
 * 🔴 B424 — CONFIRA POR ARQUIVO: a tag AC-3.x.y colide com a
 * `SPEC-ASSISTENTE-IA`, que também tem sprint 3 e testes em `apps/web`.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * POR QUE ESTE CRITERION EXISTE, E POR QUE ELE PESA MAIS DEPOIS DO SPRINT 3
 *
 * Escrever no PDF depois da assinatura a INVALIDA — o arquivo assinado é
 * imutável por desenho do ICP-Brasil, não por escolha nossa. Até este sprint a
 * tentação era pequena; agora existe um rodapé, um protocolo e um QR que alguém
 * poderia querer "acrescentar depois" a um documento já assinado, e a D54 moveu
 * exatamente esse carimbo para ANTES do upload por essa razão.
 *
 * ⚠️ POR COMPORTAMENTO, NÃO POR LEITURA DO FONTE. Um teste que varresse
 * `signature.ts` atrás de `putObject` provaria a forma que eu imaginei, e
 * passaria justamente no dia em que alguém escrevesse a mesma coisa com outra
 * forma. Aqui `signDocument` RODA, e o que se observa são as chamadas que ele
 * de fato faz ao storage e ao banco.
 */

const TENANT = "org_1";
const USUARIO = "user_1";
/** A chave do PDF ORIGINAL. É esta que não pode ser sobrescrita. */
const CHAVE_ORIGINAL = "documents/org_1/pac_1/receita-123.pdf";

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  vi.unstubAllEnvs();
});

async function assinar() {
  vi.stubEnv("SIGNATURE_ADAPTER", "mock");
  const escritas: string[] = [];
  const gravado: Record<string, unknown>[] = [];

  vi.doMock("@repo/db", () => ({
    withTenant: async (_t: string, fn: (tx: unknown) => unknown) =>
      fn({
        document: {
          findUnique: async () => ({
            id: "doc_1",
            patientId: "pac_1",
            kind: "RECEITA",
            createdBy: USUARIO,
            pdfKey: CHAVE_ORIGINAL,
            signedPdfKey: null,
            signatureStatus: "NAO_ASSINADO",
          }),
          update: async ({ data }: { data: Record<string, unknown> }) => {
            gravado.push(data);
            return data;
          },
        },
        signatureSession: {
          findFirst: async () => ({
            id: "s1",
            userId: USUARIO,
            provider: "BIRDID",
            status: "ATIVA",
            expiresAt: new Date(Date.now() + 3_600_000),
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
  vi.doMock("@/lib/scribe-services", () => ({
    buildStorage: () => ({
      getDownloadUrl: async () => ({ url: "https://x/y.pdf" }),
      // 🔴 O espião do criterion: toda escrita no storage passa por aqui.
      putObject: async ({ key }: { key: string }) => {
        escritas.push(key);
      },
    }),
  }));
  const real = await vi.importActual<typeof import("@/lib/signature")>("@/lib/signature");
  vi.doMock("@/lib/signature", () => ({
    ...real,
  }));
  /* A orquestração dos 3 passos mudou de casa no sprint 4: as actions chamam
     `assinarComRetomada` (`@/lib/signature-attempt`), e não mais o `assinarPdf`
     que foi REMOVIDO. Sem este dublê, o repositório REAL tenta falar com o
     Prisma e o caso morre em `undefined.upsert` — explosão, não asserção. */
  vi.doMock("@/lib/signature-attempt", dublarRetomada());
  vi.doMock("next/cache", () => ({ revalidatePath: () => {} }));

  const { signDocument } = await import("@/lib/actions/signature");
  const res = await signDocument({ documentId: "doc_1" });
  return { res, escritas, gravado };
}

describe("assinar um documento", () => {
  it("🔴 NUNCA escreve na chave do PDF original @spec:AC-3.2.5", async () => {
    /*
     * ☠️ A sabotagem que este caso mata: trocar `signedKey` por `doc.pdfKey` no
     * `putObject`. O produto continuaria "funcionando" — a assinatura sai, a
     * coluna é gravada, o download serve um PDF — mas o original teria sido
     * destruído, e com ele a única cópia do que foi assinado.
     */
    const { res, escritas } = await assinar();
    expect(res.ok, res.ok ? "" : res.error).toBe(true);
    expect(escritas).not.toContain(CHAVE_ORIGINAL);
    expect(escritas.length).toBe(1);
  });

  it("🔴 escreve numa chave NOVA, em outro prefixo @spec:AC-3.2.5", async () => {
    const { escritas } = await assinar();
    expect(escritas[0]).toMatch(/^signed\//);
    // Prefixos distintos: nem por colisão de nome as duas chaves se encontram.
    expect(escritas[0]?.startsWith("documents/")).toBe(false);
  });

  it("🔴 o update NÃO toca em `pdfKey` @spec:AC-3.2.5", async () => {
    /*
     * A outra metade: mesmo sem sobrescrever o objeto no storage, repontar a
     * COLUNA faria o sistema esquecer onde está o original. O par (objeto
     * intacto, coluna intacta) é o que sustenta a invariante.
     */
    const { gravado } = await assinar();
    expect(gravado.length).toBeGreaterThan(0);
    for (const d of gravado) expect(d).not.toHaveProperty("pdfKey");
    expect(gravado[0]).toHaveProperty("signedPdfKey");
  });

  it("🔴 o PRONTUÁRIO também não é sobrescrito ao assinar @spec:AC-3.2.5", async () => {
    /*
     * ☠️ ACHADO DO GATE `testar-sistema:discriminacao` (M56): o criterion diz
     * "NENHUM caminho escreve no PDF depois de assinado", e havia DOIS caminhos
     * — `signDocument` e `signProntuario`. Eu cobri um. Trocar `signedKey` por
     * `entry.pdfKey` no segundo passava com a suíte inteira verde (1.057 casos).
     *
     * ⚠️ E o prontuário é o caso mais caro dos dois: ele é append-only, tem
     * guarda de 20 anos (CFM 1.821/2007) e não se regenera — a invariante 1 diz
     * que nem editar se pode.
     */
    vi.stubEnv("SIGNATURE_ADAPTER", "mock");
    const escritas: string[] = [];
    const gravado: Record<string, unknown>[] = [];
    /* ⚠️ A chave carrega o `contentHash` da entry desde o conserto do
       N4-residual: é assim que "o PDF guardado ainda serve para este texto?"
       deixou de ser suposição. Com uma chave de outra versão do texto, o ramo
       sob teste aqui — o de REAPROVEITAR o PDF — não seria o exercitado; esse
       outro caminho tem caso próprio no fim deste arquivo. */
    const CHAVE_PRONTUARIO = "documents/org_1/prontuario/entry_1-abc.pdf";

    vi.doMock("@repo/db", () => ({
      withTenant: async (_t: string, fn: (tx: unknown) => unknown) =>
        fn({
          signatureSession: {
            findFirst: async () => ({
              id: "s1",
              userId: USUARIO,
              status: "ATIVA",
              expiresAt: new Date(Date.now() + 3_600_000),
              credential: { accessToken: "t", expiresAt: new Date().toISOString() },
            }),
            update: async () => ({}),
          },
          prontuarioEntry: {
            update: async ({ data }: { data: Record<string, unknown> }) => {
              gravado.push(data);
              return data;
            },
            /*
             * A trava da corrida da 4.2 toma e libera `signingStartedAt` por
             * `updateMany` condicional. ⚠️ Ela NÃO entra em `gravado`: este
             * caso afirma sobre o que a ASSINATURA escreve na entry, e somar a
             * trava ali faria `gravado[0]` deixar de ser o update da
             * assinatura. `count: 1` = a trava foi tomada.
             *
             * ☠️ MAS O POUSO TAMBÉM É `updateMany` desde o conserto do
             * N4-residual (a gravação do `icpSignedAt` passou a ser condicional
             * ao texto). Sem distinguir os dois, `gravado` ficaria VAZIO e a
             * exigência *"o update não toca em `pdfKey`"* passaria por vácuo —
             * um `for` sobre nada é verde. O que separa um do outro é o que se
             * escreve: só o pouso grava `signedPdfKey`.
             */
            updateMany: async ({ data }: { data: Record<string, unknown> }) => {
              if ("signedPdfKey" in data) gravado.push(data);
              return { count: 1 };
            },
          },
          appointment: { findUnique: async () => ({ patientId: "pac_1" }) },
          prontuarioTemplate: { findUnique: async () => null },
          patient: { findUnique: async () => ({ id: "pac_1", name: "Maria Silva" }) },
          auditLog: { create: async () => ({}) },
        }),
      prisma: { user: { findUnique: async () => ({ name: "Dra. Ana", crm: "CRM/SP 1" }) } },
    }));
    /* A orquestração dos 3 passos mudou de casa no sprint 4: as actions
       chamam `assinarComRetomada` (`@/lib/signature-attempt`), e não mais
       o `assinarPdf` que foi REMOVIDO. A lista de exports do módulo mora
       no helper — sete cópias dela divergiriam no primeiro export novo. */
    vi.doMock("@/lib/signature-attempt", dublarRetomada(async () => ({
        sourceSha256: SHA_DO_DUBLE,
        retomada: false,
      signedPdf: new Uint8Array([37, 80, 68, 70]),
      signatureId: "sig-1",
      signedAt: new Date(),
    })));
    vi.doMock("@/lib/clinical-access", async () => {
      const real = await vi.importActual<typeof import("@/lib/clinical-access")>(
        "@/lib/clinical-access",
      );
      return {
        ...real,
        // A entrada JÁ tem `pdfKey`: o ramo que GERA o PDF fica de fora, e o
        // que sobra sob teste é exatamente o passo que assina.
        readEntry: async () => ({
          id: "entry_1",
          draftId: "draft_1",
          approvedBy: USUARIO,
          pdfKey: CHAVE_PRONTUARIO,
          signedPdfKey: null,
          content: { queixaPrincipal: "x" },
          contentHash: "abc",
          signedAt: new Date(),
        }),
        readDraft: async () => ({ appointmentId: "apt_1", templateId: null }),
      };
    });
    vi.doMock("@/lib/app-context", () => ({
      requireAppContext: async () => ({
        tenantId: TENANT,
        userId: USUARIO,
        userName: "Dra. Ana",
        clinicName: "Clínica Teste",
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
        putObject: async ({ key }: { key: string }) => {
          escritas.push(key);
        },
      }),
    }));
    const real = await vi.importActual<typeof import("@/lib/signature")>("@/lib/signature");
    vi.doMock("@/lib/signature", () => ({
      ...real,
    }));
    vi.doMock("next/cache", () => ({ revalidatePath: () => {} }));

    const { signProntuario } = await import("@/lib/actions/signature");
    const res = await signProntuario({ entryId: "entry_1" });

    expect(res.ok, res.ok ? "" : res.error).toBe(true);
    expect(escritas).not.toContain(CHAVE_PRONTUARIO);
    expect(escritas.every((k) => k.startsWith("signed/"))).toBe(true);
    /* ☠️ Âncora anti-vácuo: sem ela, um pouso que deixasse de ser observado
       pelo dublê faria o `for` abaixo passar sobre lista vazia. */
    expect(gravado.length, "o pouso da assinatura não foi observado").toBeGreaterThan(0);
    for (const d of gravado) expect(d).not.toHaveProperty("pdfKey");
  });

  it("documento JÁ assinado é recusado antes de qualquer escrita @spec:AC-3.2.5", async () => {
    /*
     * A porta de entrada da invariante: se `signDocument` aceitasse reassinar,
     * a 2ª passada assinaria o PDF ASSINADO — e o resultado seria um arquivo
     * com duas assinaturas, a primeira delas quebrada.
     */
    vi.stubEnv("SIGNATURE_ADAPTER", "mock");
    const escritas: string[] = [];
    vi.doMock("@repo/db", () => ({
      withTenant: async (_t: string, fn: (tx: unknown) => unknown) =>
        fn({
          document: {
            findUnique: async () => ({
              id: "doc_1",
              patientId: "pac_1",
              kind: "RECEITA",
              createdBy: USUARIO,
              pdfKey: CHAVE_ORIGINAL,
              signedPdfKey: "signed/org_1/pac_1/doc_1.pdf",
              signatureStatus: "ASSINADO",
            }),
            update: async () => ({}),
          },
          signatureSession: { findFirst: async () => null, update: async () => ({}) },
          auditLog: { create: async () => ({}) },
        }),
      prisma: { user: { findUnique: async () => ({ crm: "CRM/SP 1" }) } },
    }));
    /* A orquestração dos 3 passos mudou de casa no sprint 4: as actions
       chamam `assinarComRetomada` (`@/lib/signature-attempt`), e não mais
       o `assinarPdf` que foi REMOVIDO. A lista de exports do módulo mora
       no helper — sete cópias dela divergiriam no primeiro export novo. */
    vi.doMock("@/lib/signature-attempt", dublarRetomada(async () => ({
        sourceSha256: SHA_DO_DUBLE,
        retomada: false,
        signedPdf: new Uint8Array([37, 80, 68, 70]),
        signatureId: "sig-1",
        signedAt: new Date(),
      })));
    vi.doMock("@/lib/app-context", () => ({
      requireAppContext: async () => ({
        tenantId: TENANT,
        userId: USUARIO,
        memberRole: "MEDICO",
      }),
    }));
    vi.doMock("@/lib/scribe-services", () => ({
      buildStorage: () => ({
        getDownloadUrl: async () => ({ url: "https://x/y.pdf" }),
        putObject: async ({ key }: { key: string }) => {
          escritas.push(key);
        },
      }),
    }));
    vi.doMock("next/cache", () => ({ revalidatePath: () => {} }));

    const { signDocument } = await import("@/lib/actions/signature");
    const res = await signDocument({ documentId: "doc_1" });
    expect(res.ok).toBe(false);
    expect(escritas.length).toBe(0);
  });
});
