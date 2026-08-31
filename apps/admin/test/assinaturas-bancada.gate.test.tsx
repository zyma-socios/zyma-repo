import { writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * 🔧 BANCADA DO SPRINT 5 (SPEC-ICP-CERTILLION, feature 5.2) — a marcação REAL
 * da página de consumo de assinaturas, para o gate de design MEDIR.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ ESTE ARQUIVO NÃO MEDE NADA. Ele DESPEJA para que se meça — a mesma regra
 * da irmã `ia-bancada.gate.test.tsx`: trava de geometria lida do fonte aprova
 * a geometria errada (AC-6.1.5, três ocorrências). A marcação de produção sai
 * daqui, é casada com a folha COMPILADA do `apps/admin` e medida no navegador
 * com `getBoundingClientRect()`. O número medido vai para o relatório do gate
 * (`docs/gates/icp-certillion-5-design-r1.md`) e para os comentários do
 * código — nunca uma conta refeita a partir das classes.
 *
 * AS PERGUNTAS DESTA BANCADA:
 *
 *   1. **A fileira de atalhos do `/financeiro`** — a trava ⛔ do componente
 *      exige medição ANTES de um terceiro controle, e o dono decidiu (nota
 *      `ponto_de_entrada_da_5_2`, 30/08/2026) que o atalho entraria SE
 *      coubesse. FOI MEDIDO com o terceiro controle aplicado ao `Painel` REAL
 *      (medir cópia seria a forma do AC-6.1.5) e NÃO COUBE: a 375px sim (três
 *      alvos de 44px, 8px de folga), mas a 640px a nav de mês foi espremida a
 *      157,6px — link do mês anterior com largura ZERO, mês central em três
 *      linhas. O atalho NÃO entrou, e o cenário daqui afirma a AUSÊNCIA para
 *      a decisão não ser desfeita sem nova medição.
 *   2. **A página nova inteira** (cabeçalho, banner de 80%, KPIs, detalhe por
 *      tenant com os três selos) a 375px e desktop — contraste, toque, scroll.
 *   3. **O esqueleto** (`assinaturas/loading.tsx`), cujo docblock declara as
 *      alturas como NÃO medidas — é contra os cenários daqui que ele se
 *      calibra.
 *
 * ⚠️ E ELE AFIRMA, senão não é teste: bancada que despeja marcação vazia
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
  usePathname: () => "/financeiro/assinaturas",
}));

const { Painel } = await import("@/app/(admin)/financeiro/_components/painel-financeiro");
const { KpisDeConsumo } = await import(
  "@/app/(admin)/financeiro/assinaturas/_components/kpis-de-consumo"
);
const { DetalhePorTenant } = await import(
  "@/app/(admin)/financeiro/assinaturas/_components/detalhe-por-tenant"
);
const { PageHeader } = await import("@/app/(admin)/_components/page-header");
const { PeriodSelect } = await import("@/app/(admin)/_components/period-select");
const AssinaturasLoading = (await import("@/app/(admin)/financeiro/assinaturas/loading"))
  .default;

afterEach(cleanup);

const SAIDA = join(tmpdir(), "zyma-bancada-assinaturas.html");

/** Mesma razão da fixture da bancada da IA: o mínimo que o `Painel` exige. */
const DADOS_FINANCEIRO = {
  periodo: "2026-08",
  dre: { receita: 0, custo: 0, resultado: 0, porCategoria: [] },
  dfc: { entradas: 0, saidas: 0, saldo: 0, porCategoria: [] },
  margemEmPontos: null,
  consultasDeIa: 1_284,
  lancamentos: [],
  repasses: [],
  capitalDeGiro: {
    saldoCents: 4_200_000,
    observadoEm: new Date("2026-08-20T03:00:00.000Z"),
    diasDesdeAObservacao: 3,
    metaMeses: 6,
    custoMedioMensalCents: 1_100_000,
    mesesNaMedia: 3,
    mesesDeFolga: 3.8,
    faltaParaMetaCents: 2_400_000,
  },
} as unknown as Parameters<typeof Painel>[0]["dados"];

const KB = 1024;
const MB = 1024 * KB;

/**
 * KPIs no cenário mais DENSO que a tela produz: banner de 80% armado
 * (168 de 200 = 84%), excedente de transferência convertendo em equivalentes,
 * hints de duas linhas. É o que ocupa mais altura — o esqueleto se calibra
 * pelo comum, mas o transbordo se mede pelo denso.
 */
const KPIS_DENSO = {
  ok: true as const,
  data: {
    periodo: "2026-08",
    assinaturas: 168,
    bytesTransferidos: 45 * MB,
    linhasSemMedicao: 0,
  },
};

