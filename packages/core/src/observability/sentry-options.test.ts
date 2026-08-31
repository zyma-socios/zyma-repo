import { describe, expect, it } from "vitest";
import { baseSentryOptions, scrubSentryEvent, scrubSentrySpan } from "./sentry-options";

/**
 * Épico 24 — o Bloco 0 aplicado ao caminho do Sentry.
 *
 * O logger protege o stdout; isto protege a rede. São caminhos diferentes com
 * a mesma regra, e o segundo é o que sai da máquina — então precisa da própria
 * prova.
 */

describe("scrubSentryEvent — o evento é varrido ANTES de sair do processo", () => {
  it("varre mensagem e valor da exceção", () => {
    const out = scrubSentryEvent({
      message: "falha ao cobrar sk_live_AbCdEfGhIjKlMnOpQrSt",
      exception: {
        values: [{ type: "Error", value: "paciente maria@clinica.com.br, cpf 123.456.789-01" }],
      },
    });
    expect(out.message).toContain("[chave]");
    expect(out.exception!.values![0]!.value).toContain("[email]");
    expect(out.exception!.values![0]!.value).toContain("[cpf]");
    expect(JSON.stringify(out)).not.toContain("maria@");
  });

  it("descarta o corpo da request — num app médico POST é prontuário", () => {
    const out = scrubSentryEvent({
      request: {
        url: "https://app.zyma/consultas?convite=ana@clinica.com",
        data: { transcricao: "Médico: bom dia..." },
        headers: {
          "content-type": "application/json",
          cookie: "session=abc123",
          authorization: "Bearer segredo1234567890",
        },
      },
    });
    expect(out.request!.data).toBeUndefined();
    expect(out.request!.headers).toEqual({ "content-type": "application/json" });
    // A query inteira some — mais forte que varrer por padrão, e é o que
    // protege nome de paciente, que nenhum padrão alcança.
    expect(out.request!.url).toBe("https://app.zyma/consultas?[removido]");
    expect(JSON.stringify(out)).not.toContain("ana@clinica.com");
    expect(JSON.stringify(out)).not.toContain("bom dia");
    expect(JSON.stringify(out)).not.toContain("session=abc123");
  });

  it("do usuário sobra só o id opaco", () => {
    const out = scrubSentryEvent({
      user: { id: "usr_1", email: "dra@clinica.com.br", username: "dra.ana", ip_address: "1.2.3.4" },
    });
    expect(out.user).toEqual({ id: "usr_1" });
  });

  it("descarta `extra` inteiro — é onde se despeja o objeto sob depuração", () => {
    const out = scrubSentryEvent({
      extra: { paciente: { name: "José Antônio", cpf: "12345678901" } },
    });
    expect(out.extra).toBeUndefined();
    expect(JSON.stringify(out)).not.toContain("José");
  });

  it("breadcrumb perde o data e tem a mensagem varrida", () => {
    const out = scrubSentryEvent({
      breadcrumbs: [
        { message: "POST /api/scribe para joao@clinica.com", data: { body: "transcrição" } },
      ],
    });
    expect(out.breadcrumbs![0]!.data).toBeUndefined();
    expect(out.breadcrumbs![0]!.message).toContain("[email]");
  });
});

/*
 * Os três testes abaixo nasceram de achados da revisão de segurança do Épico
 * 24. Cada um cobre um caminho que estava ABERTO — não são hipóteses.
 */
