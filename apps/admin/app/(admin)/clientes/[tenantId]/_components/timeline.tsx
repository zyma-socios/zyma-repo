import Link from "next/link";
import {
  ArrowRight,
  CalendarClock,
  CircleCheck,
  CirclePlay,
  CircleSlash,
  History,
  LifeBuoy,
  Pencil,
  RefreshCw,
  TriangleAlert,
  UserPlus,
} from "lucide-react";
import { PLANS, SUSPENSION_REASON_LABEL, type PlanId } from "@repo/contracts";
import { Badge } from "@repo/ui/badge";
import type { TimelineEvento, TimelinePagina } from "@/lib/business-data-access";

/**
 * A linha do tempo do cliente (Sprint 10).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * O TRABALHO AQUI É TRADUÇÃO, NÃO LAYOUT
 *
 * O que chega da camada de dados é código e identificador — `tenant.suspended`,
 * `{ reason: "INADIMPLENCIA", caseRef: "CH-2026-0810" }`. É assim de propósito:
 * a trilha guarda código porque é append-only e prosa gravada ali não se
 * corrige. Mas quem abre esta aba quer ler *"Suspensa por inadimplência
 * (chamado CH-2026-0810). A cobrança foi pausada."*
 *
 * Essa conversão mora aqui, na borda. Se um dia o vocabulário mudar, muda a
 * frase — o registro histórico continua intacto.
 *
 * ⚠️ NENHUM `default` QUE INVENTE FRASE. Um tipo de evento sem tradução aparece
 * com o código cru e um aviso, em vez de virar "Evento desconhecido" — porque a
 * primeira forma faz alguém consertar e a segunda faz todo mundo ignorar.
 */

/* ── Tradução ─────────────────────────────────────────────────────────── */

type Tom = "neutro" | "atencao" | "grave" | "bom";

interface Frase {
  titulo: string;
  detalhe?: string;
  tom: Tom;
  Icone: typeof History;
}

const nomeDoPlano = (p: unknown): string =>
  typeof p === "string" && p in PLANS ? PLANS[p as PlanId].name : "sem plano";

const STATUS_LEGIVEL: Record<string, string> = {
  ACTIVE: "ativa",
  TRIALING: "em teste",
  PAST_DUE: "com pagamento em atraso",
  CANCELED: "cancelada",
  INCOMPLETE: "incompleta",
  UNPAID: "não paga",
};
const statusLegivel = (s: unknown): string =>
  typeof s === "string" ? (STATUS_LEGIVEL[s] ?? s.toLowerCase()) : "desconhecida";

function texto(d: Record<string, unknown>, chave: string): string | null {
  const v = d[chave];
  return typeof v === "string" && v.length > 0 ? v : null;
}

