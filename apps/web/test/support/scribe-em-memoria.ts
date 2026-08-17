import {
  ProntuarioDraftSchema,
  StructuredProntuarioSchema,
  type ProntuarioDraft,
  type ProntuarioEntry,
  type RecordAuditInput,
} from "@repo/contracts";
import type { ASRPort, AuditRepository, LLMPort, ProntuarioRepository, StoragePort } from "@repo/core";

/**
 * BANCADA DE SABOTAGEM DO PIPELINE DO SCRIBE — um nível ABAIXO do dublê de
 * `buildScribeService`.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * POR QUE ELA EXISTE
 *
 * O teste que troca `buildScribeService` inteiro por um objeto com
 * `processDraft: async () => { throw }` prova que o LAÇO do worker roda. Não
 * prova nada sobre o lugar onde a falha acontece de verdade: dentro de
 * `transcribeDraft`, entre `assertTransition` e a gravação do transcript. É essa
 * a fresta que a D79 descreve — "o buraco é só a falha DURANTE a transcrição,
 * quando ainda não há transcript" — e ela só aparece com a MÁQUINA DE ESTADOS
 * real no circuito.
 *
 * Aqui o `ProntuarioService` é o de produção. O que é dublê são as bordas: o
 * repositório (um Map), a trilha (uma lista) e os dois ports pagos (ASR e LLM),
 * que além de sabotáveis CONTAM as chamadas. Contar é o ponto: ASR e LLM são
 * pagos por uso, e a única forma de afirmar "o retry não multiplicou a conta" é
 * um número, não uma leitura do código.
 *
 * ⚠️ A FIXTURE É CONFERIDA CONTRA O SCHEMA, não contra a crença de quem escreve.
 * `novoRascunho` devolve o resultado de `ProntuarioDraftSchema.parse(...)`: se o
 * contrato ganhar campo obrigatório, este arquivo quebra na hora, em vez de
 * deixar 27 mutações mortas por uma fixture com a forma errada (já aconteceu
 * neste repositório).
 */

/** Estruturado mínimo que passa pelo schema real — saída do LLM sabotável. */
export const ESTRUTURADO_MINIMO = StructuredProntuarioSchema.parse({
  queixaPrincipal: "Dor de cabeça há três dias.",
});

export function novoRascunho(over: Partial<ProntuarioDraft> = {}): ProntuarioDraft {
  return ProntuarioDraftSchema.parse({
    id: "d1",
    tenantId: "t1",
    appointmentId: "a1",
    state: "GRAVANDO",
    audioKey: "tmp-audio/t1/s1/1786000000000.webm",
    transcript: null,
    structured: null,
    createdAt: new Date("2026-08-17T12:00:00Z"),
    updatedAt: new Date("2026-08-17T12:00:00Z"),
    ...over,
  });
}

/** Repositório em memória — um Map, com a mesma assinatura da fronteira real. */
export class RepositorioEmMemoria implements ProntuarioRepository {
  readonly rascunhos = new Map<string, ProntuarioDraft & { errorMessage?: string | null }>();
  readonly entradas: ProntuarioEntry[] = [];
  /** Toda escrita, em ordem — para afirmar SEQUÊNCIA, não só estado final. */
  readonly escritas: { draftId: string; data: Record<string, unknown> }[] = [];

  constructor(inicial: ProntuarioDraft = novoRascunho()) {
    this.rascunhos.set(inicial.id, { ...inicial });
  }

  async createDraft(input: {
    appointmentId: string;
    audioKey?: string;
  }): Promise<ProntuarioDraft> {
    const draft = novoRascunho({
      id: `d${this.rascunhos.size + 1}`,
      appointmentId: input.appointmentId,
      audioKey: input.audioKey ?? null,
    });
    this.rascunhos.set(draft.id, { ...draft });
    return draft;
  }

  async getDraft(draftId: string): Promise<ProntuarioDraft | null> {
    const draft = this.rascunhos.get(draftId);
    return draft ? { ...draft } : null;
  }

  async getDraftByAppointment(appointmentId: string): Promise<ProntuarioDraft | null> {
    for (const draft of this.rascunhos.values()) {
      if (draft.appointmentId === appointmentId) return { ...draft };
    }
    return null;
  }

