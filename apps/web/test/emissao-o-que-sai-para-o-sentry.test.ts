// @vitest-environment node
import { createRequire } from "node:module";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * O QUE SAI DE `issueDocument` PARA O SENTRY — achado **V2** do gate
 * `verificar-seguranca:full`, 4ª rodada.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ O DEFEITO QUE ESTE ARQUIVO GUARDA, E ELE FOI CAUSADO POR UM CONSERTO
 *
 * O commit `0a36ca3` tirou `e.message` do toast do médico — conserto certo — e
 * no mesmo gesto passou a entregar **o objeto de erro cru** a
 * `Sentry.captureException`. O gate mediu o envelope de verdade, servindo:
 *
 *     --- exception.values[0].value ---
 *     Invalid `tx.document.create()` invocation:
 *     { data: { …, title: "Receita de Maria Aparecida da Conceicao Goncalves",
 *               verificationProtocol: "[protocolo]" } }
 *
 * O protocolo saiu redigido. **O NOME COMPLETO DO PACIENTE, NÃO.** A cadeia:
 * `documents.ts` monta `title` como `<rótulo> de <patient.name>` → o Prisma ecoa
 * o bloco `data` inteiro na mensagem → o `catch` entrega o objeto ao Sentry →
 * `scrubText` varre `exception.values[].value` e **não tem padrão para nome de
 * pessoa** (declarado em `scrub.ts`). A defesa do projeto contra nome é a
 * allowlist do `scrubContext`, que não alcança texto livre.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * POR QUE ESTE ARQUIVO EXISTE SEPARADO DO `verificacao-emissao.test.ts`
 *
 * Lá o módulo `@/lib/observability` é DUBLÊ — a suíte vê o que a action
 * *entrega* a `captureIssue`, e a action entrega o erro cru de propósito (é ela
 * que tem o diagnóstico). O defeito mora no PRÓXIMO passo: o que `captureIssue`
 * repassa ao transporte. Aqui o dublê é o `@sentry/nextjs`, e `captureIssue` é
 * objeto sob teste — é a única posição de onde a pergunta "o que sairia pela
 * rede?" tem resposta.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ A FIXTURE NÃO É ESCRITA — ELA É COLHIDA DO `@prisma/client` INSTALADO
 *
 * E isto foi um achado 🔴, não uma precaução: a 4ª rodada do gate
 * `testar-sistema:discriminacao` (achado **S2**) mediu que a fixture ANTERIOR
 * era um literal `` `Invalid \`tx.document.create()\` invocation:…` `` — e o
 * cliente de verdade emite a MESMA frase precedida de um `\n`. Um caractere.
 * O bastante para que a mutação `^` no `ECO_DE_CONSULTA` de
 * `packages/core/src/observability/sentry-options.ts` fosse **identidade** sobre
 * a fixture (o eco começava no índice 0, então ancorar não mudava nada) e
 * **catastrófica** sobre a mensagem real (eco no índice 1: a âncora não casa, e
 * o nome do paciente atravessa inteiro para o Sentry).
 *
 * Então o payload continua vindo do `create` de verdade **e a MOLDURA em volta
 * dele passa a vir do serializador do próprio Prisma** — ver `ecosReaisDoPrisma`.
 * Fixture escrita a partir da crença sobre o código concorda com o código,
 * inclusive quando ele está errado; e concorda com a CRENÇA sobre a biblioteca,
 * inclusive quando a biblioteca faz outra coisa.
 */

const NOME_DO_PACIENTE = "Maria Aparecida da Conceicao Goncalves";
const TENANT = "org_1";
const PACIENTE = "pac_1";

/** O que foi entregue ao transporte do Sentry. */
const h = vi.hoisted(() => ({
  capturados: [] as { erro: unknown; opcoes: unknown }[],
}));

vi.mock("@sentry/nextjs", () => ({
  captureException: (erro: unknown, opcoes: unknown) => {
    h.capturados.push({ erro, opcoes });
    return "evt_1";
  },
}));

/*
 * ⚠️ A DSN precisa existir: `captureIssue` sai cedo sem ela e o arquivo inteiro
 * passaria a VÁCUO — provando "não vazou" porque nada foi enviado. Mesma
 * armadilha registrada em `assistant-sentry-scrub.test.ts`.
 */
process.env.NEXT_PUBLIC_SENTRY_DSN ||= "https://exemplo@sentry.invalido/1";

