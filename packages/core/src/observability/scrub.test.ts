import { describe, expect, it } from "vitest";
import { Logger, type LogSink } from "./logger";
import {
  REDACTED,
  safeErrorForTransport,
  scrubContext,
  scrubError,
  scrubText,
} from "./scrub";

/**
 * Épico 24, Bloco 0 — a garantia que não pode ser violada nunca.
 *
 * Estes testes existem para falhar no dia em que alguém afrouxar o scrubbing
 * "só para depurar uma coisa". Num app médico, o log é a superfície mais fácil
 * de vazar PHI: ninguém pensa nele como um lugar onde dado de paciente mora,
 * e é exatamente por isso que ele acaba morando lá.
 */

/** Sink de teste: guarda a LINHA que sairia do processo, não o objeto. */
function captureSink(): LogSink & { lines: string[] } {
  const lines: string[] = [];
  return {
    lines,
    write(_level, line) {
      lines.push(line);
    },
  };
}

function loggerDeTeste() {
  const sink = captureSink();
  const logger = new Logger({
    scope: "teste",
    sink,
    json: true,
    minLevel: "debug",
    now: () => new Date("2026-07-21T23:00:00.000Z"),
  });
  return { logger, sink };
}

describe("scrubText — dado sensível em texto livre", () => {
  it("mascara CPF na forma mascarada", () => {
    expect(scrubText("cpf 123.456.789-01 do cadastro")).toBe("cpf [cpf] do cadastro");
  });

  it("mascara corrida de dígitos crus sem fingir que sabe o que é", () => {
    /*
     * `12345678901` pode ser CPF e `11988887777` pode ser celular — os dois
     * têm 11 dígitos e não dá para distinguir olhando. O que importa é que
     * nenhum dos dois sai; o rótulo é honesto sobre a ambiguidade.
     */
    expect(scrubText("doc 12345678901")).toBe("doc [digitos-pessoais]");
    expect(scrubText("tel 11988887777")).toBe("tel [digitos-pessoais]");
  });

  it("mascara e-mail", () => {
    expect(scrubText("falha para maria.silva@clinica.com.br")).toContain("[email]");
    expect(scrubText("falha para maria.silva@clinica.com.br")).not.toContain("maria");
  });

  it("mascara telefone brasileiro formatado", () => {
    expect(scrubText("contato (11) 98888-7777")).toContain("[telefone]");
    expect(scrubText("contato +55 (11) 98888-7777")).toContain("[telefone]");
    expect(scrubText("contato 11 98888-7777")).toContain("[telefone]");
    expect(scrubText("contato (11) 98888-7777")).not.toContain("98888");
  });

  it("mascara chave do Stripe — o segredo que mais circula em mensagem de erro", () => {
    const msg = "Invalid API Key provided: sk_live_51HxYzAbCdEfGhIjKlMnOp";
    expect(scrubText(msg)).toContain("[chave]");
    expect(scrubText(msg)).not.toContain("51HxYzAbCdEfGhIjKlMnOp");
  });

  it("mascara JWT e Bearer", () => {
    const jwt = "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dBjftJeZ4CVPmB92K27uhbUJU1p1r";
    expect(scrubText(`token ${jwt}`)).toContain("[jwt]");
    expect(scrubText("Authorization: Bearer abcdefghijklmnop123456")).toContain("[bearer]");
  });

  it("mascara URL de conexão com credencial — o vazamento clássico do Prisma", () => {
    const url = "postgresql://owner:S3nh4Secreta@ep-abc.neon.tech/neondb?sslmode=require";
    const out = scrubText(`Can't reach database server at ${url}`);
    expect(out).toContain("[url-com-credencial]");
    expect(out).not.toContain("S3nh4Secreta");
    expect(out).not.toContain("owner");
  });
});

