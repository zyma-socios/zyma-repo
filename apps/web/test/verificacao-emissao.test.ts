// @vitest-environment node
import { inflateSync } from "node:zlib";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * O CAMINHO DE EMISSÃO — `lib/actions/documents.ts`.
 * Sprint 3 da `SPEC-ICP-CERTILLION`. Carrega a tag AC-3.1.6.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ ESTE ARQUIVO NASCEU DE UMA LACUNA QUE DOIS GATES ACHARAM SEPARADAMENTE
 *
 * `testar-sistema:discriminacao` (M46–M51) e `testar-sistema:features` (🔴 #4)
 * mediram a mesma coisa, cada um por seu lado: **`lib/actions/documents.ts`
 * nunca era executado por teste nenhum.** As duas menções que existiam na suíte
 * eram `vi.doMock` — ou seja, o arquivo aparecia como DUBLÊ, nunca como objeto
 * sob teste.
 *
 * O que passava verde com a suíte inteira (1.065 casos, exit 0):
 *
 *   - NÃO gravar `verificationProtocol` na linha;
 *   - gravar na linha um protocolo DIFERENTE do impresso no PDF.
 *
 * Os dois produzem a mesma coisa: **404 permanente em todo QR impresso**. Sem
 * backfill (D56), sem reassinatura (invariante 6). O documento sai bonito, a
 * farmácia escaneia, e não existe.
 *
 * 🔴 A trava que importa é a IGUALDADE entre o que foi IMPRESSO e o que foi
 * GRAVADO. Testar os dois lados em separado não a pega: cada lado, sozinho,
 * está correto nas duas mutações acima.
 */

const TENANT = "org_1";
const USUARIO = "user_1";
const PACIENTE = "pac_1";

/** Extrai o texto do content stream (Flate + strings hex do pdf-lib). */
function textoDoPdf(bytes: Uint8Array): string {
  const bruto = Buffer.from(bytes);
  const mapa = bruto.toString("latin1");
  let streams = "";
  let cursor = 0;
  for (;;) {
    const marca = mapa.indexOf("stream", cursor);
    if (marca < 0) break;
    if (mapa.slice(marca - 3, marca) === "end") {
      cursor = marca + "stream".length;
      continue;
    }
    let inicio = marca + "stream".length;
    if (mapa.charCodeAt(inicio) === 13) inicio += 1;
    if (mapa.charCodeAt(inicio) === 10) inicio += 1;
    const fim = mapa.indexOf("endstream", inicio);
    if (fim < 0) break;
    try {
      streams += inflateSync(bruto.subarray(inicio, fim)).toString("latin1");
    } catch {
      /* não-Flate */
    }
    cursor = fim + "endstream".length;
  }
  let texto = "";
  let p = 0;
  for (;;) {
    const a = streams.indexOf("<", p);
    if (a < 0) break;
    const b = streams.indexOf(">", a);
    if (b < 0) break;
    const hex = streams.slice(a + 1, b);
    if (/^[0-9A-Fa-f]+$/.test(hex) && hex.length % 2 === 0) {
      texto += Buffer.from(hex, "hex").toString("latin1") + " ";
    }
    p = b + 1;
  }
  return texto;
}

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  vi.unstubAllEnvs();
});

/** O que foi mandado ao log/Sentry — ver `emitir`. */
interface Reportado {
  mensagem: string;
  erro: unknown;
  campos: Record<string, unknown>;
}

/**
 * Roda `issueDocument` de verdade. O que fica REAL é o objeto sob teste — a
 * action e o gerador de PDF. Saem só as bordas: banco, storage e contexto.
 *
 * `falhaNoStorage` planta uma falha de INFRAESTRUTURA no meio do caminho — é o
 * que permite perguntar o que a action faz com um erro que ela não escreveu.
 */
