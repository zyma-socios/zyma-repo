import { ShieldCheck, PenLine } from "lucide-react";
import { ZymaLogo } from "@/components/brand/zyma-logo";
import { ThemeToggle } from "@/components/theme-toggle";
import { MolecularBackdrop } from "./molecular-backdrop";

/**
 * Casca das telas de auth/onboarding (handoff §Layout):
 * ≥1024px split-screen — brand panel decorativo à esquerda, form à direita;
 * <1024px só a coluna do form, com o grafismo como detalhe sutil no fundo.
 */
export function AuthShell({ children }: { children: React.ReactNode }) {
  // Destino do logo (B18): "/" devolveria ao onboarding (quem não tem clínica é
  // mandado de volta), então o único destino sem loop é o site institucional.
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL;
  return (
    <div className="grid min-h-dvh lg:grid-cols-2">
      {/* Brand panel — decorativo (aria-hidden): o conteúdo real é o form. */}
      <aside
        aria-hidden="true"
        className="relative hidden flex-col justify-between overflow-hidden bg-primary p-10 text-on-primary lg:flex dark:bg-surface dark:text-text"
      >
        <MolecularBackdrop />
        <ZymaLogo className="relative h-10 w-auto self-start text-on-primary dark:text-primary" />
        <div className="relative max-w-md pb-6">
          <p className="text-4xl font-extrabold leading-[1.05] tracking-tight">
            Menos tela, mais paciente.
          </p>
          <p className="mt-4 text-lg leading-relaxed opacity-85">
            O prontuário se escreve durante a consulta: você revisa e aprova.
          </p>
          <div className="mt-6 flex flex-wrap gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-current/25 bg-current/10 px-3 py-1.5 text-xs font-semibold">
              <ShieldCheck aria-hidden className="size-3.5" strokeWidth={2} />
              LGPD
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-current/25 bg-current/10 px-3 py-1.5 text-xs font-semibold">
              <PenLine aria-hidden className="size-3.5" strokeWidth={2} />A
              autoria é sempre do profissional
            </span>
          </div>
        </div>
      </aside>

      {/* Coluna do formulário */}
      <div className="relative flex flex-col">
        <div aria-hidden className="absolute inset-0 text-primary lg:hidden">
          <MolecularBackdrop subtle />
        </div>
        <header className="relative flex items-center justify-between p-6">
          {siteUrl ? (
            <a
              href={siteUrl}
              aria-label="Zyma — ir para o site"
              className="rounded-sm text-primary lg:invisible focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
            >
              <ZymaLogo title="Zyma" className="h-8 w-auto" />
            </a>
          ) : (
            <ZymaLogo title="Zyma" className="h-8 w-auto text-primary lg:invisible" />
          )}
          <ThemeToggle />
        </header>
        <main className="relative flex flex-1 items-start justify-center px-6 pb-16 pt-4 sm:items-center sm:pt-0">
          <div className="w-full max-w-[400px]">{children}</div>
        </main>
      </div>
    </div>
  );
}
