import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * ☠️ A METADE DE BAIXO DO TETO DE TEMPO — a chamada ao Deepgram não pode voltar
 * a ser sem limite (F1 do sprint 3 da SPEC-PRE-PENTEST).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * POR QUE ESTE ARQUIVO EXISTE (e é o primeiro teste deste adapter)
 *
 * O worker do scribe ganhou um deadline de parede derivado do `maxDuration`, e ele
 * tem trava. Mas o deadline só fecha a conta porque UMA chamada de ASR é bounded:
 *
 *   • sem `timeoutInSeconds`, uma requisição pendurada consome o orçamento inteiro
 *     do job — inclusive o tempo reservado para descartar o áudio (critério 7);
 *   • sem `maxRetries: 0`, o SDK retenta 2× por conta própria (conferido no
 *     `requestWithRetries.js` instalado: `DEFAULT_MAX_RETRIES = 2`, em 408/429 e
 *     ≥500, honrando `Retry-After` até 60s) e MULTIPLICA pelas 3 tentativas do
 *     worker: até 9 chamadas pagas com UM débito de franquia.
 *
 * Os dois argumentos são OPCIONAIS no SDK. Medido: removê-los deixava web
 * (50 arquivos/526 casos) e core (44/578) VERDES, exit 0 nos dois — porque este
 * adapter não tinha teste nenhum. Meio conserto travado é o padrão que reprovou o
 * sprint 2, e esta era a metade solta.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ O QUE ESTE ARQUIVO AFIRMA, E O QUE ELE DELIBERADAMENTE NÃO AFIRMA
 *
 * `maxRetries: 0` é DECISÃO, com razão escrita no adapter — quem decide retentar
 * é a camada que conhece o orçamento de tempo do job e o custo por chamada, e o
 * SDK não conhece nenhum dos dois. O valor é afirmado: tirá-lo ou subi-lo reprova.
 *
 * `timeoutInSeconds` é decisão na EXISTÊNCIA e palpite no VALOR. Então se afirma
 * que o teto EXISTE e é um número finito e positivo, **nunca o valor**: travar o
 * número congelaria um provisório e faria a recalibração legítima reprovar o
 * teste. Quem medir de verdade muda o valor sem tocar aqui.
 *
 * ✅ E ISSO JÁ FOI EXERCIDO, no mesmo dia: o valor foi de 90 para 150 e voltou
 * para 90, por decisão do dono em 17/08/2026, **sem uma linha deste arquivo
 * mudar** — que era exatamente o ponto. A razão da volta está medida e escrita no
 * `ASR_TIMEOUT_SECONDS` do adapter, que é onde a decisão mora: com 150, uma falha
 * que queima o timeout inteiro fica sem retry (2 × 150 > 280 do orçamento do
 * worker), enquanto 90 mantém as três tentativas em qualquer falha.
 *
 * ⚠️ Segue sem medição de transcrição real — o valor é escolha informada, não
 * observação, e a consequência de errar para baixo é consulta longa FALHANDO
 * onde antes só demorava.
 */

const dublê = vi.hoisted(() => ({
  /** Toda chamada a `transcribeUrl`, com os DOIS argumentos. */
  chamadas: [] as { request: Record<string, unknown>; opcoes: Record<string, unknown> | undefined }[],
  /** Opções passadas ao construtor do cliente. */
  construtor: [] as unknown[],
}));

vi.mock("@deepgram/sdk", () => {
  class DeepgramError extends Error {}
  class DeepgramClient {
    constructor(options?: unknown) {
      dublê.construtor.push(options);
    }
    listen = {
      v1: {
        media: {
          transcribeUrl: async (
            request: Record<string, unknown>,
            opcoes?: Record<string, unknown>,
          ) => {
            dublê.chamadas.push({ request, opcoes });
            return {
              results: {
                channels: [{ alternatives: [{ transcript: "olá", confidence: 0.9 }] }],
              },
              metadata: { duration: 12.5 },
            };
          },
        },
      },
    };
  }
  return { DeepgramClient, DeepgramError };
});

const { ASR_SDK_RETRIES, DeepgramASRAdapter } = await import("./deepgram-asr");

const PEDIDO = { audioUrl: "https://exemplo.local/audio.webm", language: "pt-BR" };

