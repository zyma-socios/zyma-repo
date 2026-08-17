import { z } from "zod";
import { inicioDoMesNoFusoDoNegocio } from "./fuso";

/**
 * Financeiro DA ZYMA — vocabulário e contratos (Sprint 9, D68).
 *
 * ⚠️ NÃO é o financeiro da clínica. Aquele é `FinanceTransaction` e irmãos, por
 * `tenantId` e sob RLS, e vive no `apps/web`. Este é o da EMPRESA: quanto
 * gastamos, quanto entrou, quanto sobrou. Mesma palavra, domínios opostos.
 */

/* ── O que o lançamento é ─────────────────────────────────────────────── */

/** Espelha `LedgerEntryKind` do Prisma. O sinal do valor sai daqui. */
export const LedgerKindSchema = z.enum(["RECEITA", "CUSTO"]);
export type LedgerKind = z.infer<typeof LedgerKindSchema>;

/**
 * Espelha `LedgerCategory` do Prisma.
 *
 * ⚠️ FECHADO, pela mesma régua da D62. Categoria digitada à mão vira "infra",
 * "Infra" e "infraestrutura" em três meses — e aí nenhum relatório soma o que
 * deveria somar, sem que nada apareça quebrado.
 */
export const LedgerCategorySchema = z.enum([
  "ASSINATURA",
  "CONTRATO_DIRETO",
  "IA_RECARGA",
  "ICP",
  "INFRAESTRUTURA",
  "DOMINIO",
  "FERRAMENTA",
  "IMPOSTO",
  "OUTRO",
]);
export type LedgerCategory = z.infer<typeof LedgerCategorySchema>;

export const LEDGER_CATEGORY_LABEL: Record<LedgerCategory, string> = {
  ASSINATURA: "Assinatura de cliente",
  CONTRATO_DIRETO: "Contrato fechado fora do Stripe",
  IA_RECARGA: "Recarga de crédito de IA",
  ICP: "Crédito de assinatura digital",
  INFRAESTRUTURA: "Infraestrutura",
  DOMINIO: "Domínio",
  FERRAMENTA: "Ferramenta",
  IMPOSTO: "Imposto",
  OUTRO: "Outro",
};

/**
 * Qual categoria combina com qual natureza.
 *
 * As duas receitas são `ASSINATURA` e `CONTRATO_DIRETO`, e a diferença entre
 * elas é de PROCEDÊNCIA, não de valor — ver `CATEGORIA_DE_RECEITA_MANUAL`.
 */
export const CATEGORIA_E_RECEITA: Record<LedgerCategory, boolean> = {
  ASSINATURA: true,
  CONTRATO_DIRETO: true,
  IA_RECARGA: false,
  ICP: false,
  INFRAESTRUTURA: false,
  DOMINIO: false,
  FERRAMENTA: false,
  IMPOSTO: false,
  OUTRO: false,
};

/* ── Criar lançamento ─────────────────────────────────────────────────── */

/**
 * Valor em CENTAVOS e sempre positivo — o sinal é do `kind`.
 *
 * Teto de R$ 1.000.000 por lançamento: não é limite de negócio, é rede contra
 * dedo escorregado. Um zero a mais num custo de infra distorce a margem do mês
 * inteiro, e o número errado só aparece quando alguém for decidir repasse.
 */
export const LANCAMENTO_MAX_CENTS = 100_000_000;

const CentavosSchema = z
  .number()
  .int("o valor é em centavos — sem decimal")
  .positive("o valor é sempre positivo; quem dá o sinal é a natureza do lançamento")
  .max(LANCAMENTO_MAX_CENTS, "valor acima do teto — confira se não sobrou um zero");

