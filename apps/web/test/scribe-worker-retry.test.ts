import { beforeEach, describe, expect, it, vi } from "vitest";
import { AI_QUOTA_DRAFT_FAILURE, DRAFT_FAILURE_BY_CLASS } from "@repo/contracts";
import { ASRError, InvalidTransitionError, LLMError } from "@repo/core";

/**
 * ✅ O WORKER TENTA DE NOVO ANTES DE DESISTIR (D79, opção 1 — critérios 5, 6 e 9
 * do sprint 3 da SPEC-PRE-PENTEST).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * O QUE MUDOU, E O QUE NÃO PODE MUDAR
 *
 * O áudio da consulta está na mão do worker e ainda não foi apagado. Uma falha
 * transitória do ASR custava a consulta inteira: `processDraft` lançava uma vez e
 * a sessão ia para FALHOU. Agora ele tenta três vezes.
 *
 * ⚠️ O QUE NÃO MUDA, e é o que este arquivo guarda junto:
 *
 * 1. **O débito é UM.** `consumeAiConsult` fica FORA do laço. A chave de
 *    idempotência é o `draftId`, mas depender dela para consertar um débito
 *    dentro do laço seria consertar do lado errado — e o custo real (ASR/LLM) é
 *    por chamada, não por débito. Retry sem esse cuidado é conta multiplicada com
 *    o fornecedor, que é o risco declarado deste sprint.
 * 2. **O teto existe e é um número.** Worker que tenta para sempre é pior que
 *    worker que desiste.
 * 3. **O áudio continua efêmero nos dois ramos** — isso é do
 *    `scribe-worker-audio.test.ts`, que NÃO foi tocado neste sprint. Este arquivo
 *    não duplica aquelas travas; ele existe para não deixar o retry passar por
 *    cima delas.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ AS MUTAÇÕES QUE CADA CASO REPROVA
 *
 * • tirar o laço (voltar a chamar `processDraft` uma vez) → o caso "falha na
 *   primeira, sucesso na segunda" vira FALHOU e reprova;
 * • mover `consumeAiConsult` para dentro do laço → a contagem de débitos vira 2 e
 *   reprova;
 * • trocar `attempt >= MAX_PIPELINE_ATTEMPTS` por um laço sem saída → o caso da
 *   falha permanente não termina;
 * • mudar o teto de 3 para 1 ou para 5 → a contagem exata de tentativas reprova;
 * • reportar o ÚLTIMO erro em vez do primeiro → o caso da mensagem reprova;
 * • tirar a marcação do rascunho na recusa por franquia → o caso do critério 9
 *   reprova (e a tela volta a oferecer "Tentar novamente" sem chance).
 */

const h = vi.hoisted(() => ({
  /** Recusa do débito, quando setada. */
  quota: { ok: true } as { ok: boolean; reason?: string; limit?: number },
  /** Quantas vezes `consumeAiConsult` foi chamado — a franquia é UMA. */
  debitos: 0,
  /** Erros a lançar, um por tentativa; `null` na posição = sucesso. */
  falhasPorTentativa: [] as (Error | null)[],
  /**
   * Parede que CADA tentativa consome, em ms. Só tem efeito com fake timers —
   * é como se sabota o orçamento de TEMPO sem esperar de verdade.
   */
  gastoDeParedePorTentativaMs: 0,
  tentativas: 0,
  falhaReportada: null as string | null,
  /** Chaves descartadas — o critério 7 sob o laço de retry. */
  apagados: [] as string[],
  sessoes: [] as Record<string, unknown>[],
  draftsAtualizados: [] as Record<string, unknown>[],
  auditoria: [] as { action: string; metadata: unknown }[],
}));

vi.mock("server-only", () => ({}));

vi.mock("@repo/db", () => ({
  withTenant: async (_t: string, fn: (tx: unknown) => Promise<unknown>) =>
    fn({
      consultationSession: {
        update: async (args: { data: Record<string, unknown> }) => {
          h.sessoes.push(args.data);
          return args.data;
        },
      },
      prontuarioDraft: {
        update: async (args: { data: Record<string, unknown> }) => {
          h.draftsAtualizados.push(args.data);
          return args.data;
        },
      },
      auditLog: {
        create: async (args: { data: { action: string; metadata: unknown } }) => {
          h.auditoria.push({ action: args.data.action, metadata: args.data.metadata });
          return args.data;
        },
      },
    }),
}));

