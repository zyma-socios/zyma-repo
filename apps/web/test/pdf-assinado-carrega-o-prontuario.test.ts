// @vitest-environment node
import { inflateSync } from "node:zlib";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PDFArray, PDFDocument, PDFRawStream } from "pdf-lib";
import {
  CANONICAL_FIELDS,
  DEFAULT_TEMPLATES,
  type CanonicalFieldKey,
  type StructuredProntuario,
} from "@repo/contracts";
import type { SignaturePort } from "@repo/core";

/**
 * ☠️ O PDF QUE VAI À ASSINATURA ICP-BRASIL CARREGA O TEXTO DO PRONTUÁRIO.
 *
 * Sprint 4 da `SPEC-ICP-CERTILLION` · achado **N5** da 4ª rodada do gate
 * `testar-sistema:falhas`.
 *
 * ⚠️ SEM tag `@spec:` de propósito: nenhum dos 9 criteria da feature 4.2 fala do
 * CONTEÚDO do que é assinado — todos cobram travas, cobrança e trilha. O
 * criterion que esta trava provaria ainda não existe, e inventar a tag de um
 * criterion inexistente faria o `spec_audit` contar cobertura de nada. Está na
 * lista do que o dono precisa decidir.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * POR QUE ESTE ARQUIVO EXISTE
 *
 * CINCO suítes tocavam o gerador de PDF do prontuário e NENHUMA via o defeito:
 * três o DUBLAM (uma devolve constante, então nem olha a entrada) e duas o
 * chamam de verdade — alimentando-o com a forma que o autor do teste ACREDITA
 * que a action passa. A forma que a action passava de verdade era outra
 * (`{ content: { content: … } }`, o embrulho duplo da fronteira clínica), e o
 * resultado era um PDF **byte a byte idêntico ao do prontuário vazio** indo
 * para uma assinatura real, paga e irreversível.
 *
 * Ou seja: o gerador estava certo, a fixture estava certa, e a FIAÇÃO entre os
 * dois estava quebrada. Nenhuma trava sobre o gerador podia ver isso.
 *
 * ⛔ POR ISSO ESTE ARQUIVO NÃO CHAMA `renderProntuarioPdf` EM LUGAR NENHUM.
 * Ele chama `signProntuario` — a action de produção —, deixa o caminho real
 * gravar o PDF no storage, buscá-lo de volta e entregá-lo ao provedor, e afirma
 * sobre **os bytes que o provedor recebeu**. Uma asserção montada à mão sobre a
 * entrada do gerador repetiria exatamente o erro que deixou o N5 passar.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * O DOMÍNIO, E ELE NÃO É UMA LISTA MINHA
 *
 * O domínio da propriedade são os campos canônicos que o modelo de nota manda
 * imprimir — lidos de `DEFAULT_TEMPLATES` e `CANONICAL_FIELDS`, que são os
 * mesmos objetos que a action usa. Campo canônico novo entra na varredura no dia
 * em que nascer, sem ninguém envelhecer lista nenhuma; e o caso
 * `o domínio varrido são os 13 campos` reprova se o modelo padrão deixar de
 * cobrir algum, que é a única forma de esta varredura encolher em silêncio.
 *
 * ⚠️ `kind === "list"` também vem de `CANONICAL_FIELDS`: quem decide se o campo
 * é texto ou lista é a produção, não a minha crença sobre o schema. Foi
 * exatamente uma crença dessas (`key` no lugar de `keys`) que matou a primeira
 * sonda do gate.
 */

const TENANT = "org_1";
const MEDICO = "user_med";
const ENTRY = "entry_1";

/** Os campos que o modelo padrão manda imprimir — o domínio, lido da produção. */
const CAMPOS_DO_MODELO = DEFAULT_TEMPLATES[0]!.sections.flatMap((s) => s.keys);

/**
 * Um token por campo, curto e ASCII de propósito.
 *
 * ⚠️ CURTO porque `desenharTexto` quebra linha por largura: um token longo
 * apareceria partido em dois trechos e o teste diria "não achei" sobre um PDF
 * correto. ⚠️ ASCII porque o PDF é gravado em WinAnsi, e um token acentuado
 * exigiria decodificar a faixa 0x80–0x9F para ser comparável — instrumento a
 * mais para nada.
 */