/** O caso COMUM (sem banner, dentro da franquia) — calibra o esqueleto. */
const KPIS_COMUM = {
  ok: true as const,
  data: {
    periodo: "2026-08",
    assinaturas: 42,
    bytesTransferidos: 3 * MB,
    linhasSemMedicao: 0,
  },
};

/** Piso: linhas cobradas sem medição de transferência. */
const KPIS_PISO = {
  ok: true as const,
  data: {
    periodo: "2026-08",
    assinaturas: 42,
    bytesTransferidos: 3 * MB,
    linhasSemMedicao: 7,
  },
};

const KPIS_VAZIO = {
  ok: true as const,
  data: { periodo: "2026-07", assinaturas: 0, bytesTransferidos: 0, linhasSemMedicao: 0 },
};

const ERRO = {
  ok: false as const,
  code: "internal" as const,
  error: "A leitura auditada falhou — a auditoria não registrou a consulta.",
};

/** As linhas cobrem TODOS os estados do selo (AC-5.2.7) e as origens do teto. */
const LINHAS = [
  {
    tenantId: "t1",
    nome: "Clínica Santa Efigênia de Odontologia Avançada",
    plano: "CLINICA" as const,
    assinaturas: 700,
    teto: 700,
    porExcecao: false,
  },
  {
    tenantId: "t2",
    nome: "Clínica Alfa",
    plano: "CLINICA" as const,
    assinaturas: 620,
    teto: 700,
    porExcecao: false,
  },
  {
    tenantId: "t3",
    nome: "Consultório Beta",
    plano: "SOLO" as const,
    assinaturas: 180,
    teto: 350,
    porExcecao: true,
  },
  {
    tenantId: "t4",
    nome: "Clínica Gama",
    plano: null,
    assinaturas: 12,
    teto: 0,
    porExcecao: false,
  },
  {
    tenantId: "t5",
    nome: "Clínica Delta",
    plano: "CLINICA" as const,
    assinaturas: 30,
    teto: null,
    porExcecao: true,
  },
];

const OPCOES = [
  { valor: "2026-08", rotulo: "agosto de 2026" },
  { valor: "2026-07", rotulo: "julho de 2026" },
];

/** A composição REAL de `assinaturas/page.tsx`, com dados nas props. */
function Pagina({
  kpis,
  linhas,
  ehCorrente = true,
  periodoLabel = "agosto de 2026",
}: {
  kpis: Parameters<typeof KpisDeConsumo>[0]["resultado"];
  linhas: Parameters<typeof DetalhePorTenant>[0]["resultado"];
  ehCorrente?: boolean;
  periodoLabel?: string;
}) {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        breadcrumb={[
          { label: "Financeiro", href: "/financeiro" },
          { label: "Assinaturas digitais" },
        ]}
        title="Assinaturas digitais"
        description="Quantas assinaturas ICP-Brasil a base consumiu no período, quanto isso deve custar na fatura da Certillion, e quem está perto do próprio teto."
        actions={
          <PeriodSelect periodo="2026-08" opcoes={OPCOES} base="/financeiro/assinaturas" />
        }
      />
      <KpisDeConsumo
        resultado={kpis}
        periodoLabel={periodoLabel}
        ehPeriodoCorrente={ehCorrente}
        hardCap={200}
      />
      <section aria-label={`Consumo por cliente em ${periodoLabel}`}>
        <DetalhePorTenant
          resultado={linhas}
          periodoLabel={periodoLabel}
          ehPeriodoCorrente={ehCorrente}
        />
      </section>
    </div>
  );
}