  async updateDraft(
    draftId: string,
    data: Record<string, unknown>,
  ): Promise<ProntuarioDraft> {
    const atual = this.rascunhos.get(draftId);
    if (!atual) throw new Error(`rascunho inexistente na bancada: ${draftId}`);
    this.escritas.push({ draftId, data });
    const proximo = { ...atual, ...data, updatedAt: new Date() } as ProntuarioDraft & {
      errorMessage?: string | null;
    };
    this.rascunhos.set(draftId, proximo);
    return { ...proximo };
  }

  async createEntry(input: {
    draftId: string;
    content: ProntuarioEntry["content"];
  }): Promise<ProntuarioEntry> {
    const entry: ProntuarioEntry = {
      id: `e${this.entradas.length + 1}`,
      tenantId: "t1",
      draftId: input.draftId,
      content: input.content,
      signedAt: new Date(),
    };
    this.entradas.push(entry);
    return entry;
  }

  /** Estado atual do rascunho da bancada — o que a tela veria no fim. */
  estado(draftId = "d1"): string | undefined {
    return this.rascunhos.get(draftId)?.state;
  }

  transcript(draftId = "d1"): string | null | undefined {
    return this.rascunhos.get(draftId)?.transcript;
  }
}

export class TrilhaEmMemoria implements AuditRepository {
  readonly registros: RecordAuditInput[] = [];
  async record(input: RecordAuditInput): Promise<void> {
    this.registros.push(input);
  }
  acoes(): string[] {
    return this.registros.map((r) => r.action);
  }
}

/**
 * ASR sabotável que CONTA as chamadas.
 *
 * `falhas` é consumido por índice: `[erro, null]` falha na 1ª chamada e acerta na
 * 2ª — a sabotagem exata do critério 5. Posição ausente = sucesso.
 */
export class ASRSabotavel implements ASRPort {
  chamadas = 0;
  /** URLs recebidas — prova que o áudio foi resolvido a cada tentativa. */
  readonly urls: string[] = [];
  /**
   * Gancho rodado DENTRO da transcrição, antes de ela responder. Serve para
   * congelar uma entrega no meio do pipeline e observar o que uma SEGUNDA faz
   * enquanto a primeira ainda está em voo (o caso do lease, F3) — sem depender de
   * ordem de microtask, que é premissa e não prova.
   */
  aoTranscrever: (() => Promise<void> | void) | null = null;

  constructor(
    private readonly falhas: (Error | null)[] = [],
    private readonly transcricao = "Paciente relata dor de cabeça há três dias.",
  ) {}

  async transcribe(request: { audioUrl: string }): Promise<{ transcript: string }> {
    const erro = this.falhas[this.chamadas] ?? null;
    this.chamadas += 1;
    this.urls.push(request.audioUrl);
    if (this.aoTranscrever) await this.aoTranscrever();
    if (erro) throw erro;
    return { transcript: this.transcricao };
  }
}

/** LLM sabotável que CONTA as chamadas (o outro lado da conta que sai). */
export class LLMSabotavel implements LLMPort {
  chamadas = 0;

  constructor(private readonly falhas: (Error | null)[] = []) {}

  async structure(): Promise<typeof ESTRUTURADO_MINIMO> {
    const erro = this.falhas[this.chamadas] ?? null;
    this.chamadas += 1;
    if (erro) throw erro;
    return ESTRUTURADO_MINIMO;
  }
}

/* ── O ledger `AiUsageEvent`, para o LEASE do worker (F3) ─────────────────── */

interface LinhaAiUsage {
  id: string;
  tenantId: string;
  kind: string;
  refId: string;
  quantity: number;
  period: string;
  /** Instante em ms — o `createdAt` da linha, no relógio VIRTUAL da bancada. */
  createdAt: number;
}

