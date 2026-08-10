import * as React from "react";
import { ChevronDown, ChevronUp, ChevronsUpDown } from "lucide-react";
import { cn } from "./cn";
import { Skeleton } from "./skeleton";

/**
 * Tabela do design system (D52). Serve o painel do admin e o dashboard
 * clínico — por isso nada aqui importa de um app (o critério da SPEC é grep
 * limpo neste arquivo), e o componente não conhece dado nenhum: o call-site
 * fornece linhas, ordenação e navegação.
 *
 * ## PADRÃO MOBILE: cards empilhados abaixo de 640px
 *
 * A decisão é explícita porque tabela sem decisão de mobile é como nasce
 * scroll horizontal. Abaixo de `sm` (640px) cada `<tr>` vira um card e cada
 * `<td>` vira uma linha "rótulo · valor"; o cabeçalho some. Acima, é uma
 * tabela normal. Não é colapso de colunas secundárias: com seis colunas em
 * 375px o colapso ainda deixa scroll lateral, e os sprints 2 e 3 desta fase
 * já pedem "mobile em cards" nos seus acceptance criteria — duas telas
 * futuras discordariam da outra escolha.
 *
 * Duas consequências que o código trata e que não são óbvias:
 *
 * 1. **Papéis explícitos.** Trocar `display` de `table-*` para `block`/`flex`
 *    apaga os papéis implícitos de tabela nos três navegadores. Os elementos
 *    continuam nativos (`<table>`, `<th scope="col">`) — só declaramos o que o
 *    navegador deixaria de inferir. Isto NÃO é "reconstruir role=table à mão
 *    com div", que seria pior; é preservar o que já era de graça.
 * 2. **O rótulo no card não é decoração.** No modo card o `<thead>` está em
 *    `display:none`, então a associação célula↔cabeçalho não chega ao leitor
 *    de tela. Por isso o rótulo da prop `label` é texto REAL (não `aria-hidden`,
 *    não `::before`) e desaparece no desktop, onde o `<th>` volta a fazer o
 *    trabalho. Ele nunca é lido duas vezes.
 *
 * ## Sem estado e sem JS
 *
 * Nada de contexto React: derivar o rótulo do card a partir do `<TableHead>`
 * exigiria `"use client"` no arquivo inteiro e tiraria o componente das telas
 * RSC, que é onde ele mais roda.
 *
 * A ORDENAÇÃO em si é do call-site (ele conhece a query e a URL), mas a
 * afordância e o par nome/papel/valor são daqui: `<TableHead>` só desenha a
 * seta quando existe um controle de verdade para clicar — ou o `<button>` que
 * ele mesmo renderiza a partir de `onSort`, ou o acionador que o call-site traz
 * com `<SortIndicator>` dentro. Seta sem controle é promessa quebrada para
 * mouse e teclado.
 *
 * ## A PROP `from`: a tabela passa a saber qual coluna importa (B49 + B56)
 *
 * Até o sprint 5 a visibilidade tinha UM corte só, em `sm`: ou a célula existia
 * (card + tabela), ou era `mobile="hidden"` (fora do card, na tabela a partir de
 * 640px). Um corte único obriga a tabela a escolher entre dois defeitos, e ela
 * escolheu os dois:
 *
 *   - **B49**, no desktop: 7 colunas somam 927px de largura intrínseca e rolam
 *     243px num notebook de 1024px;
 *   - **B56**, no mobile: o card empilha as 6 colunas e chega a ~11 linhas por
 *     registro em 320px.
 *
 * É a MESMA causa em eixos opostos — a tabela não tem noção de qual coluna
 * importa. `from` dá essa noção com um só conceito: **a partir de qual
 * breakpoint a célula existe no modo tabela**. O card continua sendo governado
 * por `mobile`.
 *
 *   mobile="meta"                 → card + tabela desde 640px  (o de sempre)
 *   mobile="hidden"               → fora do card, tabela desde 640px   → B56
 *   mobile="hidden" from="xl"     → fora do card, tabela desde 1280px  → B49
 *
 * O tipo IMPEDE `from` sem `mobile="hidden"`: "aparece no card, some no meio e
 * volta no xl" não é densidade, é bug de leitura. Quem precisar disso está
 * querendo outra coluna, não outro breakpoint.
 *
 * Default (`from` ausente) = comportamento anterior, byte por byte. É por isso
 * que esta mudança de design system não alcança o `apps/web`: lá nenhum
 * call-site passa a prop.
 */

