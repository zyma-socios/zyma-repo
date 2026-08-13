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

/*
 * ⚠️ A COR NÃO É O ÚNICO CANAL — mas quase foi.
 *
 * Para a CONFORMIDADE (WCAG 1.4.1) o texto já distinguia: "Suspensa por
 * inadimplência" e "Assinatura renovada" não se confundem lendo. O problema
 * medido pelo gate é de VARREDURA: quem corre o olho pela lista procurando o
 * que deu errado só tem a cor — e `grave` e `bom` ficaram com luminância quase
 * idêntica (1,04:1 entre si), além de dois ícones (`UserPlus`, `RefreshCw`) se
 * repetirem em tons opostos.
 *
 * O anel de fundo dá FORMA à gravidade: os dois tons que exigem atenção ganham
 * um círculo preenchido, os outros dois ficam sem. Vira uma diferença de
 * densidade visível em escala de cinza e a 50cm de distância — que é como
 * alguém varre uma lista de trinta linhas.
 */
const TOM_CLASSE: Record<Tom, string> = {
  neutro: "text-muted",
  atencao: "text-warning",
  grave: "text-danger",
  bom: "text-primary",
};

/** O anel: preenchido só onde a leitura precisa parar. */
const TOM_ANEL: Record<Tom, string> = {
  neutro: "",
  atencao: "rounded-full bg-[color-mix(in_srgb,var(--warning)_16%,var(--surface))] p-1",
  grave: "rounded-full bg-[color-mix(in_srgb,var(--danger)_16%,var(--surface))] p-1",
  bom: "",
};

/**
 * E o rótulo textual, para quem NÃO vê a cor nem a forma.
 *
 * `sr-only`: não ocupa pixel, e faz o leitor de tela anunciar "atenção:" antes
 * do título em vez de entregar trinta linhas com o mesmo peso.
 */
const TOM_ROTULO: Record<Tom, string | null> = {
  neutro: null,
  atencao: "Atenção:",
  grave: "Grave:",
  bom: null,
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

      {/*
        ⚠️ TETO DE ALTURA, e ele é sobre a NAVEGAÇÃO, não sobre estética.
        
        Uma página são 25 eventos, que em 375px passam de três telas de rolagem.
        Os links de paginação vivem embaixo da lista — então ir para a página
        seguinte exigia rolar a página inteira até o fim, toda vez. O teto faz a
        lista rolar DENTRO da caixa e mantém a navegação sempre à vista.

        `34rem` seco, e não o `min(60vh, 34rem)` da primeira versão. As duas
        regras chegavam ao CSS compilado, mas o valor com `min()` foi onde o
        dono bissectou o problema — e a forma simples é a que já roda neste
        repositório há sprints, na grade da agenda do `apps/web`. Numa caixa que
        rola, valor exótico é aposta sem prêmio: a fração de viewport mudaria a
        altura em ~25px entre um notebook e um monitor grande, e custou horas.

        A scrollbar NÃO é definida aqui: o `globals.css` do painel já tem uma
        tematizada por tokens desde o sprint 5, valendo para todo elemento que
        rola. Uma segunda, local, seria a divergência que aquele bloco existe
        para evitar.

        `tabIndex={0}` não é enfeite: região que rola e não recebe foco é
        inalcançável por teclado — quem navega sem mouse não teria como ver o
        que está abaixo da dobra. Com `role="region"` e rótulo, ela também vira
        um marco anunciado pelo leitor de tela em vez de uma caixa anônima.

        `overscroll-contain` impede que a rolagem "vaze" para a página quando a
        lista chega ao fim, que é o pulo que faz alguém perder o lugar.
      */}
      <div
        role="region"
        aria-label="Eventos do histórico"
        tabIndex={0}
        className="flex max-h-[34rem] flex-col gap-6 overflow-y-auto overscroll-contain pr-1"
      >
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
      </div>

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
        {temPaginaAnterior ? <VoltarAoTopo tenantId={tenantId} /> : <span />}
        {/*
          ⚠️ O link só existe quando há mais — e essa é a razão de o `temMais`
          subir da camada de dados em vez de ser adivinhado pelo tamanho da
          página. Uma página cheia e o fim do histórico são indistinguíveis sem
          ele, e as duas mensagens possíveis ("acabou" / "pode ter mais") estão
          erradas metade das vezes.
        */}
        {temMais && proximoCursor ? (
          <LinkDePagina
            href={`/clientes/${tenantId}?tab=historico&ate=${encodeURIComponent(`${proximoCursor.ocorridoEm.toISOString()}|${proximoCursor.id}`)}`}
          >
            Ver eventos mais antigos →
          </LinkDePagina>
        ) : (
          <p className="text-small text-muted">Este é o começo do registro.</p>
        )}
      </nav>
    </div>
  );
}

