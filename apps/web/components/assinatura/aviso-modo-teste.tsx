import { TriangleAlert } from "lucide-react";
import { AVISO_DOWNLOAD_SEM_VALIDADE } from "@repo/contracts";

/**
 * O aviso de que a assinatura NÃO tem validade jurídica.
 *
 * 🔴 POR QUE ISTO É UM COMPONENTE, e não três textos parecidos.
 *
 * A feature 2.2 exige que **três** superfícies avisem quando
 * `SIGNATURE_ADAPTER` não é a Certillion real: o painel de assinatura, o badge
 * da lista de documentos e o download. Três cópias divergem — e o modo de
 * falha não é cosmético: a superfície que ficar para trás é a que entrega ao
 * médico um papel com aparência de válido. O `contexto` muda só a densidade
 * do texto; a AFIRMAÇÃO é a mesma em todos.
 *
 * ⚠️ Quem decide se ele aparece é o SERVIDOR (`modoTeste`, derivado de
 * `signatureProviders.certillion`), nunca o cliente. E `signatureProviders`
 * exige adapter certillion **e** as duas credenciais: "certillion sem
 * credencial" assina com tarja, e portanto avisa.
 *
 * ⚠️ Tokens: `border-warning/40 bg-surface-warning` + `text-text` é o padrão
 * de aviso já em uso em `appointment-dialog`, `management-panel` e
 * `imported-record-review`. Não invente par de cor — `warning-container` não
 * existe neste design system.
 */
export function AvisoModoTeste({
  contexto,
}: {
  contexto: "dialogo" | "painel" | "linha" | "download";
}) {
  if (contexto === "linha") {
    /* Espaço de um badge, ao lado de "Assinado ICP". Curto porque compete com
       o nome do documento numa fileira de 375px.
     *
     * ⚠️ `whitespace-nowrap` é MEDIDO, não estético (gate `conserta-design-ruim`
     * do sprint 2, bancada a 375px). Sem ele o badge era espremido pelos dois
     * irmãos e QUEBRAVA DENTRO DA PÍLULA: 2 linhas (38px de altura) com o kind
     * "Receita" e 3 linhas (54px) com "Pedido de exame" — uma pílula de 3
     * linhas ao lado de duas de 20px. Com o `nowrap` aqui e o `flex-wrap` no
     * grupo (documents-list.tsx), o badge cai inteiro para a linha de baixo:
     * 1 linha, 22px, em qualquer kind, e a fileira fica com altura CONSTANTE
     * (172px em vez de oscilar entre 160 e 176px). */
    return (
      <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-warning/40 bg-surface-warning px-2 py-0.5 text-xs font-medium text-text">
        <TriangleAlert aria-hidden className="size-3 text-warning-strong" strokeWidth={2} />
        Teste — sem validade
      </span>
    );
  }

  if (contexto === "download") {
    return (
      <p className="text-xs text-text">
        <TriangleAlert
          aria-hidden
          className="mr-1 inline size-3.5 text-warning-strong"
          strokeWidth={2}
        />
        {/* Mesma frase do toast, de `@repo/contracts` — este ramo existia com
            texto próprio e era a TERCEIRA cópia da mesma copy (achado A14). */}
        <strong className="font-semibold">{AVISO_DOWNLOAD_SEM_VALIDADE.titulo}.</strong>{" "}
        {AVISO_DOWNLOAD_SEM_VALIDADE.descricao}
      </p>
    );
  }

  return (
    <div
      /* `role="status"` e não `alert`: é uma condição permanente do ambiente,
         não um evento. `alert` interromperia o leitor de tela a cada render. */
      role="status"
      className="flex items-start gap-2 rounded-lg border border-warning/40 bg-surface-warning p-3 text-xs text-text"
    >
      <TriangleAlert
        aria-hidden
        className="mt-0.5 size-4 shrink-0 text-warning-strong"
        strokeWidth={2}
      />
      <span>
        <strong className="font-semibold">Modo de teste.</strong> As assinaturas
        feitas agora levam uma tarja de teste e{" "}
        {contexto === "dialogo"
          ? "não têm validade jurídica — servem para você conhecer o fluxo."
          : "não têm validade jurídica."}
      </span>
    </div>
  );
}
