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
 * ⚠️ **O FURO, DECLARADO** (o `AGENTS.md` exige de toda trava por varredura) — e
 * ele foi RESCRITO: a versão anterior declarava o furo ERRADO, e furo declarado
 * errado é pior que furo não declarado, porque quem lê para de procurar. Achado
 * do gate `testar-sistema:discriminacao` (4ª rodada).
 *
 * O texto antigo avisava que *"um passo novo que chame um módulo ainda não
 * dublado não ganha índice"*. Mas os três módulos que o fluxo usa **estão**
 * dublados — `@repo/db`, `@/lib/scribe-services`, `next/cache` — e passo novo
 * dentro deles ganha índice sozinho, que é justamente o desenho. O aviso
 * apontava para uma hipótese enquanto o furo vivo era outro.
 *
 * ☠️ **O furo real é MODO DE FALHA DE BORDA DUBLADA.** A varredura sabota
 * CHAMADAS; a **fronteira da transação não é uma chamada**. O `withTenant` desta
 * bancada faz `const saida = await fn(tx); linhas.push(...pendentes);` — e daí
 * em diante não consulta `opts.falhar` nem lança. Consequência: não existe
 * entrada de `Falhador` que produza **linhas COMITADAS e `withTenant`
 * rejeitando**. O estado *"o COMMIT saiu e a resposta não voltou"* — queda de
 * conexão no ack, timeout do pooler, `$transaction` estourando depois de o
 * servidor ter comitado — é **irrepresentável aqui**, então a varredura não é
 * silenciosa sobre ele por descuido: ela não tem como falar dele.
 *
 * Medido, com a bancada instrumentada para nomear cada ponto:
 *
 *     índice 0: db.consultationSession.findUnique
 *     índice 1: db.patient.findUnique
 *     índice 2: storage.putObject
 *     índice 3: db.document.create
 *     índice 4: db.auditLog.create
 *     ← o `withTenant` RESOLVE aqui. SEM ÍNDICE. É o furo.
 *     índice 5: storage.getDownloadUrl
 *     índice 6: cache.revalidatePath
 *
 * ⛔ **E isto NÃO autoriza consertar a janela do COMMIT.** Fechá-la muda o
 * contrato da emissão (o que a action promete quando o banco confirma pela
 * metade) e é decisão do dono, não de quem escreve a trava. O que este parágrafo
 * faz é dizer, para quem ler o verde desta varredura, exatamente sobre o que ele
 * NÃO é verde.
 *
 * ⚠️ Continua valendo, em segundo plano: passo novo que chame um módulo que esta
 * bancada não dubla também não ganha índice, e quem acrescentar um precisa
 * dublá-lo junto. O canal de observabilidade fica FORA da varredura de
 * propósito: ele é por onde a falha é reportada, não um passo do fluxo.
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
  /** Toda chave que SUBIU, na ordem. É o que o bucket tem de conter se nada sumir. */
  gravadas: string[];
  /** Toda chave que alguém mandou APAGAR, na ordem. */
  apagados: string[];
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
  const gravadas: string[] = [];
  const apagados: string[] = [];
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
        gravadas.push(key);
        bucket.add(key);
      },
      /*
       * ⚠️ Continua dublado DE PROPÓSITO, mesmo depois de a emissão parar de
       * apagar. Um dublê que não existe transforma "ninguém apagou" numa
       * afirmação que a bancada não consegue negar: quem reintroduzisse a
       * limpeza quebraria por `undefined is not a function`, e o diagnóstico
       * apontaria para o dublê em vez de para a propriedade violada.
       */
      deleteObject: async (key: string) => {
        await borda("storage.deleteObject");
        apagados.push(key);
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
    gravadas,
    apagados,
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
         * ⚠️ A action NÃO REJEITA MAIS — a checagem do encontro rodava fora do
         * `try` e foi para dentro dele. A propriedade tem trava própria em
         * `documentos-acao-sempre-responde.test.ts`, que a afirma sobre TODA
         * action do módulo e sobre toda borda.
         *
         * Este `catch` fica como GUARDA da bancada: se alguém reabrir a janela,
         * este arquivo reprova pela invariante abaixo (o médico lendo frase de
         * falha) em vez de estourar uma rejeição não tratada e mandar o próximo
         * a depurar caçar o dublê.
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
/* ── R5 · W1 — a D74 INVERTIDA: no caminho de erro, o objeto FICA ───────── */

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ ESTA TRAVA FOI INVERTIDA, E A INVERSÃO É O CONSERTO
 *
 * A versão anterior exigia o CONTRÁRIO: que a emissão apagasse o PDF quando a
 * transação falhasse (achado **R2** 🟡, 4ª rodada; decisão **D74**). A D74 foi
 * aprovada sobre a premissa *"a linha não chegou a nascer, então não há
 * registro clínico a preservar"* — e a premissa caiu, medida por dois gates
 * independentes na 5ª rodada:
 *
 * **R5** — `withTenant` é `prisma.$transaction(async tx => …)`, transação
 * **INTERATIVA**: o COMMIT sai DEPOIS de o callback resolver. Então *"a chamada
 * lançou"* **não prova** *"nada foi comitado"*. Medido: 1 linha comitada, o
 * protocolo já respondendo na rota pública anônima, `objetos no bucket: []`, e
 * o médico lendo *"tente de novo"*.
 *
 * **W1** — a chave era `…-${Date.now()}.pdf`, sem entropia por requisição: a
 * emissão B que falha apagava o PDF da emissão A que **deu certo** — e cujo
 * papel com o QR já podia estar impresso e na mão do paciente.
 *
 * ⛔ **E o código nunca implementou a condição da D74**: ele apagava a chave
 * **sempre que a chamada lançava**, conjunto estritamente maior que "a emissão
 * não aconteceu". O estrago é permanente: `Document` não tem coluna de corpo
 * (nada a regenerar), não existe caminho de exclusão em produção, sem backfill
 * (D56), sem reescrita (invariante 6).
 *
 * **A decisão do dono, com o fato novo na mesa: DEIXAR O ÓRFÃO.** O resíduo
 * está registrado como **B445** — objeto no bucket que nenhuma linha
 * referencia, com PHI dentro, sem rotina de varredura.
 *
 * ⚠️ **A propriedade abaixo é AFIRMATIVA, não a ausência de uma trava.** Ela
 * reprova quem reintroduzir a limpeza, e é varrida sobre TODO ponto de falha
 * do caminho — não sobre o ponto que o R5 usou para achar o defeito.
 */
describe("no caminho de erro da emissão, o objeto NÃO sai do bucket", () => {
  /**
   * Varre um cenário e devolve as violações mais os números que provam que a
   * varredura não mediu o vácuo.
   *
   * Mede as DUAS faces da mesma propriedade, porque uma não contém a outra:
   * `sumidas` (chave que subiu nesta emissão e não está mais no bucket) e
   * `apagadas` (qualquer chave que alguém mandou remover — inclusive uma que
   * **não** subiu aqui, que é exatamente o cenário W1: apagar o PDF da emissão
   * do vizinho).
   */
  async function varrerOBucket(sessionId?: string) {
    const limpa = await bancada({ sessionId });
    expect(
      (await limpa.emitir()).ok,
      "o caminho feliz nem completa — a varredura mediria outra coisa",
    ).toBe(true);
    const pontos = limpa.chamadas.length;

    const sumidas: string[] = [];
    const apagadas: string[] = [];
    let comPut = 0;
    let semLinha = 0;

    for (let alvo = 0; alvo < pontos; alvo += 1) {
      const b = await bancada({
        sessionId,
        falhar: (_nome, indice) =>
          indice === alvo ? new Error("a borda recusou") : undefined,
      });
      await b.emitir();
      const nome = b.chamadas[alvo] ?? `#${alvo}`;

      apagadas.push(...b.apagados.map((k) => `sabotando ${nome} (#${alvo}): apagou ${k}`));
      if (b.gravadas.length === 0) continue;
      comPut += 1;
      if (b.linhas.length === 0) semLinha += 1;
      for (const chave of b.gravadas) {
        if (!b.bucket.has(chave)) {
          sumidas.push(`sabotando ${nome} (#${alvo}): ${chave} sumiu do bucket`);
        }
      }
    }

    return { pontos, sumidas, apagadas, comPut, semLinha };
  }

  it("🔴 em NENHUM ponto de falha uma chave gravada some do bucket", async () => {
    const semEncontro = await varrerOBucket();
    const comEncontro = await varrerOBucket(SESSAO);

    /*
     * ☠️ AS ÂNCORAS ANTI-VÁCUO, antes do veredito. A asserção central é sobre
     * LISTA VAZIA, e lista vazia é satisfeita por uma varredura que não varreu:
     * zero pontos, nenhuma sabotagem depois do upload, ou — a que importa aqui —
     * nenhuma sabotagem que deixasse o objeto SEM linha. Sem a terceira, esta
     * trava passaria verde sem nunca exercer o caso que a D74 tratava.
     */
    for (const [rotulo, r] of [
      ["sem encontro", semEncontro],
      ["com encontro", comEncontro],
    ] as const) {
      expect(
        r.pontos,
        `[${rotulo}] a varredura não achou ponto de falha nenhum`,
      ).toBeGreaterThan(4);
      expect(
        r.comPut,
        `[${rotulo}] nenhuma sabotagem chegou depois do upload — o caminho do órfão não foi exercido`,
      ).toBeGreaterThan(0);
      expect(
        r.semLinha,
        `[${rotulo}] nenhuma sabotagem deixou objeto SEM linha — o caso que a D74 tratava não foi exercido`,
      ).toBeGreaterThan(0);
    }

    const sumidas = [...semEncontro.sumidas, ...comEncontro.sumidas];
    const apagadas = [...semEncontro.apagadas, ...comEncontro.apagadas];

    expect(sumidas, `o PDF foi removido do bucket:\n  ${sumidas.join("\n  ")}`).toEqual([]);
    /*
     * A face mais larga: pega também a remoção de chave que NÃO subiu nesta
     * emissão — o W1, em que a emissão que falha leva junto o PDF da que deu
     * certo.
     */
    expect(
      apagadas,
      `a emissão mandou apagar objeto no caminho de erro:\n  ${apagadas.join("\n  ")}`,
    ).toEqual([]);
  });

  it("🔒 controle positivo: o instrumento ENXERGA remoção", async () => {
    /*
     * ☠️ Sem este caso, o de cima é trivialmente verde contra uma bancada que
     * não consegue observar remoção nenhuma — "nada sumiu" quando nada poderia
     * ter sumido. É o 6º erro de instrumento desta sessão que a âncora existe
     * para impedir; os cinco anteriores viraram veredito antes de alguém olhar.
     */
    const b = await bancada();
    expect((await b.emitir()).ok).toBe(true);

    const chave = b.gravadas[0];
    expect(chave, "o caminho feliz não subiu objeto nenhum — não há o que medir").toBeTruthy();
    expect(b.bucket.has(chave!), "o objeto do caminho feliz não está no bucket").toBe(true);

    const { buildStorage } = (await import("@/lib/scribe-services")) as {
      buildStorage: () => { deleteObject: (k: string) => Promise<void> };
    };
    await buildStorage().deleteObject(chave!);

    expect(
      b.bucket.has(chave!),
      "o instrumento não enxerga remoção — a asserção do caso acima seria vácuo",
    ).toBe(false);
    expect(b.apagados, "o registro de remoções não acusou a chamada").toEqual([chave]);
  });

  it("🔴 e o erro ORIGINAL continua vencendo, em todo ponto de falha", async () => {
    /*
     * O que o conserto NÃO pode perder junto com a limpeza. A versão anterior
     * guardava isto num caso só ("a falha da limpeza não mascara a original"),
     * que morreu com a limpeza. A propriedade que sobrevive é maior e vale para
     * o caminho inteiro: **o erro que chega ao alarme é o objeto que a borda
     * lançou**, não um substituto produzido no meio do caminho.
     *
     * Sentinela por identidade (`===`), não por mensagem: erro reembrulhado com
     * a mesma frase é exatamente o que se perde de vista.
     */
    const limpa = await bancada();
    expect((await limpa.emitir()).ok).toBe(true);
    const pontos = limpa.chamadas.length;

    const perdidos: string[] = [];
    let verificados = 0;

    for (let alvo = 0; alvo < pontos; alvo += 1) {
      const original = new Error(`sentinela #${alvo}`);
      const b = await bancada({
        falhar: (_nome, indice) => (indice === alvo ? original : undefined),
      });
      await b.emitir();
      const nome = b.chamadas[alvo] ?? `#${alvo}`;
      verificados += 1;
      if (!b.reportado.some((r) => r.erro === original)) {
        perdidos.push(
          `sabotando ${nome} (#${alvo}): o alarme não carrega o erro original — reportado: ${JSON.stringify(
            b.reportado.map((r) => r.mensagem),
          )}`,
        );
      }
    }

    expect(verificados, "a varredura não exercitou ponto de falha nenhum").toBeGreaterThan(4);
    expect(
      perdidos,
      `o erro original não chegou ao alarme:\n  ${perdidos.join("\n  ")}`,
    ).toEqual([]);
  });
});

/* ── W1 — a chave do PDF tem entropia POR REQUISIÇÃO ────────────────────── */

describe("a chave do PDF", () => {
  it("🔴 duas emissões com o relógio CONGELADO produzem chaves distintas", async () => {
    /*
     * A chave era `…-${Date.now()}.pdf`. Duas emissões do mesmo
     * `(tenant, paciente, kind)` no mesmo milissegundo produziam a MESMA chave —
     * e a segunda SOBRESCREVIA o PDF da primeira, deixando um QR já impresso
     * apontando para o documento errado.
     *
     * ☠️ **Congelar o relógio é o que dá sentido ao caso.** Sem isso ele passa
     * verde contra a chave defeituosa, porque o tempo real anda entre as duas
     * emissões e as distingue sozinho — o teste "passaria" medindo o relógio em
     * vez da entropia. A âncora abaixo confere que o congelamento está de pé
     * DEPOIS das emissões, não antes.
     */
    const RELOGIO = 1772000000000;
    const relogio = vi.spyOn(Date, "now").mockReturnValue(RELOGIO);
    try {
      const b = await bancada();
      expect((await b.emitir()).ok, "a 1ª emissão não completou").toBe(true);
      expect((await b.emitir()).ok, "a 2ª emissão não completou").toBe(true);

      /* Âncoras: as duas emissões aconteceram e o relógio não andou entre elas. */
      expect(b.linhas, "as duas emissões não completaram — não há par a comparar").toHaveLength(2);
      expect(b.gravadas, "os dois PDFs não subiram — não há par de chaves").toHaveLength(2);
      expect(
        Date.now(),
        "o relógio andou durante o caso — a distinção viria do tempo, não da entropia",
      ).toBe(RELOGIO);

      const [primeira, segunda] = b.gravadas as [string, string];
      expect(
        segunda,
        `a 2ª emissão reusou a chave da 1ª (${primeira}) — uma sobrescreve o PDF da outra`,
      ).not.toBe(primeira);

      /*
       * A entropia não pode ter vindo de qualquer lugar. Duas propriedades que
       * o conserto tem de preservar:
       *
       * 1. a chave continua no escopo do tenant e do paciente — é o que faz
       *    "toda chave apagada ∈ chaves daquele tenant" ser verificável;
       * 2. ⛔ o `verificationProtocol` NÃO entra na chave. É o atalho óbvio (já
       *    está em escopo, já é aleatório) e reabriria a **B430/D70** pela porta
       *    da correção: a chave vai para a URL presignada, para o histórico do
       *    navegador e para o `Referer` do S3.
       */
      const protocolos = b.linhas.map((l) => String(l.verificationProtocol));
      expect(protocolos, "as linhas não trouxeram protocolo — a checagem abaixo seria vácuo").toHaveLength(2);
      for (const p of protocolos) {
        expect(p.length, "protocolo vazio — a checagem de vazamento seria vácuo").toBeGreaterThan(10);
      }
      for (const chave of b.gravadas) {
        expect(
          chave.startsWith(`documents/${TENANT}/${PACIENTE}/`),
          `a chave saiu do escopo do tenant/paciente: ${chave}`,
        ).toBe(true);
        for (const p of protocolos) {
          expect(
            chave.includes(p),
            `o verificationProtocol entrou na chave do PDF (${chave}) — a chave vai para a URL presignada, o histórico e o Referer do S3 (B430/D70)`,
          ).toBe(false);
        }
      }
    } finally {
      relogio.mockRestore();
    }
  });
});
