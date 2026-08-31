import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { PLAYBOOK, SINTOMAS_POR_ID } from "@/lib/playbook";

/**
 * ✅ TRAVA — O PLAYBOOK AFIRMA COISAS SOBRE O CÓDIGO, E ELAS PRECISAM SER VERDADE.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ A VERSÃO ANTERIOR DESTA TRAVA PROVAVA O DOCUMENTO CONTRA ELE MESMO
 *
 * Quando o playbook era markdown, quatro asserções eram da forma
 * `expect(PLAYBOOK).toMatch(/charge\.refunded/)` — ou seja, afirmavam que o
 * texto continha a própria frase. Medido pelo `evaluator`: apagar
 * `"charge.refunded"` do `HANDLED_EVENTS`, tirar a ressalva do início do
 * registro da tela e filtrar as linhas de FALHA do histórico deixavam **10/10
 * verdes** — as três coisas que o roteiro manda conferir podiam sumir do
 * produto sem nada acender.
 *
 * O conserto não foi escrever mais asserções: foi mudar a FORMA do dado. Cada
 * sintoma carrega `provas`, que são afirmações sobre arquivo e trecho, e este
 * arquivo as executa. Uma afirmação nova no playbook sem prova correspondente é
 * uma afirmação que envelhece calada — e o `risco_razao` do sprint 15 diz, com
 * essas palavras, que envelhecer calado é O risco deste sprint.
 *
 * ⚠️ E A PROVA NÃO PODE APONTAR PARA O PRÓPRIO PLAYBOOK. Isso reintroduziria a
 * circularidade por outro caminho — há uma trava explícita para isso abaixo.
 */

const RAIZ = join(process.cwd(), "..", "..");

/**
 * O bloco que começa no marcador, até o fechamento dele.
 *
 * ⚠️ EXISTE POR UMA MUTAÇÃO QUE SOBREVIVEU AO HARNESS. `"charge.refunded"`
 * aparece cinco vezes em `stripe-payment.ts` — na lista de eventos tratados, no
 * `if` que trata o evento e em três docblocks. Remover só a entrada da LISTA
 * (que é o que desliga a ingestão do estorno) deixava as outras quatro no lugar
 * e a prova passava. Recortar o bloco fecha isso.
 *
 * O fim é o primeiro `]);` ou `});` depois do marcador — o suficiente para as
 * constantes e funções que estas provas alcançam, e sem inventar um parser.
 */
function recortar(fonte: string, marcador: string): string | null {
  const i = fonte.indexOf(marcador);
  if (i === -1) return null;
  const resto = fonte.slice(i);
  const fim = Math.min(
    ...[resto.indexOf("]);"), resto.indexOf("});")].filter((n) => n !== -1).concat([resto.length]),
  );
  return resto.slice(0, fim);
}

describe("as provas do playbook batem com o código", () => {
  for (const sintoma of PLAYBOOK) {
    for (const prova of sintoma.provas) {
      /**
       * ☠️ A TRAVA CENTRAL. Cada `prova` é um contrato entre o roteiro e o
       * produto: se o trecho sumir do arquivo, quem responde o chamado passaria
       * a seguir um passo que não existe mais — com o cliente na linha.
       */
      it(`${sintoma.id}: ${prova.descricao}`, () => {
        const caminho = join(RAIZ, prova.arquivo);
        expect(existsSync(caminho), `arquivo não existe: ${prova.arquivo}`).toBe(true);

        const fonte = readFileSync(caminho, "utf8");
        const alvo = prova.dentroDe ? recortar(fonte, prova.dentroDe) : fonte;

        expect(
          alvo !== null,
          `o marcador "${prova.dentroDe}" sumiu de ${prova.arquivo}`,
        ).toBe(true);
        expect(
          alvo!.includes(prova.contem),
          `"${prova.contem}" não está mais em ${prova.arquivo}${
            prova.dentroDe ? ` (dentro de ${prova.dentroDe})` : ""
          } — o playbook ficou mentindo`,
        ).toBe(true);
      });
    }
  }

  /**
   * ⚠️ NENHUMA PROVA PODE APONTAR PARA O PRÓPRIO PLAYBOOK, nem para este teste.
   *
   * É exatamente a circularidade que derrubou a versão de markdown, e ela
   * voltaria disfarçada: uma `prova` com `arquivo: "apps/admin/lib/playbook.ts"`
   * passaria sempre, porque a frase que ela procura é a frase que ela mesma
   * escreveu.
   */
  it("⚠️ nenhuma prova aponta para o próprio playbook — a circularidade não volta", () => {
    for (const sintoma of PLAYBOOK) {
      for (const prova of sintoma.provas) {
        expect(
          /lib[\\/]playbook\.ts$|test[\\/]playbook\.test\.ts$/.test(prova.arquivo),
          `${sintoma.id}: a prova "${prova.descricao}" aponta para o próprio roteiro`,
        ).toBe(false);
      }
    }
  });

  /**
   * ⚠️ E TODO SINTOMA PRECISA DE PELO MENOS UMA PROVA. Sem este piso, o jeito
   * mais fácil de "passar" seria acrescentar um sintoma sem prova nenhuma — que
   * é justamente o estado do documento antigo, um sintoma por vez.
   */
  it("todo sintoma tem prova no código", () => {
    for (const sintoma of PLAYBOOK) {
      expect(sintoma.provas.length, `"${sintoma.id}" não prova nada`).toBeGreaterThan(0);
    }
  });
});