describe("scrubContext — allowlist, nega por padrão", () => {
  it("deixa passar identificador opaco e metadado operacional", () => {
    const out = scrubContext({
      tenantId: "org_123",
      userId: "usr_456",
      durationMs: 812,
      plan: "CLINICA",
    }) as Record<string, unknown>;
    expect(out).toEqual({
      tenantId: "org_123",
      userId: "usr_456",
      durationMs: 812,
      plan: "CLINICA",
    });
  });

  it("REMOVE chave desconhecida, mas mantém que ela existia", () => {
    /*
     * Este é o comportamento central. Um campo novo que ninguém previu — o
     * caso real que preocupa — não passa por ser novo.
     */
    const out = scrubContext({
      tenantId: "org_1",
      queixaPrincipal: "Cefaleia há três dias com náusea",
      transcricao: "Médico: bom dia...",
    }) as Record<string, unknown>;
    expect(out.tenantId).toBe("org_1");
    expect(out.queixaPrincipal).toBe(REDACTED);
    expect(out.transcricao).toBe(REDACTED);
    expect(JSON.stringify(out)).not.toContain("Cefaleia");
  });

  it("nome, CPF e telefone de paciente não passam nem como chave conhecida", () => {
    const out = scrubContext({
      name: "José Antônio Gonçalves",
      cpf: "123.456.789-01",
      phone: "11988887777",
      birthDate: "1980-03-14",
    });
    const serializado = JSON.stringify(out);
    expect(serializado).not.toContain("José");
    expect(serializado).not.toContain("123.456");
    expect(serializado).not.toContain("11988887777");
    expect(serializado).not.toContain("1980");
  });

  it("varre também o valor de chave PERMITIDA — allowlist não é passe livre", () => {
    // `reason` é permitido (é metadado), mas alguém pode escrever um e-mail
    // dentro dele. As duas camadas se somam.
    const out = scrubContext({ reason: "convite recusado por ana@clinica.com" }) as Record<
      string,
      unknown
    >;
    expect(out.reason).toContain("[email]");
    expect(out.reason).not.toContain("ana@clinica.com");
  });

  it("array longo vira contagem em vez de despejar o conteúdo", () => {
    const out = scrubContext({ count: 3, itens: Array.from({ length: 800 }, (_, i) => i) }) as Record<
      string,
      unknown
    >;
    expect(out.itens).toBe(REDACTED); // chave desconhecida, corta antes
    const direto = scrubContext(Array.from({ length: 800 }, (_, i) => i));
    expect(direto).toBe("[800 itens]");
  });

  it("não entra em recursão infinita nem despeja estrutura profunda", () => {
    const fundo = { a: { b: { c: { d: { e: { tenantId: "x" } } } } } };
    expect(() => JSON.stringify(scrubContext(fundo))).not.toThrow();
  });

  /* ── O fio de reconciliação da assinatura ICP-Brasil (N1) ──────────── */

  it("o log de cobrança perdida chega COM o fio de reconciliação, não `[removido]`", () => {
    /*
     * ☠️ A PROPRIEDADE É "A LINHA RESPONDE A PRÓPRIA PERGUNTA", não "quatro
     * nomes estão numa lista".
     *
     * Quando a Certillion cobra e nenhuma das duas escritas do `transactionId`
     * consegue gravá-lo, este log é o ÚNICO fio para reconciliar contra a
     * fatura — está escrito assim no docblock de `SignatureProofLostError`.
     * Uma linha que diz "cobrou e não gravou" sem dizer QUAL cobrança é um
     * registro que custa o mesmo que o silêncio.
     *
     * ⚠️ Os valores aqui são de FORMA REALISTA e escolhidos para que o certo e
     * o errado sejam diferentes: um `[removido]` no lugar de qualquer um deles
     * é visível na asserção.
     */
    const out = scrubContext({
      transactionId: "9f3c1a70-4b21-4e8f-9a5d-2c7e11b0d4aa",
      tentativaId: "clx8k2p9v0001a1b2c3d4e5f6",
      targetKind: "PRONTUARIO",
      targetId: "clx8k2p9v0002g7h8i9j0k1l2",
    }) as Record<string, unknown>;

    expect(out).toEqual({
      transactionId: "9f3c1a70-4b21-4e8f-9a5d-2c7e11b0d4aa",
      tentativaId: "clx8k2p9v0001a1b2c3d4e5f6",
      targetKind: "PRONTUARIO",
      targetId: "clx8k2p9v0002g7h8i9j0k1l2",
    });
  });

  it("META: as quatro NÃO viraram passe livre — vizinho clínico continua caindo", () => {
    /*
     * ☠️ Abrir chave numa allowlist é o gesto que a torna inútil se ninguém
     * confere o outro lado. Este caso usa as MESMAS chaves do caso acima, no
     * MESMO objeto, ao lado de conteúdo que jamais pode sair — se alguém
     * tivesse afrouxado o `scrubContext` (em vez de acrescentar quatro nomes),
     * as duas metades passariam e só esta reprova.
     */
    const out = scrubContext({
      transactionId: "tx-9",
      targetKind: "DOCUMENT",
      queixaPrincipal: "Cefaleia há três dias",
      patientName: "José Antônio Gonçalves",
    }) as Record<string, unknown>;

    expect(out.transactionId).toBe("tx-9");
    expect(out.targetKind).toBe("DOCUMENT");
    expect(out.queixaPrincipal).toBe(REDACTED);
    expect(JSON.stringify(out)).not.toContain("Cefaleia");
    expect(JSON.stringify(out)).not.toContain("José");
  });
});