/* ── Densidade por breakpoint ─────────────────────────────────────────── */

/**
 * A partir de qual breakpoint a célula existe no MODO TABELA. Ver o docblock do
 * arquivo: é o que resolve B49 e B56 com um conceito só.
 */
export type TableBreakpoint = "sm" | "md" | "lg" | "xl";

/*
 * Os mapas são ESTÁTICOS porque o Tailwind varre o código-fonte: uma classe
 * montada em runtime (`` `${bp}:table-cell` ``) não existe no CSS gerado e o
 * defeito aparece só em produção, como coluna que nunca reaparece.
 */
const TH_FROM: Record<TableBreakpoint, string> = {
  sm: "", // segue o `<thead>`, que já é `hidden sm:table-header-group`
  md: "hidden md:table-cell",
  lg: "hidden lg:table-cell",
  xl: "hidden xl:table-cell",
};

const TD_FROM: Record<TableBreakpoint, string> = {
  sm: "hidden sm:table-cell sm:px-4 sm:py-3 sm:align-middle sm:text-small",
  md: "hidden md:table-cell md:px-4 md:py-3 md:align-middle md:text-small",
  lg: "hidden lg:table-cell lg:px-4 lg:py-3 lg:align-middle lg:text-small",
  xl: "hidden xl:table-cell xl:px-4 xl:py-3 xl:align-middle xl:text-small",
};

const TD_FROM_NUMERIC: Record<TableBreakpoint, string> = {
  sm: "sm:text-right sm:tabular-nums",
  md: "md:text-right md:tabular-nums",
  lg: "lg:text-right lg:tabular-nums",
  xl: "xl:text-right xl:tabular-nums",
};

/* ── Table ────────────────────────────────────────────────────────────── */

