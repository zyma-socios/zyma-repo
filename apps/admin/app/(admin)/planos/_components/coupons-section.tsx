import { Suspense } from "react";
import {
  CircleAlert,
  ExternalLink,
  SearchX,
  ShieldAlert,
  TicketPercent,
} from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@repo/ui/alert";
import { Badge } from "@repo/ui/badge";
import { Button } from "@repo/ui/button";
import { Skeleton } from "@repo/ui/skeleton";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@repo/ui/table";
import type { AdminCouponRow, StripeKeyMode } from "@repo/contracts";
import { listCoupons, listOrphanCoupons } from "@/lib/actions/coupons";
import { RetryButton } from "./retry-button";
import { CouponDeactivate } from "./coupon-deactivate";
import { CouponEditor } from "./coupon-editor";
import { CouponFilters } from "./coupon-filters";
import { CouponModeBadge } from "./coupon-mode-badge";
import { CouponsPagination } from "./coupons-pagination";
import {
  COUPON_ESTADO_LABEL,
  COUPON_VALIDADE_LABEL,
  cursorEmVigor,
  type CouponsListState,
} from "./coupons-list-url";
import {
  COUPON_ERROR_TITLE,
  cupomEsgotado,
  cupomExpirado,
  formatarCentavosDoCupom,
  formatarDataDoCupom,
} from "./coupons-format";

/**
 * A seção de CUPONS dentro de `/planos` (Sprint 4, Feature 4.2).
 *
 * ─────────────────────────────────────────────────────────────────────────
 * POR QUE ELA TEM `<Suspense>` PRÓPRIA, E NÃO ENTRA NO `loading.tsx` DA ROTA
 *
 * O `planos/loading.tsx` cobre o cabeçalho e os três cards de plano, e PARA aí —
 * ele diz isso no próprio doc-comment. A razão é o caso alternativo da SPEC: "se
 * a API do Stripe estiver fora, erro claro na seção, e o resto da página de
 * planos continua funcionando".
 *
 * `getPlanCatalog()` lê o nosso banco. Esta seção lê o STRIPE — rede externa,
 * medida em segundos, que pode estar fora. Se as duas leituras estivessem no
 * mesmo `await`, a página inteira ficaria refém da latência (e da
 * disponibilidade) do Stripe: um timeout lá derrubaria a edição de preço, que
 * não tem nada a ver com cupom. Com a fronteira própria, o catálogo de planos
 * chega quando o banco responde e a seção chega depois — ou chega como erro, e
 * só ela.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * NENHUM `Date.now()` DENTRO DAS LINHAS
 *
 * "Expirado" compara contra o relógio. Chamar `Date.now()` por linha daria a
 * duas linhas do MESMO render relógios diferentes e deixaria o filtro de
 * validade impossível de testar sem esperar o tempo passar. `agora` é congelado
 * uma vez aqui e desce como parâmetro — mesma disciplina de `support-table.tsx`.
 */

/* ── Recorte e ordenação: sobre a PÁGINA, e a tela diz isso ───────────────── */

/**
 * Aplica o filtro da URL às linhas da página corrente.
 *
 * ⚠️ O recorte é sobre as linhas que o cursor trouxe (`COUPON_PAGE_SIZE`, hoje
 * 20), NÃO sobre a conta inteira. `promotionCodes.list` do Stripe não filtra por estado
 * nem por validade, e varrer a conta a cada troca de seletor é exatamente o que
 * a reconciliação faz — com teto de 25 páginas e rate limit próprio, porque é
 * caro e disputa cota com o checkout dos clientes.
 *
 * A consequência é dita na tela (ver `NotaDeRecorte`). Silenciá-la faria "1
 * cupom ativo" parecer o total da conta, que é a mesma classe de mentira que
 * `varreduraCompleta: false` existe para não contar na reconciliação.
 */
function filtrar(
  rows: AdminCouponRow[],
  state: CouponsListState,
  agora: Date,
): AdminCouponRow[] {
  return rows.filter((row) => {
    if (state.estado === "ativos" && !row.ativo) return false;
    if (state.estado === "inativos" && row.ativo) return false;

    if (state.validade === "sem-prazo") return row.validoAte === null;
    if (state.validade === "vigentes") {
      return row.validoAte !== null && !cupomExpirado(row, agora);
    }
    if (state.validade === "expirados") {
      return row.validoAte !== null && cupomExpirado(row, agora);
    }
    return true;
  });
}

