"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Check, CircleDashed, Sparkles, X } from "lucide-react";
import { Button } from "@repo/ui/button";
import { Card } from "@repo/ui/card";
import { cn } from "@repo/ui/cn";
import { dismissFirstSteps } from "@/lib/actions/first-steps";
import type { FirstStepsState } from "@/lib/first-steps";

/**
 * Checklist de primeiros passos (Épico 22).
 *
 * A lista chega PRONTA do servidor, já filtrada por papel e por plano — este
 * componente não decide o que mostrar, só como mostrar. Se ele decidisse,
 * seria a mesma classe de furo do Épico 14 (montar tudo e esconder no
 * cliente).
 *
 * Não bloqueia nada: é um cartão na página inicial, dispensável, e o
 * "Continuar depois" some com ele sem perguntar duas vezes.
 *
 * Motion pelos tokens do Épico 17 (`--dur-base`, `--ease-out`), e o
 * `motion-reduce` desliga.
 */
export function FirstSteps({ state }: { state: FirstStepsState }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  /** Some na hora, sem esperar o servidor: dispensa não precisa de spinner. */
  const [hidden, setHidden] = useState(false);

  if (state.hidden || hidden) return null;

  const proximo = state.steps.find((s) => !s.done);
  const percent = Math.round((state.done / state.total) * 100);

  function dispensar() {
    setHidden(true);
    startTransition(async () => {
      await dismissFirstSteps();
      router.refresh();
    });
  }

  return (
    <Card className="relative overflow-hidden p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-h3 text-text">
            <Sparkles aria-hidden className="size-4 text-primary" strokeWidth={1.5} />
            Primeiros passos
          </h2>
          <p className="mt-1 text-sm text-text-2">
            {/*
              O progresso conta só o que ESTA pessoa enxerga. O servidor já
              filtrou por papel: dizer "3 de 7" para quem vê 3 entregaria que
              existem passos que ela não deveria saber que existem.
            */}
            {state.done} de {state.total} {state.total === 1 ? "concluído" : "concluídos"}
          </p>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={dispensar}
          disabled={pending}
          className="shrink-0"
        >
          <X aria-hidden className="size-4" strokeWidth={1.5} />
          Continuar depois
        </Button>
      </div>

      <div
        role="progressbar"
        aria-valuenow={state.done}
        aria-valuemin={0}
        aria-valuemax={state.total}
        aria-label="Progresso dos primeiros passos"
        className="mt-4 h-1.5 w-full overflow-hidden rounded-full bg-surface-2"
      >
        <div
          className="h-full rounded-full bg-primary transition-[width] duration-(--dur-base) ease-out motion-reduce:transition-none"
          style={{ width: `${percent}%` }}
        />
      </div>

      <ol className="mt-5 flex flex-col gap-1">
        {state.steps.map((step) => {
          const proximoDaVez = step.id === proximo?.id;
          return (
            <li key={step.id}>
              <Link
                href={step.href}
                className={cn(
                  "flex min-h-11 items-start gap-3 rounded-md p-2.5 transition-colors duration-(--dur-fast) ease-out",
                  "focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring",
                  "hover:bg-surface-2 motion-reduce:transition-none",
                  // O próximo passo em destaque; o momento "aha" também.
                  (proximoDaVez || (step.highlight && !step.done)) &&
                    "bg-sec-container/40 hover:bg-sec-container/60",
                )}
              >
                <span aria-hidden className="mt-0.5 shrink-0">
                  {step.done ? (
                    <Check className="size-5 text-primary" strokeWidth={2} />
                  ) : (
                    <CircleDashed className="size-5 text-muted" strokeWidth={1.5} />
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span
                    className={cn(
                      "block text-sm font-medium",
                      step.done ? "text-muted line-through" : "text-text",
                    )}
                  >
                    {step.title}
                    <span className="sr-only">
                      {step.done ? " (concluído)" : " (pendente)"}
                    </span>
                  </span>
                  {!step.done && (
                    <span className="mt-0.5 block text-sm text-text-2">
                      {step.description}
                    </span>
                  )}
                </span>
                {!step.done && (
                  <ArrowRight
                    aria-hidden
                    className="mt-0.5 size-4 shrink-0 text-muted"
                    strokeWidth={1.5}
                  />
                )}
              </Link>
              {/*
                Conceito que precisa de explicação aponta para a /ajuda em vez
                de repetir o texto: o checklist é "o que fazer agora", a ajuda é
                "o que isso significa".
              */}
              {!step.done && step.helpHref && (
                <Link
                  href={step.helpHref}
                  className="ml-11 inline-flex min-h-11 items-center rounded-sm text-xs text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
                >
                  O que isso significa?
                </Link>
              )}
            </li>
          );
        })}
      </ol>
    </Card>
  );
}