describe("scrubError", () => {
  it("mantém nome e varre mensagem e stack", () => {
    const erro = new Error("falha ao cobrar sk_live_AbCdEfGhIjKlMnOpQr do cliente");
    const out = scrubError(erro);
    expect(out.errorName).toBe("Error");
    expect(out.message).toContain("[chave]");
    expect(out.message).not.toContain("AbCdEfGhIjKlMnOpQr");
  });

  it("traz a causa, que é onde o erro de verdade costuma estar", () => {
    const raiz = new Error("connect ECONNREFUSED postgresql://u:p@host/db");
    const embrulho = new Error("Falha ao ler o objeto.", { cause: raiz });
    const out = scrubError(embrulho);
    expect(out.cause).toContain("[url-com-credencial]");
    expect(out.cause).not.toContain(":p@");
  });

  it("aceita coisa que não é Error sem quebrar", () => {
    expect(scrubError("cpf 123.456.789-01").message).toBe("cpf [cpf]");
    expect(scrubError(null).errorName).toBe("NaoErro");
  });
});

describe("safeErrorForTransport — o erro que atravessa para um TERCEIRO", () => {
  /**
   * O erro do Prisma que o gate mediu no envelope real: a mensagem é o ECO do
   * bloco `data` que ia ser gravado, e nome de paciente ia dentro.
   *
   * ⚠️ O nome NÃO casa com padrão nenhum do `scrubText`, e é essa a razão de a
   * regra ser allowlist. Se algum dia existir padrão para nome, esta fixture
   * deixa de discriminar — por isso o caso do stack, logo abaixo, mede o mesmo
   * pelo lado da FORMA.
   */
  function ecoDoPrisma(): Error {
    const mensagem =
      "Invalid `tx.document.create()` invocation:\n\n" +
      '{ data: { title: "Receita de Maria Aparecida da Conceicao Goncalves" } }';
    const erro = Object.assign(new Error(mensagem), { code: "P2022" });
    erro.name = "PrismaClientValidationError";
    erro.stack = `${erro.name}: ${mensagem}\n    at handleRequestError (/app/node_modules/@prisma/client/runtime/library.js:121:7325)`;
    return erro;
  }

  it("🔴 a MENSAGEM do erro não atravessa — nem varrida, porque nome não tem padrão", () => {
    const saneado = safeErrorForTransport(ecoDoPrisma(), "falha ao emitir documento");
    const inteiro = JSON.stringify({
      name: saneado.name,
      message: saneado.message,
      stack: saneado.stack,
      cause: saneado.cause,
    });
    expect(inteiro).not.toContain("Maria");
    expect(inteiro, "o eco do bloco `data` atravessou").not.toContain("Invalid `tx.");
  });

  it("🔴 o `stack` entra só pelos QUADROS — o cabeçalho dele É a mensagem", () => {
    /*
     * ☠️ A fresta que quase passou. `err.stack` começa por `${name}: ${message}`,
     * e num erro do Prisma esse cabeçalho tem o bloco `data` inteiro. Preservar
     * "o stack, que é só caminho de arquivo" devolveria pela janela o que a
     * porta acabou de recusar.
     */
    const saneado = safeErrorForTransport(ecoDoPrisma(), "falha ao emitir documento");
    expect(saneado.stack).not.toContain("Maria");
    expect(saneado.stack, "o quadro do stack sumiu junto — perdeu-se o ONDE").toContain(
      "library.js:121",
    );
  });

  it("🔒 e o que ATRAVESSA é o que serve para operar: classe, código e a frase nossa", () => {
    // O espelho: "não vaza" também é satisfeito por não mandar nada.
    const saneado = safeErrorForTransport(ecoDoPrisma(), "falha ao emitir documento");
    expect(saneado.name).toBe("PrismaClientValidationError");
    expect(saneado.message).toContain("falha ao emitir documento");
    expect(saneado.message).toContain("P2022");
  });

  it("🔴 a cadeia de `cause` vira TEXTO — o SDK do Sentry percorre `cause`", () => {
    const raiz = ecoDoPrisma();
    const meio = Object.assign(new Error("falha ao gravar"), { cause: raiz, code: "db.write" });
    const topo = new Error("nao foi possivel emitir", { cause: meio });

    const saneado = safeErrorForTransport(topo, "falha ao emitir documento");
    expect(saneado.cause, "um `cause` objeto reabre a porta um nível abaixo").toBeUndefined();
    expect(JSON.stringify({ m: saneado.message, s: saneado.stack })).not.toContain("Maria");
    // A cadeia sobrevive como diagnóstico: é ela que diz onde a falha nasceu.
    expect(saneado.message).toContain("PrismaClientValidationError");
    expect(saneado.message).toContain("db.write");
  });

  it("🔴 `code` que não tem forma de código não passa por código", () => {
    /*
     * O `code` é allowlistado pela FORMA (enum curto, sem espaço). Sem esse
     * filtro, `code` vira mais um campo de texto livre — e a próxima biblioteca
     * que pendurar uma frase ali abre a porta de novo.
     */
    const erro = Object.assign(new Error("x"), {
      code: "paciente Maria Aparecida nao encontrado",
    });
    expect(safeErrorForTransport(erro, "falha")).not.toHaveProperty(
      "message",
      expect.stringContaining("Maria"),
    );
    expect(safeErrorForTransport(erro, "falha").message).not.toContain("Maria");
  });

  it("aceita coisa que não é Error sem quebrar", () => {
    const saneado = safeErrorForTransport("cpf 123.456.789-01", "falha ao emitir");
    expect(saneado.name).toBe("NaoErro");
    expect(saneado.message).toContain("falha ao emitir");
    expect(saneado.message).not.toContain("123.456");
  });

  it("a descrição do call-site também é varrida — nada impede interpolar um campo nela", () => {
    const saneado = safeErrorForTransport(new Error("x"), "falha ao avisar ana@clinica.com.br");
    expect(saneado.message).toContain("[email]");
    expect(saneado.message).not.toContain("ana@");
  });
});