/**
 * ☠️ A TABELA `AiUsageEvent` EM MEMÓRIA — com unique em `(tenantId, kind, refId)`
 * e um `now()` que a bancada controla.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * POR QUE UM FAKE DE TABELA E NÃO UM DUBLÊ DA FUNÇÃO DE LEASE
 *
 * Dublar `acquireScribeLease` provaria que o worker CHAMA um lease — e deixaria
 * verde a mutação que interessa: mover a condição do SQL para JavaScript (ler,
 * depois escrever). Essa mutação só aparece se o código REAL do lease estiver no
 * circuito com uma tabela que se comporta como tabela.
 *
 * ⚠️ O QUE ESTE FAKE MODELA: o RESULTADO do `INSERT ... ON CONFLICT DO UPDATE ...
 * WHERE createdAt < now() - ttl` — atômico (nenhum `await` entre ler e escrever,
 * como no Postgres, que avalia a condição com a linha travada) e unique de
 * verdade (`create` duplicado lança).
 *
 * ⚠️ O QUE ELE NÃO MODELA: travamento de linha, MVCC, `now()` como início de
 * transação. Isso é comportamento de Postgres e não se prova com Map — a prova
 * equivalente para o `UsageCounter` vive em `packages/db/test/entitlements.quota.test.ts`,
 * atrás de `RUN_DB_TESTS=1`, e o lease AINDA NÃO TEM a dele (declarado como não
 * coberto).
 *
 * ⚠️ SENTINELA: instrução que este fake não reconhece é REGISTRADA e LANÇA, em vez
 * de devolver vazio caladamente. Sem isso, uma mudança no SQL do lease faria o
 * fake responder "ninguém tem o lease" para sempre — verde falso, que é a direção
 * perigosa (lição de 17/08/2026, no AGENTS.md).
 */
export class LedgerAiUsageEmMemoria {
  readonly linhas = new Map<string, LinhaAiUsage>();
  /** SQL que a bancada não reconheceu — tem de ficar VAZIO no fim do teste. */
  readonly instrucoesDesconhecidas: string[] = [];
  /** Sabotagem: o banco recusa a tomada do lease. */
  falhaAoTomar: Error | null = null;
  /** Sabotagem: o banco recusa a liberação do lease. */
  falhaAoLiberar: Error | null = null;

  /** O `now()` da bancada, em ms. Avança por `avancar()`, nunca sozinho. */
  constructor(private agoraMs: number = Date.UTC(2026, 7, 17, 12, 0, 0)) {}

  /** Envelhece o "banco" — é assim que um lease expira sem esperar 6 minutos. */
  avancar(ms: number): void {
    this.agoraMs += ms;
  }

  agora(): number {
    return this.agoraMs;
  }

  private chave(tenantId: string, kind: string, refId: string): string {
    return `${tenantId}|${kind}|${refId}`;
  }

  /** Semeia uma linha com idade — o lease do worker que MORREU sem liberar. */
  semearLease(params: {
    tenantId: string;
    kind: string;
    refId: string;
    idadeMs: number;
  }): void {
    const { tenantId, kind, refId, idadeMs } = params;
    this.linhas.set(this.chave(tenantId, kind, refId), {
      id: `lease-${this.linhas.size + 1}`,
      tenantId,
      kind,
      refId,
      quantity: 1,
      period: "2026-08",
      createdAt: this.agoraMs - idadeMs,
    });
  }

  /** Linhas de um `kind` — para afirmar "o lease foi liberado no fim". */
  doKind(kind: string): LinhaAiUsage[] {
    return [...this.linhas.values()].filter((l) => l.kind === kind);
  }

