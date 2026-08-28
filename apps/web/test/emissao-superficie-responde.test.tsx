// @vitest-environment jsdom
import { readFileSync, readdirSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { StructuredProntuario } from "@repo/contracts";

/**
 * A METADE CLIENTE DE **"NENHUM CAMINHO DE EMISSÃO DEIXA O MÉDICO SEM
 * RESPOSTA"** — a irmã de `emissao-atomica-painel.test.tsx`, e a gêmea de
 * `download-superficie-responde.test.tsx`.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ A TRAVA VAI ONDE A DECISÃO É TOMADA — E AQUI SÃO DUAS DECISÕES
 *
 * `documentos-acao-sempre-responde.test.ts` prova a metade SERVIDOR: nenhuma
 * action do módulo rejeita. Uma trava só ali deixaria a outra ponta livre, e a
 * outra ponta é uma decisão de verdade: `onClick={generate}` **descarta a
 * promessa**. Quem decide se o médico lê alguma coisa quando ela rejeita é a
 * superfície.
 *
 * E ela rejeita de um jeito que a bancada do servidor **não consegue
 * representar**: server action que falha ANTES de chegar ao servidor (rede
 * caiu, deploy trocou no meio, resposta não desserializa). Aí não existe
 * `{ ok: false }` que chegue — existe uma promessa rejeitada e um botão preso.
 *
 * Medido pelo agente anterior no código antigo, com o clique dado:
 *
 *     toasts no DOM      : 0
 *     botão "Gerar PDF"  : preso em aria-busy="true" PARA SEMPRE
 *
 * 🔴 O preço: sem resposta, o médico conclui que não saiu nada e emite a
 * SEGUNDA receita sobre o mesmo ato clínico — sem caminho de exclusão
 * (invariante 4), sem backfill (D56), sem reescrita do PDF assinado
 * (invariante 6).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ E A RESPOSTA DESTE DESFECHO NÃO PODE AFIRMAR QUE FALHOU — B432
 *
 * Quando a promessa rejeita, o cliente sabe **uma** coisa: não recebeu
 * resposta. Ele NÃO sabe se a linha foi gravada — `withTenant` é transação
 * interativa e o commit sai depois do callback; a resposta pode ter se perdido
 * no caminho de volta, com o documento já no banco e o QR já respondendo.
 *
 * Um toast dizendo *"não foi possível gerar"* seria a mesma mentira do **R1**
 * por outra porta — e a mentira cara, porque é ela que produz o segundo
 * documento. Por isso as duas propriedades abaixo: o desfecho incerto **manda
 * conferir a lista antes de gerar de novo**, e **recarrega a lista** para que
 * essa instrução seja executável.
 *
 * ⚠️ Nenhuma delas casa COPY. A instrução é medida pelo EXCEDENTE de palavras
 * sobre os outros desfechos (a mesma régua do `emissao-atomica-painel`), e a
 * recarga é medida pelo GESTO. Reescrever a frase não quebra; apagar a
 * instrução, sim (B421/D158).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ **FUROS DECLARADOS** (o `AGENTS.md` exige de toda trava por varredura):
 *
 *  1. **O META casa a DECLARAÇÃO DE IMPORT, não o símbolo solto.** É mais
 *     estrito de propósito: `lib/pdf-medical.ts` cita `issueDocument` num
 *     comentário e não é superfície. Uma tela que alcançasse a action por
 *     reexport com outro nome, ou por `import()` dinâmico com string montada,
 *     não seria vista — nenhuma existe hoje, conferido no mesmo `grep` que
 *     produziu a tabela.
 *  2. **Escopo `apps/web`.** A action é `"use server"` deste app; outro app não
 *     a importa, e o compilador reprovaria se tentasse.
 *  3. **jsdom não decide o que é do navegador** (regra permanente). O que se
 *     afirma é o que jsdom representa com honestidade — que um toast FOI
 *     EMITIDO, que `window.open` não foi chamado e o estado ARIA do botão —, e
 *     não foco, visibilidade ou pintura. O `unhandledrejection` do navegador é
 *     sintoma; a propriedade é a resposta ao médico.
 *
 * ⚠️ **Sem tag `@spec:`**: a SPEC não tem acceptance criterion para esta
 * janela, e tag apontando para um criterion que fala de outra coisa é cobertura
 * falsa (B424).
 */

/** O que a action devolve (ou faz) neste caso. */
type Desfecho =
  | { tipo: "rejeita" }
  | { tipo: "recusa"; error: string }
  | { tipo: "sem-url" }
  | { tipo: "sucesso"; url: string };

interface Registro {
  /** O que o médico leu, por canal. */
  toasts: { canal: string; texto: string }[];
  /** Para onde o médico foi mandado. */
  aberturas: unknown[];
  /** Quantas vezes a lista foi mandada recarregar. */
  refreshes: number;
}

/**
 * Uma superfície de emissão: como montá-la e como pedir o documento nela.
 *
 * ⚠️ `arquivo` é o que o caso META cruza com o fonte. Não é decoração.
 */
interface Superficie {
  nome: string;
  arquivo: string;
  montar(): Promise<void>;
  /** Leva a superfície até o clique que EMITE, e o dá. */
  emitir(): Promise<void>;
  /** O botão que dispara a emissão, para perguntar se ele destravou. */
  botao(): HTMLElement;
}

const PRONTUARIO = {
  prescricoes: ["Dipirona 500mg de 6/6h"],
  hipotesesDiagnosticas: [],
} as unknown as StructuredProntuario;

/**
 * Instala os dublês e devolve o registro do que o médico percebeu.
 *
 * `vi.resetModules()` antes de cada montagem: sem ele o segundo caso importa o
 * componente já ligado aos dublês do primeiro e mede o NADA.
 */
async function bancada(desfecho: Desfecho): Promise<Registro> {
  cleanup();
  vi.resetModules();

  const registro: Registro = { toasts: [], aberturas: [], refreshes: 0 };

  vi.doMock("sonner", () => ({
    toast: {
      success: (texto: string) => registro.toasts.push({ canal: "success", texto }),
      error: (texto: string) => registro.toasts.push({ canal: "error", texto }),
      warning: (texto: string) => registro.toasts.push({ canal: "warning", texto }),
      info: (texto: string) => registro.toasts.push({ canal: "info", texto }),
    },
  }));

  vi.doMock("next/navigation", () => ({
    useRouter: () => ({
      refresh: () => {
        registro.refreshes += 1;
      },
      push: () => {},
      replace: () => {},
    }),
    usePathname: () => "/encontros/ses_1/revisao",
    useSearchParams: () => new URLSearchParams(),
  }));

  vi.doMock("@/lib/actions/documents", () => ({
    getDocumentUrl: async () => ({ ok: true, data: { url: "https://x/y.pdf" } }),
    issueDocument: async () => {
      switch (desfecho.tipo) {
        case "rejeita":
          /* ☠️ O caso do achado. A mensagem carrega vocabulário de dev de
             propósito: se a superfície a jogar na tela, o `expect` reprova. */
          throw new Error("TypeError: Failed to fetch — POST /encontros (server action)");
        case "recusa":
          return { ok: false, error: desfecho.error };
        case "sem-url":
          return { ok: true, data: { documentId: "doc_1" } };
        case "sucesso":
          return { ok: true, data: { documentId: "doc_1", url: desfecho.url } };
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
 * Hoje é UMA só — e é por isso que o META existe: uma lista de um item escrita
 * à mão é a que envelhece sem ninguém notar (*"lista de endereços num prompt é
 * PISTA, nunca INVENTÁRIO"*).
 */
const SUPERFICIES: Superficie[] = [
  {
    nome: "revisão do encontro — DocumentsPanel",
    arquivo: "components/scribe/documents-panel.tsx",
    async montar() {
      const { DocumentsPanel } = await import("@/components/scribe/documents-panel");
      render(
        <DocumentsPanel
          sessionId="ses_1"
          patientId="pac_1"
          entryId="ent_1"
          structured={PRONTUARIO}
          documents={[]}
          enabled
          encounterType="CONSULTA"
        />,
      );
    },
    async emitir() {
      fireEvent.click(screen.getByRole("button", { name: /gerar receita/i }));
      fireEvent.click(await screen.findByRole("button", { name: /^gerar pdf$/i }));
    },
    botao: () => screen.getByRole("button", { name: /^gerar pdf$/i }),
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

describe("toda superfície de emissão responde ao médico", () => {
  /**
   * ☠️ META — É ELE QUE IMPEDE ESTE ARQUIVO DE VIRAR UMA CRUZ.
   *
   * A tabela acima é minha; o conjunto de superfícies é do CÓDIGO. Se alguém
   * acrescentar uma segunda tela que emite documento e não a cobrir aqui, o
   * arquivo fica vermelho. Sem ele, a próxima nasce descoberta — que é
   * exatamente como esta nasceu.
   */
  it("META: a tabela cobre TODO arquivo de apps/web que importa issueDocument", () => {
    const raiz = resolve(__dirname, "..");
    /* Casa a DECLARAÇÃO DE IMPORT, não o símbolo solto: ver o furo 1. */
    const importa = /import\s*\{[^}]*\bissueDocument\b[^}]*\}\s*from\s*"@\/lib\/actions\//;

    const varrer = (dir: string, achados: string[] = []): string[] => {
      for (const entrada of readdirSync(dir, { withFileTypes: true })) {
        const caminho = join(dir, entrada.name);
        if (entrada.isDirectory()) {
          if (["node_modules", ".next", "test", ".turbo"].includes(entrada.name)) continue;
          varrer(caminho, achados);
        } else if (/\.tsx?$/.test(entrada.name) && !/\.test\.tsx?$/.test(entrada.name)) {
          if (importa.test(readFileSync(caminho, "utf8"))) {
            achados.push(relative(raiz, caminho).replace(/\\/g, "/"));
          }
        }
      }
      return achados;
    };

    const noFonte = new Set(varrer(raiz));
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
    it(`ÂNCORA: ${s.nome} — o caminho feliz abre o PDF`, async () => {
      const r = await bancada({ tipo: "sucesso", url: "https://bucket.exemplo/x.pdf" });
      await s.montar();
      await s.emitir();

      await waitFor(() => expect(r.aberturas).toHaveLength(1));
      expect(r.aberturas[0]).toEqual(["https://bucket.exemplo/x.pdf", "_blank", "noopener"]);
    });

    it(`🔴 ${s.nome} — a action REJEITANDO ainda deixa o médico com resposta`, async () => {
      const r = await bancada({ tipo: "rejeita" });
      await s.montar();
      await s.emitir();

      /* 1. O médico LÊ alguma coisa. É a propriedade inteira. */
      await waitFor(() => expect(r.toasts.length).toBeGreaterThan(0));

      /* 2. E o que ele lê é para ele. */
      const texto = r.toasts.map((t) => t.texto).join(" | ");
      expect(texto.trim().length).toBeGreaterThan(0);
      for (const jargao of JARGAO) expect(texto).not.toContain(jargao);

      /* 3. Ninguém é mandado a um destino que não existe. */
      expect(r.aberturas).toHaveLength(0);
    });

    it(`🔴 ${s.nome} — o botão DESTRAVA depois da rejeição: dá para agir de novo`, async () => {
      /*
       * A segunda cara do silêncio, e a medida do agente anterior: `setPending`
       * voltava a `false` DEPOIS do `await` que rejeitava, então o botão ficava
       * em `aria-busy="true"` para sempre. Resposta nenhuma E nenhuma segunda
       * ação possível — nem a de conferir.
       *
       * ⚠️ Afere o estado ARIA, não a classe: classe é forma, e quem lê por
       * leitor de tela não vê classe nenhuma.
       */
      const r = await bancada({ tipo: "rejeita" });
      await s.montar();
      await s.emitir();
      await waitFor(() => expect(r.toasts.length).toBeGreaterThan(0));

      await waitFor(() => {
        const atual = s.botao();
        expect(atual.getAttribute("aria-busy")).not.toBe("true");
        expect(atual.hasAttribute("disabled")).toBe(false);
      });
    });

    it(`🔴 ${s.nome} — na rejeição a lista é RECARREGADA, para a instrução ser executável`, async () => {
      /*
       * O gesto sem o qual a instrução do toast é um conselho vazio: mandar
       * conferir a lista e não recarregá-la deixa o médico olhando para a lista
       * de antes do clique — e concluindo que não saiu nada.
       */
      const r = await bancada({ tipo: "rejeita" });
      await s.montar();
      await s.emitir();
      await waitFor(() => expect(r.toasts.length).toBeGreaterThan(0));

      expect(r.refreshes, "a lista não foi recarregada").toBeGreaterThan(0);
    });

    it(`${s.nome} — a recusa da action chega ao médico com o texto DELA`, async () => {
      const frase = "Somente quem conduziu o encontro pode emitir este documento.";
      const r = await bancada({ tipo: "recusa", error: frase });
      await s.montar();
      await s.emitir();

      await waitFor(() => expect(r.toasts.length).toBeGreaterThan(0));
      expect(r.toasts.map((t) => t.texto).join(" | ")).toContain(frase);
      expect(r.aberturas).toHaveLength(0);
    });
  }

  /**
   * ☠️ O DESFECHO INCERTO DIZ O QUE FAZER — e é a propriedade de valor clínico.
   *
   * Quando a promessa rejeita, o produto não sabe se o documento existe. A
   * única informação acionável que sobra é ONDE conferir antes de repetir o
   * ato; sem ela, o médico fica sabendo que algo deu errado e não sabendo o que
   * fazer — que é o estado que produz a segunda receita.
   *
   * A régua é o EXCEDENTE: palavras que só aparecem no texto da rejeição e em
   * nenhum outro desfecho. Ela não cita a copy, então reescrever a instrução
   * não quebra o caso; apagá-la quebra.
   *
   * ⚠️ **O furo, declarado**: a régua mede QUANTIDADE de informação nova, não
   * qualidade. Quatro palavras sem sentido passariam. O que ela fecha é o
   * desaparecimento — que é o defeito medido.
   */
  it("🔴 o texto da rejeição diz algo que nenhum outro desfecho diz", async () => {
    const s = SUPERFICIES[0]!;
    const palavras = (textos: string[]) =>
      new Set(textos.join(" ").toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []);

    const ler = async (desfecho: Desfecho) => {
      const r = await bancada(desfecho);
      await s.montar();
      await s.emitir();
      await waitFor(() => expect(r.toasts.length).toBeGreaterThan(0));
      /* `.map` copia na hora: a próxima bancada devolve outro registro, mas
         guardar a referência de um array que ainda pode crescer mediria outra
         coisa. */
      return r.toasts.map((t) => t.texto);
    };

    const naRejeicao = palavras(await ler({ tipo: "rejeita" }));
    const nosOutros = new Set([
      ...palavras(await ler({ tipo: "sucesso", url: "https://x/y.pdf" })),
      ...palavras(await ler({ tipo: "sem-url" })),
      ...palavras(
        await ler({
          tipo: "recusa",
          error: "Somente quem conduziu o encontro pode emitir este documento.",
        }),
      ),
    ]);

    /* ÂNCORA: sem palavra nenhuma dos outros desfechos, o excedente seria o
       texto inteiro e o caso passaria por vácuo. */
    expect(nosOutros.size).toBeGreaterThan(5);

    const excedente = [...naRejeicao].filter((p) => !nosOutros.has(p));
    expect(
      excedente.length,
      `a rejeição não diz nada que os outros desfechos já não digam — excedente: ${JSON.stringify(excedente)}`,
    ).toBeGreaterThanOrEqual(4);
  });
});
