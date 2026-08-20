import { afterEach, describe, expect, it, vi } from "vitest";
import {
  mesNoFusoDoNegocio,
  type NovoConsumoDeIa,
  type PrecoDeModelo,
  type ProntuarioDraft,
  type RecordAuditInput,
} from "@repo/contracts";
import { GeminiLLMAdapter } from "../adapters/gemini-llm";
import type { AiCallContext, UsageSinkPort } from "../ports/usage-sink";
import type { ASRPort } from "../ports/asr";
import type { AuditRepository, ProntuarioRepository } from "./repository";
import { ProntuarioService } from "./service";
import { processJob } from "./process-job";

/**
 * ✅ O CONSUMO DE IA DO SCRIBE VIRA LINHA (SPEC-ASSISTENTE-IA, feature 2.3 —
 * D110).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * POR QUE O ADAPTER DE VERDADE ESTÁ NO CIRCUITO
 *
 * A medição acontece DENTRO do adapter — é ele que vê `usageMetadata`. Um teste
 * com `LLMPort` dublê provaria que o dublê grava, que é a coisa que não interessa
 * saber. Aqui o `GeminiLLMAdapter` é o de produção e o único dublê é o `fetch`:
 * o mesmo corpo que o Google devolveria entra pelo mesmo caminho.
 *
 * O resto do circuito também é real — `ProntuarioService`, máquina de estados e
 * `processJob`. O que é fake são as bordas: repositório (um Map), trilha (uma
 * lista) e ASR.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ AS MUTAÇÕES QUE ESTE ARQUIVO REPROVA
 *
 * • não passar o contexto ao adapter → o `refId` some e o AC-2.3.1 reprova;
 * • gravar antes de conferir a contagem → o caso "resposta sem `usageMetadata`"
 *   passa a produzir uma linha de 0 token, e reprova;
 * • gravar mesmo quando o provedor falha → o caso do HTTP 500 reprova;
 * • deduplicar por rascunho ("já existe linha deste draft") → o caso do
 *   reprocessamento reprova, que é a trava do AC-2.3.2;
 * • deixar a falha do sink subir → o caso da sabotagem reprova e o rascunho não
 *   chega a AGUARDANDO_REVISAO;
 * • somar os tokens de cache no `inputTokens` → a conta de custo conferida à mão
 *   reprova.
 */

const DRAFT_ID = "draft-1";
const TENANT = "tenant-1";
const MODELO = "gemini-2.0-flash";

/**
 * Preço de mesa, com números redondos para a conta ser conferível a olho.
 * `effectiveFrom` bem no passado: o que está sob teste aqui é o retrofit, não a
 * escolha de vigência (essa é da feature 2.2 e tem teste próprio).
 */
const PRECO: PrecoDeModelo = {
  id: "price-1",
  provider: "gemini",
  model: MODELO,
  inputMicrosPerMTok: 1_500_000,
  outputMicrosPerMTok: 6_000_000,
  cacheWriteMicrosPerMTok: 0,
  cacheReadMicrosPerMTok: 375_000,
  effectiveFrom: new Date("2026-01-01T00:00:00Z"),
};

function novoRascunho(over: Partial<ProntuarioDraft> = {}): ProntuarioDraft {
  return {
    id: DRAFT_ID,
    tenantId: TENANT,
    appointmentId: "appt-1",
    state: "TRANSCREVENDO",
    transcript: "Paciente relata dor de cabeça há três dias.",
    audioKey: null,
    structured: null,
    createdAt: new Date("2026-08-20T10:00:00Z"),
    updatedAt: new Date("2026-08-20T10:00:00Z"),
    ...over,
  };
}

