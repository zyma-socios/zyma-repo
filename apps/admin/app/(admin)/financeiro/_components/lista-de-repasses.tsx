import { money } from "./relatorio-card";

/**
 * Os repasses do mês, um a um (Sprint 9, feature 9.5).
 *
 * Saiu de dentro do `painel-financeiro` quando as duas listas viraram abas: a
 * lista precisa ser renderizável sozinha para o card de movimentações poder
 * paginar e filtrar as duas do mesmo jeito.
 *
 * ⚠️ A tela REGISTRA, não calcula (D68). Distribuição de lucros e pró-labore
 * têm tratamento fiscal distinto no Brasil, e um valor "sugerido" aqui viraria
 * número que parece oficial sem ser.
 */

/*
 * ⚠️ `UTC`, E NÃO `America/Sao_Paulo`.
 *
 * A data do repasse é gravada como `AAAA-MM-DDT00:00:00.000Z`: meia-noite UTC,
 * porque quem digita escolhe um DIA, não um instante. Formatar em Brasília
 * (UTC−3) devolvia as 21h do dia ANTERIOR, e a tela mostrava sempre um dia a
 * menos — no dia 1º isso atravessava o mês. A regra: data-sem-hora se formata
 * no fuso em que foi gravada, e aqui esse fuso é UTC por construção (B132).
 */
const DIA = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeZone: "UTC" });

export interface RepasseNaTela {
  id: string;
  partner: string;
  amountCents: number;
  paidAt: Date;
  note: string | null;
}

export function ListaDeRepasses({
  repasses,
  vazio = "Nenhum repasse registrado neste mês.",
}: {
  repasses: RepasseNaTela[];
  vazio?: string;
}) {
  if (repasses.length === 0) {
    return <p className="text-small text-text-2">{vazio}</p>;
  }

  return (
    <ul className="flex flex-col divide-y divide-border">
      {repasses.map((r) => (
        <li key={r.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 py-3">
          <span className="min-w-0 break-words text-small text-text">{r.partner}</span>
          {/*
            `ml-auto` em vez de `justify-between`: com um item na linha,
            `space-between` alinha à esquerda e a coluna de dinheiro dança entre
            as linhas — só nas de rótulo longo, o que faz parecer aleatório.
          */}
          <span className="ml-auto flex items-center gap-3">
            <span className="text-caption tabular-nums text-muted">{DIA.format(r.paidAt)}</span>
            <span className="text-small tabular-nums text-text">{money(r.amountCents)}</span>
          </span>
          {r.note ? (
            <span className="w-full break-words text-caption text-text-2">{r.note}</span>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
