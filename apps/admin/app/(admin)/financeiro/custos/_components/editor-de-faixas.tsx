"use client";

import { useId, useRef } from "react";
import { Trash2 } from "lucide-react";
import { centavosDeTexto } from "@repo/contracts";
import { Button } from "@repo/ui/button";
import { Input } from "@repo/ui/input";
import { GATILHO_PENDENTE } from "../../_components/pendente";
import { Label } from "@repo/ui/label";

/**
 * A tabela de faixas de um custo (Sprint 12).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * O "ATÉ" DE CADA FAIXA É DERIVADO, NÃO DIGITADO
 *
 * Quem digita os dois lados de cada faixa produz buraco ("até 100" seguido de
 * "de 200") ou sobreposição ("até 100" seguido de "de 50") sem perceber. Aqui
 * só se digita ONDE A FAIXA COMEÇA; o "até" é "o começo da seguinte, menos um",
 * e a última é sempre aberta.
 *
 * ⚠️ ISSO NÃO É "IMPOSSÍVEL PRODUZIR TABELA QUEBRADA", e a primeira versão
 * deste docblock afirmava que era. É falso: digitando 1, 500 e depois 200, a
 * faixa do meio termina antes de começar (B225). O que o desenho garante é que
 * as duas falhas não nascem de DESATENÇÃO — não há como digitar dois limites
 * que não se encaixam, porque só existe um limite por faixa. Fora de ordem
 * ainda dá, e a linha fica vermelha na hora. Quem recusa continua sendo o
 * contrato, porque borda não delega guarda.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ O LAYOUT MUDOU PORQUE O CAMPO DE MOEDA FICAVA MENOR QUE O NÚMERO
 *
 * A versão anterior era `flex flex-wrap items-end` com o "A partir de" em 112px
 * fixos, o preço no que sobrasse e o botão de remover no fim. O gate de design
 * mediu: a **320px o preço ficava com 12px de interior útil**, e "2,90" precisa
 * de 34,3px. O campo era mais estreito que o valor que guarda, e o `<input>`
 * não rola sozinho — a pessoa digitava e via um pedaço.
 *
 * E o `items-end` alinhava três colunas de alturas muito diferentes pela BASE,
 * produzindo uma escada de 113,6px com os dois campos da mesma faixa 32px
 * desalinhados.
 *
 * Agora é GRADE, com posições explícitas: no celular o preço ocupa a linha
 * inteira (o campo mais largo da tela, que é o que ele precisa ser) e o botão
 * de remover divide a primeira linha com o "A partir de". Do `sm` para cima
 * volta a ser uma linha só. A ordem do DOM não muda entre os dois — quem navega
 * por teclado passa por "começa em", "preço", "remover", nessa ordem, nas duas
 * larguras.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * PREÇO ÚNICO É UMA FAIXA SÓ
 *
 * Com uma linha, a coluna de volume some e sobra o campo de preço — o
 * formulário simples que o custo da IA precisa. Não há dois componentes.
 */

export interface LinhaDeFaixa {
  /**
   * ⚠️ IDENTIDADE ESTÁVEL DA LINHA (B264) — e ela não é enfeite de React.
   *
   * A lista usava `key={i}`. Remover uma faixa do MEIO fazia o React
   * reaproveitar o mesmo nó de DOM para a faixa seguinte: o foco permanecia no
   * elemento, mas o elemento passava a comandar OUTRA faixa, com outro
   * `aria-label`, e **nada era anunciado**. O próximo Enter apagava uma linha
   * diferente da que a pessoa pensava estar apagando.
   *
   * Com id próprio, o React desmonta o nó removido e o foco cai — o que é
   * honesto, e é o caso que o B260 já tratou mandando o foco para "Acrescentar".
   */
  id: string;
  /** Onde a faixa começa. Texto porque o campo é de digitação. */
  minQty: string;
  /** Preço unitário, no formato brasileiro. */
  preco: string;
}

/**
 * Id de linha. `crypto.randomUUID` existe no navegador e no Node 19+; o
 * contador é a retaguarda para ambiente de teste sem `crypto` global.
 */
