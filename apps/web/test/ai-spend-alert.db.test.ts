// @vitest-environment node
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * O ALERTA DE TETO DE GASTO DE IA, CONTRA O BANCO DE VERDADE (sprint 7, feature
 * 7.4 — D130/D154).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ POR QUE ESTE ARQUIVO É `.db` E NÃO PODERIA SER DE MESA
 *
 * A idempotência do `AC-7.4.1` **não mora no código** — mora no
 * `@@unique([period, threshold])` de `AiSpendAlert`. Um teste com dublê de
 * Prisma provaria que `avisarSeCruzouOTeto` chama `createMany` com
 * `skipDuplicates`, que é a forma que EU escrevi; ele não prova nada sobre o que
 * o Postgres faz com a segunda chamada.
 *
 * É a regra do "Não repetir", com lastro de DUAS ocorrências: a `ClientePurga`
 * tinha teste, tinha dublê, e descrevia um cliente que não compilava; a
 * `rejeitarPropostaPendente` era exercitada só pelo dublê do cartão e, contra o
 * banco, TRÊS guardas sobreviviam à mutação. **Dublê cobre a fiação; o contrato
 * do colaborador precisa de um caso contra ele mesmo.**
 *
 * ⚠️ E a mutação que este arquivo mata é a que mais engana: apagar o
 * `skipDuplicates` (ou o UNIQUE) não deixa nenhuma suíte vermelha por si — só
 * transforma o alerta num e-mail por chamada de IA depois que o teto for
 * cruzado, o que ninguém descobre até a caixa de entrada de três sócios encher.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ O QUE ESTE ARQUIVO **NÃO** PROVA, e está escrito para ninguém achar que sim
 *
 * A CAIXA DE ENTRADA. O envio é dublado (`sendEmail`), e é assim de propósito:
 * a superfície de teste declarada na SPEC é *"`apps/web/lib/ai-usage.ts` e o
 * `EmailPort` com o adapter stub — não a caixa de entrada"*. O que se prova aqui
 * é QUANTAS vezes o envio foi pedido, com que assunto, e que o cruzamento fica
 * registrado mesmo quando ele falha.
 *
 * RUN_DB_TESTS=1 pnpm --filter web test -- ai-spend-alert.db
 */

import { createRequire } from "node:module";

const aqui = dirname(fileURLToPath(import.meta.url));
try {
  process.loadEnvFile?.(join(aqui, "..", "..", "..", "packages", "db", ".env"));
} catch {
  // Ausente: os casos abaixo falham com erro de conexão claro, não em silêncio.
}

const rodar = process.env.RUN_DB_TESTS === "1";

/*
 * ⚠️ O DUBLÊ DO E-MAIL É REGISTRADO ANTES DO IMPORT do módulo sob teste — ele
 * importa `sendEmail` no topo, e um `vi.mock` depois do import pegaria a
 * referência já resolvida. É o mesmo cuidado da chave do Stripe no
 * `assistant-franquia.db`.
 */
const enviados: { to: string; subject: string; text: string }[] = [];
let falharEnvio: "nao" | "erro" | "pendura" = "nao";

vi.mock("@/lib/email", () => ({
  sendEmail: async (mensagem: { to: string; subject: string; text: string }) => {
    if (falharEnvio === "erro") throw new Error("Resend fora do ar");
    if (falharEnvio === "pendura") {
      // Mais que o teto de 5s do módulo — a sabotagem do AC-7.4.7.
      await new Promise((r) => setTimeout(r, 30_000));
    }
    enviados.push(mensagem);
  },
}));

/*
 * ⚠️ A OBSERVABILIDADE É DUBLADA PORQUE ELA É A ÚNICA SAÍDA DE DUAS GARANTIAS,
 * e o sensor de discriminação foi quem mostrou isso.
 *
 * Duas mutações sobreviveram à primeira versão deste arquivo:
 *
 *   · `skipDuplicates: false` — o comportamento VISÍVEL não muda (continua um
 *     e-mail só), porque o `P2002` cai no `catch` do laço. O que muda é o custo:
 *     depois que o teto passa de 75%, TODA leitura do gasto até o fim do mês
 *     lança e captura uma exceção. Centenas de erros por mês no Sentry sobre um
 *     comportamento que é o esperado — e o Sentry deixa de ser lido.
 *   · o `expirou` do teto de envio — ele só decide QUAL linha de log sai.
 *
 * ⛔ Sem asserir a observabilidade, as duas guardas ficariam sem valor
 * demonstrado — e a régua desta casa é que isso vira D* registrado, não fica no
 * limbo. Aqui elas têm valor e passam a ter prova.
 */