export function Table({
  className,
  containerClassName,
  label,
  zebra = false,
  stickyHeader = false,
  minWidth = "44rem",
  maxHeight = "70vh",
  style,
  ...props
}: React.TableHTMLAttributes<HTMLTableElement> & {
  /** Classe do container rolável (não da `<table>`). */
  containerClassName?: string;
  /**
   * Rótulo da região rolável. OBRIGATÓRIO: com o `minWidth` padrão, qualquer
   * tabela transborda numa janela estreita, e região que rola sem `tabindex`
   * é conteúdo inalcançável por teclado (WCAG 2.1.1). Deixar a prop opcional
   * fazia disso um esquecimento silencioso.
   *
   * Efeito colateral aceito: abaixo de 640px o container vira card e nunca
   * rola, então sobra uma parada de Tab sem função. Uma parada a mais é mais
   * barato que um bloco de conteúdo inacessível — e telas reais têm uma
   * tabela, não quatro.
   */
  label: string;
  /** Zebra sutil via token, só no modo tabela — cards já se separam sozinhos. */
  zebra?: boolean;
  /** Cabeçalho fixo. Exige o container rolar em Y, daí o `maxHeight`. */
  stickyHeader?: boolean;
  /** Largura mínima da tabela no desktop. NÃO se aplica ao modo card. */
  minWidth?: string;
  /**
   * Só vale com `stickyHeader`, e só a partir de `sm`: teto de altura do
   * container rolável.
   *
   * O recorte por breakpoint não é detalhe. A razão de existir um teto é
   * dar ao `<thead>` sticky uma caixa em que grudar — e o sticky é `sm:`.
   * Abaixo de 640px o cabeçalho está em `display:none` e as linhas viraram
   * cards: o teto sobrevivia sem nada para sustentar e criava uma prisão de
   * scroll (medido: 200 cards, 26.707px de conteúdo dentro de 286px de
   * janela, sem cabeçalho fixo para compensar). No celular a lista rola com
   * a página, que é o comportamento que o modo card pressupõe.
   */
  maxHeight?: string;
}) {
  return (
    <div
      role="region"
      aria-label={label}
      tabIndex={0}
      className={cn(
        // `bg-surface` não é enfeite: sem fundo próprio a tabela renderiza
        // sobre --bg, e a zebra (derivada de --surface) sai mais clara que a
        // base — listra invertida, medida em 1,01:1. Também alinha a tabela
        // com os cards de KPI e de gráfico, que já são superfície.
        "w-full rounded-lg border border-border bg-surface",
        // O scroll é do CONTAINER, não da página — com 200 linhas e cabeçalho
        // fixo, rolar a página levaria o cabeçalho junto e o critério cai.
        "overflow-x-auto focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring",
        // `sm:` no par inteiro (teto + overflow-y), pelo mesmo motivo do
        // `maxHeight`: sem o teto, `overflow-y:auto` no card não teria o que
        // rolar, mas deixá-lo ligado abre um contexto de scroll inútil.
        stickyHeader && "sm:max-h-[var(--table-max-h)] sm:overflow-y-auto",
        containerClassName,
      )}
      style={
        stickyHeader ? ({ ["--table-max-h" as string]: maxHeight } as React.CSSProperties) : undefined
      }
    >
      <table
        role="table"
        className={cn(
          "w-full border-collapse text-left",
          "sm:min-w-[var(--table-min-w)]",
          zebra &&
            // `:not(:hover):not(:focus-within)` é o que impede a zebra de
            // vencer o hover por especificidade e deixar a linha par sem
            // resposta ao mouse.
            "sm:[&_tbody_tr:nth-child(even):not(:hover):not(:focus-within)]:bg-table-zebra",
          stickyHeader &&
            // Sticky mora aqui e não no <thead> porque o cabeçalho não tem
            // como saber da decisão do container. O `inset` desenha a borda
            // inferior que a do <tr> deixa para trás ao grudar.
            "sm:[&_thead_th]:sticky sm:[&_thead_th]:top-0 sm:[&_thead_th]:z-10 sm:[&_thead_th]:shadow-[inset_0_-1px_0_var(--border)]",
          className,
        )}
        style={{ ["--table-min-w" as string]: minWidth, ...style }}
        {...props}
      />
    </div>
  );
}

export function TableCaption({
  className,
  ...props
}: React.HTMLAttributes<HTMLTableCaptionElement>) {
  return <caption className={cn("sr-only", className)} {...props} />;
}

/* ── Header / Body / Row ──────────────────────────────────────────────── */

export function TableHeader({
  className,
  ...props
}: React.HTMLAttributes<HTMLTableSectionElement>) {
  return (
    <thead
      role="rowgroup"
      // display:none no card: o cabeçalho não tem para onde ir quando a linha
      // vira bloco, e o rótulo de cada célula assume o papel dele.
      className={cn("hidden sm:table-header-group", className)}
      {...props}
    />
  );
}

export function TableBody({
  className,
  ...props
}: React.HTMLAttributes<HTMLTableSectionElement>) {
  return (
    <tbody
      role="rowgroup"
      className={cn("block sm:table-row-group", className)}
      {...props}
    />
  );
}

/**
 * Classe do ACIONADOR que estende o alvo de clique à linha inteira.
 *
 * Vai num `<a>` (linha que navega) ou num `<button>` (linha que abre drawer,
 * seleciona, etc.) dentro da célula principal, com `<TableRow interactive>`.
 * O `::after` transparente cobre a linha sem tirar o elemento do fluxo
 * semântico — a célula continua sendo a âncora.
 *
 * É por isso que NÃO existe um modo "linha é um botão" aqui: `<tr
 * role="button">` quebra `aria-required-children` do `rowgroup` (o axe
 * reprova) e obriga a reimplementar à mão o teclado que o elemento nativo já
 * traz. Com o acionador real, o link responde a Enter e o botão responde a
 * Enter **e** Espaço, de graça e correto.
 */