vi.mock("@/lib/ai-quota", () => ({
  consumeAiConsult: async () => {
    h.debitos += 1;
    return h.quota;
  },
}));

vi.mock("@/lib/scribe-services", () => ({
  internalWorkerSecret: () => "segredo-de-dev",
  buildStorage: () => ({
    deleteObject: async (chave: string) => {
      h.apagados.push(chave);
    },
  }),
  buildScribeService: () => ({
    processDraft: async () => {
      const erro = h.falhasPorTentativa[h.tentativas] ?? null;
      h.tentativas += 1;
      // Consome parede ANTES de lançar: é dentro da tentativa que o tempo passa.
      if (h.gastoDeParedePorTentativaMs > 0) {
        vi.advanceTimersByTime(h.gastoDeParedePorTentativaMs);
      }
      if (erro) throw erro;
    },
    failDraft: async (_id: string, message: string) => {
      h.falhaReportada = message;
    },
  }),
}));

const { POST } = await import("@/app/api/worker/scribe/route");

const CHAVE = "audio/t1/consulta-abc.webm";

function pedido(over: Record<string, unknown> = {}) {
  return new Request("http://localhost:3000/api/worker/scribe", {
    method: "POST",
    headers: { "content-type": "application/json", "x-zyma-internal": "segredo-de-dev" },
    body: JSON.stringify({
      tenantId: "t1",
      sessionId: "s1",
      draftId: "d1",
      audioKey: CHAVE,
      ...over,
    }),
  }) as unknown as Parameters<typeof POST>[0];
}

beforeEach(() => {
  h.quota = { ok: true };
  h.debitos = 0;
  h.falhasPorTentativa = [];
  h.gastoDeParedePorTentativaMs = 0;
  h.tentativas = 0;
  h.falhaReportada = null;
  h.apagados = [];
  h.sessoes = [];
  h.draftsAtualizados = [];
  h.auditoria = [];
});

/* ── Critério 5: tenta de novo, e a franquia é debitada uma vez ─────────── */

describe("o worker tenta de novo antes de desistir", () => {
  /**
   * ☠️ O CASO DO CRITÉRIO 5. Sabotar o pipeline para falhar na PRIMEIRA chamada e
   * ter sucesso na segunda tem de produzir rascunho PRONTO — não FALHOU.
   */
  it("falha na primeira, sucesso na segunda: a sessão fica PRONTA", async () => {
    h.falhasPorTentativa = [new Error("Deepgram devolveu 502")];

    const r = await POST(pedido());

    expect(h.tentativas, "não tentou de novo").toBe(2);
    expect(h.sessoes.some((s) => s.state === "PRONTA")).toBe(true);
    expect(h.sessoes.some((s) => s.state === "FALHOU"), "desistiu na primeira").toBe(false);
    expect(h.falhaReportada, "marcou o rascunho como falho apesar do sucesso").toBeNull();
    expect(r.status).toBe(200);
  });

  /**
   * ⚠️ A METADE FÁCIL DE PERDER: o retry é do PROCESSAMENTO, não do débito. Duas
   * tentativas, UM débito — a franquia do cliente não paga pela instabilidade do
   * fornecedor.
   */
  it("duas tentativas, UM débito de franquia", async () => {
    h.falhasPorTentativa = [new Error("timeout")];

    await POST(pedido());

    expect(h.tentativas).toBe(2);
    expect(h.debitos, "a franquia foi debitada mais de uma vez pelo retry").toBe(1);
  });

  it("sucesso de primeira não gasta tentativa extra", async () => {
    await POST(pedido());

    expect(h.tentativas).toBe(1);
    expect(h.debitos).toBe(1);
    expect(h.sessoes.some((s) => s.state === "PRONTA")).toBe(true);
  });

  it("falha nas duas primeiras e acerta na terceira: ainda dá PRONTA", async () => {
    h.falhasPorTentativa = [new Error("502"), new Error("502")];

    await POST(pedido());

    expect(h.tentativas).toBe(3);
    expect(h.sessoes.some((s) => s.state === "PRONTA")).toBe(true);
    expect(h.debitos).toBe(1);
  });
});