/**
 * ⚠️ AS DUAS DATAS SÃO OBRIGATÓRIAS, e nenhuma tem default.
 *
 * A tentação é assumir "competência = caixa" e pedir uma só. Isso apagaria o
 * ponto inteiro do modelo: com crédito PRÉ-PAGO as duas divergem por
 * construção — uma recarga paga em agosto e consumida em setembro pertence a
 * agosto no DFC e a setembro no DRE. Quem lança é obrigado a pensar nas duas,
 * porque só ele sabe qual é qual.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * ⚠️ A MENSAGEM É EM PORTUGUÊS, E NOMEIA QUAL DAS DUAS DATAS.
 *
 * As actions do financeiro devolvem `issues[0].message` direto para o usuário —
 * decisão deliberada, porque as regras aqui são de NEGÓCIO e um "dados
 * inválidos" genérico deixaria a pessoa adivinhando qual campo recusou. O preço
 * disso é que TODA mensagem deste arquivo é texto de interface.
 *
 * A do Zod não era: campo de data em branco produzia `"Invalid ISO datetime"`,
 * em inglês, num painel inteiro em português — e sem dizer QUAL data, num
 * formulário que tem duas.
 */
const dataSchema = (qual: string) =>
  z.string().datetime({ message: `${qual} inválida — escolha um dia no calendário` });

/**
 * Quais receitas PODEM ser digitadas — e por que as duas não são a mesma coisa.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * A REGRA MUDOU EM 14/08/2026, E A METADE QUE FICOU É A QUE IMPORTA
 *
 * O sprint 9 nasceu com uma regra só: receita não se digita, ela vem das
 * faturas pagas do Stripe. O dono levantou o caso que a regra não previa —
 * contrato fechado por fora, sem passar pelo checkout —, e ele é real: receita
 * que existe e que ficaria fora do relatório. Mentira por omissão num painel
 * que decide repasse entre sócios é tão cara quanto número inventado.
 *
 * Então a porta abriu, mas não a mesma porta. `ASSINATURA` continua FECHADA
 * para digitação, e o motivo não é desconfiança de quem digita: é que aquele
 * número existe para BATER com o que o Stripe cobrou. Ele só serve de
 * conferência enquanto for medido; uma linha digitada ali faz o total divergir
 * da fatura sem deixar rastro de qual dos dois está certo, e some a única
 * ferramenta que temos para detectar erro de importação.
 *
 * `CONTRATO_DIRETO` não tem fatura para conferir — por definição. Digitar é a
 * ÚNICA forma de ele existir, e a lista mostra a origem de cada linha, então
 * ninguém confunde um com o outro ao ler.
 *
 * ⚠️ Quem acrescentar receita nova aqui precisa responder à mesma pergunta:
 * existe uma fonte externa contra a qual este número é conferido? Se existe,
 * ele NÃO entra nesta lista.
 */
export const CATEGORIA_DE_RECEITA_MANUAL: Record<LedgerCategory, boolean> = {
  ASSINATURA: false,
  CONTRATO_DIRETO: true,
  IA_RECARGA: false,
  ICP: false,
  INFRAESTRUTURA: false,
  DOMINIO: false,
  FERRAMENTA: false,
  IMPOSTO: false,
  OUTRO: false,
};

export const CriarLancamentoSchema = z
  .object({
    kind: LedgerKindSchema,
    category: LedgerCategorySchema,
    amountCents: CentavosSchema,
    /** O MOTIVO — pedido explícito do dono para as recargas de IA. */
    description: z.string().trim().max(280).optional(),
    supplier: z.string().trim().max(80).optional(),
    competenceDate: dataSchema("Data do consumo (competência)"),
    cashDate: dataSchema("Data do pagamento (caixa)"),
  })
  .refine((v) => CATEGORIA_E_RECEITA[v.category] === (v.kind === "RECEITA"), {
    message:
      "a categoria não combina com a natureza do lançamento — assinatura e contrato direto são receita, o resto é custo",
    path: ["category"],
  })
  .refine((v) => v.kind !== "RECEITA" || CATEGORIA_DE_RECEITA_MANUAL[v.category], {
    message:
      "receita de assinatura não se lança à mão: ela vem das faturas pagas do Stripe, e é o número que confere com o que foi cobrado. Contrato fechado por fora entra como “Contrato fechado fora do Stripe”.",
    path: ["category"],
  });
export type CriarLancamentoInput = z.infer<typeof CriarLancamentoSchema>;

/* ── Estornar ─────────────────────────────────────────────────────────── */

