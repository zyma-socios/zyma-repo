import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cleanup, render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { GrupoDeCobranca } from "@repo/contracts";
import type { HistoricoDeCobrancaDoCliente } from "@/lib/business-data-access";

/**
 * ✅ TRAVA — O PLAYBOOK CITA A TELA, E A CITAÇÃO PRECISA CONTINUAR VERDADEIRA.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * O RISCO QUE O PRÓPRIO SPRINT 15 REGISTRA
 *
 * A SPEC diz, no campo `risco_razao`: *"É documentação. O risco é ela envelhecer
 * sem ninguém notar."* Este arquivo é a resposta a essa frase.
 *
 * `docs/PLAYBOOK-cobranca-duplicada.md` tem uma tabela que manda a pessoa de
 * suporte decidir pela FRASE DE VEREDITO que a tela mostra — "Houve UMA cobrança
 * e N tentativas…", "⚠️ Esta fatura foi paga N vezes…". Se `resumoDoGrupo`
 * mudar de texto e o playbook não mudar junto, o roteiro passa a mandar procurar
 * uma frase que não existe mais, e quem estiver com o cliente na linha lê uma
 * tela que não bate com o documento.
 *
 * ⚠️ ISTO NÃO É TESTE DE STRING BONITA. Não se afirma o texto inteiro — isso
 * quebraria a cada vírgula e alguém apagaria a trava. O que se afirma é que cada
 * ÂNCORA citada no playbook aparece na frase que o código produz PARA AQUELE
 * CENÁRIO. Reescrever a frase mantendo o sentido passa; mudar o vocabulário que
 * o roteiro manda procurar reprova.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ E ELE TAMBÉM TRAVA O QUE O PAINEL NÃO FAZ
 *
 * A seção 3 do playbook afirma, em negrito, que **o painel não estorna**. É a
 * afirmação mais consequente do documento: ela é o que impede alguém de procurar
 * um botão que não existe, e o que justifica o estorno ser do dono. Se um dia
 * uma action de estorno no Stripe entrar no painel, o playbook fica errado no
 * ponto que mais importa — e este teste é quem avisa.
 */

vi.mock("server-only", () => ({}));

const { resumoDoGrupo, AvisoDeDuplicataNoTopo } = await import(
  "@/app/(admin)/clientes/[tenantId]/_components/cobrancas"
);

/** Uma duplicata que ainda deve dinheiro — o caso em que o aviso aparece. */
const comDuplicata = (): HistoricoDeCobrancaDoCliente => ({
  grupos: [],
  duplicatas: [
    {
      motivo: "MESMA_FATURA",
      faturas: ["in_1"],
      sucessos: 2,
      estornos: 0,
      debitadoCents: 49_800,
      devolvidoCents: 0,
      saldo: 49_800,
      exigeEstorno: true,
    },
  ],
  total: 2,
  truncado: false,
  registroDesde: new Date("2026-08-15T00:00:00Z"),
});

const PLAYBOOK = readFileSync(
  join(process.cwd(), "..", "..", "docs", "PLAYBOOK-cobranca-duplicada.md"),
  "utf8",
);

const grupo = (over: Partial<GrupoDeCobranca> = {}): GrupoDeCobranca => ({
  chave: "in_1",
  stripeInvoiceId: "in_1",
  linhas: [],
  sucessos: 1,
  falhas: 0,
  estornos: 0,
  ocorridoEm: new Date("2026-08-01T13:00:00Z"),
  periodStart: new Date("2026-08-01T00:00:00Z"),
  periodEnd: new Date("2026-09-01T00:00:00Z"),
  ...over,
});

/**
 * Cada cenário da tabela da seção 1: o estado do grupo, e as âncoras que o
 * playbook manda a pessoa procurar na tela.
 */
const CENARIOS = [
  {
    nome: "recusa + aprovada (o falso alarme mais comum)",
    grupo: grupo({ sucessos: 1, falhas: 2 }),
    ancoras: ["Houve UMA cobrança", "tentativas", "autorização"],
  },
  {
    nome: "duplicata de verdade",
    grupo: grupo({ sucessos: 2 }),
    ancoras: ["foi paga", "vezes"],
  },
  {
    nome: "só recusas — nada foi debitado",
    grupo: grupo({ sucessos: 0, falhas: 3 }),
    ancoras: ["recusadas", "NENHUM valor foi debitado"],
  },
  {
    nome: "cobrança única e limpa",
    grupo: grupo({ sucessos: 1 }),
    ancoras: ["Houve UMA cobrança, aprovada na primeira tentativa"],
  },
  {
    nome: "só estorno — anterior ao início do registro",
    grupo: grupo({ sucessos: 0, estornos: 1 }),
    ancoras: ["Só há estorno registrado"],
  },
] as const;

