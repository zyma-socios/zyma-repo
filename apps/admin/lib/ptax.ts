import "server-only";
import {
  UsdToBrlSourceSchema,
  inicioDoDiaNoFusoDoNegocio,
  type CotacaoDoPreco,
} from "@repo/contracts";
import { log } from "./observability";

/**
 * A COTAÇÃO DO DÓLAR NO BANCO CENTRAL (PTAX) — a única integração externa nova
 * do sprint 7 (AC-7.1.4 / AC-7.1.5).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⛔ ESTA FUNÇÃO NUNCA LANÇA, E ESSA É A FEATURE
 *
 * O `AC-7.1.5` é literal: *"falha na busca NUNCA impede cadastrar preço"*. Quem
 * abre o formulário está tentando registrar quanto a Zyma paga por milhão de
 * tokens; a cotação é uma CONVENIÊNCIA que preenche um campo. Um `throw` daqui
 * derrubaria o diálogo com o formulário preenchido dentro — exatamente o B302,
 * que já custou uma vez nesta mesma família de telas.
 *
 * Por isso o retorno é um resultado discriminado e não uma exceção: o chamador
 * é OBRIGADO a olhar o `ok` e a decidir o que mostrar, em vez de poder esquecer
 * um `try`.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ TIMEOUT DE 3s E NENHUMA RETENTATIVA, e as duas metades são exigência
 * escrita do critério.
 *
 * Retentativa aqui seria pior que inútil: o usuário está OLHANDO um diálogo
 * abrir. Três segundos de espera já é o teto do que se pode pedir dele; duas
 * tentativas de três segundos são seis segundos de tela parada para preencher
 * um campo que ele pode digitar em cinco. O caminho manual é o plano B, e ele
 * precisa aparecer RÁPIDO.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ O CORPO DO ERRO DO BANCO CENTRAL NÃO ENTRA EM LUGAR NENHUM (B373)
 *
 * Nem na mensagem, nem no `cause`, nem no log. Aqui o payload enviado é uma
 * data — não há dado clínico a vazar —, mas a regra do `AGENTS.md` é sobre a
 * CLASSE, não sobre este adapter: a trava `check-provider-error-body.mjs` roda
 * no `lint` da raiz e ela não sabe distinguir "este é inofensivo". Escrever a
 * exceção com o corpo aqui ensinaria o padrão errado para o próximo adapter,
 * que foi como a B373 nasceu em cinco lugares. O que atravessa é o NÚMERO do
 * status.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ A FORMA DA RESPOSTA FOI MEDIDA CONTRA A API DE VERDADE, não declarada de
 * memória — é a regra da fixture que concorda com o defeito ("Não repetir",
 * lastro B388/B351/B402). Chamada em 23/08/2026, janela de 15 a 22/08:
 *
 *     {"value":[{"cotacaoCompra":5.16190,"cotacaoVenda":5.16250,
 *                "dataHoraCotacao":"2026-08-21 13:07:28.20125"}, …]}
 *
 * Dois achados que só a chamada real dá, e os dois viraram código:
 *
 *   1. **`dataHoraCotacao` NÃO é ISO-8601.** Tem espaço no lugar do `T`, não
 *      tem fuso, e a fração de segundo veio com **cinco e seis** dígitos
 *      (`.20125`, `.554671`) — não os três de sempre. `new Date(...)` sobre
 *      isso é comportamento por engine. Por isso só o DIA é lido, com um
 *      `slice(0, 10)`, que é o único pedaço da string que tem forma garantida —
 *      e é a única coisa que a tela precisa (AC-7.1.4 pede "de que dia é").
 *   2. **Hoje mesmo o caso alternativo é o caso NORMAL.** 23/08/2026 é domingo
 *      e a cotação mais recente é de **sexta, 21/08**. "Dia sem publicação traz
 *      o último dia útil e a tela DIZ de que dia é" não é uma borda rara que se
 *      testa por escrúpulo: é o que acontece em dois dias de cada sete.
 */