export const tableRowTrigger =
  "after:absolute after:inset-0 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring rounded-sm";

export function TableRow({
  className,
  interactive = false,
  ...props
}: React.HTMLAttributes<HTMLTableRowElement> & {
  /**
   * Linha que responde a mouse e a foco. Combine com um acionador que carregue
   * `tableRowTrigger` na célula principal — a linha inteira vira alvo sem que
   * o `<tr>` precise virar um botão falso.
   */
  interactive?: boolean;
}) {
  return (
    <tr
      role="row"
      className={cn(
        // Card no mobile, linha no desktop. `relative` sustenta o overlay do
        // acionador nos dois modos.
        "group relative mb-3 block rounded-md border border-border bg-surface p-3 last:mb-0",
        // `sm:bg-transparent` não é cosmético: o fundo que o card precisa é o
        // que apagava a zebra na tabela — `bg-surface` no <tr> pinta por cima
        // dela, e a listra some sem erro nenhum aparecer.
        "sm:mb-0 sm:table-row sm:rounded-none sm:border-0 sm:border-b sm:border-border sm:bg-transparent sm:p-0 sm:last:border-b-0",
        interactive &&
          "transition-colors hover:bg-table-row-hover focus-within:bg-table-row-hover",
        className,
      )}
      {...props}
    />
  );
}

/* ── Head ─────────────────────────────────────────────────────────────── */

/** Direção de ordenação da coluna. `none` = ordenável, mas não é a ativa. */
export type SortDirection = "asc" | "desc" | "none";

const ARIA_SORT: Record<SortDirection, "ascending" | "descending" | "none"> = {
  asc: "ascending",
  desc: "descending",
  none: "none",
};

/**
 * Seta de ordenação. Exportada porque, quando o acionador é um `<a>` do
 * call-site (ordenação por URL, que é o padrão desta base), o ícone precisa
 * ficar DENTRO do link — seta fora do alvo é seta que não se clica.
 */
export function SortIndicator({
  direction = "none",
  className,
}: {
  direction?: SortDirection;
  className?: string;
}) {
  const Icon =
    direction === "asc" ? ChevronUp : direction === "desc" ? ChevronDown : ChevronsUpDown;
  return (
    <Icon
      aria-hidden
      className={cn("size-3.5 shrink-0", direction === "none" && "opacity-50", className)}
      strokeWidth={2}
    />
  );
}

export function TableHead({
  className,
  children,
  numeric = false,
  srOnly = false,
  from,
  sortDirection,
  onSort,
  ...props
}: React.ThHTMLAttributes<HTMLTableCellElement> & {
  /** Coluna numérica: alinha à direita. Por prop, nunca por classe no call-site. */
  numeric?: boolean;
  /** Cabeçalho sem texto visível (coluna de ação/afordância). */
  srOnly?: boolean;
  /**
   * Breakpoint a partir do qual a COLUNA existe. Precisa casar com o `from` das
   * células da mesma coluna: cabeçalho que fica quando o dado sai desalinha a
   * tabela inteira, e é o erro que este par de props existe para evitar.
   */
  from?: TableBreakpoint;
  /**
   * Estado da ordenação. A PRESENÇA desta prop é o que declara a coluna
   * ordenável e emite `aria-sort` — quem ordena continua sendo o call-site.
   */
  sortDirection?: SortDirection;
  /**
   * Ação de ordenar. Com ela, o cabeçalho renderiza um `<button>` de verdade
   * (Enter e Espaço de graça, foco visível, nome/papel corretos).
   *
   * Sem ela, o componente NÃO desenha seta nenhuma: é o modo em que o
   * call-site traz o próprio acionador — tipicamente um `<a>` que troca o
   * `?sort=` da URL, com `<SortIndicator>` dentro. Desenhar a seta aqui nesse
   * caso produziria afordância órfã: parece clicável, não faz nada, e o
   * teclado não tem como ordenar (WCAG 2.1.1/4.1.2).
   */
  onSort?: () => void;
}) {
  const ordenavel = sortDirection !== undefined;

  return (
    <th
      scope="col"
      role="columnheader"
      // Valor fora do domínio (string vinda de URL/API com cast) cai em "none"
      // em vez de sumir com o atributo e deixar a seta prometendo o que não há.
      aria-sort={ordenavel ? (ARIA_SORT[sortDirection] ?? "none") : undefined}
      className={cn(
        // Fundo opaco não é estética: com `stickyHeader` o cabeçalho passa por
        // cima das linhas, e transparente deixaria o texto se sobrepor.
        "bg-surface-2 px-4 py-3 text-overline uppercase text-muted",
        numeric && "text-right",
        from && TH_FROM[from],
        className,
      )}
      {...props}
    >
      {srOnly ? (
        <span className="sr-only">{children}</span>
      ) : onSort ? (
        <button
          type="button"
          onClick={onSort}
          className={cn(
            "-mx-1 inline-flex items-center gap-1 rounded-sm px-1 text-overline uppercase",
            "hover:text-text-2 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring",
            numeric && "flex-row-reverse",
          )}
        >
          {children}
          <SortIndicator direction={sortDirection} />
        </button>
      ) : (
        children
      )}
    </th>
  );
}

