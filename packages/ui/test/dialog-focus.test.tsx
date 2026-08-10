import * as React from "react";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "../src/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "../src/alert-dialog";

/**
 * B36 — DEVOLUÇÃO DE FOCO AO FECHAR (WCAG 2.4.3), no PRIMITIVO.
 *
 * Estes testes provam a correção onde ela mora: um `Dialog`/`AlertDialog`
 * aberto por ESTADO (sem `DialogTrigger`) devolve o foco a quem o abriu, e não
 * ao `<body>`. É o defeito que atingia 26+ telas de uma vez — testar no
 * primitivo pega todas na raiz, uma vez.
 *
 * jsdom não tem jest-dom aqui (o runner do @repo/ui só carrega os stubs do
 * Radix), então a asserção é direta: `document.activeElement`. É o mesmo que o
 * bug produzia de errado (`activeElement === <body>`), medido pelo caminho
 * certo.
 */

afterEach(cleanup);

/* ── Dialog aberto por estado ─────────────────────────────────────────────── */

function DialogHarness() {
  const [aberto, setAberto] = React.useState(false);
  return (
    <div>
      <button type="button" onClick={() => setAberto(true)}>
        Abrir diálogo
      </button>
      <Dialog open={aberto} onOpenChange={setAberto}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Título do diálogo</DialogTitle>
            <DialogDescription>Descrição para o leitor de tela.</DialogDescription>
          </DialogHeader>
          <button type="button" onClick={() => setAberto(false)}>
            Confirmar
          </button>
        </DialogContent>
      </Dialog>
    </div>
  );
}

describe("Dialog aberto por estado — foco volta ao gatilho (B36)", () => {
  it("fechar devolve o foco ao botão que abriu, não ao <body>", async () => {
    render(<DialogHarness />);
    const gatilho = screen.getByRole("button", { name: /abrir diálogo/i });

    gatilho.focus();
    expect(document.activeElement).toBe(gatilho);

    fireEvent.click(gatilho);
    const dialogo = await screen.findByRole("dialog");

    // O FocusScope puxa o foco para dentro do diálogo na abertura.
    await waitFor(() => expect(dialogo.contains(document.activeElement)).toBe(true));

    fireEvent.click(within(dialogo).getByRole("button", { name: /confirmar/i }));

    await waitFor(() => expect(document.activeElement).toBe(gatilho));
    // A prova negativa: o bug jogava o foco no <body>.
    expect(document.activeElement).not.toBe(document.body);
  });

  it("fechar por Esc também devolve o foco ao gatilho", async () => {
    render(<DialogHarness />);
    const gatilho = screen.getByRole("button", { name: /abrir diálogo/i });

    gatilho.focus();
    fireEvent.click(gatilho);
    const dialogo = await screen.findByRole("dialog");

    fireEvent.keyDown(dialogo, { key: "Escape" });

    await waitFor(() => expect(document.activeElement).toBe(gatilho));
  });
});

/* ── AlertDialog aberto por estado (mesma raiz do Radix, mesmo defeito) ────── */

