"use server";

import { revalidatePath } from "next/cache";
import {
  PeriodoSchema,
  SalvarCustoSchema,
  mesesAfetados,
  custoMedidoPorUnidade,
  desvioDaEstimativa,
  intervaloDoPeriodo,
  precoUnitario,
  regraVigenteEm,
  type CompanyCostKey,
  type Faixa,
} from "@repo/contracts";
import { requireAdminContext } from "@/lib/admin-context";
import { currentPeriodSaoPaulo } from "@/lib/period";
import { getAvgCostCentsPerConsult } from "@/lib/env";
import { capturarFalha } from "@/lib/observability";
import {
  ADMIN_COUPON_LIST_LIMIT,
  ADMIN_COUPON_WRITE_LIMIT,
  ADMIN_RATE_LIMIT_MSG,
  rateLimit,
} from "@/lib/rate-limit";
import {
  RegraDeCustoJaCorrigidaError,
  RegraDeCustoJaExisteError,
  consumoDeIaNoPeriodo,
  gastoDeIaNoPeriodo,
  readRegrasDeCusto,
  regrasDeCustoParaCalculo,
  salvarRegraDeCusto,
  type RegraDeCustoNaTela,
} from "@/lib/business-data-access";
import type { AdminActionResult } from "./clients";

export type { RegraDeCustoNaTela } from "@/lib/business-data-access";

/**
 * Os custos variáveis da Zyma (Sprint 12).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ ESTE ARQUIVO NÃO TEM "EDITAR" NEM "APAGAR", E A AUSÊNCIA É O DESENHO
 *
 * A regra de custo é VERSIONADA: nada aqui sobrescreve nem remove uma linha
 * gravada. Editar abriria o buraco que o versionamento fecha — o relatório de
 * agosto, já lido e já usado para decidir repasse, passaria a mostrar outro
 * número **sem nada indicando que mudou**.
 *
 * ⚠️ ISSO NÃO QUER DIZER QUE AGOSTO NUNCA MUDA — E O TEXTO AQUI JÁ AFIRMOU O
 * CONTRÁRIO (B298). A **D70** abriu o caminho de CORRIGIR: uma linha nova, com
 * o mesmo `validFrom` da errada e um `corrigeId` apontando para ela. Agosto
 * passa a valer outro número, sim — a diferença é que a regra revogada
 * continua na tela, marcada como corrigida, com autor e data na trilha, e a
 * tela é obrigada a listar quais meses fechados mudam ANTES de salvar. O que o
 * modelo garante não é imutabilidade do valor; é que **nenhuma mudança
 * acontece em silêncio**.
 *
 * O banco sustenta a metade que lhe cabe: o `zyma_admin` tem `INSERT` e
 * `SELECT`, e nem `UPDATE` nem `DELETE` — o passado não se apaga. A outra
 * metade (corrigir só o que existe, no mês certo, uma vez) é conferida NESTE
 * arquivo, porque depende do que está gravado e nenhum GRANT sabe disso.
 * ⚠️ Não escreva "a garantia é do GRANT": ela é das duas coisas, e foi
 * confiar só na primeira que produziu o B291 e o B243.
 *
 * ⚠️ `requireAdminContext()` fica FORA de todo `try/catch`: ele sinaliza a
 * ausência de sessão com `redirect()` (exceção de controle do Next), e engoli-la
 * num catch transformaria "sem sessão" em "erro interno".
 */

const chave = (acao: string, adminUserId: string) => `custos:${acao}:${adminUserId}`;

/**
 * A mensagem de validação que vai para a tela (B246).
 *
 * ⚠️ `custom` é o código que o Zod dá ao que NÓS escrevemos — os `superRefine`
 * do `FaixasSchema` e do `SalvarCustoSchema`, que já saem em português e dizem
 * ONDE está o problema ("faixas se sobrepõem em 200"). Todo o resto é o Zod
 * falando de forma, em inglês, e às vezes enumerando o schema.
 *
 * ⚠️ E OS `message` DE CAMPO NÃO SE PERDEM: os schemas de centavo e de período
 * têm texto próprio em pt-BR ("o valor é em centavos — sem decimal", "use
 * AAAA-MM"), e esses issues NÃO são `custom` — são `invalid_type`/`too_small`
 * com mensagem substituída. Por isso a peneira é dupla: passa o que é `custom`,
 * e passa o que não tem cara de mensagem do Zod.
 */
