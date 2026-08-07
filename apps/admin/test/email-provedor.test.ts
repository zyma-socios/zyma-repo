import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * O ENVIADOR DE E-MAIL DO PAINEL (`lib/email.ts`) SOB SABOTAGEM — gate
 * `testar-sistema:falhas` do sprint 3.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * POR QUE ESTE ARQUIVO EXISTE
 *
 * O painel ganhou um enviador PRÓPRIO neste sprint (o web já tinha o dele) e ele
 * entrou sem teste nenhum. O trecho que mais importa é justamente o que nunca
 * roda na máquina de ninguém: o caminho de PRODUÇÃO SEM `RESEND_API_KEY`. Em dev
 * ele é um stub que loga — silencioso e inofensivo; em produção ele precisa
 * gritar (Sentry) e falhar visível, que é a lição do B1: "a tela diz enviado e
 * nada chega, sem rastro".
 *
 * As duas metades são testadas aqui, e a terceira — que o `throw` do caminho de
 * produção NÃO chega a quem respondeu o chamado — está em
 * `test/email-resposta-do-painel.test.ts`, que exercita a cadeia inteira.
 *
 * ⚠️ `vi.resetModules()` em todo teste: `lib/email.ts` guarda o cliente do
 * Resend num `let` de módulo (`resend ??= new Resend(key)`). Sem resetar, o
 * primeiro teste que configura a key contamina os seguintes e o caso "sem key"
 * passaria por engano.
 */

const h = vi.hoisted(() => ({
  /** Argumentos de cada `client.emails.send`. */
  enviados: [] as { from: string; to: string[]; subject: string; html?: string }[],
  /** Resposta que o Resend deve devolver (o SDK não lança: devolve `error`). */
  resposta: { data: { id: "re_1" }, error: null } as {
    data: { id: string } | null;
    error: { name: string; message: string } | null;
  },
  /** Chaves passadas ao construtor — prova o cliente único. */
  construidoCom: [] as string[],
  capturas: [] as { mensagem: string; erro: unknown; campos: unknown }[],
  infos: [] as { mensagem: string; campos: unknown }[],
}));

vi.mock("resend", () => ({
  Resend: class {
    emails = {
      send: async (m: (typeof h.enviados)[number]) => {
        h.enviados.push(m);
        return h.resposta;
      },
    };
    constructor(apiKey: string) {
      h.construidoCom.push(apiKey);
    }
  },
}));

vi.mock("@/lib/observability", () => ({
  capturarFalha: async (mensagem: string, erro: unknown, campos: unknown) => {
    h.capturas.push({ mensagem, erro, campos });
  },
  log: {
    suporte: {
      info: (mensagem: string, campos: unknown) => h.infos.push({ mensagem, campos }),
      error: () => {},
    },
  },
}));

const MENSAGEM = {
  to: "medico@clinica.test",
  subject: "O suporte da Zyma respondeu seu chamado",
  text: "Respondemos o seu chamado de problema.",
  html: "<p>Respondemos o seu chamado de problema.</p>",
};

const envAnterior = {
  key: process.env.RESEND_API_KEY,
  node: process.env.NODE_ENV,
  from: process.env.EMAIL_FROM,
};

/** Carrega `lib/email.ts` DEPOIS de o ambiente estar montado (cache de módulo). */
async function carregarSendEmail() {
  vi.resetModules();
  const mod = await import("@/lib/email");
  return mod.sendEmail;
}

/** `NODE_ENV` é readonly no tipo do Node; o teste precisa dos dois valores. */
function definirNodeEnv(valor: string | undefined): void {
  if (valor === undefined) delete (process.env as Record<string, string | undefined>).NODE_ENV;
  else (process.env as Record<string, string | undefined>).NODE_ENV = valor;
}

beforeEach(() => {
  h.enviados = [];
  h.construidoCom = [];
  h.capturas = [];
  h.infos = [];
  h.resposta = { data: { id: "re_1" }, error: null };
  delete process.env.RESEND_API_KEY;
  delete process.env.EMAIL_FROM;
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  definirNodeEnv(envAnterior.node);
  if (envAnterior.key === undefined) delete process.env.RESEND_API_KEY;
  else process.env.RESEND_API_KEY = envAnterior.key;
  if (envAnterior.from === undefined) delete process.env.EMAIL_FROM;
  else process.env.EMAIL_FROM = envAnterior.from;
});

/* ── 1. Dev sem RESEND_API_KEY: stub que loga ─────────────────────────────── */

describe("sem RESEND_API_KEY em DEV", () => {
  it("vira stub: não lança, não chama o provedor e loga o destino", async () => {
    definirNodeEnv("development");
    const sendEmail = await carregarSendEmail();

    await expect(sendEmail(MENSAGEM)).resolves.toBeUndefined();

    expect(h.enviados).toHaveLength(0);
    expect(h.construidoCom).toHaveLength(0);
    // Nada de alerta: em dev a ausência da key é o estado normal, e um Sentry
    // por resposta de suporte em desenvolvimento treinaria o time a ignorá-lo.
    expect(h.capturas).toHaveLength(0);
    expect(console.info).toHaveBeenCalledWith(
      expect.stringContaining("[admin:email:stub] → medico@clinica.test"),
    );
  });

  /**
   * O log do stub NÃO leva o conteúdo — diferente do stub do `apps/web`, que
   * imprime o `text` inteiro para os fluxos de verificação ficarem conferíveis
   * pelo terminal. Aqui o único e-mail é o de suporte e o terminal fica aberto
   * na tela de quem trabalha; assunto e destino bastam para conferir que saiu.
   */
  it("o log do stub não imprime o corpo do e-mail", async () => {
    definirNodeEnv("development");
    const sendEmail = await carregarSendEmail();
    await sendEmail(MENSAGEM);

    const linha = vi.mocked(console.info).mock.calls[0]?.[0] as string;
    expect(linha).not.toContain("Respondemos o seu chamado");
    expect(linha).not.toContain("<p>");
  });
});

