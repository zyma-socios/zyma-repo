import "server-only";
import {
  CONTACT_EMAIL,
  limiaresCruzados,
  microsEmReais,
  type LimiarDoTeto,
} from "@repo/contracts";
import { prisma } from "@repo/db";
import { sendEmail } from "@/lib/email";
import { captureIssue, log } from "@/lib/observability";

/**
 * O TETO AVISA ANTES DE MATAR — alerta por e-mail em 75% e 95% (D130).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * O QUE ESTE ARQUIVO É, E O QUE ELE NÃO É
 *
 * A D113 já derruba o assistente quando o teto é cruzado, e isso é estado de
 * PRODUTO, não falha. Mas descobrir o teto no momento em que ele mata é tarde:
 * 75% é onde ainda dá para decidir, 95% é o último aviso antes do escuro.
 *
 * ⛔ NADA AQUI AUTORIZA OU RECUSA COISA NENHUMA. Quem desliga é o
 * `tetoGlobalCruzado`. Este módulo só observa e avisa — foi confundir leitura
 * com autorização que produziu o furo original do Épico 21, e a advertência do
 * `ai-quota-notice.ts` vale igual aqui.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ A ORDEM DAS DUAS OPERAÇÕES É A FEATURE INTEIRA: RECLAMA, DEPOIS ENVIA.
 *
 *   1. `INSERT` em `AiSpendAlert` reivindica o par (mês, limiar). O UNIQUE do
 *      banco mata a corrida: duas requisições simultâneas que vejam a MESMA
 *      travessia disputam a linha, e só uma ganha.
 *   2. só quem ganhou envia o e-mail.
 *
 * ⛔ INVERTER OS DOIS reabre exatamente a corrida que a tabela existe para
 * fechar — os dois mandariam e-mail antes de descobrir que perderam. E não
 * adianta "conferir antes com um SELECT": entre o SELECT e o INSERT cabe a outra
 * requisição. Quem decide é o banco, uma vez.
 *
 * ⚠️ E É POR ISSO QUE NÃO EXISTE COLUNA "o e-mail saiu?". Ela chegaria depois do
 * INSERT e o `zyma_app` não tem `UPDATE` nesta tabela (append-only). O desfecho
 * do envio vive no log e no Sentry; o FATO — o teto foi cruzado — é a linha.
 * Migration `20260823120100` registra os dois passos.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ FAIL-OPEN NO AVISO, FAIL-CLOSED NO REGISTRO — e a assimetria é o critério
 * (`AC-7.4.5`, `AC-7.4.7`).
 *
 * O Resend fora do ar não derruba a request do usuário nem o laço do assistente:
 * o alerta é observabilidade. O que NÃO pode falhar em silêncio é o registro do
 * cruzamento — se a linha não entrar, o mês seguinte não sabe que já avisou.
 *
 * ⚠️ Nada disto lança. A função inteira é um `try` que engole e loga, porque o
 * chamador é o gate do teto, que roda a cada mensagem do assistente.
 */

/**
 * Quanto tempo o envio pode segurar quem está esperando.
 *
 * ⚠️ ESTE `await` CUSTA LATÊNCIA NUMA ROTA DE STREAMING, e a conta está feita:
 * ele só acontece na chamada que CRUZA um limiar — no máximo duas vezes por mês,
 * na vida inteira do produto. O `sendEmail` do repositório não tem timeout
 * próprio, e sem este teto um Resend pendurado seguraria o turno do usuário
 * indefinidamente (é a sabotagem do `AC-7.4.7`).
 *
 * ⛔ Cinco segundos, e não trinta: o alerta é para os sócios, não para quem está
 * na tela. Se não couber em cinco, a informação certa é a linha do log — que já
 * está gravada, porque o registro vem antes.
 */
const TETO_DO_ENVIO_MS = 5_000;

/**
 * Registra e avisa os limiares que este gasto acabou de cruzar.
 *
 * @param periodo      '2026-08'.
 * @param gastoMicros  o gasto do mês recém-lido, em micros.
 * @param tetoCentavos o teto do mês, em centavos. `null` = sem teto, sem alerta,
 *                     sem erro (`AC-7.4.4`).
 */
export async function avisarSeCruzouOTeto(
  periodo: string,
  gastoMicros: number,
  tetoCentavos: number | null,
): Promise<void> {
  /*
   * O caminho comum sai daqui sem tocar o banco: abaixo de 75% do teto — ou sem
   * teto — não há nada a fazer, e esta função roda a cada recálculo do gasto.
   */
  const cruzados = limiaresCruzados(gastoMicros, tetoCentavos);
  if (cruzados.length === 0 || tetoCentavos === null) return;

  for (const limiar of cruzados) {
    try {
      const reivindicado = await reivindicarLimiar(periodo, limiar, gastoMicros, tetoCentavos);
      if (!reivindicado) continue;
      await enviarAviso(periodo, limiar, gastoMicros, tetoCentavos);
    } catch (erro) {
      /*
       * Uma falha num limiar não impede o outro. O gasto que pula de 60% para
       * 97% cruza os DOIS, e o de 95% é o mais urgente dos dois — deixá-lo de
       * fora porque o de 75% tropeçou seria perder justamente o aviso que
       * importa.
       */
      await captureIssue(
        log.assistant,
        "falha ao registrar ou avisar o cruzamento do teto de IA",
        erro,
        { periodo, limiar },
      );
    }
  }
}