/* ── Critério 6: o teto, e ele é um número ──────────────────────────────── */

describe("o retry tem teto declarado", () => {
  /**
   * ☠️ TRÊS, EXATAMENTE. A contagem é exata nos dois sentidos de propósito: um
   * teto menor perde o valor do retry, e um teto maior (ou ausente) multiplica o
   * custo de ASR/LLM sem multiplicar o débito da franquia — conta aberta com o
   * fornecedor, que é o risco declarado do sprint.
   */
  it("falha permanente termina em FALHOU depois de 3 tentativas, sem laço infinito", async () => {
    h.falhasPorTentativa = Array.from({ length: 20 }, () => new Error("LLM sem crédito"));

    const r = await POST(pedido());

    expect(h.tentativas, "o teto de tentativas mudou").toBe(3);
    expect(h.sessoes.some((s) => s.state === "FALHOU")).toBe(true);
    expect(h.sessoes.some((s) => s.state === "PRONTA")).toBe(false);
    // 200 para o QStash: a decisão do que fazer agora é do médico, na tela.
    expect(r.status).toBe(200);
  });

  /**
   * ⚠️ O ERRO QUE VAI PARA A TELA É O PRIMEIRO, não o da última tentativa. O
   * primeiro é o que diagnostica; o último costuma ser consequência do estado em
   * que a primeira falha deixou o rascunho. Sem isto, o médico lê a sequela em
   * vez da causa.
   *
   * ☠️ REESCRITO em 18/08/2026 pelo sprint 4 (B373), com a regra INTACTA.
   *
   * Antes, este teste provava a regra comparando o texto CRU do erro
   * (`"Deepgram fora do ar"`). Isso só funcionava porque o worker gravava
   * `error.message` em `ProntuarioDraft.errorMessage` — e era exatamente esse
   * caminho que trazia o corpo do erro do provedor (com o ditado ecoado dentro)
   * para um campo publicado no SSE e servido a quem não pode ler conteúdo.
   *
   * A regra do sprint 3 não mudou; mudou o que se compara. Agora o worker mapeia
   * a CLASSE do primeiro erro para uma constante nossa, e é a constante que se
   * assere. A distinção que o médico precisa (não transcreveu × não organizou)
   * continua de pé; o texto de origem externa saiu.
   */
  it("a mensagem mostrada ao médico é a da classe da PRIMEIRA falha", async () => {
    // Primeiro erro é de ASR; os derivados são de LLM. Se o worker passasse a
    // usar o ÚLTIMO, a asserção viraria a constante de `llm` e este teste morre.
    h.falhasPorTentativa = [
      new ASRError("Deepgram fora do ar"),
      new LLMError("erro derivado 2"),
      new LLMError("erro derivado 3"),
    ];

    await POST(pedido());

    expect(h.falhaReportada).toBe(DRAFT_FAILURE_BY_CLASS.asr);
    // E a trava do B373: nada do texto do erro original atravessa.
    expect(h.falhaReportada).not.toContain("Deepgram");
  });

  it("classe desconhecida não vira texto do erro — cai no balde honesto @spec:AC-4.3", async () => {
    // Erro sem `code` de domínio: o worker NÃO pode "aproveitar" a mensagem.
    // ⚠️ TRÊS erros, não um: com um só, a 2ª tentativa tem sucesso e o
    // `failDraft` nunca é chamado — o teste passaria por não exercitar nada.
    h.falhasPorTentativa = [
      new Error("Gemini HTTP 400: a paciente Maria Silva relatou"),
      new Error("derivado 2"),
      new Error("derivado 3"),
    ];

    await POST(pedido());

    expect(h.falhaReportada).toBe(DRAFT_FAILURE_BY_CLASS.desconhecida);
    expect(h.falhaReportada).not.toContain("Maria Silva");
  });

  /**
   * ⚠️ RETENTAR SÓ ONDE FAZ SENTIDO. `InvalidTransitionError` significa que o
   * rascunho JÁ avançou — a transcrição existe e a falha foi depois dela. A D79 é
   * explícita: "o buraco é só a falha DURANTE a transcrição". Insistir aí só
   * queima tentativa, porque a máquina de estados recusa a mesma transição de
   * novo; quem cuida desse caso é o `retryDraft`, acionado pelo médico.
   */
  it("erro de transição não é retentado — para na primeira", async () => {
    h.falhasPorTentativa = [new InvalidTransitionError("TRANSCREVENDO", "TRANSCREVENDO")];

    await POST(pedido());

    expect(h.tentativas, "insistiu numa transição que a máquina de estados recusa").toBe(1);
    expect(h.sessoes.some((s) => s.state === "FALHOU")).toBe(true);
  });
});