  /**
   * O cliente de transação que o `withTenant` da bancada entrega: a fatia
   * `aiUsageEvent` do Prisma mais o `$queryRaw` do lease.
   */
  tx(): Record<string, unknown> {
    return {
      $queryRaw: (strings: TemplateStringsArray, ...values: unknown[]) =>
        this.executarRaw(strings, values),
      aiUsageEvent: {
        findUnique: async (args: {
          where: { tenantId_kind_refId: { tenantId: string; kind: string; refId: string } };
        }) => {
          const { tenantId, kind, refId } = args.where.tenantId_kind_refId;
          const linha = this.linhas.get(this.chave(tenantId, kind, refId));
          return linha ? { ...linha, createdAt: new Date(linha.createdAt) } : null;
        },
        create: async (args: { data: Omit<LinhaAiUsage, "id" | "createdAt"> }) => {
          const { tenantId, kind, refId } = args.data;
          const chave = this.chave(tenantId, kind, refId);
          // O unique do banco, e ele importa: é o que faz a segunda escrita
          // simultânea explodir em vez de sobrescrever.
          if (this.linhas.has(chave)) throw new Error("unique violation (AiUsageEvent)");
          const linha: LinhaAiUsage = {
            id: `evt-${this.linhas.size + 1}`,
            createdAt: this.agoraMs,
            ...args.data,
          };
          this.linhas.set(chave, linha);
          return { ...linha, createdAt: new Date(linha.createdAt) };
        },
        update: async (args: {
          where: { tenantId_kind_refId: { tenantId: string; kind: string; refId: string } };
          data: Partial<LinhaAiUsage>;
        }) => {
          const { tenantId, kind, refId } = args.where.tenantId_kind_refId;
          const chave = this.chave(tenantId, kind, refId);
          const atual = this.linhas.get(chave);
          if (!atual) throw new Error("registro inexistente (AiUsageEvent)");
          const proxima = { ...atual, ...args.data, createdAt: this.agoraMs };
          this.linhas.set(chave, proxima);
          return { ...proxima, createdAt: new Date(proxima.createdAt) };
        },
        deleteMany: async (args: {
          where: { tenantId: string; kind: string; refId: string };
        }) => {
          if (this.falhaAoLiberar) throw this.falhaAoLiberar;
          const { tenantId, kind, refId } = args.where;
          const apagou = this.linhas.delete(this.chave(tenantId, kind, refId));
          return { count: apagou ? 1 : 0 };
        },
      },
    };
  }

  /**
   * O `INSERT ... ON CONFLICT DO UPDATE ... WHERE createdAt < now() - ttl` do
   * lease. ⚠️ SEM `await` no meio: a decisão e a escrita acontecem no mesmo tick,
   * que é o que o Postgres garante e o que a versão em JavaScript perde.
   */
  private async executarRaw(
    strings: TemplateStringsArray,
    values: unknown[],
  ): Promise<{ id: string }[]> {
    if (this.falhaAoTomar) throw this.falhaAoTomar;

    const sql = strings.join("?");
    const reconhecida =
      sql.includes('"AiUsageEvent"') &&
      sql.includes("ON CONFLICT") &&
      sql.includes("DO UPDATE") &&
      sql.includes('"createdAt"') &&
      values.length === 5;
    if (!reconhecida) {
      this.instrucoesDesconhecidas.push(sql);
      throw new Error(
        "a bancada não reconhece esta instrução SQL — o fake de AiUsageEvent " +
          "espera [tenantId, kind, refId, period, ttlSeconds]. Atualize os dois juntos.",
      );
    }

    const [tenantId, kind, refId, period, ttlSeconds] = values as [
      string,
      string,
      string,
      string,
      number,
    ];
    const chave = this.chave(tenantId, kind, refId);
    const atual = this.linhas.get(chave);

    if (!atual) {
      const linha: LinhaAiUsage = {
        id: `lease-${this.linhas.size + 1}`,
        tenantId,
        kind,
        refId,
        quantity: 1,
        period,
        createdAt: this.agoraMs,
      };
      this.linhas.set(chave, linha);
      return [{ id: linha.id }];
    }

    // O `WHERE` do `DO UPDATE`: só rouba o lease de quem já passou do TTL.
    if (atual.createdAt >= this.agoraMs - ttlSeconds * 1000) return [];

    this.linhas.set(chave, {
      ...atual,
      createdAt: this.agoraMs,
      quantity: atual.quantity + 1,
    });
    return [{ id: atual.id }];
  }
}

/** Storage sabotável: resolve URL de download e registra/recusa descartes. */
export class StorageSabotavel implements Pick<StoragePort, "getDownloadUrl" | "deleteObject"> {
  readonly apagados: string[] = [];
  falhaAoApagar: Error | null = null;

  async getDownloadUrl(key: string): Promise<{ url: string; expiresIn: number }> {
    return { url: `https://bancada.local/${key}`, expiresIn: 900 };
  }

  async deleteObject(key: string): Promise<void> {
    if (this.falhaAoApagar) throw this.falhaAoApagar;
    this.apagados.push(key);
  }
}
