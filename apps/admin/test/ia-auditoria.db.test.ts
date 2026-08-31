// @vitest-environment node
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

/**
 * ☠️ "SEM AUDITORIA, SEM DADO" — CONTRA A `AdminAuditLog` DE VERDADE
 * (invariante 8, `AC-7.1.7`).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * POR QUE ESTE ARQUIVO EXISTE: AS TRÊS PROVAS ANTERIORES CAÍAM JUNTAS
 *
 * O `evaluator` reprovou a 1ª rodada do sprint 7 movendo o `recordAdminAudit`
 * de ANTES para DEPOIS dos quatro `groupBy` dentro de `readPainelDeIa`.
 * Resultado: `apps/admin` **1294/1294 verde** e `ia-leitura.db` **12/12 verde**.
 * As três coisas que eu tinha oferecido como prova falharam pela mesma razão —
 * **nenhuma tocava a função de produção**:
 *
 *   1. `ia-borda-auditada.test.ts` dubla `@/lib/business-data-access` INTEIRA.
 *      É o próprio dublê que empurra "auditoria" antes de "leitura" no log — ele
 *      reproduz a ordem que afirma medir. (Continua valendo para o que ele de
 *      fato cobre: a fiação da action, o fail-closed e o período.)
 *   2. o caso que lê o FONTE detecta a REMOÇÃO da chamada e nada mais — o
 *      docblock dele já dizia, com estas palavras, que *"movê-la para depois da
 *      consulta sobrevive a ela"*.
 *   3. o caso `.db` que estava tagueado para este criterion tem
 *      `vi.mock("@/lib/admin-audit")` no topo do arquivo. Ele não podia dizer
 *      nada sobre auditoria; o que prova (agregado, nunca `refId`) é real, mas é
 *      o alvo da D153. A tag estava no criterion errado e foi movida.
 *
 * ⚠️ **É a MESMA mutação que o `AGENTS.md` registra como sobrevivente no sprint
 * 10 do admin, com 972 testes verdes.** Duas vezes, no mesmo invariante.
 *
 * ⛔ Aqui NÃO há dublê de `@/lib/admin-audit`. A função de produção escreve na
 * tabela, e o caso lê a tabela.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ A LEITURA DESTE ARQUIVO É A MAIS AMPLA DO PAINEL
 *
 * `readPainelDeIa` atravessa TODAS as clínicas, fora da RLS. Se alguma leitura
 * tinha de deixar rastro, é ela — saber QUEM foi olhar o consumo de toda a base,
 * e quando, é a primeira coisa que uma investigação de acesso pergunta.
 *
 * RUN_DB_TESTS=1 pnpm --filter admin test -- ia-auditoria.db
 */

const aqui = dirname(fileURLToPath(import.meta.url));
/*
 * O `.env` do ADMIN (papel `neondb_owner` em dev), não o do `packages/db`
 * (`zyma_app`). Ver a regra do "Não repetir": papel errado numa tabela com RLS
 * não dá 403 — dá zero, sem erro.
 */
try {
  process.loadEnvFile?.(join(aqui, "..", ".env.local"));
} catch {
  // Ausente: os casos abaixo falham com erro de conexão claro, não em silêncio.
}

const rodar = process.env.RUN_DB_TESTS === "1";

const requireDoDb = createRequire(join(aqui, "..", "..", "..", "packages", "db", "package.json"));
const { PrismaClient } = requireDoDb("@prisma/client") as {
  PrismaClient: new (opts: unknown) => {
    $executeRaw: (s: TemplateStringsArray, ...v: unknown[]) => Promise<number>;
    $executeRawUnsafe: (s: string) => Promise<number>;
    $queryRawUnsafe: <T>(s: string) => Promise<T>;
    $transaction: (fn: (tx: never) => Promise<unknown>, o?: unknown) => Promise<unknown>;
    $disconnect: () => Promise<void>;
    adminAuditLog: {
      findMany: (a: unknown) => Promise<{ action: string; metadata: unknown; createdAt: Date }[]>;
      create: (a: unknown) => Promise<{ createdAt: Date }>;
    };
    adminUser: {
      upsert: (a: unknown) => Promise<unknown>;
      delete: (a: unknown) => Promise<unknown>;
    };
  };
};
const owner = new PrismaClient({ datasources: { db: { url: process.env.DIRECT_URL } } });

