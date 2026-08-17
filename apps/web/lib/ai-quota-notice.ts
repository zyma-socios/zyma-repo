import { AI_QUOTA_ERROR } from "@repo/contracts";
import { formatClinicLongDayMonthYear, zonedNextMonthStart } from "@/lib/date-format";

/**
 * A CONVERSA sobre a franquia de consultas com IA (D78) — o quê, quantas e
 * quando volta.
 *
 * ────────────────────────────────────────────────────────────────────────────
 * O QUE ESTE ARQUIVO NÃO É
 *
 * ⚠️ Nada aqui autoriza ou recusa nada. A REGRA continua onde estava: o débito
 * é atômico e no ponto de consumo (`lib/ai-quota.ts` → worker do scribe), e a
 * recusa é definitiva no mês. Este módulo só traduz `{ used, limit, exhausted }`
 * em frases para o médico — foi confundir leitura com autorização que produziu
 * o furo original do Épico 21, e a advertência do `getAiQuota` vale igual aqui.
 *
 * Mora em `lib/` e NÃO carrega `server-only` de propósito: a tela de escolha de
 * método é client component e precisa das mesmas frases. Só depende de
 * `@/lib/date-format` (fuso da clínica, invariante 9), como o `app-shell`.
 */

/**
 * O que a TELA precisa saber da franquia. Estruturalmente compatível com o
 * `AiQuota` de `lib/ai-quota.ts` — que é `server-only` e por isso não pode ser
 * importado por um client component. Repetir a forma aqui é o preço de não
 * arrastar o módulo de servidor para o bundle do navegador.
 */
export interface AiQuotaView {
  used: number;
  /** null = plano sem teto (Pro). */
  limit: number | null;
  exhausted: boolean;
}

/**
 * A partir de quanto do teto a pessoa é avisada — **75%**, decisão do dono em
 * 17/08/2026 ("pode ser quando chegar em 75% de uso").
 *
 * Confere com os planos reais (`aiConsultsPerMonth` = 50, 200 ou "unlimited"):
 * o aviso cai em 38 e em 150 — longe o bastante do teto para a clínica reagir,
 * tarde o bastante para não virar ruído mensal.
 */
export const AI_QUOTA_WARN_RATIO = 0.75;

/** O que o aviso de proximidade precisa dizer. `null` = não há aviso a dar. */
export interface AiQuotaWarning {
  /** Teto do plano. */
  limit: number;
  used: number;
  /** Quantas ainda cabem no mês. */
  remaining: number;
}

/**
 * O aviso de proximidade, ou `null` quando não há o que avisar.
 *
 * ☠️ UMA FUNÇÃO, UMA DECISÃO — e isto é consequência de um erro cometido e
 * medido neste sprint. A primeira versão espalhava a mesma condição por três
 * lugares (o teto, o "deve avisar" e o `restantes !== null` do JSX), cada um
 * checando `limit === null` "por segurança". Resultado: apagar a guarda do
 * cálculo deixava a suíte INTEIRA VERDE, porque as outras duas seguravam. Guarda
 * redundante não é defesa em profundidade — é uma trava cega, que é o que este
 * repositório já pagou sete vezes.
 *
 * As três razões para não haver aviso, na única linha que decide:
 *
 * 1. **`limit === null` — plano sem teto (Pro).** Não existe proximidade de um
 *    teto que não existe. ⚠️ E a conta ingênua quebra em SILÊNCIO aqui:
 *    `null * 0.75` é `0`, `used >= 0` é sempre verdadeiro, e a franquia que nunca
 *    acaba passaria a gritar que está acabando com uso ZERO.
 * 2. **`limit <= 0`** — sem assinatura resolvida. Quem fala nesse caso é o gate
 *    de assinatura, não um aviso de franquia.
 * 3. **`exhausted`** — já acabou. Aí quem fala é a caixa de bloqueio, que explica
 *    o "quando volta"; o aviso de proximidade estaria mentindo (não está
 *    chegando, chegou) e as duas caixas juntas são o mesmo assunto duas vezes.
 *
 * O limiar usa `Math.ceil` e o arredondamento é PARA CIMA de propósito: com teto
 * de 50, 75% dá 37,5, e não existe meia consulta. Nada em 37 usadas, aviso em 38
 * — o piso é "já passou de três quartos", não "está chegando perto".
 */
