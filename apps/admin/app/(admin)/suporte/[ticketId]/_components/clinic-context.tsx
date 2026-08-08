import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { PLANS, type AdminSupportClinicContext, type PlanId } from "@repo/contracts";
import { StatusBadge } from "../../../clientes/_components/status-badge";

/**
 * O CONTEXTO COMERCIAL da clínica, ao lado da conversa (Feature 3.3, caso
 * positivo 4).
 *
 * ⚠️ NENHUM DADO CLÍNICO, e nem metadado dele. Nada de contagem de pacientes,
 * de consultas ou de documentos: a invariante 7 do AGENTS vale aqui como em
 * qualquer tela do painel, e o guard reprova o lint se alguém tentar. O que esta
 * caixa responde é "que tipo de cliente é este?" — plano, saúde da assinatura e
 * há quanto tempo está na casa —, que é o que calibra o tom e a prioridade da
 * resposta.
 *
 * Quem precisa do resto abre `/clientes/[tenantId]`, com trilha de auditoria
 * própria (`client.viewed`). O link daqui é o caminho, e a segunda linha de
 * trilha que ele gera é correta: é um acesso a mais, a outro conjunto de dados.
 *
 * `StatusBadge` vem da tela de clientes em vez de ser recriado: uma segunda
 * pílula de status de assinatura divergiria da primeira na próxima mudança de
 * cor, e o mesmo status apareceria em dois tons no mesmo painel.
 */
const DATA_FMT = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  timeZone: "America/Sao_Paulo",
});

export function ClinicContext({ clinica }: { clinica: AdminSupportClinicContext | null }) {
  /*
   * Contexto ausente NÃO esconde a tela — é caso alternativo explícito da SPEC:
   * "E se o contexto do tenant não carregar: mostrar a thread de todo jeito;
   * responder é mais importante que o contexto." Some a caixa, fica a conversa.
   */
  if (!clinica) {
    return (
      <aside
        aria-label="Contexto da clínica"
        className="rounded-lg border border-dashed border-border p-4"
      >
        <p className="text-small text-muted">
          Não foi possível carregar o cadastro desta clínica. A conversa continua
          disponível — responder não depende deste bloco.
        </p>
      </aside>
    );
  }

  const plano = clinica.plano ? PLANS[clinica.plano as PlanId]?.name : null;

  return (
    <aside
      aria-label="Contexto da clínica"
      className="flex flex-col gap-4 rounded-lg border border-border bg-surface p-4"
    >
      <div className="flex flex-col gap-1">
        <h2 className="text-h3 text-text">{clinica.nome}</h2>
        <p className="text-xs text-muted">{clinica.slug}</p>
      </div>

      <dl className="flex flex-col gap-3">
        <div className="flex flex-col gap-1">
          <dt className="text-overline uppercase text-muted">Plano</dt>
          <dd className="text-small text-text">{plano ?? "Sem plano"}</dd>
        </div>
        <div className="flex flex-col gap-1">
          <dt className="text-overline uppercase text-muted">Assinatura</dt>
          <dd>
            <StatusBadge status={clinica.statusAssinatura} />
          </dd>
        </div>
        <div className="flex flex-col gap-1">
          <dt className="text-overline uppercase text-muted">Cliente desde</dt>
          <dd className="text-small tabular-nums text-text">
            {DATA_FMT.format(new Date(clinica.criadaEmISO))}
          </dd>
        </div>
      </dl>

      <Link
        href={`/clientes/${clinica.tenantId}`}
        // `h-11`: alvo de toque de 44px (DS §4.1, regra 4) — no celular esta
        // caixa fica abaixo da conversa e o link é a única ação dela.
        className="inline-flex h-11 items-center justify-center gap-1.5 rounded-sm border border-border px-3 text-small font-medium text-text transition-colors hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
      >
        Abrir o cliente
        <ArrowUpRight aria-hidden className="size-4" strokeWidth={1.75} />
      </Link>
    </aside>
  );
}