async function emitir(
  body = "Dipirona 500mg — 1 comprimido de 6/6h por 3 dias.",
  opts: { falhaNoStorage?: unknown } = {},
) {
  vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://dashboard.zymaclinic.com.br");

  /** Os bytes que foram REALMENTE ao storage — é o PDF que o paciente recebe. */
  let pdfEnviado: Uint8Array | undefined;
  /** Os dados que foram REALMENTE à linha. */
  let linhaCriada: Record<string, unknown> | undefined;
  /** O que a action mandou ao canal de observabilidade (Sentry + log). */
  const reportado: Reportado[] = [];

  vi.doMock("@/lib/observability", () => ({
    captureIssue: async (
      _logger: unknown,
      mensagem: string,
      erro: unknown,
      campos?: Record<string, unknown>,
    ) => {
      reportado.push({ mensagem, erro, campos: campos ?? {} });
    },
    log: {
      documentos: {
        warn: (mensagem: string, campos?: Record<string, unknown>) => {
          reportado.push({ mensagem, erro: undefined, campos: campos ?? {} });
        },
        error: () => {},
      },
    },
  }));

  vi.doMock("@repo/db", () => ({
    withTenant: async (_t: string, fn: (tx: unknown) => unknown) =>
      fn({
        consultationSession: { findUnique: async () => null },
        patient: {
          findUnique: async () => ({ name: "Maria Aparecida da Silva" }),
        },
        document: {
          create: async ({ data }: { data: Record<string, unknown> }) => {
            linhaCriada = data;
            return { id: "doc_1", ...data };
          },
        },
        auditLog: { create: async () => ({}) },
      }),
    prisma: {
      user: {
        findUnique: async () => ({ name: "Dra. Ana Souza", crm: "123456", crmUf: "SP" }),
      },
    },
  }));
  vi.doMock("@/lib/app-context", () => ({
    requireAppContext: async () => ({
      tenantId: TENANT,
      userId: USUARIO,
      userName: "Dra. Ana Souza",
      clinicName: "Clínica Teste",
      memberRole: "MEDICO",
    }),
  }));
  vi.doMock("@/lib/scribe-services", () => ({
    buildStorage: () => ({
      putObject: async (_meta: unknown, bytes: Uint8Array) => {
        if (opts.falhaNoStorage !== undefined) throw opts.falhaNoStorage;
        pdfEnviado = bytes;
      },
      getDownloadUrl: async () => ({ url: "https://x/y.pdf" }),
    }),
  }));
  vi.doMock("next/cache", () => ({ revalidatePath: () => {} }));

  const { issueDocument } = await import("@/lib/actions/documents");
  const res = await issueDocument({ patientId: PACIENTE, kind: "RECEITA", body });
  return { res, pdfEnviado, linhaCriada, reportado };
}