function mensagemDeValidacao(issues: readonly { code: string; message: string }[]): string {
  const generica = "Dados inválidos para a regra de custo — confira os campos.";
  const primeira = issues[0];
  if (!primeira) return generica;
  if (primeira.code === "custom") return primeira.message;

  /*
   * As do Zod cru começam sempre por um destes prefixos. Escrevi a peneira
   * pelo que o Zod PRODUZ, e não pelo que os nossos schemas dizem, porque a
   * segunda lista cresce a cada campo novo e esta não.
   */
  const doZod = /^(Invalid|Too big|Too small|Expected|Unrecognized|Required)\b/;
  return doZod.test(primeira.message) ? generica : primeira.message;
}

function limiteEstourado<T>(): AdminActionResult<T> {
  return { ok: false, code: "rate_limit", error: ADMIN_RATE_LIMIT_MSG };
}

export async function salvarCustoAction(
  input: unknown,
): Promise<AdminActionResult<{ ruleId: string }>> {
  const ctx = await requireAdminContext();
  if (!(await rateLimit(chave("salvar", ctx.adminUserId), ADMIN_COUPON_WRITE_LIMIT))) {
    return limiteEstourado();
  }

  const parsed = SalvarCustoSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      code: "validation",
      /*
       * A mensagem do Zod VAI para a tela, como no resto do Financeiro. As
       * regras aqui são de NEGÓCIO — "buraco entre 100 e 200", "a última faixa
       * precisa ser aberta" — e um "dados inválidos" genérico deixaria a pessoa
       * conferindo faixa por faixa para achar qual recusou.
       *
       * ⚠️ B246 — MAS SÓ AS DE NEGÓCIO. Os erros de TIPO do Zod passavam pelo
       * mesmo cano, crus e em inglês: *"Invalid input: expected int, received
       * number"*, *"Too big: expected string to have <=280 characters"* e
       * *"Invalid option: expected one of IA_POR_CONSULTA|ASSINATURA_DIGITAL"* —
       * este último enumerando os membros do enum. O `AGENTS.md` manda mensagem
       * de erro em pt-BR, e varri as 62 da bateria: nenhuma leva caminho de
       * arquivo, tabela, SQL ou stack, então é quebra de idioma, não vazamento.
       *
       * O filtro é por CÓDIGO, e não por lista de mensagens: `custom` é o que a
       * gente escreveu (os `superRefine` e os `message` dos schemas), o resto é
       * o Zod falando de forma. Assim a regra futura já nasce coberta, que é o
       * que a alternativa — traduzir mensagem a mensagem — não faz.
       */
      error: mensagemDeValidacao(parsed.error.issues),
    };
  }
  const d = parsed.data;

  try {
    /*
     * ⚠️ OS MESES AFETADOS SÃO CALCULADOS AQUI, no servidor, e não confiados à
     * tela (D70).
     *
     * A tela mostra a lista antes de salvar — mas ela é um cliente, e cliente
     * não é guarda. Quem grava a lista na trilha é este cálculo, sobre o estado
     * que o banco tem AGORA: entre a pessoa ler o aviso e clicar em salvar,
     * outro admin pode ter criado uma regra que muda o que está sendo
     * substituído.
     */
    const existentes = await regrasDeCustoParaCalculo();
    const daChave = existentes.filter((r) => r.key === d.key);

    /*
     * ⚠️ O `corrigeId` VEM DO CLIENTE, e o cliente não é guarda (B291).
     *
     * O schema aceitava qualquer string. Um payload com
     * `{validFrom: "2026-11", corrigeId: "<id de agosto>"}` gravava uma
     * correção apontando para OUTRO mês: a cadeia parte em dois, `regraVigenteEm`
     * passa a devolver a ponta errada, e o índice único parcial fica contornável
     * — ele só vale `WHERE corrigeId IS NULL`, então uma "correção" forjada é
     * uma segunda regra para o mês sem passar pela parede.
     *
     * As três conferências abaixo são o que fecha isso, e nenhuma delas o Zod
     * poderia fazer sozinho: todas dependem do que EXISTE no banco.
     */
    if (d.corrigeId !== undefined) {
      const alvo = daChave.find((r) => r.id === d.corrigeId);
      if (!alvo) {
        return {
          ok: false,
          code: "validation",
          error: "A regra que você está corrigindo não existe mais. Recarregue a página.",
        };
      }
      if (alvo.validFrom !== d.validFrom) {
        return {
          ok: false,
          code: "validation",
          error:
            "Uma correção vale para o MESMO mês da regra corrigida — corrigir agosto não move agosto. Para valer de outro mês, crie uma regra nova.",
        };
      }
      /*
       * Corrigir uma regra que JÁ FOI corrigida partiria a cadeia em duas
       * pontas para o mesmo mês, e aí "qual preço vale" volta a depender de
       * desempate — que é o buraco do B290 por outro caminho.
       */
      if (daChave.some((r) => r.corrigeId === alvo.id)) {
        return {
          ok: false,
          code: "conflict",
          error:
            "Esta regra já foi corrigida. Corrija a correção mais recente — a lista mostra qual é a vigente.",
        };
      }
    }

    const afetados = mesesAfetados(daChave, d.validFrom, currentPeriodSaoPaulo());

    const { id } = await salvarRegraDeCusto({
      adminUserId: ctx.adminUserId,
      key: d.key,
      validFrom: d.validFrom,
      faixas: d.faixas,
      note: d.note,
      corrigeId: d.corrigeId,
      mesesAfetados: afetados.map((m) => m.periodo),
    });
    revalidatePath("/financeiro");
    revalidatePath("/");
    return { ok: true, data: { ruleId: id } };
  } catch (error) {
    /*
     * Dois admins salvando o mesmo mês ao mesmo tempo, ou um duplo-clique. O
     * índice único recusou o segundo, e isso é 409 de NEGÓCIO, não 500: dizer
     * "erro interno" convidaria a tentar de novo uma operação que já aconteceu.
     */
    /*
     * ⚠️ A CORRIDA QUE A CONFERÊNCIA DA §B291 NÃO ALCANÇA (B300).
     *
     * As três conferências acima leem `regrasDeCustoParaCalculo()` FORA da
     * transação que escreve. Sequencialmente elas bastam; concorrentemente, dois
     * admins corrigindo a MESMA regra passavam os dois, e a cadeia se partia em
     * duas pontas para o mesmo mês — com `regraVigenteEm` escolhendo entre elas
     * por desempate alfabético. Agora quem recusa é o índice único parcial, e a
     * conferência de cima virou caminho rápido com mensagem melhor.
     */
    if (error instanceof RegraDeCustoJaCorrigidaError) {
      return {
        ok: false,
        code: "conflict",
        error:
          "Esta regra acabou de ser corrigida por outra pessoa. Recarregue a página: para mudar o valor de novo, corrija a correção mais recente — a lista mostra qual é a vigente.",
      };
    }

    if (error instanceof RegraDeCustoJaExisteError) {
      /*
       * ⚠️ A ORIENTAÇÃO MUDOU COM A D70 (B294).
       *
       * O texto dizia "crie uma regra a partir do mês seguinte" — que era a
       * saída ANTES de existir correção, e que sob a D70 é o conselho errado:
       * ele deixa o mês errado como está, que é exatamente o desfecho que a
       * decisão existe para evitar. Mensagem de erro que ensina o caminho
       * vencido é pior que mensagem que só recusa, porque é seguida.
       *
       * O diálogo já detecta o mês ocupado e vira correção sozinho, então este
       * 409 hoje só alcança corrida entre dois admins (ou duplo-clique): a
       * instrução certa é reabrir e deixar a tela oferecer a correção.
       */
      return {
        ok: false,
        code: "conflict",
        error:
          "Já existe uma regra deste custo neste mês — outra pessoa pode ter acabado de gravá-la. Feche e abra o formulário de novo: com o mês já ocupado, ele passa a oferecer a correção da regra existente, que é o caminho para mudar um mês que já valia.",
      };
    }
    await capturarFalha("[admin] salvarCusto falhou", error, {
      key: d.key,
      validFrom: d.validFrom,
    });
    return { ok: false, code: "internal", error: "Não foi possível salvar a regra de custo." };
  }
}

