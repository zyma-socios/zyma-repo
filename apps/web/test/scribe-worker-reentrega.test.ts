import { beforeEach, describe, expect, it, vi } from "vitest";
import { ProntuarioService } from "@repo/core";
import { AI_USAGE_KIND } from "@repo/contracts";
import {
  ASRSabotavel,
  LedgerAiUsageEmMemoria,
  LLMSabotavel,
  RepositorioEmMemoria,
  StorageSabotavel,
  TrilhaEmMemoria,
} from "./support/scribe-em-memoria";

/**
 * ☠️ O QSTASH É AT-LEAST-ONCE — a reentrega com o RETRY ligado (critério 5, 2ª
 * metade: "a franquia continua debitada UMA vez, o `draftId` é a chave de
 * idempotência").
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * A PERGUNTA QUE O RETRY REABRE
 *
 * O sprint acrescentou um laço no worker. Isso alarga a janela em que o MESMO
 * job pode estar sendo processado quando a reentrega chega: antes o pipeline
 * rodava uma vez e o job terminava; agora ele pode ficar até três vezes mais
 * tempo em voo, e o `risco_razao` do sprint é exatamente "retry sem teto ou sem
 * idempotência vira custo multiplicado".
 *
 * ⚠️ Os testes de retry existentes contam CHAMADAS DENTRO DE UMA ENTREGA. A
 * idempotência não vive aí — vive no `AiUsageEvent`, unique em
 * `(tenantId, kind, refId)`. Um teste que só conta chamadas locais continua
 * dizendo "1" mesmo se o `refId` deixar de ser o `draftId`, que é justamente a
 * mutação que arrebenta a reentrega. Aqui o dublê de `consumeAiConsult` tem um
 * LEDGER com a mesma chave do banco, então trocar a chave aparece.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ O QUE ESTE DUBLÊ MODELA, E O QUE ELE NÃO MODELA
 *
 * O ledger é um `Set` chaveado por `tenantId|kind|refId` e a checagem é
 * atômica — modela o índice unique do Postgres no RESULTADO (nunca duas linhas
 * para o mesmo ref). O SQL de verdade (`incrementUnderLimit`, o
 * `INSERT … ON CONFLICT … WHERE count < limite`) é coberto pelos testes de banco
 * atrás de `RUN_DB_TESTS=1`; este arquivo não o substitui.
 *
 * O que ele modela é a JANELA LARGA da reentrega, que é a realista: o débito é a
 * PRIMEIRA coisa que o worker faz e o pipeline leva dezenas de segundos, então
 * uma reentrega quase sempre chega com o débito já confirmado — e vê
 * `already_counted`. A janela estreita (duas transações simultâneas colidindo no
 * unique, com a segunda recebendo violação de unicidade crua) é comportamento do
 * Postgres e não é afirmada aqui.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ AS MUTAÇÕES QUE ESTE ARQUIVO REPROVA (rodadas)
 *
 * • `consumeAiConsult(tenantId, draftId)` → `consumeAiConsult(tenantId, algo
 *   único)`: "UM débito e o fornecedor NÃO é chamado de novo" reprova com 2
 *   débitos. ⚠️ Esta mutação passa VERDE por `scribe-worker-retry.test.ts` e por
 *   `scribe-worker-audio.test.ts` — nenhum dos dois tem ledger, e contar chamadas
 *   locais devolve 1 mesmo com a chave trocada;
 * • ⚠️ o `asr.chamadas === 1` da reentrega tem DUAS defesas independentes, e isso
 *   foi MEDIDO, não suposto: acrescentar `"TRANSCREVENDO"` às saídas de
 *   `AGUARDANDO_REVISAO` na máquina de estados, sozinho, deixa este arquivo VERDE
 *   — porque o `audioKey` já foi zerado e `resolveAudioUrl` recusa antes de
 *   chegar ao ASR. Só a mutação COMPOSTA (a transição permitida **mais** a
 *   remoção do `audioKey: null` do `finally`) faz a reentrega transcrever de novo,
 *   e aí este caso reprova com 2 chamadas. Quem escrever "essa asserção é
 *   redundante" leia isto: uma das duas defesas cai sem a suíte notar.
 */