/* ══════════════════════════════════════════════════════════════════════════
 * O QUE DÁ PARA EXECUTAR — e por que isto é uma seção separada
 * ══════════════════════════════════════════════════════════════════════════ */

/**
 * ☠️ B343 — `provas` DETECTA ROTEIRO DESATUALIZADO. NÃO GARANTE COMPORTAMENTO.
 *
 * O `evaluator` mediu a diferença com seis mutações cirúrgicas, e o resultado é
 * o motivo desta seção existir: **26/26 verdes em todas**. Trocar o tipo do
 * evento no handler mantendo a entrada na lista, matar o gate de assinatura
 * deixando o `redirect` no lugar, remover o descarte do áudio, inverter a
 * decisão do feed — a busca por literal sobrevive a todas, porque literal não é
 * comportamento.
 *
 * ⚠️ E TRÊS DELAS NÃO ACENDERAM NADA NO REPOSITÓRIO INTEIRO. Isso é um achado
 * sobre a COBERTURA do produto, não sobre esta trava, e está registrado como
 * bug próprio em vez de escondido aqui.
 *
 * O que dá para fazer daqui é o que está abaixo: as afirmações que alcançam um
 * módulo importável viram asserção de verdade. As que moram no `apps/web` (os
 * dois `redirect`, o descarte do áudio, a decisão do feed) não alcançam — o
 * playbook do admin não deve importar o runtime do app clínico só para se
 * provar. Para essas, `provas` é o que há, e o docblock do tipo diz isso com
 * essas palavras em vez de prometer mais.
 */
describe("as afirmações que alcançam um módulo importável", () => {
  /**
   * ☠️ A que o evaluator matou primeiro. `"charge.refunded"` aparece cinco vezes
   * no `stripe-payment.ts`; o que o roteiro precisa é que ele esteja no SET.
   */
  it("o estorno do Stripe é um evento tratado — perguntado ao Set, não ao arquivo", async () => {
    const { HANDLED_EVENTS } = await import("@repo/core/adapters");

    expect(HANDLED_EVENTS.has("charge.refunded")).toBe(true);
    /*
     * ⚠️ TETO EXPLÍCITO DE 30s — **B418**, e ele não afrouxa nada do que este caso
     * afirma.
     *
     * O `await import("@repo/core/adapters")` atravessa a fronteira de pacote e
     * custa SEGUNDOS quando há contenção: medido em **5.017 · 5.381 · 6.674 ·
     * 9.382 ms** contra o teto padrão de 5.000ms do vitest. Sem teto próprio, o
     * caso reprova por TEMPO — e um vermelho aqui manda a próxima pessoa procurar
     * regressão no `HANDLED_EVENTS`, que está intacto.
     *
     * ⛔ ISTO NÃO É O CONSERTO DA B418, é a contenção. O defeito de verdade é a
     * importação dinâmica de pacote vizinho custar isso; enquanto ela existir, o
     * teto evita um falso vermelho diário.
     */
  }, 30_000);

  /**
   * ⚠️ O sintoma `cobranca-duplicada` manda decidir pela FRASE da tela, e cita
   * trechos dela nos `sinal`. Aqui a função é CHAMADA: se ela parar de produzir
   * o texto que o roteiro manda procurar, isto reprova.
   */
  it("a tela produz as frases que o roteiro manda procurar", async () => {
    const { resumoDoGrupo } = await import(
      "@/app/(admin)/clientes/[tenantId]/_components/cobrancas"
    );
    const grupo = (over: Record<string, unknown>) =>
      ({
        chave: "in_1",
        stripeInvoiceId: "in_1",
        linhas: [],
        sucessos: 1,
        falhas: 0,
        estornos: 0,
        ocorridoEm: new Date("2026-08-01T13:00:00Z"),
        periodStart: null,
        periodEnd: null,
        ...over,
      }) as Parameters<typeof resumoDoGrupo>[0];

    expect(resumoDoGrupo(grupo({ sucessos: 1, falhas: 2 }))).toContain("Houve UMA cobrança e ");
    expect(resumoDoGrupo(grupo({ sucessos: 2 }))).toContain("foi paga");
    expect(resumoDoGrupo(grupo({ sucessos: 0, falhas: 3 }))).toContain(
      "NENHUM valor foi debitado",
    );
  });

  /** As duas capacidades que os sintomas citam existem, e com esses nomes. */
  it("as capacidades citadas existem no contrato", async () => {
    const { ENTITLEMENT_KEYS } = await import("@repo/contracts");

    expect(ENTITLEMENT_KEYS).toContain("ai_consults_per_month");
    expect(ENTITLEMENT_KEYS).toContain("included_doctors");
  });
});