const capturados: { msg: string; erro: unknown }[] = [];
const avisos: { msg: string; campos?: unknown }[] = [];
vi.mock("@/lib/observability", () => ({
  captureIssue: async (_canal: unknown, msg: string, erro: unknown) => {
    capturados.push({ msg, erro });
  },
  log: {
    assistant: {
      warn: (msg: string, campos?: unknown) => avisos.push({ msg, campos }),
      info: () => {},
      error: () => {},
    },
  },
}));

const { prisma } = await import("@repo/db");
const { avisarSeCruzouOTeto } = await import("@/lib/ai-spend-alert");

/*
 * ☠️ O CLIENTE DE OWNER EXISTE PORQUE O MURO É REAL, E A PRIMEIRA RODADA DESTE
 * ARQUIVO PROVOU ISSO — reprovando.
 *
 * A limpeza começou usando o `prisma` do app e apanhou de
 * `42501: permission denied for table AiSpendAlert` no `DELETE`. Não é
 * inconveniência de bancada: é a migration `20260823120000` funcionando. O
 * `zyma_app` tem `SELECT, INSERT` e nada mais, porque um runtime que pudesse
 * APAGAR a linha de "já avisei" mandaria o e-mail de novo a cada chamada.
 *
 * ⚠️ Então o owner é emprestado SÓ para a limpeza. Todo o INSERT abaixo continua
 * passando pelo papel do app — é ele que precisa ser exercitado, e é o mesmo
 * desenho do `assistant-franquia.db.test.ts`.
 *
 * ⚠️ `@prisma/client` não é dependência declarada de `apps/web`: ele chega por
 * `@repo/db`, e sob pnpm o resolvedor do vite não o acha a partir daqui.
 */
const requireDoDb = createRequire(join(aqui, "..", "..", "..", "packages", "db", "package.json"));
const { PrismaClient } = requireDoDb("@prisma/client") as {
  PrismaClient: new (opts: unknown) => {
    $executeRaw: (s: TemplateStringsArray, ...v: unknown[]) => Promise<number>;
    $disconnect: () => Promise<void>;
  };
};
const owner = new PrismaClient({ datasources: { db: { url: process.env.DIRECT_URL } } });

/** Teto de R$ 500,00 — 50.000 centavos, 500.000.000 micros. */
const TETO_CENTAVOS = 50_000;
const TETO_MICROS = TETO_CENTAVOS * 10_000;

/**
 * Períodos de teste FORA da faixa real, e o ano é o ponto.
 *
 * `9999-01` nunca vai colidir com um período de produção nem com outro caso, e a
 * limpeza do `afterEach` consegue apagar tudo por prefixo sem risco de levar
 * junto uma linha de verdade. ⚠️ Não use o mês corrente: o produto grava nele.
 */
const P1 = "9999-01";
const P2 = "9999-02";

async function limpar() {
  // `deleteMany` pelo prefixo dos períodos de bancada, com o papel do owner
  // (DIRECT_URL): ver o docblock do `owner` — o `zyma_app` tem DELETE
  // revogado nesta tabela, que é o que o AC-7.4.1 depende para valer.
  await owner.$executeRaw`DELETE FROM "AiSpendAlert" WHERE "period" LIKE '9999-%'`;
}

async function linhasDe(periodo: string) {
  return prisma.aiSpendAlert.findMany({
    where: { period: periodo },
    select: { threshold: true, spentMicros: true, budgetCents: true },
    orderBy: { threshold: "asc" },
  });
}

