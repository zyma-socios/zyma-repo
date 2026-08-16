import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * B65 — A CORRIDA DE `lastMessageAt` NO LADO DA CLÍNICA (SPEC-PRE-PENTEST,
 * sprint 1, critérios 1 e 2).
 *
 * ─────────────────────────────────────────────────────────────────────────
 * POR QUE UM TESTE SEQUENCIAL NÃO SERVE, E JÁ NÃO SERVIU
 *
 * `support-falhas-dados.test.ts` já tinha um caso chamado "duas respostas
 * disparadas em paralelo". Ele passava — e passava TAMBÉM com o defeito de pé,
 * porque `Promise.all` sobre dublês que resolvem no microtask seguinte não
 * entrelaça nada: a primeira resposta atravessa inteira antes de a segunda
 * começar. Prova de concorrência que não força a sobreposição é prova de
 * escrita sequencial com outro nome.
 *
 * O defeito só aparece quando a segunda transação roda INTEIRA entre a LEITURA
 * e a ESCRITA da primeira. É isso que o portão abaixo faz, e é a mesma forma do
 * `packages/db/test/support-last-message-race.test.ts`, que roda a corrida
 * contra o Postgres de verdade atrás de `RUN_DB_TESTS=1`.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * O QUE O DUBLÊ PRECISA MODELAR — E É SÓ ISTO
 *
 *   • `findUnique` devolve uma CÓPIA da linha. É o que torna a leitura
 *     OBSOLETA quando alguém commita no meio: se devolvesse o objeto vivo, o
 *     valor lido se atualizaria sozinho e o defeito sumiria do teste sem sumir
 *     do produto — a pior forma de dublê que existe;
 *   • `update` escreve CEGO, como o Postgres faz: o `data` já vem calculado;
 *   • `updateMany` re-avalia o `where` contra a linha VIVA no instante da
 *     escrita. É a mecânica do READ COMMITTED que `avancarLastMessageAt`
 *     explora: a segunda transação bloqueia no lock da linha e, ao acordar,
 *     confere a condição contra a versão já commitada pela primeira.
 *
 * O resto (RLS, lock, isolamento de verdade) não é pergunta deste arquivo — é
 * de `packages/db/test`, contra banco.
 */

interface ChamadoFalso {
  id: string;
  tenantId: string;
  openedByUserId: string;
  category: "PROBLEMA" | "SUGESTAO" | "DUVIDA" | "COBRANCA";
  subject: string;
  status: "ABERTO" | "EM_ANDAMENTO" | "RESPONDIDO" | "FECHADO";
  lastMessageAt: Date;
  createdAt: Date;
}

/** O `where` que chegou a um `updateMany` — o critério 2 se lê aqui. */
interface GuardaDaEscrita {
  id?: string;
  lastMessageAt?: { lt?: Date };
}

const h = vi.hoisted(() => ({
  ctx: {
    userId: "u_medico",
    tenantId: "org_1",
    memberRole: "MEDICO",
    role: "MEDICO",
  },
  chamados: [] as ChamadoFalso[],
  mensagens: [] as { ticketId: string; body: string; createdAt: Date }[],
  /** Carimbo de cada mensagem POR CORPO — a ordem de gravação é o que varia. */
  relogioPorCorpo: {} as Record<string, Date>,
  /** Todo `where` que passou por um `updateMany` de chamado, na ordem. */
  guardas: [] as GuardaDaEscrita[],
  /**
   * ☠️ A MUTAÇÃO, EXECUTADA EM VEZ DE PROMETIDA (critério 2).
   *
   * Ligado, o dublê IGNORA a condição do `where` e escreve sempre — que é
   * exatamente o código com a guarda apagada. O teste que a liga afirma que a
   * corrida VOLTA; é assim que este arquivo prova que sabe distinguir os dois
   * mundos, em vez de pedir confiança.
   */
  condicaoSqlApagada: false,
  /** Pausa injetada DEPOIS da leitura do chamado, uma vez só. */
  pausarNaProximaLeitura: null as null | (() => Promise<void>),
  seq: 0,
}));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/server", () => ({ after: (fn: () => Promise<unknown>) => void fn() }));
vi.mock("@/lib/app-context", () => ({ requireAppContext: async () => h.ctx }));
vi.mock("@/lib/rate-limit", () => ({ rateLimit: () => true }));
vi.mock("@/lib/email", () => ({ sendEmail: async () => {} }));
vi.mock("@/lib/observability", () => ({
  captureIssue: async () => {},
  log: { suporte: { info: () => {}, error: () => {} } },
}));

