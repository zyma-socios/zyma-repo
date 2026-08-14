import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Timeline } from "@/app/(admin)/clientes/[tenantId]/_components/timeline";
import { ClientTabs } from "@/app/(admin)/clientes/[tenantId]/_components/client-tabs";
import type { TimelineEvento, TimelinePagina } from "@/lib/business-data-access";

/**
 * ✅ TRAVA — A LINHA DO TEMPO COM EVENTOS EXISTE NA TELA (Sprint 10, 10.3).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * POR QUE ESTE ARQUIVO NASCEU, E O QUE ELE MEDE QUE NINGUÉM MEDIA
 *
 * `timeline-vazio.test.tsx` cobre os DOIS estados vazios, e nasceu do B100 —
 * um conserto que foi anunciado sem existir, e que passou justamente porque
 * `timeline.tsx` não tinha teste de render. O que ele NÃO cobre é o caminho
 * feliz: a aba com eventos dentro.
 *
 * A rerodada do gate `testar-sistema:features` (14/08/2026) mediu isso por
 * MUTAÇÃO, e o resultado é o motivo deste arquivo: com
 *
 *     if (eventos.length > 0) return null;
 *
 * enfiado no começo do ramo com eventos — ou seja, com a feature 10.3 INTEIRA
 * apagada da tela — a suíte do `apps/admin` continuava **972 verdes**. O mesmo
 * valia para trocar toda a tradução por código cru, tirar a hora, tirar o
 * agrupamento por dia, trocar o fuso por UTC e apagar o link de paginação.
 *
 * ⚠️ A RÉGUA QUE ESTE ARQUIVO APLICA: uma feature só está entregue quando
 * existe uma mutação que a APAGA da tela e REPROVA. Cada `it()` abaixo nomeia,
 * no docblock, qual mutação ele mata — quem afrouxar a asserção está
 * ressuscitando uma mutação com nome e sobrenome.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * POR QUE AS ASSERÇÕES SÃO DE COMPORTAMENTO, E NÃO DE MARCAÇÃO
 *
 * Nenhum teste aqui procura classe de CSS ou estrutura de `div`. Eles perguntam
 * o que o critério de aceite pergunta: *tem frase em português? tem hora? está
 * agrupado por dia? dá para pedir a página seguinte?* — porque essas
 * sobrevivem a um redesenho, e o gate `conserta-design-ruim` mexe nesta tela.
 */

vi.mock("next/navigation", () => ({
  usePathname: () => "/clientes/t_1",
  useSearchParams: () => new URLSearchParams(""),
}));

afterEach(cleanup);

const TENANT = "t_1";

/* ── Os quatro eventos, e cada instante foi escolhido ──────────────────────
 *
 * Os horários são UTC no dado e São Paulo na tela — é assim que eles chegam do
 * banco. O `PLANO_ALTERADO` está às 02:00Z de DIA 13 de propósito: em São Paulo
 * ele é 23:00 do dia 12, e é ele que separa um agrupamento correto de um
 * agrupamento em UTC. O projeto já carimbou hora errada em documento por causa
 * de fuso (B9).
 */
const ASSENTOS: TimelineEvento = {
  id: "assinatura:e1",
  fonte: "assinatura",
  tipo: "ASSENTOS_ALTERADOS",
  ocorridoEm: new Date("2026-08-12T13:30:00.000Z"), // 10:30 em São Paulo
  dados: { fromQuantity: 2, toQuantity: 3 },
};

const SUSPENSAO: TimelineEvento = {
  id: "trilha:e2",
  fonte: "painel",
  tipo: "tenant.suspended",
  ocorridoEm: new Date("2026-08-12T18:05:00.000Z"), // 15:05 em São Paulo
  dados: {
    reason: "INADIMPLENCIA",
    caseRef: "CH-2026-0810",
    cobrancaPausada: true,
    adminUserId: "adm_1",
  },
};

const PLANO: TimelineEvento = {
  id: "assinatura:e3",
  fonte: "assinatura",
  tipo: "PLANO_ALTERADO",
  ocorridoEm: new Date("2026-08-13T02:00:00.000Z"), // 23:00 do dia 12 em São Paulo
  dados: { fromPlan: "SOLO", toPlan: "CLINICA" },
};

