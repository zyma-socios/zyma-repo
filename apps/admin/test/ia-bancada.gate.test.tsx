import { writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * 🔧 BANCADA DO SPRINT 7 — a marcação REAL, para o gate de design MEDIR.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ ESTE ARQUIVO NÃO MEDE NADA. Ele DESPEJA para que se meça.
 *
 * A regra do "Não repetir" é literal: *"trava de geometria lida do fonte aprova
 * a geometria errada"*, com lastro de TRÊS ocorrências — inclusive o `AC-6.1.5`
 * do sprint 6, que reprovou em DOIS lugares com o teste verde, porque comparava
 * o botão contra um slot de ícone que aquele cartão não tinha.
 *
 * Então aqui não há `expect` de pixel. O que há é a marcação de PRODUÇÃO
 * despejada num arquivo, para ser casada com a folha COMPILADA do dev server e
 * medida no navegador com `getBoundingClientRect()`. O número medido vai para o
 * relatório do gate e para o comentário do código — nunca uma conta refeita a
 * partir das classes.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * DUAS PERGUNTAS, E AS DUAS SÃO SOBRE ESPAÇO QUE JÁ ESTAVA APERTADO
 *
 *   1. **a faixa de ações do `/financeiro` a 375px.** O comentário do próprio
 *      componente avisa que aquela faixa *"já bateu no limite de largura uma
 *      vez"* — o título era desenhado por cima do primeiro botão entre 640 e
 *      668px — e que *"um quarto controle a reabriria"*. O sprint 7 acrescentou
 *      um SEGUNDO botão ali. A medição diz se coube.
 *   2. **o esqueleto da `/financeiro/ia`.** `min-h-*` num `<div>` vazio é
 *      idêntico a `h-*` (sem filho não há o que esticar), e o irmão
 *      `financeiro/loading.tsx` já pagou esse preço: o conserto anterior trocou
 *      uma coisa pela outra achando que resolvia, e o gate mediu a diferença que
 *      continuava lá.
 *
 * ⚠️ E ELE AFIRMA, senão não é teste: uma bancada que despejasse marcação vazia
 * ficaria verde e alguém mediria uma página em branco.
 */

vi.mock("next/link", () => ({
  default: ({ href, children, className, ...resto }: Record<string, unknown>) => (
    <a href={href as string} className={className as string} {...resto}>
      {children as React.ReactNode}
    </a>
  ),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => {}, push: () => {} }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/financeiro",
}));

const { Painel } = await import("@/app/(admin)/financeiro/_components/painel-financeiro");
const { QuebraTabela } = await import("@/app/(admin)/financeiro/ia/_components/quebra-tabela");
const { KpiCard, KpiGrid } = await import("@/app/(admin)/_components/kpi-card");
const { PageHeader } = await import("@/app/(admin)/_components/page-header");
const { Alert, AlertDescription } = await import("@repo/ui/alert");
const { Activity, Gauge, TriangleAlert, Wallet } = await import("lucide-react");
const { TabelaDePrecos } = await import("@/app/(admin)/financeiro/ia/_components/tabela-de-precos");
const { ClientsTable } = await import("@/app/(admin)/clientes/_components/clients-table");
const IaLoading = (await import("@/app/(admin)/financeiro/ia/loading")).default;

afterEach(cleanup);

const SAIDA = join(tmpdir(), "zyma-bancada-ia.html");

/**
 * O painel financeiro com o MÍNIMO que o componente exige — e com o mês
 * corrente igual ao período, para o link do mês seguinte sair desabilitado
 * (é o estado normal de quem abre a tela).
 */