function repoEmMemoria(inicial: ProntuarioDraft): ProntuarioRepository {
  const linhas = new Map<string, ProntuarioDraft>([[inicial.id, { ...inicial }]]);
  return {
    async createDraft() {
      throw new Error("não usado nesta bancada");
    },
    async getDraft(id) {
      const linha = linhas.get(id);
      return linha ? { ...linha } : null;
    },
    async getDraftByAppointment() {
      return null;
    },
    async updateDraft(id, data) {
      const atual = linhas.get(id);
      if (!atual) throw new Error(`rascunho inexistente: ${id}`);
      const proximo = { ...atual, ...data, updatedAt: new Date() } as ProntuarioDraft;
      linhas.set(id, proximo);
      return { ...proximo };
    },
    async createEntry() {
      throw new Error("não usado nesta bancada");
    },
  };
}

const trilha = (registros: RecordAuditInput[]): AuditRepository => ({
  async record(input) {
    registros.push(input);
  },
});

const asrQueNaoEChamado: ASRPort = {
  async transcribe() {
    throw new Error("o rascunho já tem transcript — o ASR não devia ser chamado");
  },
};

/** Sink de bancada: guarda as linhas e sabe recusar (sabotagem do AC-2.2.4). */
function sinkColetor(): UsageSinkPort & { linhas: NovoConsumoDeIa[]; falha: Error | null } {
  const estado = {
    linhas: [] as NovoConsumoDeIa[],
    falha: null as Error | null,
    async record(consumo: NovoConsumoDeIa) {
      if (estado.falha) throw estado.falha;
      estado.linhas.push(consumo);
    },
  };
  return estado;
}

interface Bancada {
  service: ProntuarioService;
  sink: ReturnType<typeof sinkColetor>;
  repo: ProntuarioRepository;
  precosPedidos: { provider: string; model: string }[];
}

/**
 * Monta o circuito. `precos` devolve a lista de mesa e REGISTRA o que foi pedido
 * — é assim que se prova que o filtro por `provider`+`model` desceu até a
 * consulta, em vez de a tabela inteira ser varrida a cada chamada.
 */
function bancada(opcoes: { precos?: PrecoDeModelo[]; draft?: ProntuarioDraft } = {}): Bancada {
  const sink = sinkColetor();
  const precosPedidos: { provider: string; model: string }[] = [];
  const contexto: AiCallContext = {
    kind: "scribe",
    tenantId: TENANT,
    refId: DRAFT_ID,
    sink,
    async precos(provider, model) {
      precosPedidos.push({ provider, model });
      return opcoes.precos ?? [PRECO];
    },
  };
  const repo = repoEmMemoria(opcoes.draft ?? novoRascunho());
  const service = new ProntuarioService({
    repo,
    audit: trilha([]),
    asr: asrQueNaoEChamado,
    llm: new GeminiLLMAdapter({ apiKeys: ["k1"], model: MODELO, usage: contexto }),
  });
  return { service, sink, repo, precosPedidos };
}

/**
 * `fetch` no lugar do Google. `usageMetadata` é o que interessa: `undefined`
 * reproduz a resposta que volta 200 sem dizer quanto custou.
 */
function stubGemini(
  usageMetadata: Record<string, number> | undefined,
  opcoes: { status?: number } = {},
): ReturnType<typeof vi.fn> {
  const espiao = vi.fn(async () => ({
    ok: (opcoes.status ?? 200) < 400,
    status: opcoes.status ?? 200,
    json: async () => ({
      candidates: [{ content: { parts: [{ text: '{"queixaPrincipal":"dor de cabeça"}' }] } }],
      ...(usageMetadata ? { usageMetadata } : {}),
    }),
  }));
  vi.stubGlobal("fetch", espiao);
  return espiao;
}