/* ── A leitura, e a ponte com a variável de ambiente ───────────────────── */

export interface CustoNaTela {
  key: CompanyCostKey;
  /**
   * A regra que vale no período pedido — `null` quando não há nenhuma.
   *
   * ⚠️ O `id` VAI JUNTO, e não é detalhe: a tela precisa dele para saber QUAL
   * linha do histórico é a vigente. Comparar por `validFrom` marcava as duas
   * como vigentes quando havia correção — a errada e a que a corrigiu dividem
   * o mesmo mês, por construção da D70.
   */
  vigente: { id: string; validFrom: string; faixas: Faixa[]; note: string | null } | null;
  /** Todas as regras da chave, mais nova primeiro — é o histórico da tela. */
  historico: RegraDeCustoNaTela[];
  /**
   * `true` quando o número vem da variável de ambiente, não do banco.
   *
   * ⚠️ A TELA É OBRIGADA A DIZER ISSO. Durante a transição o valor antigo
   * continua servindo, e um número sem origem visível é indistinguível de um
   * número configurado — a pessoa acharia que já mexeu quando não mexeu.
   */
  vemDaEnv: boolean;
}

export interface PainelDeCustos {
  periodo: string;
  custos: CustoNaTela[];
  /** Consultas com IA medidas no período. */
  consultasDeIa: number;
  /** Quanto se gastou de recarga no período, por competência. */
  gastoDeIaCents: number;
  /** O que o livro-caixa prova: gasto ÷ consultas. `null` sem um dos dois. */
  custoMedidoDeIaCents: number | null;
  /** O que a regra diz. `null` quando não há regra nem env. */
  custoEstimadoDeIaCents: number | null;
  /** Distância entre os dois, em pontos percentuais. `null` sem os dois. */
  desvioEmPontos: number | null;
}