export function descreverEvento(e: TimelineEvento): Frase {
  const d = e.dados;

  switch (e.tipo) {
    /* ── O que o painel fez ────────────────────────────────────────────── */

    case "tenant.suspended": {
      const motivo = texto(d, "reason");
      const ref = texto(d, "caseRef");
      return {
        titulo: `Suspensa por ${motivo && motivo in SUSPENSION_REASON_LABEL ? SUSPENSION_REASON_LABEL[motivo as keyof typeof SUSPENSION_REASON_LABEL].toLowerCase() : "motivo não registrado"}`,
        detalhe: [
          ref ? `Referência: ${ref}.` : null,
          d.cobrancaPausada === true
            ? "A cobrança foi pausada no Stripe."
            : "Não havia assinatura ativa para pausar.",
          // O fato que só aparece quando existe, e explica sozinho a linha acima.
          d.clienteInexistenteNoStripe === true
            ? "O cliente não existe mais no Stripe."
            : null,
        ]
          .filter(Boolean)
          .join(" "),
        tom: "grave",
        Icone: CircleSlash,
      };
    }

    case "tenant.reactivated":
      return {
        titulo: "Reativada",
        detalhe: texto(d, "stripeSubId")
          ? "A cobrança da assinatura que estava pausada foi retomada."
          : "Não havia cobrança pausada para retomar.",
        tom: "bom",
        Icone: CirclePlay,
      };

    /*
     * O meio-caminho, e é a linha mais importante da aba quando aparece: a
     * clínica ficou num estado que nenhuma tela mostra, porque as telas leem o
     * nosso banco e nele a operação não se completou.
     */
    case "tenant.suspension_partial":
      return {
        titulo: "Suspensão ficou pela metade",
        detalhe:
          d.etapa === "stripe"
            ? "O Stripe não respondeu e a pausa PODE ter sido aplicada sem a suspensão ser gravada. Confira a assinatura no Stripe."
            : "A cobrança foi pausada no Stripe, mas a suspensão não foi gravada — a clínica seguiu com acesso.",
        tom: "atencao",
        Icone: TriangleAlert,
      };

    case "entitlement.overridden": {
      const chave = texto(d, "key") ?? "capacidade";
      const de = d.hadPreviousOverride === true ? `${JSON.stringify(d.previousValue)} → ` : "";
      return {
        titulo: `Exceção de capacidade: ${chave} ${de}${JSON.stringify(d.newValue)}`,
        detalhe: texto(d, "reason") ?? undefined,
        tom: "neutro",
        Icone: Pencil,
      };
    }

    case "support.replied":
      return { titulo: "Chamado respondido pelo suporte", tom: "neutro", Icone: LifeBuoy };

    case "support.status_changed":
      return {
        titulo: `Chamado: ${statusDoChamado(d.de)} → ${statusDoChamado(d.para)}`,
        tom: "neutro",
        Icone: LifeBuoy,
      };

    case "support.assigned":
      return { titulo: "Chamado atribuído", tom: "neutro", Icone: LifeBuoy };

    /* ── O que a assinatura fez, do lado do Stripe ─────────────────────── */

    case "ASSINATURA_CRIADA":
      return {
        titulo: `Assinou o plano ${nomeDoPlano(d.toPlan)}`,
        detalhe:
          typeof d.toQuantity === "number" ? `${d.toQuantity} assento(s) na contratação.` : undefined,
        tom: "bom",
        Icone: CircleCheck,
      };

    case "ASSENTOS_ALTERADOS": {
      const de = d.fromQuantity as number;
      const para = d.toQuantity as number;
      const comprou = para > de;
      return {
        titulo: comprou
          ? `Comprou ${para - de} assento(s) — de ${de} para ${para}`
          : `Devolveu ${de - para} assento(s) — de ${de} para ${para}`,
        tom: comprou ? "bom" : "atencao",
        Icone: UserPlus,
      };
    }

    case "PLANO_ALTERADO":
      return {
        titulo: `Plano: ${nomeDoPlano(d.fromPlan)} → ${nomeDoPlano(d.toPlan)}`,
        tom: "neutro",
        Icone: ArrowRight,
      };

    case "STATUS_ALTERADO":
      return {
        titulo: `Assinatura ${statusLegivel(d.fromStatus)} → ${statusLegivel(d.toStatus)}`,
        tom: d.toStatus === "ACTIVE" ? "bom" : "atencao",
        Icone: RefreshCw,
      };

    case "CANCELAMENTO_AGENDADO":
      return {
        titulo: "Pediu para não renovar no fim do ciclo",
        // A janela em que ainda dá para conversar — e é por isso que este evento
        // é separado do cancelamento efetivo.
        detalhe: "A assinatura segue ativa até o fim do período já pago.",
        tom: "atencao",
        Icone: CalendarClock,
      };

    case "CANCELAMENTO_DESFEITO":
      return { titulo: "Desfez o cancelamento agendado", tom: "bom", Icone: CircleCheck };

    case "RENOVACAO":
      return { titulo: "Assinatura renovada", tom: "neutro", Icone: RefreshCw };

    /* ── O que a clínica PEDIU na própria tela ─────────────────────────── */

    case "plan_change": {
      const status = String(d.status ?? "");
      return {
        titulo: `Pediu troca de plano: ${nomeDoPlano(d.fromPlan)} → ${nomeDoPlano(d.toPlan)}`,
        detalhe: [
          d.interval === "year" ? "Cobrança anual." : "Cobrança mensal.",
          status === "PENDENTE" && typeof d.effectiveAt === "string"
            ? `Agendada para ${formatarData(new Date(d.effectiveAt))}.`
            : null,
          status === "APLICADA" ? "Aplicada." : null,
          status === "FALHOU" ? "FALHOU." : null,
          status === "CANCELADA" ? "Cancelada antes de valer." : null,
        ]
          .filter(Boolean)
          .join(" "),
        tom: status === "FALHOU" ? "atencao" : "neutro",
        Icone: ArrowRight,
      };
    }

    default:
      /*
       * ⚠️ Sem frase inventada. Tipo novo aparece CRU, com o código à vista.
       * "Evento desconhecido" seria mais bonito e faria todo mundo ignorar; o
       * código à vista faz alguém abrir este arquivo e traduzir.
       */
      return {
        titulo: `Evento sem tradução: ${e.tipo}`,
        detalhe: "Acrescente a frase em `_components/timeline.tsx`.",
        tom: "atencao",
        Icone: TriangleAlert,
      };
  }
}

