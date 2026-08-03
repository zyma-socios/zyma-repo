import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { Badge } from "@repo/ui/badge";
import { PageHeader } from "@/components/dashboard/page-header";
import {
  SUPPORT_CATEGORY_LABEL,
  SUPPORT_STATUS_BADGE,
  SUPPORT_STATUS_LABEL,
} from "./support-labels";

/**
 * CABEÇALHO DA THREAD (`/suporte/[ticketId]`) — a SEGUNDA saída do assunto.
 *
 * A página é um RSC async que abre sessão e toca o banco, então não é ela que
 * roda aqui: o que roda é a COMPOSIÇÃO que ela monta com o assunto vindo do
 * banco — `PageHeader` com `title={thread.subject}` e o mesmo assunto repetido
 * no último item do breadcrumb. Se a composição mudar na página, este arquivo
 * precisa mudar junto, e é de propósito: ele existe para segurar o contrato de
 * "assunto é texto livre e sai escapado", não a árvore de componentes.
 *
 * Por que a thread e não só o card: o card mostra o assunto uma vez; a thread o
 * mostra DUAS (h1 e breadcrumb), e uma superfície esquecida é o suficiente. Foi
 * exatamente essa a lacuna que o gate de segurança encontrou — corpo coberto,
 * assunto não.
 */

/** O assunto como ele chega do banco: exatamente o que a pessoa digitou. */
const PAYLOAD = '<img src=x onerror="window.__xss=1">Não consigo salvar';

function renderCabecalho(subject: string) {
  return render(
    <PageHeader
      breadcrumbs={[{ label: "Suporte", href: "/suporte" }, { label: subject }]}
      title={subject}
      description={
        <span>
          <Badge variant={SUPPORT_STATUS_BADGE.RESPONDIDO}>
            {SUPPORT_STATUS_LABEL.RESPONDIDO}
          </Badge>
          <span>
            {SUPPORT_CATEGORY_LABEL.PROBLEMA} · aberto em 23 de julho · 21:30
          </span>
        </span>
      }
    />,
  );
}

describe("assunto no cabeçalho da thread", () => {
  it("não vira elemento no DOM em nenhuma das duas saídas", () => {
    const { container } = renderCabecalho(PAYLOAD);

    /*
     * A asserção é sobre o DOM, não sobre a string de HTML. Serializado, um
     * NÓ DE TEXTO com aspas dentro continua mostrando `onerror="…"` — escapar
     * `<` e `>` já bastou para o navegador nunca ter criado elemento nenhum, e
     * procurar a substring reprovaria o comportamento correto.
     */
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("[onerror]")).toBeNull();
    expect(container.querySelectorAll("script")).toHaveLength(0);
  });

  it("continua legível como texto, no h1 e no breadcrumb", () => {
    renderCabecalho(PAYLOAD);

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(PAYLOAD);
    // Duas ocorrências do mesmo texto: o h1 e o último item da trilha.
    expect(screen.getAllByText(PAYLOAD)).toHaveLength(2);
  });

  it("aspas e ângulos no assunto não escapam do atributo do breadcrumb", () => {
    const { container } = renderCabecalho('" onmouseover="window.__xss=1');
    expect(container.querySelector("[onmouseover]")).toBeNull();
  });

  /**
   * O assunto NÃO pode virar link. O breadcrumb do assunto é a página atual e
   * nasce sem `href`; um `<a>` fabricado pelo texto do usuário seria destino
   * escolhido por quem escreveu o chamado.
   */
  it("assunto com marcação de link não produz link nenhum", () => {
    renderCabecalho('</span><a href="https://mau.test">clique aqui</a>');
    const links = screen.getAllByRole("link");
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveAttribute("href", "/suporte");
  });
});