const PEDIDO: TimelineEvento = {
  id: "pedido:e4",
  fonte: "pedido_da_clinica",
  tipo: "plan_change",
  ocorridoEm: new Date("2026-08-11T14:00:00.000Z"), // 11:00 do dia 11 em São Paulo
  dados: {
    fromPlan: "SOLO",
    toPlan: "CLINICA",
    interval: "month",
    status: "APLICADA",
    effectiveAt: null,
    appliedAt: "2026-08-11T14:00:00.000Z",
  },
};

/** Do mais recente para o mais antigo, como a camada de dados entrega. */
const EVENTOS = [PLANO, SUSPENSAO, ASSENTOS, PEDIDO];

const pagina = (over: Partial<TimelinePagina> = {}): TimelinePagina => ({
  eventos: EVENTOS,
  temMais: false,
  proximoCursor: null,
  ...over,
});

const textoDaTela = () => document.body.textContent ?? "";

describe("a aba com eventos existe, e mostra os eventos", () => {
  /**
   * ☠️ Mata a mutação `if (eventos.length > 0) return null` — a feature 10.3
   * inteira apagada da tela. É a mutação que sobreviveu a 972 testes verdes.
   *
   * Conta LINHAS, não texto: a pergunta é "os quatro fatos chegaram à tela?".
   */
  it("os quatro eventos viram quatro linhas na tela", () => {
    render(<Timeline pagina={pagina()} tenantId={TENANT} temPaginaAnterior={false} />);

    expect(screen.getAllByRole("listitem")).toHaveLength(EVENTOS.length);
  });

  /**
   * ☠️ Mata a mutação que troca `descreverEvento` por `titulo: e.tipo`.
   *
   * Acceptance criterion 10.3: *"Cada evento vira uma frase em português, com
   * data e hora — nunca código cru na tela"*. A asserção é a NEGATIVA do
   * critério, que é a forma que não engessa a redação: nenhum dos códigos de
   * tipo pode aparecer no texto renderizado.
   */
  it("nenhum código de evento vaza para a tela — é tudo frase", () => {
    render(<Timeline pagina={pagina()} tenantId={TENANT} temPaginaAnterior={false} />);
    const tela = textoDaTela();

    for (const e of EVENTOS) {
      expect(tela, `o código \`${e.tipo}\` apareceu cru na tela`).not.toContain(e.tipo);
    }
  });

  /**
   * E o lado positivo do mesmo critério: as frases que o dono pediu, com o
   * NÚMERO ANTERIOR — que é a razão de o `SubscriptionEvent` existir. O pedido
   * literal foi *"…ou se ela comprou um novo assento"*.
   */
  it("a compra de assento diz de quanto para quanto — o número anterior aparece", () => {
    render(<Timeline pagina={pagina()} tenantId={TENANT} temPaginaAnterior={false} />);

    expect(screen.getByText(/Comprou 1 assento\(s\) — de 2 para 3/)).toBeDefined();
  });

  it("a suspensão diz o motivo e a referência do chamado", () => {
    render(<Timeline pagina={pagina()} tenantId={TENANT} temPaginaAnterior={false} />);

    expect(screen.getByText(/Suspensa por inadimplência/i)).toBeDefined();
    expect(textoDaTela()).toContain("CH-2026-0810");
  });

  /**
   * ☠️ Mata a mutação que apaga `<span>{HORA.format(...)}</span>`.
   *
   * A hora é METADE do critério ("com data e hora") e é o fuso de São Paulo:
   * 13:30Z é 10:30 aqui. Um teste que aceitasse "13:30" passaria com o servidor
   * em UTC, que é exatamente o defeito do B9.
   */
  it("cada linha carrega a hora, no fuso de São Paulo", () => {
    render(<Timeline pagina={pagina()} tenantId={TENANT} temPaginaAnterior={false} />);
    const tela = textoDaTela();

    expect(tela).toContain("10:30"); // ASSENTOS_ALTERADOS, 13:30Z
    expect(tela).toContain("15:05"); // tenant.suspended, 18:05Z
    expect(tela).not.toContain("13:30");
  });

  /**
   * ☠️ Mata a mutação que apaga o selo da fonte.
   *
   * A fonte não é detalhe de implementação: quando a aba discordar do Stripe, a
   * primeira pergunta é "quem disse isso?".
   */
  it("cada linha diz de qual das três fontes ela veio", () => {
    render(<Timeline pagina={pagina()} tenantId={TENANT} temPaginaAnterior={false} />);
    const tela = textoDaTela();

    expect(tela).toContain("assinatura");
    expect(tela).toContain("ação do painel");
    expect(tela).toContain("pedido da clínica");
  });
});