/* ── Cell ─────────────────────────────────────────────────────────────── */

/** O que toda célula aceita, independente do papel dela no card. */
type TableCellBaseProps = React.TdHTMLAttributes<HTMLTableCellElement> & {
  /**
   * Rótulo da coluna, exibido SÓ no card do mobile (onde o `<thead>` não
   * existe). Some no desktop; nunca é lido duas vezes.
   */
  label?: string;
  /** Célula numérica: à direita e com `tabular-nums` (dígitos não dançam). */
  numeric?: boolean;
  /** Trunca com reticências no desktop. Passe também `title` com o texto completo. */
  truncate?: boolean;
};

/**
 * Papel no card × visibilidade na tabela, como união: `from` só existe onde faz
 * sentido. Ver o docblock do arquivo — a combinação proibida ("aparece no card,
 * some no meio, volta no xl") é bug de leitura, não densidade.
 */
type TableCellProps = TableCellBaseProps &
  (
    | {
        /**
         * Papel da célula no card do mobile:
         * `primary` = título do card (sem rótulo) · `meta` = par rótulo/valor.
         */
        mobile?: "primary" | "meta";
        from?: never;
      }
    | {
        /** Fora do card — afordância ou coluna secundária que só serve na tabela. */
        mobile: "hidden";
        /** Breakpoint a partir do qual a célula aparece na tabela. Default `sm`. */
        from?: TableBreakpoint;
      }
  );

export function TableCell({
  className,
  children,
  label,
  numeric = false,
  truncate = false,
  mobile = "meta",
  from = "sm",
  ...props
}: TableCellProps) {
  if (mobile === "hidden") {
    return (
      <td
        role="cell"
        className={cn(
          // O `text-small` do breakpoint também aqui: sem ele a célula herdava o
          // 16px do body e ficava 2px maior que as irmãs, na mesma linha.
          TD_FROM[from],
          numeric && TD_FROM_NUMERIC[from],
          className,
        )}
        {...props}
      >
        {children}
      </td>
    );
  }

  return (
    <td
      role="cell"
      className={cn(
        // `break-words` no card: `sm:truncate` resolve o texto com espaços, mas
        // não um token contíguo — e-mail, slug, URL. Medido no card de 375px:
        // 28 caracteres sem espaço nem hífen já estouram o container, 71
        // estouram em 268px. Nenhum dado real chega perto hoje (o maior token
        // da base tem 15), mas o campo aceita 200 sem exigir espaço, e o custo
        // de prevenir é uma classe.
        "flex items-baseline justify-between gap-3 py-1 text-small text-text [&_*]:break-words",
        mobile === "primary" && "pb-2 text-body font-medium",
        "sm:table-cell sm:px-4 sm:py-3 sm:align-middle sm:text-small sm:font-normal",
        numeric && "sm:text-right sm:tabular-nums",
        truncate && "sm:max-w-[18rem] sm:truncate",
        className,
      )}
      {...props}
    >
      {label && mobile !== "primary" ? (
        <span className="shrink-0 text-overline uppercase text-muted sm:hidden">
          {label}
        </span>
      ) : null}
      {/* O wrapper mantém valor e rótulo em lados opostos do card sem afetar o
          desktop, onde ele é um `display:contents` inofensivo. */}
      <span className={cn("min-w-0 sm:contents", numeric && "tabular-nums")}>
        {children}
      </span>
    </td>
  );
}

