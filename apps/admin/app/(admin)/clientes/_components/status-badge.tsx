import { Badge } from "@repo/ui/badge";
import {
  SUBSCRIPTION_STATUS_LABEL,
  type SubscriptionStatus,
} from "@repo/contracts";

/**
 * Pílula de status de assinatura (US2/US3). Sempre COR + TEXTO (regra do DS —
 * cor nunca sozinha). `null` = clínica sem `Subscription` (onboarding): aparece
 * como "Sem assinatura", nunca some da lista.
 *
 * Hierarquia visual pensada para a operação: PAST_DUE (recuperável e urgente)
 * puxa o olho em `danger`; CANCELED (terminal, já saiu) fica `neutral` para não
 * competir com quem ainda dá para salvar.
 */
type BadgeVariant = "neutral" | "success" | "warning" | "info" | "danger";

const STATUS_VARIANT: Record<SubscriptionStatus, BadgeVariant> = {
  ACTIVE: "success",
  TRIALING: "info",
  INCOMPLETE: "warning",
  PAST_DUE: "danger",
  CANCELED: "neutral",
};

export function StatusBadge({ status }: { status: SubscriptionStatus | null }) {
  if (status === null) {
    return <Badge variant="neutral">Sem assinatura</Badge>;
  }
  return (
    <Badge variant={STATUS_VARIANT[status]}>{SUBSCRIPTION_STATUS_LABEL[status]}</Badge>
  );
}