/** Ordena a página. `recentes` NÃO reordena: já é a ordem que o Stripe devolve. */
function ordenar(rows: AdminCouponRow[], state: CouponsListState): AdminCouponRow[] {
  const copia = [...rows];
  switch (state.ord) {
    case "codigo":
      return copia.sort((a, b) => a.promotionCode.localeCompare(b.promotionCode, "pt-BR"));
    case "resgates":
      return copia.sort((a, b) => b.resgates - a.resgates);
    case "validade":
      // Sem prazo vai para o FIM: "vence antes" é uma pergunta sobre quem vence,
      // e um cupom que nunca vence não compete por essa posição. Ordená-lo como
      // infinito (e não como zero) é o que mantém o topo da lista útil.
      return copia.sort((a, b) => {
        if (a.validoAte === null && b.validoAte === null) return 0;
        if (a.validoAte === null) return 1;
        if (b.validoAte === null) return -1;
        return new Date(a.validoAte).getTime() - new Date(b.validoAte).getTime();
      });
    default:
      return copia;
  }
}

/* ── A seção ──────────────────────────────────────────────────────────────── */

export async function CouponsSection({ state }: { state: CouponsListState }) {
  const resultado = await listCoupons({ cursor: cursorEmVigor(state) });
  const agora = new Date();

  if (!resultado.ok) {
    return (
      <SecaoDeCupons cabecalho={<CabecalhoSemDado />}>
        <Alert variant="destructive">
          <CircleAlert aria-hidden />
          <AlertTitle>{COUPON_ERROR_TITLE[resultado.code]}</AlertTitle>
          <AlertDescription>
            {resultado.error}
            {/*
              A frase que fecha o caso alternativo: o resto da página de planos
              está vivo. Sem ela, a pessoa vê um banner vermelho no pé da tela e
              não sabe se pode confiar no preço que está acima dele.
            */}
            <span className="mt-2 block text-text-2">
              Isto afeta só a lista de cupons — o catálogo de planos acima
              continua válido, porque vem do nosso banco e não do Stripe.
            </span>
          </AlertDescription>
          <div className="mt-3">
            <RetryButton />
          </div>
        </Alert>
      </SecaoDeCupons>
    );
  }

  const { modo, rows, hasMore, nextCursor } = resultado.data;
  const visiveis = ordenar(filtrar(rows, state, agora), state);
  const temRecorte = state.estado !== "todos" || state.validade !== "todas";

  return (
    <SecaoDeCupons cabecalho={<Cabecalho modo={modo} />}>
      <div className="flex flex-col gap-4 sm:flex-row sm:flex-wrap sm:items-end">
        <CouponFilters />
      </div>

      {rows.length === 0 && state.trilha.length === 0 ? (
        <VazioDeVerdade />
      ) : visiveis.length === 0 ? (
        <VazioPorRecorte state={state} totalNaPagina={rows.length} />
      ) : (
        <>
          <NotaDeRecorte
            temRecorte={temRecorte}
            visiveis={visiveis.length}
            totalNaPagina={rows.length}
            hasMore={hasMore}
          />
          <CouponsTable rows={visiveis} agora={agora} />
        </>
      )}

      <CouponsPagination
        state={state}
        hasMore={hasMore}
        nextCursor={nextCursor}
        mostrando={visiveis.length}
      />

      {/*
        A reconciliação fica ANINHADA (e não lado a lado com a lista) por duas
        razões. A primeira é o link de investigação, que precisa saber o `modo`
        para apontar para o dashboard certo — e `modo` chega junto da lista, de
        propósito (ver `listCoupons`). A segunda é cota: a varredura percorre até
        25 páginas do Stripe e disputa rate limit com o CHECKOUT dos clientes;
        dispará-la em paralelo com a listagem dobraria a rajada por visita.

        `fallback={null}`: na esmagadora maioria das visitas este bloco não
        existe (não há órfão). Um skeleton que aparece e some para dar lugar a
        nada é pulo de layout anunciando ausência.
      */}
      <Suspense fallback={null}>
        <OrphanCoupons modo={modo} />
      </Suspense>
    </SecaoDeCupons>
  );
}

