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
   * ☠️ A MUTAÇÃO QUE O `evaluator` USOU PARA REPROVAR, E É ESTE CASO QUE A MATA.
   *
   * Mover o `recordAdminAudit` para DEPOIS dos quatro `groupBy` não muda nada
   * observável: a trilha continua ganhando a linha, o painel continua devolvendo
   * o número, e todas as suítes continuam verdes. **O que muda é o que acontece
   * quando a gravação falha** — com a auditoria depois, o dado JÁ FOI LIDO, e
   * "sem auditoria, sem dado" vira letra morta.
   *
   * ═══════════════════════════════════════════════════════════════════════════
   * ☠️ A 1ª VERSÃO DESTE CASO ERA MOEDA AO AR, E O `evaluator` MEDIU ISSO
   *
   * Ela afirmava `carimbo < metade da janela`, justificada por *"as quatro
   * consultas levam ~200-600ms"*. **A premissa estava errada**: os quatro
   * `groupBy` rodam em `Promise.all` — custam **UMA** ida ao banco, não quatro.
   * O `INSERT` da auditoria custa outra, da mesma ordem. Então, com a auditoria
   * depois, o carimbo cai em **~50% da janela** — exatamente em cima do limiar.
   *
   * Medido pelo `evaluator`, 10 amostras COM a mutação aplicada:
   *
   *     89,3% · 50,0% · 50,3% · 66,4% · 66,4% · 89,3% · 49,7% · 67,3% · 66,1% · 66,4%
   *                                                     ^^^^^ passaria
   *
   * As reprovações vinham por **0,5 ms · 0 ms · 0,5 ms**. Guarda que vale, e era
   * cara ou coroa.
   *
   * ═══════════════════════════════════════════════════════════════════════════
   * ✅ O LIMIAR CERTO SEPARA **UMA** IDA AO BANCO DE **DUAS**, não metades
   *
   * O que a mutação muda é o NÚMERO DE VIAGENS antes do carimbo:
   *
   *   · auditoria ANTES  → o `INSERT` é a 1ª operação: carimbado no meio da
   *     PRIMEIRA ida, ou seja a ~0,5 ida do início;
   *   · auditoria DEPOIS → uma ida inteira (o `Promise.all`) acontece antes:
   *     carimbado a ~1,5 ida do início.
   *
   * ✅ **MEDIDO, 5 amostras de cada lado, contra o Neon:**
   *
   *     limpo   0,50 · 0,52 · 0,50 · 0,50 · 0,50 ida
   *     mutado  1,51 · 1,57 · 1,49 · 1,53 · 1,49 ida
   *
   * O limiar fica em **UMA ida** — o ponto médio entre os dois grupos, com
   * ~0,48 de margem para cada lado. ⚠️ A primeira tentativa de conserto usou
   * 0,6 e dava 0,08 de margem de um lado contra 0,89 do outro: separava, mas
   * torto. "Menos de uma ida" também se explica melhor — com a auditoria
   * primeiro, o carimbo cai DENTRO da primeira viagem; com ela depois, uma
   * viagem inteira já terminou.
   *
   * ⚠️ E O RELÓGIO É O PROBLEMA SEGUINTE: `createdAt` vem do Postgres e
   * `Date.now()` do processo. A diferença entre os dois é uma constante
   * desconhecida (skew), e ela some da conta porque é **medida na mesma
   * execução**, com um `INSERT` de referência feito pelo owner. Sem isso, a
   * asserção compararia relógios diferentes e o limiar viraria decoração.
   */
  it("🔴 a trilha é gravada ANTES de a leitura terminar @spec:AC-7.1.7", async () => {
    /*
     * (1) CALIBRAÇÃO — uma ida ao banco, e o desvio entre os dois relógios.
     *
     * O `INSERT` de referência é carimbado em algum ponto entre `t0` e `t1`; o
     * melhor palpite é o meio. O erro dessa estimativa é de meia ida, que é
     * justamente a folga que o limiar de 0,6 absorve.
     */
    const t0 = Date.now();
    const ref = await owner.adminAuditLog.create({
      data: {
        adminUserId: ADMIN,
        action: "ai_spend.viewed",
        metadata: { calibracao: true },
      },
      select: { createdAt: true },
    });
    const t1 = Date.now();
    const umaIda = t1 - t0;
    const skew = ref.createdAt.getTime() - (t0 + t1) / 2;

    /*
     * ⚠️ SEM SEPARAÇÃO MENSURÁVEL, O CASO NÃO AFIRMA — ELE FALHA DIZENDO ISSO.
     *
     * Com um banco local de latência quase zero, `umaIda` encolhe até a
     * resolução do relógio e a comparação vira ruído. ⛔ Passar assim mesmo
     * seria aprovação por vácuo — a forma que este arquivo inteiro existe para
     * evitar. Contra o Neon, `umaIda` fica na casa das dezenas de ms.
     */
    expect(
      umaIda,
      `A ida ao banco levou ${umaIda}ms — curta demais para separar UMA viagem ` +
        `de DUAS. Este caso não consegue afirmar nada num banco desta latência.`,
    ).toBeGreaterThanOrEqual(8);

    await limpar();

    // (2) A MEDIÇÃO.
    const inicio = Date.now();
    await readPainelDeIa({ adminUserId: ADMIN, periodo: P });
    const fim = Date.now();

    const linhas = await trilha();
    expect(linhas).toHaveLength(1);

    const carimbo = linhas[0]!.createdAt.getTime();
    // Posição da auditoria dentro da chamada, no relógio do APP (skew removido).
    const posicao = carimbo - skew - inicio;

    // A janela toda, como sanidade: o carimbo está dentro da chamada.
    expect(posicao).toBeGreaterThanOrEqual(-umaIda);
    expect(posicao).toBeLessThanOrEqual(fim - inicio + umaIda);

    /*
     * ☠️ A ASSERÇÃO QUE DISCRIMINA. Auditoria antes ≈ 0,5 ida; depois ≈ 1,5.
     * A mensagem carrega os números medidos porque, quando ela reprovar, quem
     * ler precisa saber se pegou a mutação ou se a bancada ficou lenta.
     */
    expect(
      posicao,
      `A auditoria foi carimbada a ${posicao.toFixed(0)}ms do início (${(posicao / umaIda).toFixed(2)} ` +
        `ida), e uma ida ao banco custa ${umaIda}ms. Com a auditoria ANTES isso fica em ~0,50 ida; ` +
        `DEPOIS dos groupBy, em ~1,50. Passou de UMA ida — a leitura aconteceu antes do registro.`,
    ).toBeLessThan(umaIda);
  });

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
