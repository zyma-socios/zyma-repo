import { BadgeCheck, TriangleAlert } from "lucide-react";
import { signatureCallbackErrorMessage } from "@repo/contracts";

/**
 * O QUE O MÉDICO VÊ AO VOLTAR DO PROVEDOR DE CERTIFICADO.
 *
 * O callback redireciona para `/encontros` com `?assinatura=conectada` ou
 * `?assinatura=erro&motivo=<...>`, e este componente traduz os dois.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ POR QUE ISTO É UM COMPONENTE, e não JSX solto dentro da página
 *
 * Achado A4 do gate `testar-sistema:features`: com a renderização inline na
 * `encontros/page.tsx`, **desligar o bloco inteiro deixava 58 casos verdes**.
 * Nenhuma suíte renderiza aquela página — ela é um Server Component que pede
 * contexto de app, banco sob tenant e paginação, e montá-la num teste custa
 * mais do que ela vale.
 *
 * Eu tinha testado a TRADUÇÃO (`signatureCallbackErrorMessage`) e lido
 * "AC-2.2.2 coberto". Traduzir e ENTREGAR são coisas diferentes, e o critério
 * fala da segunda: *"os motivos de falha aparecem para o usuário"*.
 *
 * Extraindo, a decisão e a renderização passam a morar num componente que um
 * teste monta de verdade, com DOM real. É a régua deste sprint inteiro: a
 * trava vai onde a DECISÃO é tomada, não no consumidor.
 *
 * ⚠️ Devolve `null` quando não há nada a dizer — inclusive para `motivo`
 * desconhecido, que é a trava contra ecoar a query string na página.
 */
export function AvisoRetornoDoPsc({
  assinatura,
  motivo,
}: {
  assinatura?: string;
  motivo?: string;
}) {
  if (assinatura === "conectada") {
    return (
      <div
        role="status"
        className="flex items-start gap-2 rounded-lg border border-primary/40 bg-surface-2 p-3 text-sm text-text"
      >
        <BadgeCheck
          aria-hidden
          className="mt-0.5 size-4 shrink-0 text-primary"
          strokeWidth={2}
        />
        <span>Certificado conectado. Você já pode assinar os documentos.</span>
      </div>
    );
  }

  if (assinatura !== "erro") return null;

  /*
   * 🔴 `null` para motivo desconhecido, e isto é trava de SEGURANÇA: ecoar o
   * `?motivo=` cru seria conteúdo controlado pelo cliente renderizado como se
   * fosse nosso.
   */
  const mensagem = signatureCallbackErrorMessage(motivo);
  if (!mensagem) return null;

  return (
    <div
      /* `alert` e não `status`: é a consequência da última ação do médico —
         ele acabou de voltar de outro site. ⚠️ Limite honesto, medido pelo
         gate de acessibilidade: como isto vem no primeiro byte do HTML, a
         região viva não dispara; o papel ajuda quem navega por regiões, não
         quem espera ser interrompido. */
      role="alert"
      className="flex items-start gap-2 rounded-lg border border-danger/40 bg-surface-2 p-3 text-sm text-text"
    >
      <TriangleAlert
        aria-hidden
        className="mt-0.5 size-4 shrink-0 text-danger"
        strokeWidth={2}
      />
      <span>
        <strong className="font-semibold">Não foi possível conectar o certificado.</strong>{" "}
        {mensagem}
      </span>
    </div>
  );
}
