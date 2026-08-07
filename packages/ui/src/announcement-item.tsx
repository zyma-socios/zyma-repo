import * as React from "react";
import { ArrowUpRight, Megaphone, Sparkles, Wrench } from "lucide-react";
import { cn } from "./cn";

/**
 * Aviso de plataforma, como o usuário o vê no sino (SPEC-ADMIN-OPERACAO 2.2/2.3).
 *
 * ─────────────────────────────────────────────────────────────────────────
 * POR QUE ESTE COMPONENTE MORA NO DESIGN SYSTEM E NÃO EM UM DOS APPS
 *
 * Ele é renderizado em DOIS lugares: o sino do `apps/web`, que é o de verdade, e
 * a prévia do editor no `apps/admin`, que existe para o admin ver como o aviso
 * vai aparecer ANTES de publicar para a base inteira. Prévia que não é o mesmo
 * componente da entrega é prévia que mente — e o momento em que ela mentiria é
 * exatamente o momento em que ninguém pode mais corrigir. Mesmo precedente do
 * `table.tsx` (D52), que também serve os dois apps.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * ELE É PURAMENTE APRESENTACIONAL, E ISSO NÃO É ESTILO — É ACESSIBILIDADE
 *
 * Nenhum `<a>`, nenhum `<button>`, nada focável aqui dentro. A primeira versão
 * tinha os dois (o link do aviso e o "Dispensar"), e o gate `acessibilidade`
 * reprovou com impacto `critical`: no sino, este item vive dentro de um
 * `DropdownMenuContent`, que é `role="menu"`. O Radix faz `preventDefault` no
 * Tab e o `RovingFocusGroup` só percorre filhos registrados como `MenuItem` —
 * então link e botão soltos ali dentro ficam inalcançáveis por teclado, e o axe
 * acusa `aria-required-children` (WCAG 1.3.1). Dispensar é REQUISITO da SPEC, e
 * só o mouse dispensava.
 *
 * A interatividade agora é responsabilidade de quem monta: no sino, o item
 * inteiro vai dentro de um `DropdownMenuItem asChild` (que vira o `<a>` quando
 * há link) e o "Dispensar" é um `DropdownMenuItem` irmão. Na prévia, nada é
 * interativo, que é o correto para uma prévia.
 *
 * O rótulo do link aparece aqui como AFORDÂNCIA (texto sublinhado + seta), não
 * como âncora: é o que a pessoa vê, sem prometer um alvo de foco que este
 * componente não controla.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * ESCAPE (D56) — A REGRA DE SEGURANÇA DESTE ARQUIVO
 *
 * `title` e `body` são TEXTO PURO e entram como FILHOS de JSX, que escapa. NÃO
 * existe `dangerouslySetInnerHTML` aqui, e acrescentar um seria reabrir o vetor
 * de XSS armazenado de maior alcance do produto: o corpo do aviso é renderizado
 * no app de TODA a base de clientes.
 *
 * Quem monta o `href` é o chamador, e ele carrega as duas obrigações que vinham
 * daqui: a URL passa por `parseHttpsUrl` (`@repo/contracts`) — só `https:`, sem
 * credencial embutida — e o `<a>` leva `target="_blank"` COM
 * `rel="noopener noreferrer"`. Sem o `noopener`, a página aberta alcança o
 * `window.opener` do app clínico e pode redirecioná-lo.
 */

export type AnnouncementItemKind = "NOVIDADE" | "MANUTENCAO" | "AVISO";

/** Ícone e cor por tipo — a etiqueta visual que separa aviso de notificação. */
const KIND_META: Record<
  AnnouncementItemKind,
  { Icon: typeof Megaphone; label: string; tone: string }
> = {
  NOVIDADE: { Icon: Sparkles, label: "Novidade", tone: "text-info" },
  MANUTENCAO: { Icon: Wrench, label: "Manutenção", tone: "text-warning-strong" },
  AVISO: { Icon: Megaphone, label: "Aviso", tone: "text-primary" },
};