/** Casca comum: mesma moldura no sucesso, no vazio e no erro. */
function SecaoDeCupons({
  cabecalho,
  children,
}: {
  cabecalho: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section aria-labelledby="cupons-titulo" className="flex flex-col gap-4">
      {cabecalho}
      {children}
    </section>
  );
}

function Cabecalho({ modo }: { modo: StripeKeyMode }) {
  return (
    <header className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <h2 id="cupons-titulo" className="flex items-center gap-2 text-h3 text-text">
          <TicketPercent aria-hidden className="size-5 text-muted" strokeWidth={1.5} />
          Cupons
        </h2>
        <CouponModeBadge modo={modo} />
      </div>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="max-w-2xl text-small text-muted">
          Cupons de desconto do Stripe. Não há cópia no nosso banco: o Stripe é a
          única fonte da verdade, e o que é criado aqui passa a valer no checkout
          na hora.
        </p>
        <CouponEditor modo={modo} />
      </div>
    </header>
  );
}

/**
 * Cabeçalho do ramo de ERRO: sem selo de modo e SEM o botão de criar.
 *
 * Não é economia de pixel. O selo do modo vem de `listCoupons`, que acabou de
 * falhar — então não sabemos se a chave é de teste ou real. Oferecer "Novo
 * cupom" nesse estado é oferecer a operação mais cara do painel exatamente
 * quando a única salvaguarda contra o erro caro está indisponível.
 */
function CabecalhoSemDado() {
  return (
    <header className="flex flex-col gap-1">
      <h2 id="cupons-titulo" className="flex items-center gap-2 text-h3 text-text">
        <TicketPercent aria-hidden className="size-5 text-muted" strokeWidth={1.5} />
        Cupons
      </h2>
      <p className="text-small text-muted">
        Cupons de desconto do Stripe.
      </p>
    </header>
  );
}

/* ── Estados vazios: são DOIS, e confundi-los muda o que a pessoa faz ─────── */

/**
 * Não há cupom nenhum na conta.
 *
 * Este texto é o PROPÓSITO do estado vazio, não enfeite. O FUNDADOR não nasce
 * deste formulário: ele nasce de `scripts/stripe-setup.mjs`, que aplica duas
 * travas que a API do Stripe NÃO deixa alterar depois de o cupom existir —
 * `max_redemptions` e `first_time_transaction` (B42). Um "Nenhum cupom" seco
 * levaria a pessoa a criar um FUNDADOR por aqui, com o mesmo nome, sem as
 * travas, e a diferença só apareceria quando alguém que já é cliente resgatasse
 * o desconto de fundador.
 */
function VazioDeVerdade() {
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-border px-6 py-12 text-center">
      <TicketPercent aria-hidden className="size-8 text-muted" strokeWidth={1.5} />
      <p className="text-small font-medium text-text-2">
        Nenhum cupom nesta conta do Stripe.
      </p>
      {/*
        As duas frases que PRECISAM ser lidas ficam visíveis; o detalhe técnico
        vai para o `<details>`.

        A régua: sem "o FUNDADOR nasce do script" e "com travas que não se muda
        depois", alguém cria um FUNDADOR duplicado por este formulário — que é o
        acidente inteiro que este estado vazio existe para evitar. Já os NOMES
        das travas são vocabulário de API: quem precisa deles vai abrir; quem não
        precisa não deveria enfrentar nove linhas de texto num celular para
        chegar ao botão.
      */}
      <div className="flex max-w-xl flex-col gap-3 text-small text-muted">
        <p>
          Se o que falta é o{" "}
          <strong className="font-semibold text-text-2">FUNDADOR</strong>, ele não
          se cria por aqui — quem o cria é o script{" "}
          <code className="rounded-sm bg-surface-2 px-1 py-0.5 font-mono text-xs text-text-2">
            scripts/stripe-setup.mjs
          </code>
          , e ele aplica travas que o Stripe{" "}
          <strong className="font-semibold text-text-2">não deixa mudar</strong>{" "}
          depois que o cupom existe.
        </p>

        <details className="text-left">
          <summary className="cursor-pointer rounded-sm py-1 font-medium text-text-2 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring">
            Quais travas, e por que isso importa
          </summary>
          <p className="mt-2">
            São duas: o teto de resgates (<code className="font-mono text-xs">max_redemptions</code>)
            e a restrição de primeira compra (
            <code className="font-mono text-xs">first_time_transaction</code>).
            Um FUNDADOR criado por este formulário sairia com o mesmo nome e SEM
            as duas — resgatável por quem já é cliente, e sem limite de quantos.
          </p>
        </details>

        <p>Para promoções novas, o botão “Novo cupom” acima é o caminho certo.</p>
      </div>
    </div>
  );
}