/* ── 2. Produção sem RESEND_API_KEY: escala e falha visível ───────────────── */

describe("sem RESEND_API_KEY em PRODUÇÃO", () => {
  it("escala para o Sentry E lança — nunca finge que enviou", async () => {
    definirNodeEnv("production");
    const sendEmail = await carregarSendEmail();

    await expect(sendEmail(MENSAGEM)).rejects.toThrow(/não configurado/i);

    expect(h.enviados).toHaveLength(0);
    expect(h.capturas).toHaveLength(1);
    expect(h.capturas[0]?.mensagem).toMatch(/RESEND_API_KEY ausente/i);
    expect((h.capturas[0]?.erro as Error).message).toBe("email.no_api_key");
  });

  /**
   * O alerta sobe com o ASSUNTO (que é fixo, montado pelo template) e SEM o
   * destinatário — endereço de e-mail é dado pessoal e o Sentry é o lugar onde
   * ele ficaria guardado por mais tempo, com menos controle de acesso.
   */
  it("o alerta não carrega o e-mail do destinatário nem o corpo", async () => {
    definirNodeEnv("production");
    const sendEmail = await carregarSendEmail();
    await sendEmail(MENSAGEM).catch(() => {});

    const registrado = JSON.stringify(h.capturas[0]?.campos);
    expect(registrado).not.toContain("medico@clinica.test");
    expect(registrado).not.toContain("Respondemos o seu chamado");
  });

  /**
   * A escalada acontece ANTES do `throw`. Não é detalhe de ordem: quem chama é
   * a porta de e-mail do `@repo/db/support-reply`, que engole a exceção por
   * contrato (best-effort). Se o `capturarFalha` viesse depois do `throw`, o
   * sinal simplesmente não existiria — a falha calada do B1 de novo.
   */
  it("o alerta é registrado antes de a exceção subir", async () => {
    definirNodeEnv("production");
    const sendEmail = await carregarSendEmail();

    const resultado = await sendEmail(MENSAGEM).then(
      () => "resolveu",
      () => "lançou",
    );

    expect(resultado).toBe("lançou");
    expect(h.capturas).toHaveLength(1);
  });
});

/* ── 3. Com key: o provedor é chamado de verdade ──────────────────────────── */

describe("com RESEND_API_KEY", () => {
  it("envia pelo Resend com o remetente configurado e reaproveita o cliente", async () => {
    definirNodeEnv("production");
    process.env.RESEND_API_KEY = "re_key_de_teste";
    process.env.EMAIL_FROM = "Zyma <suporte@zyma.com.br>";
    const sendEmail = await carregarSendEmail();

    await sendEmail(MENSAGEM);
    await sendEmail(MENSAGEM);

    expect(h.enviados).toHaveLength(2);
    expect(h.enviados[0]).toMatchObject({
      from: "Zyma <suporte@zyma.com.br>",
      to: ["medico@clinica.test"],
      subject: MENSAGEM.subject,
      html: MENSAGEM.html,
    });
    // Cliente único: uma instância do SDK para as duas chamadas.
    expect(h.construidoCom).toEqual(["re_key_de_teste"]);
    expect(h.capturas).toHaveLength(0);
  });

  /**
   * O ERRO DO RESEND SOBE COM NOME E MENSAGEM, e isso é requisito do RETRY.
   *
   * `ehFalhaTransitoria` (em `@repo/core`) decide se vale reenviar casando o
   * TEXTO do erro contra 429/timeout/rede. Embrulhar sem o `error.name` e o
   * `error.message` do Resend faria todo 429 virar falha definitiva, e o backoff
   * do sprint 4 do web nunca rodaria pelo caminho do painel.
   */
  it("em produção, a recusa do Resend vira exceção com o nome e a mensagem dele", async () => {
    definirNodeEnv("production");
    process.env.RESEND_API_KEY = "re_key_de_teste";
    h.resposta = {
      data: null,
      error: { name: "rate_limit_exceeded", message: "429 Too Many Requests" },
    };
    const sendEmail = await carregarSendEmail();

    await expect(sendEmail(MENSAGEM)).rejects.toThrow(/rate_limit_exceeded/);
    await expect(sendEmail(MENSAGEM)).rejects.toThrow(/429 Too Many Requests/);
  });

  /** Em dev a recusa não derruba o fluxo: loga e segue (o e-mail é acessório). */
  it("em dev, a recusa do Resend é logada e não lança", async () => {
    definirNodeEnv("development");
    process.env.RESEND_API_KEY = "re_key_de_teste";
    h.resposta = {
      data: null,
      error: { name: "validation_error", message: "to inválido" },
    };
    const sendEmail = await carregarSendEmail();

    await expect(sendEmail(MENSAGEM)).resolves.toBeUndefined();
    expect(console.error).toHaveBeenCalledWith(
      expect.stringContaining("[admin:email:resend] falha validation_error"),
    );
  });
});
