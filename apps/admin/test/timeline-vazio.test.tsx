import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Timeline } from "@/app/(admin)/clientes/[tenantId]/_components/timeline";
import type { TimelinePagina } from "@/lib/business-data-access";

/**
 * B100 — o beco cego da linha do tempo, e a razão de este arquivo existir.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ESTE TESTE NASCEU DE UM CONSERTO QUE FOI ANUNCIADO E NÃO ACONTECEU
 *
 * O gate de design abriu o B100 em 13/08/2026: paginar para um ponto sem
 * eventos renderizava ZERO links e ZERO botões. Quem chegasse ali por link
 * compartilhado ou URL favoritada com `?ate=` só saía pelo botão voltar do
 * navegador.
 *
 * O conserto foi anunciado, commitado e contado entre os treze achados fechados
 * da rodada. Eram doze. O script que aplicaria a mudança falhou antes de
 * escrever o arquivo, ninguém reconferiu, e o `BUGS.md` passou a AFIRMAR um
 * conserto inexistente — a mesma família do B70, que nasceu exatamente de
 * marcar "aplicada" sem aplicar.
 *
 * ⚠️ E passou porque `timeline.tsx` não tinha NENHUM teste de render. Nada podia
 * ficar vermelho. Foi um evaluator, dias depois, que reproduziu por render e
 * derrubou a afirmação.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * POR QUE CONTAR SAÍDAS, E NÃO PROCURAR UM TEXTO
 *
 * A pergunta que importa não é "existe o link 'Voltar ao mais recente'?" — essa
 * quebra quando alguém troca a redação e passa a dar falso negativo. A pergunta
 * é **"desta tela dá para sair?"**, e ela se responde contando elementos
 * navegáveis. Um teste que conta zero saídas descreve o defeito com precisão e
 * sobrevive a qualquer reescrita de texto.
 */

afterEach(cleanup);

const VAZIA: TimelinePagina = { eventos: [], temMais: false, proximoCursor: null };
const TENANT = "t_1";

/** Todo elemento pelo qual dá para sair da tela. */
const saidas = () => [...screen.queryAllByRole("link"), ...screen.queryAllByRole("button")];

describe("estado vazio da linha do tempo", () => {
  /**
   * O caso do B100: cheguei aqui por paginação, e não há nada mais antigo.
   * `temPaginaAnterior` é o que diz "você veio de algum lugar".
   */
  it("página vazia ALCANÇADA POR PAGINAÇÃO oferece caminho de volta", () => {
    render(<Timeline pagina={VAZIA} tenantId={TENANT} temPaginaAnterior />);

    expect(saidas().length).toBeGreaterThan(0);
  });

  it("e o caminho de volta aponta para a aba, sem cursor", () => {
    render(<Timeline pagina={VAZIA} tenantId={TENANT} temPaginaAnterior />);

    const volta = screen.getByRole("link");
    // Sem `?ate=`: voltar ao mais recente é justamente descartar o cursor que
    // levou ao ponto vazio.
    expect(volta.getAttribute("href")).toBe(`/clientes/${TENANT}?tab=historico`);
  });

  /**
   * O outro estado vazio, que NÃO é beco cego: a clínica não tem evento
   * nenhum. Aqui não há de onde voltar, e a ausência de saída é correta —
   * a pessoa chegou pela aba, e a aba está onde ela está.
   */
  it("clínica SEM evento nenhum não inventa link de volta", () => {
    render(<Timeline pagina={VAZIA} tenantId={TENANT} temPaginaAnterior={false} />);

    expect(saidas()).toHaveLength(0);
  });

  /**
   * ⚠️ AS DUAS FRASES PRECISAM SER DIFERENTES, e é acceptance criterion do
   * 10.3: "estado vazio que distingue 'nada aconteceu' de 'ainda não
   * registrávamos'". Achatar as duas faria a linha do tempo afirmar que a
   * clínica nunca fez nada quando o que houve foi paginar longe demais.
   */
  it("as duas frases de vazio são distintas", () => {
    render(<Timeline pagina={VAZIA} tenantId={TENANT} temPaginaAnterior />);
    const doFim = screen.getByText(/não há eventos mais antigos/i);

    cleanup();
    render(<Timeline pagina={VAZIA} tenantId={TENANT} temPaginaAnterior={false} />);
    const semNada = screen.getByText(/nenhum evento registrado/i);

    expect(doFim.textContent).not.toBe(semNada.textContent);
  });

  /**
   * O aviso de que o registro de assinatura começou na entrada da
   * funcionalidade só faz sentido na PRIMEIRA página: quem paginou para trás
   * já leu, e repeti-lo no fim da lista sugere que o corte é ali.
   */
  it("o aviso de início aparece só na primeira página", () => {
    render(<Timeline pagina={VAZIA} tenantId={TENANT} temPaginaAnterior={false} />);
    expect(screen.getByText(/começa na data em que esta funcionalidade entrou/i)).toBeDefined();

    cleanup();
    render(<Timeline pagina={VAZIA} tenantId={TENANT} temPaginaAnterior />);
    expect(screen.queryByText(/começa na data em que esta funcionalidade entrou/i)).toBeNull();
  });
});