export function AnnouncementItem({
  kind,
  title,
  body,
  linkLabel,
  meta,
  idPrefix,
  className,
}: {
  kind: AnnouncementItemKind;
  /** TEXTO PURO. Vai como filho de JSX — nunca como HTML. */
  title: string;
  /** TEXTO PURO. Idem. */
  body: string;
  /**
   * Rótulo do link, quando o aviso tem um. Renderizado como AFORDÂNCIA, não
   * como âncora — quem monta o `<a>` (e o `rel="noopener noreferrer"`) é o
   * chamador. Passe `null` quando não houver link VÁLIDO: o par `linkLabel` +
   * `linkUrl` anda junto, e URL que não passou por `parseHttpsUrl` não conta.
   */
  linkLabel: string | null;
  /** Canto superior direito: tempo relativo no sino, nada na prévia. */
  meta?: React.ReactNode;
  /**
   * Prefixo dos `id` do título e do corpo, para o chamador poder apontar
   * `aria-labelledby` e `aria-describedby` neles.
   *
   * Existe por causa de um achado concreto do gate: quando o item inteiro vira
   * um `menuitem` (é o desenho do sino), o nome acessível passa a ser TODO o
   * texto concatenado — e `body` vai até 2.000 caracteres. `menuitem` é
   * atômico: o leitor de tela não deixa pausar, pular por frase nem reler um
   * trecho, e cada seta relê o parágrafo do começo. Separando NOME (título +
   * rótulo do link) de DESCRIÇÃO (corpo), a descrição passa a ser anunciada à
   * parte e é interrompível.
   *
   * Ausente na prévia do painel, que não é item de menu nenhum.
   */
  idPrefix?: string;
  className?: string;
}) {
  const { Icon, label, tone } = KIND_META[kind];
  const idTitulo = idPrefix ? `${idPrefix}-titulo` : undefined;
  const idCorpo = idPrefix ? `${idPrefix}-corpo` : undefined;
  const idLink = idPrefix ? `${idPrefix}-link` : undefined;

  return (
    <div className={cn("flex w-full min-w-0 gap-2.5", className)}>
      {/*
        A faixa lateral é o cue de FORMA que separa aviso de plataforma de
        notificação da clínica — a notificação usa um ponto de 6px, o aviso uma
        régua de altura inteira. Forma, não cor: quem não distingue os matizes
        continua vendo dois desenhos diferentes, e a hierarquia entre "sua
        agenda de hoje" e "novidade do produto" é o que o item precisa comunicar.

        Ela era `bg-border` e 2px: 1,18:1 sobre a superfície no claro e 1,32:1 no
        escuro (medido) — a faixa simplesmente não existia na tela, e o comentário
        que dizia o contrário era a única prova de que ela estava lá. Agora herda
        o tom do tipo via `bg-current` (6,52 · 5,91 · 6,74:1 no claro; 8,12 ·
        9,97 · 10,32:1 no escuro) e tem 4px.

        Nem a faixa nem o tom sobrevivem ao alto contraste do Windows, que
        substitui todo `background-color` — e é por isso que eles NUNCA são o
        único sinal: o ícone (stroke em `currentColor`) e o rótulo de tipo em
        texto continuam de pé lá, e são eles que carregam a informação.
      */}
      <span
        aria-hidden
        className={cn("mt-0.5 w-1 shrink-0 self-stretch rounded-full bg-current", tone)}
      />
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-2">
          <span className={cn("flex items-center gap-1.5 text-xs font-semibold", tone)}>
            {/*
              `!` nos dois utilitários, e não é preguiça: no sino este item vive
              dentro de um `DropdownMenuItem`, que traz
              `[&_svg]:size-4 [&_svg]:text-muted` (`dropdown-menu.tsx`). É
              seletor DESCENDENTE — especificidade (0,1,1) — e vence o
              `size-3.5`/`currentColor` aplicados no próprio ícone (0,1,0). Sem
              o `!`, o ícone sai cinza e a 16px no sino e colorido a 14px na
              prévia do painel: o mesmo componente com dois desenhos, que é
              exatamente a invariante que este arquivo existe para manter.

              A correção de raiz é `[&_svg]` → `[&>svg]` no `dropdown-menu.tsx`,
              que escoparia o padrão ao ícone próprio do item em vez de alcançar
              conteúdo composto. Fica registrado no BUGS.md: são 24 usos em 6
              arquivos e a varredura não cabe neste sprint.
            */}
            <Icon aria-hidden className="!size-3.5 shrink-0 !text-current" strokeWidth={1.75} />
            {label}
          </span>
          {meta ? <span className="shrink-0 text-xs text-muted">{meta}</span> : null}
        </div>

        {/* Escapado por JSX. Ver o cabeçalho antes de mexer. */}
        <p id={idTitulo} className="mt-1 text-small font-semibold leading-snug text-text">
          {title}
        </p>
        {/*
          `whitespace-pre-line` preserva as quebras que a pessoa digitou sem
          interpretar nada: é o meio-termo honesto de "texto puro" — o parágrafo
          escrito em duas linhas continua em duas linhas, e nenhum caractere vira
          marcação.
        */}
        <p
          id={idCorpo}
          className="mt-0.5 whitespace-pre-line text-small leading-normal text-text-2"
        >
          {body}
        </p>

        {linkLabel ? (
          <span
            id={idLink}
            className="mt-1.5 inline-flex items-center gap-1 text-small font-semibold text-primary underline underline-offset-2"
          >
            {linkLabel}
            <ArrowUpRight
              aria-hidden
              className="!size-3.5 shrink-0 !text-current"
              strokeWidth={2}
            />
            {/* Quem usa leitor de tela precisa saber que a aba muda; quem
                enxerga já tem a seta. */}
            <span className="sr-only">(abre em nova aba)</span>
          </span>
        ) : null}
      </div>
    </div>
  );
}