const CENARIOS = [
  {
    id: "fileira-sem-terceiro-controle",
    titulo: "Financeiro — a fileira de atalhos SEGUE com dois controles (⛔ medido, não coube)",
    nota: "Medição de 30/08/2026: com três controles, a 640px a nav de mês colapsa (link a 0px, mês em 3 linhas). O atalho de assinaturas NÃO entrou.",
    no: () => <Painel dados={DADOS_FINANCEIRO} periodoCorrente="2026-08" />,
  },
  {
    id: "fileira-pior-mes",
    titulo: "Financeiro — a fileira em JANEIRO (dezembro de 2025 × fevereiro de 2026)",
    nota: "O par de nomes mais longo do ano — é aqui que a fileira quebra, se for quebrar (lição da bancada do sprint 7).",
    no: () => (
      <Painel
        dados={{ ...DADOS_FINANCEIRO, periodo: "2026-01" } as typeof DADOS_FINANCEIRO}
        periodoCorrente="2026-08"
      />
    ),
  },
  {
    id: "pagina-densa",
    titulo: "Assinaturas — banner de 80%, excedente de transferência e os três selos",
    nota: "O cenário mais denso: contraste do banner e dos selos, toque, hierarquia KPIs→tabela, card do mobile com 4 linhas.",
    no: () => <Pagina kpis={KPIS_DENSO} linhas={{ ok: true, data: LINHAS }} />,
  },
  {
    id: "pagina-comum",
    titulo: "Assinaturas — o caso comum (sem banner, dentro da franquia)",
    nota: "É contra ESTAS alturas que o esqueleto se calibra (cabeçalho, cartão de KPI, card+tabela).",
    no: () => (
      <Pagina kpis={KPIS_COMUM} linhas={{ ok: true, data: LINHAS.slice(1, 4) }} />
    ),
  },
  {
    id: "kpis-piso",
    titulo: "Assinaturas — transferência como PISO (linhas cobradas sem medição)",
    nota: "O hint de piso cabe no cartão sem empurrar a grade?",
    no: () => (
      <KpisDeConsumo
        resultado={KPIS_PISO}
        periodoLabel="agosto de 2026"
        ehPeriodoCorrente
        hardCap={200}
      />
    ),
  },
  {
    id: "periodo-passado",
    titulo: "Assinaturas — período PASSADO (selo vira —, banner suprimido)",
    nota: "84% do teto e NENHUM banner (tempo verbal); coluna Situação neutra com a razão na descrição.",
    no: () => (
      <Pagina
        kpis={KPIS_DENSO}
        linhas={{ ok: true, data: LINHAS }}
        ehCorrente={false}
        periodoLabel="julho de 2026"
      />
    ),
  },
  {
    id: "estados-vazios",
    titulo: "Assinaturas — vazio POR widget (nunca tabela de zeros)",
    nota: "Texto próprio nos dois widgets; nenhum zero inventado.",
    no: () => (
      <Pagina
        kpis={KPIS_VAZIO}
        linhas={{ ok: true, data: [] }}
        ehCorrente={false}
        periodoLabel="julho de 2026"
      />
    ),
  },
  {
    id: "estados-de-erro",
    titulo: "Assinaturas — erro POR widget, com retry alcançável",
    nota: "A falha de um não derruba o outro (AC-5.2.3); o botão de retry tem 44px?",
    no: () => <Pagina kpis={ERRO} linhas={ERRO} />,
  },
  {
    id: "esqueleto",
    titulo: "Assinaturas — o esqueleto (loading.tsx)",
    nota: "Comparar a altura de cada bloco com o cenário COMUM acima. Diferença = salto a cada troca de mês.",
    no: () => <AssinaturasLoading />,
  },
];

describe("bancada do sprint 5 (consumo de assinaturas)", () => {
  it("despeja a marcação real — e nenhum cenário pode sair vazio", () => {
    const partes: string[] = [];
    for (const c of CENARIOS) {
      const { container } = render(<div className="flex flex-col gap-4">{c.no()}</div>);
      const corpo = container.innerHTML;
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
    const fileira = partes.find((p) => p.includes('data-cenario="fileira-sem-terceiro-controle"'))!;
    /*
     * ⛔ A DECISÃO MEDIDA VIRA TRAVA: o atalho para /financeiro/assinaturas NÃO
     * entrou na fileira (não coube a 640px — ver o docblock). Quem o adicionar
     * derruba este teste de propósito, e o preço é medir de novo primeiro.
     */
    expect(fileira, "a fileira NÃO ganhou o terceiro atalho").not.toContain(
      "/financeiro/assinaturas",
    );
    expect(fileira, "os dois atalhos do sprint 7 continuam").toContain("Custos variáveis");
    expect(fileira, "os dois atalhos do sprint 7 continuam").toContain("Custo de IA");
    expect(html, "o banner de 80% no período corrente").toContain(
      "perto do teto da credencial",
    );
    expect(html, "o rótulo de estimativa com a data da proposta").toContain("Estimativa (");
    expect(html, "o selo do teto atingido").toContain("no teto");
    expect(html, "o fail-closed do resolvedor tem selo próprio").toContain(
      "sem teto resolvido",
    );
    expect(html, "a origem por exceção fica visível").toContain("exceção");
    /* ⚠️ O banner vem do servidor e está no load: `note`, nunca `alert` (B268). */
    expect(html).toContain('role="note"');

    console.log(`[bancada-assinaturas] marcação em ${SAIDA}`);
  }, 20_000);
});
