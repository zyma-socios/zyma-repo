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
