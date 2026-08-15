import { Skeleton } from "@repo/ui/skeleton";

/**
 * Carregando o financeiro: skeleton, não spinner de tela cheia.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ ESPELHAR A TELA É O TRABALHO INTEIRO — E ELE ESTAVA PELA METADE
 *
 * O docblock antigo prometia que "a estrutura espelha a real, para o layout não
 * pular quando o dado chega", e não espelhava: faltava um CARD inteiro (a tela
 * tem "Lançamentos do mês" E "Repasses registrados"), faltava a faixa de ações
 * do mobile, e as alturas fixas eram curtas — `h-32` para um indicador cuja
 * nota quebra em três linhas em 375px, `h-80` para um relatório com cinco
 * categorias e duas ressalvas.
 *
 * `FinanceiroPage` é `force-dynamic`, então este estado aparece a CADA
 * navegação de mês — que é o gesto principal da tela. O salto não era do
 * primeiro carregamento: era de todo clique. Esqueleto que erra a altura é pior
 * que esqueleto nenhum, porque promete estabilidade e entrega o contrário.
 *
 * ⚠️ `min-h-*` NUM `<div>` VAZIO É IDÊNTICO A `h-*` — e o conserto anterior
 * trocou uma coisa pela outra achando que resolvia. Sem filho, não há o que
 * esticar: `min-height` VIRA a altura. A troca não mudou um pixel, e o gate
 * mediu a diferença que continuava lá (−24,5 / −73,4 / −67,6 px).
 *
 * Como não há como "deixar crescer" numa caixa vazia, a única saída honesta é
 * medir a tela real e usar o número. Os valores abaixo vêm da sonda do gate,
 * não de estimativa.
 *
 * ⚠️ Os DOIS relatórios ficam aqui, ao contrário do que `/planos` fez com a
 * seção de cupons. A diferença é a fonte: lá o bloco de fora lê o STRIPE, uma
 * rede externa lenta que pode estar fora, e prender a página nela seria trocar
 * uma tela útil por uma tela travada. Aqui as duas montagens saem da MESMA
 * leitura do nosso banco — separá-las em `Suspense` daria dois esqueletos para
 * um único tempo de espera.
 */
export default function FinanceiroLoading() {
  return (
    <div className="flex flex-col gap-6" aria-busy>
      {/*
        `aria-live="polite"` JUNTO do `role="status"`, e o texto já nasce
        dentro: região viva anuncia MUDANÇA de conteúdo, e conteúdo presente na
        montagem costuma passar em silêncio.
      */}
      <span className="sr-only" role="status" aria-live="polite">
        Carregando o financeiro…
      </span>

      {/* Cabeçalho: título, descrição e — no mobile — a faixa de ações, que é
          uma linha inteira e não existia neste esqueleto. */}
      <div className="flex flex-col gap-3">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-4 w-80 max-w-full" />
        <div className="grid w-full grid-cols-2 gap-2 sm:hidden">
          <Skeleton className="h-11" />
          <Skeleton className="h-11" />
          <Skeleton className="col-span-2 h-11" />
        </div>
      </div>

      {/*
        ⚠️ O CAPITAL DE GIRO É O PRIMEIRO BLOCO DO PAINEL DESDE O SPRINT 13, e
        este esqueleto não o desenhava — 481,9px ausentes a 375px, medidos pelo
        gate. Com a página em `force-dynamic`, o salto acontecia a CADA clique
        de mês, que é o gesto principal da tela.

        A altura vem da medição do gate, não de chute: 481,9px a 375px (as três
        leituras empilhadas) e 244,3px do `sm` para cima (elas em linha).

        ⚠️ E É A TERCEIRA VEZ QUE ESTE ARQUIVO MENTE PELA MESMA CAUSA — B154,
        B203, e agora. O mecanismo é o desenho: esqueleto feito de retângulos de
        altura ADIVINHADA fica errado sempre que alguém mexe no painel, e quem
        mexe não tem motivo para lembrar dele. Números medidos consertam ESTA
        vez; o que fecharia a classe é o esqueleto derivar dos componentes reais
        em vez de imitá-los. Está registrado como dívida no achado.
      */}
      <Skeleton className="h-[30.125rem] rounded-lg sm:h-[15.25rem]" />

      {/* Navegação de mês — `h-11` nas setas, que é o alvo de toque real. */}
      <div className="flex items-center justify-between gap-2 sm:justify-start sm:gap-3">
        <Skeleton className="h-11 w-24 sm:w-36" />
        <Skeleton className="h-5 w-28" />
        <Skeleton className="h-11 w-24 sm:w-36" />
      </div>

      {/* Indicadores: a nota quebra em 3 linhas de 12px em 375px. */}
      <div className="grid gap-4 sm:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-44 rounded-lg" />
        ))}
      </div>

      {/* Relatórios: cinco categorias e até duas ressalvas. */}
      <div className="grid gap-4 lg:grid-cols-2">
        {[0, 1].map((i) => (
          <Skeleton key={i} className="h-[26rem] rounded-lg" />
        ))}
      </div>

      {/*
        ⚠️ UM card, não dois. Lançamentos e repasses viraram ABAS dentro de um
        card só, e este esqueleto continuava desenhando dois — passou a
        descrever uma tela que não existe mais, que é o defeito que ele existe
        para não cometer.
      */}
      <Skeleton className="h-[30rem] rounded-lg" />
    </div>
  );
}
