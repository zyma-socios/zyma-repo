import Link from "next/link";
import { ChevronRight, TriangleAlert } from "lucide-react";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  tableRowTrigger,
} from "@repo/ui/table";
import {
  SUPPORT_SLA_HORAS,
  chamadoEsquecido,
  type AdminSupportTicketRow,
} from "@repo/contracts";
import { tempoDeEspera } from "@/lib/tempo-de-espera";
import {
  AssinaturaCanceladaSelo,
  CategoriaBadge,
  StatusChamadoBadge,
} from "./support-badges";

/**
 * A fila de chamados, sobre o `Table` do design system (D52) — abaixo de 640px
 * ela vira cards empilhados em vez de rolar na horizontal.
 *
 * ── O CARD ELEGE 3 CAMPOS (sprint 5, B56) ──
 *
 * Ficam Chamado (assunto + clínica), Status, Espera e Responsável. Saem
 * Categoria e Mensagens, que continuam na tabela do desktop e na tela do
 * chamado.
 *
 * "Responsável" fica de propósito, apesar de ser o quarto: num painel sem lock
 * otimista (DIV4), saber que o chamado está SEM dono é o que evita duas pessoas
 * respondendo o mesmo — e no celular, que é onde alguém confere a fila fora do
 * escritório, esse risco é maior, não menor.
 *
 * ── O DESTAQUE DE SLA, que é o motivo desta tela existir ──
 *
 * Um chamado sem resposta há mais de 48h ganha borda esquerda e um ícone com
 * texto. O ponto do sprint é o chamado ESQUECIDO: uma fila em que todas as
 * linhas parecem iguais devolve o problema que ela veio resolver.
 *
 * COR + FORMA + TEXTO, nunca cor sozinha (regra do DS): a borda dá a varredura
 * periférica, o ícone sobrevive ao daltonismo e o texto "há 4 dias" sobrevive ao
 * leitor de tela. Um `<tr>` vermelho e nada mais seria decoração.
 *
 * ── `agora` vem de fora ──
 *
 * A página congela UM instante e passa para cá. Chamar `Date.now()` por linha
 * daria a duas linhas renderizadas no mesmo request relógios diferentes — e
 * deixaria o componente impossível de testar sem esperar o tempo passar.
 */
export function SupportTable({
  rows,
  agora,
}: {
  rows: AdminSupportTicketRow[];
  agora: Date;
}) {
  return (
    <Table label="Fila de chamados de suporte" zebra>
      <TableCaption>
        Chamados abertos pelas clínicas, do mais antigo sem resposta para o mais
        recente. Cada linha traz a clínica, o estado, há quanto tempo está parado
        e quem está com ele; em telas largas, também a categoria e o número de
        mensagens. Chamados sem resposta há mais de{" "}
        {SUPPORT_SLA_HORAS} horas aparecem destacados. Selecione um chamado para
        ler a conversa e responder.
      </TableCaption>
      <TableHeader>
        <TableRow>
          <TableHead>Chamado</TableHead>
          <TableHead>Categoria</TableHead>
          <TableHead>Status</TableHead>
          <TableHead>Espera</TableHead>
          <TableHead>Responsável</TableHead>
          <TableHead numeric>Mensagens</TableHead>
          <TableHead srOnly>Abrir chamado</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => {
          const esquecido = chamadoEsquecido(row, agora);
          return (
            <TableRow
              key={row.id}
              interactive
              className={
                esquecido
                  ? "border-l-4 border-l-warning sm:border-l-4 sm:border-l-warning"
                  : undefined
              }
            >
              {/* Truncar é SÓ do desktop (`sm:`), como na tabela de clientes:
                  assunto é campo livre de até 120 caracteres e precisa caber
                  numa linha para a varredura vertical valer. No card há espaço
                  vertical de sobra — deixe quebrar. */}
              <TableCell mobile="primary" truncate title={row.subject}>
                <Link
                  href={`/suporte/${row.id}`}
                  className={`block font-medium text-text sm:truncate ${tableRowTrigger}`}
                >
                  {row.subject}
                </Link>
                <span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs font-normal text-muted">
                  <span className="sm:truncate">{row.clinicaNome ?? "Clínica removida"}</span>
                  <AssinaturaCanceladaSelo status={row.statusAssinatura} />
                </span>
              </TableCell>
              <TableCell mobile="hidden" label="Categoria">
                <CategoriaBadge category={row.category} />
              </TableCell>
              <TableCell label="Status">
                <StatusChamadoBadge status={row.status} />
              </TableCell>
              <TableCell label="Espera">
                <span
                  className={
                    esquecido
                      ? "inline-flex items-center gap-1 font-medium text-warning-strong"
                      : "text-text-2"
                  }
                >
                  {esquecido ? (
                    <TriangleAlert aria-hidden className="size-3.5 shrink-0" strokeWidth={2} />
                  ) : null}
                  <span className="tabular-nums">
                    {tempoDeEspera(row.lastMessageAtISO, agora)}
                  </span>
                  {/* O aviso em TEXTO, não só em cor e ícone: é o que chega a
                      quem usa leitor de tela e a quem não distingue o âmbar. */}
                  {esquecido ? (
                    <span className="sr-only">
                      — sem resposta há mais de {SUPPORT_SLA_HORAS} horas
                    </span>
                  ) : null}
                </span>
              </TableCell>
              <TableCell label="Responsável">
                {row.assignedAdminNome ?? (
                  // "Ninguém" e não "—": num painel sem lock (DIV4), saber que o
                  // chamado está SEM dono é a informação que evita duas pessoas
                  // respondendo o mesmo. Um travessão parece dado faltando.
                  //
                  // ⚠️ Mas SÓ quando não há dono mesmo. Nome nulo com
                  // `assignedAdminId` preenchido é outra coisa: o chamado ESTÁ
                  // atribuído e a conta sumiu (o campo não tem FK de propósito).
                  // Chamar isso de "Ninguém" convida um segundo admin a pegar um
                  // chamado que já tem dono — exatamente o que esta coluna existe
                  // para evitar.
                  <span className="text-muted">
                    {row.assignedAdminId ? "Responsável desconhecido" : "Ninguém"}
                  </span>
                )}
              </TableCell>
              <TableCell numeric mobile="hidden" label="Mensagens">
                {row.mensagens}
              </TableCell>
              {/* A seta é afordância de linha clicável: no card ela não tem
                  função, porque o card inteiro já é o alvo. */}
              <TableCell mobile="hidden" className="sm:w-10">
                <ChevronRight
                  aria-hidden
                  className="size-4 text-muted transition-transform group-hover:translate-x-0.5"
                  strokeWidth={1.5}
                />
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}
