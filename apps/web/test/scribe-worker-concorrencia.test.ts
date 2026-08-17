import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ProntuarioService } from "@repo/core";
import { AI_USAGE_KIND } from "@repo/contracts";
import { SCRIBE_LEASE_KIND } from "@/lib/scribe-lease";
import {
  ASRSabotavel,
  LedgerAiUsageEmMemoria,
  LLMSabotavel,
  RepositorioEmMemoria,
  StorageSabotavel,
  TrilhaEmMemoria,
} from "./support/scribe-em-memoria";

/**
 * ☠️ DUAS ENTREGAS DO MESMO JOB **AO MESMO TEMPO** — o lease do worker (F3/B357).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * O DEFEITO, MEDIDO ANTES DO CONSERTO
 *
 * `débitos: 1, asr: 2, llm: 2`. A franquia do CLIENTE estava protegida (débito
 * idempotente por `draftId`); o FORNECEDOR não — duas transcrições e duas
 * estruturações pagas por uma consulta só. Não aparece em tela nenhuma, só na
 * fatura, e o retry do sprint 3 triplica a janela em que as duas se cruzam.
 *
 * ⚠️ ISTO NÃO É O F2 (`scribe-worker-reentrega.test.ts`). Lá a reentrega chega
 * DEPOIS de a primeira terminar, e o estado do rascunho denuncia a duplicata.
 * Aqui é DURANTE: quando a segunda entrega chega, o rascunho ainda está em
 * GRAVANDO — `assertTransition(GRAVANDO → TRANSCREVENDO)` passa e o ASR é chamado
 * de novo. Nenhum estado denuncia nada; só a fatura.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * A BANCADA
 *
 * O `ProntuarioService` é o de produção (máquina de estados real) e o
 * **`lib/scribe-lease.ts` é o de produção também** — o que é dublado é a TABELA
 * (`LedgerAiUsageEmMemoria`, com unique e um `now()` que a bancada controla).
 *
 * ⚠️ Dublar `acquireScribeLease` deixaria verde a mutação que mais importa: mover
 * a condição do SQL para JavaScript. Ela só aparece com o código real do lease no
 * circuito, e a mutação foi RODADA (ver abaixo).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ AS MUTAÇÕES QUE ESTE ARQUIVO REPROVA (rodadas, com saída no relatório)
 *
 * • remover a tomada do lease no worker → "em paralelo, o fornecedor é chamado
 *   UMA vez" reprova com asr 2 / llm 2 (o defeito original de volta);
 * • ☠️ deixar o PERDEDOR cair no `try/finally` (trocar o `return` por um
 *   `console.warn`) → "o perdedor não toca em nada" reprova: ele apaga do bucket
 *   o áudio que o vencedor ainda está transcrevendo. É a mutação mais importante
 *   do arquivo, porque troca um defeito de DINHEIRO por um de CONSULTA PERDIDA;
 * • ☠️ o perdedor devolver **200** em vez de 409 → três casos reprovam
 *   (`expected [ 200, 200 ] to deeply equal [ 200, 409 ]`). 200 significa
 *   "tratado" e ENCERRA a mensagem no QStash — mas o perdedor não tratou nada. Se
 *   o vencedor for abatido pelo runtime aos 300s sem liberar o lease, a reentrega
 *   que chegar dentro dos 360s do TTL levaria 200 e o rascunho ficaria encalhado,
 *   com a tela girando. É a janela de ~60s nomeada no docblock do worker;
 * • encurtar o TTL para menos que o `maxDuration` (300s) → "lease de worker que
 *   ainda pode estar vivo continua barrando" reprova, porque a segunda entrega
 *   rouba o lease de quem está no meio de um pipeline lento e legítimo;
 * • trocar o `INSERT ... ON CONFLICT ... WHERE` por ler-e-depois-escrever em
 *   JavaScript → "em paralelo" reprova: os dois leem "sem lease" antes de
 *   qualquer um escrever;
 * • nunca liberar o lease no `finally` → "uma entrega legítima posterior não fica
 *   barrada" reprova (a reentrega tardia viraria `concurrent_delivery` em vez de
 *   `duplicate_delivery`);
 * • tomar o lease ANTES do débito → "recusa por franquia não toma lease" reprova.
 */