const token = (campo: CanonicalFieldKey) => `ZN5${campo.toUpperCase()}`;

/** O prontuário de teste: TODO campo do modelo preenchido com o seu token. */
function prontuarioMarcado(): StructuredProntuario {
  const out: Record<string, string | string[]> = {};
  for (const campo of CAMPOS_DO_MODELO) {
    out[campo] = CANONICAL_FIELDS[campo].kind === "list" ? [token(campo)] : token(campo);
  }
  return out as StructuredProntuario;
}

/* ═════════════════════════ O INSTRUMENTO ═════════════════════════ */

/**
 * O texto que o PDF DESENHA.
 *
 * ☠️ AS DUAS ARMADILHAS QUE MATARAM AS SONDAS ANTERIORES DO GATE, as duas
 * fechadas aqui:
 *
 *   1. **Procurar a string nos bytes crus.** O `pdf-lib` comprime o content
 *      stream em Flate — "não achei" não distinguiria "não entrou" de "entrou
 *      comprimido". Por isso o stream é inflado antes de qualquer busca.
 *   2. **Procurar por texto literal.** O `pdf-lib` grava os trechos como
 *      `<hex> Tj`, não `(texto) Tj`. Buscar parênteses não acharia nada nunca,
 *      nem no PDF correto.
 *
 * A âncora do caso vazio é o que prova que este instrumento sabe dizer NÃO — um
 * extrator quebrado devolveria "" para tudo e faria todo `not.toContain` passar
 * por vácuo.
 */
async function textoDoPdf(bytes: Uint8Array): Promise<string> {
  const pdf = await PDFDocument.load(bytes);
  let saida = "";
  for (const page of pdf.getPages()) {
    const contents = page.node.Contents();
    const refs = contents instanceof PDFArray ? contents.asArray() : contents ? [contents] : [];
    for (const ref of refs) {
      const obj = pdf.context.lookup(ref);
      if (!(obj instanceof PDFRawStream)) continue;
      let ops: string;
      try {
        ops = inflateSync(Buffer.from(obj.contents)).toString("latin1");
      } catch {
        ops = Buffer.from(obj.contents).toString("latin1");
      }
      const re = /<([0-9A-Fa-f]*)>\s*Tj/g;
      let m: RegExpExecArray | null;
      while ((m = re.exec(ops)) !== null) {
        saida += `${Buffer.from(m[1]!, "hex").toString("latin1")}\n`;
      }
    }
  }
  return saida;
}

/* ═════════════════════════ A BANCADA ═════════════════════════ */

interface Bancada {
  /** Os bytes que a ACTION entregou ao provedor. */
  enviadoAoProvedor: Uint8Array | null;
  /** O que o storage guarda, por chave — o PDF passa por aqui de verdade. */
  objetos: Map<string, Uint8Array>;
  entry: Record<string, unknown>;
  assinar: () => Promise<{ ok: boolean; error?: string }>;
}

