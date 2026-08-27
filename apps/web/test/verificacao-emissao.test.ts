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
  /**
   * POR ONDE saiu. `captureIssue` acende alarme (Sentry); `warn` só registra
   * no servidor. A distinção não é detalhe de teste: é a diferença entre
   * alguém acordar às 3h e a falha ficar invisível — achado **V3** do gate
   * `verificar-seguranca:full`, 4ª rodada.
   */
  via: "captureIssue" | "warn";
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
  opts: {
    falhaNoStorage?: unknown;
    /**
     * A falha de storage construída DENTRO da geração de módulos desta chamada.
     *
     * ☠️ Existe porque `instanceof` é por IDENTIDADE DE MÓDULO. Um `StorageError`
     * criado com o `@repo/core` de antes do `vi.resetModules()` abaixo **não é**
     * `instanceof` o `DomainError` que `documents.ts` enxerga depois dele — a
     * action cairia no ramo genérico e a trava passaria VERDE pelo motivo
     * errado, provando o oposto do que pergunta. Medido nesta bancada.
     */
    falhaNoStorageDe?: (core: typeof import("@repo/core")) => unknown;
  } = {},
) {
  /*
   * ☠️ SEM ISTO, DUAS CHAMADAS NO MESMO CASO MEDEM O NADA.
   *
   * `@/lib/actions/documents` fica no cache de módulos com os dublês da PRIMEIRA
   * chamada — inclusive o `captureIssue`, que continua empurrando no `reportado`
   * de lá. A segunda chamada devolve `reportado` VAZIO, e toda asserção
   * `not.toContain`/`toEqual([])` passa por vacuidade.
   *
   * Achado do próprio conserto do V3: a trava do log mentiroso passou VERDE
   * contra o código defeituoso por causa disto. É a classe "asserção sobre o
   * objeto errado" que o `AGENTS.md` marca como dominante aqui.
   */
  vi.resetModules();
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
      reportado.push({ via: "captureIssue", mensagem, erro, campos: campos ?? {} });
    },
    log: {
      documentos: {
        warn: (mensagem: string, campos?: Record<string, unknown>) => {
          reportado.push({ via: "warn", mensagem, erro: undefined, campos: campos ?? {} });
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
  /* Construída AQUI: mesma geração de módulos que a action vai enxergar. */
  const falhaDeStorage = opts.falhaNoStorageDe
    ? opts.falhaNoStorageDe(await import("@repo/core"))
    : opts.falhaNoStorage;

  vi.doMock("@/lib/scribe-services", () => ({
    buildStorage: () => ({
      putObject: async (_meta: unknown, bytes: Uint8Array) => {
        if (falhaDeStorage !== undefined) throw falhaDeStorage;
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

  it("recusa por conteúdo NÃO acende alarme — ruído em canal de alerta o desliga", async () => {
    // O outro lado do V3. Se a régua virar "todo DomainError vira alarme", o
    // médico colando um travessão do Word passa a paginar alguém.
    const { reportado } = await emitir("Дipirona 500mg de 6/6h");
    expect(reportado.filter((r) => r.via === "captureIssue")).toHaveLength(0);
  });
});

/**
 * A FALHA DE INFRAESTRUTURA VESTIDA DE ERRO NOSSO — achado **V3** do gate
 * `verificar-seguranca:full`, 4ª rodada.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ `StorageError`, `StorageConfigError` e `QueueError` SÃO `DomainError`.
 *
 * O `catch` decidia por CLASSE — `e instanceof DomainError` → mensagem verbatim
 * no toast, `warn` no log, nada no Sentry. Consequência medida pelo gate, com o
 * adapter S3 apontado para endpoint morto:
 *
 *   S3 fora do ar ⇒ toast + **zero evento no Sentry**, `cause` descartada.
 *
 * ⚠️ E o pior cenário é o que fica mais cego: produção mal configurada ⇒ TODA
 * emissão falha ⇒ nenhum alarme, porque o médico não abre chamado sobre um botão
 * que pediu para tentar de novo.
 *
 * 🔴 A régua deste repositório é por **CÓDIGO**, nunca por classe de conveniência
 * — B421/D158, e `friendlySignatureError` já a aplica assim. `DomainError` é uma
 * classe grande demais para carregar a promessa "a mensagem foi escrita para o
 * médico ler": ela também hospeda infraestrutura.
 *
 * ⚠️ Nenhuma asserção aqui casa a COPY do produto. Elas comparam o que foi
 * LANÇADO com o que foi MOSTRADO e com POR ONDE saiu.
 */
describe("falha de infraestrutura não pode se passar por erro do médico", () => {
  /** O que o adapter S3 lança de verdade (`packages/core/src/adapters/s3-storage.ts`). */
  const S3_FORA_DO_AR = "Falha ao gravar o objeto.";
  const CREDENCIAL = "Could not load credentials from any providers";
  const storageError = (core: typeof import("@repo/core")) => {
    const e = new core.StorageError(S3_FORA_DO_AR, { cause: new Error(CREDENCIAL) });
    // ☠️ A guarda de identidade: sem ela a trava passa verde por o erro NÃO ser
    // `DomainError`, que é o oposto do que ela pergunta.
    expect(e, "a falha perdeu a identidade de DomainError — a bancada mediria o nada").toBeInstanceOf(
      core.DomainError,
    );
    return e;
  };

  /** O que `buildStorage()` lança quando o ambiente não tem S3 (`scribe-services.ts`). */
  const SEM_S3 = "S3 não configurado em produção (AWS_ACCESS_KEY_ID/S3_BUCKET_AUDIO).";
  const storageConfigError = (core: typeof import("@repo/core")) => {
    const e = new core.StorageConfigError(SEM_S3);
    expect(e).toBeInstanceOf(core.DomainError);
    return e;
  };

  it("🔴 S3 fora do ar ACENDE alarme — e leva a `cause`, que é o erro de verdade", async () => {
    const { reportado } = await emitir(undefined, { falhaNoStorageDe: storageError });

    const alarmes = reportado.filter((r) => r.via === "captureIssue");
    expect(alarmes.length, "falha de storage não acendeu alarme nenhum").toBeGreaterThan(0);
    const enviado = alarmes[0]!.erro as Error;
    expect(enviado.message, "o erro original não chegou inteiro").toBe(S3_FORA_DO_AR);
    expect(
      (enviado.cause as Error | undefined)?.message,
      "a `cause` se perdeu — é ela que diz POR QUE o S3 recusou",
    ).toBe(CREDENCIAL);
  });

  it("🔴 e o médico NÃO lê a frase de infraestrutura", async () => {
    const { res } = await emitir(undefined, { falhaNoStorageDe: storageError });
    expect(res.ok).toBe(false);
    const mostrado = res.ok ? "" : res.error;

    expect(mostrado.length, "mensagem vazia é pior que mensagem ruim").toBeGreaterThan(20);
    for (const palavra of [...new Set(S3_FORA_DO_AR.split(/[^\p{L}\p{N}]+/u))].filter(
      (p) => p.length >= 5,
    )) {
      expect(mostrado, `vazou "${palavra}" da falha de storage para o toast`).not.toContain(
        palavra,
      );
    }
  });

  it("🔴 e o LOG não afirma sobre a falha de storage o que só vale para o texto", async () => {
    /*
     * ☠️ A metade que não é vazamento, é MENTIRA NO REGISTRO — mesma classe do
     * B432. Com um ramo só, a linha registrada sobre um `StorageError` dizia
     * *"o documento tem conteúdo que não se imprime"*: quem lesse o log iria
     * caçar um caractere inválido enquanto o S3 estava fora do ar.
     *
     * ✅ A propriedade não cita frase nenhuma: DUAS falhas de natureza diferente
     * não podem produzir a MESMA linha. Reescrever a copy do log não quebra
     * isto; voltar a tratar as duas pelo mesmo ramo, sim.
     */
    const { reportado: deStorage } = await emitir(undefined, {
      falhaNoStorageDe: storageError,
    });
    const { reportado: deTexto } = await emitir("Дipirona 500mg de 6/6h");

    const linhas = (r: typeof deStorage) => r.map((x) => x.mensagem);
    // Anti-vacuidade: `toEqual([])` sobre listas vazias é satisfeito pelo nada.
    expect(linhas(deStorage).length, "nada foi registrado sobre a falha de storage").toBeGreaterThan(0);
    expect(linhas(deTexto).length, "nada foi registrado sobre a recusa por texto").toBeGreaterThan(0);
    expect(
      linhas(deStorage).filter((m) => linhas(deTexto).includes(m)),
      "a falha de storage foi registrada com a linha da recusa por texto",
    ).toEqual([]);
  });

  it("🔴 `StorageConfigError` não despeja nome de variável de ambiente no toast", async () => {
    /*
     * O caso que sobreviveu ao conserto do `0a36ca3` pela porta da regra de
     * classe: ele existe justamente para eliminar vocabulário de infraestrutura
     * da tela de quem está com o paciente na frente, e esta mensagem cita
     * `AWS_ACCESS_KEY_ID` e `S3_BUCKET_AUDIO`.
     */
    const { res, reportado } = await emitir(undefined, {
      falhaNoStorageDe: storageConfigError,
    });
    const mostrado = res.ok ? "" : res.error;

    expect(mostrado, "nome de env foi para a tela do médico").not.toMatch(/[A-Z][A-Z0-9]*_[A-Z0-9_]+/);
    expect(mostrado).not.toContain("S3");
    // Ambiente mal configurado é o pior cenário: TUDO falha, e calado.
    expect(
      reportado.filter((r) => r.via === "captureIssue").length,
      "ambiente sem storage falha calado",
    ).toBeGreaterThan(0);
  });
});