/**
 * O DUBLÊ DO BANCO, registrado em TRÊS especificadores — a mesma razão de
 * `support-admin-reply.test.ts`.
 *
 * A resposta do PAINEL mora em `@repo/db/support-reply`, que importa `prisma` de
 * `@repo/db/client` e `withTenant` de `@repo/db/tenant` — os módulos reais, não
 * o índice. Mockar só `@repo/db` deixaria o `PrismaClient` de verdade subir. O
 * índice continua mockado porque a action da clínica lê `withTenant` de lá.
 *
 * ⚠️ Os dois lados dividem o MESMO `tx` de propósito: é essa partilha que faz o
 * cruzamento clínica × painel ser um cruzamento de verdade, sobre a mesma linha.
 */
const db = vi.hoisted(() => {
  const linhaViva = (id: string): ChamadoFalso | undefined =>
    h.chamados.find((t) => t.id === id);

  const tx = {
    supportTicket: {
      findUnique: async ({ where }: { where: { id: string } }) => {
        const linha = linhaViva(where.id);
        if (!linha) return null;
        // CÓPIA: a leitura congela aqui, como no produto. Ver o cabeçalho.
        const instantaneo = { ...linha };
        const pausa = h.pausarNaProximaLeitura;
        if (pausa) {
          h.pausarNaProximaLeitura = null;
          await pausa();
        }
        return instantaneo;
      },
      update: async ({
        where,
        data,
      }: {
        where: { id: string };
        data: Partial<ChamadoFalso>;
      }) => {
        const linha = linhaViva(where.id);
        // Escrita CEGA: o `data` já veio calculado de fora.
        if (linha) Object.assign(linha, data);
        return linha;
      },
      updateMany: async ({
        where,
        data,
      }: {
        where: GuardaDaEscrita;
        data: Partial<ChamadoFalso>;
      }) => {
        h.guardas.push(where);
        const linha = where.id ? linhaViva(where.id) : undefined;
        if (!linha) return { count: 0 };
        /*
         * A RE-AVALIAÇÃO. O `lt` é conferido contra `linha`, que é o estado
         * VIVO — não contra o que quem chamou tinha lido. É esta linha que o
         * `condicaoSqlApagada` desliga.
         */
        const limite = where.lastMessageAt?.lt;
        if (!h.condicaoSqlApagada && limite && !(linha.lastMessageAt < limite)) {
          return { count: 0 };
        }
        Object.assign(linha, data);
        return { count: 1 };
      },
    },
    supportMessage: {
      create: async ({ data }: { data: { ticketId: string; body: string } }) => {
        const createdAt =
          h.relogioPorCorpo[data.body] ?? new Date("2026-08-17T09:00:00.000Z");
        const linha = { id: `m_${(h.seq += 1)}`, ...data, createdAt };
        h.mensagens.push(linha);
        return linha;
      },
      findMany: async () => [],
    },
    auditLog: { create: async ({ data }: { data: unknown }) => data },
    // Só o que a resposta do PAINEL escreve a mais (aviso in-app).
    notification: {
      findUnique: async () => null,
      delete: async () => ({}),
      create: async ({ data }: { data: unknown }) => data,
    },
  };

  // Sem rollback e sem isolamento: o entrelaçamento deste arquivo é explícito
  // (o portão), então simular MVCC só esconderia o que se mede.
  const withTenant = async <T,>(_t: string, fn: (t: typeof tx) => Promise<T>) => fn(tx);
  const prisma = {
    user: { findMany: async () => [] },
    // O destinatário do e-mail do painel: presente, para o caminho seguir
    // inteiro. O e-mail em si é irrelevante aqui — o que se mede é a escrita.
    member: { findFirst: async () => ({ id: "mb_1" }) },
    organization: { findUnique: async () => ({ name: "Clínica Aurora" }) },
    $queryRaw: async () => [{ email: "medico@clinica.test" }],
  };
  return { tx, withTenant, prisma };
});

vi.mock("@repo/db", () => ({ withTenant: db.withTenant, prisma: db.prisma }));
vi.mock("@repo/db/client", () => ({ prisma: db.prisma }));
vi.mock("@repo/db/tenant", () => ({ withTenant: db.withTenant }));

