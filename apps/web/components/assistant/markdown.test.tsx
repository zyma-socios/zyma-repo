import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { MarkdownRestrito } from "./markdown";
import { destinoAceitavel, parseBlocos, parseInline } from "./markdown-restrito";

/**
 * O MARKDOWN RESTRITO (Sprint 4, feature 4.3 — AC-4.3.5 e AC-4.3.8).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ O QUE ESTE ARQUIVO PROVA, E O QUE ELE **NÃO** PODE PROVAR
 *
 * Ele prova que `<script>` chega como texto. Mas a garantia de verdade não é
 * este teste: é o desenho — o renderizador produz ELEMENTOS REACT e nunca HTML,
 * então não existe caminho que transforme string em marcação. Um teste de XSS
 * sobre um renderizador que produz HTML e limpa depois prova só que a lista de
 * limpeza pegou AQUELE payload.
 *
 * Por isso há um caso que assere a AUSÊNCIA de `dangerouslySetInnerHTML` no
 * fonte: ele é a trava sobre o desenho, e os outros são a trava sobre o
 * comportamento. Os dois, porque quem acrescentar um `dangerouslySetInnerHTML`
 * um dia vai fazê-lo achando que sanitiza direito.
 */

afterEach(cleanup);

/* ═══════════════════════════════════════════════════════════════════════════
 * AC-4.3.5 — o que NÃO pode virar marcação
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("injeção vira TEXTO (AC-4.3.5, D109)", () => {
  it("@spec:AC-4.3.5 `<script>` aparece como texto, e nenhum script entra no DOM", () => {
    const { container } = render(
      <MarkdownRestrito texto={'Olha isto: <script>alert(1)</script> e pronto.'} />,
    );
    expect(container.querySelector("script")).toBeNull();
    expect(container.textContent).toContain("<script>alert(1)</script>");
  });

  it("@spec:AC-4.3.5 `<img onerror=…>` também é texto — não nasce imagem nenhuma", () => {
    /*
     * O `onerror` é o payload clássico porque não precisa de clique: basta a
     * imagem falhar. Se ele virasse elemento, executaria sozinho ao renderizar.
     */
    const { container } = render(
      <MarkdownRestrito texto={'<img src=x onerror="alert(1)"> fim'} />,
    );
    expect(container.querySelector("img")).toBeNull();
    expect(container.textContent).toContain('<img src=x onerror="alert(1)">');
  });

  it("@spec:AC-4.3.5 link `javascript:` perde o clique e vira texto literal", () => {
    /*
     * ☠️ O VETOR MAIS DIRETO QUE EXISTE AQUI, porque o destino é escolhido pelo
     * MODELO — e o conteúdo que alimenta o modelo inclui texto que um humano
     * digitou (nome de paciente, título de chamado). Basta a resposta conter
     * `[clique](javascript:…)`.
     */
    const { container } = render(
      <MarkdownRestrito texto="[clique aqui](javascript:alert(1))" />,
    );
    expect(container.querySelector("a")).toBeNull();
    expect(container.textContent).toContain("[clique aqui](javascript:alert(1))");
  });

  it("@spec:AC-4.3.5 `//outro.com` é recusado — parece relativo e não é", () => {
    // Protocol-relative: sai do domínio. Foi por essa porta que muita allowlist
    // de "começa com barra" vazou.
    expect(destinoAceitavel("//evil.com")).toBe(false);
    expect(destinoAceitavel("/pacientes/abc")).toBe(true);
    expect(destinoAceitavel("https://zymaclinic.com.br")).toBe(true);
    expect(destinoAceitavel("javascript:alert(1)")).toBe(false);
    expect(destinoAceitavel("data:text/html,<script>")).toBe(false);
  });

  it("☠️ não existe `dangerouslySetInnerHTML` no caminho de renderização", async () => {
    /*
     * A trava sobre o DESENHO, não sobre um payload. Enquanto esta linha valer,
     * os casos acima são consequência; no dia em que alguém a quebrar, eles
     * viram uma lista de payloads que por acaso foram testados.
     */
    const fs = await import("node:fs/promises");
    const url = await import("node:url");
    const path = await import("node:path");
    const aqui = path.dirname(url.fileURLToPath(import.meta.url));

    /*
     * ⚠️ OS COMENTÁRIOS SAEM ANTES DA BUSCA, e a primeira versão deste caso
     * reprovou por causa disso: o docblock do `markdown.tsx` diz, com todas as
     * letras, "NÃO EXISTE `dangerouslySetInnerHTML` AQUI" — e a asserção casou a
     * própria frase que promete o contrário do que ela procura.
     *
     * Engraçado, e a lição é séria: a trava tem de olhar CÓDIGO. Do outro jeito
     * ela ficaria vermelha para sempre, alguém a apagaria, e a garantia sumiria
     * junto com o teste que a incomodava.
     */
    const semComentarios = (fonte: string) =>
      fonte.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");

    for (const arquivo of ["markdown.tsx", "markdown-restrito.ts", "message-list.tsx"]) {
      const fonte = semComentarios(await fs.readFile(path.join(aqui, arquivo), "utf8"));
      expect(fonte, `${arquivo} passou a produzir HTML`).not.toContain(
        "dangerouslySetInnerHTML",
      );
    }
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
 * AC-4.3.8 — o que renderiza, e o que não
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("a formatação que ela usa (AC-4.3.8)", () => {
  it("@spec:AC-4.3.8 negrito, itálico e código inline viram elementos", () => {
    const { container } = render(
      <MarkdownRestrito texto="Você tem **4 consultas**, uma é *retorno*, e o código é `A12`." />,
    );
    expect(container.querySelector("strong")?.textContent).toBe("4 consultas");
    expect(container.querySelector("em")?.textContent).toBe("retorno");
    expect(container.querySelector("code")?.textContent).toBe("A12");
  });

  it("@spec:AC-4.3.8 lista vira `<ul>` com um `<li>` por item", () => {
    const { container } = render(
      <MarkdownRestrito texto={"Amanhã:\n\n- Maria às 9h\n- João às 10h\n- Ana às 11h"} />,
    );
    const itens = container.querySelectorAll("li");
    expect(itens.length).toBe(3);
    expect(itens[0]!.textContent).toBe("Maria às 9h");
  });

  it("@spec:AC-4.3.8 link interno vira `<a>` com o href montado pelo executor (D123)", () => {
    const { container } = render(
      <MarkdownRestrito texto="Está tudo na [agenda](/agenda)." />,
    );
    const a = container.querySelector("a");
    expect(a?.getAttribute("href")).toBe("/agenda");
    expect(a?.textContent).toBe("agenda");
    expect(a?.getAttribute("rel")).toContain("noreferrer");
  });

  it("@spec:AC-4.3.8 ☠️ CABEÇALHO não vira cabeçalho — sai o `#` cru", () => {
    /*
     * A D125 proíbe cabeçalho na voz dela, e o AC-4.4.5 mede que ela não o
     * produz. Esta é a SEGUNDA trava, e ela é deliberadamente FEIA: se a
     * assistente começar a produzir `#`, quem olhar a tela vê o caractere e
     * percebe. Uma interface que renderizasse o cabeçalho bonito disfarçaria a
     * quebra da decisão.
     */
    const { container } = render(<MarkdownRestrito texto={"# Resumo do mês\n\ntexto"} />);
    expect(container.querySelector("h1,h2,h3,h4,h5,h6")).toBeNull();
    expect(container.textContent).toContain("# Resumo do mês");
  });

  it("@spec:AC-4.3.8 ☠️ TABELA não vira tabela — saem os `|` crus", () => {
    const { container } = render(
      <MarkdownRestrito texto={"| Paciente | Hora |\n| --- | --- |\n| Maria | 9h |"} />,
    );
    expect(container.querySelector("table")).toBeNull();
    expect(container.textContent).toContain("| Paciente | Hora |");
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
 * O parser
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("o parser, nas bordas", () => {
  it("`código` primeiro: `**` dentro dele não vira negrito", () => {
    // Inverter a ordem faria "use `**kwargs`" virar negrito quebrado.
    const nos = parseInline("use `**kwargs` aqui");
    expect(nos.find((n) => n.tipo === "codigo")).toMatchObject({ valor: "**kwargs" });
    expect(nos.some((n) => n.tipo === "negrito")).toBe(false);
  });

  it("`**negrito**` antes de `*itálico*`", () => {
    // Sem a ordem, `**` é lido como dois itálicos vazios.
    const nos = parseInline("**forte**");
    expect(nos).toHaveLength(1);
    expect(nos[0]!.tipo).toBe("negrito");
  });

  it("a ocorrência mais à ESQUERDA vence, seja qual for o padrão", () => {
    /*
     * Aplicar os padrões em sequência sobre o texto inteiro produziria
     * aninhamento errado quando dois tipos se cruzam. Aqui o itálico vem
     * primeiro no texto e tem de sair primeiro na árvore.
     */
    const nos = parseInline("*um* e depois `dois`");
    expect(nos[0]!.tipo).toBe("italico");
    expect(nos.at(-1)!.tipo).toBe("codigo");
  });

  it("texto sem marcação nenhuma vira um nó de texto só", () => {
    expect(parseInline("nada aqui")).toEqual([{ tipo: "texto", valor: "nada aqui" }]);
  });

  it("string vazia não estoura e não vira bloco", () => {
    expect(parseInline("")).toEqual([]);
    expect(parseBlocos("")).toEqual([]);
    expect(parseBlocos("\n\n \n")).toEqual([]);
  });

  it("lista e parágrafo se separam sem linha em branco entre eles", () => {
    const blocos = parseBlocos("Amanhã:\n- Maria\n- João\nE mais nada.");
    expect(blocos.map((b) => b.tipo)).toEqual(["paragrafo", "lista", "paragrafo"]);
  });

  it("quebra de linha simples dentro do parágrafo é preservada", () => {
    // A assistente separa frases assim, e colapsar juntaria o que ela separou.
    render(<MarkdownRestrito texto={"primeira linha\nsegunda linha"} />);
    expect(screen.getByText(/primeira linha/).textContent).toContain("\n");
  });
});
