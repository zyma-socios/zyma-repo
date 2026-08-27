// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * A EMISSÃO É ATÔMICA? — achados **R1** 🔴 e **R2** 🟡 do gate
 * `testar-sistema:falhas` (4ª rodada), sprint 3 da `SPEC-ICP-CERTILLION`.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ A JANELA QUE NINGUÉM TINHA OLHADO: DEPOIS DO COMMIT
 *
 * `issueDocument` fazia a transação (`document.create` + `auditLog.create`) e,
 * **dentro do mesmo `try`**, seguia para `getDownloadUrl` e `revalidatePath`.
 * Exceção em qualquer um dos dois caía no `catch` da emissão — que não sabia
 * que a escrita já tinha acontecido. Medido pelo gate, com `getDownloadUrl`
 * recusando:
 *
 *     linha Document criada     : 1   <- COMITADA
 *     auditLog "document.issued": 1   <- COMITADO
 *     protocolo                 : já responde na rota pública anônima
 *     toast ao médico           : "Não foi possível gerar o documento agora.
 *                                  Tente de novo…"
 *
 * **Três afirmações falsas ao mesmo tempo** — toast, log e alarme — sobre um
 * documento que existe, foi auditado e é conferível por qualquer farmacêutico.
 *
 * 🔴 E o estrago é PERMANENTE. O médico não vê o documento na lista, clica de
 * novo, e sai a segunda receita VÁLIDA, com outro protocolo, sobre o mesmo ato
 * clínico. Não existe caminho de exclusão de `Document` no produto (invariante
 * 4), pela D56 não há backfill e pela invariante 6 o PDF assinado não se
 * reescreve.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ POR QUE A TRAVA NÃO CITA `getDownloadUrl`
 *
 * `getDownloadUrl` é o passo de HOJE. Uma trava escrita sobre ele guardaria a
 * forma do conserto, não a propriedade — e quem amanhã acrescentar um terceiro
 * passo depois do commit passaria verde. A regra permanente do `AGENTS.md`
 * ("trava escrita em resposta a um achado prova a PROPRIEDADE") nasceu deste
 * sprint.
 *
 * Então o caso central **não escolhe o ponto de falha**: ele mede quantas
 * chamadas de borda o caminho faz, e sabota **cada uma delas, uma por vez, pelo
 * ÍNDICE**. Passo novo = índice novo = caso novo, sem ninguém editar lista
 * nenhuma.
 *
 * ⚠️ **O furo, declarado** (o `AGENTS.md` exige de toda trava por varredura):
 * a varredura alcança as bordas que esta bancada dubla — `@repo/db`,
 * `@/lib/scribe-services`, `next/cache`. Um passo novo que chame um módulo
 * ainda não dublado aqui não ganha índice; quem acrescentar um precisa dublá-lo
 * junto. O canal de observabilidade fica FORA da varredura de propósito: ele é
 * por onde a falha é reportada, não um passo do fluxo.
 *
 * ⚠️ **Sem tag `@spec:`**: a SPEC não tem acceptance criterion para a janela
 * pós-commit — o próprio gate registra isso ("a SPEC não tem caso alternativo
 * para ela"). Critério é do `product-manager`, e tag apontando para um criterion
 * que fala de outra coisa faria o `spec_audit.py` reportar cobertura falsa
 * (B424).
 */

const TENANT = "org_1";
const USUARIO = "user_1";
const PACIENTE = "pac_1";
const SESSAO = "ses_1";
const NOME_DO_PACIENTE = "Maria Aparecida da Silva";
const CORPO = "Dipirona 500mg — 1 comprimido de 6/6h por 3 dias.";

/**
 * Decide se a borda `nome` (a `indice`-ésima chamada da bancada) lança — e o
 * quê. Devolver `undefined` é "deixa passar".
 *
 * A assinatura carrega as DUAS formas de sabotar que os casos abaixo usam: por
 * ÍNDICE (a varredura, que não conhece nome de passo) e por NOME (o médico que
 * clica de novo com a mesma borda quebrada).
 */
type Falhador = (nome: string, indice: number) => unknown;

type Resposta =
  | { ok: true; data?: { documentId: string; url?: string } }
  | { ok: false; error: string };

interface Reportado {
  via: "captureIssue" | "warn";
  mensagem: string;
  erro: unknown;
}

interface Bancada {
  /** Um clique em "Gerar PDF". Pode ser chamado mais de uma vez. */
  emitir(): Promise<Resposta>;
  /** As linhas que o `withTenant` deixou COMITADAS, na ordem. */
  linhas: Record<string, unknown>[];
  /** Toda chamada de borda, na ordem — é o que dá índice a cada ponto de falha. */
  chamadas: string[];
  /** As chaves que estão no bucket AGORA: `putObject` entra, `deleteObject` sai. */
  bucket: Set<string>;
  /** Tudo que foi ao canal de observabilidade. */
  reportado: Reportado[];
}

/**
 * Monta a bancada e devolve o gesto do médico.
 *
 * O que fica REAL: a action e o gerador de PDF. Saem só as bordas — banco,
 * storage, cache e contexto.
 *
 * ☠️ **O `withTenant` daqui MODELA O COMMIT**, e sem isso o arquivo mediria o
 * contrário do que pergunta. A callback escreve num buffer; as linhas só entram
 * em `linhas` quando ela RESOLVE. Um `auditLog.create` que lança tem de deixar
 * zero linhas — se o dublê empurrasse na hora do `create`, o caso do PDF órfão
 * (R2) veria uma linha que o Postgres teria descartado.
 *
 * ⚠️ Ele modela a ORDEM e o rollback, não o Postgres. O que o banco de verdade
 * faz sob concorrência é outra pergunta, e não é esta.
 */
async function bancada(
  opts: { falhar?: Falhador; sessionId?: string } = {},
): Promise<Bancada> {
  /*
   * ☠️ SEM ISTO, DUAS BANCADAS NO MESMO ARQUIVO MEDEM O NADA — o módulo
   * `@/lib/actions/documents` fica no cache com os dublês da primeira, e as
   * asserções da segunda passam por vacuidade. Registrado em
   * `verificacao-emissao.test.ts`, e é a classe dominante deste repositório.
   */
  vi.resetModules();
  vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://dashboard.zymaclinic.com.br");

  const linhas: Record<string, unknown>[] = [];
  const chamadas: string[] = [];
  const bucket = new Set<string>();
  const reportado: Reportado[] = [];

  /** Toda borda passa por aqui. É o registro E o ponto de sabotagem. */
  const borda = async (nome: string): Promise<void> => {
    const indice = chamadas.length;
    chamadas.push(nome);
    const erro = opts.falhar?.(nome, indice);
    if (erro !== undefined) throw erro;
  };

  vi.doMock("@/lib/observability", () => ({
    captureIssue: async (_logger: unknown, mensagem: string, erro: unknown) => {
      reportado.push({ via: "captureIssue", mensagem, erro });
    },
    log: {
      documentos: {
        warn: (mensagem: string) => {
          reportado.push({ via: "warn", mensagem, erro: undefined });
        },
        error: () => {},
      },
    },
  }));

  vi.doMock("@repo/db", () => ({
    withTenant: async (_t: string, fn: (tx: unknown) => unknown) => {
      /* O buffer da transação: só vira `linhas` se a callback resolver. */
      const pendentes: Record<string, unknown>[] = [];
      const tx = {
        consultationSession: {
          findUnique: async () => {
            await borda("db.consultationSession.findUnique");
            return opts.sessionId
              ? { type: "CONSULTA", professionalId: USUARIO, patientId: PACIENTE }
              : null;
          },
        },
        patient: {
          findUnique: async () => {
            await borda("db.patient.findUnique");
            return { name: NOME_DO_PACIENTE };
          },
        },
        document: {
          create: async ({ data }: { data: Record<string, unknown> }) => {
            await borda("db.document.create");
            const id = `doc_${linhas.length + pendentes.length + 1}`;
            const criada = { id, ...data };
            pendentes.push(criada);
            return criada;
          },
        },
        auditLog: {
          create: async () => {
            await borda("db.auditLog.create");
            return {};
          },
        },
      };
      const saida = await fn(tx);
      linhas.push(...pendentes);
      return saida;
    },
    prisma: {
      user: {
        findUnique: async () => ({ name: "Dra. Ana Souza", crm: "123456", crmUf: "SP" }),
      },
    },
  }));

  vi.doMock("@/lib/app-context", () => ({
    requireAppContext: async () => ({
      tenantId: TENANT,
      userId: USUARIO,
      userName: "Dra. Ana Souza",
      clinicName: "Clínica Teste",
      memberRole: "MEDICO",
    }),
  }));

  vi.doMock("@/lib/scribe-services", () => ({
    buildStorage: () => ({
      putObject: async ({ key }: { key: string }) => {
        await borda("storage.putObject");
        bucket.add(key);
      },
      deleteObject: async (key: string) => {
        await borda("storage.deleteObject");
        bucket.delete(key);
      },
      getDownloadUrl: async () => {
        await borda("storage.getDownloadUrl");
        return { url: "https://x/y.pdf" };
      },
    }),
  }));

  vi.doMock("next/cache", () => ({
    revalidatePath: () => {
      /*
       * `revalidatePath` do Next é SÍNCRONO. Sabotá-lo pelo mesmo `borda` exige
       * a versão síncrona da conta — se fosse `await borda(...)` a exceção
       * viraria rejeição de uma promessa que ninguém espera.
       */
      const indice = chamadas.length;
      chamadas.push("cache.revalidatePath");
      const erro = opts.falhar?.("cache.revalidatePath", indice);
      if (erro !== undefined) throw erro;
    },
  }));

  const { issueDocument } = await import("@/lib/actions/documents");

  return {
    linhas,
    chamadas,
    bucket,
    reportado,
    async emitir() {
      try {
        return (await issueDocument({
          patientId: PACIENTE,
          sessionId: opts.sessionId,
          kind: "RECEITA",
          body: CORPO,
        })) as Resposta;
      } catch (e) {
        /*
         * A action pode REJEITAR (a checagem do encontro roda fora do `try`).
         * Para o médico isso é a tela de erro do Next — outra frase de falha,
         * e a invariante abaixo vale igual.
         */
        return { ok: false, error: `exceção não tratada: ${String(e)}` };
      }
    },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.unstubAllEnvs();
});

/* ── R1 — a linha existe ⇒ o médico NÃO lê frase de falha ───────────────── */

describe("a emissão não pode gravar e dizer que falhou", () => {
  /**
   * Roda a varredura para um cenário (com e sem encontro) e devolve as
   * violações da invariante, mais os números que provam que ela não mediu o
   * vácuo.
   */
  async function varrer(sessionId?: string) {
    /* 1ª passada limpa: quantos pontos de falha este caminho tem HOJE. */
    const limpa = await bancada({ sessionId });
    const antes = await limpa.emitir();
    expect(antes.ok, "o caminho feliz nem completa — a varredura mediria outra coisa").toBe(
      true,
    );
    const pontos = limpa.chamadas.length;

    const violacoes: string[] = [];
    let comLinha = 0;
    let comFalha = 0;
    const registrosComLinha: string[] = [];
    const registrosSemLinha: string[] = [];

    for (let alvo = 0; alvo < pontos; alvo += 1) {
      const b = await bancada({
        sessionId,
        falhar: (_nome, indice) =>
          indice === alvo ? new Error("a borda recusou") : undefined,
      });
      const res = await b.emitir();
      const nome = b.chamadas[alvo] ?? `#${alvo}`;

      if (b.linhas.length > 0) {
        comLinha += 1;
        registrosComLinha.push(...b.reportado.map((r) => r.mensagem));
        if (!res.ok) {
          violacoes.push(
            `sabotando ${nome} (#${alvo}): ${b.linhas.length} linha(s) COMITADA(S) e o médico leu "${res.error}"`,
          );
        }
      } else {
        if (!res.ok) comFalha += 1;
        registrosSemLinha.push(...b.reportado.map((r) => r.mensagem));
      }
    }

    return { pontos, violacoes, comLinha, comFalha, registrosComLinha, registrosSemLinha };
  }

  it("🔴 em NENHUM ponto de falha a linha é gravada e a resposta é de falha", async () => {
    const semEncontro = await varrer();
    const comEncontro = await varrer(SESSAO);

    /*
     * ☠️ AS ÂNCORAS ANTI-VÁCUO, e elas vêm antes do veredito. A asserção
     * central é sobre uma LISTA DE VIOLAÇÕES, e lista vazia é satisfeita por
     * uma varredura que não varreu nada: zero pontos, zero linhas comitadas,
     * ou uma sabotagem que não sabota.
     */
    for (const [rotulo, r] of [
      ["sem encontro", semEncontro],
      ["com encontro", comEncontro],
    ] as const) {
      expect(r.pontos, `[${rotulo}] a varredura não achou ponto de falha nenhum`).toBeGreaterThan(
        4,
      );
      expect(
        r.comLinha,
        `[${rotulo}] nenhuma sabotagem chegou depois do commit — a janela do R1 não foi exercida`,
      ).toBeGreaterThan(0);
      expect(
        r.comFalha,
        `[${rotulo}] nenhuma sabotagem produziu falha — a bancada não está sabotando`,
      ).toBeGreaterThan(0);
    }

    expect(
      [...semEncontro.violacoes, ...comEncontro.violacoes],
      `a linha foi gravada e o médico leu que não foi:\n  ${[...semEncontro.violacoes, ...comEncontro.violacoes].join("\n  ")}`,
    ).toEqual([]);
  });

  it("🔴 e o REGISTRO também não afirma que a emissão falhou quando ela aconteceu", async () => {
    /*
     * A outra metade das três afirmações falsas que o gate contou. Não cita
     * frase nenhuma: DUAS situações de natureza diferente — "gravou e um passo
     * posterior falhou" e "não gravou" — não podem produzir a MESMA linha de
     * registro. Reescrever a copy do log não quebra isto; voltar a tratar as
     * duas pelo mesmo ramo, sim.
     */
    const { registrosComLinha, registrosSemLinha } = await varrer();

    expect(
      registrosComLinha.length,
      "nada foi registrado sobre a falha posterior ao commit",
    ).toBeGreaterThan(0);
    expect(registrosSemLinha.length, "nada foi registrado sobre a falha de emissão").toBeGreaterThan(
      0,
    );
    expect(
      registrosComLinha.filter((m) => registrosSemLinha.includes(m)),
      "a falha DEPOIS do commit foi registrada com a mesma linha da emissão que não aconteceu",
    ).toEqual([]);
  });

  it("☠️ o médico que clica de novo NÃO produz um segundo documento válido", async () => {
    /*
     * O estrago caro, e o único caso deste arquivo que modela a PESSOA: o
     * médico repete enquanto lê frase de falha. Com a borda quebrada em TODAS
     * as tentativas, o produto tem uma chance por clique de gravar de novo.
     *
     * Medido pelo gate contra o código de antes:
     *   linhas gravadas : 2
     *   protocolos      : dois, diferentes, ambos conferíveis na rota pública
     *
     * ⚠️ A conta é sobre LINHAS COMITADAS, não sobre cliques: o conserto certo
     * é o médico não precisar clicar de novo, e o errado seria bloquear o botão.
     */
    const b = await bancada({
      falhar: (nome) =>
        nome === "storage.getDownloadUrl" ? new Error("a borda recusou") : undefined,
    });

    const lidas: string[] = [];
    for (let clique = 0; clique < 3; clique += 1) {
      const res = await b.emitir();
      if (res.ok) break;
      lidas.push(res.error);
    }

    /* Âncora: a sabotagem precisa ter acontecido em toda tentativa. */
    expect(
      b.chamadas.filter((c) => c === "storage.getDownloadUrl").length,
      "a borda sabotada nunca foi alcançada",
    ).toBeGreaterThan(0);

    const protocolos = new Set(b.linhas.map((l) => String(l.verificationProtocol)));
    expect(
      b.linhas.length,
      `${b.linhas.length} documentos válidos para um ato clínico só; o médico leu ${lidas.length} vez(es) uma frase de falha`,
    ).toBe(1);
    expect(protocolos.size, "dois protocolos conferíveis sobre o mesmo ato").toBe(1);
  });

  it("🔒 e o caminho feliz continua entregando a URL de download", async () => {
    /*
     * O espelho, sem o qual "não devolve falha" seria satisfeito por devolver
     * `ok: true` sempre e nunca gerar link nenhum — o outro jeito de errar.
     */
    const b = await bancada();
    const res = await b.emitir();
    expect(res.ok).toBe(true);
    expect(res.ok && res.data?.url, "o caminho feliz parou de entregar a URL").toBe(
      "https://x/y.pdf",
    );
    expect(b.linhas).toHaveLength(1);
  });
});

/* ── R2 — o PDF não fica no bucket sem linha que o referencie ───────────── */

describe("o PDF órfão", () => {
  it("🟡 em NENHUM ponto de falha sobra objeto no bucket sem linha", async () => {
    /*
     * `putObject` acontece ANTES da transação. Quando a transação falha, o PDF
     * — com nome completo do paciente, posologia e CRM dentro — fica no bucket
     * e nenhuma linha o referencia. Medido pelo gate:
     *
     *     putObject : 1   deleteObject : 0   linha criada : 0
     *
     * É PHI que inventário nenhum alcança: a rotina de exclusão que um produto
     * de saúde vai ter varre a tabela `Document`, e este objeto não está nela.
     *
     * ⚠️ Apagá-lo NÃO fere a invariante 4 ("prontuário e documento nunca são
     * apagados"): não há documento — a linha não nasceu. O que se apaga é lixo
     * de uma emissão que não aconteceu.
     *
     * Mesma varredura por índice do R1, e pela mesma razão: a propriedade não
     * conhece qual passo falhou.
     */
    const limpa = await bancada();
    expect((await limpa.emitir()).ok).toBe(true);
    const pontos = limpa.chamadas.length;

    const orfaos: string[] = [];
    let comPut = 0;
    for (let alvo = 0; alvo < pontos; alvo += 1) {
      const b = await bancada({
        falhar: (_n, i) => (i === alvo ? new Error("a borda recusou") : undefined),
      });
      await b.emitir();
      const subiu = b.chamadas.includes("storage.putObject");
      if (subiu) comPut += 1;
      if (subiu && b.linhas.length === 0 && b.bucket.size > 0) {
        orfaos.push(
          `sabotando ${b.chamadas[alvo] ?? `#${alvo}`}: ${[...b.bucket].join(", ")} ficou no bucket sem linha`,
        );
      }
    }

    expect(comPut, "nenhuma sabotagem chegou depois do upload — o R2 não foi exercido").toBeGreaterThan(
      0,
    );
    expect(orfaos, `PDF sem linha no bucket:\n  ${orfaos.join("\n  ")}`).toEqual([]);
  });

  it("🟡 a falha da LIMPEZA não pode mascarar a falha original", async () => {
    /*
     * O jeito clássico de errar este conserto: o `deleteObject` de dentro do
     * `catch` lança, a exceção nova substitui a antiga, e quem depura passa a
     * caçar um problema de bucket enquanto o banco é que recusou.
     *
     * A propriedade: com a limpeza quebrada, o médico lê a MESMA coisa e o
     * alarme carrega o MESMO erro de antes.
     */
    const soAGravacao = await bancada({
      falhar: (n) => (n === "db.document.create" ? new Error("o banco recusou") : undefined),
    });
    const esperado = await soAGravacao.emitir();

    const original = new Error("o banco recusou");
    const comLimpezaQuebrada = await bancada({
      falhar: (n) => {
        if (n === "db.document.create") return original;
        if (n === "storage.deleteObject") return new Error("o bucket recusou apagar");
        return undefined;
      },
    });
    const res = await comLimpezaQuebrada.emitir();

    expect(res.ok).toBe(false);
    expect(esperado.ok).toBe(false);
    /*
     * ☠️ A ÂNCORA ANTI-VÁCUO: sem ela este caso passa VERDE contra um produto
     * que nunca tenta limpar nada — "a limpeza não mascarou" é trivialmente
     * verdadeiro quando limpeza não existe. Medido: passava antes do conserto.
     */
    expect(
      comLimpezaQuebrada.chamadas,
      "a limpeza nem foi tentada — este caso mediria o nada",
    ).toContain("storage.deleteObject");
    expect(
      !res.ok && !esperado.ok && res.error,
      "a falha da limpeza trocou a mensagem que o médico lê",
    ).toBe(!esperado.ok ? esperado.error : "");
    expect(
      comLimpezaQuebrada.reportado.some((r) => r.erro === original),
      "o erro ORIGINAL não chegou ao alarme — a falha da limpeza o substituiu",
    ).toBe(true);
    expect(comLimpezaQuebrada.linhas).toHaveLength(0);
  });
});
