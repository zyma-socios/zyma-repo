import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@repo/ui/table";
import {
  ANNOUNCEMENT_AUDIENCE_LABEL,
  PLANS,
  SUBSCRIPTION_STATUS_LABEL,
  type AnnouncementAudience,
  type AnnouncementRow,
} from "@repo/contracts";
import { AnnouncementActions } from "./announcement-actions";
import { KindBadge, StateBadge } from "./state-badge";

/**
 * Tabela de avisos, sobre o `Table` do design system (D52) — abaixo de 640px ela
 * vira cards empilhados em vez de rolar na horizontal.
 *
 * Não há coluna clicável levando a um detalhe: aviso não tem tela própria, ele é
 * editado no diálogo. Por isso as linhas não são `interactive` — uma linha com
 * afordância de clique que não navega para lugar nenhum é pior que uma linha
 * comum.
 */
const DATA_FMT = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit",
  month: "2-digit",
  year: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "America/Sao_Paulo",
});

/** A janela em uma linha: "10/08 03:00 → 12/08 09:00" ou "→ sem fim". */
function janela(startsAtISO: string, endsAtISO: string | null): string {
  const inicio = DATA_FMT.format(new Date(startsAtISO));
  return endsAtISO ? `${inicio} → ${DATA_FMT.format(new Date(endsAtISO))}` : `A partir de ${inicio}`;
}

/**
 * A audiência em texto, com os itens escolhidos VISÍVEIS.
 *
 * "Por plano" sozinho não diz nada: dois avisos com segmentos opostos apareceriam
 * idênticos na lista, e conferir a segmentação de um aviso já publicado exigiria
 * abrir o editor de cada um.
 */
function audienciaEmTexto(audience: AnnouncementAudience | null): string {
  if (!audience) return "Segmentação ilegível";
  switch (audience.tipo) {
    case "TODOS":
      return ANNOUNCEMENT_AUDIENCE_LABEL.TODOS;
    case "PLANO":
      return `Planos: ${audience.planos.map((p) => PLANS[p].name).join(", ")}`;
    case "STATUS_ASSINATURA":
      return `Status: ${audience.status.map((s) => SUBSCRIPTION_STATUS_LABEL[s]).join(", ")}`;
  }
}

export function AnnouncementsTable({ rows }: { rows: AnnouncementRow[] }) {
  return (
    <Table label="Lista de avisos" zebra>
      <TableCaption>
        Avisos de plataforma com estado, tipo, janela de validade, segmentação,
        quantas clínicas alcançam e quantas pessoas já dispensaram. As ações de
        cada aviso ficam na última coluna.
      </TableCaption>
      <TableHeader>
        <TableRow>
          <TableHead>Aviso</TableHead>
          <TableHead>Estado</TableHead>
          <TableHead>Tipo</TableHead>
          <TableHead>Janela</TableHead>
          <TableHead>Quem recebe</TableHead>
          <TableHead numeric>Clínicas</TableHead>
          <TableHead numeric>Leituras</TableHead>
          <TableHead srOnly>Ações</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => (
          <TableRow key={row.id}>
            <TableCell mobile="primary" truncate title={row.title}>
              <span className="block font-medium text-text sm:truncate">{row.title}</span>
              {/*
                O corpo entra como TEXTO (filho de JSX, escapado). Truncado em
                uma linha: a lista é para varrer, e o texto inteiro está no
                editor e na prévia.
              */}
              <span className="mt-0.5 block text-xs font-normal text-muted sm:truncate">
                {row.body}
              </span>
            </TableCell>
            <TableCell label="Estado">
              <StateBadge state={row.state} noAr={row.noAr} />
            </TableCell>
            <TableCell label="Tipo">
              <KindBadge kind={row.kind} />
            </TableCell>
            <TableCell label="Janela">
              <span className="text-xs tabular-nums">
                {janela(row.startsAtISO, row.endsAtISO)}
              </span>
            </TableCell>
            <TableCell label="Quem recebe">
              <span className="text-xs">{audienciaEmTexto(row.audience)}</span>
            </TableCell>
            <TableCell numeric label="Clínicas alcançadas">
              {row.clinicasAlcancadas}
            </TableCell>
            {/*
              Leituras é AGREGADO e só isso: quem dispensou é `userId`, dado de
              tenant, e o painel não vê dado de tenant nominal. O GRANT de
              produção reforça pelo banco (SELECT sem escrita).
            */}
            <TableCell numeric label="Leituras">
              {row.leituras}
            </TableCell>
            {/*
              Sem `label` de propósito, e é o ÚNICO `TableCell` da tabela assim.
              No card de 375px o rótulo "AÇÕES" come ~55px mais o gap, e sobra
              largura para dois dos três botões: o terceiro quebra para uma
              segunda linha. Sem ele os três cabem numa linha só.

              Nada se perde no leitor de tela: o rótulo do card existe para
              substituir o `<th>` (que aqui já é `srOnly`), e cada botão carrega
              o nome completo — "Editar «título do aviso»".
            */}
            <TableCell>
              <AnnouncementActions aviso={row} />
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