/**
 * Estorno EXIGE motivo, e o motivo é texto livre de propósito.
 *
 * Diferente do `caseRef` da suspensão (que grava em tabela append-only e por
 * isso é formato fechado), aqui o texto vive no próprio livro-caixa da empresa,
 * que os sócios leem entre si. Um estorno sem explicação é pior que o erro que
 * ele conserta: quem abrir o relatório em janeiro vê dois lançamentos que se
 * anulam e nenhuma razão.
 */
export const EstornarLancamentoSchema = z.object({
  entryId: z.string().min(1),
  voidReason: z.string().trim().min(3, "diga por que está estornando").max(280),
});
export type EstornarLancamentoInput = z.infer<typeof EstornarLancamentoSchema>;

/* ── Repasse ──────────────────────────────────────────────────────────── */

/**
 * REGISTRO, não cálculo (D68).
 *
 * A tela não decide quanto cada sócio deve receber. Distribuição de lucros e
 * pró-labore têm tratamento fiscal distinto no Brasil, e software que inventa
 * regra fiscal produz número que PARECE oficial e não é. Aqui se anota o que já
 * foi repassado.
 */
export const RegistrarRepasseSchema = z.object({
  partner: z.string().trim().min(2).max(80),
  amountCents: CentavosSchema,
  paidAt: dataSchema("Data do repasse"),
  note: z.string().trim().max(280).optional(),
});
export type RegistrarRepasseInput = z.infer<typeof RegistrarRepasseSchema>;

/* ── Período ──────────────────────────────────────────────────────────── */

/** "2026-08" — o mesmo formato do `UsageCounter`, para os dois casarem. */
/**
 * ⚠️ O MÊS PRECISA EXISTIR NO CALENDÁRIO.
 *
 * A primeira versão só conferia o FORMATO, e aceitava `2026-13` e `2026-00`. O
 * `Date.UTC` não reclama: ele transborda em silêncio, e `2026-13` vira janeiro
 * de 2027. A tela mostraria um mês com o rótulo de outro, e a trilha
 * `finance.viewed` gravaria a janela transbordada como se fosse o que foi
 * pedido. Achado pelo gate de features (B130).
 */
export const PeriodoSchema = z
  .string()
  .regex(/^\d{4}-\d{2}$/, "use AAAA-MM")
  .refine((v) => {
    const mes = Number(v.slice(5));
    return mes >= 1 && mes <= 12;
  }, "mês inválido — use 01 a 12")
  /*
   * ⚠️ O ANO TAMBÉM, E O PRIMEIRO CONSERTO FECHOU SÓ METADE DA CLASSE.
   *
   * `Date.UTC` remapeia ano de DOIS DÍGITOS para 1900+ano — é regra da
   * linguagem, não do nosso código. Com o mês já fechado, `0050-03` ainda
   * passava e a janela virava março de **1950**: um período que não existe
   * pedindo uma varredura de setenta e cinco anos atrás, gravada na trilha como
   * se alguém tivesse pedido. Achado pela rerodada do gate de segurança (B174).
   *
   * O piso é 2000 e não 2025 de propósito: a régua aqui é "ano que a linguagem
   * não reescreve", não "ano em que a empresa existe". Mês futuro é assunto de
   * outro achado (o link do próximo mês, que hoje vai até onde a pessoa
   * clicar) e não se resolve com validação de formato.
   */
  .refine((v) => Number(v.slice(0, 4)) >= 2000, "ano inválido — use um ano a partir de 2000");

/**
 * O intervalo de um período, **no fuso de São Paulo** (D77).
 *
 * ⚠️ ATÉ 17/08/2026 ERA UTC, e o comentário aqui defendia a escolha: as datas do
 * lançamento são digitadas por um humano olhando a nota fiscal, não carimbadas
 * pelo relógio do servidor, então o fuso "não importaria". O argumento tinha um
 * furo: a data digitada era GRAVADA como `T00:00:00.000Z` e a janela recortava
 * em UTC — as duas metades erradas na mesma direção, fechando por coincidência.
 * Bastava alguém mexer numa para o sistema começar a mentir.
 *
 * Hoje as duas falam São Paulo: a gravação usa `inicioDoDiaNoFusoDoNegocio` e a
 * janela usa `inicioDoMesNoFusoDoNegocio`. Um lançamento digitado como 1º de
 * agosto é gravado em `2026-08-01T03:00:00.000Z` e cai em agosto — que é o que
 * quem digitou quis dizer.
 *
 * ⚠️ E ISSO IMPORTA PARA O QUE NÃO É DIGITADO: a receita importada do Stripe
 * carrega o INSTANTE real do pagamento. Uma fatura paga às 22h do dia 31 (hora
 * de Brasília) tem `paidAt` já no dia 1º em UTC — sob a janela antiga ela caía
 * no mês seguinte. Para ela, São Paulo não é preferência: é a resposta certa.
 *
 * Intervalo meio-aberto `[de, ate)`, como sempre foi.
 */