const h = vi.hoisted(() => ({
  /** Emula o unique `(tenantId, kind, refId)` do `AiUsageEvent`. */
  ledger: new Set<string>(),
  /** O `UsageCounter` — quantas consultas foram efetivamente debitadas. */
  debitadas: 0,
  /** Toda chamada ao consumo, com a chave usada. */
  chamadas: [] as { refId: string; resultado: string }[],
  sessoes: [] as Record<string, unknown>[],
  /** Trilha — a duplicata reconhecida tem de deixar rastro, não sumir em silêncio. */
  auditoria: [] as string[],
  repo: null as unknown as RepositorioEmMemoria,
  trilha: null as unknown as TrilhaEmMemoria,
  asr: null as unknown as ASRSabotavel,
  llm: null as unknown as LLMSabotavel,
  storage: null as unknown as StorageSabotavel,
  /**
   * A tabela `AiUsageEvent` — onde mora o LEASE do worker (F3). Sem ela na
   * transação, o lease real degradaria para "seguir sem lease" e este arquivo
   * mediria um worker que produção não tem mais.
   */
  tabelaUso: null as unknown as LedgerAiUsageEmMemoria,
}));

vi.mock("server-only", () => ({}));

vi.mock("@repo/db", () => ({
  withTenant: async (_t: string, fn: (tx: unknown) => Promise<unknown>) =>
    fn({
      ...h.tabelaUso.tx(),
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

/*
 * O worker lê o ESTADO do rascunho para reconhecer a reentrega de job concluído
 * (F2), e essa leitura vai pelo ponto único de acesso clínico — a invariante 3 do
 * AGENTS.md vale para o MODELO, não para o campo. Aqui o leitor é dublado sobre a
 * bancada, do mesmo jeito que o `consulta-stream-franquia.test.ts` faz. Quem
 * fiscaliza que o worker não lê o Prisma direto é o
 * `scripts/check-clinical-access.mjs`, no lint e no build.
 */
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
    const chave = `${tenantId}|${AI_USAGE_KIND}|${refId}`;
    if (h.ledger.has(chave)) {
      h.chamadas.push({ refId, resultado: "already_counted" });
      return { ok: true, reason: "already_counted", used: h.debitadas };
    }
    h.ledger.add(chave);
    h.debitadas += 1;
    h.chamadas.push({ refId, resultado: "consumed" });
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

beforeEach(() => {
  h.ledger = new Set();
  h.debitadas = 0;
  h.chamadas = [];
  h.sessoes = [];
  h.auditoria = [];
  h.repo = new RepositorioEmMemoria();
  h.trilha = new TrilhaEmMemoria();
  h.asr = new ASRSabotavel();
  h.llm = new LLMSabotavel();
  h.storage = new StorageSabotavel();
  h.tabelaUso = new LedgerAiUsageEmMemoria();
});

describe("reentrega do mesmo job (at-least-once)", () => {
  /**
   * ☠️ O DINHEIRO, NOS DOIS LADOS. A franquia do cliente debita uma vez (a chave
   * é o `draftId`) **e** o fornecedor pago é chamado uma vez — quem impede a
   * segunda chamada não é a franquia, é a máquina de estados: o rascunho já saiu
   * de GRAVANDO e `transcribeDraft` recusa. As duas afirmações juntas são o
   * critério 5 na presença de reentrega.
   */
  it("reentrega depois do sucesso: UM débito e o fornecedor NÃO é chamado de novo", async () => {
    await POST(entrega());
    const estadoAposPrimeira = h.repo.estado();

    const r = await POST(entrega());

    expect(estadoAposPrimeira, "a primeira entrega não completou o pipeline").toBe(
      "AGUARDANDO_REVISAO",
    );
    expect(h.debitadas, "a reentrega debitou a franquia outra vez").toBe(1);
    expect(h.chamadas.map((c) => c.resultado)).toEqual(["consumed", "already_counted"]);
    expect(h.chamadas.every((c) => c.refId === "d1"), "a chave não é o draftId").toBe(true);
    expect(h.asr.chamadas, "transcreveu de novo — o fornecedor cobrou duas vezes").toBe(1);
    expect(h.llm.chamadas, "estruturou de novo — segunda cobrança de LLM").toBe(1);

    /*
     * ☠️ A SESSÃO NÃO CAI DE `PRONTA` PARA `FALHOU` (F2 — ligada no sprint 3).
     *
     * Era o defeito: `failDraft` lançava (a máquina recusa AGUARDANDO_REVISAO →
     * FALHOU) e era engolido pelo `catch {}`, mas o `consultationSession.update`
     * não passa por máquina de estados e gravava FALHOU. Sequência medida:
     * [PRONTA, FALHOU], com o rascunho PRONTO.
     *
     * ⚠️ O dano não é cosmético: o `page.tsx` só redireciona para `/revisao`
     * quando a sessão é PRONTA/APROVADA, então o rascunho ficava ENCALHADO e a
     * tela de falha oferecia "registrar manualmente" uma consulta que a IA já
     * havia entregue. O médico redigitaria o que já existe.
     */
    expect(
      h.sessoes.some((s) => s.state === "FALHOU"),
      "a reentrega derrubou uma sessão PRONTA para FALHOU — o rascunho fica encalhado",
    ).toBe(false);
    expect(h.sessoes.map((s) => s.state), "a reentrega mexeu no estado da sessão").toEqual([
      "PRONTA",
    ]);
    // O rascunho pronto continua pronto — é ele que a tela de revisão abre.
    expect(h.repo.estado(), "a reentrega desfez o trabalho da primeira entrega").toBe(
      "AGUARDANDO_REVISAO",
    );
    // 200: um não-200 faria o QStash reentregar de novo, repetindo tudo.
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ ok: true, reason: "already_processed" });
    /*
     * ⚠️ E A DUPLICATA DEIXA RASTRO. Sair em paz em silêncio é o que fez este
     * defeito viver escondido: sem linha na trilha, ninguém sabe quantas
     * reentregas o QStash está fazendo nem quando isso começou.
     */
    expect(
      h.auditoria,
      "a duplicata foi reconhecida em silêncio — ninguém saberá que aconteceu",
    ).toContain("scribe.duplicate_delivery");
  });

  /**
   * ⚠️ O CONTEÚDO CLÍNICO SOBREVIVE À REENTREGA. Um rascunho já revisável não
   * pode perder transcript nem estruturado porque o QStash entregou duas vezes —
   * o áudio já foi apagado, então o que se perder aqui não volta.
   */
  it("reentrega não destrói o que a primeira entrega produziu", async () => {
    await POST(entrega());
    await POST(entrega());

    expect(h.repo.estado()).toBe("AGUARDANDO_REVISAO");
    expect(h.repo.transcript(), "a reentrega apagou o transcript").toBeTruthy();
    expect(h.repo.rascunhos.get("d1")?.structured, "a reentrega apagou o estruturado").toBeTruthy();
  });

  /**
   * ☠️ AS DUAS ENTREGAS EM PARALELO. É o caso que o QStash produz quando o
   * timeout da entrega é menor que a duração do pipeline — e o retry deste sprint
   * multiplica por três o tempo em que o job fica em voo, então a janela é maior
   * agora do que era antes.
   *
   * A afirmação é a do critério: a FRANQUIA é debitada uma vez.
   *
   * ⚠️ ATÉ O F3 SER CONSERTADO, este caso NÃO afirmava quantas vezes o fornecedor
   * era chamado — em paralelo eram duas (medido: `débitos: 1, asr: 2, llm: 2`),
   * porque não havia lease entre o débito e a transição para TRANSCREVENDO.
   * Travar aquele número teria sido afirmar o defeito.
   *
   * Hoje existe lease (`lib/scribe-lease.ts`) e o fornecedor é chamado UMA vez.
   * A contagem do fornecedor sob concorrência, o que o perdedor pode e não pode
   * tocar, e a expiração do lease têm arquivo próprio:
   * `scribe-worker-concorrencia.test.ts`. Este caso segue guardando o lado da
   * FRANQUIA, que é defesa independente do lease — e é bom que continue sendo,
   * porque o lease degrada para "seguir sem lease" quando o banco não responde.
   */
  it("duas entregas em PARALELO: a franquia é debitada UMA vez", async () => {
    await Promise.all([POST(entrega()), POST(entrega())]);

    expect(h.debitadas, "a reentrega paralela debitou duas consultas do plano").toBe(1);
    expect(h.ledger.size, "criou dois eventos de uso para o mesmo rascunho").toBe(1);
  });

  /**
   * ⚠️ E A REENTREGA NÃO RESSUSCITA O ÁUDIO. Cada entrega chama `deleteObject`
   * com a mesma chave (idempotente do lado do S3), e em nenhum ramo o `audioKey`
   * volta a apontar para o objeto — critério 7 sob reentrega.
   */
  it("reentrega mantém o áudio descartado e a chave zerada", async () => {
    await POST(entrega());
    await POST(entrega());

    expect(h.storage.apagados.every((k) => k === CHAVE)).toBe(true);
    expect(h.repo.rascunhos.get("d1")?.audioKey).toBeNull();
  });
});