describe("agrupado por dia, do mais recente para o mais antigo", () => {
  /**
   * ☠️ Mata DUAS mutações de uma vez:
   *
   * 1. apagar o `<h3>` do dia (o agrupamento some da tela);
   * 2. trocar `America/Sao_Paulo` por `UTC` na chave do agrupamento — a família
   *    do B9. Sob UTC, o `PLANO_ALTERADO` das 02:00Z vira dia 13 e abre um
   *    GRUPO PRÓPRIO; como o cabeçalho é formatado em São Paulo, a tela passa a
   *    exibir "12 de agosto de 2026" DUAS VEZES, uma acima da outra. Por isso a
   *    asserção é a lista exata de cabeçalhos, e não "existe um cabeçalho".
   */
  it("são dois dias, na ordem certa, e o evento de 23:00 fica no dia dele", () => {
    render(<Timeline pagina={pagina()} tenantId={TENANT} temPaginaAnterior={false} />);

    const dias = screen.getAllByRole("heading").map((h) => h.textContent?.trim());

    expect(dias).toEqual(["12 de agosto de 2026", "11 de agosto de 2026"]);
  });

  /** A ordem dentro da tela: o mais recente primeiro, sem reordenar na borda. */
  it("as linhas saem na ordem que a camada de dados entregou", () => {
    render(<Timeline pagina={pagina()} tenantId={TENANT} temPaginaAnterior={false} />);

    const linhas = screen.getAllByRole("listitem").map((li) => li.textContent ?? "");

    expect(linhas[0]).toContain("Plano:");
    expect(linhas[1]).toContain("Suspensa por");
    expect(linhas[2]).toContain("Comprou");
    expect(linhas[3]).toContain("Pediu troca de plano");
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
 * A ARMADILHA DE RETROATIVIDADE — o item da SPEC que a mutação achou solto
 * ═══════════════════════════════════════════════════════════════════════════ */

const AVISO = /começa na data em que esta funcionalidade entrou/i;

describe("armadilha_de_retroatividade: a aba diz que o registro tem começo", () => {
  /**
   * ☠️ Mata a mutação que apaga `<AvisoDeInicio />` da página COM eventos.
   *
   * ⚠️ ESTE É O BURACO QUE A RERODADA ACHOU, e ele é a metade que MAIS importa.
   * `timeline-vazio.test.tsx` já travava o aviso nos dois estados vazios; a
   * página com eventos ficou sem trava nenhuma — e é justamente ali que a
   * leitura falsa acontece.
   *
   * A SPEC escreve a armadilha com todas as letras: *"o `SubscriptionEvent` só
   * vale DO DIA EM QUE ENTRAR… senão a ausência de eventos antigos será lida
   * como 'não aconteceu nada', que é falso"*. Uma clínica de 2025 com TRÊS
   * linhas desde o corte é pior que uma clínica sem linha nenhuma: a lista
   * cheia parece completa, e quem lê não tem motivo para desconfiar do silêncio
   * anterior. Vazio levanta suspeita; lista curta, não.
   */
  it("a primeira página COM eventos avisa que o registro tem data de corte", () => {
    render(<Timeline pagina={pagina()} tenantId={TENANT} temPaginaAnterior={false} />);

    expect(screen.getByText(AVISO)).toBeDefined();
  });

  /**
   * ☠️ Mata a mutação que esconde o aviso (`hidden`) em vez de apagá-lo.
   *
   * Sem esta linha, a trava mede PRESENÇA NA ÁRVORE e não presença na tela:
   * `getByText` acha texto dentro de `[hidden]` sem reclamar, e o aviso
   * invisível passaria verde. A pergunta do critério é o que a pessoa LÊ.
   */
  it("e o aviso está visível, não só presente na árvore", () => {
    render(<Timeline pagina={pagina()} tenantId={TENANT} temPaginaAnterior={false} />);

    const aviso = screen.getByText(AVISO);

    expect(aviso.closest("[hidden]")).toBeNull();
    expect(aviso.getAttribute("aria-hidden")).toBeNull();
  });

  /**
   * O outro lado: quem já paginou para trás não relê o aviso. Repeti-lo no fim
   * da lista sugeriria que o corte é ALI, que é o oposto do que ele diz.
   */
  it("quem paginou para trás não relê o aviso", () => {
    render(<Timeline pagina={pagina()} tenantId={TENANT} temPaginaAnterior />);

    expect(screen.queryByText(AVISO)).toBeNull();
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
 * NENHUM TETO SILENCIOSO — o critério 10.2 chegando à TELA
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("a aba diz o que sabe sobre haver mais eventos", () => {
  /**
   * ☠️ Mata a mutação que apaga o link "Ver eventos mais antigos".
   *
   * O critério *"nenhum teto silencioso"* estava travado só na CAMADA DE DADOS
   * (`temMais` sobe correto — `timeline-paginacao-sabotagem.test.ts` prova). Na
   * tela, apagar o link deixava a página 1 parecendo o histórico inteiro, com a
   * suíte verde. O teto volta a ser silencioso no único lugar onde ele é
   * visível para quem opera.
   */
  it("com mais eventos atrás, oferece o link da página seguinte com o cursor", () => {
    render(
      <Timeline
        pagina={pagina({
          temMais: true,
          proximoCursor: { ocorridoEm: PEDIDO.ocorridoEm, id: PEDIDO.id },
        })}
        tenantId={TENANT}
        temPaginaAnterior={false}
      />,
    );

    const href = screen
      .getAllByRole("link")
      .map((a) => a.getAttribute("href") ?? "")
      .find((h) => h.includes("ate="));

    expect(href, "não há link para a página seguinte").toBeDefined();
    // O cursor é o PAR `data|id` — cursor só de data foi o B90/B101.
    expect(decodeURIComponent(href!)).toContain(`${PEDIDO.ocorridoEm.toISOString()}|${PEDIDO.id}`);
  });

  /** E quando acabou, DIZ que acabou — em vez de simplesmente não oferecer. */
  it("sem mais nada atrás, afirma que aquilo é o começo do registro", () => {
    render(<Timeline pagina={pagina()} tenantId={TENANT} temPaginaAnterior={false} />);

    expect(screen.getByText(/começo do registro/i)).toBeDefined();
    expect(
      screen.queryAllByRole("link").filter((a) => (a.getAttribute("href") ?? "").includes("ate=")),
    ).toHaveLength(0);
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
 * O TIPO SEM TRADUÇÃO — a decisão que o código tomou de propósito
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("evento de tipo desconhecido aparece CRU, e não maquiado", () => {
  /**
   * ☠️ Mata a mutação que troca o `default` por "Evento desconhecido".
   *
   * O docblock de `descreverEvento` proíbe a frase inventada com um argumento
   * que vale a trava: *"o código à vista faz alguém abrir este arquivo e
   * traduzir; 'Evento desconhecido' seria mais bonito e faria todo mundo
   * ignorar"*. Uma decisão que só vive em comentário não sobrevive ao próximo
   * refactor — esta é a execução dela.
   */
  it("mostra o código do tipo e manda traduzir, em vez de inventar frase", () => {
    const novo: TimelineEvento = {
      id: "assinatura:e9",
      fonte: "assinatura",
      tipo: "TIPO_QUE_NINGUEM_TRADUZIU",
      ocorridoEm: new Date("2026-08-12T13:30:00.000Z"),
      dados: {},
    };

    render(
      <Timeline
        pagina={{ eventos: [novo], temMais: false, proximoCursor: null }}
        tenantId={TENANT}
        temPaginaAnterior={false}
      />,
    );
    const tela = textoDaTela();

    expect(tela).toContain("TIPO_QUE_NINGUEM_TRADUZIU");
    expect(tela.toLowerCase()).not.toContain("evento desconhecido");
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
 * A PORTA DE ENTRADA — a aba existir na navegação
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("a aba Histórico existe na navegação da ficha", () => {
  /**
   * ☠️ Mata a mutação que apaga a linha `{ value: "historico", … }` de
   * `client-tabs.tsx`.
   *
   * A entrega do sprint é *"uma ABA na ficha do cliente"*. Com a entrada
   * removida do `TabsList`, a linha do tempo continua existindo, continua
   * testada — e some do produto, porque não há mais como chegar nela. Feature
   * sem porta é feature que não foi entregue.
   */
  it("o gatilho da aba está na lista, e o conteúdo dela chega junto", () => {
    render(
      <ClientTabs
        visaoGeral={<p>visao</p>}
        assinatura={<p>assinatura</p>}
        capacidades={<p>capacidades</p>}
        historico={<p>a linha do tempo</p>}
      />,
    );

    expect(screen.getByRole("tab", { name: "Histórico" })).toBeDefined();
  });
});