/** As opções de REQUISIÇÃO — o segundo argumento, que é o assunto deste arquivo. */
async function opcoesDaChamada(adapter: { transcribe: typeof DeepgramASRAdapter.prototype.transcribe }) {
  await adapter.transcribe(PEDIDO);
  const ultima = dublê.chamadas.at(-1);
  return ultima?.opcoes;
}

beforeEach(() => {
  dublê.chamadas = [];
  dublê.construtor = [];
});

describe("DeepgramASRAdapter: a chamada nunca é sem teto", () => {
  /**
   * ☠️ A TRAVA DA M14. Remover o segundo argumento de `transcribeUrl` é a
   * refatoração silenciosa que reabre o F1 inteiro.
   */
  it("passa opções de requisição — o segundo argumento existe", async () => {
    const opcoes = await opcoesDaChamada(new DeepgramASRAdapter({ apiKey: "k" }));

    expect(opcoes, "chamada sem opções de requisição: sem teto de tempo e com o retry do SDK").toBeDefined();
  });

  /**
   * ⚠️ EXISTÊNCIA E SANIDADE DO TETO, NÃO O VALOR. `toBeGreaterThan(0)` e
   * `Number.isFinite` cobrem o que precisa ser verdade para sempre; o valor fica
   * livre para quem medir uma transcrição de 30-40 min de verdade. (Já foi a 150
   * e voltou a 90 sem tocar neste arquivo — ver o docblock no topo.)
   */
  it("o teto de tempo é um número finito e positivo (o VALOR fica livre)", async () => {
    const opcoes = await opcoesDaChamada(new DeepgramASRAdapter({ apiKey: "k" }));

    const timeout = opcoes?.timeoutInSeconds;
    expect(typeof timeout, "sem `timeoutInSeconds`: a requisição pode pendurar").toBe("number");
    expect(Number.isFinite(timeout as number)).toBe(true);
    expect(timeout as number).toBeGreaterThan(0);
  });

  /**
   * ☠️ AQUI O VALOR É AFIRMADO, porque não é palpite: é decisão. O retry do SDK
   * multiplica pelo do worker, e retry aninhado invisível é o multiplicador que
   * só aparece na fatura.
   */
  it("o retry do SDK está DESLIGADO — 3 tentativas do worker são 3 requisições", async () => {
    const opcoes = await opcoesDaChamada(new DeepgramASRAdapter({ apiKey: "k" }));

    expect(
      opcoes?.maxRetries,
      "o retry interno do SDK voltou: cada tentativa do worker vira até 3 chamadas pagas",
    ).toBe(0);
    // A constante e o comportamento não podem divergir.
    expect(ASR_SDK_RETRIES).toBe(0);
  });

  /**
   * ⚠️ O CONSTRUTOR SEM OPÇÕES É COMO O WORKER O INSTANCIA (`buildASR()` chama
   * `new DeepgramASRAdapter()`). Se os defaults não valessem aí, a trava acima
   * estaria provando um caminho que produção não usa.
   */
  it("sem opções no construtor, os defaults valem (é assim que o worker instancia)", async () => {
    const opcoes = await opcoesDaChamada(new DeepgramASRAdapter());

    expect(opcoes?.maxRetries).toBe(0);
    expect(opcoes?.timeoutInSeconds as number).toBeGreaterThan(0);
  });

  /**
   * ⚠️ E O VALOR É RECALIBRÁVEL. Este caso é o contraponto do anterior: prova que
   * medir de verdade e trocar o teto é um caminho aberto, sem editar teste.
   */
  it("o teto de tempo pode ser recalibrado por opção", async () => {
    const opcoes = await opcoesDaChamada(
      new DeepgramASRAdapter({ apiKey: "k", timeoutSeconds: 45 }),
    );

    expect(opcoes?.timeoutInSeconds).toBe(45);
    expect(opcoes?.maxRetries, "recalibrar o tempo não pode religar o retry").toBe(0);
  });

  /** ⚠️ E as opções de TRANSCRIÇÃO continuam no primeiro argumento, não no segundo. */
  it("url e modelo seguem no primeiro argumento", async () => {
    await new DeepgramASRAdapter({ apiKey: "k" }).transcribe(PEDIDO);

    const { request } = dublê.chamadas[0]!;
    expect(request.url).toBe(PEDIDO.audioUrl);
    expect(request.model).toBe("nova-3");
    expect(request.language).toBe("pt-BR");
  });
});