/** O que a janela de busca alcança para trás, em dias. */
const DIAS_DE_JANELA = 10;

/**
 * Dez dias, e não três, e a razão é feriado — não folga de engenharia.
 *
 * Fim de semana comum precisa de 3. Carnaval (sexta a quarta-feira de cinzas) e
 * a virada de ano com fim de semana colado passam de 5. Uma janela curta demais
 * devolveria lista VAZIA num feriado longo, e o operador veria "Banco Central
 * indisponível" num dia em que ele está perfeitamente no ar — diagnóstico errado
 * é pior que diagnóstico nenhum. A consulta custa o mesmo: o `$top=1` com
 * ordenação decrescente devolve uma linha em qualquer janela.
 */

/** O timeout do critério, em milissegundos. */
export const TIMEOUT_DO_PTAX_MS = 3_000;

/** Por que não deu — cada motivo pede uma frase diferente na tela. */
export type MotivoDoPtax =
  /** Estourou os 3s. */
  | "timeout"
  /** O Banco Central respondeu, mas não com sucesso (ou a resposta não parseia). */
  | "indisponivel"
  /** Respondeu certo e a janela não tem nenhuma cotação — feriado longo demais. */
  | "sem_publicacao";

export type ResultadoDoPtax =
  | { ok: true; cotacao: CotacaoDoPreco }
  | { ok: false; motivo: MotivoDoPtax };

/** AAAA-MM-DD no fuso do negócio — o "hoje" que o operador enxerga. */
const DIA_SAO_PAULO = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Sao_Paulo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

function diaSaoPaulo(quando: Date): string {
  return DIA_SAO_PAULO.format(quando);
}

/**
 * AAAA-MM-DD → MM-DD-AAAA, que é o formato que a Olinda exige no parâmetro.
 *
 * ⚠️ Sim, o Banco Central pede data em ordem AMERICANA numa API brasileira. Não
 * é engano de leitura desta função — está na assinatura do serviço, e trocar
 * para o formato "óbvio" devolve 400.
 */
function paraOFormatoDaOlinda(dia: string): string {
  const [ano, mes, d] = dia.split("-");
  return `${mes}-${d}-${ano}`;
}

/** A janela `[hoje - DIAS_DE_JANELA, hoje]`, nas duas pontas em São Paulo. */
function janela(agora: Date): { de: string; ate: string } {
  const ate = diaSaoPaulo(agora);
  const antes = new Date(agora.getTime() - DIAS_DE_JANELA * 24 * 60 * 60 * 1000);
  return { de: diaSaoPaulo(antes), ate };
}

/** A linha que a Olinda devolve, no recorte que esta função pede. */
interface LinhaDaOlinda {
  cotacaoVenda?: number;
  dataHoraCotacao?: string;
}

/**
 * A cotação de VENDA do dólar mais recente até hoje.
 *
 * ⚠️ **VENDA, não compra**, e a escolha muda o número. `cotacaoCompra` é o preço
 * a que o mercado COMPRA dólar de você; `cotacaoVenda` é o que se paga para
 * comprá-lo. A Zyma paga o provedor em dólar — quem quer saber quanto custa em
 * real está comprando. Medido na mesma chamada de 23/08: 5,16190 contra
 * 5,16250, uma diferença de 0,01% que some no arredondamento de um preço mas
 * não some numa fatura anual. A diferença de SENTIDO é que importa, não a de
 * magnitude.
 *
 * @param agora injetável para o teste — o "hoje" que monta a janela.
 */
