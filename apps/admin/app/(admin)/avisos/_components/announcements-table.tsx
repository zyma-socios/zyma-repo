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
 *
 * ─────────────────────────────────────────────────────────────────────────
 * SPRINT 5 — O CARD ELEGE 3 CAMPOS (B56)
 *
 * Esta é a tela onde o B56 foi MEDIDO: em 320px cada aviso ocupava ~11 linhas —
 * título, corpo e SEIS pares rótulo/valor (ESTADO, TIPO, JANELA, QUEM RECEBE,
 * CLÍNICAS ALCANÇADAS, LEITURAS) mais as ações. Cabiam menos de dois registros
 * na tela, e o operador rolava muito para comparar dois avisos — que é
 * exatamente o que a tela existe para permitir.
 *
 * O modo card do `Table` era uma transposição mecânica: cada `<td>` virava uma
 * linha. O componente não tinha como saber qual coluna importa; agora tem
 * (`mobile="hidden"`, ver o docblock de `packages/ui/src/table.tsx`).
 *
 * FICAM no card: Aviso (título + corpo), Estado, Tipo, Janela e as ações — o que
 * responde "este aviso está no ar e até quando". SAEM: Quem recebe, Clínicas
 * alcançadas e Leituras, que são conferência de segmentação e resultado, não
 * varredura. Os três continuam na tabela do desktop, e o editor — que é o
 * "detalhe" desta tela — mostra todos eles.
 *
 * O que dá para afirmar com número: as células renderizadas no card caíram de
 * **8 para 5**. As "~11 linhas" do bug incluem a quebra de linha dos valores
 * longos em 320px (a segmentação por plano quebra em duas), e isso só se mede
 * em navegador — não neste arquivo.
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
        Avisos de plataforma com estado, tipo e janela de validade; em telas
        largas, também a segmentação, quantas clínicas alcançam e quantas pessoas
        já dispensaram. As ações de cada aviso ficam na última coluna.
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
            <TableCell mobile="hidden" label="Quem recebe">
              <span className="text-xs">{audienciaEmTexto(row.audience)}</span>
            </TableCell>
            <TableCell numeric mobile="hidden" label="Clínicas alcançadas">
              {row.clinicasAlcancadas}
            </TableCell>
            {/*
              Leituras é AGREGADO e só isso: quem dispensou é `userId`, dado de
              tenant, e o painel não vê dado de tenant nominal. O GRANT de
              produção reforça pelo banco (SELECT sem escrita).
            */}
            <TableCell numeric mobile="hidden" label="Leituras">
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
