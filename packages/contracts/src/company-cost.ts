import { z } from "zod";

/**
 * Custos variáveis da Zyma — vocabulário e aritmética (Sprint 12).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * O QUE ESTE ARQUIVO SUBSTITUI
 *
 * `ADMIN_AVG_COST_CENTS_PER_CONSULT`, uma variável de ambiente com o valor 85
 * digitado à mão em 25/07/2026 como *"midpoint da faixa R$0,80–R$1,00
 * pesquisada"*. Mudar exigia deploy, ninguém sabia dizer quando mudou, e o
 * número nunca foi confrontado com fatura nenhuma.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ ESTIMADO E MEDIDO SÃO COISAS DIFERENTES, E NÃO SE FUNDEM
 *
 * O ESTIMADO é o que estas regras dizem: quanto achamos que custa. O MEDIDO é
 * o que o livro-caixa prova: quanto se gastou de verdade, dividido por quantas
 * consultas houve. Os dois aparecem separados e rotulados, sempre.
 *
 * Fundir num número só apagaria exatamente a informação que este sprint existe
 * para dar — a DIFERENÇA entre eles é que diz se a estimativa ainda serve.
 */

/* ── O que se configura ───────────────────────────────────────────────── */

/** Espelha `CompanyCostKey` do Prisma. */
export const CompanyCostKeySchema = z.enum(["IA_POR_CONSULTA", "ASSINATURA_DIGITAL"]);
export type CompanyCostKey = z.infer<typeof CompanyCostKeySchema>;

export const COMPANY_COST_LABEL: Record<CompanyCostKey, string> = {
  IA_POR_CONSULTA: "Consulta com IA",
  ASSINATURA_DIGITAL: "Assinatura digital",
};

/**
 * O que cada custo mede — a unidade da conta.
 *
 * Sem isto, "R$ 0,85" na tela não diz por unidade de quê, e a pessoa que
 * configura precisa adivinhar se o número é por consulta, por documento ou por
 * mês. A unidade é metade do valor.
 */
export const COMPANY_COST_UNIDADE: Record<CompanyCostKey, string> = {
  IA_POR_CONSULTA: "por consulta",
  ASSINATURA_DIGITAL: "por documento assinado",
};

/**
 * ⚠️ QUAL CUSTO COBRA POR FAIXA, E QUAL É PREÇO ÚNICO.
 *
 * A diferença é do FORNECEDOR, não do nosso modelo: o PSC cobra menos por
 * unidade conforme o volume mensal (decisão do dono, 14/08/2026), e a API de
 * IA não. As duas moram na mesma tabela de faixas — preço único é uma faixa só
 * —, e este mapa existe só para a TELA saber se oferece o botão de acrescentar
 * faixa ou um campo simples.
 *
 * ⚠️ E ELE PASSOU A GOVERNAR A BORDA TAMBÉM (B226). Enquanto governava só a
 * tela, `salvarCustoAction` — que é Server Action, logo endpoint, e recebe
 * `unknown` — aceitava até 12 faixas para a IA. Isso bastava para nascer a
 * divergência: `custoDeConsultaNoPeriodo` (Início e ficha do cliente) pega a
 * faixa que cobre o volume 1, e a aba de custos pega a faixa em que o volume do
 * mês caiu. Com uma faixa só os dois dão o mesmo número — e é por isso que
 * ninguém via. Com duas, as três telas voltam a discordar, que é exatamente o
 * defeito que o sprint 12 existe para fechar.
 */
export const COBRA_POR_FAIXA: Record<CompanyCostKey, boolean> = {
  IA_POR_CONSULTA: false,
  ASSINATURA_DIGITAL: true,
};

/* ── A faixa ──────────────────────────────────────────────────────────── */

const CentavosSchema = z
  .number()
  .int("o valor é em centavos — sem decimal")
  .positive("o preço é sempre positivo")
  .max(10_000_000, "preço acima do teto — confira se não sobrou um zero");

