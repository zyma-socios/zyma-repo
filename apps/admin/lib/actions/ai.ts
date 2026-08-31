"use server";

import { revalidatePath } from "next/cache";
import {
  NovoPrecoDeIaSchema,
  PeriodoSchema,
  inicioDoDiaNoFusoDoNegocio,
} from "@repo/contracts";
import { requireAdminContext } from "@/lib/admin-context";
import { currentPeriodSaoPaulo } from "@/lib/period";
import { capturarFalha } from "@/lib/observability";
import { buscarCotacaoPtax, type MotivoDoPtax } from "@/lib/ptax";
import {
  ADMIN_COUPON_LIST_LIMIT,
  ADMIN_COUPON_WRITE_LIMIT,
  ADMIN_RATE_LIMIT_MSG,
  rateLimit,
} from "@/lib/rate-limit";
import {
  PrecoDeIaJaExisteError,
  criarPrecoDeIa,
  readPainelDeIa,
  readPrecosDeIa,
  type PainelDeIa,
  type PrecoDeIaNaTela,
} from "@/lib/business-data-access";
import type { AdminActionResult } from "./clients";

export type { PainelDeIa, PrecoDeIaNaTela } from "@/lib/business-data-access";

/**
 * O painel de custo de IA da Zyma (SPEC-ASSISTENTE-IA sprint 7).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ ESTE ARQUIVO NÃO TEM "EDITAR" NEM "APAGAR" PREÇO, e a ausência é o desenho
 *
 * Mesma doutrina do irmão `costs.ts`, por uma razão ainda mais direta: o custo
 * de cada chamada é CARIMBADO na escrita (D110), então mexer numa linha de preço
 * depois não reescreve o passado — mas mudaria o que a tela de preços afirma
 * sobre ele. Um relatório de julho que continua com o número certo enquanto a
 * régua que o produziu virou outra coisa é pior que os dois.
 *
 * O banco sustenta a metade que lhe cabe: o `zyma_admin` tem `SELECT, INSERT` em
 * `AiModelPrice`, e nem `UPDATE` nem `DELETE`. ⚠️ Não escreva "a garantia é do
 * GRANT" — ela é das duas coisas, e confiar só na primeira foi o B291/B243.
 *
 * ⚠️ `requireAdminContext()` fica FORA de todo `try/catch`: ele sinaliza sessão
 * ausente com `redirect()` (exceção de controle do Next), e engoli-la num catch
 * transformaria "sem sessão" em "erro interno".
 */

const chave = (acao: string, adminUserId: string) => `ia:${acao}:${adminUserId}`;

function limiteEstourado<T>(): AdminActionResult<T> {
  return { ok: false, code: "rate_limit", error: ADMIN_RATE_LIMIT_MSG };
}

/** O painel e a tabela de preços — o que a página inteira precisa. */
export interface DadosDoPainelDeIa {
  painel: PainelDeIa;
  precos: PrecoDeIaNaTela[];
}

/**
 * Lê o consumo do período e o histórico de preços.
 *
 * ⚠️ Período inválido cai no MÊS CORRENTE em vez de virar erro. É a mesma régua
 * da lista de clientes: URL digitada à mão (ou link velho) reordena a tela,
 * nunca a derruba. E aqui há um agravante que o `PeriodoSchema` já resolve —
 * `2026-13` viraria janeiro de 2027 em silêncio, que é a classe de defeito que a
 * B381 registrou duas vezes.
 */
export async function getPainelDeIa(
  periodoCru: unknown,
): Promise<AdminActionResult<DadosDoPainelDeIa>> {
  const ctx = await requireAdminContext();
  if (!(await rateLimit(chave("painel", ctx.adminUserId), ADMIN_COUPON_LIST_LIMIT))) {
    return limiteEstourado();
  }

  const parsed = PeriodoSchema.safeParse(periodoCru);
  const periodo = parsed.success ? parsed.data : currentPeriodSaoPaulo();

  try {
    /*
     * Em SÉRIE e não em `Promise.all`, e a razão é a auditoria: as duas leituras
     * gravam `ai_spend.viewed` (com `alvo` diferente), e o `recordAdminAudit` é
     * fail-closed. Em paralelo, uma falha de auditoria na segunda deixaria a
     * primeira já lida e já auditada — estado que ninguém consegue interpretar
     * depois. O custo é uma ida a mais ao banco numa tela que se abre uma vez
     * por dia.
     */
    const painel = await readPainelDeIa({ adminUserId: ctx.adminUserId, periodo });
    const precos = await readPrecosDeIa(ctx.adminUserId);
    return { ok: true, data: { painel, precos } };
  } catch (error) {
    await capturarFalha("[admin] getPainelDeIa falhou", error, { periodo });
    return {
      ok: false,
      code: "internal",
      error: "Não foi possível carregar o consumo de IA agora. Tente de novo.",
    };
  }
}

/** O que a tela recebe da busca de cotação — sucesso ou o MOTIVO de não ter dado. */
export type RespostaDaCotacao =
  | { encontrou: true; valor: number; dia: string }
  | { encontrou: false; motivo: MotivoDoPtax };

/**
 * A cotação do dólar para pré-preencher o formulário (AC-7.1.4 / AC-7.1.5).
 *
 * ⛔ **NUNCA devolve `ok: false` por causa do Banco Central.** A ausência de
 * cotação é um RESULTADO desta action, não uma falha dela: o formulário precisa
 * continuar utilizável e cair para manual com a instrução na tela. Devolver erro
 * aqui faria a tela tratar "o BC está fora do ar" como "a operação falhou", e o
 * `AC-7.1.5` é literal — falha na busca nunca impede cadastrar preço.
 *
 * O único `ok: false` possível é o do limite de chamadas, que é sobre ESTA
 * action e não sobre o terceiro.
 *
 * ⚠️ O dia volta como STRING `AAAA-MM-DD`, não como `Date`. Duas razões: é o
 * formato que o `<input type="date">` do formulário consome direto, e a
 * serialização de `Date` numa server action já custou o B9 uma vez — meia-noite
 * UTC vira o dia anterior em São Paulo, e a tela anunciaria a cotação de ontem.
 */