describe("emitir um documento", () => {
  it("🔴 o protocolo IMPRESSO no PDF é o MESMO gravado na linha @spec:AC-3.1.6", async () => {
    /*
     * ☠️ A trava central deste arquivo, e a que mata as duas mutações que
     * sobreviveram a 1.065 casos. Não basta que cada lado esteja "certo": o que
     * o farmacêutico escaneia é o PAPEL, e o que a rota consulta é a LINHA. Se
     * divergirem, o QR aponta para um 404 que ninguém consegue explicar.
     */
    const { res, pdfEnviado, linhaCriada } = await emitir();
    expect(res.ok, res.ok ? "" : res.error).toBe(true);

    const gravado = linhaCriada?.verificationProtocol;
    expect(typeof gravado).toBe("string");
    expect(gravado).toMatch(/^[0-9ABCDEFGHJKMNPQRSTVWXYZ]{26}$/);

    expect(pdfEnviado).toBeDefined();
    const texto = textoDoPdf(pdfEnviado!);
    expect(texto, "o protocolo gravado não está impresso no PDF").toContain(
      gravado as string,
    );
    expect(texto).toContain(`/verificar/${gravado as string}`);
  });

  it("🔴 a linha NÃO nasce sem protocolo @spec:AC-3.1.6", async () => {
    // Sem protocolo a linha existe, o PDF sai, e o QR aponta para o nada.
    const { linhaCriada } = await emitir();
    expect(linhaCriada).toHaveProperty("verificationProtocol");
    expect(linhaCriada?.verificationProtocol).toBeTruthy();
  });

  it("🔴 as iniciais gravadas são as do paciente, e não o nome @spec:AC-3.1.6", async () => {
    /*
     * D66: a rota anônima lê `patientInitials` e nunca alcança `Patient`. Se a
     * emissão gravar o nome completo aqui, a D55 cai — a página passaria a
     * exibir o nome inteiro sem que nada mais mudasse.
     */
    const { linhaCriada } = await emitir();
    expect(linhaCriada?.patientInitials).toBe("M. S.");
    expect(linhaCriada?.patientInitials).not.toContain("Maria");
    expect(linhaCriada?.patientInitials).not.toContain("Silva");
  });


  it("🔴 a action USA o gerador do CSPRNG — não inventa o próprio protocolo @spec:AC-3.1.6", async () => {
    /*
     * ☠️ ACHADO N02 do gate `testar-sistema:discriminacao`, e é a mesma família
     * do N01: a trava media a propriedade no lugar errado.
     *
     * A trava de "não derivado do id" afere a ARIDADE de
     * `generateVerificationProtocol` — função sem parâmetro não tem o que
     * derivar. Mas quem chama pode ignorá-la: o gate substituiu a chamada em
     * `documents.ts` por um valor derivado de `patientId + Date.now()` no
     * alfabeto Crockford, e **passou nos três checks do AC-3.1.6** (formato,
     * igualdade impresso × gravado, distinção entre dois documentos). Todos os
     * três continuam verdadeiros sobre um protocolo previsível.
     *
     * ✅ A propriedade: o valor que vai para a linha É o que o gerador
     * devolveu. Com o gerador substituído por uma sentinela, ela tem de
     * aparecer — se a action calcular o dela, não aparece.
     *
     * ⚠️ Isto NÃO substitui os outros três casos: eles provam propriedades do
     * VALOR, este prova a PROCEDÊNCIA dele. As duas coisas são necessárias, e
     * foi por faltar a segunda que o defeito passou.
     */
    const SENTINELA = "ZZZZ9999YYYY8888XXXX7777WW";
    vi.resetModules();
    vi.doMock("@/lib/pdf-medical", async () => {
      const real = await vi.importActual<typeof import("@/lib/pdf-medical")>("@/lib/pdf-medical");
      return { ...real, generateVerificationProtocol: () => SENTINELA };
    });

    const { linhaCriada, pdfEnviado } = await emitir();
    expect(
      linhaCriada?.verificationProtocol,
      "a action não usou `generateVerificationProtocol` — ela produziu o próprio valor",
    ).toBe(SENTINELA);
    expect(textoDoPdf(pdfEnviado!)).toContain(SENTINELA);
    vi.doUnmock("@/lib/pdf-medical");
  });

  it("dois documentos seguidos recebem protocolos diferentes @spec:AC-3.1.6", async () => {
    const um = await emitir();
    vi.resetModules();
    const dois = await emitir();
    expect(um.linhaCriada?.verificationProtocol).not.toBe(
      dois.linhaCriada?.verificationProtocol,
    );
  });

  it("corpo longo continua emitindo, e o protocolo segue casando @spec:AC-3.1.6", async () => {
    /*
     * O caminho do F1 visto pela emissão: com a paginação, um corpo grande gera
     * várias páginas — e o protocolo tem de continuar impresso e igual ao da
     * linha, senão a correção do F1 teria trocado um defeito por outro.
     */
    const corpo = Array.from({ length: 60 }, (_, i) => `${i + 1}. Item ${i + 1} 500mg`).join("\n");
    const { res, pdfEnviado, linhaCriada } = await emitir(corpo);
    expect(res.ok).toBe(true);
    const texto = textoDoPdf(pdfEnviado!);
    expect(texto).toContain(linhaCriada?.verificationProtocol as string);
    expect(texto).toContain("60. Item 60");
  });
});

/**
 * O QUE O MÉDICO LÊ QUANDO A EMISSÃO FALHA.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ A action devolvia `e.message` CRU ao `toast.error` do painel — pedido do
 * gate `testar-sistema:falhas` e ainda aberto na avaliação do sprint 3.
 *
 * São DUAS propriedades, e a segunda é a que um conserto apressado apaga: a
 * mensagem de infraestrutura não pode chegar à TELA, **e** o erro original não
 * pode se perder no caminho. Traduzir engolindo o diagnóstico troca um defeito
 * visível por um invisível — e o invisível é o que acorda alguém às 3h sem
 * pista nenhuma.
 *
 * ⚠️ As asserções não casam a COPY. Elas comparam o que foi LANÇADO com o que
 * foi MOSTRADO: nenhuma palavra do erro técnico atravessa. Reescrever a frase
 * do produto não quebra nada aqui; parar de traduzir, sim.
 */