describe("os buracos que a revisão encontrou", () => {
  it("a query string SAI INTEIRA — nome de paciente não tem regex", () => {
    /*
     * A busca do app navega para `/pacientes?q=<digitado>`, e o digitado é
     * nome de paciente. Nenhum padrão reconhece "Maria Silva Santos", então
     * varrer não adianta: a query precisa sumir.
     */
    const out = scrubSentryEvent({
      request: {
        url: "https://app.zyma/pacientes?q=Maria%20Silva%20Santos",
        query_string: "q=Maria Silva Santos",
        cookies: { "better-auth.session_token": "abc" },
        headers: {
          referer: "https://app.zyma/pacientes?q=José%20Antônio",
          "content-type": "application/json",
        },
      },
    });
    const serializado = JSON.stringify(out);
    expect(serializado).not.toContain("Maria");
    expect(serializado).not.toContain("Jos");
    expect(serializado).not.toContain("session_token");
    expect(out.request!.query_string).toBeUndefined();
    expect(out.request!.cookies).toBeUndefined();
    // A ROTA fica: sem ela não dá para depurar nada.
    expect(out.request!.url).toContain("/pacientes");
  });

  it("`contexts` e `tags` passam pela allowlist — antes iam crus", () => {
    /*
     * `captureIssue` escreve os campos de diagnóstico em `contexts.zyma`.
     * Enquanto o beforeSend não olhava esse campo, o mesmo objeto era varrido
     * no logger e cru no Sentry — políticas opostas na mesma chamada.
     */
    const out = scrubSentryEvent({
      contexts: {
        zyma: { tenantId: "org_1", transcricao: "Médico: bom dia...", cpf: "12345678901" },
        trace: { trace_id: "abc123", span_id: "def456" },
      },
      tags: { subsistema: "falha para ana@clinica.com.br" },
    });
    const zyma = out.contexts!.zyma as Record<string, unknown>;
    expect(zyma.tenantId).toBe("org_1");
    expect(zyma.transcricao).toBe("[removido]");
    expect(zyma.cpf).toBe("[removido]");
    expect(out.tags!.subsistema).toContain("[email]");
    // `trace` é estrutura opaca do SDK e precisa sobreviver para correlacionar.
    expect(out.contexts!.trace).toEqual({ trace_id: "abc123", span_id: "def456" });
  });

  it("🔒 as TRÊS saídas de `baseSentryOptions` varrem — identidade em qualquer uma reprova", () => {
    /*
     * ☠️ ACHADO V1 do gate `verificar-seguranca:full`, 4ª rodada. Aqui estava:
     *
     *     expect(opts.beforeSendTransaction).toBeTypeOf("function");
     *     expect(opts.beforeSendSpan).toBeTypeOf("function");
     *
     * `toBeTypeOf("function")` é satisfeito pela FUNÇÃO IDENTIDADE. O gate
     * trocou as duas fiações por `(e) => e` e mediu: `@repo/core` 949, `web`
     * 1116, `admin` 1313 — **zero falha**. A trava guardava a existência de uma
     * função, e a decisão que importa é QUAL função está pendurada em cada
     * gancho.
     *
     * 🔴 E o canal desligado por essa mutação é o que o gate fotografou servindo:
     * o envelope que carregava `/verificar/{protocolo}` é uma **transação**, não
     * um erro. Ele não passa por `beforeSend` — passa por estes dois.
     *
     * ✅ A propriedade: PII entregue a cada uma das três saídas sai redigida.
     * Nenhuma asserção cita o nome da função que faz a varredura, então trocar
     * `scrubSentryEvent` por outra implementação correta continua verde; trocar
     * por identidade — ou desligar um dos três ganchos — reprova.
     */
    const opts = baseSentryOptions({});
    const SUJO = "maria@clinica.com.br cpf 123.456.789-01";

    const doErro = opts.beforeSend({ message: `erro: ${SUJO}` });
    expect(JSON.stringify(doErro), "`beforeSend` não varreu").not.toContain("maria@");

    const daTransacao = opts.beforeSendTransaction({
      transaction: "/pacientes",
      request: { url: `https://app.zyma/pacientes?q=${encodeURIComponent(SUJO)}` },
      breadcrumbs: [{ message: `busca por ${SUJO}` }],
    });
    expect(JSON.stringify(daTransacao), "`beforeSendTransaction` não varreu").not.toContain(
      "maria",
    );

    const doSpan = opts.beforeSendSpan({
      description: `GET /pacientes ${SUJO}`,
      data: { "url.full": `https://app.zyma/pacientes?q=${encodeURIComponent(SUJO)}` },
    });
    expect(JSON.stringify(doSpan), "`beforeSendSpan` não varreu").not.toContain("maria");
  });

  it("o span perde cabeçalho e query, e mantém o que serve para operar", () => {
    const span = scrubSentrySpan({
      description: "GET /pacientes",
      data: {
        "url.full": "https://app.zyma/pacientes?q=Maria%20Silva",
        "url.query": "?q=Maria Silva",
        "http.request.header.cookie": "session=abc",
        "http.method": "GET",
      },
    });
    const serializado = JSON.stringify(span);
    expect(serializado).not.toContain("Maria");
    expect(span.data!["http.request.header.cookie"]).toBeUndefined();
    expect(span.data!["http.method"]).toBe("GET");
  });
});

describe("baseSentryOptions", () => {
  it("sem DSN, o SDK não envia nada e o app sobe igual", () => {
    expect(baseSentryOptions({}).dsn).toBeUndefined();
    expect(baseSentryOptions({ dsn: "" }).dsn).toBeUndefined();
  });

  it("sendDefaultPii é falso — decisão explícita, não omissão", () => {
    expect(baseSentryOptions({ dsn: "https://x@o1.ingest/1" }).sendDefaultPii).toBe(false);
  });

  it("descarta breadcrumb de console, que duplicaria o logger", () => {
    const { beforeBreadcrumb } = baseSentryOptions({});
    expect(beforeBreadcrumb({ category: "console" })).toBeNull();
    expect(beforeBreadcrumb({ category: "navigation" })).not.toBeNull();
  });

  it("beforeSend É o scrubber — não dá para instanciar sem ele", () => {
    const evento = baseSentryOptions({}).beforeSend({ message: "cpf 123.456.789-01" });
    expect(evento.message).toBe("cpf [cpf]");
  });
});