/**
 * Tenta gravar a linha do limiar. `true` = esta chamada ganhou a corrida.
 *
 * ⚠️ `createMany` com `skipDuplicates`, e não `create` dentro de um `try/catch`
 * de `P2002`. Os dois funcionam; a diferença é que este NÃO produz exceção no
 * caminho normal. Depois que o teto passa de 75%, TODA leitura do gasto até o
 * fim do mês passaria por aqui — com `create`, seriam centenas de exceções
 * lançadas e capturadas por mês, cada uma virando ruído no Sentry sobre um
 * comportamento que é o esperado.
 *
 * ⚠️ SEM `withTenant`: `AiSpendAlert` é dado da EMPRESA e não tem RLS. O teto da
 * D113 é da Zyma, não da clínica — a clínica que fez a chamada é irrelevante
 * para o fato registrado aqui.
 */
async function reivindicarLimiar(
  periodo: string,
  limiar: LimiarDoTeto,
  gastoMicros: number,
  tetoCentavos: number,
): Promise<boolean> {
  const { count } = await prisma.aiSpendAlert.createMany({
    data: [
      {
        period: periodo,
        threshold: limiar,
        spentMicros: gastoMicros,
        /*
         * O teto é SNAPSHOT, como o `costMicros` da chamada (D110). Reduzir a
         * env no meio do mês não reescreve esta linha: o aviso de 95% saiu
         * porque, naquele instante, 95% daquele teto tinham sido gastos.
         */
        budgetCents: tetoCentavos,
      },
    ],
    skipDuplicates: true,
  });
  return count > 0;
}

/**
 * O e-mail. Nunca lança e nunca demora mais que `TETO_DO_ENVIO_MS`.
 *
 * ☠️ NADA DE CONTEÚDO DE CONVERSA AQUI (invariante 5 do AGENTS.md), e o
 * `AC-7.4.6` manda o teste asserir a AUSÊNCIA. O corpo leva percentual, valor
 * gasto, teto e mês de referência — quatro números da EMPRESA. Não há nome de
 * clínica, não há pergunta de usuário, não há resposta do modelo. A caixa de
 * entrada de três sócios não é lugar de dado de paciente, e um alerta
 * automático é justamente o tipo de caminho em que ele entra sem ninguém decidir
 * que entrou.
 */
async function enviarAviso(
  periodo: string,
  limiar: LimiarDoTeto,
  gastoMicros: number,
  tetoCentavos: number,
): Promise<void> {
  const destino = process.env.CONTACT_INBOX_EMAIL ?? CONTACT_EMAIL;
  const gasto = brl(microsEmReais(gastoMicros));
  const teto = brl(tetoCentavos / 100);

  /*
   * ⚠️ AS DUAS MENSAGENS SÃO DIFERENTES NO ASSUNTO E NO CORPO (`AC-7.4.2`).
   * "Está acabando" e "vai parar agora" pedem reações diferentes: a primeira dá
   * tempo de decidir, a segunda avisa que o assistente some para todas as
   * clínicas na próxima chamada. Um assunto genérico ("consumo de IA") faria o
   * segundo e-mail parecer repetição do primeiro — e ele seria arquivado sem ser
   * lido, que é o único desfecho que torna o alerta inútil.
   */
  const urgente = limiar >= 95;
  const assunto = urgente
    ? `Zyma: ${limiar}% do teto de IA em ${periodo} — o assistente para em 100%`
    : `Zyma: ${limiar}% do teto de IA consumido em ${periodo}`;

  const corpo = [
    urgente
      ? `O gasto com modelos de linguagem chegou a ${limiar}% do teto do mês.`
      : `O gasto com modelos de linguagem passou de ${limiar}% do teto do mês.`,
    "",
    `Mês de referência: ${periodo}`,
    `Gasto até agora:   ${gasto}`,
    `Teto do mês:       ${teto}`,
    "",
    urgente
      ? "Ao chegar em 100%, o assistente é desligado para TODAS as clínicas até a virada do mês. A franquia por clínica continua valendo; o scribe e a importação não são afetados."
      : "Ainda há margem para decidir: recarregar crédito, revisar a franquia de alguma clínica, ou trocar o modelo em uso.",
    "",
    "O detalhe por tipo de chamada e por modelo está em Financeiro › Custo de IA, no painel.",
    "",
    "⚠️ Este número cobre só os modelos de linguagem. A transcrição de áudio ainda não é medida, então o gasto real é maior.",
  ].join("\n");

  /*
   * ⚠️ O `Promise.race` NÃO CANCELA o envio — ele só para de ESPERAR. O `fetch`
   * do Resend continua rodando e pode até entregar o e-mail depois; o que este
   * teto garante é que quem está na tela não fica preso a ele. Escrito porque a
   * leitura natural de um `race` com timeout é "cancelou", e não cancelou.
   */
  let expirou = false;
  await Promise.race([
    sendEmail({ to: destino, subject: assunto, text: corpo }),
    new Promise<void>((resolve) =>
      setTimeout(() => {
        expirou = true;
        resolve();
      }, TETO_DO_ENVIO_MS),
    ),
  ]).catch(async (erro: unknown) => {
    /*
     * O envio falhou e o CRUZAMENTO JÁ ESTÁ GRAVADO — é a metade que não pode
     * falhar (`AC-7.4.5`). Falha de e-mail nunca esconde que o teto foi cruzado.
     */
    await captureIssue(log.assistant, "o alerta de teto de IA não foi enviado", erro, {
      periodo,
      limiar,
    });
  });

  if (expirou) {
    log.assistant.warn("o alerta de teto de IA estourou o tempo de envio", {
      periodo,
      limiar,
      tetoMs: TETO_DO_ENVIO_MS,
    });
    return;
  }
  log.assistant.info("alerta de teto de IA enviado", { periodo, limiar });
}

const BRL = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
function brl(reais: number): string {
  return BRL.format(reais);
}
