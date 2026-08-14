"use client";

import { useId } from "react";
import { Trash2 } from "lucide-react";
import { centavosDeTexto } from "@repo/contracts";
import { Button } from "@repo/ui/button";
import { Input } from "@repo/ui/input";
import { Label } from "@repo/ui/label";

/**
 * A tabela de faixas de um custo (Sprint 12).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ O "ATÉ" DE CADA FAIXA É DERIVADO, NÃO DIGITADO
 *
 * Quem digita os dois lados de cada faixa produz buraco ("até 100" seguido de
 * "de 200") ou sobreposição ("até 100" seguido de "de 50") sem perceber — e as
 * duas falhas são silenciosas na hora de salvar e caras no fechamento do mês: a
 * primeira deixa volume sem preço nenhum, a segunda faz o mesmo mês custar
 * valores diferentes em duas aberturas da tela.
 *
 * Aqui só se digita ONDE A FAIXA COMEÇA. O "até" de cada uma é "o começo da
 * seguinte, menos um", e a última é sempre aberta.
 *
 * ⚠️ ISSO NÃO É "IMPOSSÍVEL PRODUZIR TABELA QUEBRADA", e a primeira versão
 * deste docblock afirmava que era. É falso: digitando 1, 500 e depois 200, a
 * faixa do meio termina antes de começar. O gate de design mostrou, e o meu
 * `Math.max` no texto de apoio ainda ESCONDIA o sintoma (B225).
 *
 * O que o desenho garante de verdade: buraco e sobreposição não nascem de
 * DESATENÇÃO — não há como digitar dois limites que não se encaixam, porque só
 * existe um limite por faixa. Fora de ordem ainda dá, e agora a linha fica
 * VERMELHA na hora. Quem recusa continua sendo o contrato, porque borda não
 * delega guarda.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * PREÇO ÚNICO É UMA FAIXA SÓ
 *
 * Com uma linha, o "de 1" some e sobra o campo de preço — que é exatamente o
 * formulário simples que o custo da IA precisa. Não há dois componentes nem dois
 * caminhos: há uma tabela que às vezes tem uma linha.
 */

export interface LinhaDeFaixa {
  /** Onde a faixa começa. Texto porque o campo é de digitação. */
  minQty: string;
  /** Preço unitário, no formato brasileiro. */
  preco: string;
}