/* ── Estados ──────────────────────────────────────────────────────────── */

export function TableEmpty({
  colSpan,
  icon: Icon,
  children,
  className,
  ...props
}: React.HTMLAttributes<HTMLTableCellElement> & {
  /** Número de colunas da tabela — vazio que não atravessa a linha inteira parece bug. */
  colSpan: number;
  icon?: React.ComponentType<{ className?: string; strokeWidth?: number; "aria-hidden"?: boolean }>;
}) {
  return (
    <tr role="row" className="block sm:table-row">
      <td
        role="cell"
        colSpan={colSpan}
        className={cn(
          "block px-6 py-12 text-center sm:table-cell",
          className,
        )}
        {...props}
      >
        <span className="flex flex-col items-center justify-center gap-3">
          {Icon ? <Icon aria-hidden className="size-8 text-muted" strokeWidth={1.5} /> : null}
          <span className="text-small font-medium text-text-2">{children}</span>
        </span>
      </td>
    </tr>
  );
}

export function TableSkeleton({
  columns,
  columnsFrom,
  rows = 5,
  label = "Carregando…",
}: {
  /** Mesmo número de colunas da tabela real — skeleton torto anuncia o pulo de layout. */
  columns: number;
  /**
   * O `from` de cada coluna, por índice, quando a tabela real usa densidade por
   * breakpoint. Sem isto o skeleton desenha 7 barras onde a tabela mostra 5, e
   * o pulo de layout aparece justamente na largura em que o corte existe — que
   * é o oposto de "skeleton fiel ao layout final".
   */
  columnsFrom?: ReadonlyArray<TableBreakpoint | undefined>;
  rows?: number;
  label?: string;
}) {
  return (
    <tbody role="rowgroup" aria-busy className="block sm:table-row-group">
      {/* `role` explícito aqui pelo mesmo motivo do resto do arquivo, e com um
          agravante: `sr-only` usa `position:absolute`, que blocifica o <tr> e
          apaga o papel de linha. Sem ele o `rowgroup` fica com um filho que não
          é `row` e o axe reprova `aria-required-children`. O `role="status"`
          vai num <span> DENTRO da célula: posto no <td> ele substituiria o
          papel de célula, trocando um problema por outro. */}
      <tr role="row" className="sr-only">
        <td role="cell" colSpan={columns}>
          <span role="status">{label}</span>
        </td>
      </tr>
      {Array.from({ length: rows }).map((_, rowIndex) => (
        <tr
          key={rowIndex}
          role="row"
          className="mb-3 block rounded-md border border-border p-3 last:mb-0 sm:mb-0 sm:table-row sm:rounded-none sm:border-0 sm:border-b sm:border-border sm:p-0 sm:last:border-b-0"
        >
          {Array.from({ length: columns }).map((__, colIndex) => {
            const from = columnsFrom?.[colIndex];
            return (
              <td
                key={colIndex}
                role="cell"
                className={from ? TD_FROM[from] : "block py-1 sm:table-cell sm:px-4 sm:py-3"}
              >
                <Skeleton className="h-4 w-full max-w-[12rem]" />
              </td>
            );
          })}
        </tr>
      ))}
    </tbody>
  );
}
