import Link from "next/link";
import { ArrowLeft, CircleAlert, FileQuestion, TriangleAlert } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@repo/ui/alert";
import {
  SUPPORT_SLA_HORAS,
  chamadoEsquecido,
  type AdminSupportTicketDetail,
} from "@repo/contracts";
import { getSupportTicket, listAdminUsers } from "@/lib/actions/support";
import { tempoDeEspera } from "@/lib/tempo-de-espera";
import { RetryButton } from "../_components/retry-button";
import {
  AssinaturaCanceladaSelo,
  CategoriaBadge,
  StatusChamadoBadge,
} from "../_components/support-badges";
import { ClinicContext } from "./_components/clinic-context";
import { ReplyForm } from "./_components/reply-form";
import { TicketActions } from "./_components/ticket-actions";
import { TicketThread } from "./_components/ticket-thread";

/**
 * O chamado: conversa, resposta e contexto da clínica (Sprint 3, Feature 3.3).
 *
 * Server component, no molde de `clientes/[tenantId]/page.tsx`: chama
 * `getSupportTicket(ticketId)` e cobre os estados que a SPEC separa — dado, 404
 * amigável ("este chamado não existe", distinto de erro genérico), erro (com
 * "tentar de novo") e carregando (skeleton, `loading.tsx`).
 *
 * A auditoria `support.ticket_viewed` (fail-closed) é gravada dentro da camada
 * de dados ANTES da leitura — a tela não audita. O título fica ESTÁTICO de
 * propósito, e aqui a razão é mais forte que na tela de clientes: pôr o assunto
 * do chamado no `generateMetadata` dispararia uma segunda leitura auditada por
 * acesso E vazaria texto livre da clínica para o título da aba, que vai para o
 * histórico do navegador e para qualquer print da tela.
 *
 * NENHUM DADO CLÍNICO em lugar nenhum desta página — invariante 7 do AGENTS, e
 * o `check-admin-access.mjs` reprova o lint se alguém tentar.
 */
export const dynamic = "force-dynamic";
export const metadata = { title: "Chamado" };

const DATA_FMT = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "America/Sao_Paulo",
});

export default async function ChamadoPage({
  params,
}: {
  params: Promise<{ ticketId: string }>;
}) {
  const { ticketId } = await params;

  /*
   * As duas leituras em paralelo. A lista de admins é do PRÓPRIO painel (não é
   * dado de clínica) e alimenta o seletor de responsável — buscá-la depois
   * somaria um round-trip a uma tela que já espera a thread.
   */
  const [result, adminsResult] = await Promise.all([
    getSupportTicket(ticketId),
    listAdminUsers(),
  ]);

  if (result.ok) {
    return (
      <ChamadoDetalhe
        chamado={result.data}
        admins={adminsResult.ok ? adminsResult.data : []}
        agora={new Date()}
      />
    );
  }

  if (result.code === "not_found") {
    return (
      <StatePage title="Chamado não encontrado">
        <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-border px-6 py-16 text-center">
          <FileQuestion aria-hidden className="size-8 text-muted" strokeWidth={1.5} />
          <p className="text-small text-text-2">
            Este chamado não existe — o endereço pode estar errado, ou a clínica
            foi removida.
          </p>
        </div>
      </StatePage>
    );
  }

  return (
    <StatePage title="Erro ao carregar o chamado">
      <Alert variant="destructive">
        <CircleAlert aria-hidden />
        <AlertTitle>Não foi possível carregar este chamado</AlertTitle>
        <AlertDescription>{result.error}</AlertDescription>
        <div className="mt-3">
          <RetryButton />
        </div>
      </Alert>
    </StatePage>
  );
}

function ChamadoDetalhe({
  chamado,
  admins,
  agora,
}: {
  chamado: AdminSupportTicketDetail;
  admins: { id: string; nome: string }[];
  agora: Date;
}) {
  const esquecido = chamadoEsquecido(chamado, agora);

  return (
    <div className="flex flex-col gap-6">
      <VoltarParaFila />

      <header className="flex flex-col gap-3">
        <div className="flex flex-col gap-1.5">
          <h1 className="text-h1 break-words text-text">{chamado.subject}</h1>
          <div className="flex flex-wrap items-center gap-2">
            <StatusChamadoBadge status={chamado.status} />
            <CategoriaBadge category={chamado.category} />
            <AssinaturaCanceladaSelo status={chamado.statusAssinatura} />
            <span className="text-small text-muted">
              {chamado.clinicaNome ?? "Clínica removida"} · aberto em{" "}
              {DATA_FMT.format(new Date(chamado.createdAtISO))}
            </span>
          </div>
        </div>

        {/*
          O mesmo sinal da fila, repetido aqui: quem chega pelo link do e-mail
          interno não passou pela lista e não viu o destaque. COR + FORMA +
          TEXTO, nunca cor sozinha.
        */}
        {esquecido ? (
          <Alert>
            <TriangleAlert strokeWidth={1.75} />
            <AlertTitle>
              Sem resposta {tempoDeEspera(chamado.lastMessageAtISO, agora)}
            </AlertTitle>
            <AlertDescription>
              Este chamado passou de {SUPPORT_SLA_HORAS} horas esperando a Zyma.
            </AlertDescription>
          </Alert>
        ) : null}

        <TicketActions
          ticketId={chamado.id}
          status={chamado.status}
          assignedAdminId={chamado.assignedAdminId}
          admins={admins}
        />
      </header>

      {/*
        Conversa à esquerda, contexto à direita no desktop; empilhados no
        celular COM A CONVERSA PRIMEIRO. A ordem no mobile não é detalhe de
        layout: quem abre esta tela vem para ler e responder, e empurrar isso
        para baixo do cadastro da clínica seria pôr o contexto na frente da
        tarefa.
      */}
      <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
        <div className="flex min-w-0 flex-1 flex-col gap-4">
          <TicketThread mensagens={chamado.thread} clinicaNome={chamado.clinicaNome} />
          <ReplyForm ticketId={chamado.id} statusAtual={chamado.status} />
        </div>
        <div className="w-full lg:w-72 lg:shrink-0">
          <ClinicContext clinica={chamado.clinica} />
        </div>
      </div>
    </div>
  );
}

function VoltarParaFila() {
  return (
    <div>
      <Link
        href="/suporte"
        className="inline-flex items-center gap-1.5 rounded-sm text-small font-medium text-text-2 transition-colors hover:text-text focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
      >
        <ArrowLeft aria-hidden className="size-4" strokeWidth={1.5} />
        Voltar para a fila
      </Link>
    </div>
  );
}

/** Casca com o "voltar" para os estados sem dado (404/erro). */
function StatePage({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-6">
      <VoltarParaFila />
      <h1 className="text-h1 text-text">{title}</h1>
      {children}
    </div>
  );
}