export async function buscarCotacaoAction(): Promise<AdminActionResult<RespostaDaCotacao>> {
  const ctx = await requireAdminContext();
  /*
   * Limite de ESCRITA e não de leitura, apesar de ser uma consulta: cada
   * chamada bate num serviço de terceiro que não é nosso para gastar. O teto de
   * leitura é generoso porque leitura nossa custa só o nosso banco.
   */
  if (!(await rateLimit(chave("cotacao", ctx.adminUserId), ADMIN_COUPON_WRITE_LIMIT))) {
    return limiteEstourado();
  }

  const resultado = await buscarCotacaoPtax();
  if (!resultado.ok) {
    return { ok: true, data: { encontrou: false, motivo: resultado.motivo } };
  }
  return {
    ok: true,
    data: {
      encontrou: true,
      valor: resultado.cotacao.valor,
      dia: resultado.cotacao.data.toISOString().slice(0, 10),
    },
  };
}

/**
 * Acrescenta um preço de modelo. É o único verbo de escrita desta tela.
 *
 * ⚠️ A COTAÇÃO É SNAPSHOT (D111): o que chega no payload é gravado como veio, e
 * nada aqui rebusca o PTAX "para conferir". Um relatório de julho que muda de
 * número em setembro porque o dólar mudou é pior que relatório nenhum — a mesma
 * razão de o `costMicros` ser carimbado.
 *
 * ⚠️ E a ORIGEM vem do CLIENTE, o que parece frouxo e não é: a tela só marca
 * `ptax` quando ela mesma recebeu o número da busca, e o campo existe para
 * distinguir "buscada" de "digitada" para quem AUDITA depois — não é controle de
 * acesso. Quem tem sessão de admin já pode inserir o preço que quiser; mentir na
 * origem não abre porta nenhuma que a inserção já não abrisse.
 */
export async function criarPrecoAction(
  input: unknown,
): Promise<AdminActionResult<{ priceId: string }>> {
  const ctx = await requireAdminContext();
  if (!(await rateLimit(chave("preco", ctx.adminUserId), ADMIN_COUPON_WRITE_LIMIT))) {
    return limiteEstourado();
  }

  const parsed = NovoPrecoDeIaSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      code: "validation",
      error: parsed.error.issues[0]?.message ?? "Dados inválidos para o preço.",
    };
  }
  const dados = parsed.data;

  try {
    const { id } = await criarPrecoDeIa({
      adminUserId: ctx.adminUserId,
      provider: dados.provider,
      model: dados.model,
      inputMicrosPerMTok: dados.inputMicrosPerMTok,
      outputMicrosPerMTok: dados.outputMicrosPerMTok,
      cacheWriteMicrosPerMTok: dados.cacheWriteMicrosPerMTok,
      cacheReadMicrosPerMTok: dados.cacheReadMicrosPerMTok,
      /*
       * ⚠️ `inicioDoDiaNoFusoDoNegocio`, E NÃO `T00:00:00Z` — o `check-fuso.mjs`
       * da raiz reprovou a primeira versão desta linha, e o argumento que eu
       * tinha escrito para justificá-la estava errado.
       *
       * Ele dizia que UTC era melhor porque `precoVigenteEm` compara com o
       * instante da chamada, gravado em UTC. Verdade e irrelevante: os dois são
       * instantes absolutos e comparam bem em qualquer fuso. O que muda é ONDE
       * cai a fronteira. Meia-noite UTC é 21h do dia ANTERIOR em São Paulo —
       * então "passa a valer em 1º de setembro" faria o preço novo alcançar as
       * chamadas das três últimas horas de 31 de agosto, e o custo de um mês
       * FECHADO mudaria por causa de um preço cadastrado para o mês seguinte.
       *
       * ⚠️ Não é o servidor da Vercel que decide nada aqui: `fuso.ts` (D77)
       * converte para `America/Sao_Paulo` explicitamente, não para o fuso local
       * do processo. A preocupação da versão anterior era com um problema que a
       * função certa não tem.
       */
      effectiveFrom: inicioDoDiaNoFusoDoNegocio(dados.effectiveFrom),
      /*
       * ⚠️ A CONVERSÃO DO DIA ACONTECE AQUI, no servidor, e é o único lugar do
       * fluxo que constrói um instante a partir de um dia digitado. O contrato
       * transporta a string justamente para que não haja um segundo.
       */
      cotacao:
        dados.cotacao === null
          ? null
          : {
              valor: dados.cotacao.valor,
              data: inicioDoDiaNoFusoDoNegocio(dados.cotacao.dia),
              origem: dados.cotacao.origem,
            },
    });

    revalidatePath("/financeiro/ia");
    return { ok: true, data: { priceId: id } };
  } catch (error) {
    if (error instanceof PrecoDeIaJaExisteError) {
      /*
       * `conflict` e não `validation`: o formulário não tem nada errado: o
       * mundo é que já tem esta linha. Pedir "corrija os dados" mandaria a
       * pessoa procurar um erro que não existe — a saída é outra vigência.
       */
      return { ok: false, code: "conflict", error: error.message };
    }
    await capturarFalha("[admin] criarPrecoAction falhou", error, {
      provider: dados.provider,
      model: dados.model,
    });
    return {
      ok: false,
      code: "internal",
      error: "Não foi possível gravar o preço agora. Tente de novo.",
    };
  }
}
