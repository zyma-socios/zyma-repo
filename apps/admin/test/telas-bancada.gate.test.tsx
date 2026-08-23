import { writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { cleanup, render } from "@testing-library/react";
import { TrendingUp, Users, Wallet } from "lucide-react";
import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * 🔧 BANCADA DAS TELAS — o que os lotes 1 a 4 mudaram, para o dono validar.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * POR QUE ISTO EXISTE
 *
 * O painel vive atrás de login com 2FA TOTP, e o dono pediu para ver as telas
 * antes de aprovar o design. Sem sessão não há como abrir `/financeiro` no
 * navegador — e jsdom não faz layout, então "renderizar no teste" não mostra
 * nada que valha olhar.
 *
 * O caminho é o mesmo da `cobrancas-bancada.gate.test.tsx`, ampliado: renderiza
 * os componentes REAIS com dados REAIS, despeja a marcação, e ela é casada com a
 * folha COMPILADA do próprio `apps/admin` (baixada do dev server) e aberta no
 * navegador — 375px e desktop, tema claro e escuro.
 *
 * ⚠️ NÃO É A TELA INTEIRA, e a distinção é honesta: aqui estão os BLOCOS que
 * mudaram, um embaixo do outro, sem a grade da página, sem as abas e sem o
 * `PageHeader` de cada rota. Responde "o que eu mexi está legível e coerente",
 * e não "a rota inteira está certa". A segunda continua exigindo sessão.
 *
 * ⚠️ E ELE AFIRMA, senão não é teste: uma bancada que despeja marcação vazia
 * ficaria verde e o dono validaria uma página em branco — a mesma forma de
 * defeito que esta série perseguiu do começo ao fim.
 */

vi.mock("next/link", () => ({
  default: ({ href, children, className }: Record<string, unknown>) => (
    <a href={href as string} className={className as string}>
      {children as React.ReactNode}
    </a>
  ),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));

const { KpiCard, KpiGrid } = await import("@/app/(admin)/_components/kpi-card");
const { PageHeader } = await import("@/app/(admin)/_components/page-header");
const { EditorDeFaixas, novaLinhaDeFaixa } = await import(
  "@/app/(admin)/financeiro/custos/_components/editor-de-faixas"
);
const { HistoricoDeRegras } = await import(
  "@/app/(admin)/financeiro/custos/_components/historico-de-regras"
);
const { ApiCostBlock } = await import(
  "@/app/(admin)/clientes/[tenantId]/_components/api-cost-block"
);
const { Alert, AlertDescription, AlertTitle } = await import("@repo/ui/alert");
const { Badge } = await import("@repo/ui/badge");
const { Tabs, TabsList, TabsTrigger } = await import("@repo/ui/tabs");
const { Input } = await import("@repo/ui/input");
const { Label } = await import("@repo/ui/label");

afterEach(cleanup);

const SAIDA = join(tmpdir(), "zyma-bancada-telas.html");

const custo = (vemDaEnv: boolean, period: string) =>
  ({
    ok: true as const,
    data: {
      available: true as const,
      period,
      aiConsultsCount: 1_284,
      avgCostCentsPerConsult: 85,
      estimatedTotalCents: 109_140,
      avgCostVemDaEnv: vemDaEnv,
    },
  }) as Parameters<typeof ApiCostBlock>[0]["current"];

const regra = (over: Record<string, unknown> = {}) => ({
  id: "r_1",
  key: "ASSINATURA_DIGITAL" as const,
  validFrom: "2026-08",
  note: "Renegociação com o PSC — desconto por volume a partir de 1.000.",
  createdAt: new Date("2026-08-01T12:00:00Z"),
  corrigeId: null,
  faixas: [
    { minQty: 1, maxQty: 999, unitCents: 250 },
    { minQty: 1_000, maxQty: null, unitCents: 190 },
  ],
  ...over,
});

/* ── Os cenários, na ordem em que os lotes mexeram ────────────────────────── */

const CENARIOS: { id: string; titulo: string; nota: string; no: () => React.ReactElement }[] = [
  {
    id: "ui-alert",
    titulo: "Design system — as variantes do Alert (lote 1: B61, B62, B268)",
    nota: "warning nasceu no lote 1; role='note' é o que impede ressalva permanente de interromper a leitura de tela.",
    no: () => (
      <div className="flex flex-col gap-3">
        <Alert variant="destructive">
          <AlertTitle as="h3">Não foi possível salvar</AlertTitle>
          <AlertDescription>Informe o preço de todas as faixas.</AlertDescription>
        </Alert>
        <Alert variant="warning" role="note">
          <AlertDescription>
            Este número ainda vem da configuração do servidor, não daqui.
          </AlertDescription>
        </Alert>
        <Alert variant="success">
          <AlertDescription>Regra publicada — vale a partir de setembro de 2026.</AlertDescription>
        </Alert>
        <Alert>
          <AlertDescription>Bloco informativo, sem tom.</AlertDescription>
        </Alert>
      </div>
    ),
  },
  {
    id: "ui-selos",
    titulo: "Design system — os selos (lote 1: B159 a 24%; lote 3: B313 trocou os papéis)",
    nota: "24% é TETO: a 28% o texto cai para 4,39 e reprova AA.",
    no: () => (
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="success">vigente</Badge>
        <Badge variant="neutral">corrigida</Badge>
        <Badge variant="warning">modo de teste</Badge>
        <Badge variant="info">a partir de setembro de 2026</Badge>
        <Badge variant="danger">revogada</Badge>
      </div>
    ),
  },
  {
    id: "ui-abas",
    titulo: "Design system — o gatilho de aba (lote 1: B327, 44px no toque)",
    nota: "A TabsList é h-auto: a altura sai do gatilho, e o anel morto de 4px acabou.",
    no: () => (
      <Tabs value="a">
        <TabsList>
          <TabsTrigger value="a">Lançamentos</TabsTrigger>
          <TabsTrigger value="b">Repasses</TabsTrigger>
        </TabsList>
      </Tabs>
    ),
  },
  {
    id: "ui-campo-ocupado",
    titulo: "Design system — campo salvando (lote 3: B204, aria-busy)",
    nota: "O TEXTO atenua e o cursor conta o resto; a BORDA fica fora, porque no claro é ela que delimita o campo.",
    no: () => (
      <div className="flex max-w-sm flex-col gap-3">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="b1" required>
            Preço
          </Label>
          <Input id="b1" defaultValue="2,50" />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="b2" required>
            Preço (salvando)
          </Label>
          <Input id="b2" aria-busy defaultValue="2,50" />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="b3" required>
            Preço (recusado)
          </Label>
          <Input id="b3" aria-invalid defaultValue="" placeholder="0,33" />
        </div>
      </div>
    ),
  },
  {
    id: "kpis",
    titulo: "Início e Financeiro — a faixa de indicadores (lote 1: B205; lote 3: B244)",
    nota: "O rodapé âmbar é o B244: o número diz de onde veio. A grade passa por 2 colunas antes de abrir.",
    no: () => (
      <KpiGrid columns={3}>
        <KpiCard
          label="Gastos no mês"
          icon={Wallet}
          value="R$ 1.091,40"
          hint="1.284 consultas com IA"
          delta={{
            atual: 109_140,
            anterior: 92_300,
            base: "vs julho de 2026",
            formato: "percentual",
            tone: "neutro",
            nota: { subiu: "mais uso de IA", caiu: "menos uso de IA" },
          }}
          footer={
            <p className="flex items-start gap-1.5 rounded-md bg-surface-warning px-2.5 py-2 text-caption text-warning-strong">
              <span>
                Base vinda da configuração do servidor, não de uma regra.{" "}
                <a href="/financeiro/custos" className="underline underline-offset-2">
                  Definir em Custos
                </a>
                .
              </span>
            </p>
          }
        />
        <KpiCard
          label="Margem"
          icon={TrendingUp}
          value="—"
          valueMuted
          semComparacao="Sem receita no mês — margem não existe, e o prejuízo está no resultado."
        />
        <KpiCard
          label="Novos clientes"
          icon={Users}
          value="2"
          hint="agosto de 2026"
          delta={{
            atual: 2,
            anterior: 1,
            base: "vs julho de 2026",
            formato: "absoluto",
            tone: "positivo",
          }}
        />
      </KpiGrid>
    ),
  },
  {
    id: "cabecalho",
    titulo: "Cabeçalho de página (lote 4: B121 travou o breadcrumb)",
    nota: "O separador é IRMÃO do item — filho produzia <li> dentro de <li>.",
    no: () => (
      <PageHeader
        breadcrumb={[{ label: "Clientes", href: "/clientes" }, { label: "Clínica São Lucas" }]}
        title="Clínica São Lucas"
        description="Quanto entrou, quanto saiu e quanto sobrou."
        badge={<Badge variant="warning">modo de teste</Badge>}
        count="27 clínicas"
        meta={
          <>
            <span>clinica-sao-lucas</span>
            <span>·</span>
            <span>12.345.678/0001-90</span>
            <span>·</span>
            <span>desde março de 2026</span>
          </>
        }
        actions={
          <div className="grid w-full grid-cols-2 items-start gap-2 sm:flex sm:w-auto">
            <button type="button" className="h-11 rounded-sm bg-primary px-4 text-sm font-medium text-on-primary sm:h-10">
              Lançar
            </button>
            <button type="button" className="h-11 rounded-sm border border-border px-4 text-sm font-medium text-text sm:h-10">
              Repasse
            </button>
          </div>
        }
      />
    ),
  },
  {
    id: "custo-ficha",
    titulo: "Ficha do cliente — custo estimado (lote 3: B244 + a caixa à mão virou Alert)",
    nota: "A ressalva é role='note': ela vem do servidor e está presente desde o load.",
    no: () => (
      <ApiCostBlock
        current={custo(true, "2026-08")}
        previous={custo(true, "2026-07")}
        /* O medido do sprint 7 (D116) — com consumo e com preço, que é o estado
           em que a caixa fica mais ALTA e portanto o que a bancada precisa ver. */
        medido={{
          chave: "t1",
          chamadas: 120,
          chamadasSemPreco: 0,
          custoMicros: 102_000_000,
          inputTokens: 1_000,
          outputTokens: 500,
          cacheWriteTokens: 0,
          cacheReadTokens: 0,
          thinkingTokens: 0,
        }}
      />
    ),
  },
  {
    id: "faixas",
    titulo: "Custos — o editor de faixas (lote 3: B315, B265, B263, B312)",
    nota: "A 1ª faixa é TEXTO (não campo apagado); cada linha diz o intervalo DELA; a de 500 está fora de ordem e marcada.",
    no: () => (
      <div className="max-w-2xl">
        <EditorDeFaixas
          linhas={[
            novaLinhaDeFaixa({ minQty: "1", preco: "2,50" }),
            novaLinhaDeFaixa({ minQty: "500", preco: "" }),
            novaLinhaDeFaixa({ minQty: "200", preco: "1,90" }),
          ]}
          onChange={() => {}}
          porFaixa
          unidade="por documento assinado"
          errosDePreco={new Set(["faixa_2"])}
        />
      </div>
    ),
  },
  {
    id: "historico-regras",
    titulo: "Custos — o histórico de regras (lote 3: B274, B316, B313)",
    nota: "A regra PROGRAMADA se distingue da vigente; os selos trocaram de papel.",
    no: () => (
      <div className="max-w-2xl">
        <HistoricoDeRegras
          regras={[
            regra({ id: "r_3", validFrom: "2026-10", note: "Programada — o novo contrato começa em outubro." }),
            regra({ id: "r_2", validFrom: "2026-08", corrigeId: "r_1", note: "Correção: o desconto era 190, não 210." }),
            regra({ id: "r_1", validFrom: "2026-08", note: "Renegociação com o PSC." }),
            regra({ id: "r_0", validFrom: "2026-01", note: "Tabela de entrada." }),
          ]}
          vigente={{ id: "r_2" }}
          periodo="2026-08"
        />
      </div>
    ),
  },
];

describe("bancada das telas", () => {
  it("despeja os blocos reais — e nenhum pode sair vazio", () => {
    const partes: string[] = [];
    for (const c of CENARIOS) {
      const { container } = render(<div className="flex flex-col gap-4">{c.no()}</div>);
      const corpo = container.innerHTML;
      /* ⚠️ Afirmação por CENÁRIO: um bloco que renderiza nada passaria batido
         numa checagem só do total. */
      expect(corpo.length, `cenário "${c.id}" saiu vazio`).toBeGreaterThan(120);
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
    /* As decisões que o dono precisa reconhecer nas telas. */
    expect(html, "B315: a 1ª faixa virou texto").toContain("de 1 a 499");
    expect(html, "B265: cada campo diz o próprio intervalo").toContain("de 200 daí para cima");
    expect(html, "B263: a faixa sem preço se marca").toContain("Falta o preço desta faixa");
    expect(html, "B244: o número diz de onde veio").toContain("configuração do servidor");
    expect(html, "B274: a regra programada se distingue").toContain("a partir de");
    /* ⚠️ E o `role="alert"` NÃO pode ter virado o padrão das ressalvas (B268). */
    expect((html.match(/role="note"/g) ?? []).length).toBeGreaterThan(0);

    console.log(`[bancada-telas] marcação em ${SAIDA}`);
  });
});
