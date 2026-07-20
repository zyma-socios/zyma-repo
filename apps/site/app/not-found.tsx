import Link from "next/link";
import { MolecularBackdrop } from "@repo/ui/brand";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";

/** 404 do site (Épico 10): mensagem curta + caminhos de volta. */
export default function NotFound() {
  return (
    <div className="flex min-h-dvh flex-col bg-bg text-text">
      <SiteHeader />
      <main className="relative flex flex-1 items-center justify-center overflow-hidden px-4 py-20">
        <div aria-hidden className="absolute inset-0 text-primary">
          <MolecularBackdrop subtle />
        </div>
        <div className="relative flex max-w-md flex-col items-center gap-4 text-center">
          <p className="text-6xl font-extrabold tracking-tight text-primary">404</p>
          <h1 className="text-2xl font-bold">Esta página não existe</h1>
          <p className="text-text-2">
            O endereço pode ter mudado. Volte para o início ou veja os planos.
          </p>
          <div className="mt-2 flex flex-wrap justify-center gap-3">
            <Link
              href="/"
              className="rounded-sm bg-primary px-5 py-2.5 text-sm font-semibold text-on-primary transition-colors hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
            >
              Ir para o início
            </Link>
            <Link
              href="/planos"
              className="rounded-sm border border-primary px-5 py-2.5 text-sm font-semibold text-primary transition-colors hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
            >
              Ver planos
            </Link>
          </div>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