/** A página tem cupons; o filtro escondeu todos. Outro problema, outra saída. */
function VazioPorRecorte({
  state,
  totalNaPagina,
}: {
  state: CouponsListState;
  totalNaPagina: number;
}) {
  const detalhe = [
    state.estado !== "todos" ? `“${COUPON_ESTADO_LABEL[state.estado]}”` : null,
    state.validade !== "todas" ? `“${COUPON_VALIDADE_LABEL[state.validade]}”` : null,
  ]
    .filter(Boolean)
    .join(" e ");

  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-border px-6 py-12 text-center">
      <SearchX aria-hidden className="size-8 text-muted" strokeWidth={1.5} />
      <p className="text-small font-medium text-text-2">
        {detalhe
          ? `Nenhum dos ${totalNaPagina} cupons desta página casa com ${detalhe}.`
          : "Esta página não tem cupons."}
      </p>
      <p className="max-w-md text-small text-muted">
        O filtro vale só para a página carregada — use “Próxima” para procurar
        nas seguintes, ou volte o filtro para “Todos os estados”.
      </p>
    </div>
  );
}

/**
 * A nota que impede a leitura errada do número na tela.
 *
 * Só aparece quando pode enganar: com filtro ativo, ou quando há mais páginas.
 * Uma nota permanente vira parte do cenário e deixa de ser lida.
 */
function NotaDeRecorte({
  temRecorte,
  visiveis,
  totalNaPagina,
  hasMore,
}: {
  temRecorte: boolean;
  visiveis: number;
  totalNaPagina: number;
  hasMore: boolean;
}) {
  if (!temRecorte && !hasMore) return null;

  return (
    <p className="text-xs text-muted">
      {temRecorte
        ? `Mostrando ${visiveis} de ${totalNaPagina} cupons desta página. `
        : null}
      O Stripe pagina por cursor: filtro e ordenação valem para a página
      carregada, não para a conta inteira.
    </p>
  );
}

/* ── A tabela ─────────────────────────────────────────────────────────────── */