/* ── Critério 6, a outra metade: o teto de TEMPO ─────────────────────────── */

/**
 * ☠️ UM TETO QUE NÃO SEGURA TEMPO NÃO É TETO (F1 do `qa-tester`).
 *
 * `MAX_PIPELINE_ATTEMPTS` conta tentativas; o runtime conta segundos. O worker tem
 * `maxDuration = 300`, e uma tentativa que demora leva o job junto: com três
 * tentativas lentas o total passa de 300s, a invocação é **morta pelo runtime**, e
 * aí NADA do `catch`/`finally` roda — o áudio fica no S3, o rascunho fica GRAVANDO,
 * a sessão fica PROCESSANDO e a tela gira para sempre.
 *
 * ⚠️ Ou seja: o retry deste sprint podia desligar a garantia do critério 7 pelo
 * caminho do TEMPO, sem laço infinito nenhum. Antes do retry uma tentativa cabia
 * com folga; com três, não cabia.
 *
 * ⚠️ ESTES CASOS AFIRMAM O COMPORTAMENTO NOVO, não a ausência do defeito antigo.
 * A distinção importa: uma trava escrita como "não há deadline" ficaria verde no
 * código quebrado e VERMELHA no dia do conserto — sétima ocorrência dessa forma
 * nesta base, e foi por isso que o `qa-tester` deixou de escrevê-la.
 *
 * ☠️ MUTAÇÕES QUE REPROVAM: remover a checagem `gasto + espera + maiorTentativaMs
 * > PIPELINE_BUDGET_MS` (a 2ª tentativa começa e a contagem sobe), ou derivar o
 * orçamento sem reserva para o `finally` (`PIPELINE_BUDGET_MS = maxDuration *
 * 1000`), que deixa a 2ª tentativa caber por engano.
 */