const h = vi.hoisted(() => ({
  /** Recusa do débito, quando setada. */
  quota: { ok: true, reason: "consumed" } as {
    ok: boolean;
    reason?: string;
    limit?: number;
  },
  /** Emula o unique `(tenantId, kind, refId)` do débito de franquia. */
  ledgerFranquia: new Set<string>(),
  debitadas: 0,
  sessoes: [] as Record<string, unknown>[],
  auditoria: [] as string[],
  repo: null as unknown as RepositorioEmMemoria,
  trilha: null as unknown as TrilhaEmMemoria,
  asr: null as unknown as ASRSabotavel,
  llm: null as unknown as LLMSabotavel,
  storage: null as unknown as StorageSabotavel,
  /** A tabela `AiUsageEvent` — onde o lease de verdade mora. */
  ledger: null as unknown as LedgerAiUsageEmMemoria,
}));

vi.mock("server-only", () => ({}));

vi.mock("@repo/db", () => ({
  withTenant: async (_t: string, fn: (tx: unknown) => Promise<unknown>) =>
    fn({
      // A fatia `aiUsageEvent` + `$queryRaw`, que é por onde o lease REAL passa.
      ...h.ledger.tx(),
      consultationSession: {
        update: async (args: { data: Record<string, unknown> }) => {
          h.sessoes.push(args.data);
          return args.data;
        },
      },
      prontuarioDraft: {
        update: async (args: { data: Record<string, unknown> }) => {
          await h.repo.updateDraft("d1", args.data);
          return args.data;
        },
      },
      auditLog: {
        create: async (args: { data: { action: string } }) => {
          h.auditoria.push(args.data.action);
          return args.data;
        },
      },
    }),
}));

/* Mesmo dublê do `scribe-worker-reentrega.test.ts`: o worker lê o ESTADO do
   rascunho pelo ponto único de acesso clínico (invariante 3 do AGENTS.md). */
vi.mock("@/lib/clinical-access", () => ({
  CLINICAL_ACCESS_METADATA_ONLY: { canReadContent: false },
  readDraft: async (_db: unknown, _access: unknown, id: string) => {
    const draft = h.repo.rascunhos.get(id);
    return draft
      ? { id: draft.id, state: draft.state, errorMessage: draft.errorMessage ?? null }
      : null;
  },
}));

vi.mock("@/lib/ai-quota", () => ({
  consumeAiConsult: async (tenantId: string, refId: string) => {
    if (!h.quota.ok) return h.quota;
    const chave = `${tenantId}|${AI_USAGE_KIND}|${refId}`;
    if (h.ledgerFranquia.has(chave)) {
      return { ok: true, reason: "already_counted", used: h.debitadas };
    }
    h.ledgerFranquia.add(chave);
    h.debitadas += 1;
    return { ok: true, reason: "consumed", used: h.debitadas };
  },
}));

vi.mock("@/lib/scribe-services", () => ({
  internalWorkerSecret: () => "segredo-de-dev",
  buildStorage: () => h.storage,
  buildScribeService: () =>
    new ProntuarioService({
      repo: h.repo,
      audit: h.trilha,
      asr: h.asr,
      llm: h.llm,
      storage: h.storage as never,
    }),
}));

const { POST } = await import("@/app/api/worker/scribe/route");

const CHAVE = "tmp-audio/t1/s1/1786000000000.webm";
/** O `maxDuration` do worker, em ms — é dele que o TTL do lease tem de fechar. */
const MAX_DURATION_MS = 300_000;

/** Uma entrega do MESMO job — corpo idêntico, como o QStash reenvia. */
function entrega() {
  return new Request("http://localhost:3000/api/worker/scribe", {
    method: "POST",
    headers: { "content-type": "application/json", "x-zyma-internal": "segredo-de-dev" },
    body: JSON.stringify({
      tenantId: "t1",
      sessionId: "s1",
      draftId: "d1",
      audioKey: CHAVE,
    }),
  }) as unknown as Parameters<typeof POST>[0];
}