export function CouponsTable({ rows, agora }: { rows: AdminCouponRow[]; agora: Date }) {
  return (
    <Table label="Lista de cupons de desconto" zebra minWidth="52rem">
      <TableCaption>
        Cupons de desconto da conta do Stripe, com código, desconto, duração,
        quantas vezes já foi resgatado, até quando vale e se ainda aceita novos
        usos. Filtro e ordenação valem para a página carregada. A ação de cada
        linha impede novos usos do cupom — quem já resgatou mantém o desconto.
      </TableCaption>
      <TableHeader>
        <TableRow>
          <TableHead>Código</TableHead>
          <TableHead>Desconto</TableHead>
          <TableHead>Duração</TableHead>
          <TableHead numeric>Resgates / limite</TableHead>
          <TableHead>Validade</TableHead>
          <TableHead>Estado</TableHead>
          <TableHead srOnly>Ações</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => {
          const expirado = cupomExpirado(row, agora);
          const esgotado = cupomEsgotado(row);
          return (
            <TableRow key={row.promotionCodeId}>
              {/*
                ⚠️ SEM `title` com o `resumoDoCupom` aqui, e a ausência é
                deliberada — vale registrar porque o docblock de `resumoDoCupom`
                (em `@repo/contracts/coupon`) diz que a frase aparece "na
                confirmação da criação E na linha da tabela".

                Ela aparece nas DUAS confirmações (criar e desativar), que é onde
                ela decide alguma coisa. Na linha, `title` seria conteúdo
                acessível só por hover: inalcançável por teclado e por toque, e
                lido como descrição da célula em parte das combinações
                navegador/leitor — ou seja, cada cupom narrado duas vezes. As
                seis colunas já carregam a mesma informação, separada e
                consultável. Prosa redundante aqui seria ruído para todo mundo.
              */}
              <TableCell mobile="primary">
                <span className="flex flex-wrap items-center gap-2">
                  <span className="font-mono font-medium text-text">
                    {row.promotionCode}
                  </span>
                  {row.origem === "externo" && (
                    // Não é decoração: `externo` é o que NÃO nasceu no painel —
                    // o FUNDADOR do script e o que for criado direto no
                    // dashboard do Stripe. É também o recorte que a
                    // reconciliação ignora, porque só de `admin` se espera linha
                    // de auditoria.
                    // `text-overline` (12px) e não um `text-[10px]` avulso: no
                    // card do mobile este selo é a ÚNICA marca que distingue um
                    // cupom do script de um criado no painel, e ele rima com os
                    // rótulos das células, que já usam o mesmo token.
                    <Badge variant="neutral" className="text-overline uppercase">
                      criado fora do painel
                    </Badge>
                  )}
                </span>
              </TableCell>

              <TableCell label="Desconto">
                <span className="font-medium text-text">
                  {row.desconto.tipo === "percentual"
                    ? `${row.desconto.percentOff}%`
                    : formatarCentavosDoCupom(row.desconto.amountOffCents)}
                </span>
              </TableCell>

              <TableCell label="Duração">
                {row.duracao.tipo === "repeating"
                  ? row.duracao.meses === 1
                    ? "Por 1 mês"
                    : `Por ${row.duracao.meses} meses`
                  : row.duracao.tipo === "once"
                    ? "Só na 1ª cobrança"
                    : "Em todas as cobranças"}
              </TableCell>

              <TableCell numeric label="Resgates / limite">
                <span className={esgotado ? "font-medium text-text" : undefined}>
                  {row.resgates}
                  {row.maxResgates === null ? (
                    <span className="text-muted"> / sem limite</span>
                  ) : (
                    <> / {row.maxResgates}</>
                  )}
                </span>
                {esgotado && (
                  // Em TEXTO, não só em cor: o teto atingido é a razão silenciosa
                  // de um cupom "ativo" parar de funcionar, e é a primeira
                  // pergunta de quem vem investigar "o cliente diz que não pega".
                  <span className="ml-1 text-xs text-warning-strong">(esgotado)</span>
                )}
              </TableCell>

              <TableCell label="Validade">
                {row.validoAte === null ? (
                  <span className="text-muted">Sem prazo</span>
                ) : expirado ? (
                  <span className="text-warning-strong">
                    Venceu em {formatarDataDoCupom(row.validoAte)}
                  </span>
                ) : (
                  formatarDataDoCupom(row.validoAte)
                )}
              </TableCell>

              <TableCell label="Estado">
                {row.ativo ? (
                  <Badge variant="success">Ativo</Badge>
                ) : (
                  <Badge variant="neutral">Desativado</Badge>
                )}
              </TableCell>

              <TableCell label="Ações" className="sm:w-32 sm:text-right">
                {row.ativo ? (
                  <CouponDeactivate cupom={row} />
                ) : (
                  // Um cupom desativado não volta: reativar não existe na action
                  // (e não deveria — o código pode ter sido reaproveitado). Um
                  // botão desabilitado aqui seria afordância órfã.
                  <span className="text-xs text-muted">—</span>
                )}
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}

/* ── Reconciliação de órfãos (mitigação obrigatória de D51) ───────────────── */

/**
 * O bloco de órfãos. Renderiza `null` quando não há o que dizer — e "nada a
 * dizer" tem uma definição precisa.
 *
 * Órfão = cupom criado POR ESTE PAINEL cujo registro de auditoria não existe. Na
 * prática: um desconto ativo que ninguém sabe que existe. Ele nasce do passo 5
 * de `createCoupon` — o Stripe confirmou, a gravação da trilha falhou, e não há
 * cópia local para consultar depois (D51).
 *
 * ⚠️ `varreduraCompleta: false` MUDA O SIGNIFICADO DE UMA LISTA VAZIA. A
 * varredura tem teto de 25 páginas; quando ela bate no teto, "zero órfãos" quer
 * dizer "zero entre os que examinei", não "não há". A tela precisa dizer isso —
 * é a única mentira que uma tela de reconciliação não pode contar, e por isso o
 * bloco APARECE mesmo sem órfão nenhum quando a varredura ficou incompleta.
 *
 * ⚠️ ISTO LISTA, NÃO CORRIGE. Reconciliação automática é DIV5, fora do escopo
 * por decisão: apagar sozinho um cupom que "parece" órfão é destruir cobrança
 * com base em heurística. A ação oferecida é investigar — abrir o cupom no
 * dashboard do Stripe, onde dá para ver quem resgatou e decidir com o dado na
 * frente.
 */
export async function OrphanCoupons({ modo }: { modo: StripeKeyMode }) {
  const resultado = await listOrphanCoupons();

  if (!resultado.ok) {
    // Falha aqui NÃO derruba a lista de cupons: é um bloco a mais, com um aviso
    // seu. Silenciar seria pior que a lista vazia — a tela ficaria idêntica ao
    // caso "está tudo em ordem", que é a conclusão oposta.
    return (
      <Alert variant="default" className="border-warning/40">
        <ShieldAlert aria-hidden className="text-warning-strong" />
        <AlertTitle>Não foi possível conferir os cupons órfãos</AlertTitle>
        <AlertDescription>
          {resultado.error} Enquanto isso, esta tela não consegue afirmar que não
          há desconto ativo sem registro.
        </AlertDescription>
      </Alert>
    );
  }

  const { orfaos, varreduraCompleta } = resultado.data;
  if (orfaos.length === 0 && varreduraCompleta) return null;

  return (
    <section
      aria-labelledby="cupons-orfaos-titulo"
      // `bg-danger/10`, o mesmo do `Alert` destrutivo do DS: a 5% o bloco fica
      // quase indistinguível do fundo no tema claro, e este é o bloco que avisa
      // sobre desconto ativo sem trilha.
      className="flex flex-col gap-3 rounded-lg border border-danger/40 bg-danger/10 p-4"
    >
      <h3
        id="cupons-orfaos-titulo"
        className="flex items-center gap-2 text-label uppercase text-danger"
      >
        <ShieldAlert aria-hidden className="size-4" strokeWidth={2} />
        Cupons sem registro de auditoria
      </h3>

      <p className="max-w-2xl text-small text-text-2">
        Um cupom órfão é um cupom criado por este painel cujo registro de
        auditoria não foi gravado — ou seja, um desconto ativo que ninguém sabe
        que existe. Não existe correção automática: confira cada um no Stripe e
        decida se ele deve continuar de pé.
      </p>

      {!varreduraCompleta && (
        <p className="rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-small text-warning-strong">
          A varredura parou no teto de páginas do Stripe. Isto significa que
          existem cupons que NÃO foram examinados — “
          {orfaos.length === 0 ? "nenhum órfão" : `${orfaos.length} órfãos`}”
          aqui quer dizer “entre os que deu para olhar”, não “no total”.
        </p>
      )}

      {orfaos.length > 0 && (
        <ul className="flex flex-col gap-2">
          {orfaos.map((orfao) => (
            <li
              key={orfao.couponId}
              className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border bg-surface px-3 py-2"
            >
              <div className="flex min-w-0 flex-col gap-0.5">
                <span className="font-mono text-small font-medium text-text">
                  {orfao.promotionCode}
                </span>
                <span className="text-xs text-muted">
                  {/* `break-all`: um id do Stripe é um token contíguo de ~28
                      caracteres sem espaço nem hífen — a única classe de texto
                      que estoura o card a 375px (medido no `TableCell`). */}
                  <span className="break-all font-mono">{orfao.couponId}</span>
                  {orfao.criadoEm
                    ? ` · carimbado em ${formatarDataDoCupom(orfao.criadoEm)}`
                    : " · sem carimbo de origem"}
                </span>
              </div>
              {/* `asChild` em vez de âncora estilizada à mão: desenhar uma
                  variante de botão que o DS não tem é como o painel ganha um
                  quinto jeito de fazer o mesmo alvo. */}
              <Button asChild variant="secondary" size="lg">
                <a
                  href={urlDoCupomNoStripe(orfao.couponId, modo)}
                  target="_blank"
                  rel="noreferrer noopener"
                >
                  Investigar no Stripe
                  <ExternalLink aria-hidden className="size-4" strokeWidth={1.5} />
                  <span className="sr-only">
                    — cupom {orfao.promotionCode}, abre em nova aba
                  </span>
                </a>
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/**
 * Endereço do cupom no dashboard do Stripe.
 *
 * O segmento `/test` não é opcional: o dashboard mantém dois espaços separados,
 * e o mesmo id não existe nos dois. Sem ele, quem estiver com chave de teste
 * cairia num 404 do Stripe e concluiria que o órfão não existe — a conclusão
 * exatamente oposta à que este bloco veio dar.
 */
function urlDoCupomNoStripe(couponId: string, modo: StripeKeyMode): string {
  const prefixo = modo === "test" ? "test/" : "";
  return `https://dashboard.stripe.com/${prefixo}coupons/${encodeURIComponent(couponId)}`;
}

/* ── Skeleton próprio da seção (o fallback do `<Suspense>` da página) ─────── */

/**
 * O esqueleto da seção — e ele mora AQUI, não no `planos/loading.tsx`.
 *
 * O `loading.tsx` da rota é o estado de "a página inteira está carregando", e a
 * página inteira NÃO espera o Stripe (ver o docblock de `CouponsSection`). Este
 * é o estado de "os planos já chegaram, os cupons ainda não" — que é o desfecho
 * normal, porque o banco responde em centenas de milissegundos e a rede externa
 * não.
 *
 * A estrutura espelha a real (cabeçalho com selo, três seletores e as linhas da
 * tabela) para o layout não pular quando o dado chega.
 */
export function CouponsSectionSkeleton() {
  return (
    <section aria-labelledby="cupons-titulo" className="flex flex-col gap-4" aria-busy>
      <span className="sr-only" role="status">
        Carregando cupons do Stripe…
      </span>

      <header className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h2 id="cupons-titulo" className="flex items-center gap-2 text-h3 text-text">
            <TicketPercent aria-hidden className="size-5 text-muted" strokeWidth={1.5} />
            Cupons
          </h2>
          {/* O selo de modo é skeleton, nunca um palpite: desenhar "modo de
              teste" antes de saber seria a única coisa desta tela que não pode
              estar errada nem por um instante. `h-12` no celular porque o selo
              real quebra em DUAS linhas a 375px — um `h-7` aqui prometeria uma
              altura que o dado não cumpre. */}
          <Skeleton className="h-12 w-72 max-w-full rounded-md sm:h-7" />
        </div>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          {/* A descrição real tem ~170 caracteres: uma linha no desktop, QUATRO
              a 375px. Uma barra só faria a seção pular ~68px quando o dado
              chegasse — o pulo que este arquivo existe para não ter. */}
          <div className="flex w-full flex-col gap-1.5 sm:w-auto">
            <Skeleton className="h-4 w-full sm:w-[28rem]" />
            <Skeleton className="h-4 w-full sm:hidden" />
            <Skeleton className="h-4 w-full sm:hidden" />
            <Skeleton className="h-4 w-2/3 sm:hidden" />
          </div>
          <Skeleton className="h-10 w-full shrink-0 sm:w-32" />
        </div>
      </header>

      {/* Cada seletor tem RÓTULO acima (21px + 6px de gap) além do gatilho de
          44px. Sem as barras de rótulo, os filtros mediam 44px no esqueleto e
          71px no real — 81px de pulo somando os três. */}
      <div className="flex flex-col gap-4 sm:flex-row sm:flex-wrap sm:items-end">
        {/* Classes INTEIRAS no array, nunca `sm:w-${n}`: o Tailwind varre o
            código como texto e não gera classe montada em runtime. */}
        {["sm:w-48", "sm:w-48", "sm:w-60"].map((largura, i) => (
          <div key={i} className="flex flex-col gap-1.5">
            <Skeleton className="h-4 w-20" />
            <Skeleton className={`h-11 w-full ${largura}`} />
          </div>
        ))}
      </div>

      <div className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-3 sm:p-0">
        {Array.from({ length: 4 }).map((_, i) => (
          <div
            key={i}
            className="flex flex-col gap-2 rounded-md border border-border p-3 sm:flex-row sm:items-center sm:justify-between sm:rounded-none sm:border-0 sm:border-b sm:border-border sm:px-4 sm:py-3 sm:last:border-b-0"
          >
            <Skeleton className="h-4 w-40 max-w-full" />
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-4 w-32" />
            <Skeleton className="h-4 w-20" />
            <Skeleton className="h-5 w-16 rounded-full" />
          </div>
        ))}
      </div>
    </section>
  );
}