describe("Logger — a segunda linha de defesa", () => {
  it("um erro carregando PHI sai com o campo mascarado (o teste do DoD)", () => {
    const { logger, sink } = loggerDeTeste();

    // O cenário real: alguém depurando joga o objeto do paciente no log.
    logger.error(
      "falha ao gerar prontuário",
      new Error("paciente maria@clinica.com.br, cpf 987.654.321-00"),
      {
        tenantId: "org_1",
        patientId: "pat_9",
        paciente: { name: "Maria Silva", cpf: "98765432100" },
        transcricao: "Médico: bom dia, o que trouxe você aqui hoje?",
      },
    );

    const linha = sink.lines[0]!;
    // Nada da pessoa saiu.
    expect(linha).not.toContain("Maria Silva");
    expect(linha).not.toContain("98765432100");
    expect(linha).not.toContain("987.654.321-00");
    expect(linha).not.toContain("maria@clinica.com.br");
    expect(linha).not.toContain("bom dia");
    // O que liga os pontos, saiu.
    expect(linha).toContain("org_1");
    expect(linha).toContain("pat_9");
    expect(linha).toContain("[cpf]");
    expect(linha).toContain("[email]");
  });

  it("a MENSAGEM também é varrida — interpolar dado é o erro mais fácil", () => {
    const { logger, sink } = loggerDeTeste();
    logger.warn("convite falhou para joao@clinica.com.br", { tenantId: "org_1" });
    expect(sink.lines[0]).toContain("[email]");
    expect(sink.lines[0]).not.toContain("joao@");
  });

  it("child() carrega tenantId e requestId sem repetir em cada chamada", () => {
    const { logger, sink } = loggerDeTeste();
    const doFluxo = logger.child({ tenantId: "org_7", requestId: "req_1" });
    doFluxo.info("começou");
    doFluxo.info("terminou", { durationMs: 42 });
    expect(sink.lines).toHaveLength(2);
    for (const linha of sink.lines) {
      expect(linha).toContain("org_7");
      expect(linha).toContain("req_1");
    }
    expect(sink.lines[1]).toContain("42");
  });

  it("respeita o piso de severidade", () => {
    const sink = captureSink();
    const logger = new Logger({ scope: "t", sink, json: true, minLevel: "warn" });
    logger.debug("some");
    logger.info("some também");
    logger.warn("fica");
    expect(sink.lines).toHaveLength(1);
    expect(sink.lines[0]).toContain("fica");
  });

  it("em produção sai JSON de uma linha, indexável", () => {
    const { logger, sink } = loggerDeTeste();
    logger.info("ok", { tenantId: "org_1" });
    const parsed = JSON.parse(sink.lines[0]!) as Record<string, unknown>;
    expect(parsed.level).toBe("info");
    expect(parsed.scope).toBe("teste");
    expect(parsed.tenantId).toBe("org_1");
    expect(parsed.ts).toBe("2026-07-21T23:00:00.000Z");
  });
});
