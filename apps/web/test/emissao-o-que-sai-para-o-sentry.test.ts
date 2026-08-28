// @vitest-environment node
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
 * ⚠️ A FIXTURE DO ERRO É GERADA A PARTIR DO PAYLOAD REAL que a action mandou ao
 * `document.create`, nunca de um literal que eu tenha escrito. Fixture escrita a
 * partir da crença sobre o código concorda com o código — inclusive quando ele
 * está errado.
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
            if (opts.erroDaLinha) throw opts.erroDaLinha(data);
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

/**
 * O erro que o Prisma lança quando o client e o schema estão em descompasso —
 * a janela de deploy, e este sprint TEM uma migration aplicada em dev e não em
 * produção. A mensagem é o eco do bloco `data`, montada a partir do payload
 * REAL: se a action parar de mandar `title`, esta fixture para de conter nome
 * sozinha, e é assim que ela não envelhece mentindo.
 */
function ecoDoPrisma(data: Record<string, unknown>): Error {
  const bloco = Object.entries(data)
    .map(([k, v]) => `    ${k}: ${JSON.stringify(v)}`)
    .join(",\n");
  const mensagem = `Invalid \`tx.document.create()\` invocation:\n\n{\n  data: {\n${bloco}\n  }\n}\n\nUnknown argument \`patientInitials\`.`;
  const erro = new Error(mensagem);
  erro.name = "PrismaClientValidationError";
  erro.stack =
    `${erro.name}: ${mensagem}\n` +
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
    expect(saiu, "o eco do bloco `data` do Prisma atravessou").not.toContain("Invalid `tx.");
  });

  it("🔴 e a cadeia de `cause` também é reduzida — é por ela que o SDK serializa", async () => {
    /*
     * O caminho por baixo do pano: o erro de cima pode ser nosso e limpo, e o
     * eco viajar preso no `cause`, que o SDK do Sentry percorre e envia como
     * exceção ligada. Reduzir só o topo deixaria a porta aberta um nível abaixo.
     */
    await emitir({
      erroDaLinha: (data) =>
        Object.assign(new Error("falha ao gravar o documento"), {
          name: "RepositoryError",
          cause: ecoDoPrisma(data),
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
      erroDaLinha: (data) => Object.assign(ecoDoPrisma(data), { code: "P2022" }),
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
    const cru = ecoDoPrisma(dataDaLinha!);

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
    const evento = sentryOptions().beforeSend(eventoDoSdk(ecoDoPrisma(dataDaLinha!)));

    const value = evento.exception.values[0]!.value;
    expect(value, "a classe do erro sumiu").toBeTruthy();
    expect(value, "a operação que falhou sumiu do painel").toContain("tx.document.create()");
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