export function aiQuotaWarning(quota: AiQuotaView): AiQuotaWarning | null {
  const { limit, used, exhausted } = quota;
  if (limit === null || limit <= 0 || exhausted) return null;
  if (used < Math.ceil(limit * AI_QUOTA_WARN_RATIO)) return null;
  return { limit, used, remaining: Math.max(0, limit - used) };
}

/**
 * "1º de setembro de 2026" — o dia em que a franquia volta, por extenso.
 *
 * O contador vive em `UsageCounter` chaveado por `usagePeriod()`, que é o MÊS NO
 * FUSO DO NEGÓCIO. Então o dia que interessa é o primeiro do mês seguinte na
 * clínica, e é isso que `zonedNextMonthStart` calcula — não a meia-noite UTC,
 * que na Vercel cairia três horas antes e anunciaria a data errada por uma noite
 * inteira a cada mês (B9).
 */
export function aiQuotaResetLabel(now: Date = new Date()): string {
  return formatClinicLongDayMonthYear(zonedNextMonthStart(now));
}

/**
 * Traduz a recusa de uma action do scribe para o médico.
 *
 * ⚠️ MORA AQUI, e não no componente, porque tem DOIS call-sites: a escolha de
 * método (`session-client.tsx`) e o fim da gravação (`recorder.tsx`). Antes deste
 * sprint eram três cópias com duas redações diferentes; consolidar num lugar e
 * depois copiar de novo para o recorder teria recriado o problema com um nome
 * novo.
 *
 * ⚠️ Só o código de franquia é traduzido. Todo o resto passa INTEIRO: um
 * "Sessão não encontrada." tem de chegar ao médico como está, senão quem estiver
 * de plantão perde o diagnóstico.
 */
export function aiQuotaRefusalMessage(error: string): string {
  if (error !== AI_QUOTA_ERROR) return error;
  return `A franquia de consultas com IA do mês acabou e volta em ${aiQuotaResetLabel()}. O registro manual continua liberado.`;
}

/**
 * ☠️ A MESMA RECUSA, DEPOIS DE A CONSULTA JÁ TER SIDO GRAVADA — e ela precisa de
 * outra frase.
 *
 * Nas outras telas a franquia é barrada POR ANTECIPAÇÃO: a pessoa perde a opção
 * antes de gravar, e "o registro manual continua liberado" quer dizer "escolha
 * outro caminho". Aqui não. Aqui o médico gravou a consulta inteira com o
 * paciente na sala, apertou encerrar, e a franquia acabou no meio do caminho.
 * "Continua liberado" seria quase deboche.
 *
 * O que esta frase precisa dizer, e diz:
 *   • que a franquia acabou e QUANDO volta;
 *   • que ESTA GRAVAÇÃO não vai virar rascunho — sem enfeite, porque é verdade e
 *     a pessoa precisa saber AGORA, não depois de esperar um processamento que
 *     não vem;
 *   • que o caminho é o registro manual, e que convém fazê-lo enquanto a consulta
 *     está fresca na memória — é a única coisa que ainda ajuda.
 *
 * ⚠️ O QUE ELA NÃO DIZ, DE PROPÓSITO: que a gravação ficou guardada para depois.
 * Não ficou (D79), e prometer isso seria pior que o código cru. E também não
 * afirma que o áudio JÁ FOI descartado — neste caminho o objeto foi enviado ao
 * storage e a recusa acontece antes de existir rascunho ou job, então quem
 * escreveria essa frase não tem como saber que ela é verdade.
 */
export function aiQuotaAfterRecordingMessage(): string {
  return (
    `A franquia de consultas com IA do mês acabou e volta em ${aiQuotaResetLabel()}. ` +
    "Esta gravação não vai ser transcrita — registre a consulta manualmente agora, " +
    "enquanto ela está fresca."
  );
}