/**
 * Deixa o event loop girar até a condição valer. Tudo nesta bancada é microtask
 * (não há timer no caminho feliz), então ceder o tick basta.
 *
 * ⚠️ Estoura com erro em vez de seguir: condição que não chega significa bancada
 * quebrada, e continuar mediria outra coisa em silêncio.
 */
async function ate(condicao: () => boolean, ticks = 500): Promise<void> {
  for (let i = 0; i < ticks && !condicao(); i++) await Promise.resolve();
  if (!condicao()) throw new Error("a bancada não alcançou a condição esperada");
}

beforeEach(() => {
  h.quota = { ok: true, reason: "consumed" };
  h.ledgerFranquia = new Set();
  h.debitadas = 0;
  h.sessoes = [];
  h.auditoria = [];
  h.repo = new RepositorioEmMemoria();
  h.trilha = new TrilhaEmMemoria();
  h.asr = new ASRSabotavel();
  h.llm = new LLMSabotavel();
  h.storage = new StorageSabotavel();
  h.ledger = new LedgerAiUsageEmMemoria();
});

/**
 * ⚠️ SENTINELA DE BANCADA. O fake de `AiUsageEvent` LANÇA quando não reconhece a
 * instrução — e o lease degrada para "seguir sem lease" em erro, de propósito.
 * Sem esta conferência, mudar o SQL do lease faria a suíte inteira ficar verde
 * medindo o comportamento SEM lease. Verde falso é a direção perigosa.
 */
afterEach(() => {
  expect(
    h.ledger.instrucoesDesconhecidas,
    "a bancada não reconheceu o SQL do lease — os números acima não valem",
  ).toEqual([]);
});

/* ── 1. As duas entregas ao mesmo tempo ─────────────────────────────────── */

describe("duas entregas do mesmo job em PARALELO", () => {
  /**
   * ☠️ O CASO QUE MEDE A CONTA DO FORNECEDOR. Antes do lease: asr 2, llm 2, com um
   * débito só. Depois: 1 e 1 — e o vencedor termina o trabalho.
   */
  it("o fornecedor é chamado UMA vez, e o vencedor termina o rascunho", async () => {
    const [a, b] = await Promise.all([POST(entrega()), POST(entrega())]);

    expect(h.asr.chamadas, "transcreveu duas vezes — a clínica pagou dois ASR").toBe(1);
    expect(h.llm.chamadas, "estruturou duas vezes — segunda cobrança de LLM").toBe(1);
    expect(h.debitadas, "a entrega concorrente debitou a franquia outra vez").toBe(1);
    expect(h.repo.estado(), "o vencedor não levou o rascunho até o fim").toBe(
      "AGUARDANDO_REVISAO",
    );
    expect(h.repo.transcript()).toBeTruthy();

    /*
     * ☠️ UMA 200 E UMA 409, NUNCA DUAS 200. O vencedor tratou o job (200); o
     * perdedor não tratou NADA, e dizer 200 encerraria a mensagem no QStash —
     * mentira que encalha o rascunho se o vencedor morrer em seguida.
     *
     * A comparação é ordenada em vez de posicional de propósito: o que o critério
     * exige é "uma de cada", não "a primeira do `Promise.all` ganha" — quem ganha
     * a corrida é detalhe de agendamento, e travá-lo seria trava frágil.
     */
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    expect(
      h.auditoria,
      "a entrega concorrente sumiu em silêncio — ninguém saberá que o QStash duplicou",
    ).toContain("scribe.concurrent_delivery");
  });

  /**
   * ⚠️ O ÁUDIO É APAGADO UMA VEZ SÓ, e a contagem é a prova de que só um dos dois
   * passou pelo `finally`. Duas passagens seriam duas chamadas ao S3 — a segunda
   * delas, no meio da transcrição do vencedor.
   */
  it("só uma das duas entregas descarta o áudio", async () => {
    await Promise.all([POST(entrega()), POST(entrega())]);

    expect(h.storage.apagados).toEqual([CHAVE]);
    expect(h.repo.rascunhos.get("d1")?.audioKey).toBeNull();
    expect(h.sessoes.map((s) => s.state), "a entrega concorrente mexeu na sessão").toEqual([
      "PRONTA",
    ]);
  });
});

