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
    <div className="flex flex-col gap-2">
      <Button
        type="button"
        variant="secondary"
        size="md"
        loading={isPending}
        onClick={importar}
        className="w-full sm:w-auto"
      >
        <DownloadCloud aria-hidden className="size-4" strokeWidth={1.5} />
        Buscar receita no Stripe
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
          <p role="status" className="flex items-start gap-1.5 text-xs text-text-2">
            <CircleCheck aria-hidden className="mt-0.5 size-3.5 shrink-0" strokeWidth={1.5} />
            <span>
              {feito.criados === 0
                ? "Nenhuma fatura nova — o relatório já estava em dia."
                : `${feito.criados} fatura(s) nova(s) lançada(s).`}
              {feito.jaExistiam > 0 ? ` ${feito.jaExistiam} já estavam no livro.` : ""}
              {feito.modo !== "live"
                ? " Origem: Stripe em modo de teste — não é dinheiro real."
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
            <p role="status" className="flex items-start gap-1.5 text-xs text-warning-strong">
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