const { replySupportTicket } = await import("@/lib/actions/support");
const { recordAdminSupportReply } = await import("@/lib/support-service");

const T0 = new Date("2026-08-17T10:00:00.000Z");
const MAIS_VELHA = new Date("2026-08-17T11:00:00.000Z");
const MAIS_NOVA = new Date("2026-08-17T12:00:00.000Z");

const CORPO_VELHA = "A resposta que LE primeiro e escreve por ultimo.";
const CORPO_NOVA = "A resposta que atravessa inteira no meio da outra.";

function semearChamado(over: Partial<ChamadoFalso> = {}): ChamadoFalso {
  const linha: ChamadoFalso = {
    id: `t_${(h.seq += 1)}`,
    tenantId: "org_1",
    openedByUserId: "u_medico",
    category: "PROBLEMA",
    subject: "Assunto",
    status: "ABERTO",
    lastMessageAt: T0,
    createdAt: new Date("2026-08-17T09:00:00.000Z"),
    ...over,
  };
  h.chamados.push(linha);
  return linha;
}

/**
 * Entrelaça as duas respostas: a "mais velha" LÊ e fica segurada; a "mais nova"
 * atravessa inteira e commita; só então a mais velha escreve, com a leitura já
 * obsoleta em mãos.
 *
 * Devolve o que o dublê enxergou no meio do caminho, para o teste poder afirmar
 * que o entrelaçamento ACONTECEU — sem isso, um dublê que serializasse por
 * acidente daria verde sem provar nada.
 */
async function entrelacar(ticketId: string, reabrir = false) {
  let liberarAMaisVelha!: () => void;
  const portao = new Promise<void>((resolve) => {
    liberarAMaisVelha = resolve;
  });
  let sinalizarLeitura!: () => void;
  const aMaisVelhaJaLeu = new Promise<void>((resolve) => {
    sinalizarLeitura = resolve;
  });

  h.pausarNaProximaLeitura = async () => {
    sinalizarLeitura();
    await portao;
  };

  const maisVelha = replySupportTicket({ ticketId, body: CORPO_VELHA, reabrir });
  await aMaisVelhaJaLeu;

  const nova = await replySupportTicket({ ticketId, body: CORPO_NOVA, reabrir });
  const noMeioDoCaminho = h.chamados.find((t) => t.id === ticketId)?.lastMessageAt;

  liberarAMaisVelha();
  const velha = await maisVelha;

  return { nova, velha, noMeioDoCaminho };
}

beforeEach(() => {
  h.ctx = { userId: "u_medico", tenantId: "org_1", memberRole: "MEDICO", role: "MEDICO" };
  h.chamados = [];
  h.mensagens = [];
  h.guardas = [];
  h.relogioPorCorpo = { [CORPO_VELHA]: MAIS_VELHA, [CORPO_NOVA]: MAIS_NOVA };
  h.condicaoSqlApagada = false;
  h.pausarNaProximaLeitura = null;
  h.seq = 0;
});

/* ── Critério 1: duas respostas concorrentes não fazem o carimbo retroceder ── */