const { readPainelDeIa, readPrecosDeIa } = await import("@/lib/business-data-access");

/** Um admin de bancada que não colide com nenhum real. */
const ADMIN = "adm_bancada_auditoria_9999";
/** Período fora da faixa real — não há linha de consumo nele, e não precisa haver. */
const P = "9999-09";

/*
 * ☠️ O ADMIN DE BANCADA PRECISA EXISTIR DE VERDADE — `AdminAuditLog.adminUserId`
 * tem **FK para `AdminUser`**, e a primeira versão deste arquivo apanhou de
 * violação de chave estrangeira nos três casos.
 *
 * ⚠️ E isso é informação sobre o PRODUTO, não sobre a bancada: a trilha não
 * aceita autor que não existe. Um `adminUserId` forjado não entra — o que é o
 * desenho certo para uma tabela cujo valor vem de saber QUEM fez.
 */
async function semearAdmin() {
  await owner.adminUser.upsert({
    where: { id: ADMIN },
    update: {},
    create: {
      id: ADMIN,
      name: "Bancada da auditoria",
      email: `${ADMIN}@bancada.invalid`,
      updatedAt: new Date(),
    },
  });
}

async function limpar() {
  await owner.$executeRaw`DELETE FROM "AdminAuditLog" WHERE "adminUserId" = ${ADMIN}`;
}

/**
 * Espera até o Postgres reportar alguém BLOQUEADO — o sinal de que a leitura
 * chegou à consulta e parou no lock da tabela indicada.
 *
 * ⚠️ Espera por CONDIÇÃO, com teto. Um `sleep` fixo devolveria a fragilidade que
 * este arquivo levou duas tentativas para tirar: em máquina lenta ele mediria
 * antes de a leitura chegar ao lock, e o caso reprovaria código correto.
 */
