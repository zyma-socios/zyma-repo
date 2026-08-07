import { Bell } from "lucide-react";
import { AnnouncementItem } from "@repo/ui/announcement-item";
import { parseHttpsUrl, type AnnouncementKind } from "@repo/contracts";

/**
 * Prévia de como o aviso aparece no sino do usuário.
 *
 * O item renderizado é o MESMO componente que o `apps/web` usa no sino
 * (`@repo/ui/announcement-item`) — não uma reprodução. Prévia que reimplementa a
 * entrega mente no dia em que uma das duas mudar, e o momento em que ela mentiria
 * é exatamente aquele em que o admin está prestes a publicar para a base inteira.
 *
 * A URL passa por `parseHttpsUrl` AQUI também, e não por desconfiança do
 * formulário: enquanto a pessoa digita, `linkUrl` está pela metade a maior parte
 * do tempo. Mostrar o rótulo do link só quando a URL já é `https:` válida é a
 * prévia dizendo a verdade sobre o que vai ser publicado.
 *
 * O `AnnouncementItem` não recebe a URL, e isso é de propósito: ele é puramente
 * apresentacional desde o gate de acessibilidade (ver o cabeçalho dele). Quem
 * monta a âncora é o sino; aqui não há âncora nenhuma, que é o correto para uma
 * prévia — ela mostra, não navega.
 */
export function AnnouncementPreview({
  kind,
  title,
  body,
  linkLabel,
  linkUrl,
}: {
  kind: AnnouncementKind;
  title: string;
  body: string;
  linkLabel: string;
  linkUrl: string;
}) {
  const url = linkUrl.trim() ? parseHttpsUrl(linkUrl) : null;
  const rotulo = linkLabel.trim();

  return (
    <div className="rounded-sm border border-border bg-surface-2 p-3">
      <p className="mb-2 flex items-center gap-1.5 text-xs font-medium text-text-2">
        <Bell aria-hidden className="size-3.5" strokeWidth={1.75} />
        Como aparece no sino do usuário
      </p>
      <div className="rounded-sm border border-border bg-surface p-2.5">
        <AnnouncementItem
          kind={kind}
          title={title.trim() || "Título do aviso"}
          body={body.trim() || "O corpo do aviso aparece aqui."}
          linkLabel={url && rotulo ? rotulo : null}
          meta="agora"
        />
      </div>
    </div>
  );
}
