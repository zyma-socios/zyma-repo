import { AlertTriangle } from "lucide-react";
import { IMPORTED_RECORD_BADGE_TEXT } from "@repo/contracts";
import { Badge } from "@repo/ui/badge";

/**
 * Badge de ORIGEM (D41) — marca que o registro NÃO passou pelo fluxo de
 * aprovação da Zyma. Ponto de verdade do TEXTO é `IMPORTED_RECORD_BADGE_TEXT`
 * em @repo/contracts; este componente só o veste. Aparece nas quatro
 * superfícies (ficha, visualizador, PDF, exportação) — aqui, nas duas de tela.
 *
 * `warning` (âmbar) e não `danger`: não é erro, é procedência. Cor + texto
 * (nunca só cor), com ícone `aria-hidden` — o texto já carrega o sentido.
 */
export function ImportedRecordBadge({ className }: { className?: string }) {
  return (
    <Badge variant="warning" className={className}>
      <AlertTriangle aria-hidden strokeWidth={2} />
      {IMPORTED_RECORD_BADGE_TEXT}
    </Badge>
  );
}