export function EditorDeFaixas({
  linhas,
  onChange,
  porFaixa,
  unidade,
  disabled = false,
}: {
  linhas: LinhaDeFaixa[];
  onChange: (linhas: LinhaDeFaixa[]) => void;
  /** `false` esconde a coluna de volume — preço único não tem faixa a mostrar. */
  porFaixa: boolean;
  /** "por consulta", "por documento assinado" — a unidade do preço. */
  unidade: string;
  disabled?: boolean;
}) {
  const baseId = useId();

  function mudar(i: number, campo: keyof LinhaDeFaixa, valor: string) {
    onChange(linhas.map((l, j) => (j === i ? { ...l, [campo]: valor } : l)));
  }

  function acrescentar() {
    /*
     * A faixa nova começa DEPOIS da última — é o único lugar onde ela pode
     * começar sem produzir buraco nem sobreposição. Sugerir "1" faria a pessoa
     * corrigir sempre, e sugerir vazio faria o formulário nascer inválido.
     */
    const ultima = linhas.at(-1);
    const sugestao = ultima ? String((Number(ultima.minQty) || 0) + 1) : "1";
    onChange([...linhas, { minQty: sugestao, preco: "" }]);
  }

  function remover(i: number) {
    const restantes = linhas.filter((_, j) => j !== i);
    /*
     * Apagar a PRIMEIRA faixa deixaria a tabela começando em 500 — e todo
     * volume abaixo disso sem preço. Em vez de recusar a remoção (que exigiria
     * explicar uma regra), a linha que sobrar no topo passa a começar em 1.
     */
    if (restantes.length > 0 && i === 0) restantes[0] = { ...restantes[0]!, minQty: "1" };
    onChange(restantes);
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
        const precoId = `${baseId}-preco-${i}`;

        return (
          <div key={i} className="flex flex-wrap items-end gap-3 rounded-md border border-border p-3">
            {porFaixa ? (
              <div className="flex min-w-0 flex-col gap-1.5">
                <Label htmlFor={minId} required>
                  A partir de
                </Label>
                {/*
                  ⚠️ `required` NOS DOIS LADOS (WCAG 3.3.2) — a mesma dupla do
                  `repasse-dialog`, e pelo mesmo motivo: o `<Label required>`
                  desenha o `*` (que é `aria-hidden`) para quem enxerga, e o
                  `required` no campo vira o `aria-required` para quem não
                  enxerga. Só o rótulo marcado deixava o obrigatório INVISÍVEL
                  ao leitor de tela — que é exatamente o B162 do sprint 9, de
                  volta e invertido.

                  O formulário é `noValidate`, então isto não liga bolha nativa
                  nenhuma nem muda o que já era recusado: é só a informação
                  chegando ao outro público.
                */}
                <Input
                  id={minId}
                  inputMode="numeric"
                  required
                  value={l.minQty}
                  onChange={(e) => mudar(i, "minQty", e.target.value.replace(/\D/g, ""))}
                  disabled={disabled || i === 0}
                  className="w-28"
                  aria-describedby={`${minId}-ate`}
                />
                {/*
                  ⚠️ O "ATÉ" É TEXTO, NÃO CAMPO — e é isso que impede buraco e
                  sobreposição de existirem. Ele se recalcula sozinho quando a
                  faixa seguinte muda, e a pessoa vê a consequência do que
                  digitou antes de salvar.
                */}
                {/*
                  ⚠️ O `Math.max` DAQUI ESCONDIA O ERRO — foi tirado.

                  Digitando 1, 500 e depois 200, a faixa do meio passa a
                  terminar ANTES de começar. O `Math.max` fazia o texto exibir
                  um "até" plausível, e a pessoa só descobria no salvamento, com
                  uma mensagem do contrato sobre uma faixa que na tela parecia
                  certa. Esconder inconsistência é pior que mostrá-la (B225).
                */}
                <p
                  id={`${minId}-ate`}
                  className={`text-xs ${invertida ? "text-danger" : "text-muted"}`}
                >
                  {proxima
                    ? invertida
                      ? `termina antes de começar — a faixa seguinte começa em ${proxima.minQty}`
                      : `até ${Number(proxima.minQty) - 1}`
                    : "daí para cima"}
                </p>
              </div>
            ) : null}

            <div className="flex min-w-0 flex-1 flex-col gap-1.5">
              <Label htmlFor={precoId} required>
                Preço {unidade}
              </Label>
              {/* `required` nos dois lados, como acima — o preço é o campo que
                  o envio recusa em branco, e era o que menos podia ficar sem o
                  `aria-required`. */}
              <Input
                id={precoId}
                inputMode="decimal"
                required
                value={l.preco}
                onChange={(e) => mudar(i, "preco", e.target.value)}
                placeholder="0,33"
                disabled={disabled}
                aria-describedby={`${precoId}-ajuda`}
              />
              <p id={`${precoId}-ajuda`} className="text-xs text-muted">
                {centavos === null
                  ? "Formato brasileiro: 0,33"
                  : `${new Intl.NumberFormat("pt-BR", {
                      style: "currency",
                      currency: "BRL",
                    }).format(centavos / 100)} ${unidade}`}
              </p>
            </div>

            {porFaixa && linhas.length > 1 ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-11 sm:h-9"
                onClick={() => remover(i)}
                disabled={disabled}
                aria-label={`Remover a faixa que começa em ${l.minQty}`}
              >
                <Trash2 aria-hidden className="size-4" strokeWidth={1.5} />
              </Button>
            ) : null}
          </div>
        );
      })}

      {porFaixa ? (
        <Button
          type="button"
          variant="secondary"
          size="md"
          className="h-11 self-start sm:h-10"
          onClick={acrescentar}
          disabled={disabled}
        >
          Acrescentar faixa
        </Button>
      ) : null}
    </div>
  );
}