describe("o playbook e a tela dizem a mesma coisa", () => {
  for (const c of CENARIOS) {
    /**
     * ☠️ A trava por cenário: a âncora tem de estar nas DUAS pontas. Faltando na
     * tela, o roteiro manda procurar o que não existe; faltando no playbook, a
     * tabela deixou um caso de fora e a pessoa fica sem resposta para ele.
     */
    it(`${c.nome}: a frase da tela e a citação do playbook batem`, () => {
      const frase = resumoDoGrupo(c.grupo);

      for (const ancora of c.ancoras) {
        expect(frase, `a TELA deixou de dizer "${ancora}"`).toContain(ancora);
        expect(PLAYBOOK, `o PLAYBOOK não cita "${ancora}"`).toContain(ancora);
      }
    });
  }

  /**
   * ⚠️ A ARMADILHA NÚMERO UM PRECISA CONTINUAR SENDO DITA. O playbook abre
   * mandando não contar linhas, porque recusa também vira linha — é a origem da
   * maioria das reclamações de "duas cobranças". Se essa advertência sair do
   * documento, o roteiro fica tecnicamente certo e praticamente inútil.
   */
  it("o playbook avisa que linha não é cobrança", () => {
    expect(PLAYBOOK).toMatch(/duas linhas.*não.*duas cobranças/is);
    expect(PLAYBOOK).toMatch(/conte pela frase/i);
  });

  /**
   * ⚠️ E A RESSALVA DO INÍCIO DO REGISTRO. Ausência na tela não é prova de que
   * não houve cobrança — o bloco diz isso, e o playbook precisa dizer também,
   * senão a pessoa responde "não achei nada" sobre um mês que a base não guarda.
   */
  it("o playbook trata o período anterior ao início do registro", () => {
    expect(PLAYBOOK).toMatch(/início do registro|começou em/i);
    expect(PLAYBOOK).toMatch(/ausência.*não.*prova|não está aqui/is);
  });

  /**
   * ☠️ A AFIRMAÇÃO MAIS CONSEQUENTE DO DOCUMENTO: o painel não estorna.
   *
   * Ela é o que impede alguém de procurar um botão que não existe, e o que
   * justifica o estorno ser do dono. Se uma action de estorno no Stripe entrar
   * no painel um dia, esta trava é quem avisa que o playbook ficou errado no
   * ponto que mais importa.
   */
  it("⚠️ o painel continua sem estornar no Stripe — a premissa do playbook", async () => {
    expect(PLAYBOOK).toMatch(/painel não estorna/i);

    const actions = await import("@/lib/actions/clients");
    const nomes = Object.keys(actions);
    for (const nome of nomes) {
      expect(
        /refund|estorn/i.test(nome),
        `apareceu \`${nome}\` — se o painel passou a estornar, a seção 3 do playbook precisa mudar ANTES desta trava`,
      ).toBe(false);
    }
  });

  /**
   * ☠️ E O PRÓXIMO PASSO PRECISA ESTAR NA TELA, não só aqui.
   *
   * O escopo do sprint 15 diz que o roteiro tem de ser achado "na hora (não num
   * doc que ninguém abre)". A hora é o aviso de duplicata na ficha do cliente —
   * é o que a pessoa está olhando com o cliente na linha. A frase que precisa
   * estar LÁ é a única que não se deduz da tela: que o painel não estorna.
   *
   * ⚠️ Sem esta trava, o aviso volta a dizer só o diagnóstico. A reação natural
   * a "o valor não foi devolvido" sem essa frase é procurar um botão que não
   * existe e, não achando, prometer prazo antes de alguém ter devolvido nada.
   */
  it("⚠️ o aviso da ficha diz quem devolve — o playbook não pode ser o único lugar", () => {
    /*
      ⚠️ RENDERIZADO, e não lido do FONTE. A primeira versão desta trava casava
      no arquivo com `/painel não estorna/i` — e o docblock que eu tinha acabado
      de escrever ao lado do JSX contém essa mesma frase. Ela ficaria verde com
      o texto apagado da tela e o comentário intacto: uma trava que prova o
      comentário, que é a forma de dublê falso que esta base já viu três vezes.
    */
    const { container } = render(
      AvisoDeDuplicataNoTopo({ historico: comDuplicata() }) as React.ReactElement,
    );
    const texto = container.textContent ?? "";

    expect(texto).toMatch(/quem devolve é o dono/i);
    expect(texto).toMatch(/painel não estorna/i);
    expect(texto).toMatch(/antes de prometer/i);
    cleanup();
  });

  /**
   * ⚠️ E O LAÇO DEPOIS DO ESTORNO. O passo 3 da seção 4 manda conferir que a
   * linha de estorno apareceu, e explica que a falha dele NÃO significa refund
   * perdido. Sem essa frase, a reação natural a "não apareceu" é estornar de
   * novo — devolver duas vezes é um erro mais caro que o primeiro.
   */
  it("o playbook impede o estorno em dobro", () => {
    expect(PLAYBOOK).toMatch(/não estorne de novo/i);
    expect(PLAYBOOK).toMatch(/charge\.refunded/);
  });
});
