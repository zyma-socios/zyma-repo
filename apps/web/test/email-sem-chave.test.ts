import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * SABOTAGEM: `RESEND_API_KEY` AUSENTE (gate `testar-sistema:falhas`).
 *
 * ─────────────────────────────────────────────────────────────────────────
 * O CASO ALTERNATIVO, PALAVRA POR PALAVRA
 *
 * SPEC-WEB-SITE 4.3: "E se RESEND_API_KEY estiver ausente: o stub do apps/web
 * loga e NÃO finge sucesso silencioso na UI (lição do formulário do site)."
 *
 * O "formulário do site" citado é `apps/site/lib/email.ts`, e o jeito ERRADO
 * está lá, assumido em comentário: sem chave, `sendEmail` devolve `true` — o
 * mesmo valor de um envio bem-sucedido. A tela agradece, o log sussurra e
 * ninguém do outro lado recebe nada. É a forma exata do B1.
 *
 * O `apps/web` NÃO pode repetir isso, e a diferença é de CONTRATO, não de
 * comentário: aqui `sendEmail` devolve `Promise<void>` e LANÇA quando não
 * consegue enviar em produção. Um chamador não tem como confundir "enviei" com
 * "não tinha chave" porque não existe valor de retorno para confundir.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * POR QUE ISTO É TESTE E NÃO REVISÃO
 *
 * O erro que se está evitando é uma linha: alguém "simplifica" o `throw` para
 * um `return` porque um preview sem env estava quebrando, e o canal inteiro
 * emudece em produção sem nenhum sinal. Revisão pega isso uma vez. Teste pega
 * sempre.
 *
 * `vi.resetModules()` em cada caso porque `lib/email.ts` guarda o cliente do
 * Resend num módulo-nível: sem reset, a primeira chave criada valeria para o
 * arquivo todo.
 */

const h = vi.hoisted(() => ({
  capturas: [] as { mensagem: string; contexto: unknown }[],
  enviosReais: [] as unknown[],
  /** O que o SDK do Resend devolve. `error` não-nulo = recusa do provedor. */
  respostaDoResend: { data: { id: "re_1" }, error: null } as {
    data: unknown;
    error: { name: string; message: string } | null;
  },
}));

vi.mock("resend", () => ({
  Resend: class {
    emails = {
      send: async (payload: unknown) => {
        h.enviosReais.push(payload);
        return h.respostaDoResend;
      },
    };
  },
}));

vi.mock("@/lib/observability", () => ({
  captureIssue: async (_l: unknown, mensagem: string, _e: unknown, contexto: unknown) => {
    h.capturas.push({ mensagem, contexto });
  },
  log: { auth: {}, suporte: { info: () => {}, error: () => {} } },
}));

const MENSAGEM = {
  to: "medico@clinica.test",
  subject: "O suporte da Zyma respondeu seu chamado",
  text: "Abra o chamado para ler: https://app.zyma.test/suporte/tkt_1",
};

/** Importa `lib/email` do zero, com o ambiente que o caso precisa. */
async function carregarEmail(env: { chave?: string; producao: boolean }) {
  vi.resetModules();
  if (env.chave) vi.stubEnv("RESEND_API_KEY", env.chave);
  else vi.stubEnv("RESEND_API_KEY", "");
  vi.stubEnv("NODE_ENV", env.producao ? "production" : "development");
  const mod = await import("@/lib/email");
  return mod.sendEmail;
}

let avisos: string[] = [];

beforeEach(() => {
  h.capturas = [];
  h.enviosReais = [];
  h.respostaDoResend = { data: { id: "re_1" }, error: null };
  avisos = [];
  vi.spyOn(console, "info").mockImplementation((...args: unknown[]) => {
    avisos.push(args.map(String).join(" "));
  });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("sendEmail do apps/web sem RESEND_API_KEY", () => {
  it("em PRODUÇÃO: lança em vez de fingir que enviou", async () => {
    const sendEmail = await carregarEmail({ producao: true });

    await expect(sendEmail(MENSAGEM)).rejects.toThrow(/não configurado/i);
    expect(h.enviosReais).toHaveLength(0);
  });

  it("em PRODUÇÃO: a ausência da chave vira evento acionável, não um console", async () => {
    const sendEmail = await carregarEmail({ producao: true });

    await expect(sendEmail(MENSAGEM)).rejects.toThrow();
    expect(h.capturas).toHaveLength(1);
    expect(h.capturas[0]?.mensagem).toMatch(/RESEND_API_KEY ausente/i);
  });

  it("em DEV: não derruba o fluxo, mas deixa rastro marcado como stub", async () => {
    const sendEmail = await carregarEmail({ producao: false });

    await expect(sendEmail(MENSAGEM)).resolves.toBeUndefined();
    expect(avisos.join("\n")).toContain("[email:stub]");
    expect(h.enviosReais).toHaveLength(0);
  });

  /**
   * O CONTRASTE COM O `apps/site`, escrito como asserção.
   *
   * Lá o retorno é `Promise<boolean>` e o stub devolve `true`. Aqui o retorno é
   * `Promise<void>`: não existe valor "sucesso" para o stub devolver por
   * engano. Quem um dia acrescentar `return true` a este arquivo para "deixar o
   * preview passar" encontra este teste vermelho.
   */
  it("nunca devolve um valor de sucesso — o contrato é void, não boolean", async () => {
    const semChave = await carregarEmail({ producao: false });
    expect(await semChave(MENSAGEM)).toBeUndefined();

    const comChave = await carregarEmail({ chave: "re_test_123", producao: true });
    expect(await comChave(MENSAGEM)).toBeUndefined();
    expect(h.enviosReais).toHaveLength(1);
  });
});

describe("sendEmail do apps/web com o provedor recusando", () => {
  it("em PRODUÇÃO: captura no Sentry E propaga (falha de e-mail não é silenciosa)", async () => {
    h.respostaDoResend = {
      data: null,
      error: { name: "validation_error", message: "destinatário recusado" },
    };
    const sendEmail = await carregarEmail({ chave: "re_test_123", producao: true });

    await expect(sendEmail(MENSAGEM)).rejects.toThrow(/validation_error/);
    expect(h.capturas).toHaveLength(1);
    expect(h.capturas[0]?.mensagem).toMatch(/recusou/i);
  });

  /**
   * O contexto do Sentry leva destinatário e assunto do TEMPLATE (que é fixo e
   * não tem PHI), nunca corpo de mensagem de chamado. O scrub de PII cobre o
   * e-mail; o melhor jeito de não vazar corpo continua sendo não passar corpo.
   */
  it("o contexto capturado não carrega corpo de mensagem", async () => {
    h.respostaDoResend = {
      data: null,
      error: { name: "rate_limit_exceeded", message: "429" },
    };
    const sendEmail = await carregarEmail({ chave: "re_test_123", producao: true });

    await expect(
      sendEmail({ ...MENSAGEM, text: "a paciente Maria Aparecida ligou hoje" }),
    ).rejects.toThrow();
    expect(JSON.stringify(h.capturas)).not.toContain("Maria Aparecida");
  });
});
