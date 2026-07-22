import { describe, expect, it } from "vitest";
import { Logger, type LogSink } from "./logger";
import { REDACTED, scrubContext, scrubError, scrubText } from "./scrub";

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