describe.skipIf(!rodar)("o teto de IA avisa antes de matar", () => {
  beforeEach(async () => {
    enviados.length = 0;
    capturados.length = 0;
    avisos.length = 0;
    falharEnvio = "nao";
    await limpar();
  });

  afterEach(async () => {
    await limpar();
  });

  afterAll(async () => {
    await owner.$disconnect();
    await prisma.$disconnect();
  });

  it("cruzar 75% dispara UM e-mail; a chamada seguinte no mesmo mês não dispara outro @spec:AC-7.4.1", async () => {
    const gasto = Math.round(TETO_MICROS * 0.8);

    await avisarSeCruzouOTeto(P1, gasto, TETO_CENTAVOS);
    expect(enviados).toHaveLength(1);

    // A segunda chamada é o caso REAL: o gate do teto roda a cada recálculo do
    // gasto, ou seja, uma vez por minuto até o fim do mês.
    await avisarSeCruzouOTeto(P1, gasto + 1, TETO_CENTAVOS);
    await avisarSeCruzouOTeto(P1, gasto + 2, TETO_CENTAVOS);

    expect(enviados).toHaveLength(1);
    // A asserção POSITIVA ao lado da negativa: sem ela, "não mandou de novo"
    // passaria por o cruzamento nunca ter sido registrado.
    expect(await linhasDe(P1)).toEqual([
      { threshold: 75, spentMicros: gasto, budgetCents: TETO_CENTAVOS },
    ]);

    /*
     * 🔴 E A REPETIÇÃO É SILENCIOSA — nenhuma exceção capturada.
     *
     * Sem `skipDuplicates`, o segundo INSERT lança `P2002` e o comportamento
     * visível continua idêntico (um e-mail só). O que muda é o RUÍDO: a partir
     * do momento em que o teto passa de 75%, cada leitura do gasto até o fim do
     * mês vira um erro no Sentry sobre algo perfeitamente esperado. Alarme que
     * dispara sem incidente é como o alarme deixa de ser lido.
     */
    expect(capturados).toEqual([]);

    /*
     * 🔴 E O CAMINHO FELIZ NÃO ANUNCIA ESTOURO. O sensor derrubou o
     * `let expirou = false` para `true` e a suíte ficava verde: TODO envio
     * bem-sucedido passava a registrar "estourou o tempo de envio". O log
     * mentiria sobre o único caso que ele existe para distinguir, e quem lesse
     * a linha concluiria que o alerta nunca chega.
     */
    expect(avisos.map((a) => a.msg)).not.toContain(
      "o alerta de teto de IA estourou o tempo de envio",
    );
  });

  it("cruzar 95% dispara um SEGUNDO e-mail, distinto no assunto e no corpo @spec:AC-7.4.2", async () => {
    await avisarSeCruzouOTeto(P1, Math.round(TETO_MICROS * 0.8), TETO_CENTAVOS);
    await avisarSeCruzouOTeto(P1, Math.round(TETO_MICROS * 0.96), TETO_CENTAVOS);

    expect(enviados).toHaveLength(2);
    expect(enviados[0]!.subject).not.toBe(enviados[1]!.subject);
    expect(enviados[0]!.text).not.toBe(enviados[1]!.text);

    // "está acabando" × "vai parar agora": o segundo precisa dizer o que
    // acontece em 100%, senão ele é lido como repetição do primeiro.
    expect(enviados[1]!.subject).toContain("para em 100%");
    expect(enviados[1]!.text).toMatch(/desligado para TODAS as clínicas/i);
    expect(enviados[0]!.subject).not.toContain("para em 100%");
  });

  /**
   * ☠️ O CASO ALTERNATIVO MAIS FÁCIL DE ESQUECER, e o que separa esta
   * implementação de um `if (gasto >= 95%)`.
   */
  it("🔴 pular de 60% para 97% numa chamada só dispara os DOIS e-mails @spec:AC-7.4.2", async () => {
    await avisarSeCruzouOTeto(P1, Math.round(TETO_MICROS * 0.6), TETO_CENTAVOS);
    expect(enviados).toHaveLength(0);

    await avisarSeCruzouOTeto(P1, Math.round(TETO_MICROS * 0.97), TETO_CENTAVOS);

    expect(enviados).toHaveLength(2);
    // E na ORDEM dos fatos: 75 antes de 95.
    expect((await linhasDe(P1)).map((l) => l.threshold)).toEqual([75, 95]);
  });

  it("mês novo rearma os dois limiares — dois meses seguidos contam 4 envios @spec:AC-7.4.3", async () => {
    await avisarSeCruzouOTeto(P1, Math.round(TETO_MICROS * 0.99), TETO_CENTAVOS);
    await avisarSeCruzouOTeto(P2, Math.round(TETO_MICROS * 0.99), TETO_CENTAVOS);

    expect(enviados).toHaveLength(4);
    expect((await linhasDe(P1)).map((l) => l.threshold)).toEqual([75, 95]);
    expect((await linhasDe(P2)).map((l) => l.threshold)).toEqual([75, 95]);
  });

  /**
   * 🔴 A forma do B370 e da D80: `gasto >= teto * 0.75` com `teto` ausente é
   * `gasto >= 0`, sempre verdadeiro. A franquia que não existe passaria a gritar
   * que está acabando com gasto ZERO.
   */
  it("🔴 sem teto configurado não há alerta, e não há erro @spec:AC-7.4.4", async () => {
    await expect(avisarSeCruzouOTeto(P1, TETO_MICROS * 10, null)).resolves.toBeUndefined();
    expect(enviados).toHaveLength(0);
    expect(await linhasDe(P1)).toEqual([]);
  });

  it("🔴 envio falhando NÃO esconde que o teto foi cruzado @spec:AC-7.4.5", async () => {
    falharEnvio = "erro";
    const gasto = Math.round(TETO_MICROS * 0.8);

    await expect(avisarSeCruzouOTeto(P1, gasto, TETO_CENTAVOS)).resolves.toBeUndefined();

    expect(enviados).toHaveLength(0);
    // A falha do provedor é CAPTURADA, não engolida: alguém precisa descobrir
    // que três sócios não souberam que o teto estava perto.
    expect(capturados.map((c) => c.msg)).toContain("o alerta de teto de IA não foi enviado");
    // O cruzamento continua REGISTRADO — é a metade que não pode falhar.
    expect(await linhasDe(P1)).toEqual([
      { threshold: 75, spentMicros: gasto, budgetCents: TETO_CENTAVOS },
    ]);
  });

  it("o corpo leva percentual, gasto, teto e mês — e NADA de conversa @spec:AC-7.4.6", async () => {
    await avisarSeCruzouOTeto(P1, Math.round(TETO_MICROS * 0.8), TETO_CENTAVOS);

    /*
     * ☠️ O ESPAÇO DEPOIS DO "R$" NÃO É UM ESPAÇO — e esta linha existe porque a
     * primeira versão deste caso reprovou por causa dela.
     *
     * `Intl.NumberFormat("pt-BR", { style: "currency" })` separa o símbolo do
     * número com **espaço não-quebrável** (U+00A0). Na tela é invisível; numa
     * asserção escrita à mão, `toContain("R$ 500,00")` com espaço comum falha
     * sobre um corpo que está perfeitamente certo.
     *
     * ⚠️ A saída NÃO é montar o esperado com o mesmo `Intl` — isso faria a
     * fixture concordar com qualquer formatação que o código escolhesse, que é
     * exatamente a armadilha do "Não repetir" (lastro B388/B351/B402). O valor
     * esperado continua literal e independente; o que se normaliza é só o
     * caractere invisível.
     */
    const corpo = enviados[0]!.text.replace(/[\u00a0\u202f]/g, " ");
    expect(corpo).toContain("75%");
    expect(corpo).toContain(P1);
    expect(corpo).toContain("R$ 500,00"); // o teto
    expect(corpo).toContain("R$ 400,00"); // o gasto

    /*
     * ⚠️ A ASSERÇÃO DE AUSÊNCIA, que o critério pede com todas as letras.
     *
     * ⚠️ E ela é FRACA por natureza — provar que um texto não contém algo que
     * ninguém pôs ali é quase tautológico. O que a torna útil é o par: o corpo é
     * montado a partir de QUATRO NÚMEROS da empresa, e nenhum parâmetro desta
     * função carrega texto de usuário. Se alguém acrescentar um, este caso não
     * pega — quem pega é a revisão do diff. Registrado como limite conhecido.
     */
    expect(corpo).not.toMatch(/paciente|prontuário|mensagem do usuário|pergunta/i);
    expect(corpo).not.toMatch(/tenant|clínica [A-Z]/);
  });

  /**
   * 🔴 A SABOTAGEM DO `AC-7.4.7`: o Resend pendurado não segura quem está na
   * tela. O módulo corre contra um teto de 5s e desiste de ESPERAR — o envio
   * continua rodando, mas o turno do usuário não fica preso a ele.
   */
  it("🔴 Resend pendurado não trava o laço do assistente @spec:AC-7.4.7", async () => {
    falharEnvio = "pendura";
    const comecou = Date.now();

    await expect(
      avisarSeCruzouOTeto(P1, Math.round(TETO_MICROS * 0.8), TETO_CENTAVOS),
    ).resolves.toBeUndefined();

    const levou = Date.now() - comecou;
    /*
     * Teto de 5s + folga de ida e volta ao banco. O número afirmado é o MEDIDO
     * na execução, não uma estimativa: com o dublê pendurando 30s, sem o
     * `Promise.race` este caso levaria 30s e reprovaria por tempo.
     */
    expect(levou).toBeLessThan(9_000);
    expect(await linhasDe(P1)).toHaveLength(1);

    /*
     * 🔴 E O ESTOURO SE ANUNCIA. Sem esta linha, a única diferença entre "o
     * e-mail saiu" e "desisti de esperar" seria invisível — e alguém leria o
     * silêncio como entrega. ⚠️ O `Promise.race` NÃO cancela o envio; ele para
     * de ESPERAR. O log é o que registra qual dos dois aconteceu.
     */
    expect(avisos.map((a) => a.msg)).toContain(
      "o alerta de teto de IA estourou o tempo de envio",
    );
  }, 20_000);
});
