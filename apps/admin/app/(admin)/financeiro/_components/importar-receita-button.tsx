"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CircleAlert, CircleCheck, DownloadCloud, TriangleAlert } from "lucide-react";
import { Alert, AlertDescription } from "@repo/ui/alert";
import { Button } from "@repo/ui/button";
import { importarReceitaAction, type ReceitaSincronizada } from "@/lib/actions/finance";

/**
 * Trazer a receita do Stripe (Sprint 9, feature 9.2).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ SEM ESTE BOTÃO A FEATURE NÃO EXISTIA
 *
 * A leitura das faturas e a gravação dos lançamentos estavam escritas e
 * testadas, e nenhuma tela as chamava: o painel mostrava receita ZERO e nada
 * indicava que faltava um passo. Código sem chamador não é feature pendente, é
 * feature ausente que parece pronta — foi o achado que segurou o gate.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * O RESULTADO É UMA FRASE, NÃO UM TOAST
 *
 * "Trouxe 4, 12 já estavam" fica na tela até a pessoa sair dela. Aviso que some
 * sozinho serve para confirmar coisa trivial; aqui o número É o assunto, e quem
 * clicou vai comparar com o relatório logo abaixo.
 */
export function ImportarReceitaButton() {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [erro, setErro] = useState<string | null>(null);
  const [feito, setFeito] = useState<ReceitaSincronizada | null>(null);

  function importar() {
    // Reentrância: o botão usa `loading`, não `disabled` (WCAG 2.4.3), então
    // continua clicável — a guarda faz o papel sem levar o foco embora.
    if (isPending) return;
    setErro(null);
    setFeito(null);
    startTransition(async () => {
      const r = await importarReceitaAction();
      if (r.ok) {
        setFeito(r.data);
        router.refresh();
        return;
      }
      setErro(r.error);
    });
  }

  return (
    <div className="flex flex-col gap-1.5">
      {/*
        ⚠️ O RÓTULO ENCOLHEU, e o motivo é o mesmo do B151.

        Era "Buscar receita no Stripe" — a frase mais longa da faixa de ações,
        num botão que ainda por cima carregava a mensagem de resultado embaixo.
        O conjunto esticava o cabeçalho inteiro e roubava o destaque da ação
        principal, que é lançar. Conferência do dono em 14/08/2026: "não está
        muito legal esse botão com o info, ficou muito grande".

        "Buscar receita" diz o suficiente no botão; de ONDE ela vem é o que a
        mensagem de resultado conta, e ela só existe depois do clique. O selo
        de origem continua em cada linha da lista, que é onde ele decide algo.
      */}
      <Button
        type="button"
        variant="secondary"
        size="md"
        loading={isPending}
        onClick={importar}
        className="h-11 w-full sm:h-10 sm:w-auto"
      >
        <DownloadCloud aria-hidden className="size-4" strokeWidth={1.5} />
        Buscar receita
      </Button>

      {erro ? (
        <Alert variant="destructive">
          <CircleAlert aria-hidden />
          <AlertDescription>{erro}</AlertDescription>
        </Alert>
      ) : null}

      {feito ? (
        <>
          {/*
            `role="status"` para o resultado chegar a quem usa leitor de tela:
            o número muda dentro da página, sem navegação, e sem isto a mudança
            passaria em silêncio.
          */}
          {/*
            ⚠️ A FRASE ENCURTOU E PAROU DE REPETIR A LISTA.

            Ela dizia também "Origem: Stripe em modo de teste — não é dinheiro
            real", e isso já está estampado em TODA linha importada, no selo que
            a D68 exigiu. Repetir aqui não acrescentava aviso nenhum: só
            engordava o cabeçalho, que era a queixa.

            O que sobra é o que só esta frase sabe — quantas entraram agora e
            quantas já estavam. `role="status"` porque o número muda dentro da
            página, sem navegação, e sem isso a mudança passaria em silêncio.
          */}
          <p role="status" className="flex items-start gap-1.5 text-caption text-text-2">
            <CircleCheck aria-hidden className="mt-0.5 size-3.5 shrink-0" strokeWidth={1.5} />
            <span>
              {feito.criados === 0
                ? "Nada novo — já estava em dia."
                : `${feito.criados} nova(s)`}
              {feito.criados > 0 && feito.jaExistiam > 0
                ? ` · ${feito.jaExistiam} já estavam`
                : ""}
            </span>
          </p>

          {/*
            ⚠️ A VARREDURA INCOMPLETA É AVISO, NÃO NOTA DE RODAPÉ.

            O teto de páginas existe para a busca não varrer a conta inteira, e
            quando ele corta há fatura antiga que NÃO veio. Um relatório
            financeiro incompleto que se apresenta como completo é pior que
            relatório nenhum — e a saída é clicar de novo, porque a próxima
            busca continua de onde esta parou.
          */}
          {!feito.varreduraCompleta ? (
            /*
             * O mesmo tom das ressalvas graves do `relatorio-card` — o `Alert`
             * do design system só tem `default` e `destructive`, e nenhum dos
             * dois é isto: não é erro (a importação funcionou), e "default"
             * pesaria igual à linha de sucesso logo acima.
             */
            <p role="status" className="flex items-start gap-1.5 text-caption text-warning-strong">
              <TriangleAlert aria-hidden className="mt-0.5 size-3.5 shrink-0" strokeWidth={1.5} />
              <span className="break-words">
                A busca atingiu o limite de páginas e há faturas mais antigas de fora.
                Clique de novo — a próxima busca continua de onde esta parou.
              </span>
            </p>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
