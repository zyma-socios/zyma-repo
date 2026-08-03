import Link from "next/link";
import { SearchX } from "lucide-react";
import { Button } from "@repo/ui/button";
import { EmptyState } from "@/components/dashboard/empty-state";

export const metadata = { title: "Chamado não encontrado" };

/**
 * 404 DO CHAMADO — dentro do AppShell, ao contrário da 404 raiz.
 *
 * A copy é deliberadamente IGUAL nos três casos que levam até aqui (o chamado
 * não existe · é de outra clínica · o seu papel não o vê, D45). "Você não tem
 * permissão para ver este chamado" seria uma confirmação de que ele existe — e
 * numa clínica pequena isso já diz quem abriu o quê.
 */
export default function ChamadoNaoEncontrado() {
  return (
    <EmptyState
      icon={<SearchX strokeWidth={1.5} />}
      title="Chamado não encontrado"
      description="Este chamado não existe ou não está na sua lista. Confira o endereço ou volte para os seus chamados."
      action={
        <Button asChild size="md">
          <Link href="/suporte">Ver meus chamados</Link>
        </Button>
      }
    />
  );
}