/**
 * O painel de custos de um período.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ A VARIÁVEL DE AMBIENTE É PONTE, NÃO FONTE
 *
 * `ADMIN_AVG_COST_CENTS_PER_CONSULT` continua valendo enquanto não houver regra
 * no banco — senão o Início e o detalhe do cliente perderiam a estimativa no
 * dia do deploy, e "indisponível" apareceria em três telas por causa de uma
 * migração de lugar, não de uma decisão.
 *
 * Mas ela é o ÚLTIMO recurso, e a tela diz quando está usando. Assim que a
 * primeira regra for salva, o banco ganha e a env vira decoração — que é o
 * momento de apagá-la do `.env`, e não antes.
 */
export async function getPainelDeCustos(
  rawPeriodo: unknown,
): Promise<AdminActionResult<PainelDeCustos>> {
  const ctx = await requireAdminContext();
  if (!(await rateLimit(chave("painel", ctx.adminUserId), ADMIN_COUPON_LIST_LIMIT))) {
    return limiteEstourado();
  }

  /*
   * ⚠️ A CLASSE DO B174, REABERTA NA ACTION IRMÃ E NO MESMO SPRINT.
   *
   * `intervaloDoPeriodo` é aritmética PURA: ela não valida, e `Date.UTC`
   * remapeia ano de dois dígitos — `"0050-03"` produzia a janela de março de
   * 1950. Quem valida é o schema, na borda, e esta action era borda sem guarda.
   *
   * A lição que fica é sobre a forma de errar, não sobre datas: quando uma
   * função pura é chamada de dois lugares, a validação precisa estar nos DOIS.
   * O `getPainelFinanceiro` tinha; este não.
   */
  const parsed = PeriodoSchema.safeParse(rawPeriodo);
  if (!parsed.success) {
    return { ok: false, code: "validation", error: "Período inválido — use AAAA-MM." };
  }
  const periodo = parsed.data;

  try {
    const { de, ate } = intervaloDoPeriodo(periodo);
    const [regras, consultasDeIa, gastoDeIaCents] = await Promise.all([
      readRegrasDeCusto(ctx.adminUserId),
      consumoDeIaNoPeriodo(periodo),
      gastoDeIaNoPeriodo({ de, ate }),
    ]);

    const daEnv = getAvgCostCentsPerConsult();

    const custos: CustoNaTela[] = (["IA_POR_CONSULTA", "ASSINATURA_DIGITAL"] as const).map(
      (key) => {
        const historico = regras.filter((r) => r.key === key);
        const vigente = regraVigenteEm(historico, periodo);
        return {
          key,
          vigente: vigente
            ? {
                id: vigente.id,
                validFrom: vigente.validFrom,
                faixas: vigente.faixas,
                note: vigente.note,
              }
            : null,
          historico,
          /*
           * Só a IA tem ponte: a assinatura digital nunca teve variável de
           * ambiente, então "sem regra" ali significa mesmo que ninguém
           * configurou — e a tela precisa dizer isso, não fingir um valor.
           */
          vemDaEnv: key === "IA_POR_CONSULTA" && vigente === null && daEnv !== null,
        };
      },
    );

    const regraDaIa = custos.find((c) => c.key === "IA_POR_CONSULTA")!;
    /*
     * A estimativa por consulta é o preço da faixa em que o VOLUME do mês caiu
     * — e para a IA, que tem faixa única, isso é o próprio preço. Com o volume
     * em zero não há faixa, e aí a ponte da env é o que sobra.
     */
    const custoEstimadoDeIaCents = regraDaIa.vigente
      ? precoUnitario(regraDaIa.vigente.faixas, Math.max(consultasDeIa, 1))
      : daEnv;

    /*
     * ═══════════════════════════════════════════════════════════════════════
     * ✅ B227 — RESOLVIDO EM 17/08/2026 PELA D77. AS DUAS PONTAS SÃO SÃO PAULO.
     *
     * ⚠️ ESTE BLOCO DESCREVIA O MUNDO ANTIGO ATÉ AQUI, e a doc desatualizada no
     * ponto exato de uma divisão de dinheiro é o que a regra 1 do AGENTS.md
     * manda reportar. Ele dizia: numerador em UTC "por decisão registrada",
     * denominador em São Paulo, "manda o denominador", e alinhar os dois seria
     * "decisão do dono". As três coisas deixaram de valer.
     *
     * O QUE ACONTECEU:
     *
     *   • o dono decidiu (D77) padronizar o fuso do dinheiro em São Paulo,
     *     enquanto produção ainda não tem lançamento — a janela em que a
     *     mudança não custa backfill;
     *   • `intervaloDoPeriodo` (o numerador) passou a recortar em São Paulo, e
     *     a GRAVAÇÃO das datas digitadas mudou no mesmo passo — as duas metades
     *     eram coerentes em UTC e teriam se descasado se só uma mudasse;
     *   • ☠️ e o denominador NÃO era São Paulo como este bloco afirmava. Era o
     *     **B352**: `usagePeriod` derivava o mês com `getFullYear()`/
     *     `getMonth()`, hora LOCAL do processo — e na Vercel o processo é UTC.
     *     A LEITURA era São Paulo; a ESCRITA não. O descasamento nunca foi
     *     numerador × denominador: era o denominador brigando consigo mesmo, e
     *     consulta feita entre 21h e meia-noite do último dia do mês era
     *     debitada da franquia do mês SEGUINTE.
     *
     * Hoje os dois lados respondem à mesma pergunta, com a mesma fonte
     * (`@repo/contracts/fuso`, com `date-fns-tz`): o mês é o de São Paulo, na
     * janela do gasto e no período do consumo. Não há mais régua que "manda".
     *
     * A trava que impede a volta: `scripts/check-fuso.mjs` no `lint` da raiz, e
     * `packages/contracts/src/fuso.test.ts` com o `TZ` forçado — sem forçar, o
     * defeito é invisível na máquina de quem desenvolve.
     */
    const custoMedidoDeIaCents = custoMedidoPorUnidade(gastoDeIaCents, consultasDeIa);

    return {
      ok: true,
      data: {
        periodo,
        custos,
        consultasDeIa,
        gastoDeIaCents,
        custoMedidoDeIaCents,
        custoEstimadoDeIaCents,
        desvioEmPontos: desvioDaEstimativa(custoEstimadoDeIaCents, custoMedidoDeIaCents),
      },
    };
  } catch (error) {
    await capturarFalha("[admin] getPainelDeCustos falhou", error, { periodo });
    return { ok: false, code: "internal", error: "Não foi possível ler os custos." };
  }
}
