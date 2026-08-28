// @vitest-environment jsdom
import { readFileSync, readdirSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { TooltipProvider } from "@repo/ui/tooltip";

/**
 * A METADE CLIENTE DE **"NENHUM CAMINHO DE DOWNLOAD DEIXA O MÉDICO SEM
 * RESPOSTA"** — achado 🔴 de dois gates independentes da 3ª rodada do sprint 3
 * da `SPEC-ICP-CERTILLION` (`conserta-design-ruim` achado 1 · `acessibilidade`
 * A10).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ A TRAVA VAI ONDE A DECISÃO É TOMADA — E AQUI SÃO DUAS DECISÕES
 *
 * `download-nunca-fica-mudo.test.ts` prova a metade SERVIDOR: a action resolve
 * sempre. Uma trava só ali deixaria a outra ponta livre, e a outra ponta é uma
 * decisão de verdade: `onClick={() => download(…)}` **descarta a promessa**.
 * Quem decide se o médico lê alguma coisa quando ela rejeita é a superfície.
 *
 * E ela rejeita de um jeito que a bancada do servidor **não consegue
 * representar**: server action que falha ANTES de chegar ao servidor (rede
 * caiu, deploy trocou no meio, resposta não desserializa). Aí não existe
 * `{ ok: false }` que chegue — existe uma promessa rejeitada e um botão mudo.
 *
 * Medido no navegador pelo gate, com o clique dado no código antigo:
 *
 *     toasts no DOM                     : 0
 *     classe / texto / `disabled` do botão : inalterados
 *     `unhandledrejection`              : 1
 *
 * 🔴 O preço: essa é a lista que o aviso da emissão manda usar (*"baixe pela
 * lista de documentos"*). Sem resposta, o médico conclui que não saiu nada e
 * emite a SEGUNDA receita sobre o mesmo ato clínico — sem exclusão (invariante
 * 4), sem backfill (D56), sem reescrita do PDF assinado (invariante 6).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ O DOMÍNIO É UMA GRADE, E ELE SE DESCOBRE — NÃO SE ESCREVE À MÃO
 *
 * A regra irmã do `AGENTS.md` (B442): *a trava afirma sobre TODO o domínio,
 * nunca sobre um ponto*, e o modo de falhar é a CRUZ — cobrir superfície A no
 * desfecho 1 e superfície B no desfecho 2, deixando o par que importa sem
 * ninguém. Então aqui é **{toda superfície} × {todo desfecho}**, completo:
 *
 *   desfechos: a action REJEITA · devolve `{ ok:false }` · devolve `ok` sem
 *              `data` · devolve sucesso (a ÂNCORA)
 *
 * ⚠️ E a lista de superfícies **não é minha**: o caso `META` abaixo varre o
 * fonte de `apps/web` atrás de quem importa `getDocumentUrl` e exige que o
 * conjunto encontrado seja EXATAMENTE o coberto aqui. Superfície nova nasce
 * vermelha até entrar na tabela — que é o contrário de uma lista escrita à mão,
 * a qual envelhece em silêncio (*"lista de endereços num prompt é PISTA, nunca
 * INVENTÁRIO"*).
 *
 * ⚠️ **FUROS DECLARADOS** (o `AGENTS.md` exige de toda trava por varredura):
 *
 *  1. **A varredura do META casa o SÍMBOLO no fonte.** Uma superfície que
 *     alcançasse a action por reexport com outro nome, ou por `import()`
 *     dinâmico com string montada, não seria vista. Nenhuma existe hoje —
 *     conferido no mesmo `grep` que produziu a tabela.
 *  2. **Escopo `apps/web`.** A action é `"use server"` deste app; outro app não
 *     a importa, e o compilador reprovaria se tentasse.
 *  3. **jsdom não decide o que é do navegador** (regra permanente). Por isso o
 *     que se afirma aqui é o que jsdom representa com honestidade — que um
 *     toast FOI EMITIDO e que `window.open` não foi chamado —, e não foco,
 *     visibilidade ou pintura. O `unhandledrejection` do navegador é sintoma;
 *     a propriedade é a resposta ao médico.
 *
 * ⚠️ **Não casa COPY.** Afirma que existe texto e que ele não é vocabulário de
 * dev. Casar frase quebra no dia em que a copy melhorar (B421/D158).
 *
 * ⚠️ **Sem tag `@spec:`**: a SPEC não tem acceptance criterion para esta
 * janela, e tag apontando para um criterion que fala de outra coisa é cobertura
 * falsa (B424).
 */

/** O que a action devolve (ou faz) neste caso. */
type Desfecho =
  | { tipo: "rejeita" }
  | { tipo: "recusa"; error: string }
  | { tipo: "ok-sem-data" }
  | { tipo: "sucesso"; url: string };

interface Registro {
  /** O que o médico leu, por canal. */
  toasts: { canal: string; texto: string }[];
  /** Para onde o médico foi mandado. */
  aberturas: unknown[];
}

/**
 * Uma superfície de download: como montá-la e como clicar em "baixar" nela.
 *
 * ⚠️ `arquivo` é o que o caso META cruza com o fonte. Ele não é decoração.
 */
interface Superficie {
  nome: string;
  arquivo: string;
  montar(): Promise<void>;
  /** O controle que dispara o download, já dentro da árvore renderizada. */
  clicar(): void;
}

const DOC = {
  id: "d1",
  kind: "RECEITA" as const,
  title: "Receita",
  createdAtISO: "2026-08-25T12:00:00.000Z",
  patientId: "p1",
  patientName: "Maria Aparecida da Silva",
  issuerName: "Dra. Ana Souza",
  sessionId: null,
  signed: false,
  signatureAdapter: null,
};

/**
 * Instala os dublês e devolve o registro do que o médico percebeu.
 *
 * `vi.resetModules()` antes de cada montagem: sem ele o segundo caso importa o
 * componente já ligado aos dublês do primeiro e mede o NADA.
 */
async function bancada(desfecho: Desfecho): Promise<Registro> {
  cleanup();
  vi.resetModules();

  const registro: Registro = { toasts: [], aberturas: [] };

  vi.doMock("sonner", () => ({
    toast: {
      success: (texto: string) => registro.toasts.push({ canal: "success", texto }),
      error: (texto: string) => registro.toasts.push({ canal: "error", texto }),
      warning: (texto: string) => registro.toasts.push({ canal: "warning", texto }),
      info: (texto: string) => registro.toasts.push({ canal: "info", texto }),
    },
  }));

  vi.doMock("next/navigation", () => ({
    useRouter: () => ({ refresh: () => {}, push: () => {}, replace: () => {} }),
    usePathname: () => "/documentos",
    useSearchParams: () => new URLSearchParams(),
  }));

  vi.doMock("@/lib/actions/documents", () => ({
    issueDocument: vi.fn(),
    getDocumentUrl: async () => {
      switch (desfecho.tipo) {
        case "rejeita":
          /* ☠️ O caso do achado. A mensagem carrega vocabulário de dev de
             propósito: se a superfície a jogar na tela, o `expect` reprova. */
          throw new Error("TypeError: Failed to fetch — POST /encontros (server action)");
        case "recusa":
          return { ok: false, error: desfecho.error };
        case "ok-sem-data":
          return { ok: true };
        case "sucesso":
          return { ok: true, data: { url: desfecho.url } };
      }
    },
  }));

  vi.stubGlobal("open", (...args: unknown[]) => {
    registro.aberturas.push(args);
    return null;
  });

  return registro;
}

/**
 * AS SUPERFÍCIES. A tabela é conferida contra o fonte pelo caso META.
 *
 * `DocumentsList` aparece DUAS vezes de propósito: ela é montada em
 * `/documentos` (variante completa) e na aba Documentos da ficha do paciente
 * (`variant="compact"`), e as duas variantes desenham fileiras diferentes. O
 * botão é o mesmo código, mas quem afirma isso sem medir está supondo.
 */
const SUPERFICIES: Superficie[] = [
  {
    nome: "/documentos — DocumentsList (variante completa)",
    arquivo: "components/documents/documents-list.tsx",
    async montar() {
      const { DocumentsList } = await import("@/components/documents/documents-list");
      /* O `TooltipProvider` vem do `AppShell` na vida real (o `InfoHint` da
         lista o exige) — montá-lo aqui reproduz a árvore, não a contorna. */
      render(
        <TooltipProvider>
          <DocumentsList documents={[DOC] as never} total={1} page={1} totalPages={1} />
        </TooltipProvider>,
      );
    },
    clicar() {
      fireEvent.click(screen.getByRole("button", { name: /baixar/i }));
    },
  },
  {
    nome: "ficha do paciente — DocumentsList (variant=compact)",
    arquivo: "components/documents/documents-list.tsx",
    async montar() {
      const { DocumentsList } = await import("@/components/documents/documents-list");
      render(
        <TooltipProvider>
          <DocumentsList documents={[DOC] as never} variant="compact" />
        </TooltipProvider>,
      );
    },
    clicar() {
      fireEvent.click(screen.getByRole("button", { name: /baixar/i }));
    },
  },
  {
    nome: "revisão do encontro — DocumentsPanel",
    arquivo: "components/scribe/documents-panel.tsx",
    async montar() {
      const { DocumentsPanel } = await import("@/components/scribe/documents-panel");
      render(
        <DocumentsPanel
          sessionId="s1"
          patientId="p1"
          entryId="e1"
          structured={{} as never}
          documents={[DOC] as never}
          enabled
          encounterType={"CONSULTA" as never}
        />,
      );
    },
    clicar() {
      fireEvent.click(screen.getByRole("button", { name: /baixar/i }));
    },
  },
];

/** Vocabulário que o médico com paciente na frente não pode ler na tela. */
const JARGAO = [
  "TypeError",
  "Failed to fetch",
  "server action",
  "undefined",
  "[object Object]",
  "Error:",
];

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("toda superfície de download responde ao médico", () => {
  /**
   * ☠️ META — É ELE QUE IMPEDE ESTE ARQUIVO DE VIRAR UMA CRUZ.
   *
   * A tabela acima é minha; o conjunto de superfícies é do CÓDIGO. Este caso
   * cruza os dois: se alguém acrescentar uma quarta tela que baixa documento e
   * não a cobrir aqui, o arquivo fica vermelho. Sem ele, a próxima superfície
   * nasce descoberta e ninguém é avisado — que é exatamente como esta nasceu.
   */
  it("META: a tabela cobre TODO arquivo de apps/web que importa getDocumentUrl", () => {
    const raiz = resolve(__dirname, "..");

    const varrer = (dir: string, achados: string[] = []): string[] => {
      for (const entrada of readdirSync(dir, { withFileTypes: true })) {
        const caminho = join(dir, entrada.name);
        if (entrada.isDirectory()) {
          if (["node_modules", ".next", "test", ".turbo"].includes(entrada.name)) continue;
          varrer(caminho, achados);
        } else if (/\.tsx?$/.test(entrada.name) && !/\.test\.tsx?$/.test(entrada.name)) {
          if (readFileSync(caminho, "utf8").includes("getDocumentUrl")) {
            achados.push(relative(raiz, caminho).replace(/\\/g, "/"));
          }
        }
      }
      return achados;
    };

    const noFonte = new Set(
      varrer(raiz).filter((f) => !f.startsWith("lib/actions/")), // a action é a origem, não superfície
    );
    const naTabela = new Set(SUPERFICIES.map((s) => s.arquivo));

    /* ÂNCORA: varredura que não acha nada passaria por VÁCUO nos dois sentidos. */
    expect(noFonte.size).toBeGreaterThan(0);
    expect([...noFonte].sort()).toEqual([...naTabela].sort());
  });

  for (const s of SUPERFICIES) {
    /**
     * ÂNCORA por superfície. Sem ela, um seletor que não acha o botão deixaria
     * os casos de falha "passando" por não terem clicado em nada.
     */
    it(`ÂNCORA: ${s.nome} — o caminho feliz abre o arquivo`, async () => {
      const r = await bancada({ tipo: "sucesso", url: "https://bucket.exemplo/x.pdf" });
      await s.montar();
      s.clicar();

      await waitFor(() => expect(r.aberturas).toHaveLength(1));
      expect(r.aberturas[0]).toEqual(["https://bucket.exemplo/x.pdf", "_blank", "noopener"]);
    });

    it(`${s.nome} — a action REJEITANDO ainda deixa o médico com resposta`, async () => {
      const r = await bancada({ tipo: "rejeita" });
      await s.montar();
      s.clicar();

      /* 1. O médico LÊ alguma coisa. É a propriedade inteira. */
      await waitFor(() => expect(r.toasts.length).toBeGreaterThan(0));

      /* 2. E o que ele lê é para ele. */
      const texto = r.toasts.map((t) => t.texto).join(" | ");
      expect(texto.trim().length).toBeGreaterThan(0);
      for (const jargao of JARGAO) expect(texto).not.toContain(jargao);

      /* 3. Ninguém é mandado a um destino que não existe. */
      expect(r.aberturas).toHaveLength(0);
    });

    it(`${s.nome} — a recusa da action chega ao médico com o texto DELA`, async () => {
      const frase = "O download de documentos está indisponível nesta clínica.";
      const r = await bancada({ tipo: "recusa", error: frase });
      await s.montar();
      s.clicar();

      await waitFor(() => expect(r.toasts.length).toBeGreaterThan(0));
      expect(r.toasts.map((t) => t.texto).join(" | ")).toContain(frase);
      expect(r.aberturas).toHaveLength(0);
    });

    it(`${s.nome} — "ok" sem URL não vira aba em branco nem silêncio`, async () => {
      const r = await bancada({ tipo: "ok-sem-data" });
      await s.montar();
      s.clicar();

      await waitFor(() => expect(r.toasts.length).toBeGreaterThan(0));
      const texto = r.toasts.map((t) => t.texto).join(" | ");
      expect(texto.trim().length).toBeGreaterThan(0);
      for (const jargao of JARGAO) expect(texto).not.toContain(jargao);
      /* `window.open(undefined)` abre uma aba em branco no navegador — mandar o
         médico para lugar nenhum é a forma silenciosa do mesmo beco. */
      expect(r.aberturas).toHaveLength(0);
    });
  }

  /**
   * 🔴 A SEGUNDA CARA DO SILÊNCIO, e ela é só de `documents-list`: o botão
   * ficava preso em `loading` para sempre, porque `setBusyId(null)` vinha
   * DEPOIS do `await` que rejeitava. Resposta nenhuma E nenhuma segunda
   * tentativa possível.
   *
   * ⚠️ Afere o estado ARIA do botão, não a classe: classe é forma, e quem lê
   * por leitor de tela não vê classe nenhuma.
   */
  it("na lista, o botão destrava depois da falha — dá para tentar de novo", async () => {
    const r = await bancada({ tipo: "rejeita" });
    const { DocumentsList } = await import("@/components/documents/documents-list");
    render(
      <TooltipProvider>
        <DocumentsList documents={[DOC] as never} total={1} page={1} totalPages={1} />
      </TooltipProvider>,
    );

    const botao = screen.getByRole("button", { name: /baixar/i });
    fireEvent.click(botao);
    await waitFor(() => expect(r.toasts.length).toBeGreaterThan(0));

    await waitFor(() => {
      const atual = screen.getByRole("button", { name: /baixar/i });
      expect(atual.getAttribute("aria-busy")).not.toBe("true");
      expect(atual.hasAttribute("disabled")).toBe(false);
    });

    /* E a prova de que destravou é o SEGUNDO clique produzir resposta nova. */
    const antes = r.toasts.length;
    fireEvent.click(screen.getByRole("button", { name: /baixar/i }));
    await waitFor(() => expect(r.toasts.length).toBeGreaterThan(antes));
  });
});