export function intervaloDoPeriodo(periodo: string): { de: Date; ate: Date } {
  const [ano, mes] = periodo.split("-").map(Number) as [number, number];

  /*
   * ☠️ A GUARDA QUE O `Date.UTC` NUNCA TEVE — e por que ela vive AQUI (B130/B174).
   *
   * A aritmética anterior não recusava nada: `"2026-13"` rolava para janeiro de
   * 2027 e `"0050-03"` virava março de **1950**, porque a linguagem remapeia ano
   * de dois dígitos. Os dois casos tinham teste, escritos não como
   * comportamento desejado, mas como LEMBRETE de que quem valida é o
   * `PeriodoSchema` na borda — e o B174 nasceu de uma action que era borda e
   * estava sem a guarda.
   *
   * Trocar a biblioteca não conserta isso sozinho: `date-fns-tz` aceita de bom
   * grado `"0050-03-01"` e devolve o ano 50 d.C. (com o offset `-03:06:28` que
   * São Paulo tinha antes dos fusos padronizados). Seria a mesma janela
   * absurda com outro número.
   *
   * Então a recusa é EXPLÍCITA, e não efeito colateral de formatação. Isto NÃO
   * substitui a validação de borda — é defesa em profundidade sobre um relatório
   * de DINHEIRO, onde a falha silenciosa não produz sintoma nenhum. O piso 2000
   * é o mesmo do `PeriodoSchema`, de propósito: duas réguas diferentes para a
   * mesma pergunta é como elas divergem.
   *
   * ⚠️ MUDANÇA DE COMPORTAMENTO NÃO PEDIDA PELOS CRITÉRIOS DO SPRINT, declarada
   * no relatório do gate: os dois call-sites reais (`costs.ts`, `finance.ts`)
   * validam com o schema ANTES, então nenhum caminho de produção muda. O que
   * some é o modo de falhar em silêncio.
   */
  if (!Number.isInteger(ano) || !Number.isInteger(mes) || mes < 1 || mes > 12 || ano < 2000) {
    throw new RangeError(
      `Período fora da faixa representável: "${periodo}". ` +
        `Valide na borda (PeriodoSchema) antes de chamar a aritmética.`,
    );
  }

  return {
    de: inicioDoMesNoFusoDoNegocio(ano, mes),
    // Dezembro precisa do rollover EXPLÍCITO: com o mês agora recusado fora de
    // 1..12, não há mais `Date.UTC(ano, 12, 1)` normalizando por baixo do pano.
    ate:
      mes === 12
        ? inicioDoMesNoFusoDoNegocio(ano + 1, 1)
        : inicioDoMesNoFusoDoNegocio(ano, mes + 1),
  };
}

/* ── 9.4 — DRE e DFC sobre os MESMOS lançamentos ──────────────────────── */

/**
 * Um lançamento, reduzido ao que os dois relatórios precisam.
 *
 * Deliberadamente estrutural, e não o tipo do Prisma: a montagem dos relatórios
 * é aritmética pura, e amarrá-la ao ORM tornaria impossível testá-la sem banco —
 * justamente a parte do sprint em que errar não produz sintoma nenhum.
 */
export interface LancamentoParaRelatorio {
  kind: LedgerKind;
  category: LedgerCategory;
  amountCents: number;
  currency: string;
  competenceDate: Date;
  cashDate: Date;
  voidedAt: Date | null;
}

