import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  SUPPORT_EMAIL_TIMEOUT_MS,
  SupportEmailTimeoutError,
  backoffDelaysMs,
  comPrazo,
  decidirEmailDeResposta,
  ehFalhaTransitoria,
  entregarAvisoDeResposta,
  type EntregaDeps,
} from "./reply-delivery";

/**
 * Acceptance criteria da feature 4.3 que NÃO precisam de banco nem de provedor:
 * agrupamento (5 respostas → 1 e-mail), autor removido da clínica, 429 com
 * backoff, provedor lento com prazo, e a garantia de que nada disso derruba a
 * resposta que já foi gravada.
 */

interface EstadoDoDublê {
  enviados: number;
  pulos: string[];
  falhas: unknown[];
  esperas: number[];
  escalado: { tentativas: number }[];
}

/** Deps de teste: envio controlável, esperas instantâneas, motivos coletados. */
function criarDeps(overrides: Partial<EntregaDeps> = {}): {
  deps: EntregaDeps;
  estado: EstadoDoDublê;
} {
  const estado: EstadoDoDublê = {
    enviados: 0,
    pulos: [],
    falhas: [],
    esperas: [],
    escalado: [],
  };
  const deps: EntregaDeps = {
    enviar: async () => {
      estado.enviados += 1;
    },
    esperar: async (ms) => {
      estado.esperas.push(ms);
    },
    aoPular: (motivo) => {
      estado.pulos.push(motivo);
    },
    aoFalhar: (erro, ctx) => {
      estado.falhas.push(erro);
      estado.escalado.push(ctx);
    },
    ...overrides,
  };
  return { deps, estado };
}

describe("decidirEmailDeResposta", () => {
  it("envia quando o autor está na clínica e não há aviso pendente", () => {
    expect(
      decidirEmailDeResposta({ autorAindaNaClinica: true, avisoNaoLidoPendente: false }),
    ).toEqual({ enviar: true });
  });

  /** Caso alternativo da SPEC: o chamado permanece, o e-mail não sai — com motivo. */
  it("não envia para autor removido da clínica, e nomeia o motivo", () => {
    expect(
      decidirEmailDeResposta({ autorAindaNaClinica: false, avisoNaoLidoPendente: false }),
    ).toEqual({ enviar: false, motivo: "autor_fora_da_clinica" });
  });

  it("autor removido tem precedência sobre o agrupamento", () => {
    expect(
      decidirEmailDeResposta({ autorAindaNaClinica: false, avisoNaoLidoPendente: true }),
    ).toEqual({ enviar: false, motivo: "autor_fora_da_clinica" });
  });

  it("não envia enquanto houver aviso não lido do mesmo chamado", () => {
    expect(
      decidirEmailDeResposta({ autorAindaNaClinica: true, avisoNaoLidoPendente: true }),
    ).toEqual({ enviar: false, motivo: "aviso_ja_pendente" });
  });
});

describe("agrupamento de respostas seguidas", () => {
  /**
   * AC: "5 respostas em sequência geram 1 e-mail agrupado".
   *
   * A primeira resposta encontra a caixa limpa e manda o e-mail; as quatro
   * seguintes encontram o aviso ainda NÃO LIDO e só empurram a notificação.
   */
  it("5 respostas seguidas = 1 e-mail (as outras 4 pulam com motivo)", async () => {
    const { deps, estado } = criarDeps();
    let avisoNaoLidoPendente = false;

    for (let i = 0; i < 5; i += 1) {
      await entregarAvisoDeResposta({ autorAindaNaClinica: true, avisoNaoLidoPendente }, deps);
      // O que a transação da resposta faz: deixa um aviso não lido no sino.
      avisoNaoLidoPendente = true;
    }

    expect(estado.enviados).toBe(1);
    expect(estado.pulos).toEqual([
      "aviso_ja_pendente",
      "aviso_ja_pendente",
      "aviso_ja_pendente",
      "aviso_ja_pendente",
    ]);
  });

  /** Depois que a pessoa LÊ o aviso, o próximo e-mail volta a sair. */
  it("volta a enviar depois que o aviso anterior foi lido", async () => {
    const { deps, estado } = criarDeps();
    await entregarAvisoDeResposta({ autorAindaNaClinica: true, avisoNaoLidoPendente: false }, deps);
    await entregarAvisoDeResposta({ autorAindaNaClinica: true, avisoNaoLidoPendente: true }, deps);
    // sino aberto → readAt preenchido → não há mais aviso pendente
    await entregarAvisoDeResposta({ autorAindaNaClinica: true, avisoNaoLidoPendente: false }, deps);
    expect(estado.enviados).toBe(2);
  });
});

describe("backoffDelaysMs", () => {
  it("é exponencial e tem uma espera a menos que o número de tentativas", () => {
    expect(backoffDelaysMs(3, 500)).toEqual([500, 1000]);
    expect(backoffDelaysMs(1, 500)).toEqual([]);
    expect(backoffDelaysMs(0, 500)).toEqual([]);
  });
});