export const FaixaSchema = z.object({
  /** Inclusiva. A primeira faixa começa em 1. */
  minQty: z.number().int().positive("a faixa começa em 1 ou mais"),
  /** Inclusiva. `null` = "daí para cima" — a última faixa é sempre aberta. */
  maxQty: z.number().int().positive().nullable(),
  unitCents: CentavosSchema,
});
export type Faixa = z.infer<typeof FaixaSchema>;

/**
 * ⚠️ AS FAIXAS PRECISAM COBRIR A RETA INTEIRA, SEM BURACO E SEM SOBREPOSIÇÃO.
 *
 * Buraco significa volume para o qual não existe preço — e o custo do mês
 * simplesmente não sai. Sobreposição significa DOIS preços para o mesmo
 * volume, e aí a conta passa a depender da ordem de leitura do banco: o mesmo
 * mês custaria valores diferentes em duas aberturas da tela.
 *
 * As duas falhas são silenciosas na hora de salvar e caras no fechamento do
 * mês, então a validação é aqui, na borda, e não confia na tela.
 */
export const FaixasSchema = z
  .array(FaixaSchema)
  .min(1, "informe ao menos uma faixa")
  .max(12, "doze faixas já é mais tabela do que qualquer PSC pratica")
  .superRefine((faixas, ctx) => {
    /*
     * ⚠️ O `superRefine` RODA MESMO COM O `.min(1)` REPROVADO — o Zod não
     * curto-circuita entre validações do mesmo nível. Sem esta saída, a lista
     * vazia estourava aqui dentro (`ordenadas[0]!.minQty`) e o erro que chegava
     * à tela era um TypeError, não "informe ao menos uma faixa".
     *
     * O `!` do TypeScript foi exatamente o que calou o compilador no ponto em
     * que ele estava certo — a mesma armadilha do `as` que trocou as fatias das
     * abas do Financeiro.
     */
    if (faixas.length === 0) return;

    const ordenadas = [...faixas].sort((a, b) => a.minQty - b.minQty);

    if (ordenadas[0]!.minQty !== 1) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "a primeira faixa precisa começar em 1 — senão volume baixo fica sem preço",
      });
    }

    for (let i = 0; i < ordenadas.length; i++) {
      const f = ordenadas[i]!;
      if (f.maxQty !== null && f.maxQty < f.minQty) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `faixa que termina (${f.maxQty}) antes de começar (${f.minQty})`,
        });
      }
      const proxima = ordenadas[i + 1];
      if (proxima === undefined) {
        /*
         * A ÚLTIMA faixa é obrigatoriamente aberta. Fechá-la deixaria todo
         * volume acima dela sem preço — e o mês em que a clínica crescer é
         * exatamente o mês em que ninguém quer descobrir isso.
         */
        if (f.maxQty !== null) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: "a última faixa precisa ser aberta (sem máximo) — senão volume alto fica sem preço",
          });
        }
        continue;
      }
      if (f.maxQty === null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "só a última faixa pode ser aberta",
        });
        continue;
      }
      if (proxima.minQty !== f.maxQty + 1) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message:
            proxima.minQty > f.maxQty + 1
              ? `buraco entre ${f.maxQty} e ${proxima.minQty}: volume nesse intervalo fica sem preço`
              : `faixas se sobrepõem em ${proxima.minQty}: o mesmo volume teria dois preços`,
        });
      }
    }
  });

/* ── Salvar uma regra ─────────────────────────────────────────────────── */

/** "2026-08" — o mesmo formato do período do Financeiro. */
export const PeriodoDeVigenciaSchema = z
  .string()
  .regex(/^\d{4}-\d{2}$/, "use AAAA-MM")
  .refine((v) => {
    const mes = Number(v.slice(5));
    return mes >= 1 && mes <= 12;
  }, "mês inválido — use 01 a 12")
  .refine((v) => Number(v.slice(0, 4)) >= 2000, "ano inválido — use um ano a partir de 2000");