export async function buscarCotacaoPtax(agora: Date = new Date()): Promise<ResultadoDoPtax> {
  const { de, ate } = janela(agora);
  const url =
    "https://olinda.bcb.gov.br/olinda/servico/PTAX/versao/v1/odata/" +
    "CotacaoDolarPeriodo(dataInicial=@dataInicial,dataFinalCotacao=@dataFinalCotacao)" +
    `?@dataInicial='${paraOFormatoDaOlinda(de)}'` +
    `&@dataFinalCotacao='${paraOFormatoDaOlinda(ate)}'` +
    "&$top=1&$orderby=dataHoraCotacao%20desc&$format=json" +
    "&$select=cotacaoVenda,dataHoraCotacao";

  let res: Response;
  try {
    res = await fetch(url, {
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(TIMEOUT_DO_PTAX_MS),
      cache: "no-store",
    });
  } catch (erro) {
    /*
     * `AbortSignal.timeout` rejeita com `TimeoutError`; rede fora rejeita com
     * `TypeError`. Separar os dois não é preciosismo: "demorou demais" e "não
     * consegui chegar lá" pedem frases diferentes para quem está esperando, e a
     * primeira costuma resolver sozinha na próxima abertura do diálogo.
     *
     * ⚠️ Só o NOME do erro vai para o log — nunca a mensagem, que em falha de
     * rede pode carregar a URL montada.
     */
    const nome = erro instanceof Error ? erro.name : "desconhecido";
    log.ia.warn("PTAX não respondeu — o formulário cai para manual", { erro: nome });
    return { ok: false, motivo: nome === "TimeoutError" ? "timeout" : "indisponivel" };
  }

  if (!res.ok) {
    // Só o número do status atravessa (B373). O corpo fica onde está.
    log.ia.warn("PTAX recusou a consulta — o formulário cai para manual", {
      status: res.status,
    });
    return { ok: false, motivo: "indisponivel" };
  }

  let linha: LinhaDaOlinda | undefined;
  try {
    const json = (await res.json()) as { value?: LinhaDaOlinda[] };
    linha = json.value?.[0];
  } catch {
    log.ia.warn("PTAX respondeu 200 com corpo que não parseia");
    return { ok: false, motivo: "indisponivel" };
  }

  const valor = linha?.cotacaoVenda;
  const dia = linha?.dataHoraCotacao?.slice(0, 10);

  /*
   * ⚠️ A CHECAGEM É SOBRE O VALOR, NÃO SOBRE A PRESENÇA DO CAMPO.
   *
   * `typeof valor === "number"` deixa passar `NaN` e `0`, e os dois são
   * catastróficos aqui do mesmo jeito silencioso: uma cotação zero converteria
   * todo preço em dólar para R$ 0,00 e o painel diria que a IA é de graça. É a
   * mesma classe do `parse` antes de gravar em `prismaUsageSink` — a promessa de
   * que a outra ponta manda número bom é justamente o que faz ninguém reparar
   * quando ela deixa de valer.
   */
  if (typeof valor !== "number" || !Number.isFinite(valor) || valor <= 0 || !dia) {
    return { ok: false, motivo: "sem_publicacao" };
  }

  /*
   * ⚠️ `inicioDoDiaNoFusoDoNegocio`, E NÃO `new Date(`${dia}T00:00:00Z`)` — o
   * `check-fuso.mjs` da raiz reprovou a primeira versão desta linha, com razão.
   *
   * O dia que o PTAX publica é um dia do CALENDÁRIO BRASILEIRO. Carimbá-lo em
   * meia-noite UTC guarda um instante que, em São Paulo, é 21h do dia ANTERIOR
   * — e a partir daí qualquer formatação no fuso do negócio mostra a cotação de
   * ontem. É o B9, e a conversão do projeto mora em `fuso.ts` (D77) justamente
   * para ninguém a reescrever à mão.
   *
   * A hora de publicação (13h e pouco de Brasília) é descartada de propósito: o
   * que a tela e o banco precisam é "de que DIA é esta cotação".
   */
  return {
    ok: true,
    cotacao: {
      valor,
      data: inicioDoDiaNoFusoDoNegocio(dia),
      origem: UsdToBrlSourceSchema.enum.ptax,
    },
  };
}