/* ── 2. O perdedor não toca em NADA ─────────────────────────────────────── */

describe("a entrega que perde o lease", () => {
  /**
   * ☠️ A TRAVA MAIS IMPORTANTE DO ARQUIVO — e a que separa "conserto" de
   * "conserto que estraga tudo".
   *
   * O `finally` do worker APAGA O ÁUDIO NO S3. Se o perdedor cair nele, apaga o
   * áudio que o vencedor ainda está transcrevendo: trocaríamos custo dobrado
   * (dinheiro, recuperável) por consulta perdida (o encontro do paciente, que não
   * volta). Por isso a tomada do lease fica ACIMA do `try` e o perdedor retorna
   * dali mesmo.
   *
   * A afirmação é feita com o vencedor CONGELADO dentro da transcrição — não
   * depois que tudo acabou. É a única hora em que "não tocou em nada" é
   * observável: o rascunho ainda está em GRAVANDO, com `audioKey` apontando para
   * o objeto, e é isso que o perdedor teria destruído.
   */
  it("não apaga o áudio, não mexe em sessão nem em rascunho, e devolve 409", async () => {
    let liberar: () => void = () => {};
    const barreira = new Promise<void>((r) => {
      liberar = r;
    });
    // Congela a PRIMEIRA transcrição dentro do ASR; a segunda entrega roda
    // inteira enquanto a primeira está em voo.
    h.asr.aoTranscrever = () => {
      h.asr.aoTranscrever = null;
      return barreira;
    };

    const emVoo = POST(entrega());
    await ate(() => h.asr.chamadas === 1);

    const perdedor = await POST(entrega());

    expect(h.storage.apagados, "o perdedor apagou o áudio que o vencedor está usando").toEqual(
      [],
    );
    expect(h.repo.estado(), "o perdedor mexeu no estado do rascunho").toBe("GRAVANDO");
    expect(h.repo.rascunhos.get("d1")?.audioKey, "o perdedor zerou o ponteiro do áudio").toBe(
      CHAVE,
    );
    expect(h.repo.escritas, "o perdedor escreveu no rascunho").toEqual([]);
    expect(h.sessoes, "o perdedor mexeu no estado da sessão").toEqual([]);
    expect(h.trilha.acoes(), "o perdedor marcou o rascunho como falho").not.toContain(
      "draft.failed",
    );
    /*
     * ☠️ AS DUAS COISAS JUNTAS, E É POR ISSO QUE ELAS MORAM NO MESMO CASO: o
     * perdedor pede reentrega (409) **e** não toca em nada. Um 409 que apagasse o
     * áudio seria PIOR que o 200 — reentregaria um job cujo insumo já não existe.
     * Separar as duas afirmações em casos diferentes deixaria essa combinação sem
     * dono.
     */
    expect(perdedor.status, "200 encerra a mensagem no QStash — e nada foi tratado").toBe(
      409,
    );
    expect(await perdedor.json()).toMatchObject({ ok: false, reason: "in_progress" });
    expect(h.auditoria).toContain("scribe.concurrent_delivery");
    // E o ASR não foi chamado de novo: o perdedor recua ANTES de qualquer custo.
    expect(h.asr.chamadas).toBe(1);

    liberar();
    await emVoo;

    // O vencedor termina normalmente, como se ninguém tivesse batido na porta.
    expect(h.repo.estado()).toBe("AGUARDANDO_REVISAO");
    expect(h.storage.apagados).toEqual([CHAVE]);
    expect(h.llm.chamadas).toBe(1);
  });
});

/* ── 3. O caminho feliz continua igual ──────────────────────────────────── */