describe("ehFalhaTransitoria", () => {
  it("reconhece 429, rate limit, timeout e queda de rede", () => {
    expect(ehFalhaTransitoria(new Error("[email:resend] falha 429 rate_limit_exceeded"))).toBe(true);
    expect(ehFalhaTransitoria(new Error("Too Many Requests"))).toBe(true);
    expect(ehFalhaTransitoria(new Error("fetch failed"))).toBe(true);
    expect(ehFalhaTransitoria(new SupportEmailTimeoutError(8000))).toBe(true);
  });

  it("trata o resto como definitivo (não reenvia às cegas)", () => {
    expect(ehFalhaTransitoria(new Error("validation_error: to é inválido"))).toBe(false);
    expect(ehFalhaTransitoria("qualquer coisa")).toBe(false);
  });
});

describe("entregarAvisoDeResposta — falhas do provedor", () => {
  /** AC: falha de e-mail não impede a notificação e É CAPTURADA (aoFalhar). */
  it("não lança em falha definitiva e escala o erro uma única vez", async () => {
    const erro = new Error("validation_error: destinatário recusado");
    const { deps, estado } = criarDeps({
      enviar: async () => {
        throw erro;
      },
    });

    const r = await entregarAvisoDeResposta(
      { autorAindaNaClinica: true, avisoNaoLidoPendente: false },
      deps,
    );

    expect(r).toEqual({ emailEnviado: false, tentativas: 1, motivo: "falha_no_provedor" });
    expect(estado.falhas).toEqual([erro]);
    // Falha definitiva não vira três chamadas ao provedor nem três eventos.
    expect(estado.esperas).toEqual([]);
  });

  /** Caso alternativo da SPEC: Resend 429 → retry com backoff. */
  it("reenvia com backoff no 429 e para assim que der certo", async () => {
    let tentativa = 0;
    const { deps, estado } = criarDeps({
      enviar: async () => {
        tentativa += 1;
        if (tentativa < 3) throw new Error("[email:resend] falha 429 rate_limit_exceeded");
      },
    });

    const r = await entregarAvisoDeResposta(
      { autorAindaNaClinica: true, avisoNaoLidoPendente: false },
      deps,
      { baseBackoffMs: 500 },
    );

    expect(r).toEqual({ emailEnviado: true, tentativas: 3 });
    expect(estado.esperas).toEqual([500, 1000]);
    expect(estado.falhas).toEqual([]);
  });

  it("desiste depois das tentativas e escala com o número de tentativas", async () => {
    const { deps, estado } = criarDeps({
      enviar: async () => {
        throw new Error("429 rate_limit_exceeded");
      },
    });
    const r = await entregarAvisoDeResposta(
      { autorAindaNaClinica: true, avisoNaoLidoPendente: false },
      deps,
      { tentativas: 3, baseBackoffMs: 1 },
    );
    expect(r.emailEnviado).toBe(false);
    expect(r.tentativas).toBe(3);
    expect(estado.escalado).toEqual([{ tentativas: 3 }]);
  });

  it("pular não conta tentativa nem escala nada", async () => {
    const { deps, estado } = criarDeps();
    const r = await entregarAvisoDeResposta(
      { autorAindaNaClinica: false, avisoNaoLidoPendente: false },
      deps,
    );
    expect(r).toEqual({
      emailEnviado: false,
      tentativas: 0,
      motivo: "autor_fora_da_clinica",
    });
    expect(estado.enviados).toBe(0);
    expect(estado.falhas).toEqual([]);
  });
});

describe("comPrazo — provedor lento", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("estoura com SupportEmailTimeoutError quando o provedor não responde", async () => {
    const promessa = comPrazo(() => new Promise<void>(() => {}), SUPPORT_EMAIL_TIMEOUT_MS);
    const capturada = promessa.catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(SUPPORT_EMAIL_TIMEOUT_MS + 1);
    expect(await capturada).toBeInstanceOf(SupportEmailTimeoutError);
  });

  it("devolve o valor quando o provedor responde dentro do prazo", async () => {
    const promessa = comPrazo(async () => "ok", 8_000);
    await vi.advanceTimersByTimeAsync(1);
    expect(await promessa).toBe("ok");
  });

  /** Provedor lento é falha TRANSITÓRIA: entra no mesmo retry do 429. */
  it("o timeout entra no retry e o envio não bloqueia para sempre", async () => {
    vi.useRealTimers();
    let tentativa = 0;
    const { deps } = criarDeps({
      enviar: async () => {
        tentativa += 1;
        if (tentativa === 1) await new Promise((r) => setTimeout(r, 50));
      },
    });
    const r = await entregarAvisoDeResposta(
      { autorAindaNaClinica: true, avisoNaoLidoPendente: false },
      deps,
      { prazoMs: 5, baseBackoffMs: 1 },
    );
    expect(r).toEqual({ emailEnviado: true, tentativas: 2 });
  });
});
