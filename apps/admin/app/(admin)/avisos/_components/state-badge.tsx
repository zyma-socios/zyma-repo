import { Badge } from "@repo/ui/badge";
import {
  ANNOUNCEMENT_STATE_LABEL,
  ANNOUNCEMENT_KIND_LABEL,
  type AnnouncementKind,
  type AnnouncementState,
} from "@repo/contracts";

/**
 * Pílulas de estado e de tipo do aviso. Sempre COR + TEXTO (regra do DS — cor
 * nunca sozinha), espelhando o `status-badge.tsx` da lista de clientes.
 */
type BadgeVariant = "neutral" | "success" | "warning" | "info" | "danger";

/**
 * Hierarquia pensada para a operação, não para a estética: PUBLICADO é o único
 * estado que alcança clientes de verdade, então é o que puxa o olho.
 * ARQUIVADO fica neutro — já saiu de cena e não deve competir com o resto.
 */
const STATE_VARIANT: Record<AnnouncementState, BadgeVariant> = {
  RASCUNHO: "warning",
  PUBLICADO: "success",
  ARQUIVADO: "neutral",
};

export function StateBadge({
  state,
  noAr,
}: {
  state: AnnouncementState;
  /**
   * Publicado E dentro da janela. A distinção importa: um aviso agendado para
   * a semana que vem está PUBLICADO e não aparece para ninguém, e mostrar só
   * "Publicado" faria alguém achar que já foi.
   */
  noAr: boolean;
}) {
  if (state === "PUBLICADO" && !noAr) {
    return <Badge variant="info">Agendado</Badge>;
  }
  return <Badge variant={STATE_VARIANT[state]}>{ANNOUNCEMENT_STATE_LABEL[state]}</Badge>;
}

/**
 * Tipo do aviso. Todos em `neutral` de propósito: o tipo é uma etiqueta de
 * conteúdo, não um alerta, e colori-los faria três pílulas coloridas disputarem
 * atenção na mesma linha com a de estado — que é a que a operação lê.
 */
export function KindBadge({ kind }: { kind: AnnouncementKind }) {
  return <Badge variant="neutral">{ANNOUNCEMENT_KIND_LABEL[kind]}</Badge>;
}