const DADOS = {
  periodo: "2026-08",
  dre: { receita: 0, custo: 0, resultado: 0, porCategoria: [] },
  dfc: { entradas: 0, saidas: 0, saldo: 0, porCategoria: [] },
  margemEmPontos: null,
  consultasDeIa: 1_284,
  lancamentos: [],
  repasses: [],
  /*
   * ⚠️ NÃO É `null`: o bloco de capital de giro desestrutura `metaMeses` sem
   * guarda, e um `null` aqui derruba a renderização inteira — foi assim que a
   * primeira versão desta bancada reprovou. O objeto é o mínimo que o
   * componente lê, com o cenário mais denso (folga curta), que é o que ocupa
   * mais altura na fileira.
   */
  capitalDeGiro: {
    saldoCents: 4_200_000,
    observadoEm: new Date("2026-08-20T03:00:00.000Z"),
    diasDesdeAObservacao: 3,
    metaMeses: 6,
    custoMedioMensalCents: 1_100_000,
    mesesNaMedia: 3,
    mesesDeFolga: 3.8,
    /*
     * ⚠️ SEM ESTE CAMPO A BANCADA IMPRIME "R$ NaN" — e alguém olharia a tela e
     * abriria um bug que não existe. O componente guarda `=== null` e não
     * `undefined`, e `Math.abs(undefined)` é `NaN`; em produção a camada de
     * dados sempre entrega o campo, então o caminho não é alcançável fora daqui.
     * Fixture incompleta que MOSTRA defeito é tão cara quanto a que o esconde.
     */
    faltaParaMetaCents: 2_400_000,
  },
} as unknown as Parameters<typeof Painel>[0]["dados"];

const quebra = (
  <QuebraTabela
    titulo="Por tipo de chamada"
    descricao="De onde vem o gasto: consulta com IA, importação de prontuário, assistente."
    rotuloDaChave="Tipo"
    linhas={[
      {
        chave: "Consulta com IA",
        chamadas: 1_284,
        chamadasSemPreco: 0,
        custoMicros: 412_000_000,
        inputTokens: 1_200_000,
        outputTokens: 340_000,
        cacheWriteTokens: 0,
        cacheReadTokens: 0,
        thinkingTokens: 0,
      },
      {
        chave: "Assistente",
        chamadas: 312,
        chamadasSemPreco: 40,
        custoMicros: 18_400_000,
        inputTokens: 210_000,
        outputTokens: 90_000,
        cacheWriteTokens: 0,
        cacheReadTokens: 0,
        thinkingTokens: 12_000,
      },
    ]}
    vazio="Nenhuma chamada de IA registrada em agosto de 2026."
  />
);

const precos = (
  <TabelaDePrecos
    precos={
      [
        {
          id: "prc_1",
          provider: "anthropic",
          model: "claude-sonnet-4-5-20250929",
          inputMicrosPerMTok: 15_487_500,
          outputMicrosPerMTok: 77_437_500,
          cacheWriteMicrosPerMTok: 19_359_375,
          cacheReadMicrosPerMTok: 1_548_750,
          usdToBrl: 5.1625,
          usdToBrlDate: new Date("2026-08-21T03:00:00.000Z"),
          usdToBrlSource: "ptax",
          effectiveFrom: new Date("2026-08-01T03:00:00.000Z"),
          createdByAdminId: "adm_1",
          createdAt: new Date("2026-08-01T12:00:00.000Z"),
        },
        {
          id: "prc_2",
          provider: "gemini",
          model: "gemini-2.5-flash",
          inputMicrosPerMTok: 1_548_750,
          outputMicrosPerMTok: 6_195_000,
          cacheWriteMicrosPerMTok: 0,
          cacheReadMicrosPerMTok: 0,
          usdToBrl: null,
          usdToBrlDate: null,
          usdToBrlSource: null,
          effectiveFrom: new Date("2026-06-15T03:00:00.000Z"),
          createdByAdminId: "adm_1",
          createdAt: new Date("2026-06-15T12:00:00.000Z"),
        },
      ] as never
    }
  />
);

/**
 * O TOPO DA `/financeiro/ia` — cabeçalho, o aviso do Deepgram e os três KPIs.
 *
 * ⚠️ Está aqui para o esqueleto poder ser CALIBRADO contra ele. Sem isto, três
 * dos seis blocos do `loading.tsx` ficariam com altura estimada, e o comentário
 * de lá teria de dizer que metade não foi medida — que é o que ele dizia antes
 * desta bancada existir.
 */
