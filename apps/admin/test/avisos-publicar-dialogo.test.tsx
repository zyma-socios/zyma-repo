import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AnnouncementRow } from "@repo/contracts";

/**
 * O DIÁLOGO DE CONFIRMAR PUBLICAÇÃO — `avisos/_components/announcement-actions.tsx`.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * ESTA É A ÚLTIMA REDE ANTES DA BASE INTEIRA
 *
 * Publicar é irreversível na prática: o aviso alcança as clínicas e não há como
 * tirá-lo da caixa de quem já viu. Este diálogo existe para que a decisão seja
 * tomada com dois fatos na tela — QUANTAS clínicas recebem e QUANDO elas
 * recebem. Cada um deles já esteve errado:
 *
 *   · o QUANDO saía de `aviso.noAr`, que vem de `avisoNoAr()` e exige
 *     `state === "PUBLICADO"`. Como o botão Publicar só aparece para RASCUNHO,
 *     `noAr` era SEMPRE `false`: o ramo "imediatamente" era inalcançável e todo
 *     rascunho — inclusive um com a janela aberta desde ontem — era anunciado
 *     como "quando a janela começar". A correção compara `startsAt` com o
 *     relógio, e é isso que os dois primeiros testes travam;
 *   · o QUANTAS é buscado na abertura, não herdado da linha da tabela (que pode
 *     ter minutos de idade), e o botão fica travado até ele chegar.
 *
 * O relógio é CONGELADO nos testes de janela: "no passado" e "no futuro" são
 * relativos a `Date.now()`, e um teste que depende do relógio de parede real
 * para decidir o texto esperado é um teste que um dia vai discordar de si mesmo.
 */

const h = vi.hoisted(() => ({
  /** Resposta da contagem: número, ou `erro` para simular a falha. */
  alcance: 7 as number | "erro",
  /** Segura a resposta da contagem para inspecionar o estado "calculando". */
  travarContagem: false,
  liberar: null as null | (() => void),
  publicados: [] as string[],
  respostaPublicar: { ok: true } as { ok: boolean; error?: string },
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));
vi.mock("@/lib/actions/announcements", () => ({
  countAnnouncementReach: async () => {
    if (h.travarContagem) {
      await new Promise<void>((resolve) => {
        h.liberar = resolve;
      });
    }
    if (h.alcance === "erro") return { ok: false, code: "internal", error: "falhou" };
    return { ok: true, data: { clinicasAlcancadas: h.alcance } };
  },
  publishAnnouncement: async ({ id }: { id: string }) => {
    h.publicados.push(id);
    return h.respostaPublicar.ok
      ? { ok: true, data: { clinicasAlcancadas: 7 } }
      : { ok: false, code: "unprocessable", error: h.respostaPublicar.error };
  },
  archiveAnnouncement: async () => ({ ok: true, data: null }),
  saveAnnouncement: async () => ({ ok: true, data: {} }),
}));

const { AnnouncementActions } = await import(
  "@/app/(admin)/avisos/_components/announcement-actions"
);

/* ── Fixtures ─────────────────────────────────────────────────────────────── */

const AGORA = new Date("2026-08-06T12:00:00Z").getTime();

function linha(over: Partial<AnnouncementRow> = {}): AnnouncementRow {
  return {
    id: "av_1",
    title: "Manutenção programada",
    body: "O sistema fica fora do ar no domingo.",
    linkLabel: null,
    linkUrl: null,
    kind: "MANUTENCAO",
    state: "RASCUNHO",
    audience: { tipo: "TODOS" },
    startsAtISO: new Date(AGORA - 3600_000).toISOString(),
    endsAtISO: null,
    clinicasAlcancadas: 7,
    leituras: 0,
    // É o que `toAnnouncementRow` produz para RASCUNHO: SEMPRE false. Deixado
    // explícito porque foi exatamente esta constante que o texto lia por engano.
    noAr: false,
    ...over,
  };
}

async function abrirPublicar(row: AnnouncementRow) {
  render(<AnnouncementActions aviso={row} />);
  fireEvent.click(screen.getByRole("button", { name: /^Publicar/ }));
  await waitFor(() => expect(screen.getByRole("alertdialog")).toBeTruthy());
}

const dialogo = () => screen.getByRole("alertdialog");
const botaoPublicar = () =>
  screen.getAllByRole("button", { name: "Publicar" }).find((b) => dialogo().contains(b))!;

/**
 * O `apps/admin` não carrega `@testing-library/jest-dom` (o `apps/web` carrega,
 * pelo `setup.ts`). Sem `toBeDisabled`, a checagem é do atributo — que é o que o
 * matcher olharia de qualquer jeito.
 */
const travado = () => (botaoPublicar() as HTMLButtonElement).disabled;

let relogio: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  h.alcance = 7;
  h.travarContagem = false;
  h.liberar = null;
  h.publicados = [];
  h.respostaPublicar = { ok: true };
  relogio = vi.spyOn(Date, "now").mockReturnValue(AGORA);
});