describe("a falha que chega ao médico", () => {
  /** Um erro de infraestrutura plausível: é o que o driver do S3 lança. */
  const FALHA_DE_INFRA = Object.assign(
    new Error(
      "getaddrinfo ENOTFOUND zyma-prod.s3.sa-east-1.amazonaws.com — PrismaClientKnownRequestError",
    ),
    { name: "AggregateError" },
  );

  function palavrasTecnicas(msg: string): string[] {
    return [...new Set(msg.split(/[^\p{L}\p{N}]+/u))].filter((p) => p.length >= 4);
  }

  it("🔴 nenhuma palavra do erro técnico atravessa até a tela", async () => {
    const { res } = await emitir(undefined, { falhaNoStorage: FALHA_DE_INFRA });
    expect(res.ok).toBe(false);
    const mostrado = res.ok ? "" : res.error;

    expect(mostrado.length, "mensagem vazia é pior que mensagem ruim").toBeGreaterThan(20);
    for (const palavra of palavrasTecnicas(FALHA_DE_INFRA.message)) {
      expect(mostrado, `vazou "${palavra}" do erro técnico para o toast`).not.toContain(palavra);
    }
  });

  it("🔴 e o diagnóstico NÃO se perde: o erro original inteiro vai ao Sentry", async () => {
    /*
     * A metade que some quando alguém "só traduz a mensagem". Sem isto, a
     * falha de emissão vira um toast genérico e mais nada — ninguém fica
     * sabendo que o S3 caiu, porque o médico não abre chamado sobre um botão
     * que pediu para tentar de novo.
     */
    const { reportado } = await emitir(undefined, { falhaNoStorage: FALHA_DE_INFRA });
    const comErro = reportado.filter((r) => r.erro !== undefined);
    expect(comErro.length, "o erro original não chegou à observabilidade").toBeGreaterThan(0);
    expect(comErro.some((r) => r.erro === FALHA_DE_INFRA)).toBe(true);
  });

  it("🔴 o que vai ao Sentry não leva protocolo nem dado clínico", async () => {
    /*
     * D70/B430: o protocolo é a ÚNICA defesa da rota pública e anônima
     * `/verificar/{protocolo}` — mandá-lo a um painel de terceiro é entregar a
     * chave. E o mesmo vale para nome de paciente e corpo da receita.
     */
    const corpo = "Amoxicilina 875mg de 12/12h — paciente alérgico a dipirona";
    const { reportado } = await emitir(corpo, { falhaNoStorage: FALHA_DE_INFRA });
    const payload = JSON.stringify(reportado.map((r) => r.campos));

    expect(payload, "protocolo de verificação no payload do Sentry").not.toMatch(
      /[0-9ABCDEFGHJKMNPQRSTVWXYZ]{26}/,
    );
    expect(payload).not.toContain("Maria");
    expect(payload).not.toContain("Amoxicilina");
    expect(payload).not.toContain("alérgico");
  });

  it("🔴 o erro NOSSO chega inteiro: diz o campo e diz o caractere", async () => {
    /*
     * O outro lado da mesma régua. `TextoNaoImprimivelError` é `DomainError`, e
     * o contrato dessa classe neste repositório é que a mensagem foi escrita
     * para o médico ler (ver `friendlySignatureError`). Traduzir por cima dela
     * seria trocar a única mensagem acionável do fluxo por uma genérica.
     *
     * ⚠️ "Д" é cirílico: chega por colar de material de fora, e não tem
     * equivalente em WinAnsi. O invisível (zero-width) NÃO cai aqui — aquele se
     * normaliza e a receita sai.
     */
    const { res } = await emitir("Дipirona 500mg de 6/6h");
    expect(res.ok).toBe(false);
    const mostrado = res.ok ? "" : res.error;

    expect(mostrado).not.toMatch(/WinAnsi|cannot encode/i);
    expect(mostrado, "não diz EM QUE CAMPO").toContain("conteúdo");
    expect(mostrado, "não diz QUAL caractere").toContain("U+0414");
  });

  it("a recusa por conteúdo também fica registrada no servidor", async () => {
    // Refusal não é alarme (é o usuário colando texto), mas some sem log — e
    // "ninguém consegue emitir receita" começa como uma contagem que cresce.
    const { reportado } = await emitir("Дipirona 500mg de 6/6h");
    expect(reportado.length).toBeGreaterThan(0);
  });
});