const SalvarCustoBaseSchema = z.object({
  key: CompanyCostKeySchema,
  validFrom: PeriodoDeVigenciaSchema,
  faixas: FaixasSchema,
  /** Por que mudou — daqui a um ano é a linha que responde sozinha. */
  note: z.string().trim().max(280).optional(),
  /**
   * ⚠️ O ID DA REGRA QUE ESTA CORRIGE (D70) — e a ausência dele é o caso comum.
   *
   * Preenchido, isto é uma CORREÇÃO: a regra apontada continua no banco e na
   * tela, marcada como corrigida, e o `validFrom` precisa ser o dela (corrigir
   * agosto não move agosto). Vazio, é regra nova.
   *
   * A diferença não é de mecânica — é de LEITURA. Sem ela, quem abre a trilha
   * em janeiro não consegue distinguir "o custo mudou" de "o custo estava
   * errado", e são coisas que pedem reações opostas.
   */
  corrigeId: z.string().min(1).optional(),
});

export const SalvarCustoSchema = SalvarCustoBaseSchema.superRefine((v, ctx) => {
  /*
   * ☠️ B226 — A CHAVE QUE NÃO COBRA POR FAIXA NÃO PODE RECEBER DUAS.
   *
   * Não é preferência de tela: são duas aritméticas do "preço vigente" que só
   * coincidem enquanto houver uma faixa. Fechar a torneira aqui é o conserto
   * barato; unificar as duas leituras é o caro, e ele fica registrado no B226
   * como o que fazer quando a IA passar a cobrar por volume — a hora de mexer
   * é a de virar `COBRA_POR_FAIXA.IA_POR_CONSULTA` para `true`, junto.
   */
  if (!COBRA_POR_FAIXA[v.key] && v.faixas.length > 1) {
    ctx.addIssue({
      code: "custom",
      path: ["faixas"],
      message: "este custo tem preço único — uma faixa só",
    });
  }
});
export type SalvarCustoInput = z.infer<typeof SalvarCustoSchema>;

/* ── A aritmética ─────────────────────────────────────────────────────── */

export interface RegraDeCusto {
  key: CompanyCostKey;
  validFrom: string;
  faixas: Faixa[];
  note: string | null;
}

/**
 * A regra vigente num período — a mais recente que começou ATÉ ele, já
 * considerando as CORREÇÕES (D70).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ MESES FECHADOS NÃO MUDAM SOZINHOS — e essa é a frase certa.
 *
 * A primeira versão deste docblock dizia "meses fechados ficam fechados", e o
 * gate de segurança mostrou que era falso: um INSERT retroativo mudava
 * fevereiro, maio e julho de uma vez, sem passar por `UPDATE` nem `DELETE`
 * (B242). As duas garantias que eu afirmava ter existem, funcionam, e não
 * cobriam esse caminho.
 *
 * A régua da D70 é outra, e o dono a formulou melhor do que eu tinha pedido:
 * **preencher vazio é livre; substituir o que já valia exige dizer o quê.**
 *
 * ─────────────────────────────────────────────────────────────────────────
 * A CADEIA DE CORREÇÕES
 *
 * Corrigir uma regra NÃO a edita nem a apaga — cria outra apontando para ela.
 * A errada continua no banco e na tela, marcada. É o que permite distinguir,
 * meses depois, "o custo mudou" de "o custo estava errado": sem essa
 * diferença, ninguém consegue explicar por que um relatório antigo dizia outra
 * coisa.
 *
 * Aqui isso significa duas etapas: primeiro achar o `validFrom` que vale no
 * período, depois seguir a cadeia de correções DESSE `validFrom` até a ponta.
 *
 * `null` quando não há regra nenhuma vigente — e `null` é "indisponível", nunca
 * zero. Zero diria que a consulta é de graça.
 */
export interface RegraCorrigivel {
  id: string;
  validFrom: string;
  /** `null` = regra original. Preenchido = corrige a regra deste id. */
  corrigeId: string | null;
}

