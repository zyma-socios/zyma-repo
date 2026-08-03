"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import {
  SupportCategorySchema,
  SupportStatusSchema,
  type SupportCategory,
  type SupportStatus,
} from "@repo/contracts";
import { cn } from "@repo/ui/cn";
import { Input } from "@repo/ui/input";
import { Label } from "@repo/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@repo/ui/select";
import {
  SUPPORT_SEARCH_DEBOUNCE_MS,
  SUPPORT_SEARCH_MAX,
  SUPPORT_SORTS,
  SUPPORT_SORT_LABEL,
  supportHrefCom,
  type SupportFilters,
} from "./support-filters";
import { SUPPORT_CATEGORY_LABEL, SUPPORT_STATUS_LABEL } from "./support-labels";

/**
 * TOOLBAR DA LISTAGEM — busca, status, categoria e ordenação.
 *
 * O estado inteiro vive na URL, como em `app/(app)/encontros/page.tsx` (o
 * espelho declarado na SPEC). Por isso o status é um conjunto de LINKS de
 * verdade, não botões: funciona sem JavaScript, é compartilhável e o navegador
 * marca o histórico. Categoria e ordenação são `Select` do design system —
 * quatro e três opções não cabem como pílula ao lado das cinco de status em
 * 375px.
 *
 * A busca é o único controle com estado local, porque digitar é contínuo: sem
 * debounce, cada tecla viraria uma navegação e uma query. `router.replace`
 * (e não `push`) mantém o botão voltar útil — quem digita "agenda" não quer sair
 * da tela seis vezes para desfazer.
 */

const SENTINELA_TODAS = "__todas__";

export function SupportToolbar({ filtros }: { filtros: SupportFilters }) {
  const router = useRouter();
  const baseId = useId();
  const idBusca = `${baseId}-busca`;

  const [termo, setTermo] = useState(filtros.q);
  /*
   * O que já foi APLICADO à URL. Sem esta referência o efeito dispararia na
   * montagem (e a cada render, porque `filtros` é um objeto novo toda vez),
   * substituindo a rota por ela mesma num laço.
   */
  const aplicado = useRef(filtros.q);

  // A URL pode mudar por fora (voltar do navegador, "limpar filtros"): o campo
  // acompanha, senão ele mostra um termo que não está mais valendo.
  useEffect(() => {
    if (filtros.q !== aplicado.current) {
      aplicado.current = filtros.q;
      setTermo(filtros.q);
    }
  }, [filtros.q]);

  useEffect(() => {
    if (termo === aplicado.current) return;
    const timer = setTimeout(() => {
      aplicado.current = termo;
      router.replace(supportHrefCom(filtros, { q: termo }), { scroll: false });
    }, SUPPORT_SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [termo, filtros, router]);

  const status: (SupportStatus | null)[] = [null, ...SupportStatusSchema.options];

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={idBusca}>Buscar por assunto</Label>
        <div className="relative">
          <Search
            aria-hidden
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted"
            strokeWidth={1.5}
          />
          <Input
            id={idBusca}
            type="search"
            value={termo}
            maxLength={SUPPORT_SEARCH_MAX}
            autoComplete="off"
            placeholder="Ex.: agenda, nota fiscal, login"
            className="pl-9"
            aria-describedby={`${idBusca}-dica`}
            onChange={(e) => setTermo(e.target.value)}
          />
        </div>
        {/*
         * A busca cobre o ASSUNTO, não o corpo das mensagens, e isso é dito na
         * tela: o corpo pode ter dado de paciente digitado apesar do aviso, e
         * indexá-lo espalharia esse dado por mais um caminho.
         */}
        <p id={`${idBusca}-dica`} className="text-sm text-text-2">
          A busca olha o assunto do chamado.
        </p>
      </div>

      <div role="group" aria-label="Filtrar por status" className="flex flex-wrap gap-2">
        {status.map((s) => {
          const ativo = filtros.status === s;
          return (
            <Link
              key={s ?? "todos"}
              href={supportHrefCom(filtros, { status: s })}
              aria-current={ativo ? "true" : undefined}
              className={cn(
                "inline-flex h-9 items-center rounded-full px-4 text-sm font-medium transition-[background-color,color,border-color,transform] duration-150 active:scale-95 motion-reduce:active:scale-100",
                "focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring",
                ativo
                  ? "bg-primary text-on-primary"
                  : "border border-border bg-surface text-text-2 hover:-translate-y-0.5 hover:border-primary/40 hover:text-text motion-reduce:hover:translate-y-0",
              )}
            >
              {s ? SUPPORT_STATUS_LABEL[s] : "Todos"}
            </Link>
          );
        })}
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${baseId}-cat`}>Tipo</Label>
          <Select
            value={filtros.category ?? SENTINELA_TODAS}
            onValueChange={(v) =>
              router.replace(
                supportHrefCom(filtros, {
                  category: v === SENTINELA_TODAS ? null : (v as SupportCategory),
                }),
                { scroll: false },
              )
            }
          >
            <SelectTrigger id={`${baseId}-cat`}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={SENTINELA_TODAS}>Todos os tipos</SelectItem>
              {SupportCategorySchema.options.map((c) => (
                <SelectItem key={c} value={c}>
                  {SUPPORT_CATEGORY_LABEL[c]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${baseId}-ord`}>Ordenar por</Label>
          <Select
            value={filtros.ord}
            onValueChange={(v) =>
              router.replace(
                supportHrefCom(filtros, { ord: v as (typeof SUPPORT_SORTS)[number] }),
                { scroll: false },
              )
            }
          >
            <SelectTrigger id={`${baseId}-ord`}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {SUPPORT_SORTS.map((o) => (
                <SelectItem key={o} value={o}>
                  {SUPPORT_SORT_LABEL[o]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
    </div>
  );
}
