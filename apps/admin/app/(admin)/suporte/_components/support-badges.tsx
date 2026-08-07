import { Badge } from "@repo/ui/badge";
import {
  SUPPORT_CATEGORY_LABEL,
  SUPPORT_STATUS_BADGE,
  SUPPORT_STATUS_LABEL,
  type SubscriptionStatus,
  type SupportCategory,
  type SupportStatus,
} from "@repo/contracts";

/**
 * As pílulas da fila de suporte. Sempre COR + TEXTO (regra do DS — cor nunca
 * sozinha).
 *
 * Os rótulos e a variante do status vêm de `@repo/contracts`, os MESMOS que o
 * `apps/web` usa: eles saíram de `apps/web/components/suporte/support-labels.ts`
 * neste sprint justamente para não existirem duas listas que divergem no dia em
 * que uma categoria nova entrar — e a pessoa ler "Cobrança" numa tela e
 * "Financeiro" na outra sobre o mesmo chamado.
 */
export function StatusChamadoBadge({ status }: { status: SupportStatus }) {
  return <Badge variant={SUPPORT_STATUS_BADGE[status]}>{SUPPORT_STATUS_LABEL[status]}</Badge>;
}

/**
 * Categoria em pílula NEUTRA, e a uniformidade é a escolha.
 *
 * Dar cor por categoria criaria um segundo eixo cromático competindo com o
 * status e com o destaque de SLA na mesma linha — e "Problema" em vermelho
 * gritaria mais alto que um chamado esquecido há quatro dias, que é o que a
 * tela existe para destacar.
 */
export function CategoriaBadge({ category }: { category: SupportCategory }) {
  return <Badge variant="neutral">{SUPPORT_CATEGORY_LABEL[category]}</Badge>;
}

/**
 * Selo de assinatura cancelada (P22, resolvida em 07/08/2026).
 *
 * O chamado de clínica cancelada CONTINUA na fila — quem cancelou pode ter
 * cancelado POR CAUSA do problema do chamado, e mandar para arquivo esconderia
 * exatamente o caso que mais importa entender. Este selo existe para o admin
 * calibrar o TOM da resposta, nunca para despriorizar.
 *
 * Só `CANCELED` ganha selo. `PAST_DUE` é recuperável e aparece no contexto da
 * clínica, na tela do chamado; marcar os dois aqui encheria a fila de selo e
 * apagaria o sinal do que é terminal.
 */
export function AssinaturaCanceladaSelo({ status }: { status: SubscriptionStatus | null }) {
  if (status !== "CANCELED") return null;
  return (
    <Badge variant="warning" className="shrink-0">
      Assinatura cancelada
    </Badge>
  );
}