export function regraVigenteEm<T extends RegraCorrigivel>(
  regras: T[],
  periodo: string,
): T | null {
  const ateOPeriodo = regras.filter((r) => r.validFrom <= periodo);
  if (ateOPeriodo.length === 0) return null;

  /*
   * O `validFrom` que vale é o maior até o período. Correções herdam o
   * `validFrom` da regra que corrigem — corrigir agosto não move agosto.
   */
  const vigente = ateOPeriodo.reduce((a, b) => (b.validFrom > a.validFrom ? b : a)).validFrom;
  const doMes = ateOPeriodo.filter((r) => r.validFrom === vigente);

  /*
   * A ponta da cadeia é a regra que ninguém corrigiu. Percorrer a partir da
   * original evita depender de `createdAt` — que empataria se duas correções
   * entrassem no mesmo milissegundo, e que nem sempre está na mão de quem
   * chama esta função.
   */
  const corrigidos = new Set(doMes.map((r) => r.corrigeId).filter((x): x is string => x !== null));
  const ponta = doMes.filter((r) => !corrigidos.has(r.id));

  /*
   * Mais de uma ponta significa a cadeia partida em duas para o mesmo mês.
   *
   * ⚠️ ESTE COMENTÁRIO JÁ AFIRMOU QUE "o índice único parcial impede isso no
   * banco", E ERA FALSO (B300). O parcial de `(key, validFrom)` vale
   * `WHERE "corrigeId" IS NULL` e por construção IGNORA toda correção — duas
   * correções concorrentes da MESMA regra entravam, e a escolha abaixo passava
   * a decidir entre 120¢ e 999¢ por ordem alfabética de `id`.
   *
   * Foi acreditar nesta frase que fez ninguém modelar a cadeia bifurcada em
   * teste: ela seria impossível. **A lição não é sobre índices — é que
   * comentário que promete garantia de banco é o que a próxima pessoa cita ao
   * decidir que não precisa conferir.**
   *
   * Hoje a garantia existe de verdade: `CompanyCostRule_corrigeId_key`,
   * único parcial em `("corrigeId") WHERE "corrigeId" IS NOT NULL`
   * (migration `20260814050000`). O desempate abaixo virou defesa em
   * profundidade — inalcançável pelo banco, e mantido determinístico porque
   * número que muda entre duas aberturas da tela é pior que número errado.
   */
  return ponta.sort((a, b) => b.id.localeCompare(a.id))[0] ?? null;
}

/**
 * Quais meses MUDAM DE VALOR se uma regra passar a valer a partir de um mês.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ É ISTO QUE SEPARA "PREENCHER VAZIO" DE "SUBSTITUIR O QUE JÁ VALIA"
 *
 * A tela é obrigada a mostrar esta lista antes de salvar. Sem ela, o caso
 * proibido pela D70 — passar por cima de meses que já tinham regra — acontece
 * exatamente como acontecia: em silêncio, e descoberto quando alguém for
 * comparar um relatório com o que lembrava dele.
 *
 * A conta é feita até o mês CORRENTE: o que vem depois ainda não foi lido por
 * ninguém, e listar dezoito meses futuros afogaria a informação que importa.
 *
 * Cada item diz o que o mês tinha ANTES.
 */
export interface MesAfetado {
  periodo: string;
  /**
   * O mês JÁ tinha regra. É isto — e não `antesCents` — que separa "substituir
   * o que já valia" de "preencher vazio".
   *
   * ⚠️ OS DOIS CAMPOS EXISTEM SEPARADOS DE PROPÓSITO (B296). Enquanto a tela
   * separava os dois casos por `antesCents !== null`, um mês coberto por regra
   * MULTIFAIXA — que não tem um preço unitário só para citar — teria de ser
   * anunciado como mês vazio para não mentir o valor, e aí a tela diria
   * "nenhum relatório muda de valor" sobre um mês que muda. Trocar uma mentira
   * de centavo por uma mentira de consequência é pior negócio.
   */
  tinhaRegra: boolean;
  /**
   * Quanto o mês custava por unidade, em centavos — para citar entre
   * parênteses no aviso.
   *
   * `null` em dois casos DIFERENTES, e por isso ele não serve para classificar:
   * o mês não tinha regra, ou tinha uma regra de MAIS DE UMA FAIXA. No segundo
   * caso não existe "o preço do mês": o preço dependeu do volume, e citar a
   * primeira faixa afirmaria um número que só vale se o volume caiu nela.
   * `ASSINATURA_DIGITAL` é exatamente a chave modelada com faixas.
   */
  antesCents: number | null;
}