const topoDaPagina = (
  <>
    <PageHeader
      breadcrumb={[{ label: "Financeiro", href: "/financeiro" }, { label: "Custo de IA" }]}
      title="Custo de IA"
      description="Quanto a Zyma gastou com modelos de linguagem no período, por tipo de chamada e por modelo — e o preço que produziu esses números."
    />
    <Alert variant="warning" role="note">
      <TriangleAlert aria-hidden />
      <AlertDescription>
        Este é o custo dos <strong className="font-medium">modelos de linguagem</strong>, medido por
        chamada. A transcrição de áudio (Deepgram) ainda não é medida, então o número é um{" "}
        <strong className="font-medium">piso</strong> — não o custo total de IA.
      </AlertDescription>
    </Alert>
    <KpiGrid columns={3}>
      <KpiCard
        label="Gasto no período"
        icon={Wallet}
        value="R$ 430,40"
        hint="Piso — 40 de 1.596 chamadas sem preço."
        semComparacao="Sem comparação com o período anterior nesta tela."
      />
      <KpiCard
        label="Teto do mês"
        icon={Gauge}
        value="R$ 500,00"
        hint="86,1% consumido"
        semComparacao="O teto é configuração, não medição do período."
      />
      <KpiCard
        label="Chamadas no período"
        icon={Activity}
        value="1.596"
        hint="Uma linha por chamada ao provedor — o laço de ferramenta conta várias por pergunta."
        semComparacao="Sem comparação com o período anterior nesta tela."
      />
    </KpiGrid>
  </>
);

const CENARIOS = [
  {
    id: "faixa-de-acoes",
    titulo: "Financeiro — a faixa de ações com o SEGUNDO botão (sprint 7)",
    nota: "Medir a 375px: os dois alvos ficam com 44px nos dois eixos, e a fileira não quebra nem sobrepõe o mês?",
    no: () => <Painel dados={DADOS} periodoCorrente="2026-08" />,
  },
  {
    /*
     * ☠️ O PIOR PAR DE NOMES DE MÊS, e ele NÃO é o que calhou na fixture.
     *
     * A faixa fica mais apertada exatamente em 640px, onde os rótulos dos dois
     * botões aparecem. Quanto sobra ali depende do texto da navegação de mês —
     * e "julho/setembro" não é o caso extremo. Janeiro é: os vizinhos são
     * "dezembro de 2025" e "fevereiro de 2026", os dois nomes mais longos do
     * português, com um deles ainda carregando o ano anterior.
     *
     * Medir só o mês da fixture seria a forma do `AC-6.1.5`: medição verdadeira
     * sobre a instância errada.
     */
    id: "faixa-de-acoes-pior-mes",
    titulo: "Financeiro — a faixa em JANEIRO (dezembro de 2025 × fevereiro de 2026)",
    nota: "O par de nomes mais longo do ano. É aqui que a fileira quebra, se for quebrar.",
    no: () => (
      <Painel
        dados={{ ...DADOS, periodo: "2026-01" } as typeof DADOS}
        periodoCorrente="2026-08"
      />
    ),
  },
  {
    id: "quebra-consumo",
    titulo: "Custo de IA — a quebra por tipo, com uma linha PARCIAL",
    nota: "A marca de piso cabe na célula sem empurrar a linha? O aviso acima da tabela é legível a 375px?",
    no: () => quebra,
  },
  {
    id: "tabela-precos",
    titulo: "Custo de IA — o histórico de preços, com e sem cotação",
    nota: "As duas origens (Banco Central / informado em real) se distinguem sem depender de cor?",
    no: () => precos,
  },
  {
    id: "topo-da-pagina",
    titulo: "Custo de IA — cabeçalho, aviso do Deepgram e os três KPIs",
    nota: "É contra estas alturas que o esqueleto se calibra. Diferença = salto a cada troca de mês.",
    no: () => topoDaPagina,
  },
  {
    /*
     * ⚠️ A LISTA DE CLIENTES ENTRA PARA O `AC-7.3.4` PODER SER MEDIDO.
     *
     * O critério tem duas metades: a opção no `SortSelect` (estrutural, provada
     * na suíte) e a coluna aparecendo SÓ a partir de `xl`. A segunda é largura,
     * e largura não se prova lendo classe — é a regra do "Não repetir" com
     * lastro de três ocorrências.
     */
    id: "lista-clientes",
    titulo: "Clientes — a coluna IA (mês), que só existe a partir de xl (B49)",
    nota: "Medir em 1024 e 1280: a coluna some abaixo de xl? A largura intrínseca da tabela cabe?",
    no: () => (
      <ClientsTable
        items={[
          {
            tenantId: "t1",
            name: "Clínica Alfa",
            slug: "alfa",
            plan: "CLINICA",
            status: "ACTIVE",
            currentPeriodEnd: new Date("2026-09-01T03:00:00.000Z"),
            memberCount: 4,
            createdAt: new Date("2026-01-10T03:00:00.000Z"),
          },
        ] as never}
        state={{ status: null, search: "", sortBy: "ia", sortDir: "desc", page: 1 }}
        suspensos={new Set()}
        franquia={{ t1: { usadas: 412, limite: 500, porExcecao: false } }}
      />
    ),
  },
  {
    id: "esqueleto",
    titulo: "Custo de IA — o esqueleto (loading.tsx)",
    nota: "Comparar a altura de cada bloco com a do cenário real acima. Diferença = salto a cada troca de mês.",
    no: () => <IaLoading />,
  },
];