export interface LinhaPorCategoria {
  category: LedgerCategory;
  totalCents: number;
  /**
   * ⚠️ RECEITA E CUSTO NA MESMA LISTA PRECISAM DE SINAL.
   *
   * A primeira versão somava os dois num `totalCents` só e ordenava por
   * tamanho — então a maior RECEITA liderava um quadro que o olho lê como lista
   * de despesas. O total geral estava certo; a leitura, não. É o tipo de erro
   * que não produz sintoma: ninguém confere um quadro que "faz sentido".
   *
   * Achado pelos gates de features e de design, pelos dois caminhos (B131).
   */
  kind: LedgerKind;
}

export interface Relatorio {
  /** "2026-08" */
  periodo: string;
  moeda: string;
  entradasCents: number;
  saidasCents: number;
  /** Entradas menos saídas. Pode ser negativo, e frequentemente será. */
  resultadoCents: number;
  porCategoria: LinhaPorCategoria[];
  /** Quantos lançamentos ESTORNADOS foram excluídos do cálculo. */
  estornadosIgnorados: number;
  /**
   * Quantos lançamentos ficaram de fora por estarem em OUTRA moeda.
   *
   * ⚠️ Somar moedas diferentes é a mentira mais silenciosa que um relatório
   * financeiro pode contar: o número sai plausível e ninguém desconfia. Quando
   * isto for maior que zero, a tela precisa DIZER — o total está incompleto.
   */
  ignoradosPorMoeda: number;
}

/**
 * O DRE (competência) e o DFC (caixa) saem dos MESMOS lançamentos, mudando só
 * qual data decide o mês.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * É A MESMA FUNÇÃO PORQUE É A MESMA CONTA
 *
 * A tentação é escrever `montarDRE` e `montarDFC` separadas, e elas divergem na
 * primeira manutenção — alguém corrige o tratamento de estorno num lado e
 * esquece o outro, e aí os dois relatórios discordam sem ninguém saber qual
 * está certo. A ÚNICA diferença legítima entre eles é qual data recorta o mês.
 *
 * Com crédito PRÉ-PAGO os dois divergem de propósito: uma recarga paga em
 * agosto e consumida em setembro entra no DFC de agosto e no DRE de setembro.
 * É essa divergência que faz o DFC responder "sobrou dinheiro?" e o DRE "o
 * negócio dá lucro?".
 */
export function montarRelatorio(
  lancamentos: LancamentoParaRelatorio[],
  periodo: string,
  regime: "competencia" | "caixa",
  moeda = "BRL",
): Relatorio {
  const { de, ate } = intervaloDoPeriodo(periodo);
  const dataDoRegime = (l: LancamentoParaRelatorio) =>
    regime === "competencia" ? l.competenceDate : l.cashDate;

  /*
   * ⚠️ ESTORNADO SAI DA CONTA, MAS NÃO SOME DO RELATÓRIO.
   *
   * Excluir em silêncio faria o total mudar entre duas aberturas da tela sem
   * explicação visível. O `estornadosIgnorados` é o que permite a tela dizer
   * "dois lançamentos foram estornados neste período" — a diferença entre um
   * número que caiu e um número que caiu POR UM MOTIVO.
   */
  const noPeriodo = lancamentos.filter((l) => {
    const d = dataDoRegime(l).getTime();
    return d >= de.getTime() && d < ate.getTime();
  });

  const estornadosIgnorados = noPeriodo.filter((l) => l.voidedAt !== null).length;
  const vivos = noPeriodo.filter((l) => l.voidedAt === null);

  const ignoradosPorMoeda = vivos.filter((l) => l.currency !== moeda).length;
  const daMoeda = vivos.filter((l) => l.currency === moeda);

  let entradasCents = 0;
  let saidasCents = 0;
  // A chave é o PAR categoria+natureza: a mesma categoria pode aparecer nos dois
  // lados (um estorno de assinatura vira custo), e achatar as duas numa linha só
  // esconderia justamente o caso estranho que alguém precisa ver.
  const porCategoria = new Map<string, LinhaPorCategoria>();

  for (const l of daMoeda) {
    if (l.kind === "RECEITA") entradasCents += l.amountCents;
    else saidasCents += l.amountCents;

    const chave = `${l.kind}:${l.category}`;
    const atual = porCategoria.get(chave);
    if (atual) atual.totalCents += l.amountCents;
    else porCategoria.set(chave, { category: l.category, kind: l.kind, totalCents: l.amountCents });
  }

  return {
    periodo,
    moeda,
    entradasCents,
    saidasCents,
    resultadoCents: entradasCents - saidasCents,
    porCategoria: [...porCategoria.values()].sort(
      // CUSTO primeiro, e dentro dele o maior no topo: quem abre este quadro
      // quer saber o que mais pesa. Receita no fim porque ela já está no
      // "Entrou" acima, e aqui é detalhe — não a manchete.
      (a, b) => (a.kind === b.kind ? b.totalCents - a.totalCents : a.kind === "CUSTO" ? -1 : 1),
    ),
    estornadosIgnorados,
    ignoradosPorMoeda,
  };
}