describe("entrega sequencial, sem concorrência", () => {
  /** ⚠️ O lease não pode custar nada a quem chega sozinho. */
  it("o caminho feliz não muda, e o lease é LIBERADO no fim", async () => {
    const r = await POST(entrega());

    expect(h.asr.chamadas).toBe(1);
    expect(h.llm.chamadas).toBe(1);
    expect(h.debitadas).toBe(1);
    expect(h.repo.estado()).toBe("AGUARDANDO_REVISAO");
    expect(h.storage.apagados).toEqual([CHAVE]);
    expect(h.sessoes.map((s) => s.state)).toEqual(["PRONTA"]);
    expect(r.status).toBe(200);
    expect(h.auditoria, "chamou de concorrente uma entrega que estava sozinha").not.toContain(
      "scribe.concurrent_delivery",
    );
    expect(
      h.ledger.doKind(SCRIBE_LEASE_KIND),
      "o lease ficou pendurado depois do fim do job",
    ).toEqual([]);
  });

  /**
   * ☠️ E A LIBERAÇÃO TEM CONSEQUÊNCIA OBSERVÁVEL: a reentrega tardia continua
   * sendo tratada como DUPLICATA (F2), não como concorrência. Sem liberar, ela
   * bateria no lease vivo e sairia por `concurrent_delivery` — o que parece igual
   * (200, nada tocado) e não é: o rascunho pronto ficaria sem a leitura de estado
   * que o F2 faz, e o TTL de 6 minutos passaria a atrasar qualquer reprocessamento
   * legítimo.
   */
  it("reentrega DEPOIS do fim continua sendo duplicata, não concorrência", async () => {
    await POST(entrega());
    h.auditoria = [];

    const r = await POST(entrega());

    expect(h.auditoria).toContain("scribe.duplicate_delivery");
    expect(h.auditoria, "o lease não foi liberado — a reentrega bateu num lease morto").not.toContain(
      "scribe.concurrent_delivery",
    );
    expect(await r.json()).toMatchObject({ reason: "already_processed" });
    expect(h.asr.chamadas).toBe(1);
  });
});

/* ── 4. O TTL: nem eterno, nem curto demais ─────────────────────────────── */

describe("a expiração do lease", () => {
  /**
   * ☠️ WORKER MORTO NÃO PODE BARRAR O RASCUNHO PARA SEMPRE. A invocação abatida
   * pelo runtime não roda `finally` e não libera nada; sem expiração, aquele
   * rascunho ficaria trancado e nenhuma reentrega o salvaria.
   *
   * 400s = mais que o TTL (360s), que por sua vez é mais que o `maxDuration`
   * (300s): quem deixou esta linha não pode estar vivo.
   */
  it("lease de worker MORTO expira, e a entrega nova consegue tomar", async () => {
    h.ledger.semearLease({
      tenantId: "t1",
      kind: SCRIBE_LEASE_KIND,
      refId: "d1",
      idadeMs: 400_000,
    });

    await POST(entrega());

    expect(h.asr.chamadas, "o lease expirado barrou uma entrega legítima").toBe(1);
    expect(h.repo.estado()).toBe("AGUARDANDO_REVISAO");
    expect(h.auditoria).not.toContain("scribe.concurrent_delivery");
  });

  /**
   * ☠️ O OUTRO LADO, E É ELE QUE PRENDE O NÚMERO DO TTL: um lease com 299s de
   * idade pertence a um worker que **ainda pode estar vivo** — o `maxDuration` são
   * 300s. Expirar antes disso devolve o defeito inteiro pela porta dos fundos: a
   * segunda entrega rouba o lease de quem está no meio de um pipeline lento e
   * legítimo, e os dois pagam ASR e LLM.
   *
   * ⚠️ O ALCANCE DESTA TRAVA, dito para ninguém alegar mais do que ela prova: ela
   * reprova qualquer TTL abaixo de 299s. Um TTL entre 300s e 360s passaria aqui —
   * e estaria correto, porque o piso é o `maxDuration`. O que ela garante é o
   * PISO, não o valor exato.
   */
  it("lease de worker que ainda pode estar VIVO continua barrando", async () => {
    h.ledger.semearLease({
      tenantId: "t1",
      kind: SCRIBE_LEASE_KIND,
      refId: "d1",
      idadeMs: MAX_DURATION_MS - 1_000,
    });

    const r = await POST(entrega());

    expect(
      h.asr.chamadas,
      "o TTL expirou debaixo de um worker que ainda podia estar trabalhando",
    ).toBe(0);
    expect(h.storage.apagados, "apagou o áudio de um job que outro worker está rodando").toEqual(
      [],
    );
    expect(h.repo.estado()).toBe("GRAVANDO");
    // 409: o dono do lease ainda pode estar trabalhando, mas ESTA entrega não
    // tratou nada — se o dono morrer, é a reentrega que salva o rascunho.
    expect(r.status).toBe(409);
    expect(h.auditoria).toContain("scribe.concurrent_delivery");
  });
});