let seqDeFaixa = 0;
export function novaLinhaDeFaixa(over: Partial<LinhaDeFaixa> = {}): LinhaDeFaixa {
  seqDeFaixa += 1;
  return { id: `faixa_${seqDeFaixa}`, minQty: "", preco: "", ...over };
}

const BRL = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

/**
 * O prefixo do `id` do campo de preço (B263).
 *
 * ⚠️ EXPORTADO DE PROPÓSITO: quem valida o formulário mora no diálogo, e o foco
 * precisa ir para o campo culpado — não para o alerta no topo, a 864px de
 * rolagem de distância. Com o prefixo público, o chamador acha o campo por
 * `l.id` sem o editor precisar devolver refs.
 */
export const PREFIXO_DO_PRECO = "custo-preco-";

export function EditorDeFaixas({
  linhas,
  onChange,
  porFaixa,
  unidade,
  disabled = false,
  errosDePreco,
}: {
  linhas: LinhaDeFaixa[];
  onChange: (linhas: LinhaDeFaixa[]) => void;
  /** `false` esconde a coluna de volume — preço único não tem faixa a mostrar. */
  porFaixa: boolean;
  /** "por consulta", "por documento assinado" — vai para a ajuda, não o rótulo. */
  unidade: string;
  /**
   * ⚠️ "SALVANDO" — E ELE NÃO DESABILITA NADA (B262).
   *
   * O nome ficou por compatibilidade com o call-site, mas o comportamento
   * mudou: em vez de `disabled`, os controles recebem `aria-busy`. As duas
   * razões estão medidas em `financeiro/_components/pendente.tsx`, num arquivo
   * cujo título é literalmente *"por que isto existe em vez de
   * `disabled={isPending}`"* — e este editor era o único lugar do painel que
   * ainda fazia o contrário: **7 controles saíam da árvore de acessibilidade** e
   * **zero** recebiam `aria-busy`.
   *
   * ⚠️ Trocar por `GATILHO_PENDENTE` sozinho NÃO resolvia: aquela constante age
   * em `[&>span]`/`[&>svg]`, e `<input>` é elemento vazio — os campos ficariam
   * sem sinal visual nenhum, que é o B204. Foi preciso a regra `aria-busy` no
   * `Input` de `packages/ui` primeiro.
   */
  disabled?: boolean;
  /**
   * Os `id`s das linhas cujo PREÇO foi recusado no envio (B263).
   *
   * ⚠️ POR `id` DE LINHA, e não por índice: apagar uma faixa do meio renumera
   * os índices e a marca de erro migraria para outra linha — a mesma classe do
   * B264, que trocou `key={i}` por identidade estável exatamente por isso.
   *
   * A mensagem sozinha era *"Informe o preço de todas as faixas"*: com cinco
   * faixas num diálogo que rola 864px, ela não diz QUAL.
   */
  errosDePreco?: ReadonlySet<string>;
}) {
  const baseId = useId();
  const acrescentarRef = useRef<HTMLButtonElement>(null);

  function mudar(i: number, campo: keyof LinhaDeFaixa, valor: string) {
    onChange(linhas.map((l, j) => (j === i ? { ...l, [campo]: valor } : l)));
  }

  function acrescentar() {
    /*
     * A faixa nova começa DEPOIS da última — o único lugar onde ela pode
     * começar sem produzir buraco nem sobreposição. Sugerir "1" faria a pessoa
     * corrigir sempre; sugerir vazio faria o formulário nascer inválido.
     */
    const ultima = linhas.at(-1);
    const sugestao = ultima ? String((Number(ultima.minQty) || 0) + 1) : "1";
    onChange([...linhas, novaLinhaDeFaixa({ minQty: sugestao })]);
  }

  function remover(i: number) {
    const restantes = linhas.filter((_, j) => j !== i);
    /*
     * Apagar a PRIMEIRA faixa deixaria a tabela começando em 500 — e todo
     * volume abaixo disso sem preço. Em vez de recusar a remoção (o que
     * exigiria explicar uma regra), a que sobra no topo passa a começar em 1.
     */
    if (restantes.length > 0 && i === 0) restantes[0] = { ...restantes[0]!, minQty: "1" };
    onChange(restantes);

    /*
     * ⚠️ O FOCO PRECISA IR PARA ALGUM LUGAR (B260). Removendo a penúltima
     * faixa, os botões de remover somem TODOS — sobra uma linha só, que não é
     * removível — e o foco cai no `<body>`: quem navega por teclado volta ao
     * começo do diálogo sem entender o que aconteceu.
     *
     * "Acrescentar faixa" é o destino certo: é o controle que continua
     * existindo, fica logo abaixo, e é a ação inversa da que acabou de
     * acontecer. `requestAnimationFrame` porque o React ainda não repintou.
     */
    if (restantes.length <= 1) {
      requestAnimationFrame(() => acrescentarRef.current?.focus());
    }
  }

  return (
    <div className="flex flex-col gap-3">
      {linhas.map((l, i) => {
        const proxima = linhas[i + 1];
        /* A faixa seguinte começa em ou antes desta: a reta está quebrada, e
           quem digitou precisa ver isso AGORA, não no salvamento. */
        const invertida =
          proxima !== undefined && Number(proxima.minQty) <= (Number(l.minQty) || 1);
        const centavos = centavosDeTexto(l.preco);
        const minId = `${baseId}-min-${i}`;
        /*
         * ⚠️ O id DO PREÇO É DERIVADO DA LINHA, e não do índice (B263). Quem
         * chama precisa poder mandar o foco para o campo culpado, e o índice
         * muda quando uma faixa do meio some — mandaria o foco para outra linha,
         * que é o defeito do B264 pela porta dos fundos. `l.id` vem de um
         * contador de módulo: é único entre instâncias do editor também.
         */
        const precoId = `${PREFIXO_DO_PRECO}${l.id}`;
        const removivel = porFaixa && linhas.length > 1;
        const semPreco = errosDePreco?.has(l.id) ?? false;

        /*
         * ☠️ B265 — O CAMPO DESCREVIA O EFEITO DA FAIXA SEGUINTE, NÃO O DELE.
         *
         * O texto era "até 499" e se recalculava a partir da linha DE BAIXO:
         * mudar a faixa 2 de 500 para 800 trocava a descrição da faixa 1 para
         * "até 799", e quem estava digitando na 2 não tinha como saber. Pior, o
         * campo que a pessoa editava era descrito por "daí para cima", que não
         * menciona o intervalo que ela acabou de fechar.
         *
         * ⚠️ `aria-live` AQUI SERIA RUÍDO, e o gate que achou isto não o
         * recomendou: dispararia a cada tecla, em até cinco textos vivos no
         * mesmo formulário. A correção é o campo descrever o PRÓPRIO intervalo
         * — fechado nos dois lados —, lido no foco, que é quando importa.
         */
        const comeco = i === 0 ? "1" : l.minQty || "?";
        const alcance = invertida
          ? `termina antes de começar — a seguinte começa em ${proxima!.minQty}`
          : proxima
            ? `de ${comeco} a ${Number(proxima.minQty) - 1}`
            : `de ${comeco} daí para cima`;

        return (
          <div
            key={l.id}
            className={
              porFaixa
                ? /* As posições são EXPLÍCITAS em vez de auto-fluxo: assim a
                     ordem do DOM (começa em → preço → remover) sobrevive à
                     troca de layout, e o teclado não muda de caminho junto com
                     a largura da tela. */
                  "grid grid-cols-[1fr_auto] items-start gap-x-3 gap-y-3 rounded-md border border-border p-3 sm:grid-cols-[6.5rem_1fr_auto]"
                : "flex flex-col gap-1.5"
            }
          >
            {porFaixa && i === 0 ? (
              /*
               * ☠️ B315 — A PRIMEIRA FAIXA DEIXOU DE SER CAMPO, PORQUE NUNCA FOI.
               *
               * Era um `<input disabled required>` com o `*` do `<Label>`: a
               * tela instruía a preencher um campo que ninguém pode preencher.
               * O `disabled` não tinha relação com o envio — a primeira faixa
               * SEMPRE começa em 1, por construção do formulário —, então ele
               * nascia e morria apagado, com `disabled:opacity-40` levando a
               * borda a 1,56:1 e o "1" a 2,48:1.
               *
               * ⚠️ E A 1.4.3 ISENTA COMPONENTE INATIVO — é esse o ponto do
               * achado. A isenção estava guardando justamente o dado que
               * responde "a partir de quanto vale este preço?".
               *
               * Virar texto não desfaz o B261 (`required` nos dois `<Input>`):
               * o que some é o campo, e com ele a obrigação de preenchê-lo. Os
               * campos que continuam campos continuam com os dois lados.
               */
              <div className="col-start-1 row-start-1 flex min-w-0 flex-col gap-1.5">
                <p className="text-sm font-medium text-text-2">A partir de</p>
                <p className="flex h-11 items-center text-base tabular-nums text-text">1</p>
                <p className="text-caption text-muted">{alcance}</p>
              </div>
            ) : porFaixa ? (
              <div className="col-start-1 row-start-1 flex min-w-0 flex-col gap-1.5">
                <Label htmlFor={minId} required>
                  A partir de
                </Label>
                {/*
                  `required` nos dois lados (WCAG 3.3.2): o `*` do `<Label>`
                  para quem enxerga, o `aria-required` para quem não enxerga.
                  O formulário é `noValidate`, então não liga bolha nativa.
                */}
                <Input
                  id={minId}
                  inputMode="numeric"
                  required
                  value={l.minQty}
                  onChange={(e) => mudar(i, "minQty", e.target.value.replace(/\D/g, ""))}
                  aria-busy={disabled || undefined}
                  /*
                   * ⚠️ B263 — VERMELHO NÃO É MENSAGEM. A linha fora de ordem já
                   * pintava o texto de apoio de `text-danger`, e só isso: quem
                   * não distingue cor (WCAG 1.4.1) e quem usa leitor de tela
                   * ficavam sem o sinal. `aria-invalid` põe o campo em estado de
                   * erro na árvore de acessibilidade, e o `aria-describedby` que
                   * já existia entrega o texto que EXPLICA — os dois juntos são
                   * a 3.3.1, que pede identificação E descrição.
                   */
                  aria-invalid={invertida || undefined}
                  aria-describedby={`${minId}-ate`}
                />
                {/*
                  ⚠️ O "ATÉ" É TEXTO DERIVADO, e sem o `Math.max` que a primeira
                  versão tinha: ele exibia um "até" plausível quando a faixa
                  estava fora de ordem, e a pessoa só descobria no salvamento
                  (B225). Esconder inconsistência é pior que mostrá-la.
                */}
                <p
                  id={`${minId}-ate`}
                  className={`text-caption ${invertida ? "text-danger" : "text-muted"}`}
                >
                  {alcance}
                </p>
              </div>
            ) : null}

            <div
              className={
                porFaixa
                  ? "col-start-1 row-start-2 flex min-w-0 flex-col gap-1.5 sm:col-start-2 sm:row-start-1"
                  : "flex min-w-0 flex-col gap-1.5"
              }
            >
              {/*
                ⚠️ O RÓTULO É "PREÇO", E A UNIDADE FOI PARA A AJUDA.

                "Preço por documento assinado" quebrava em QUATRO linhas a
                320px, empurrando o campo para baixo e roubando a altura que
                produzia a escada. A unidade não se perdeu: ela aparece na
                linha de apoio, junto do valor lido de volta — onde é mais útil,
                porque ali ela qualifica um número concreto.
              */}
              <Label htmlFor={precoId} required>
                Preço
              </Label>
              <Input
                id={precoId}
                inputMode="decimal"
                required
                value={l.preco}
                onChange={(e) => mudar(i, "preco", e.target.value)}
                placeholder="0,33"
                aria-busy={disabled || undefined}
                /*
                 * ☠️ B263 — O ERRO MARCAVA A TELA, NÃO O CAMPO. O alerta do topo
                 * tinha `role="alert"` e recebia o foco (as metades boas), mas
                 * nenhum `<Input>` ficava `aria-invalid` e a pessoa acabava no
                 * topo do diálogo, longe da faixa que faltava preencher.
                 */
                aria-invalid={semPreco || undefined}
                aria-describedby={`${precoId}-ajuda`}
              />
              <p
                id={`${precoId}-ajuda`}
                className={`text-caption ${semPreco ? "text-danger" : "text-muted"}`}
              >
                {semPreco
                  ? `Falta o preço desta faixa — formato brasileiro: 0,33 (${unidade})`
                  : centavos === null
                    ? `Formato brasileiro: 0,33 — ${unidade}`
                    : `${BRL.format(centavos / 100)} ${unidade}`}
              </p>
            </div>

            {/*
              ⚠️ B312 — NO CELULAR O TAB DESCIA ATÉ O PREÇO E VOLTAVA PARA CIMA.

              A grade que consertou o B269 punha, abaixo do `sm`: linha 1 =
              [A partir de] + [🗑], linha 2 = [Preço, largura toda]. O DOM segue
              a ordem de escrita — "A partir de", "Preço", "Remover" —, então o
              foco descia para o preço e SUBIA para o botão de apagar. Ordem
              visual e ordem de tabulação discordando é a forma clássica de a
              pessoa apagar a linha errada (WCAG 1.3.2, *Meaningful Sequence*).

              O 🗑 desce para a linha 2, ao lado do preço: visual e DOM passam a
              coincidir nas DUAS larguras. No `sm` nada muda — lá os três já
              estavam na mesma linha.
            */}
            {removivel ? (
              <div className="col-start-2 row-start-2 flex sm:col-start-3 sm:row-start-1">
                {/*
                  O alvo tem 44px no celular. `mt-6` alinha o botão com o CAMPO
                  e não com o rótulo — sem isso ele flutuava na altura do
                  `<Label>`, que é o que o `items-end` da versão anterior
                  tentava resolver produzindo a escada.
                */}
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  /*
                   * ⚠️ `sm:size-10` e não `sm:size-9` (B272, resíduo de ritmo).
                   *
                   * O alvo de 44px no celular (`size-11`) já estava certo desde
                   * o B269 — o que ficou torto foi o DESKTOP: 36px aqui contra
                   * `sm:h-10` (40px) em todos os outros botões deste mesmo
                   * diálogo (ver o de baixo, linha ~412). Passa folgado na
                   * SC 2.5.8 nos dois valores, então isto é ritmo visual, não
                   * norma — e ritmo quebrado dentro de um único diálogo é o tipo
                   * de coisa que ninguém reporta e todo mundo sente.
                   */
                  className={`mt-6 size-11 shrink-0 p-0 sm:size-10 ${GATILHO_PENDENTE}`}
                  onClick={() => remover(i)}
                  aria-busy={disabled || undefined}
                  /*
                    ⚠️ B266 — CAMPO VAZIO NÃO PODE PRODUZIR UM NOME PENDURADO.
                    Com `minQty` em branco o botão se chamava "Remover a faixa
                    que começa em " — e é justamente quando a pessoa mais
                    precisa saber qual linha some. O ordinal é o desempate: ele
                    sempre existe e sempre distingue.
                  */
                  aria-label={
                    l.minQty
                      ? `Remover a faixa que começa em ${l.minQty}`
                      : `Remover a faixa ${i + 1}`
                  }
                >
                  <Trash2 aria-hidden className="size-4" strokeWidth={1.5} />
                </Button>
              </div>
            ) : null}
          </div>
        );
      })}

      {porFaixa ? (
        <Button
          ref={acrescentarRef}
          type="button"
          variant="secondary"
          size="md"
          className="h-11 self-start sm:h-10"
          onClick={acrescentar}
          aria-busy={disabled || undefined}
        >
          Acrescentar faixa
        </Button>
      ) : null}
    </div>
  );
}