const STATUS_CHAMADO: Record<string, string> = {
  ABERTO: "aberto",
  EM_ANDAMENTO: "em andamento",
  RESOLVIDO: "resolvido",
  FECHADO: "fechado",
};
const statusDoChamado = (s: unknown): string =>
  typeof s === "string" ? (STATUS_CHAMADO[s] ?? s.toLowerCase()) : "?";

/* ── Datas ────────────────────────────────────────────────────────────── */

const DIA = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit",
  month: "long",
  year: "numeric",
  timeZone: "America/Sao_Paulo",
});
const HORA = new Intl.DateTimeFormat("pt-BR", {
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "America/Sao_Paulo",
});
const CHAVE_DO_DIA = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" });

const formatarData = (d: Date) => DIA.format(d);

/* ── A aba ────────────────────────────────────────────────────────────── */

const TOM_CLASSE: Record<Tom, string> = {
  neutro: "text-muted",
  atencao: "text-warning",
  grave: "text-danger",
  bom: "text-primary",
};

export function Timeline({
  pagina,
  tenantId,
  temPaginaAnterior,
}: {
  pagina: TimelinePagina;
  tenantId: string;
  temPaginaAnterior: boolean;
}) {
  const { eventos, temMais, proximoCursor } = pagina;

  if (eventos.length === 0) {
    return (
      <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed border-border px-6 py-12 text-center">
        <History aria-hidden className="size-8 text-muted" strokeWidth={1.5} />
        <p className="text-small text-text-2">
          {temPaginaAnterior
            ? "Não há eventos mais antigos que este ponto."
            : "Nenhum evento registrado para esta clínica."}
        </p>
        {!temPaginaAnterior ? <AvisoDeInicio /> : null}
      </div>
    );
  }

  // Agrupa por dia no fuso de São Paulo: a chave `en-CA` sai como AAAA-MM-DD, que
  // ordena como texto e não depende de o servidor estar em UTC.
  const porDia = new Map<string, TimelineEvento[]>();
  for (const e of eventos) {
    const chave = CHAVE_DO_DIA.format(e.ocorridoEm);
    const lista = porDia.get(chave);
    if (lista) lista.push(e);
    else porDia.set(chave, [e]);
  }

  return (
    <div className="flex flex-col gap-6">
      {!temPaginaAnterior ? <AvisoDeInicio /> : null}

      {[...porDia.entries()].map(([chave, doDia]) => (
        <section key={chave} className="flex flex-col gap-2">
          <h3 className="text-overline text-muted">{formatarData(doDia[0]!.ocorridoEm)}</h3>
          <ul className="flex flex-col divide-y divide-border">
            {doDia.map((e) => (
              <LinhaDoEvento key={e.id} evento={e} />
            ))}
          </ul>
        </section>
      ))}

      {/*
        `aria-label` porque a página tem TRÊS landmarks de navegação — a
        principal do painel, o breadcrumb e esta. Sem nome, o leitor de tela
        anuncia "navegação" três vezes e nenhuma delas se distingue na lista de
        landmarks (WCAG 1.3.1; piso de paginação da `padroes-ui`). O irmão
        `planos/_components/coupons-pagination.tsx` já usa esta mesma marcação
        COM o rótulo — aqui ele se perdeu na cópia.
      */}
      <nav
        aria-label="Paginação do histórico"
        className="flex flex-wrap items-center justify-between gap-3"
      >
        {temPaginaAnterior ? (
          <Link
            href={`/clientes/${tenantId}?tab=historico`}
            className="text-small text-primary underline-offset-4 hover:underline"
          >
            ← Voltar ao mais recente
          </Link>
        ) : (
          <span />
        )}
        {/*
          ⚠️ O link só existe quando há mais — e essa é a razão de o `temMais`
          subir da camada de dados em vez de ser adivinhado pelo tamanho da
          página. Uma página cheia e o fim do histórico são indistinguíveis sem
          ele, e as duas mensagens possíveis ("acabou" / "pode ter mais") estão
          erradas metade das vezes.
        */}
        {temMais && proximoCursor ? (
          <Link
            href={`/clientes/${tenantId}?tab=historico&ate=${encodeURIComponent(proximoCursor.toISOString())}`}
            className="text-small text-primary underline-offset-4 hover:underline"
          >
            Ver eventos mais antigos →
          </Link>
        ) : (
          <p className="text-small text-muted">Este é o começo do registro.</p>
        )}
      </nav>
    </div>
  );
}