export function mesesAfetados<T extends RegraCorrigivel & { faixas: Faixa[] }>(
  regrasExistentes: T[],
  novoValidFrom: string,
  mesCorrente: string,
): MesAfetado[] {
  if (novoValidFrom > mesCorrente) return [];

  const afetados: MesAfetado[] = [];
  for (let cursor = novoValidFrom; cursor <= mesCorrente; cursor = mesSeguinte(cursor)) {
    const antes = regraVigenteEm(regrasExistentes, cursor);
    /*
     * Um mês que já era coberto por uma regra que começa DEPOIS do novo
     * `validFrom` não muda: a dele continua ganhando, porque é mais recente.
     */
    if (antes !== null && antes.validFrom > novoValidFrom) continue;
    afetados.push({
      periodo: cursor,
      tinhaRegra: antes !== null,
      /* Uma faixa só ⇒ existe UM preço para citar. Mais de uma ⇒ não existe. */
      antesCents:
        antes !== null && antes.faixas.length === 1 ? (antes.faixas[0]?.unitCents ?? null) : null,
    });
  }
  return afetados;
}

/** "2026-12" → "2027-01". Aritmética de mês, sem `Date` e sem transbordo. */
function mesSeguinte(periodo: string): string {
  const ano = Number(periodo.slice(0, 4));
  const mes = Number(periodo.slice(5));
  return mes === 12 ? `${ano + 1}-01` : `${ano}-${String(mes + 1).padStart(2, "0")}`;
}

/**
 * O preço unitário para um volume, dentro de uma regra.
 *
 * ⚠️ FAIXA É PREÇO POR UNIDADE NA FAIXA EM QUE O VOLUME CAIU — não é preço
 * progressivo por degrau, como imposto de renda. É como PSC cobra: 300
 * documentos a R$ 1,20 são R$ 360,00, e não "os 100 primeiros a R$ 1,50 e o
 * resto a R$ 1,20".
 *
 * Se um dia o contrato for progressivo, isto aqui muda — e é decisão nova, não
 * ajuste. O comentário existe para ninguém assumir que já é.
 */
export function precoUnitario(faixas: Faixa[], volume: number): number | null {
  if (volume <= 0) return null;
  const f = faixas.find((x) => volume >= x.minQty && (x.maxQty === null || volume <= x.maxQty));
  return f?.unitCents ?? null;
}

/** O custo total estimado de um volume. `null` quando não há preço para ele. */
export function custoEstimado(faixas: Faixa[], volume: number): number | null {
  const unit = precoUnitario(faixas, volume);
  return unit === null ? null : unit * volume;
}

/**
 * O custo MEDIDO por unidade: o que se gastou, dividido pelo que se consumiu.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ OS TRÊS DESFECHOS QUE NÃO SÃO ZERO
 *
 * Sem GASTO no período → `null`. Um mês sem recarga não custou zero por
 * consulta: ele não teve compra, e o crédito queimado foi comprado antes.
 * Dizer "R$ 0,00 por consulta" seria a mentira mais atraente da tela.
 *
 * Sem CONSUMO no período → `null`. Dividir por zero não dá zero, dá indefinido,
 * e um mês em que se recarregou sem usar não tem custo POR CONSULTA — tem
 * estoque.
 *
 * Só com os dois é que existe número. E ele é uma DIVISÃO INTEIRA arredondada:
 * meio centavo por consulta não existe como dinheiro.
 */
export function custoMedidoPorUnidade(
  gastoCents: number,
  unidades: number,
): number | null {
  if (gastoCents <= 0 || unidades <= 0) return null;
  return Math.round(gastoCents / unidades);
}

/**
 * A distância entre o que se achava e o que se gastou, em pontos percentuais.
 *
 * `null` quando falta qualquer um dos dois — comparação com metade dos dados é
 * pior que comparação nenhuma, porque parece informação.
 *
 * Positivo = o real está ACIMA do estimado (a estimativa está barata demais).
 */
export function desvioDaEstimativa(
  estimadoCents: number | null,
  medidoCents: number | null,
): number | null {
  if (estimadoCents === null || medidoCents === null || estimadoCents <= 0) return null;
  return ((medidoCents - estimadoCents) / estimadoCents) * 100;
}