/**
 * A margem, em pontos percentuais — ou `null`.
 *
 * ⚠️ `null` QUANDO NÃO HÁ RECEITA, e isto não é preciosismo. Hoje a Zyma tem
 * custo e não tem receita: dividir por zero daria `Infinity`, e "arredondar
 * para −100%" seria pior ainda — um número que PARECE medido, num painel que
 * três sócios usam para decidir. Sem receita não existe margem; existe prejuízo,
 * que é o `resultadoCents`.
 *
 * Sai da COMPETÊNCIA (DRE), não do caixa: margem é sobre o negócio, não sobre o
 * fluxo do mês.
 */
export function margemEmPontos(dre: Relatorio): number | null {
  if (dre.entradasCents <= 0) return null;
  return (dre.resultadoCents / dre.entradasCents) * 100;
}

/* ── Dinheiro digitado por humano ─────────────────────────────────────── */

/**
 * Converte o que a pessoa digitou em CENTAVOS.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ ESTA É A FUNÇÃO QUE CORROMPE DINHEIRO EM SILÊNCIO SE ESTIVER ERRADA
 *
 * `parseFloat("1.234,56")` devolve `1.234` em JavaScript — o ponto é lido como
 * decimal e a vírgula encerra o número. Uma recarga de mil e duzentos reais
 * viraria um real e vinte e três, e o relatório sairia plausível.
 *
 * Por isso a leitura é explícita e não confia em `parseFloat`:
 *   • o PONTO é separador de milhar (pt-BR) e é descartado;
 *   • a VÍRGULA é o decimal, e só a primeira conta;
 *   • sem vírgula, o número é inteiro em REAIS ("50" = R$ 50,00), porque é
 *     assim que uma pessoa digita valor redondo — e assumir centavos aqui
 *     transformaria cinquenta reais em cinquenta centavos.
 *
 * Devolve `null` no que não dá para ler. `null` é recusa; zero seria um valor,
 * e valor errado num livro-caixa é pior que campo vazio.
 */
export function centavosDeTexto(bruto: string): number | null {
  const limpo = bruto.trim().replace(/^R\$\s*/i, "").replace(/\s/g, "");
  if (limpo.length === 0) return null;
  if (!/^\d{1,3}(\.\d{3})*(,\d{1,2})?$|^\d+(,\d{1,2})?$/.test(limpo)) return null;

  const [reais, centavos = ""] = limpo.replace(/\./g, "").split(",") as [string, string?];
  if (!/^\d+$/.test(reais)) return null;

  // "12,5" é doze reais e cinquenta centavos, não doze e cinco.
  const cent = centavos.padEnd(2, "0");
  const total = Number(reais) * 100 + Number(cent);
  if (!Number.isSafeInteger(total)) return null;
  /*
   * ⚠️ ZERO É RECUSA, e o docblock acima já prometia isso sem o código cumprir
   * (B144). Lançamento de R$ 0,00 não existe: o `CentavosSchema` já o rejeita no
   * servidor, mas devolver `0` aqui fazia a tela mostrar "Vai lançar R$ 0,00"
   * com o botão habilitado — a pessoa clicava e só então descobria. Recusar na
   * leitura mantém a prévia e o botão contando a mesma história.
   */
  return total > 0 ? total : null;
}