/** A contagem que o Gemini devolve numa estruturação de consulta típica. */
const USO_TIPICO = { promptTokenCount: 1_000, candidatesTokenCount: 200, totalTokenCount: 1_200 };

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("feature 2.3 — o scribe passa a reportar o consumo", () => {
  it("@spec:AC-2.3.1 depois do processJob existe UMA linha, com kind=scribe e refId=draftId", async () => {
    stubGemini(USO_TIPICO);
    const { service, sink, repo, precosPedidos } = bancada();

    const resultado = await processJob({ draftId: DRAFT_ID, tenantId: TENANT }, { repo, service });

    expect(resultado.state).toBe("AGUARDANDO_REVISAO");
    expect(sink.linhas).toHaveLength(1);
    const linha = sink.linhas[0]!;
    expect(linha.kind).toBe("scribe");
    expect(linha.refId).toBe(DRAFT_ID);
    expect(linha.tenantId).toBe(TENANT);
    expect(linha.provider).toBe("gemini");
    expect(linha.model).toBe(MODELO);
    expect(linha.inputTokens).toBe(1_000);
    expect(linha.outputTokens).toBe(200);
    /*
     * A conta, à mão: 1.000 × 1.500.000 + 200 × 6.000.000 = 2.7×10⁹ micros por
     * milhão de tokens; dividido por 1.000.000 dá 2.700 micros — R$ 0,0027 pela
     * estruturação de uma consulta.
     */
    expect(linha.costMicros).toBe(2_700);
    expect(linha.priceRuleId).toBe("price-1");
    expect(linha.period).toBe(mesNoFusoDoNegocio(new Date()));
    // O filtro desceu até a consulta de preço — não é a tabela inteira.
    expect(precosPedidos).toEqual([{ provider: "gemini", model: MODELO }]);
  });

  it("@spec:AC-2.3.2 reprocessar gera uma SEGUNDA linha, com o mesmo refId", async () => {
    stubGemini(USO_TIPICO);
    const { service, repo, sink } = bancada();

    await processJob({ draftId: DRAFT_ID, tenantId: TENANT }, { repo, service });
    /*
     * O caminho real do reprocessamento: o médico aperta "tentar de novo", o
     * rascunho volta de FALHOU com o transcript preservado e `retryDraft`
     * re-estrutura. É uma SEGUNDA chamada ao provedor, com fatura própria.
     *
     * ⚠️ A franquia NÃO conta de novo — ela é idempotente por rascunho. As duas
     * medem coisas diferentes, e o lado a lado com a franquia está em
     * `apps/web/test/ai-usage-franquia-lado-a-lado.test.ts`.
     */
    await repo.updateDraft(DRAFT_ID, { state: "FALHOU" });
    await service.retryDraft(DRAFT_ID);

    expect(sink.linhas).toHaveLength(2);
    expect(sink.linhas.map((l) => l.refId)).toEqual([DRAFT_ID, DRAFT_ID]);
    expect(sink.linhas.map((l) => l.costMicros)).toEqual([2_700, 2_700]);
  });

  it("@spec:AC-2.3.3 adapter SEM contexto: nada é gravado e o log de sempre continua", async () => {
    stubGemini(USO_TIPICO);
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    const sink = sinkColetor();

    const resultado = await new GeminiLLMAdapter({ apiKeys: ["k1"], model: MODELO }).structure({
      kind: "texto",
      transcript: "t",
    });

    expect(resultado.queixaPrincipal).toBe("dor de cabeça");
    expect(sink.linhas).toHaveLength(0);
    expect(info).toHaveBeenCalledWith(
      `[llm:usage] provider=gemini model=${MODELO} kind=texto tokens=1200`,
    );
  });

  it("@spec:AC-2.3.3 o log estruturado sai IGUAL com contexto — medir acrescentou destino, não trocou", async () => {
    stubGemini(USO_TIPICO);
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    const { service, repo } = bancada();

    await processJob({ draftId: DRAFT_ID, tenantId: TENANT }, { repo, service });

    expect(info).toHaveBeenCalledWith(
      `[llm:usage] provider=gemini model=${MODELO} kind=texto tokens=1200`,
    );
  });

  it("@spec:AC-2.3.1 chamada que FALHA antes da contagem não grava nada", async () => {
    stubGemini(undefined, { status: 500 });
    const { service, repo, sink } = bancada();

    await expect(processJob({ draftId: DRAFT_ID, tenantId: TENANT }, { repo, service })).rejects.toThrow();

    // Linha de consumo sem consumo suja a soma — é pior que a ausência.
    expect(sink.linhas).toHaveLength(0);
  });

  it("@spec:AC-2.3.1 resposta 200 SEM usageMetadata também não grava", async () => {
    stubGemini(undefined);
    const { service, repo, sink } = bancada();

    await processJob({ draftId: DRAFT_ID, tenantId: TENANT }, { repo, service });

    expect(sink.linhas).toHaveLength(0);
  });

  /*
   * O irmão do caso acima, e o que ele NÃO cobre. `usageMetadata` ausente some
   * do JSON e `medidaDoGemini` devolve `null`; `usageMetadata: {}` chega como
   * objeto NÃO-NULO com os quatro campos `undefined`, passa por esse `null` e
   * vai parar em `temContagem` — que é o último obstáculo entre uma resposta
   * sem contagem e uma linha de 0 token no meio da soma do mês.
   *
   * ⚠️ Este teste existe porque a mutação `temContagem → return true`
   * SOBREVIVEU à suíte inteira (achado F2 do gate testar-sistema:features do
   * sprint 2). O caso de cima parecia cobrir a guarda e cobria um nível acima
   * dela. Se você mexer em `temContagem`, é este teste que tem que morrer.
   */
  it("@spec:AC-2.3.1 resposta 200 com usageMetadata PRESENTE e VAZIA não grava", async () => {
    stubGemini({});
    const { service, repo, sink } = bancada();

    await processJob({ draftId: DRAFT_ID, tenantId: TENANT }, { repo, service });

    expect(sink.linhas).toHaveLength(0);
  });

  it("@spec:AC-2.3.1 sem preço cadastrado: grava a linha com custo 0 e priceRuleId nulo", async () => {
    stubGemini(USO_TIPICO);
    const { service, repo, sink } = bancada({ precos: [] });

    await processJob({ draftId: DRAFT_ID, tenantId: TENANT }, { repo, service });

    expect(sink.linhas).toHaveLength(1);
    expect(sink.linhas[0]?.costMicros).toBe(0);
    expect(sink.linhas[0]?.priceRuleId).toBeNull();
    // Os TOKENS continuam lá: perder a medição por falta de preço seria trocar o
    // dado pelo derivado (AC-2.2.3).
    expect(sink.linhas[0]?.inputTokens).toBe(1_000);
  });

  it("@spec:AC-2.3.3 sink que recusa a gravação NÃO derruba a consulta já processada", async () => {
    stubGemini(USO_TIPICO);
    const { service, repo, sink } = bancada();
    sink.falha = new Error("banco fora do ar");

    const resultado = await processJob({ draftId: DRAFT_ID, tenantId: TENANT }, { repo, service });

    expect(resultado.state).toBe("AGUARDANDO_REVISAO");
    expect((await repo.getDraft(DRAFT_ID))?.structured).not.toBeNull();
  });

  it("@spec:AC-2.3.1 tokens de cache entram em coluna própria, não somados na entrada", async () => {
    /*
     * `promptTokenCount` do Gemini INCLUI a parte servida do cache. Somar os dois
     * cobraria o token cacheado ao preço de entrada cheia — 4× o preço real
     * nestes números, e um erro que ninguém encontra depois porque o total
     * continua plausível.
     */
    stubGemini({
      promptTokenCount: 1_000,
      cachedContentTokenCount: 800,
      candidatesTokenCount: 200,
      totalTokenCount: 1_200,
    });
    const { service, repo, sink } = bancada();

    await processJob({ draftId: DRAFT_ID, tenantId: TENANT }, { repo, service });

    const linha = sink.linhas[0]!;
    expect(linha.inputTokens).toBe(200);
    expect(linha.cacheReadTokens).toBe(800);
    // 200×1.500.000 + 200×6.000.000 + 800×375.000 = 1,8×10⁹ ⇒ 1.800 micros.
    expect(linha.costMicros).toBe(1_800);
  });
});