/* ══════════════════════════════════════════════════════════════════════════
 * A FORMA DO ROTEIRO — o que faz dele um roteiro, e não uma lista de sintomas
 * ══════════════════════════════════════════════════════════════════════════ */

describe("cada sintoma responde as perguntas do escopo", () => {
  /**
   * O escopo do sprint 15 pede quatro coisas de cada entrada: como conferir, o
   * que responder, o que o suporte faz sozinho e quando escalar. Um sintoma sem
   * uma delas é meia resposta — e meia resposta na hora do chamado vira
   * improviso, que é o que o roteiro existe para evitar.
   */
  for (const sintoma of PLAYBOOK) {
    it(`${sintoma.id}: tem conferência, causas, divisão de responsabilidade e escalada`, () => {
      expect(sintoma.conferir.length, "sem passos de conferência").toBeGreaterThan(0);
      expect(sintoma.causas.length, "sem causas").toBeGreaterThan(0);
      expect(sintoma.suporteFazSozinho.length, "não diz o que o suporte faz").toBeGreaterThan(0);
      expect(sintoma.quandoEscalar.length, "não diz quando escalar").toBeGreaterThan(0);

      /* Cada causa precisa de SINAL — é ele que distingue uma causa da outra na
         tela. Causa sem sinal é adivinhação com nome de diagnóstico. */
      for (const causa of sintoma.causas) {
        expect(causa.sinal.length, `causa "${causa.causa}" sem sinal`).toBeGreaterThan(10);
        expect(causa.resposta.length, `causa "${causa.causa}" sem resposta`).toBeGreaterThan(10);
      }
    });
  }

  /** Ids únicos: a gaveta indexa por id, e um duplicado esconderia um sintoma. */
  it("os ids são únicos", () => {
    expect(SINTOMAS_POR_ID.size).toBe(PLAYBOOK.length);
  });

  /**
   * ⚠️ O SINTOMA É ESCRITO NAS PALAVRAS DO CLIENTE, e é por elas que se procura
   * na gaveta. "Erro 500 no worker de scribe" é a nossa língua; "gravei a
   * consulta e a IA não gerou o texto" é a dele — e é ele quem escreve o chamado.
   */
  it("o que o cliente diz está na primeira pessoa dele, não no nosso jargão", () => {
    const jargao = /worker|webhook|endpoint|payload|RLS|tenant|deploy|500|null/i;
    for (const sintoma of PLAYBOOK) {
      expect(
        jargao.test(sintoma.oQueOClienteDiz),
        `"${sintoma.oQueOClienteDiz}" está na nossa língua, não na do cliente`,
      ).toBe(false);
    }
  });

  /**
   * ⚠️ COBERTURA MÍNIMA — o dono nomeou três famílias ao pedir o roteiro geral:
   * cobrança, lentidão e IA. Elas não podem sair sem alguém decidir que saem.
   */
  it("as três famílias que o dono nomeou estão cobertas", () => {
    const ids = PLAYBOOK.map((s) => s.id);
    expect(ids).toContain("cobranca-duplicada");
    expect(ids).toContain("sistema-lento");
    expect(ids).toContain("ia-nao-gerou");
  });
});