afterEach(() => {
  relogio.mockRestore();
  cleanup();
});

/* ── R2: o QUANDO ─────────────────────────────────────────────────────────── */

describe("quando o aviso entra no ar (R2)", () => {
  it("janela JÁ ABERTA (startsAt no passado) → diz IMEDIATAMENTE", async () => {
    await abrirPublicar(linha({ startsAtISO: new Date(AGORA - 3600_000).toISOString() }));

    await waitFor(() => expect(dialogo().textContent).toMatch(/7 clínicas/));
    expect(dialogo().textContent).toMatch(/imediatamente/);
    expect(dialogo().textContent).not.toMatch(/quando a janela começar/);
  });

  it("janela FUTURA (startsAt agendado) → diz quando a janela começar", async () => {
    await abrirPublicar(linha({ startsAtISO: new Date(AGORA + 24 * 3600_000).toISOString() }));

    await waitFor(() => expect(dialogo().textContent).toMatch(/7 clínicas/));
    expect(dialogo().textContent).toMatch(/quando a janela começar/);
    expect(dialogo().textContent).not.toMatch(/imediatamente/);
  });

  /**
   * A regressão exata que o gate pegou: `noAr` é `false` para todo RASCUNHO, e
   * o texto NÃO pode depender dele. Com a janela aberta e `noAr:false`, a
   * resposta certa continua sendo "imediatamente".
   */
  it("não regride para `noAr`: janela aberta com noAr=false ainda diz imediatamente", async () => {
    await abrirPublicar(
      linha({ noAr: false, startsAtISO: new Date(AGORA - 60_000).toISOString() }),
    );

    await waitFor(() => expect(dialogo().textContent).toMatch(/imediatamente/));
  });

  it("um segundo no futuro já conta como agendado — a fronteira é o relógio", async () => {
    await abrirPublicar(linha({ startsAtISO: new Date(AGORA + 1000).toISOString() }));

    await waitFor(() => expect(dialogo().textContent).toMatch(/quando a janela começar/));
  });
});

/* ── O QUANTAS ────────────────────────────────────────────────────────────── */

