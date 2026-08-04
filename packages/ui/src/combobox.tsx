"use client";

import * as React from "react";
import { Check, ChevronDown, Search } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "./popover";
import { cn } from "./cn";

/*
 * Combobox — Select com busca por digitação (DS §2.2 trigger + §2.8 popover).
 * Existe para listas grandes onde o Select puro do Radix não deixa procurar
 * (ex.: paciente na agenda, centenas de itens). Filtro sem acento e navegação
 * por teclado; a lista renderizada é limitada (MAX_VISIBLE) — quem estreita é a
 * busca, não a rolagem, e assim não montamos 1000 nós no DOM.
 */

export interface ComboboxOption {
  value: string;
  label: string;
}

// Teto de itens renderizados por vez: acima disso a busca é o caminho.
const MAX_VISIBLE = 50;

const normalize = (value: string) =>
  value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

/** Campo de seleção com busca — troca 1:1 pelo Select quando a lista é longa. */
export function Combobox({
  options,
  value,
  onValueChange,
  id,
  placeholder = "Selecione",
  searchPlaceholder = "Buscar…",
  emptyText = "Nada encontrado.",
  disabled,
  className,
}: {
  options: ComboboxOption[];
  value: string;
  onValueChange: (value: string) => void;
  id?: string;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyText?: string;
  disabled?: boolean;
  className?: string;
}) {
  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const [active, setActive] = React.useState(0);
  const listId = React.useId();
  const inputRef = React.useRef<HTMLInputElement | null>(null);
  const activeItemRef = React.useRef<HTMLLIElement | null>(null);

  const selected = options.find((o) => o.value === value) ?? null;

  const matches = React.useMemo(() => {
    const q = normalize(query.trim());
    return q ? options.filter((o) => normalize(o.label).includes(q)) : options;
  }, [options, query]);
  const visible = matches.slice(0, MAX_VISIBLE);
  const hiddenCount = matches.length - visible.length;

  // Nova busca recomeça o destaque no topo; mantém o item ativo à vista.
  React.useEffect(() => setActive(0), [query]);
  React.useEffect(() => {
    activeItemRef.current?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const choose = (next: string) => {
    onValueChange(next);
    setOpen(false);
    setQuery("");
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((i) => Math.min(i + 1, visible.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      const hit = visible[active];
      if (hit) choose(hit.value);
    }
  };

  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) setQuery("");
      }}
    >
      <PopoverTrigger asChild>
        <button
          type="button"
          id={id}
          // Um só role="combobox" no padrão (APG): fica no INPUT de busca. O
          // gatilho é um botão que abre a listbox — aria-haspopup + aria-expanded.
          aria-haspopup="listbox"
          aria-expanded={open}
          disabled={disabled}
          className={cn(
            "flex h-11 w-full items-center justify-between gap-2 rounded-sm border border-input-border bg-input-bg px-3 text-left text-base",
            "transition-[border-color,box-shadow] duration-150 ease-out",
            "focus-visible:outline-none focus-visible:border-primary focus-visible:ring-[3px] focus-visible:ring-ring",
            "disabled:cursor-not-allowed disabled:opacity-40",
            selected ? "text-text" : "text-muted",
            className,
          )}
        >
          <span className="truncate">{selected ? selected.label : placeholder}</span>
          <ChevronDown aria-hidden className="size-4 shrink-0 text-muted" strokeWidth={1.5} />
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-[var(--radix-popover-trigger-width)] p-0"
        onOpenAutoFocus={(e) => {
          // Foco vai direto para a busca, não para a lista.
          e.preventDefault();
          inputRef.current?.focus();
        }}
      >
        <div className="flex items-center gap-2 border-b border-border px-3">
          <Search aria-hidden className="size-4 shrink-0 text-muted" strokeWidth={1.5} />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder={searchPlaceholder}
            role="combobox"
            aria-expanded
            aria-controls={listId}
            aria-activedescendant={visible[active] ? `${listId}-${active}` : undefined}
            className="h-11 w-full bg-transparent text-base text-text outline-none placeholder:text-muted"
          />
        </div>
        {visible.length === 0 ? (
          <p className="px-3 py-6 text-center text-sm text-muted">{emptyText}</p>
        ) : (
          <ul id={listId} role="listbox" className="max-h-64 overflow-y-auto p-1">
            {visible.map((o, i) => {
              const isSelected = o.value === value;
              const isActive = i === active;
              return (
                <li
                  key={o.value}
                  id={`${listId}-${i}`}
                  role="option"
                  aria-selected={isSelected}
                  ref={isActive ? activeItemRef : null}
                  onClick={() => choose(o.value)}
                  onMouseEnter={() => setActive(i)}
                  className={cn(
                    "flex min-h-11 cursor-pointer select-none items-center justify-between gap-2 rounded-[6px] px-2.5 py-2 text-sm",
                    isActive && "bg-surface-2",
                  )}
                >
                  <span className="truncate">{o.label}</span>
                  {isSelected && (
                    <Check aria-hidden className="size-4 shrink-0 text-primary" strokeWidth={2} />
                  )}
                </li>
              );
            })}
            {hiddenCount > 0 && (
              <li aria-hidden className="px-2.5 py-2 text-xs text-muted">
                +{hiddenCount} — refine a busca
              </li>
            )}
          </ul>
        )}
      </PopoverContent>
    </Popover>
  );
}