function AlertDialogHarness() {
  const [aberto, setAberto] = React.useState(false);
  return (
    <div>
      <button type="button" onClick={() => setAberto(true)}>
        Excluir modelo
      </button>
      <AlertDialog open={aberto} onOpenChange={setAberto}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir modelo de nota?</AlertDialogTitle>
            <AlertDialogDescription>Esta ação não pode ser desfeita.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction>Excluir</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

describe("AlertDialog aberto por estado — foco volta ao gatilho (B36)", () => {
  it("cancelar devolve o foco ao botão que abriu, não ao <body>", async () => {
    render(<AlertDialogHarness />);
    const gatilho = screen.getByRole("button", { name: /excluir modelo/i });

    gatilho.focus();
    expect(document.activeElement).toBe(gatilho);

    fireEvent.click(gatilho);
    const dialogo = await screen.findByRole("alertdialog");

    // O AlertDialog foca o Cancel na abertura — o foco está DENTRO do diálogo.
    await waitFor(() => expect(dialogo.contains(document.activeElement)).toBe(true));

    fireEvent.click(within(dialogo).getByRole("button", { name: /cancelar/i }));

    await waitFor(() => expect(document.activeElement).toBe(gatilho));
    expect(document.activeElement).not.toBe(document.body);
  });
});

/* ── B75: `autoFocus` dentro do conteúdo não pode derrotar a devolução ────── */

/**
 * B75 — O FURO DO B36 QUANDO ALGUÉM LÁ DENTRO TEM `autoFocus`.
 *
 * O `autoFocus` do React é aplicado no COMMIT, de baixo para cima: o campo já
 * está focado quando o `FocusScope` do Radix roda o efeito de montagem. O
 * `FocusScope` então vê `container.contains(document.activeElement)` e PULA o
 * bloco inteiro — o `onOpenAutoFocus`, de onde a captura original lia quem tinha
 * aberto, NUNCA dispara. Sem gatilho guardado, o handler interno do Radix dá
 * `preventDefault()` mirando um `DialogTrigger` inexistente e o foco morre no
 * `<body>`.
 *
 * Estes casos são a prova no primitivo, que é onde a correção mora — as 35 telas
 * com `DialogContent`/`AlertDialogContent` herdam daqui.
 *
 * ⚠️ A asserção é POSITIVA (`activeElement === gatilho`). "Não é o `<body>`"
 * passa com meia-correção: qualquer nó sobrevivente satisfaz o negativo.
 *
 * O primeiro `waitFor` de cada caso é a PREMISSA, não cerimônia: se o
 * `autoFocus` não tivesse agido, o caso estaria medindo um diálogo comum e não
 * mediria o B75 coisa nenhuma.
 */
function DialogComAutoFocusHarness() {
  const [aberto, setAberto] = React.useState(false);
  return (
    <div>
      <button type="button" onClick={() => setAberto(true)}>
        Nova conta
      </button>
      <Dialog open={aberto} onOpenChange={setAberto}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Nova conta</DialogTitle>
            <DialogDescription>O primeiro campo pede o foco sozinho.</DialogDescription>
          </DialogHeader>
          {/* `autoFocus` aqui é o objeto do teste, não descuido. */}
          <input aria-label="Nome" autoFocus />
          <button type="button" onClick={() => setAberto(false)}>
            Confirmar
          </button>
        </DialogContent>
      </Dialog>
    </div>
  );
}

describe("Dialog com autoFocus no conteúdo — foco volta ao gatilho (B75)", () => {
  it("fechar devolve o foco ao botão que abriu, e não ao <body>", async () => {
    render(<DialogComAutoFocusHarness />);
    const gatilho = screen.getByRole("button", { name: /nova conta/i });

    gatilho.focus();
    fireEvent.click(gatilho);
    const dialogo = await screen.findByRole("dialog");

    // Premissa: o `autoFocus` agiu — o foco está NO CAMPO, não no primeiro
    // tabulável que o Radix escolheria.
    await waitFor(() =>
      expect(document.activeElement).toBe(within(dialogo).getByLabelText("Nome")),
    );

    fireEvent.keyDown(dialogo, { key: "Escape" });

    await waitFor(() => expect(document.activeElement).toBe(gatilho));
  });

  it("a captura é por ABERTURA: o segundo ciclo devolve o foco ao gatilho do segundo ciclo", async () => {
    render(
      <div>
        <button type="button" data-testid="outro">
          Outro botão
        </button>
        <DialogComAutoFocusHarness />
      </div>,
    );
    const gatilho = screen.getByRole("button", { name: /nova conta/i });
    const outro = screen.getByTestId("outro");

    // 1º ciclo: quem abre é o gatilho.
    gatilho.focus();
    fireEvent.click(gatilho);
    fireEvent.keyDown(await screen.findByRole("dialog"), { key: "Escape" });
    await waitFor(() => expect(document.activeElement).toBe(gatilho));

    // 2º ciclo: alguém DIFERENTE está focado quando o diálogo reabre. Se a
    // captura tivesse ficado presa na primeira abertura (ref que sobrevive ao
    // fechamento), o foco voltaria para o gatilho antigo e este caso reprovaria.
    outro.focus();
    fireEvent.click(gatilho);
    fireEvent.keyDown(await screen.findByRole("dialog"), { key: "Escape" });

    await waitFor(() => expect(document.activeElement).toBe(outro));
  });
});

function AlertDialogComAutoFocusHarness() {
  const [aberto, setAberto] = React.useState(false);
  return (
    <div>
      <button type="button" onClick={() => setAberto(true)}>
        Confirmar exclusão
      </button>
      <AlertDialog open={aberto} onOpenChange={setAberto}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Digite para confirmar</AlertDialogTitle>
            <AlertDialogDescription>Esta ação não pode ser desfeita.</AlertDialogDescription>
          </AlertDialogHeader>
          {/* `autoFocus` aqui é o objeto do teste, não descuido. */}
          <input aria-label="Confirmação" autoFocus />
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction>Excluir</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

describe("AlertDialog com autoFocus no conteúdo — foco volta ao gatilho (B75)", () => {
  it("cancelar devolve o foco ao botão que abriu, e não ao <body>", async () => {
    render(<AlertDialogComAutoFocusHarness />);
    const gatilho = screen.getByRole("button", { name: /^confirmar exclusão$/i });

    gatilho.focus();
    fireEvent.click(gatilho);
    const dialogo = await screen.findByRole("alertdialog");

    // Premissa: o `autoFocus` ganhou até do foco no Cancel que o AlertDialog
    // faz na abertura — é exatamente o curto-circuito que apagava a captura.
    await waitFor(() =>
      expect(document.activeElement).toBe(within(dialogo).getByLabelText("Confirmação")),
    );

    fireEvent.click(within(dialogo).getByRole("button", { name: /cancelar/i }));

    await waitFor(() => expect(document.activeElement).toBe(gatilho));
  });
});

/* ── SABOTAGEM (Passo 3): o gatilho SAI do DOM antes do diálogo fechar ─────── */

/**
 * Cenário de falha do B36 que o design-review classificou como 🔵: o diálogo é
 * aberto por uma linha (ex.: "excluir modelo") e a própria confirmação REMOVE
 * a linha — o gatilho já não existe quando o Radix tenta devolver o foco.
 *
 * Isto NÃO é regressão do B36: com o opener fora do DOM, cair no default do
 * Radix (o `<body>`) é o comportamento correto e esperado — o contrário do caso
 * feliz acima, de propósito. O que este teste TRAVA é o modo de falha ruim:
 * quebrar ao fechar/desmontar, ou prender o foco num nó órfão (detached) fora
 * da árvore viva, que deixaria o teclado presa num fantasma. A prova é que a
 * interação completa sem lançar e o foco pousa na árvore VIVA.
 */
function VanishingOpenerHarness() {
  const [aberto, setAberto] = React.useState(false);
  const [openerPresente, setOpenerPresente] = React.useState(true);
  return (
    <div>
      {openerPresente && (
        <button type="button" onClick={() => setAberto(true)}>
          Abrir e sumir
        </button>
      )}
      <Dialog open={aberto} onOpenChange={setAberto}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Excluindo a linha que me abriu</DialogTitle>
            <DialogDescription>O gatilho sai do DOM ao confirmar.</DialogDescription>
          </DialogHeader>
          <button
            type="button"
            onClick={() => {
              // Ordem da vida real: a ação remove a linha (e o gatilho) e fecha
              // o diálogo. O opener já não existe para receber o foco de volta.
              setOpenerPresente(false);
              setAberto(false);
            }}
          >
            Confirmar exclusão
          </button>
        </DialogContent>
      </Dialog>
    </div>
  );
}

describe("Diálogo cujo gatilho saiu do DOM — não quebra, foco na árvore viva (B36 🔵)", () => {
  it("fechar com o opener removido não lança e não prende o foco num nó órfão", async () => {
    render(<VanishingOpenerHarness />);
    const gatilho = screen.getByRole("button", { name: /abrir e sumir/i });

    gatilho.focus();
    fireEvent.click(gatilho);
    const dialogo = await screen.findByRole("dialog");
    await waitFor(() => expect(dialogo.contains(document.activeElement)).toBe(true));

    // Confirmar remove o gatilho E fecha o diálogo, na mesma renderização.
    fireEvent.click(within(dialogo).getByRole("button", { name: /confirmar exclusão/i }));

    // O diálogo fechou e o gatilho realmente sumiu (é a premissa do cenário).
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.queryByRole("button", { name: /abrir e sumir/i })).toBeNull();

    // A prova do "não quebra": o foco caiu na árvore VIVA (o <body>, default do
    // Radix quando o opener não existe) — nunca num nó detached fora do document.
    await waitFor(() => expect(document.body.contains(document.activeElement)).toBe(true));
    expect(document.activeElement).toBe(document.body);
  });
});