describe("B65 — duas respostas ENTRELAÇADAS no mesmo chamado", () => {
  it("a que commita por último, com leitura obsoleta, NÃO puxa o carimbo para trás", async () => {
    const t = semearChamado({ lastMessageAt: T0 });

    const { nova, velha, noMeioDoCaminho } = await entrelacar(t.id);

    // As duas respostas deram certo: a guarda no banco não pode custar a
    // gravação da mensagem — ela decide só o carimbo da thread.
    expect(nova.ok).toBe(true);
    expect(velha.ok).toBe(true);
    expect(h.mensagens.map((m) => m.body).sort()).toEqual(
      [CORPO_NOVA, CORPO_VELHA].sort(),
    );

    // O entrelaçamento ACONTECEU: a mais nova commitou enquanto a outra
    // segurava a leitura de T0.
    expect(noMeioDoCaminho).toEqual(MAIS_NOVA);

    // E o desfecho: 12h, não 11h. Com a comparação em memória, a última a
    // commitar gravaria max(T0, 11h) = 11h e a fila do painel andaria para trás.
    expect(h.chamados[0]?.lastMessageAt).toEqual(MAIS_NOVA);
  });

  /**
   * A REABERTURA é o outro ponto de escrita do B65 e mora na MESMA action —
   * mas por um caminho diferente (`aceitaRespostaDoUsuario` recusaria sem o
   * `reabrir`). Um chamado fechado que reabre é exatamente quando a clínica e o
   * painel se cruzam, então a corrida vale igual.
   */
  it("na REABERTURA vale o mesmo: o carimbo fica com a mensagem mais recente", async () => {
    const t = semearChamado({ lastMessageAt: T0, status: "FECHADO" });

    const { nova, velha } = await entrelacar(t.id, true);

    expect(nova.ok).toBe(true);
    expect(velha.ok).toBe(true);
    expect(h.chamados[0]?.lastMessageAt).toEqual(MAIS_NOVA);
    // Reabriu de verdade — o desfecho do carimbo não pode ter custado o status.
    expect(h.chamados[0]?.status).not.toBe("FECHADO");
  });

  /**
   * O empate não escreve, e isso é de propósito: `lt` é ESTRITO. Reescrever o
   * mesmo instante seria uma escrita a mais na linha mais disputada do canal,
   * sem mudar nada. O que importa para a fila é o valor final.
   */
  it("empate no relógio deixa o carimbo onde está (a guarda é `lt`, estrita)", async () => {
    const t = semearChamado({ lastMessageAt: MAIS_NOVA });
    h.relogioPorCorpo = { ...h.relogioPorCorpo, [CORPO_NOVA]: MAIS_NOVA };

    const r = await replySupportTicket({ ticketId: t.id, body: CORPO_NOVA });

    expect(r.ok).toBe(true);
    expect(h.chamados[0]?.lastMessageAt).toEqual(MAIS_NOVA);
  });
});

/* ── Critério 2: a comparação é do BANCO, e apagá-la reprova ──────────────── */

describe("B65 — a comparação acontece no banco", () => {
  it("a escrita do carimbo leva a condição `lastMessageAt < $novo` no `where`", async () => {
    const t = semearChamado({ lastMessageAt: T0 });

    await replySupportTicket({ ticketId: t.id, body: CORPO_NOVA });

    // Não é grep de fonte (lição do B343): é o `where` que o Prisma REALMENTE
    // recebeu. Comentário nenhum casa com isto.
    expect(h.guardas).toHaveLength(1);
    expect(h.guardas[0]).toEqual({ id: t.id, lastMessageAt: { lt: MAIS_NOVA } });
  });

  /**
   * ☠️ MUTAÇÃO EXECUTADA, e o que ela prova (e o que NÃO prova).
   *
   * Aqui o dublê passa a ignorar a condição do `where` — é o código com a
   * guarda apagada, e nada mais. O desfecho volta a ser 11h, o defeito do B65.
   *
   * ⚠️ ISTO NÃO É UMA ESPECIFICAÇÃO DE COMPORTAMENTO DESEJADO. É a prova de que
   * o teste do critério 1 sabe distinguir os dois mundos: se a corrida NÃO
   * voltasse com a guarda desligada, aquele verde ali em cima não valeria nada,
   * porque estaria passando por outro motivo qualquer.
   *
   * A asserção sobre `h.guardas` é a que impede este caso de virar uma trava
   * que AFIRMA o defeito: com a comparação de volta para a memória, nenhum
   * `updateMany` acontece, a lista fica vazia e ESTE teste reprova junto com o
   * outro.
   */
  it("com a condição APAGADA a corrida volta — é assim que se sabe que o teste mede", async () => {
    const t = semearChamado({ lastMessageAt: T0 });
    h.condicaoSqlApagada = true;

    const { noMeioDoCaminho } = await entrelacar(t.id);

    expect(noMeioDoCaminho).toEqual(MAIS_NOVA);
    // A escrita passou por `updateMany` (senão a comparação voltou para a
    // memória, e aí o problema é outro — e maior).
    expect(h.guardas).toHaveLength(2);
    // Sem a guarda, a leitura obsoleta ganha: o chamado volta no tempo.
    expect(h.chamados[0]?.lastMessageAt).toEqual(MAIS_VELHA);
  });
});

/* ── O cruzamento que o B65 nomeia: a clínica e o PAINEL ao mesmo tempo ───── */