async function montarBancada(content: unknown): Promise<Bancada> {
  vi.resetModules();

  const objetos = new Map<string, Uint8Array>();
  const capturado: { pdf: Uint8Array | null } = { pdf: null };

  const entry: Record<string, unknown> = {
    id: ENTRY,
    tenantId: TENANT,
    draftId: "draft_1",
    approvedBy: MEDICO,
    signedAt: new Date(Date.now() - 60_000),
    contentHash: "a".repeat(64),
    pdfKey: null,
    signedPdfKey: null,
    signatureId: null,
    icpSignedAt: null,
    signingStartedAt: null,
    signatureAdapter: null,
    content,
  };

  const projetar = (select?: Record<string, boolean>) => {
    if (!select) return { ...entry };
    const saida: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(select)) if (v) saida[k] = entry[k];
    return saida;
  };

  const tentativas = new Map<string, Record<string, unknown>>();
  const tx = {
    prontuarioEntry: {
      /* Honra o `select`: é o que mantém a projeção do `clinical-access`
         load-bearing — sem isso a bancada entregaria campos que a produção não
         lê, e o `content` deste teste chegaria por um caminho que não existe. */
      findFirst: async ({ select }: { select?: Record<string, boolean> }) => projetar(select),
      findUnique: async ({ select }: { select?: Record<string, boolean> }) => projetar(select),
      update: async ({ data }: { data: Record<string, unknown> }) => {
        Object.assign(entry, data);
        return { ...entry };
      },
      updateMany: async ({
        where,
        data,
      }: {
        where: Record<string, unknown>;
        data: Record<string, unknown>;
      }) => {
        if (where.id !== entry.id) return { count: 0 };
        if ("contentHash" in where && where.contentHash !== entry.contentHash) {
          return { count: 0 };
        }
        if ("icpSignedAt" in where && where.icpSignedAt !== entry.icpSignedAt) {
          return { count: 0 };
        }
        Object.assign(entry, data);
        return { count: 1 };
      },
    },
    signatureAttempt: {
      /* A contagem da franquia (5.1, portão de servidor do S1): consumo do
         dublê = linhas com `transactionId`, longe de qualquer teto (fuga de
         dev + hard cap default) — o portão roda e nunca barra esta bancada. */
      count: async () =>
        [...tentativas.values()].filter((l) => l.transactionId !== null).length,
      upsert: async ({
        create,
        update,
        select,
      }: {
        create: Record<string, unknown>;
        update: Record<string, unknown>;
        select: Record<string, boolean>;
      }) => {
        const chave = `${create.targetKind}:${create.targetId}:${create.sourceSha256}`;
        const linha =
          tentativas.get(chave) ??
          ({
            ...create,
            id: `att_${tentativas.size + 1}`,
            documentHash: null,
            transactionId: null,
            status: "INICIADA",
            signingStartedAt: null,
            updatedAt: new Date(),
          } as Record<string, unknown>);
        Object.assign(linha, update);
        tentativas.set(chave, linha);
        const saida: Record<string, unknown> = {};
        for (const k of Object.keys(select)) saida[k] = linha[k];
        return saida;
      },
      update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        for (const l of tentativas.values()) if (l.id === where.id) Object.assign(l, data);
        return {};
      },
      findFirst: async () => null,
      updateMany: async ({
        where,
        data,
      }: {
        where: { id: string };
        data: Record<string, unknown>;
      }) => {
        for (const l of tentativas.values()) {
          if (l.id !== where.id) continue;
          Object.assign(l, data);
          return { count: 1 };
        }
        return { count: 0 };
      },
    },
    signatureSession: {
      findFirst: async () => ({
        id: "sess_1",
        userId: MEDICO,
        provider: "BIRDID",
        status: "ATIVA",
        expiresAt: new Date(Date.now() + 3_600_000),
        credential: { accessToken: "tok", expiresAt: new Date().toISOString() },
      }),
      update: async () => ({}),
    },
    prontuarioDraft: {
      findUnique: async ({ select }: { select?: Record<string, boolean> }) => {
        const linha: Record<string, unknown> = {
          id: "draft_1",
          tenantId: TENANT,
          appointmentId: "ap_1",
          state: "APROVADO",
          templateId: null,
          errorMessage: null,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        if (!select) return linha;
        const saida: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(select)) if (v) saida[k] = linha[k];
        return saida;
      },
    },
    appointment: { findUnique: async () => ({ patientId: "pac_1" }) },
    prontuarioTemplate: { findUnique: async () => null },
    patient: { findUnique: async () => ({ id: "pac_1", name: "Maria Silva" }) },
    auditLog: { create: async () => ({}) },
  };

  vi.doMock("@repo/db", () => ({
    withTenant: async (_t: string, fn: (c: unknown) => unknown) => fn(tx),
    prisma: {
      user: { findUnique: async () => ({ name: "Dra. Ana", crm: "CRM/SP 1" }) },
      /* A view global da franquia (S1): instalação sem consumo — o disjuntor
         fica folgado e o portão de servidor passa. */
      $queryRaw: async () => [{ assinaturas: 0n }],
    },
    Prisma: { DbNull: Symbol("DbNull") },
  }));

  vi.doMock("@/lib/app-context", () => ({
    requireAppContext: async () => ({
      tenantId: TENANT,
      userId: MEDICO,
      memberRole: "MEDICO",
      userName: "Dra. Ana",
      clinicName: "Clínica Zyma",
    }),
  }));

  /*
   * 🔴 O storage é de VERDADE no que importa: ele GUARDA o que recebe e devolve
   * o que guardou. Um dublê que devolvesse uma constante na leitura cortaria
   * justamente o fio que o N5 quebrou — render → gravar → buscar → provedor — e
   * o teste voltaria a medir o gerador em vez da fiação.
   */
  vi.doMock("@/lib/scribe-services", () => ({
    buildStorage: () => ({
      getDownloadUrl: async (key: string) => ({ url: `https://storage.teste/${key}` }),
      putObject: async ({ key }: { key: string }, bytes: Uint8Array) => {
        objetos.set(key, bytes);
      },
    }),
  }));

  const port: SignaturePort = {
    createAuthLink: async () => ({ url: "" }),
    completeAuth: async () => ({ credential: {} as never }),
    /* 🔴 O PONTO DE MEDIÇÃO: os bytes que saem do produto para o mundo. */
    uploadDocument: async ({ pdf }: { pdf: Uint8Array }) => {
      capturado.pdf = pdf;
      return { documentHash: "dh-1" };
    },
    requestSignature: async () => ({ transactionId: "tx-1", signedAt: new Date() }),
    downloadDocument: async () => ({ signedPdf: new Uint8Array([37, 80, 68, 70]) }),
  } as unknown as SignaturePort;

  const realSignature = await vi.importActual<typeof import("@/lib/signature")>("@/lib/signature");
  vi.doMock("@/lib/signature", () => ({ ...realSignature, buildSignature: () => port }));

  vi.doMock("next/cache", () => ({ revalidatePath: () => {} }));

  /* A action baixa o PDF pela URL presigned: o fetch lê o storage da bancada,
     e não uma constante. É este passo que fecha o circuito. */
  vi.stubGlobal("fetch", async (url: string) => {
    const key = String(url).replace("https://storage.teste/", "");
    const bytes = objetos.get(key);
    if (!bytes) return { ok: false, status: 404 };
    return { ok: true, arrayBuffer: async () => bytes.slice().buffer };
  });

  const acoes = await import("@/lib/actions/signature");

  return {
    get enviadoAoProvedor() {
      return capturado.pdf;
    },
    objetos,
    entry,
    assinar: () => acoes.signProntuario({ entryId: ENTRY }) as Promise<{ ok: boolean; error?: string }>,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

/* ═════════════════════════ OS CASOS ═════════════════════════ */

describe("o PDF que a action envia à assinatura ICP-Brasil carrega o prontuário", () => {
  it("todo campo do modelo de nota chega ao PDF que vai ao provedor", async () => {
    const bancada = await montarBancada(prontuarioMarcado());

    const r = await bancada.assinar();
    expect(r.ok).toBe(true);
    expect(bancada.enviadoAoProvedor).not.toBeNull();

    const texto = await textoDoPdf(bancada.enviadoAoProvedor!);

    /* A propriedade, campo a campo — e a mensagem nomeia o campo, porque
       "o PDF está vazio" não diz a quem lê QUAL seção sumiu. */
    for (const campo of CAMPOS_DO_MODELO) {
      expect(texto, `o campo "${campo}" não chegou ao PDF que foi assinado`).toContain(
        token(campo),
      );
    }
  });

  it("o domínio varrido são TODOS os campos canônicos, não uma lista minha", () => {
    /* ☠️ Sem este caso, alguém tira um campo do modelo padrão e a varredura
       acima encolhe em silêncio: continuaria verde afirmando menos. */
    expect([...CAMPOS_DO_MODELO].sort()).toEqual(
      (Object.keys(CANONICAL_FIELDS) as CanonicalFieldKey[]).sort(),
    );
  });

  it("ÂNCORA: com a entry de conteúdo vazio, nenhum token aparece", async () => {
    /*
     * ☠️ É esta âncora que separa "o instrumento sabe ler" de "o instrumento
     * devolve verdade para tudo". Um extrator quebrado (o erro que o gate
     * cometeu DUAS vezes) faria o caso de cima passar sozinho no dia em que a
     * fronteira voltasse a embrulhar o conteúdo — porque `toContain` sobre uma
     * string vazia falharia, mas um extrator que devolvesse o PDF inteiro em
     * latin1 acharia qualquer coisa.
     */
    const bancada = await montarBancada({});

    const r = await bancada.assinar();
    expect(r.ok).toBe(true);

    const texto = await textoDoPdf(bancada.enviadoAoProvedor!);
    /* O PDF EXISTE e tem texto — o cabeçalho sempre é desenhado. O que não há é
       conteúdo clínico. Sem esta linha, "não achei o token" seria compatível com
       "não chegou PDF nenhum". */
    expect(texto).toContain("PRONTU");
    for (const campo of CAMPOS_DO_MODELO) {
      expect(texto).not.toContain(token(campo));
    }
  });

  it("o que o provedor recebeu é exatamente o que o storage guardou em pdfKey", async () => {
    /* A outra metade da fiação: render → `putObject` → `getDownloadUrl` →
       `fetch` → provedor. Se algum elo passar a servir outro objeto, o texto
       pode continuar certo e o ARTEFATO assinado ser outro. */
    const bancada = await montarBancada(prontuarioMarcado());
    await bancada.assinar();

    const pdfKey = bancada.entry.pdfKey as string;
    expect(pdfKey).toBeTruthy();
    expect(Buffer.from(bancada.enviadoAoProvedor!)).toEqual(
      Buffer.from(bancada.objetos.get(pdfKey)!),
    );
  });

  /**
   * ☠️ N6 — MESMO TEXTO, MESMOS BYTES. É a âncora de idempotência da 4.1.
   *
   * `sourceSha256` é o SHA-256 dos bytes do PDF, e a feature 4.1 promete que
   * *conteúdo igual reaproveita a linha e não cobra de novo*. Se o render
   * carimbar o relógio, a promessa é falsa: o mesmo texto abre tentativa nova e
   * gasta outra assinatura ICP-Brasil.
   *
   * ⛔ O CASO USA O RENDERIZADOR DE VERDADE, nunca dublê. Um dublê que é função
   * pura do texto AFIRMA a conclusão (*textos iguais ⇒ PDFs iguais*) e o caso
   * passaria por construção — foi exatamente assim que o N6 atravessou a trava
   * escrita para o N4-residual.
   *
   * ⚠️ E o tempo entre os dois renders é REAL, não simulado: o defeito estava
   * na estampa de tempo do `PDFDocument.create()`, então comprimir o intervalo
   * seria medir a minha bancada. O `/CreationDate` vive num stream comprimido —
   * por isso a asserção é sobre os BYTES, que é onde a propriedade importa.
   */
  it("dois renders do mesmo prontuário, separados no tempo, produzem os MESMOS bytes @spec:AC-4.1.4", async () => {
    const { renderProntuarioPdf } = await import("@/lib/pdf");
    const entrada = {
      clinicName: "Clínica Zyma",
      patientName: "Maria Silva",
      content: prontuarioMarcado(),
      sections: DEFAULT_TEMPLATES[0]!.sections,
      contentHash: "hash-do-texto",
      authorName: "Dra. Ana",
      authorCrm: "CRM/SP 123456",
      approvedAt: new Date("2026-08-29T12:00:00.000Z"),
    };

    const primeiro = Buffer.from(await renderProntuarioPdf(entrada));
    await new Promise((r) => setTimeout(r, 1100));
    const segundo = Buffer.from(await renderProntuarioPdf(entrada));

    /* ⚠️ ÂNCORA ANTI-VÁCUO: sem ela, um render que devolvesse zero byte
       passaria — dois vazios são iguais. */
    expect(primeiro.byteLength).toBeGreaterThan(1000);
    expect(primeiro.equals(segundo)).toBe(true);

    /* A outra metade do domínio: conteúdo DIFERENTE tem de dar bytes
       diferentes, senão a "idempotência" seria só um render constante. */
    const outro = Buffer.from(
      await renderProntuarioPdf({
        ...entrada,
        content: { ...prontuarioMarcado(), queixaPrincipal: "outra queixa" },
      }),
    );
    expect(outro.equals(primeiro)).toBe(false);
  });
});