/**
 * O link de paginação, com o alvo de toque do design system.
 *
 * Texto solto media 21px de altura. Passava no WCAG 2.5.8 pela exceção de
 * espaçamento — mas passar por exceção não é o mesmo que estar certo, e o resto
 * do painel usa 44px. `min-h-11` é o token que os outros controles já usam.
 */
function LinkDePagina({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      className="inline-flex min-h-11 items-center text-small text-primary underline-offset-4 hover:underline"
    >
      {children}
    </Link>
  );
}

function VoltarAoTopo({ tenantId }: { tenantId: string }) {
  return (
    <LinkDePagina href={`/clientes/${tenantId}?tab=historico`}>
      ← Voltar ao mais recente
    </LinkDePagina>
  );
}

/**
 * ⚠️ O AVISO QUE IMPEDE A LEITURA FALSA.
 *
 * Antes desta funcionalidade, o número de assentos era sobrescrito a cada
 * webhook e o anterior deixava de existir. Sem esta frase, uma clínica de 2025
 * sem eventos de assinatura seria lida como "nunca mexeu no plano", que é falso.
 *
 * ⚠️ E SEM DATA LITERAL, de propósito. A primeira versão dizia "começou em
 * 11/08/2026" — a data em que a migration foi ESCRITA. Ela foi aplicada em dev
 * no dia 13, e em produção ainda não foi: a frase afirmava, com autoridade de
 * número, uma coisa diferente em cada base. Um aviso que existe para impedir
 * leitura falsa não pode ele mesmo ser falso.
 *
 * Cravar a data de verdade exigiria consultar a `_prisma_migrations` — leitura
 * de infraestrutura numa tela de produto, para ganhar precisão que ninguém vai
 * conferir. "Na data em que entrou nesta base" é verdadeiro em qualquer base.
 */
function AvisoDeInicio() {
  return (
    <p className="text-xs text-muted">
      O registro do que a assinatura fez (assentos, plano, renovação) começa na
      data em que esta funcionalidade entrou <strong>nesta base</strong>. O que
      aconteceu antes disso não foi guardado — ausência aqui não quer dizer que
      nada aconteceu.
    </p>
  );
}

function LinhaDoEvento({ evento }: { evento: TimelineEvento }) {
  const { titulo, detalhe, tom, Icone } = descreverEvento(evento);

  return (
    <li className="flex items-start gap-3 py-3">
      <span className={`mt-0.5 shrink-0 ${TOM_ANEL[tom]}`}>
        <Icone aria-hidden className={`size-4 ${TOM_CLASSE[tom]}`} strokeWidth={1.5} />
      </span>
      <div className="flex min-w-0 flex-col gap-1">
        {TOM_ROTULO[tom] ? <span className="sr-only">{TOM_ROTULO[tom]}</span> : null}
        {/* `break-words`: o título pode carregar id ou chave sem espaço (uma
            referência de caso, uma chave de capacidade), e em 375px string sem
            espaço estoura o container em vez de quebrar. */}
        <p className="break-words text-small text-text">{titulo}</p>
        {detalhe ? <p className="break-words text-xs text-text-2">{detalhe}</p> : null}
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