/**
 * ☠️ ESTE É O CENÁRIO DO REGISTRO DO BUG, palavra por palavra: "a clínica
 * respondendo enquanto o admin responde, que é o cruzamento mais provável agora
 * que a fila do painel existe".
 *
 * Ele importa mais que os anteriores por um motivo que os outros não têm: os
 * dois lados eram assimétricos. O painel foi consertado no sprint 3 do
 * SPEC-ADMIN-OPERACAO e a clínica ficou com o `Math.max` em memória por dez
 * dias. Um teste que só exercita um lado não enxerga assimetria nenhuma — foi
 * exatamente assim que ela sobreviveu a duas suítes verdes.
 *
 * As duas respostas escrevem na MESMA linha, pelo mesmo `tx`, e a única coisa
 * que decide o desfecho é os dois usarem a mesma receita.
 */
describe("B65 — a clínica e o painel respondendo ao mesmo tempo", () => {
  const CORPO_DO_PAINEL = "Resposta do suporte da Zyma, com dez caracteres ou mais.";

  it("a clínica LÊ, o painel responde inteiro no meio, e o carimbo fica com o painel", async () => {
    const t = semearChamado({ lastMessageAt: T0 });
    h.relogioPorCorpo = {
      [CORPO_VELHA]: MAIS_VELHA,
      [CORPO_DO_PAINEL]: MAIS_NOVA,
    };

    let liberar!: () => void;
    const portao = new Promise<void>((resolve) => {
      liberar = resolve;
    });
    let sinalizar!: () => void;
    const aClinicaJaLeu = new Promise<void>((resolve) => {
      sinalizar = resolve;
    });
    h.pausarNaProximaLeitura = async () => {
      sinalizar();
      await portao;
    };

    const daClinica = replySupportTicket({ ticketId: t.id, body: CORPO_VELHA });
    await aClinicaJaLeu;

    const doPainel = await recordAdminSupportReply({
      tenantId: "org_1",
      ticketId: t.id,
      adminUserId: "adm_1",
      body: CORPO_DO_PAINEL,
    });
    expect(doPainel.ok).toBe(true);

    liberar();
    expect((await daClinica).ok).toBe(true);

    // As duas mensagens estão na thread — nenhuma resposta foi perdida.
    expect(h.mensagens).toHaveLength(2);
    // E o carimbo é o da mais recente, que é a do painel.
    expect(h.chamados[0]?.lastMessageAt).toEqual(MAIS_NOVA);
  });

  /**
   * ⚠️ ESTE CASO NÃO DISCRIMINA, E ISSO ESTÁ ESCRITO DE PROPÓSITO — medido na
   * mutação de 17/08: com a comparação de volta para a memória no lado da
   * clínica, ele continua VERDE.
   *
   * O motivo é a assimetria que o B65 era: aqui quem commita por último é o
   * PAINEL, e o painel já comparava no banco desde o sprint 3 — a guarda dele
   * segura a leitura obsoleta sozinha. Trocada a ordem, o defeito reaparece, e é
   * o caso de cima que o pega.
   *
   * Ele fica porque a simetria é a garantia: se um dia alguém "otimizar" o lado
   * do painel de volta para memória, este é o caso que reprova. Fica ROTULADO
   * porque teste que parece guarda e não é vale menos que zero — dá a alguém a
   * impressão de cobertura que não existe.
   */
  it("na ordem inversa vale igual: o painel lê primeiro e a clínica atravessa", async () => {
    const t = semearChamado({ lastMessageAt: T0 });
    // Agora quem carrega a mensagem MAIS NOVA é a clínica.
    h.relogioPorCorpo = {
      [CORPO_NOVA]: MAIS_NOVA,
      [CORPO_DO_PAINEL]: MAIS_VELHA,
    };

    let liberar!: () => void;
    const portao = new Promise<void>((resolve) => {
      liberar = resolve;
    });
    let sinalizar!: () => void;
    const oPainelJaLeu = new Promise<void>((resolve) => {
      sinalizar = resolve;
    });
    h.pausarNaProximaLeitura = async () => {
      sinalizar();
      await portao;
    };

    const doPainel = recordAdminSupportReply({
      tenantId: "org_1",
      ticketId: t.id,
      adminUserId: "adm_1",
      body: CORPO_DO_PAINEL,
    });
    await oPainelJaLeu;

    const daClinica = await replySupportTicket({ ticketId: t.id, body: CORPO_NOVA });
    expect(daClinica.ok).toBe(true);

    liberar();
    expect((await doPainel).ok).toBe(true);

    expect(h.mensagens).toHaveLength(2);
    expect(h.chamados[0]?.lastMessageAt).toEqual(MAIS_NOVA);
  });
});