/**
 * ⚠️ O AVISO QUE IMPEDE A LEITURA FALSA.
 *
 * O registro do que a ASSINATURA fez começou em 11/08/2026 — antes disso o
 * número de assentos era sobrescrito a cada webhook e o anterior deixava de
 * existir. Sem esta frase, uma clínica de 2025 sem eventos de assinatura seria
 * lida como "nunca mexeu no plano", que é falso.
 */
function AvisoDeInicio() {
  return (
    <p className="text-xs text-muted">
      O registro do que a assinatura fez (assentos, plano, renovação) começou em{" "}
      <span className="tabular-nums">11/08/2026</span>. O que aconteceu antes disso
      não foi guardado.
    </p>
  );
}

function LinhaDoEvento({ evento }: { evento: TimelineEvento }) {
  const { titulo, detalhe, tom, Icone } = descreverEvento(evento);

  return (
    <li className="flex items-start gap-3 py-3">
      <Icone aria-hidden className={`mt-0.5 size-4 shrink-0 ${TOM_CLASSE[tom]}`} strokeWidth={1.5} />
      <div className="flex min-w-0 flex-col gap-1">
        <p className="text-small text-text">{titulo}</p>
        {detalhe ? <p className="text-xs text-text-2">{detalhe}</p> : null}
        <p className="flex flex-wrap items-center gap-2 text-xs text-muted">
          <span className="tabular-nums">{HORA.format(evento.ocorridoEm)}</span>
          {/*
            A FONTE fica visível, e não é detalhe de implementação: quando a
            linha do tempo discordar do Stripe, a primeira pergunta é "quem disse
            isso?" — o painel, a assinatura, ou a própria clínica.
          */}
          <Badge variant="neutral">{ROTULO_DA_FONTE[evento.fonte]}</Badge>
        </p>
      </div>
    </li>
  );
}

const ROTULO_DA_FONTE = {
  painel: "ação do painel",
  assinatura: "assinatura",
  pedido_da_clinica: "pedido da clínica",
} as const;
