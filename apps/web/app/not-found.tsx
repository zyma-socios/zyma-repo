import Link from "next/link";
import { MolecularBackdrop, ZymaLogo } from "@repo/ui/brand";
import { Button } from "@repo/ui/button";

export const metadata = { title: "Página não encontrada" };

/**
 * 404 do app (Épico 13, Bloco 2.2). Renderiza no nível raiz (fora do grupo
 * (app)), então é autossuficiente — sem AppShell. Mesmo tom da 404 do site,
 * adaptada para quem já está dentro: caminhos úteis do dashboard.
 */
export default function NotFound() {
  return (
    <div className="relative flex min-h-dvh flex-col items-center justify-center overflow-hidden bg-bg px-4 py-20 text-text">
      <div aria-hidden className="absolute inset-0 text-primary">
        <MolecularBackdrop subtle />
      </div>
      <div className="relative flex max-w-md flex-col items-center gap-4 text-center">
        <ZymaLogo title="Zyma" className="h-8 w-auto text-primary" />
        <p className="mt-2 text-6xl font-extrabold tracking-tight text-primary">404</p>
        <h1 className="text-2xl font-bold">Não encontramos esta página</h1>
        <p className="text-text-2">
          O endereço pode ter mudado ou o item não existe mais. Volte para um
          lugar conhecido do sistema.
        </p>
        <div className="mt-2 flex flex-wrap justify-center gap-3">
          <Button asChild>
            <Link href="/">Ir para o início</Link>
          </Button>
          <Button asChild variant="secondary">
            <Link href="/agenda">Agenda</Link>
          </Button>
          <Button asChild variant="secondary">
            <Link href="/pacientes">Pacientes</Link>
          </Button>
        </div>
      </div>
    </div>
  );
}
