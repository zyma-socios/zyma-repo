import Link from "next/link";
import {
  ChevronLeft,
  ChevronRight,
  SlidersHorizontal,
  Sparkles,
  TrendingUp,
  Users,
} from "lucide-react";
import { Button } from "@repo/ui/button";
import { KpiCard, KpiGrid } from "../../_components/kpi-card";
import type { PainelFinanceiro } from "@/lib/actions/finance";
import { RelatorioCard, money } from "./relatorio-card";
import { Movimentacoes } from "./movimentacoes";
import { CapitalDeGiroCard } from "./capital-de-giro";
import { SaldoDialog } from "./saldo-dialog";

/**
 * A aba Financeiro da Zyma (Sprint 9, feature 9.5).
 *
 * ⚠️ Financeiro DA EMPRESA. O financeiro da CLÍNICA existe, é outro, e vive no
 * `apps/web` por tenant e sob RLS. Aqui é quanto a Zyma gastou, quanto entrou e
 * quanto sobrou.
 */

const MES = new Intl.DateTimeFormat("pt-BR", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
/*
 * A formatação de DATA-SEM-HORA mudou de casa: ela vive agora em
 * `lista-de-repasses.tsx`, junto da única lista que a usa. O docblock com a
 * regra (data-sem-hora se formata no fuso em que foi gravada — B132) foi
 * junto, porque regra sem o código que ela governa vira folclore.
 */

/** "ago." — o mês abreviado, para as setas caberem em 375px. */
const MES_CURTO = new Intl.DateTimeFormat("pt-BR", { month: "short", timeZone: "UTC" });

function mesCurto(periodo: string): string {
  const [ano, mes] = periodo.split("-").map(Number) as [number, number];
  return MES_CURTO.format(new Date(Date.UTC(ano, mes - 1, 1)));
}

function nomeDoMes(periodo: string): string {
  const [ano, mes] = periodo.split("-").map(Number) as [number, number];
  return MES.format(new Date(Date.UTC(ano, mes - 1, 1)));
}

/** O mês anterior e o seguinte, para a navegação. */
function vizinhos(periodo: string): { anterior: string; proximo: string } {
  const [ano, mes] = periodo.split("-").map(Number) as [number, number];
  const fmt = (d: Date) =>
    `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
  return {
    anterior: fmt(new Date(Date.UTC(ano, mes - 2, 1))),
    proximo: fmt(new Date(Date.UTC(ano, mes, 1))),
  };
}

export function Painel({
  dados,
  periodoCorrente,
}: {
  dados: PainelFinanceiro;
  /**
   * ⚠️ O MÊS DE HOJE VEM POR PROP, E O COMPONENTE NÃO LÊ O RELÓGIO.
   *
   * A primeira versão do B160 chamava `currentPeriodSaoPaulo()` aqui dentro.
   * Funciona — e torna o componente dependente do tempo REAL: o mesmo teste
   * passa hoje e muda de comportamento no mês que vem, sem ninguém tocar em
   * nada. É a família do B9 (fuso resolvido no lugar errado) e a de qualquer
   * teste que envelhece.
   *
   * A página já conhece o mês corrente — ela o usa para decidir o período
   * padrão. Passá-lo adiante custa uma prop e devolve determinismo.
   */
  periodoCorrente: string;
}) {
  const { periodo, dre, dfc, margemEmPontos, consultasDeIa, lancamentos, repasses, capitalDeGiro } =
    dados;
  const { anterior, proximo } = vizinhos(periodo);
  /*
   * ⚠️ B160 — O FUTURO NÃO É NAVEGÁVEL.
   *
   * O link do mês seguinte era renderizado SEMPRE: dava para chegar a dezembro
   * de 2027 clicando, e a tela mostrava um mês vazio com o estado genérico
   * "Nenhum lançamento neste mês" — que é verdade e não é a informação. Mês no
   * futuro não está vazio: ele ainda não aconteceu, e a frase não carrega isso.
   *
   * O corte é o mês CORRENTE no fuso da clínica, a mesma régua que o resto da
   * tela usa para decidir o que é "agora".
   */
  const noFuturo = proximo > periodoCorrente;

  return (
    <div className="flex flex-col gap-6">
      {/*
        ⚠️ O CAPITAL DE GIRO VEM ANTES DA NAVEGAÇÃO DE MÊS, e a posição é a
        decisão.

        Ele é o único bloco desta página que NÃO pertence ao mês selecionado:
        "quanto tem no banco" é pergunta de hoje, e navegar para julho não faz o
        saldo voltar a julho. Colocado abaixo do seletor, ele seria lido como
        parte do recorte — o mesmo erro de leitura que o `daEnv` do sprint 12
        existe para evitar, por outro caminho.

        Acima do seletor, e com a data da observação em toda leitura derivada,
        ele se anuncia como o que é: o estado atual da empresa, não o retrato do
        mês que está na tela.
      */}
      <CapitalDeGiroCard
        dados={capitalDeGiro}
        acao={<SaldoDialog metaAtual={capitalDeGiro.metaMeses} />}
      />
      {/*
        ⚠️ A NAVEGAÇÃO DE MÊS EM 375px — o achado da conferência do dono.

        A versão anterior era `flex-wrap` com três itens de largura natural:
        "← julho de 2026", "Agosto de 2026" e "setembro de 2026 →". Os nomes
        por extenso somam mais que 343px, então a linha quebrava e o "próximo"
        caía sozinho numa terceira linha, longe do "anterior" — dois controles
        do MESMO gesto separados por um rótulo.

        Agora é uma barra de três posições fixas: seta à esquerda, mês no
        centro, seta à direita. No celular as setas mostram só o mês ABREVIADO
        (jul. / set.), e o nome por extenso volta a partir do `sm`. O alvo
        continua com 44px, e os dois controles ficam nas bordas — que é onde o
        polegar alcança.

        Links, e não estado: a URL É o período, e um mês específico precisa ser
        compartilhável entre os sócios. Isso é o oposto da busca e da paginação
        das movimentações, que são estado local — ver o docblock de
        `movimentacoes.tsx` para a régua entre os dois.
      */}
      <div className="flex items-center justify-between gap-2 sm:justify-start sm:gap-3">
        <nav
          aria-label="Mês do relatório"
          className="flex min-w-0 items-center gap-2 sm:gap-3"
        >
          <LinkDeMes
            href={`/financeiro?periodo=${anterior}`}
            rotulo={`Ir para ${nomeDoMes(anterior)}`}
          >
            <ChevronLeft aria-hidden className="size-4 shrink-0" strokeWidth={1.5} />
            {/*
              ☠️ ESTE `capitalize` ESTÁ CERTO, E OS DE `nomeDoMes` NÃO ESTAVAM.

              `mesCurto` devolve **uma palavra** (`"jul."`), e `capitalize`
              maiusculiza toda palavra — com uma só, ele faz exatamente o que se
              quer. `nomeDoMes` devolve TRÊS (`"julho de 2026"`), e ali o mesmo
              utilitário imprimia **"Julho De 2026"**, com a preposição no meio.

              ⛔ Não "uniformize" os dois. O B419 foi medido no navegador
              (`textContent` × `innerText` × `getComputedStyle`) e trocado por
              `first-letter:uppercase` **só nos quatro spans de `nomeDoMes`**. É
              a régua do `formato.ts` dos custos: *maiúscula é decisão de FRASE,
              não de dado* — e trocar os certos junto é a forma do B309, que
              consertou dois erros criando oito.
            */}
            <span className="capitalize sm:hidden">{mesCurto(anterior)}</span>
            {/*
              ⚠️ B278(a) — `whitespace-nowrap` na JANELA DE 5px QUE A SONDA ACHOU.
              A barra não transborda em 375 (+76,1), 320 (+21,1) nem 640 (+24,7),
              mas no pior nome de mês possível — janeiro, entre "dezembro de 2025"
              e "fevereiro de 2026" — a soma dá 592,1 contra 592,0 disponíveis, e
              o rótulo vizinho quebra em duas linhas DENTRO do link, que as
              absorve por ter `min-h-11`. Viewport 640–644, só em janeiro.
              O custo declarado: o rótulo pode encostar no mês central nessa
              faixa. Encostar é melhor que quebrar — um mês em duas linhas não
              parece rótulo de navegação, parece defeito.
            */}
            <span className="hidden whitespace-nowrap first-letter:uppercase sm:inline">{nomeDoMes(anterior)}</span>
          </LinkDeMes>

          <span className="text-small font-semibold first-letter:uppercase text-text">
            {nomeDoMes(periodo)}
          </span>

          {noFuturo ? (
            /*
              Presente e DESABILITADO, não ausente: some com ele e a barra muda
              de largura conforme o mês, e quem chegou ao mês corrente não
              entende se o controle sumiu ou nunca existiu. `aria-disabled` em
              vez de `hidden` mantém a estrutura estável e diz o motivo.
            */
            <span
              aria-disabled="true"
              className="inline-flex min-h-11 cursor-not-allowed items-center gap-1 rounded-sm px-2 text-small text-muted opacity-50"
              title="O mês seguinte ainda não começou"
            >
              <span className="capitalize sm:hidden">{mesCurto(proximo)}</span>
              <span className="hidden whitespace-nowrap first-letter:uppercase sm:inline">{nomeDoMes(proximo)}</span>
              <ChevronRight aria-hidden className="size-4 shrink-0" strokeWidth={1.5} />
            </span>
          ) : (
            <LinkDeMes
              href={`/financeiro?periodo=${proximo}`}
              rotulo={`Ir para ${nomeDoMes(proximo)}`}
            >
              <span className="capitalize sm:hidden">{mesCurto(proximo)}</span>
              <span className="hidden whitespace-nowrap first-letter:uppercase sm:inline">{nomeDoMes(proximo)}</span>
              <ChevronRight aria-hidden className="size-4 shrink-0" strokeWidth={1.5} />
            </LinkDeMes>
          )}
        </nav>

        {/*
          ⚠️ A ENTRADA PARA OS CUSTOS É INLINE, e não uma linha própria.

          A primeira versão era um link solto ocupando uma faixa inteira da
          página — desperdício de espaço vertical numa tela que o dono já achou
          densa, para um destino que se visita uma vez por trimestre.

          Aqui ela divide a linha com a navegação de mês, e as duas convivem
          porque uma é curta: em 375px o rótulo some e sobra o ícone (com
          `aria-label`, que é o nome acessível que sobrevive ao texto sumir), e
          o alvo continua com 44px.

          E não foi para a faixa de ações do cabeçalho porque aquela já bateu no
          limite de largura uma vez — o título era desenhado por cima do
          primeiro botão entre 640 e 668px, e um quarto controle a reabriria.
        */}
        {/*
          ⚠️ `w-11` NO CELULAR, e não só `h-11`.

          Com o rótulo escondido sobra o ícone, e `size="sm"` dá `px-3`: 12 + 16
          + 12 = **40px de largura** contra 44 de altura. O piso de toque do
          projeto é 44 nos DOIS eixos (B153), e alvo só de ícone é justamente
          onde ele existe para valer — não há texto ao lado para perdoar a mira.
          Medido na sonda: a linha tem 80,1px de folga em 375px, então alargar
          4px não empurra nada.

          `sm:w-auto` devolve a largura ao conteúdo assim que o rótulo volta.
        */}
        {/*
          ⚠️ SPRINT 7 — A SEGUNDA ENTRADA ENTROU AQUI, E O COMENTÁRIO ACIMA DIZ
          QUE ISTO É PERIGOSO. Ele está certo, e por isso a decisão foi MEDIDA
          antes de ser tomada, não deduzida.

          A régua é a do `AC-6.1.5` do sprint 6, que reprovou DUAS vezes por
          exatamente este movimento: um controle novo posto numa fileira que
          parecia ter espaço. Lá o teste de fonte aprovava a geometria errada,
          porque comparava o botão com um slot de ícone que aquele cartão não
          tinha.

          O que foi medido na bancada, a 375px, está no relatório do gate de
          design daquele sprint; a bancada que despeja esta fileira é a
          `ia-bancada.gate.test.tsx` (cenários `faixa-de-acoes*`) — o nome
          `financeiro-faixa-de-acoes.test.tsx` que este comentário citava nunca
          existiu.
          ⛔ Quem acrescentar um TERCEIRO controle aqui mede de novo antes — a
          folga desta fileira não é infinita, e ela já foi gasta duas vezes.

          ☠️ MEDIDO EM 30/08/2026 (gate de design do sprint 5 do ICP, bancada
          `assinaturas-bancada.gate.test.tsx` + folha compilada no navegador):
          o TERCEIRO controle NÃO CABE. A 375px até cabe (três alvos de 44px na
          linha, 8px de folga) — mas a partir de 640px, com os três rótulos
          visíveis, a nav de mês é espremida a 157,6px: o link do mês anterior
          colapsa a LARGURA ZERO e o mês central quebra em três linhas. E a
          folga desta fileira a 640px com DOIS controles é de 24,7px (medição
          do sprint 7) — não existe terceiro controle com menos de 25px. Por
          isso o atalho para `/financeiro/assinaturas` decidido na nota
          `ponto_de_entrada_da_5_2` NÃO foi adicionado: a página se alcança por
          URL e breadcrumb. Se um dia entrar, é com outro desenho (overflow,
          rótulo só em xl…) — decisão de design, não de folga.
        */}
        <div className="ml-auto flex shrink-0 items-center gap-1">
          <Button asChild variant="ghost" size="sm" className="h-11 w-11 sm:h-9 sm:w-auto">
            <Link href="/financeiro/ia" aria-label="Custo de IA">
              <Sparkles aria-hidden className="size-4 shrink-0" strokeWidth={1.5} />
              <span className="hidden sm:inline">Custo de IA</span>
            </Link>
          </Button>
          <Button asChild variant="ghost" size="sm" className="h-11 w-11 sm:h-9 sm:w-auto">
            <Link href="/financeiro/custos" aria-label="Custos variáveis">
              <SlidersHorizontal aria-hidden className="size-4 shrink-0" strokeWidth={1.5} />
              <span className="hidden sm:inline">Custos variáveis</span>
            </Link>
          </Button>
        </div>
      </div>

      {/*
        ⚠️ `KpiCard`/`KpiGrid` DO SPRINT 5, e não uma cópia local.
        
        A primeira versão desta tela tinha um `Indicador` privado que divergia do
        compartilhado em sombra, caixa alta do rótulo, tamanho de ícone e
        semântica — e reimplementava à mão exatamente a prop `semComparacao`. O
        gate de design abriu isso como o achado central: a tela tinha inventado
        um segundo vocabulário visual dentro do desenho que o sprint 5
        estabeleceu justamente para não haver dois.
        
        Card reusado é card que herda conserto. O privado herdaria nada.
      */}
      {/*
        ⚠️ B170 — AS REGIÕES GANHARAM NOME. A ordem de cabeçalhos já estava certa
        e sem salto; o que faltava era a faixa se anunciar como região, enquanto o
        Início envolve a faixa equivalente em `<section aria-label="Indicadores de
        …">`. Sem isso, quem navega por regiões atravessa a página inteira como
        um bloco só — e esta tela tem quatro assuntos distintos.

        O nome carrega o MÊS porque os indicadores são do mês selecionado, e a
        mesma página existe em doze recortes: "Indicadores" sozinho não distingue
        um do outro na lista de regiões.
      */}
      <section aria-label={`Indicadores de ${nomeDoMes(periodo)}`}>
      <KpiGrid columns={3}>
        <KpiCard
          label="Margem"
          icon={TrendingUp}
          /*
           * ⚠️ `null` NÃO VIRA ZERO NEM −100%. Hoje a Zyma tem custo e não tem
           * receita; um número aqui seria inventado, e inventado num painel que
           * decide repasse. `semComparacao` é a prop que o sprint 5 criou
           * exatamente para este caso — dizer POR QUE não há número, em vez de
           * mostrar um traço mudo.
           */
          value={margemEmPontos === null ? "—" : `${margemEmPontos.toFixed(1)}%`}
          valueMuted={margemEmPontos === null}
          semComparacao={
            margemEmPontos === null
              ? "Sem receita no mês — margem não existe, e o prejuízo está no resultado."
              : undefined
          }
          hint={margemEmPontos === null ? undefined : "Sobre a competência (DRE), não sobre o caixa."}
        />
        <KpiCard
          label="Consultas com IA"
          icon={Sparkles}
          value={consultasDeIa.toLocaleString("pt-BR")}
          /*
           * ⚠️ A NOTA É O PONTO DESTE CARD. Consumo é queima de estoque
           * pré-pago: o dinheiro saiu na RECARGA, que já está lançada como
           * custo. Sem esta frase, a leitura natural de um número de consumo ao
           * lado de um relatório de custo é somar os dois — contando a mesma
           * despesa duas vezes (decisão do dono, 13/08).
           */
          hint="Queima do crédito já comprado. NÃO é despesa deste mês — o gasto foi na recarga."
        />
        <KpiCard
          label="Repasses no mês"
          icon={Users}
          value={money(repasses.reduce((t, r) => t + r.amountCents, 0))}
          hint={`${repasses.length} registro(s). A tela registra o que já foi repassado — não calcula.`}
        />
      </KpiGrid>
      </section>

      {/* ⚠️ DFC e DRE são UMA região: a divergência entre os dois é a informação
          (é por isso que eles não viraram abas), e separá-los em duas regiões
          diria o contrário para quem navega por landmark. */}
      <section
        aria-label={`Relatórios de ${nomeDoMes(periodo)}`}
        className="grid gap-4 lg:grid-cols-2"
      >
        <RelatorioCard
          titulo="Caixa (DFC)"
          pergunta="Sobrou dinheiro este mês?"
          explicacao="Conta pela data em que o dinheiro entrou ou saiu. É a pergunta do banco."
          relatorio={dfc}
        />
        <RelatorioCard
          titulo="Resultado (DRE)"
          pergunta="O negócio deu lucro este mês?"
          explicacao="Conta pela data em que o serviço foi consumido. Uma recarga paga em agosto e consumida em setembro pertence a setembro aqui."
          relatorio={dre}
        />
      </section>

      {/*
        ⚠️ LANÇAMENTOS E REPASSES VIRARAM ABAS, com busca e paginação.

        Eram dois cards empilhados: em 375px isso punha os repasses abaixo da
        dobra sempre, e comparar duas coisas do MESMO mês exigia rolar a página
        inteira. Conferência do dono em 14/08/2026.

        Os relatórios acima NÃO viraram abas de propósito: DFC e DRE precisam
        ser lidos juntos, porque a divergência entre eles é a informação. Abas
        servem para conteúdo irmão que raramente se compara lado a lado, e é o
        caso destas duas listas.
      */}
      <section aria-label={`Movimentações de ${nomeDoMes(periodo)}`}>
        <Movimentacoes lancamentos={lancamentos} repasses={repasses} />
      </section>
    </div>
  );
}

function LinkDeMes({
  href,
  rotulo,
  children,
}: {
  href: string;
  /* O nome acessível diz o DESTINO por extenso mesmo quando a tela mostra a
     abreviação — "jul." sozinho não é um nome de link utilizável. */
  rotulo: string;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      aria-label={rotulo}
      /*
       * ⚠️ O ANEL DE FOCO DO PROJETO, não o do navegador (gate de
       * acessibilidade do sprint 9). Estes eram os únicos controles da tela sem
       * `focus-visible:ring-ring` — e o `--ring` foi calibrado para 3,79:1 no
       * claro e 4,01:1 no escuro justamente porque o contorno padrão do
       * navegador não é controlado por token nenhum (WCAG 2.4.7/1.4.11).
       *
       * E `focus-visible:underline` junto do `hover:underline`: sublinhado que
       * só responde ao mouse deixa quem navega por teclado sem o mesmo sinal.
       */
      className="inline-flex min-h-11 min-w-0 items-center gap-1 rounded-sm text-small text-primary underline-offset-4 hover:underline focus-visible:underline focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
    >
      {children}
    </Link>
  );
}