describe("bancada do sprint 7", () => {
  it("despeja a marcação real — e nenhum cenário pode sair vazio", () => {
    const partes: string[] = [];
    for (const c of CENARIOS) {
      const { container } = render(<div className="flex flex-col gap-4">{c.no()}</div>);
      const corpo = container.innerHTML;
      /* ⚠️ Afirmação por CENÁRIO: um bloco que renderiza nada passaria batido
         numa checagem só do total, e alguém mediria o vazio. */
      expect(corpo.length, `cenário "${c.id}" saiu vazio`).toBeGreaterThan(200);
      partes.push(
        `<section class="cenario" data-cenario="${c.id}">` +
          `<h2 class="rotulo">${c.titulo}</h2>` +
          `<p class="nota">${c.nota}</p>` +
          `<div class="palco">${corpo}</div></section>`,
      );
      cleanup();
    }

    const html = partes.join("\n");
    writeFileSync(SAIDA, html, "utf8");

    for (const c of CENARIOS) expect(html, c.id).toContain(`data-cenario="${c.id}"`);

    /* As decisões do sprint que precisam estar VISÍVEIS na bancada. */
    expect(html, "os dois botões da faixa").toContain("Custo de IA");
    expect(html, "a entrada antiga continua").toContain("Custos variáveis");
    expect(html, "a marca de piso da linha parcial").toContain("sem preço");
    expect(html, "a origem da cotação").toContain("Banco Central");
    expect(html, "a ausência de cotação tem texto, não traço").toContain("informado em real");
    /* ⚠️ E o `role="alert"` NÃO pode ter virado o padrão das ressalvas (B268). */
    expect((html.match(/role="note"/g) ?? []).length).toBeGreaterThan(0);

    console.log(`[bancada-ia] marcação em ${SAIDA}`);
    /*
     * ⚠️ TETO DE 20s, E ELE É NECESSÁRIO — medido, não precaução.
     *
     * Este caso renderiza SETE árvores de componente de produção (o painel
     * financeiro inteiro entre elas). Sob máquina carregada ele passou de
     * 5.498ms e estourou o teto padrão do vitest, reprovando por TEMPO — e um
     * vermelho por tempo numa bancada é pior que inútil: manda procurar defeito
     * onde não há.
     */
  }, 20_000);
});