async function esperarBloqueio(tabela: string, tetoMs = 15_000) {
  const ate = Date.now() + tetoMs;
  while (Date.now() < ate) {
    /*
     * ☠️ O FILTRO POR RELAÇÃO É O PONTO, E A 1ª VERSÃO NÃO O TINHA.
     *
     * Ela recebia `tabela` e não a usava: a consulta era só
     * `wait_event_type = 'Lock' AND state = 'active'`, que é GLOBAL. Quer dizer,
     * qualquer bloqueio alheio no mesmo banco, no mesmo instante, fazia o teste
     * medir antes de a leitura chegar ao lock.
     *
     * O `evaluator` demonstrou com um lock numa tabela sem relação nenhuma com
     * este arquivo (`AdminUser`); a quarta linha eu medi depois, ao consertar:
     *
     *     sem filtro             = 1   ← o helper LIBERARIA
     *     filtrando AiCallUsage  = 0
     *     filtrando AiModelPrice = 0
     *     filtrando AdminUser    = 1   ← a tabela DE FATO travada
     *
     * ⚠️ É a quarta linha que impede o conserto de ser inútil: um filtro que
     * devolvesse 0 SEMPRE também "passaria" nas três primeiras, e aí a espera
     * estouraria o teto em código correto. Ele casa quando deve.
     *
     * ⚠️ O modo de falha do defeito original é falso VERMELHO — com o lock de pé
     * a leitura não termina, então sob a mutação nunca haveria linha para
     * contar. Mas falso vermelho é exatamente o defeito que as duas versões
     * anteriores deste arquivo tinham, e não se repete de propósito.
     *
     * `pg_locks` com `granted = false` diz QUEM está esperando, e o join com
     * `pg_class` diz por qual relação. Uma cláusula, e o parâmetro deixa de ser
     * decoração.
     */
    const [linha] = await owner.$queryRawUnsafe<{ n: bigint }[]>(
      `SELECT count(*)::bigint AS n
         FROM pg_stat_activity a
         JOIN pg_locks l ON l.pid = a.pid AND NOT l.granted
         JOIN pg_class c ON c.oid = l.relation
        WHERE a.wait_event_type = 'Lock'
          AND a.state = 'active'
          AND c.relname = '${tabela}'`,
    );
    if (Number(linha?.n ?? 0) > 0) return;
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error(
    `A leitura nao chegou a bloquear em ${tabela} dentro do teto. Ou o LOCK nao ` +
      "pegou, ou a leitura parou de consultar essa tabela — os dois merecem olhar.",
  );
}

async function trilha() {
  return owner.adminAuditLog.findMany({
    where: { adminUserId: ADMIN },
    select: { action: true, metadata: true, createdAt: true },
    orderBy: { createdAt: "asc" },
  });
}

describe.skipIf(!rodar)("a leitura do painel de IA deixa rastro na trilha real", () => {
  beforeAll(semearAdmin);
  beforeEach(limpar);
  afterAll(async () => {
    await limpar();
    // A FK impede apagar o admin antes das linhas de trilha — nesta ordem.
    await owner.adminUser.delete({ where: { id: ADMIN } }).catch(() => {});
    await owner.$disconnect();
  });

  it("`readPainelDeIa` grava `ai_spend.viewed` com o período @spec:AC-7.1.7", async () => {
    await readPainelDeIa({ adminUserId: ADMIN, periodo: P });

    const linhas = await trilha();
    expect(linhas).toHaveLength(1);
    expect(linhas[0]!.action).toBe("ai_spend.viewed");
    expect(linhas[0]!.metadata).toMatchObject({ period: P, alvo: "painel" });
  });

  it("`readPrecosDeIa` grava a própria leitura @spec:AC-7.1.7", async () => {
    await readPrecosDeIa(ADMIN);

    const linhas = await trilha();
    expect(linhas).toHaveLength(1);
    expect(linhas[0]!.action).toBe("ai_spend.viewed");
    expect(linhas[0]!.metadata).toMatchObject({ alvo: "precos" });
  });

  /**
   * ☠️ A PROVA DA ORDEM, SEM RELÓGIO: PARE A LEITURA E OLHE SE A TRILHA JÁ ESTÁ LÁ.
   *
   * ═══════════════════════════════════════════════════════════════════════════
   * DUAS TENTATIVAS TEMPORAIS FALHARAM ANTES DESTA, E AS DUAS DE JEITOS
   * DIFERENTES — é por isso que o docblock é longo.
   *
   * O que se quer provar: `recordAdminAudit` roda **antes** das consultas. Se
   * rodar depois e a gravação falhar, o dado JÁ FOI LIDO e "sem auditoria, sem
   * dado" (invariante 8) vira letra morta. Chame de **M4** a mutação que move a
   * chamada para depois do `Promise.all`.
   *
   * ⚠️ **1ª tentativa — `carimbo < metade da janela`.** Justificada por "as
   * quatro consultas levam ~200-600ms". A premissa estava errada: os quatro
   * `groupBy` rodam em `Promise.all` e custam **UMA** ida ao banco, não quatro.
   * Com a M4, o carimbo cai em ~50% da janela — em cima do limiar. O `evaluator`
   * mediu 10 amostras COM a mutação e uma caiu em 49,7%: **passaria**.
   *
   * ⚠️ **2ª tentativa — `posicao < uma ida ao banco`**, com a ida e o desvio de
   * relógio calibrados na mesma execução. Melhor: matava a M4 em 5/5. E ainda
   * assim **REPROVAVA CÓDIGO CORRETO** quando o caso rodava SOZINHO, 3/3, com a
   * posição em 3,6-4,4 idas. Causa: numerador e denominador vinham de **pools de
   * conexão diferentes**. O `umaIda` saía do cliente do owner, já morno; a
   * `posicao` saía do cliente da aplicação, e a PRIMEIRA `readPainelDeIa` do
   * processo paga o handshake (~250ms) **dentro do INSERT da auditoria** —
   * janela de 669ms contra 77-115ms depois de morno.
   * ☠️ **O verde dependia da ORDEM DOS CASOS dentro do arquivo**: os dois de cima
   * esquentavam o cliente antes de este medir. Ninguém escreveu isso; foi
   * acidente de arranjo. E a armadilha caía justamente em quem roda o caso
   * sozinho — que é o que se faz ao investigar este invariante.
   *
   * ═══════════════════════════════════════════════════════════════════════════
   * ✅ ESTA VERSÃO NÃO MEDE TEMPO. ELA PARA A LEITURA NO MEIO.
   *
   * `LOCK TABLE "AiCallUsage" IN ACCESS EXCLUSIVE MODE` numa transação do owner
   * bloqueia os `groupBy` (que precisam de ACCESS SHARE) e **não bloqueia** o
   * `INSERT` da auditoria, que vai para outra tabela. Então:
   *
   *   1. o owner tranca `AiCallUsage` e segura;
   *   2. `readPainelDeIa` é disparada SEM `await` — ela vai até onde conseguir;
   *   3. o teste espera o bloqueio APARECER em `pg_stat_activity` — espera por
   *      CONDIÇÃO, nunca `sleep` cego;
   *   4. com a leitura **provadamente parada**, conta as linhas da trilha;
   *   5. solta o lock e deixa tudo terminar.
   *
   * Auditoria ANTES → a linha já está lá com a leitura travada.
   * Auditoria DEPOIS → não está, porque a consulta nem passou.
   *
   * ⛔ Sem limiar, sem relógio, sem skew, sem dublê, sem depender de latência. A
   * leitura não está "provavelmente ainda rodando": está **parada**, porque quem
   * segura o lock é o próprio teste.
   *
   * Medido nos dois lados: árvore limpa **1 linha**, M4 aplicada **0 linhas**.
   *
   * ⚠️ O `timeout` da transação é 25s, acima do default de 5s do Prisma — sem
   * isso a transação que segura o lock morre no meio da medição. E o lock é
   * solto no `finally`: um lock vazado trava a tabela para a suíte inteira.
   */
  it("🔴 a trilha JÁ ESTÁ na tabela enquanto a leitura está PARADA @spec:AC-7.1.7", async () => {
    let soltar!: () => void;
    const podeSoltar = new Promise<void>((r) => {
      soltar = r;
    });
    let travou!: () => void;
    /*
     * ☠️ O APERTO DE MÃO, E A PRIMEIRA VERSÃO NÃO O TINHA.
     *
     * `owner.$transaction(...)` devolve a promessa na hora, mas o `LOCK TABLE`
     * roda depois, de forma assíncrona. Sem esperar por ELE, a leitura era
     * disparada antes de o lock existir, os `groupBy` passavam livres, e o teste
     * reprovava com "a leitura não chegou a bloquear" — código correto, vermelho
     * falso. É o mesmo erro das duas tentativas temporais numa terceira roupa:
     * supor uma ordem em vez de esperar por ela.
     */
    const lockDePe = new Promise<void>((r) => {
      travou = r;
    });

    /*
     * A transação do owner segura o lock até `soltar()`. Ela NÃO é aguardada
     * aqui — o `await` dela vem no fim, depois de a medição terminar.
     */
    const comLock = owner.$transaction(
      async (tx: { $executeRawUnsafe: (s: string) => Promise<unknown> }) => {
        await tx.$executeRawUnsafe('LOCK TABLE "AiCallUsage" IN ACCESS EXCLUSIVE MODE');
        travou();
        await podeSoltar;
      },
      { timeout: 25_000 },
    );

    let linhasDurante: { action: string }[] = [];
    /*
     * ⚠️ A leitura é declarada FORA do `try` para o `finally` conseguir aguardá-la.
     *
     * Achado do `evaluator`: no caminho em que `esperarBloqueio` LANÇA, a leitura
     * em voo nunca era aguardada — o `finally` soltava o lock, a consulta
     * terminava em segundo plano e gravava a linha, que podia correr com o
     * `beforeEach(limpar)` do caso seguinte. Só no caminho de falha, e mesmo
     * assim: teste que suja o vizinho ao falhar transforma um vermelho em dois,
     * e o segundo aponta para o lugar errado.
     */
    let leitura: Promise<unknown> = Promise.resolve();
    try {
      // ⛔ Só dispara a leitura DEPOIS de o lock estar de pé.
      await lockDePe;

      // A leitura de produção, SEM `await`: ela vai bater no lock e parar.
      leitura = readPainelDeIa({ adminUserId: ADMIN, periodo: P }).catch(() => null);

      /*
       * ⚠️ ESPERA POR CONDIÇÃO. `pg_stat_activity` diz quando alguém está
       * esperando por um Lock — é o sinal de que a leitura chegou ao `groupBy` e
       * parou ali. Um `sleep` fixo aqui devolveria o mesmo tipo de fragilidade
       * que as duas tentativas anteriores tinham.
       */
      await esperarBloqueio("AiCallUsage");

      // A PERGUNTA DO CRITERION, com a leitura provadamente parada.
      linhasDurante = await trilha();
    } finally {
      /*
       * ⛔ Sempre, e NESTA ordem: solta o lock, deixa a leitura em voo terminar,
       * só então fecha a transação. Um lock vazado em `AiCallUsage` trava a
       * suíte inteira, e uma leitura solta suja o caso seguinte.
       */
      soltar();
      await leitura.catch(() => {});
      await comLock.catch(() => {});
    }

    expect(
      linhasDurante,
      "A leitura estava PARADA no lock de AiCallUsage e a trilha ainda não tinha " +
        "a linha — quer dizer que a auditoria roda DEPOIS da consulta, e " +
        '"sem auditoria, sem dado" deixou de valer.',
    ).toHaveLength(1);
    expect(linhasDurante[0]!.action).toBe("ai_spend.viewed");
    /*
     * ⚠️ TETO DE 40s, e ele é a soma das partes: a transação que segura o lock
     * tem 25s, a espera pelo bloqueio tem 15s, e a leitura ainda precisa
     * terminar depois de solta. O default de 5s do vitest não cobre isso, e o
     * sintoma é um vermelho por TEMPO num caso que estava certo — que é
     * exatamente a classe de falso vermelho que este arquivo levou três
     * tentativas para eliminar.
     */
  }, 40_000);

  /**
   * A MESMA PROVA PARA `readPrecosDeIa` — achado do `evaluator` na 3ª rodada.
   *
   * ⚠️ A ordem dela não tinha prova de COMPORTAMENTO nenhuma. O que existia era
   * a conferência por fonte do `ia-borda-auditada.test.ts`, e ela fatiava
   * `precos.slice(0, 900)` — a função INTEIRA cabe nesse pedaço, então mover a
   * auditoria para depois do `findMany` sobrevivia à asserção.
   *
   * Peso menor que a do painel (lê preços, não consumo por clínica), e mesmo
   * assim é o invariante 8. A prova é a mesma: trava `AiModelPrice`, dispara a
   * leitura, e pergunta se a trilha já está lá com ela parada.
   */
  it("🔴 `readPrecosDeIa` também audita ANTES de consultar @spec:AC-7.1.7", async () => {
    let soltar!: () => void;
    const podeSoltar = new Promise<void>((r) => {
      soltar = r;
    });
    let travou!: () => void;
    const lockDePe = new Promise<void>((r) => {
      travou = r;
    });

    const comLock = owner.$transaction(
      async (tx: { $executeRawUnsafe: (s: string) => Promise<unknown> }) => {
        await tx.$executeRawUnsafe('LOCK TABLE "AiModelPrice" IN ACCESS EXCLUSIVE MODE');
        travou();
        await podeSoltar;
      },
      { timeout: 25_000 },
    );

    let linhasDurante: { action: string }[] = [];
    /* Fora do `try` pelo mesmo motivo do caso acima: o `finally` precisa aguardar. */
    let leitura: Promise<unknown> = Promise.resolve();
    try {
      await lockDePe;
      leitura = readPrecosDeIa(ADMIN).catch(() => null);
      await esperarBloqueio("AiModelPrice");
      linhasDurante = await trilha();
    } finally {
      soltar();
      await leitura.catch(() => {});
      await comLock.catch(() => {});
    }

    expect(
      linhasDurante,
      "A leitura de precos estava PARADA no lock e a trilha ainda nao tinha a " +
        "linha — a auditoria dela roda DEPOIS da consulta.",
    ).toHaveLength(1);
  }, 40_000);

  /**
   * ⚠️ A PERNA "AUDITORIA CAÍDA = LEITURA NÃO ACONTECE" NÃO MORA AQUI, e a
   * ausência é declarada em vez de encenada.
   *
   * Para sabotar a gravação sem dublar `recordAdminAudit` eu precisaria derrubar
   * a conexão do owner no meio da chamada — e qualquer atalho (dublar o módulo,
   * forjar o erro) reintroduz exatamente o que este arquivo existe para não
   * fazer. Um caso que "provasse" isso com dublê seria a terceira perna caindo
   * junto com as outras duas.
   *
   * Essa metade está no `ia-borda-auditada.test.ts`, que dubla a camada de
   * propósito e prova a ORDEM das operações da ACTION (portão → auditoria →
   * leitura) e o fail-closed dela. ⛔ Os dois arquivos juntos fecham o
   * `AC-7.1.7`; nenhum sozinho.
   */
});