describe("a contagem que sustenta a decisão", () => {
  it("o botão Publicar fica TRAVADO enquanto a contagem não chega", async () => {
    h.travarContagem = true;
    await abrirPublicar(linha());

    expect(dialogo().textContent).toMatch(/Calculando/);
    expect(travado()).toBe(true);

    h.liberar?.();
    await waitFor(() => expect(dialogo().textContent).toMatch(/7 clínicas/));
    expect(travado()).toBe(false);
  });

  it("contagem que FALHA trava o botão e diz para não publicar às cegas", async () => {
    h.alcance = "erro";
    await abrirPublicar(linha());

    await waitFor(() => expect(dialogo().textContent).toMatch(/Não foi possível calcular/));
    expect(travado()).toBe(true);
  });

  it("audiência ILEGÍVEL no banco também trava — não se publica sem saber o alcance", async () => {
    await abrirPublicar(linha({ audience: null }));

    await waitFor(() => expect(dialogo().textContent).toMatch(/Não foi possível calcular/));
    expect(travado()).toBe(true);
  });

  it("alcance ZERO libera o botão e diz que não chega a ninguém (SPEC: publicar é permitido)", async () => {
    h.alcance = 0;
    await abrirPublicar(linha());

    await waitFor(() => expect(dialogo().textContent).toMatch(/nenhuma clínica/i));
    expect(travado()).toBe(false);
  });

  it("uma clínica no singular", async () => {
    h.alcance = 1;
    await abrirPublicar(linha());
    await waitFor(() => expect(dialogo().textContent).toMatch(/1 clínica /));
  });

  /**
   * A descrição é o `aria-describedby` do diálogo, lida UMA vez na abertura —
   * quando ela ainda diz "Calculando…". Sem `aria-live`, o número que sustenta a
   * decisão nunca chega a quem usa leitor de tela: o botão só destrava, calado.
   */
  it("a descrição é região viva — senão o número nunca é falado", async () => {
    await abrirPublicar(linha());
    const descricaoId = dialogo().getAttribute("aria-describedby")!;
    expect(document.getElementById(descricaoId)?.getAttribute("aria-live")).toBe("polite");
  });
});

/* ── Confirmar e recusar ──────────────────────────────────────────────────── */

describe("confirmar", () => {
  it("Publicar chama a action com o id certo", async () => {
    await abrirPublicar(linha({ id: "av_42" }));
    await waitFor(() => expect(travado()).toBe(false));

    fireEvent.click(botaoPublicar());
    await waitFor(() => expect(h.publicados).toEqual(["av_42"]));
  });

  it("Cancelar fecha sem publicar nada", async () => {
    await abrirPublicar(linha());
    await waitFor(() => expect(travado()).toBe(false));

    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(h.publicados).toEqual([]);
  });

  it("422 do servidor (já publicado) aparece na linha, com role=alert", async () => {
    h.respostaPublicar = { ok: false, error: "Este aviso já está publicado." };
    await abrirPublicar(linha());
    await waitFor(() => expect(travado()).toBe(false));

    fireEvent.click(botaoPublicar());

    await waitFor(() => {
      const alerta = screen.getByRole("alert");
      expect(alerta.textContent).toMatch(/já está publicado/);
    });
  });
});

/* ── Quais ações existem por estado ───────────────────────────────────────── */

describe("as ações disponíveis dependem do estado", () => {
  it("RASCUNHO tem Editar, Publicar e Arquivar", () => {
    render(<AnnouncementActions aviso={linha({ state: "RASCUNHO" })} />);
    expect(screen.getByRole("button", { name: /^Editar/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /^Publicar/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /^Arquivar/ })).toBeTruthy();
  });

  it("PUBLICADO não oferece Publicar de novo — o 422 não chega a ser possível pela UI", () => {
    render(<AnnouncementActions aviso={linha({ state: "PUBLICADO" })} />);
    expect(screen.queryByRole("button", { name: /^Publicar/ })).toBeNull();
    expect(screen.getByRole("button", { name: /^Arquivar/ })).toBeTruthy();
  });

  it("ARQUIVADO não oferece Publicar nem Arquivar", () => {
    render(<AnnouncementActions aviso={linha({ state: "ARQUIVADO" })} />);
    expect(screen.queryByRole("button", { name: /^Publicar/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Arquivar/ })).toBeNull();
    expect(screen.getByRole("button", { name: /^Editar/ })).toBeTruthy();
  });

  /** Cada botão carrega o título: numa lista de 20, "Editar" 20 vezes não diz qual. */
  it("cada ação nomeia o aviso de que fala", () => {
    render(<AnnouncementActions aviso={linha({ title: "Manutenção de domingo" })} />);
    expect(
      screen.getByRole("button", { name: /Editar.*Manutenção de domingo/ }),
    ).toBeTruthy();
  });
});
