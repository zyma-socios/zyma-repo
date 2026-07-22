"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Link2, Plus, Search, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@repo/ui/button";
import { cn } from "@repo/ui/cn";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@repo/ui/dialog";
import { Input } from "@repo/ui/input";
import { Label } from "@repo/ui/label";
import { createUserLink, deleteUserLink } from "@/lib/actions/links";

export interface QuickLink {
  id: string;
  label: string;
  url: string;
}

/**
 * Links úteis — faixa compacta em carrossel horizontal (entre as ações e a
 * agenda do dia): pills pequenas, busca por ícone e "+" para cadastrar.
 */
export function QuickLinks({ links }: { links: QuickLink[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [label, setLabel] = useState("");
  const [url, setUrl] = useState("");
  const [pending, setPending] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return links;
    return links.filter(
      (l) => l.label.toLowerCase().includes(q) || l.url.toLowerCase().includes(q),
    );
  }, [links, query]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setPending(true);
    const res = await createUserLink({ label, url });
    setPending(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success(`Link "${label}" adicionado.`);
    setLabel("");
    setUrl("");
    setOpen(false);
    router.refresh();
  }

  async function remove(link: QuickLink) {
    const res = await deleteUserLink(link.id);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success(`Link "${link.label}" removido.`);
    router.refresh();
  }

  return (
    <section aria-label="Links úteis" className="flex min-w-0 items-center gap-2">
      <span className="inline-flex shrink-0 items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.08em] text-muted">
        <Link2 aria-hidden className="size-3.5" strokeWidth={2} />
        Links
      </span>

      {/* Busca embutida: ícone → mini input. */}
      {searchOpen ? (
        <span className="relative shrink-0">
          <Input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === "Escape" && (setSearchOpen(false), setQuery(""))}
            aria-label="Buscar nos links úteis"
            placeholder="Buscar link…"
            className="h-8 w-36 rounded-full pl-3 pr-8 text-xs"
          />
          <button
            type="button"
            aria-label="Fechar busca de links"
            onClick={() => {
              setSearchOpen(false);
              setQuery("");
            }}
            className="absolute right-1 top-1/2 inline-flex size-6 -translate-y-1/2 items-center justify-center rounded-full text-muted hover:text-text focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
          >
            <X aria-hidden className="size-3" strokeWidth={2} />
          </button>
        </span>
      ) : (
        links.length > 0 && (
          <button
            type="button"
            aria-label="Buscar nos links úteis"
            onClick={() => setSearchOpen(true)}
            className="relative toque-44 inline-flex size-8 shrink-0 items-center justify-center rounded-full border border-border text-muted transition-colors hover:border-primary/40 hover:text-primary focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
          >
            <Search aria-hidden className="size-3.5" strokeWidth={2} />
          </button>
        )
      )}

      {/* Carrossel de pills. */}
      <ul className="flex min-w-0 flex-1 snap-x items-center gap-2 overflow-x-auto py-1">
        {visible.length === 0 && (
          <li className="text-xs text-muted">
            {links.length === 0
              ? "Adicione atalhos do seu dia a dia (convênios, memed, protocolos…)."
              : "Nenhum link encontrado."}
          </li>
        )}
        {visible.map((link) => (
          <li key={link.id} className="group relative shrink-0 snap-start">
            <a
              href={link.url}
              target="_blank"
              rel="noopener noreferrer"
              title={link.url}
              className={cn(
                "inline-flex h-8 items-center gap-1.5 rounded-full border border-border bg-surface pl-3 pr-3 text-xs font-semibold text-text-2 transition-[color,border-color,transform] duration-150",
                "hover:-translate-y-0.5 hover:border-primary/40 hover:text-primary active:translate-y-0 motion-reduce:hover:translate-y-0",
                "focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring",
                "group-hover:pr-7",
              )}
            >
              <Link2 aria-hidden className="size-3" strokeWidth={2} />
              {link.label}
            </a>
            <button
              type="button"
              aria-label={`Remover link ${link.label}`}
              onClick={() => remove(link)}
              className="absolute right-1 top-1/2 hidden size-6 -translate-y-1/2 items-center justify-center rounded-full text-muted hover:text-danger focus-visible:flex focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring group-hover:inline-flex"
            >
              <Trash2 aria-hidden className="size-3" strokeWidth={2} />
            </button>
          </li>
        ))}
      </ul>

      <button
        type="button"
        aria-label="Adicionar link útil"
        onClick={() => setOpen(true)}
        className="relative toque-44 inline-flex size-8 shrink-0 items-center justify-center rounded-full border border-dashed border-border text-muted transition-colors hover:border-primary hover:text-primary focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
      >
        <Plus aria-hidden className="size-4" strokeWidth={2} />
      </button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Adicionar link útil</DialogTitle>
            <DialogDescription>Um atalho pessoal que fica no seu Início.</DialogDescription>
          </DialogHeader>
          <form onSubmit={submit} className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="link-label">Nome</Label>
              <Input
                id="link-label"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="Ex.: Memed"
                maxLength={60}
                required
                autoFocus
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="link-url">Endereço</Label>
              <Input
                id="link-url"
                type="url"
                inputMode="url"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://memed.com.br"
                required
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
                Cancelar
              </Button>
              <Button type="submit" loading={pending}>
                Adicionar link
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </section>
  );
}