describe("o orçamento de tempo do job", () => {
  /**
   * Cada tentativa gasta 150s. Uma segunda tentativa (150s) + a espera não caberia
   * nos 280s de orçamento (300s do `maxDuration` menos a reserva do `finally`),
   * então ela NÃO é iniciada — mesmo havendo tentativas de sobra no teto de 3.
   */
  it("tentativa que consome o orçamento não inicia a seguinte", async () => {
    vi.useFakeTimers();
    try {
      h.falhasPorTentativa = Array.from({ length: 5 }, () => new Error("Deepgram pendurado"));
      h.gastoDeParedePorTentativaMs = 150_000;

      await POST(pedido());

      expect(
        h.tentativas,
        "começou uma tentativa que não cabia no maxDuration — a invocação morreria no meio",
      ).toBe(1);
      expect(h.sessoes.some((s) => s.state === "FALHOU")).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  /**
   * ☠️ E O DESCARTE DO ÁUDIO AINDA ACONTECE. É o ponto inteiro da reserva do
   * `finally`: desistir cedo existe para que sobre tempo para apagar o áudio. Se o
   * deadline economizasse tempo e o áudio ficasse, o conserto não teria valor.
   */
  it("desistindo por tempo, o áudio é descartado do mesmo jeito", async () => {
    vi.useFakeTimers();
    try {
      h.falhasPorTentativa = Array.from({ length: 5 }, () => new Error("Deepgram pendurado"));
      h.gastoDeParedePorTentativaMs = 150_000;

      await POST(pedido());

      expect(h.apagados, "desistiu por tempo e deixou PHI no bucket").toContain(CHAVE);
      expect(h.draftsAtualizados.some((d) => d.audioKey === null)).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  /**
   * ☠️ A RESERVA DO `finally` CONTA, e este caso existe porque sem ele ela não era
   * observável — medido: a mutação `PIPELINE_BUDGET_MS = maxDuration * 1000` (sem
   * reserva) passava VERDE pelos dois casos acima, porque 150s × 2 estoura os dois
   * orçamentos igual.
   *
   * 145s é o recorte que separa os dois: duas tentativas somam 290,5s com a espera
   * — cabem nos 300s do `maxDuration` cru e NÃO cabem nos 280s reais. E o cenário é
   * verdadeiro, não aritmética de laboratório: aceitar a segunda tentativa deixaria
   * ~10s para apagar um objeto no S3 e fazer três escritas no banco, e o custo de
   * errar isso é a invocação morta com áudio clínico no bucket.
   */
  it("a reserva do finally conta: 2 tentativas que caberiam em 300s não cabem em 280s", async () => {
    vi.useFakeTimers();
    try {
      h.falhasPorTentativa = Array.from({ length: 5 }, () => new Error("Deepgram lento"));
      h.gastoDeParedePorTentativaMs = 145_000;

      await POST(pedido());

      expect(
        h.tentativas,
        "o orçamento não reservou tempo para o descarte do áudio",
      ).toBe(1);
      expect(h.apagados).toContain(CHAVE);
    } finally {
      vi.useRealTimers();
    }
  });

  /**
   * ⚠️ O CONTRAPONTO, para o deadline não virar um teto de 1 tentativa disfarçado:
   * tentativas curtas (2s) cabem, e as três acontecem. Sem este caso, um deadline
   * calibrado errado (ou um `>` que devia ser `>=`) passaria como "conserto".
   */
  it("tentativas curtas cabem no orçamento: as 3 acontecem", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      h.falhasPorTentativa = Array.from({ length: 5 }, () => new Error("502 transitório"));
      h.gastoDeParedePorTentativaMs = 2_000;

      await POST(pedido());

      expect(h.tentativas, "o deadline desistiu de tentativas que cabiam").toBe(3);
      expect(h.apagados).toContain(CHAVE);
    } finally {
      vi.useRealTimers();
    }
  });
});

/* ── Critério 9: a recusa por franquia se identifica ────────────────────── */

describe("recusa por franquia deixa rastro que a tela entende", () => {
  /**
   * ☠️ SEM ISTO A TELA MENTE. A sessão ia para FALHOU e o RASCUNHO ficava em
   * GRAVANDO para sempre, sem mensagem — então a tela de falha não tinha como
   * distinguir "o Deepgram caiu" (pode dar certo na próxima) de "a franquia
   * acabou" (não dá até virar o mês), e oferecia "Tentar novamente" nos dois.
   *
   * A mensagem é a CONSTANTE compartilhada com o stream SSE e com a tela: quem
   * edita o texto edita as duas pontas, porque só existe um texto.
   */
  it("o rascunho vai a FALHOU com a mensagem que o stream reconhece", async () => {
    h.quota = { ok: false, reason: "exhausted", limit: 50 };

    await POST(pedido());

    const marcado = h.draftsAtualizados.find((d) => d.state === "FALHOU");
    expect(marcado, "o rascunho ficou pendurado em GRAVANDO").toBeDefined();
    expect(marcado?.errorMessage).toBe(AI_QUOTA_DRAFT_FAILURE);
    // O pipeline não roda: a recusa é ANTES do custo.
    expect(h.tentativas).toBe(0);
  });

  /**
   * ⚠️ PONTEIRO MORTO. O áudio é apagado do bucket neste ramo (trava do
   * `scribe-worker-audio.test.ts`), mas o `audioKey` do rascunho continuava
   * apontando para o objeto que acabou de ser removido — o que faz a próxima
   * pessoa acreditar que o áudio existe e tentar buscá-lo.
   */
  it("e perde a referência ao áudio, como no ramo de sucesso", async () => {
    h.quota = { ok: false, reason: "exhausted", limit: 50 };

    await POST(pedido());

    expect(h.draftsAtualizados.some((d) => d.audioKey === null)).toBe(true);
  });
});