/** Serializa TUDO que saiu, inclusive o que `JSON.stringify` esconde num `Error`. */
function tudoQueSaiu(): string {
  return JSON.stringify(h.capturados, (_chave, valor) =>
    valor instanceof Error
      ? { name: valor.name, message: valor.message, stack: valor.stack, cause: valor.cause }
      : valor,
  );
}

/** As palavras do nome do paciente que valem procurar num payload. */
function pedacosDoNome(): string[] {
  return NOME_DO_PACIENTE.split(" ").filter((p) => p.length >= 4);
}

/**
 * Roda `issueDocument` de verdade, com `@/lib/observability` REAL.
 *
 * `erroDaLinha` recebe o `data` que a action montou e devolve o erro a lançar —
 * é assim que o eco do Prisma sai do payload de verdade em vez de um literal.
 * Pode ser assíncrono: colher o eco do cliente instalado é uma chamada `await`.
 */
async function emitir(opts: {
  erroDaLinha?: (data: Record<string, unknown>) => unknown;
  falhaNoStorage?: unknown;
}) {
  vi.resetModules();
  h.capturados.length = 0;
  vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://dashboard.zymaclinic.com.br");

  /** O `data` que a action mandou à linha — a fonte da fixture. */
  let dataDaLinha: Record<string, unknown> | undefined;
  /** O que o logger escreveu no stdout do servidor. */
  const noLogDoServidor: string[] = [];
  const console_error = console.error;
  console.error = (linha: unknown) => {
    noLogDoServidor.push(String(linha));
  };

  vi.doMock("@repo/db", () => ({
    withTenant: async (_t: string, fn: (tx: unknown) => unknown) =>
      fn({
        consultationSession: { findUnique: async () => null },
        patient: { findUnique: async () => ({ name: NOME_DO_PACIENTE }) },
        document: {
          create: async ({ data }: { data: Record<string, unknown> }) => {
            dataDaLinha = data;
            if (opts.erroDaLinha) throw await opts.erroDaLinha(data);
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
      userId: "user_1",
      userName: "Dra. Ana Souza",
      clinicName: "Clínica Teste",
      memberRole: "MEDICO",
    }),
  }));
  vi.doMock("@/lib/scribe-services", () => ({
    buildStorage: () => ({
      putObject: async () => {
        if (opts.falhaNoStorage !== undefined) throw opts.falhaNoStorage;
      },
      /*
       * ⚠️ CONTINUA EXISTINDO, e a razão MUDOU — leia antes de removê-lo.
       *
       * Ele existia porque a action apagava o PDF órfão quando a linha falhava
       * (achado R2, 4ª rodada): sem o método, a limpeza lançava `TypeError` e a
       * bancada media o defeito dela mesma. **A emissão não apaga mais nada** —
       * a D74 foi invertida na 5ª rodada (achados R5/W1), e o órfão fica (B445).
       *
       * O dublê fica porque a razão sobrevivente é a mesma em espelho: se
       * alguém reintroduzir a limpeza, o caso tem de falhar pela PROPRIEDADE
       * violada, medida em `emissao-atomica.test.ts`, e não por um `TypeError`
       * daqui que mandaria o próximo a depurar caçar o dublê.
       */
      deleteObject: async () => {},
      getDownloadUrl: async () => ({ url: "https://x/y.pdf" }),
    }),
  }));
  vi.doMock("next/cache", () => ({ revalidatePath: () => {} }));

  try {
    const { issueDocument } = await import("@/lib/actions/documents");
    const res = await issueDocument({
      patientId: PACIENTE,
      kind: "RECEITA",
      body: "Dipirona 500mg — 1 comprimido de 6/6h por 3 dias.",
    });
    // `captureIssue` é chamado sem `await` e faz `import()` dinâmico do SDK.
    await new Promise((r) => setTimeout(r, 0));
    await new Promise((r) => setTimeout(r, 0));
    return { res, dataDaLinha, noLogDoServidor };
  } finally {
    console.error = console_error;
  }
}

/* ═════════════════════════════════════════════════════════════════════════════
 * O ECO DO PRISMA, COLHIDO DO CLIENTE INSTALADO — nada aqui é literal meu.
 * ═════════════════════════════════════════════════════════════════════════════ */

/**
 * Interface mínima do `@prisma/client` — só o que esta bancada usa.
 *
 * Tipar por aqui em vez de importar os tipos do pacote é deliberado: o import
 * de tipo obrigaria `apps/web` a declarar a dependência, e ela é de `@repo/db`.
 */
interface ClienteInstalado {
  PrismaClient: new (opcoes: { datasourceUrl: string; errorFormat: string }) => {
    document: { create(args: { data: Record<string, unknown> }): Promise<unknown> };
  };
  Prisma: Record<string, unknown> & { prismaVersion: { client: string } };
}

/**
 * O `@prisma/client` INSTALADO, carregado por fora do grafo de módulos do vitest.
 *
 * ⚠️ `apps/web` não declara `@prisma/client` — ele chega por `@repo/db`, e o
 * resolvedor do vite não atravessa a fronteira do pnpm (medido: `Cannot find
 * package '@prisma/client'`). O `createRequire` a partir do `package.json` de
 * `@repo/db` resolve pela regra do Node, que atravessa. De quebra fica FORA do
 * `vi.resetModules()` deste arquivo e FORA do `vi.doMock("@repo/db")` de
 * `emitir` — é o cliente de verdade, não um dublê remontado a cada caso.
 */
function prismaInstalado(): ClienteInstalado {
  const daqui = createRequire(import.meta.url);
  return createRequire(daqui.resolve("@repo/db/package.json"))(
    "@prisma/client",
  ) as ClienteInstalado;
}

/**
 * Uma URL que não responde. O eco que interessa é emitido pelo SERIALIZADOR do
 * cliente, antes de qualquer rede — medido em 25 ms, sem banco nenhum.
 */
const SEM_BANCO = "postgresql://usuario:senha@127.0.0.1:1/inexistente?schema=public";

/**
 * ☠️ COMO SE ARRANCA UM ECO REAL SEM UM POSTGRES DO LADO.
 *
 * O Prisma 6 valida os argumentos no ENGINE, então `{ campoInexistente: 1 }` só
 * vira `PrismaClientValidationError` depois de conectar — sem banco, o que sai é
 * a falha de conexão. Há uma exceção, e ela é o que esta bancada usa: **valor
 * que o serializador não sabe serializar** é recusado no cliente, antes da rede,
 * e a recusa vem com o bloco `data` INTEIRO renderizado pelo próprio Prisma.
 *
 * O `data` é o que a action mandou ao `create` de verdade; a única coisa
 * acrescentada é o gatilho da recusa. O que sai é o eco autêntico do payload
 * autêntico:
 *
 *     \nInvalid `prisma.document.create()` invocation:\n\n{\n  data: {\n
 *       title: "Receita de Maria Aparecida da Conceicao Goncalves", …
 *
 * ⚠️ **Os TRÊS `errorFormat` são um EIXO DO DOMÍNIO, não zelo.** Eles produzem
 * molduras diferentes, e a diferença é justamente onde o eco começa:
 *
 *   · `minimal`              → `\nInvalid \`…\` invocation:` + `{ data: { … } }`
 *   · `colorless` / `pretty` → `\nInvalid \`…\` invocation in` + arquivo:linha
 *                              + moldura de código com o `data` dentro
 *
 * As duas são reais em produção — a segunda aparece quando o call-site é
 * resolvível, a primeira quando não é. Uma trava sobre uma só seria um ponto.
 */
async function ecosReaisDoPrisma(
  data: Record<string, unknown>,
): Promise<{ formato: string; erro: Error }[]> {
  const { PrismaClient } = prismaInstalado();
  const colhidos: { formato: string; erro: Error }[] = [];
  for (const errorFormat of ["minimal", "colorless", "pretty"]) {
    const cliente = new PrismaClient({ datasourceUrl: SEM_BANCO, errorFormat });
    try {
      await cliente.document.create({ data: { ...data, gatilhoDaRecusa: () => {} } });
    } catch (e) {
      if (e instanceof Error) colhidos.push({ formato: errorFormat, erro: e });
    }
  }
  return colhidos;
}

/**
 * O erro que o Prisma lança quando o client e o schema estão em descompasso —
 * a janela de deploy, e este sprint TEM uma migration aplicada em dev e não em
 * produção.
 *
 * A MENSAGEM é a que o cliente instalado emite para o payload REAL (formato
 * `minimal`, que é a moldura medida em produção pelo gate: `invocation:` seguido
 * do bloco `{ data: { … } }`). Se a action parar de mandar `title`, esta fixture
 * para de conter nome sozinha, e é assim que ela não envelhece mentindo.
 *
 * ⚠️ **O `stack` é o único pedaço sintético, e é declarado**: o erro real nasce
 * DESTA bancada, então o stack dele aponta para este arquivo. O que os casos
 * abaixo afirmam sobre o stack é sobre o call-site de PRODUÇÃO — daí os quadros
 * `documents.ts`. Nada do que a trava mede depende deles além disso.
 */
async function ecoDoPrisma(data: Record<string, unknown>): Promise<Error> {
  const [primeiro] = await ecosReaisDoPrisma(data);
  if (!primeiro) throw new Error("o `@prisma/client` instalado não emitiu eco nenhum");
  const erro = primeiro.erro;
  erro.stack =
    `${erro.name}: ${erro.message}\n` +
    "    at Xn.handleRequestError (/app/node_modules/@prisma/client/runtime/library.js:121:7325)\n" +
    "    at async issueDocument (/app/apps/web/lib/actions/documents.ts:129:23)";
  return erro;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.unstubAllEnvs();
});

describe("o erro de persistência que a emissão manda ao Sentry", () => {
  it("🔒 houve captura — o arquivo não passa a vácuo", async () => {
    /*
     * ☠️ A GUARDA ANTI-VÁCUO, e é o caso mais importante daqui: tudo abaixo é
     * `not.toContain`, e `not.toContain` é satisfeito por um payload que nunca
     * existiu. DSN ausente, mock errado ou `captureIssue` que deixou de ser
     * chamado deixariam o arquivo verde afirmando o oposto do que ele testa.
     */
    const { res } = await emitir({ erroDaLinha: ecoDoPrisma });
    expect(res.ok).toBe(false);
    expect(h.capturados).toHaveLength(1);
  });

  it("🔴 o NOME DO PACIENTE não atravessa — nem por dentro do erro", async () => {
    const { dataDaLinha } = await emitir({ erroDaLinha: ecoDoPrisma });

    // A fixture PRECISA conter o nome, senão a trava mede o nada.
    expect(
      String(dataDaLinha?.title),
      "a action parou de montar o título com o nome — a fixture perdeu o alvo",
    ).toContain(NOME_DO_PACIENTE);

    const saiu = tudoQueSaiu();
    for (const pedaco of pedacosDoNome()) {
      expect(saiu, `"${pedaco}" do nome do paciente saiu para o Sentry`).not.toContain(pedaco);
    }
  });

  it("🔴 nem o protocolo, nem a chave do PDF, nem o eco do bloco `data`", async () => {
    const { dataDaLinha } = await emitir({ erroDaLinha: ecoDoPrisma });
    const saiu = tudoQueSaiu();

    expect(saiu).not.toContain(String(dataDaLinha?.verificationProtocol));
    expect(saiu).not.toContain(String(dataDaLinha?.pdfKey));
    /*
     * ⚠️ A abertura do eco é LIDA do erro real, não escrita aqui — foi um
     * literal `` "Invalid `tx." `` que sustentou o achado S2 por três rodadas.
     */
    const abertura = (await ecoDoPrisma(dataDaLinha!)).message.trimStart().slice(0, 20);
    expect(abertura, "o cliente instalado deixou de abrir o eco com `Invalid`").toContain(
      "Invalid `",
    );
    expect(saiu, "o eco do bloco `data` do Prisma atravessou").not.toContain(abertura);
  });

  it("🔴 e a cadeia de `cause` também é reduzida — é por ela que o SDK serializa", async () => {
    /*
     * O caminho por baixo do pano: o erro de cima pode ser nosso e limpo, e o
     * eco viajar preso no `cause`, que o SDK do Sentry percorre e envia como
     * exceção ligada. Reduzir só o topo deixaria a porta aberta um nível abaixo.
     */
    await emitir({
      erroDaLinha: async (data) =>
        Object.assign(new Error("falha ao gravar o documento"), {
          name: "RepositoryError",
          cause: await ecoDoPrisma(data),
        }),
    });

    const saiu = tudoQueSaiu();
    for (const pedaco of pedacosDoNome()) {
      expect(saiu, `"${pedaco}" saiu por dentro do \`cause\``).not.toContain(pedaco);
    }
  });

  it("🔒 e o que VAI continua servindo para operar: classe, código e a frase NOSSA", async () => {
    /*
     * O espelho, e sem ele "não vaza" seria satisfeito por não mandar nada — o
     * outro jeito de errar, e o mais fácil de não perceber. O que precisa
     * sobreviver: a CLASSE do erro (é ela que diz onde olhar), o código quando
     * existe, e a frase que NÓS escrevemos na chamada.
     */
    await emitir({
      erroDaLinha: async (data) => Object.assign(await ecoDoPrisma(data), { code: "P2022" }),
    });
    const enviado = h.capturados[0]!.erro as Error;

    expect(enviado).toBeInstanceOf(Error);
    expect(enviado.name, "a classe do erro sumiu do painel").toBe("PrismaClientValidationError");
    expect(enviado.message, "o código do erro sumiu do painel").toContain("P2022");
    expect(enviado.message, "a frase escrita no call-site sumiu").toContain(
      "falha ao emitir documento",
    );
    // O stack continua apontando para o arquivo — é o que responde "onde".
    expect(enviado.stack).toContain("documents.ts");
  });

  it("🔒 o diagnóstico NÃO se perde: o log do servidor continua com a classe", async () => {
    /*
     * A metade que some quando alguém "só corta o que vaza". O log do servidor é
     * a NOSSA infraestrutura, o Sentry é um terceiro — são fronteiras diferentes
     * e políticas diferentes. Cortar o Sentry sem manter o log troca um
     * vazamento por uma cegueira.
     */
    const { noLogDoServidor } = await emitir({ erroDaLinha: ecoDoPrisma });
    const tudo = noLogDoServidor.join("\n");
    expect(tudo).toContain("PrismaClientValidationError");
    expect(tudo).toContain("falha ao emitir documento");
  });
});

/**
 * A SEGUNDA PORTA — achado **R4** 🟡 do gate `testar-sistema:falhas` (4ª rodada).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ O CONSERTO DO V2 FECHOU OS 18 `captureIssue`. FALTAVA O GANCHO DO FRAMEWORK.
 *
 * `apps/web/instrumentation.ts` exporta
 * `onRequestError = Sentry.captureRequestError`. **Toda exceção não capturada**
 * de Server Action ou Server Component vai ao Sentry por ali, com o erro CRU —
 * e o único filtro desse caminho é o `beforeSend`. Medido pelo gate:
 *
 *     protocolo sobrevive? false      <- o padrão Crockford redige
 *     NOME sobrevive?      true
 *     value pós-scrub: Invalid `prisma.document.create()` invocation: { data: {
 *        title: "Receita de Maria Aparecida da Conceicao Goncalves", … } }
 *
 * ⚠️ **O alcance é do app inteiro, e é pré-existente.** O que este sprint mudou
 * foi o contexto: passou a existir uma decisão escrita ("o erro vai reduzido
 * para o terceiro") que valia numa porta e não na outra — e quem lesse o
 * docblock do `captureIssue` acreditaria que valia nas duas.
 *
 * ⚠️ **O QUE ESTA TRAVA NÃO PROVA**, declarado: ela fecha a FORMA do eco de
 * consulta do Prisma, que é onde o bloco `data` viaja. Não transforma
 * `onRequestError` em caminho por allowlist — isso é a opção (1) do gate, mexe
 * em 65 call-sites sem `try/catch` e é decisão do dono. O erro cru continua
 * atravessando por outras formas de mensagem que não a do eco.
 */
describe("o gancho do framework — a exceção que ninguém capturou", () => {
  /**
   * O evento como o SDK o monta a partir de um erro solto: `type` é a classe e
   * `value` é a MENSAGEM inteira. É por `value` que o eco viaja.
   */
  function eventoDoSdk(erro: Error) {
    return {
      exception: {
        values: [
          {
            type: erro.name,
            value: erro.message,
            stacktrace: { frames: [{ filename: "documents.ts", lineno: 129 }] },
          },
        ],
      },
      message: erro.message,
      breadcrumbs: [{ message: erro.message }],
    };
  }

  it("🔴 o eco do bloco `data` não sobrevive ao `beforeSend`", async () => {
    /* A fixture vem do payload REAL que a action mandou ao `create`. */
    const { dataDaLinha } = await emitir({ erroDaLinha: ecoDoPrisma });
    const cru = await ecoDoPrisma(dataDaLinha!);

    /* ☠️ Âncora: sem o nome dentro, a trava mediria o nada. */
    expect(
      cru.message,
      "a fixture perdeu o alvo — a action parou de montar o título com o nome",
    ).toContain(NOME_DO_PACIENTE);

    const { sentryOptions } = await import("@/lib/observability");
    const saiu = JSON.stringify(sentryOptions().beforeSend(eventoDoSdk(cru)));

    for (const pedaco of pedacosDoNome()) {
      expect(saiu, `"${pedaco}" atravessou pelo gancho do framework`).not.toContain(pedaco);
    }
    expect(saiu, "o protocolo atravessou").not.toContain(
      String(dataDaLinha?.verificationProtocol),
    );
  });

  it("🔒 e o que sobra ainda diz ONDE olhar — senão o conserto vira cegueira", async () => {
    /*
     * O espelho. Cortar a mensagem inteira "resolveria" o vazamento e deixaria
     * quem depura sem a operação que falhou — o outro jeito de errar, e o que
     * não aparece em nenhum teste de `not.toContain`.
     */
    const { dataDaLinha } = await emitir({ erroDaLinha: ecoDoPrisma });
    const { sentryOptions } = await import("@/lib/observability");
    const cru = await ecoDoPrisma(dataDaLinha!);
    const evento = sentryOptions().beforeSend(eventoDoSdk(cru));

    const value = evento.exception.values[0]!.value;
    expect(value, "a classe do erro sumiu").toBeTruthy();
    /*
     * A operação que falhou é LIDA do eco real (`prisma.document.create()`), e
     * não escrita: o nome que o Prisma imprime aí sai do call-site, e escrevê-lo
     * à mão foi metade do achado S2.
     */
    const operacao = cru.message.match(/Invalid `([^`\n]+)` invocation/)?.[1];
    expect(operacao, "o eco real deixou de nomear a operação").toBeTruthy();
    expect(value, "a operação que falhou sumiu do painel").toContain(operacao!);
    expect(evento.exception.values[0]!.stacktrace, "o stack sumiu").toBeTruthy();
  });

  it("🔒 a porta existe mesmo: `instrumentation.ts` entrega o erro cru ao SDK", async () => {
    /*
     * Sem isto o arquivo testaria uma função que ninguém chama. O gancho não tem
     * varredura própria: quem filtra é o `beforeSend`, e é por isso que o
     * conserto mora lá.
     */
    const [fs, path] = await Promise.all([import("node:fs/promises"), import("node:path")]);
    const fonte = await fs.readFile(path.join(process.cwd(), "instrumentation.ts"), "utf8");
    expect(fonte, "o gancho de erro do App Router sumiu").toMatch(
      /export const onRequestError\s*=\s*Sentry\.captureRequestError/,
    );
  });
});

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * O DOMÍNIO DO ECO — achado **S2** 🔴 do gate `testar-sistema:discriminacao`
 * (4ª rodada), e a segunda metade da regra do `AGENTS.md`.
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * ☠️ O QUE ESTAVA ERRADO NÃO ERA O PRODUTO — ERA A TRAVA.
 *
 * O `describe` acima já provava a propriedade certa (o eco não atravessa a
 * fronteira do terceiro) e a provava sobre **um ponto**: uma fixture cuja
 * mensagem começava em `Invalid`. O cliente de verdade começa em `\n`. A mutação
 * que sobreviveu foi **um caractere**: um `^` no começo do `ECO_DE_CONSULTA` de
 * `packages/core/src/observability/sentry-options.ts`.
 *
 * | forma da mensagem            | eco em | regex de HOJE | regex ANCORADA |
 * |------------------------------|--------|---------------|----------------|
 * | fixture antiga (literal)     |   0    | nome redigido | nome redigido  |
 * | `@prisma/client` instalado   |   1    | nome redigido | **NOME VAZA**  |
 *
 * A mutação era **identidade** sobre a fixture: `apps/web` 1154 e `@repo/core`
 * 958, zero falha. E o que ela abre é a B430/B441 pela porta da correção delas —
 * nome de paciente para o Sentry por `onRequestError`, em toda exceção de Prisma
 * não capturada, nos 65 call-sites sem `try/catch` que a D72 adiou.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * O DOMÍNIO SOBRE O QUAL ESTA VARREDURA AFIRMA
 *
 * A propriedade: **nenhum pedaço do bloco `data` que o Prisma ecoa na própria
 * mensagem atravessa o `beforeSend`, e a operação que falhou continua
 * atravessando.** O domínio é o PRODUTO de três eixos:
 *
 *  1. **A moldura** — os `errorFormat` do cliente instalado (`minimal`,
 *     `colorless`, `pretty`), colhidos de verdade em `ecosReaisDoPrisma`. É o
 *     eixo que separa `invocation:` de `invocation in <arquivo>:<linha>`.
 *  2. **Onde o eco começa** — porque foi exatamente aí que a trava anterior
 *     escolheu um ponto. Quatro posições, todas alcançáveis: como o cliente
 *     emite (índice 1), sem o branco de abertura (índice 0 — a forma da fixture
 *     antiga, e a que qualquer `trim()` produz), serializado com a classe na
 *     frente (`String(erro)`, que é o que o SDK usa quando não há `Error`), e
 *     embutido numa frase NOSSA (o `catch` que compõe mensagem).
 *  3. **A classe** — TODAS as `PrismaClient*Error` que o cliente instalado
 *     exporta, enumeradas dele e não listadas aqui: versão nova do Prisma com
 *     classe nova entra na varredura sozinha. A classe viaja em
 *     `exception.values[].type` e nada no `beforeSend` a consulta — provar numa
 *     só seria provar que a que eu escolhi não vaza.
 *
 * ⚠️ **O FURO, DECLARADO** (o `AGENTS.md` exige de toda trava por varredura): o
 * eixo 1 alcança o que o cliente instalado emite HOJE, SEM banco. Erro que só
 * existe COM banco (um `PrismaClientKnownRequestError` de verdade, com o corpo
 * que o engine devolve) entra aqui pela classe e pela posição, mas com a moldura
 * de um erro de serialização — se o engine passar a ecoar `data` numa moldura de
 * terceira forma, esta varredura não a conhece. A âncora do primeiro caso é o
 * que avisa: ela reprova no dia em que a forma real deixar de casar a medida.
 */
describe("o eco do Prisma, sobre TODA forma que o cliente instalado emite", () => {
  /** Um evento como o SDK o monta: os três canais por onde a mensagem viaja. */
  function eventoDoSdk(erro: Error) {
    return {
      exception: { values: [{ type: erro.name, value: erro.message, stacktrace: {} }] },
      message: erro.message,
      breadcrumbs: [{ message: erro.message }],
    };
  }

  /** As classes de erro do cliente instalado — ENUMERADAS dele, não listadas. */
  function classesDeErro(): string[] {
    const { Prisma } = prismaInstalado();
    return Object.keys(Prisma).filter((chave) => /^PrismaClient\w*Error$/.test(chave));
  }

  /**
   * O produto dos três eixos. Cada elemento é um `Error` de classe REAL do
   * Prisma carregando uma mensagem REAL do Prisma numa posição alcançável.
   */
  async function dominioDoEco(data: Record<string, unknown>) {
    const { Prisma } = prismaInstalado();
    const versao = Prisma.prismaVersion.client;
    const ecos = await ecosReaisDoPrisma(data);
    const formas: { rotulo: string; erro: Error; mensagem: string }[] = [];
    for (const { formato, erro } of ecos) {
      const posicoes: [string, string][] = [
        ["como o cliente emitiu", erro.message],
        ["sem o branco de abertura", erro.message.trimStart()],
        ["serializado com a classe", `${erro.name}: ${erro.message}`],
        ["embutido numa frase nossa", `falha ao emitir documento: ${erro.message.trimStart()}`],
      ];
      for (const [posicao, mensagem] of posicoes) {
        for (const classe of classesDeErro()) {
          const Classe = Prisma[classe] as new (m: string, o: unknown) => Error;
          formas.push({
            rotulo: `${formato} · ${posicao} · ${classe}`,
            erro: new Classe(mensagem, { code: "P2002", clientVersion: versao }),
            mensagem,
          });
        }
      }
    }
    return { ecos, formas };
  }

  it("🔒 ÂNCORA: o eco vem do cliente instalado, leva o alvo, e NÃO começa em `Invalid`", async () => {
    /*
     * ☠️ O caso mais importante daqui: os dois abaixo são `not.toContain`
     * varridos sobre uma lista, e lista vazia satisfaz qualquer `not`. Esta
     * âncora é o que os impede de passar por vácuo — e é também a MEDIÇÃO que
     * derruba a fixture antiga, escrita como asserção para que ela reprove no
     * dia em que o Prisma mudar de forma.
     */
    const { dataDaLinha } = await emitir({ erroDaLinha: ecoDoPrisma });
    const { ecos, formas } = await dominioDoEco(dataDaLinha!);

    expect(ecos.length, "o cliente instalado não emitiu eco nenhum").toBe(3);
    expect(
      classesDeErro().length,
      "nenhuma classe `PrismaClient*Error` foi enumerada",
    ).toBeGreaterThanOrEqual(4);
    expect(formas.length, "o produto dos três eixos encolheu").toBe(
      ecos.length * 4 * classesDeErro().length,
    );

    for (const { formato, erro } of ecos) {
      expect(erro.name, `[${formato}] o erro colhido não é do Prisma`).toMatch(/^PrismaClient/);
      expect(erro.message, `[${formato}] o eco não abre com \`Invalid\``).toContain("Invalid `");
      /*
       * ☠️ A MEDIÇÃO DO S2. O cliente instalado põe um `\n` antes do eco; a
       * fixture antiga o punha no índice 0, e é só por isso que ancorar a regex
       * em `^` passava despercebido.
       */
      expect(
        erro.message.indexOf("Invalid"),
        `[${formato}] o eco passou a começar no índice 0 — remeça a régua do S2`,
      ).toBeGreaterThan(0);
    }

    for (const { rotulo, erro, mensagem } of formas) {
      expect(erro.message, `[${rotulo}] o construtor não preservou a mensagem`).toBe(mensagem);
      expect(erro.name, `[${rotulo}] o construtor não preservou a classe`).toMatch(/^PrismaClient/);
      expect(erro.message, `[${rotulo}] a forma perdeu o nome do paciente`).toContain(
        NOME_DO_PACIENTE,
      );
      expect(erro.message, `[${rotulo}] a forma perdeu o protocolo`).toContain(
        String(dataDaLinha?.verificationProtocol),
      );
      expect(erro.message, `[${rotulo}] a forma perdeu a chave do PDF`).toContain(
        String(dataDaLinha?.pdfKey),
      );
    }
  });

  it("🔴 em NENHUMA forma o bloco `data` atravessa o `beforeSend`", async () => {
    const { dataDaLinha } = await emitir({ erroDaLinha: ecoDoPrisma });
    const { formas } = await dominioDoEco(dataDaLinha!);
    const { sentryOptions } = await import("@/lib/observability");

    for (const { rotulo, erro } of formas) {
      const saiu = JSON.stringify(sentryOptions().beforeSend(eventoDoSdk(erro)));
      for (const pedaco of pedacosDoNome()) {
        expect(saiu, `[${rotulo}] "${pedaco}" do nome do paciente atravessou`).not.toContain(
          pedaco,
        );
      }
      expect(saiu, `[${rotulo}] o protocolo atravessou`).not.toContain(
        String(dataDaLinha?.verificationProtocol),
      );
      expect(saiu, `[${rotulo}] a chave do PDF atravessou`).not.toContain(
        String(dataDaLinha?.pdfKey),
      );
      expect(saiu, `[${rotulo}] o corpo do documento atravessou`).not.toContain("Dipirona");
    }
  });

  it("🔒 e em TODA forma o que sobra ainda diz QUAL operação falhou", async () => {
    /*
     * O espelho, varrido pelo mesmo domínio. Sem ele, "não vaza" é satisfeito
     * por um `beforeSend` que apaga a mensagem inteira — e aí o conserto virou
     * cegueira em 60 formas de uma vez, que é pior do que numa.
     */
    const { dataDaLinha } = await emitir({ erroDaLinha: ecoDoPrisma });
    const { formas } = await dominioDoEco(dataDaLinha!);
    const { sentryOptions } = await import("@/lib/observability");

    for (const { rotulo, erro } of formas) {
      const operacao = erro.message.match(/Invalid `([^`\n]+)` invocation/)?.[1];
      expect(operacao, `[${rotulo}] o eco deixou de nomear a operação`).toBeTruthy();
      const evento = sentryOptions().beforeSend(eventoDoSdk(erro));
      expect(
        evento.exception.values[0]!.value,
        `[${rotulo}] a operação que falhou sumiu do painel`,
      ).toContain(operacao!);
      expect(evento.exception.values[0]!.type, `[${rotulo}] a classe do erro sumiu`).toBe(erro.name);
    }
  });
});