/* ── 5. As degradações declaradas ───────────────────────────────────────── */

describe("quando o próprio lease falha", () => {
  /**
   * ⚠️ DEGRADAÇÃO DELIBERADA, TRAVADA PARA NÃO VIRAR OUTRA COISA. Se o lease não
   * puder ser AVALIADO (banco fora, permissão negada), o worker segue sem ele: o
   * lease é guarda de CUSTO, não invariante de segurança. Recuar significaria não
   * processar, não descartar o áudio, deixar o rascunho em GRAVANDO e ainda
   * devolver 200 — trocar "pagar duas vezes" por "perder a consulta e deixar PHI
   * no bucket", que é o lado errado do erro.
   */
  it("falha ao TOMAR o lease não trava a consulta nem deixa o áudio no bucket", async () => {
    h.ledger.falhaAoTomar = new Error("banco indisponível");

    const r = await POST(entrega());

    expect(h.repo.estado(), "a consulta foi perdida por um erro de banco no lease").toBe(
      "AGUARDANDO_REVISAO",
    );
    expect(h.storage.apagados, "deixou PHI no bucket por causa do lease").toEqual([CHAVE]);
    expect(r.status).toBe(200);
  });

  /**
   * ⚠️ E A LIBERAÇÃO NÃO PODE DERRUBAR O DESCARTE. Ela roda DEPOIS dele, dentro do
   * mesmo `finally`, e não lança: uma exceção ali substituiria o 200 do job e
   * apagaria o resultado do que já rodou — que é o critério 7.
   */
  it("falha ao LIBERAR o lease não derruba o descarte do áudio nem o 200", async () => {
    h.ledger.falhaAoLiberar = new Error("banco indisponível");

    const r = await POST(entrega());

    expect(h.storage.apagados).toEqual([CHAVE]);
    expect(h.repo.rascunhos.get("d1")?.audioKey).toBeNull();
    expect(h.repo.estado()).toBe("AGUARDANDO_REVISAO");
    expect(r.status).toBe(200);
  });
});

/* ── 6. A ordem: débito e franquia primeiro, lease depois ───────────────── */

describe("a ordem entre franquia e lease", () => {
  /**
   * ⚠️ O RAMO DE RECUSA POR FRANQUIA TEM SEMÂNTICA PRÓPRIA (apaga o áudio, marca
   * FALHOU, 200 definitivo) e é guardado por seis travas em
   * `scribe-worker-audio.test.ts`. O lease vem DEPOIS dele: segurar um lease de um
   * job que nunca vai rodar deixaria o rascunho barrado por 6 minutos sem motivo
   * nenhum — e a liberação não acontece, porque aquele ramo retorna antes do
   * `finally`.
   */
  it("recusa por franquia não chega a tomar lease", async () => {
    h.quota = { ok: false, reason: "exhausted", limit: 50 };

    await POST(entrega());

    expect(
      h.ledger.doKind(SCRIBE_LEASE_KIND),
      "tomou lease antes do débito — e ele ficaria pendurado até o TTL",
    ).toEqual([]);
    // O comportamento do ramo continua o que as seis travas exigem.
    expect(h.storage.apagados).toEqual([CHAVE]);
    expect(h.sessoes.some((s) => s.state === "FALHOU")).toBe(true);
    expect(h.asr.chamadas).toBe(0);
  });
});
