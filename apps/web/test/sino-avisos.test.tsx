import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AnnouncementForBell } from "@repo/contracts";

/**
 * O SINO COM AVISO DE PLATAFORMA — `components/dashboard/app-shell.tsx`
 * (SPEC-ADMIN-OPERACAO 2.3).
 *
 * ─────────────────────────────────────────────────────────────────────────
 * O QUE ESTE ARQUIVO COBRE QUE O `announcements-fanout` NÃO ALCANÇA
 *
 * A resolução (quem recebe, janela, dispensar no banco) já tem suíte própria.
 * O que sobra são três coisas que só existem no COMPONENTE, e que os acceptance
 * criteria da 2.3 pedem como "Manual:":
 *
 *   1. as notificações da CLÍNICA continuam visíveis e acima dos avisos — o
 *      caso alternativo é explícito em que dez avisos não podem empurrar "você
 *      tem 4 consultas hoje" para fora da vista;
 *   2. o aviso ARQUIVADO enquanto o menu está aberto some no próximo render,
 *      sem erro — o servidor é a fonte, o estado local não sobrevive a ele;
 *   3. o corpo é ESCAPADO (D56): `<script>` no aviso é texto na tela, e o
 *      caminho testado é o real (o sino), não só o componente isolado.
 *
 * O `AppShell` traz Radix e o design system junto; o que fica de fora são as
 * dependências de dado (auth, server actions), dubladas abaixo.
 */

const h = vi.hoisted(() => ({
  dispensados: [] as string[],
  /** Sabotagem: a gravação do dispensar falha. */
  falhaAoDispensar: false,
  marcouLidas: 0,
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {} }),
  usePathname: () => "/inicio",
}));

vi.mock("@/lib/auth-client", () => ({
  authClient: { signOut: async () => {}, organization: { setActive: async () => {} } },
}));

vi.mock("@/lib/actions/notifications", () => ({
  markNotificationsRead: async () => {
    h.marcouLidas += 1;
  },
}));

vi.mock("@/lib/actions/announcements", () => ({
  dismissAnnouncementAction: async (id: string) => {
    if (h.falhaAoDispensar) return { ok: false, error: "Este aviso não existe mais." };
    h.dispensados.push(id);
    return { ok: true };
  },
}));

const { AppShell } = await import("@/components/dashboard/app-shell");

/* ── Fixtures ─────────────────────────────────────────────────────────────── */

const USER = {
  name: "Dra. Ana",
  email: "ana@clinica.com.br",
  clinicName: "Clínica Aurora",
  role: "MEDICO" as const,
};
const CLINICAS = [{ id: "org_1", name: "Clínica Aurora" }];

function aviso(over: Partial<AnnouncementForBell> = {}): AnnouncementForBell {
  return {
    id: "av_1",
    title: "Manutenção programada",
    body: "O sistema fica fora do ar no domingo.",
    linkLabel: null,
    linkUrl: null,
    kind: "MANUTENCAO",
    // O carimbo do sino é o INÍCIO DA JANELA, não a criação: um aviso escrito
    // há três semanas e agendado para hoje não pode aparecer como "há 21d".
    entregueEmISO: new Date(Date.now() - 2 * 3600_000).toISOString(),
    dispensado: false,
    ...over,
  };
}

function notificacao(over: Record<string, unknown> = {}) {
  return {
    id: "n_1",
    title: "Você tem 4 consultas hoje",
    body: "A primeira começa às 8h.",
    href: "/agenda",
    read: false,
    createdAtISO: new Date(Date.now() - 30 * 60_000).toISOString(),
    ...over,
  };
}

function montar(opcoes: {
  avisos?: AnnouncementForBell[];
  notificacoes?: ReturnType<typeof notificacao>[];
  unread?: number;
}) {
  const avisos = opcoes.avisos ?? [];
  const itens = opcoes.notificacoes ?? [];
  return render(
    <AppShell
      user={USER}
      clinics={CLINICAS}
      activeClinicId="org_1"
      notifications={{ items: itens, unread: opcoes.unread ?? itens.length }}
      announcements={{ items: avisos, naoLidos: avisos.length }}
    >
      <main>conteúdo</main>
    </AppShell>,
  );
}

/**
 * Abre o sino pelo TECLADO.
 *
 * `apps/web` não tem `@testing-library/user-event` (só o `packages/ui` tem), e
 * o gatilho do Radix abre no `pointerdown`, que o `fireEvent.click` sozinho não
 * dispara. O `keydown` do Enter é o caminho que o próprio Radix expõe — e é o
 * caminho de quem navega por teclado, então o teste ainda cobre o que importa.
 */
async function abrirSino() {
  fireEvent.keyDown(screen.getByRole("button", { name: /Notificações/i }), { key: "Enter" });
  await waitFor(() => expect(screen.getByRole("menu")).toBeInTheDocument());
}

function clicar(elemento: HTMLElement) {
  fireEvent.click(elemento);
}

/**
 * O "Dispensar" de um aviso.
 *
 * É `menuitem` e não `button`: o gate de acessibilidade trocou os alvos soltos
 * por itens de menu de verdade, porque dentro de um `role="menu"` o Radix só
 * percorre filhos registrados como `MenuItem` — botão solto ali era inalcançável
 * por teclado. A consulta por papel é o que trava essa correção: se alguém
 * voltar ao `<button>` dentro do menu, estes testes caem.
 */
function botaoDispensar(titulo?: string) {
  return screen.getByRole("menuitem", {
    name: titulo ? new RegExp(`^Dispensar\\s*${titulo}$`) : /^Dispensar/,
  });
}

beforeEach(() => {
  h.dispensados = [];
  h.falhaAoDispensar = false;
  h.marcouLidas = 0;
});

/* ── Convivência com a notificação da clínica ─────────────────────────────── */

describe("aviso e notificação no mesmo sino", () => {
  it("os dois aparecem, e a notificação da CLÍNICA vem primeiro", async () => {
    montar({ avisos: [aviso()], notificacoes: [notificacao()] });
    await abrirSino();

    const menu = screen.getByRole("menu");
    const texto = menu.textContent ?? "";
    expect(texto).toContain("Você tem 4 consultas hoje");
    expect(texto).toContain("Manutenção programada");
    // Hierarquia de urgência, não ordem cronológica.
    expect(texto.indexOf("4 consultas")).toBeLessThan(texto.indexOf("Manutenção programada"));
  });

  it("aviso de plataforma tem etiqueta própria — não parece notificação da clínica", async () => {
    montar({ avisos: [aviso()], notificacoes: [notificacao()] });
    await abrirSino();
    expect(screen.getByText("Da Zyma")).toBeInTheDocument();
    expect(screen.getByText("Manutenção")).toBeInTheDocument();
  });

  it("só aviso, sem notificação: o estado vazio NÃO aparece", async () => {
    montar({ avisos: [aviso()] });
    await abrirSino();
    expect(screen.queryByText(/Tudo em dia/i)).toBeNull();
    expect(screen.getAllByText("Manutenção programada").length).toBeGreaterThan(0);
  });

  it("nem aviso nem notificação: o estado vazio já existente é reusado", async () => {
    montar({});
    await abrirSino();
    expect(screen.getByText(/Tudo em dia/i)).toBeInTheDocument();
  });

  it("abrir o sino marca a notificação da clínica como lida, mas NÃO o aviso", async () => {
    montar({ avisos: [aviso()], notificacoes: [notificacao()], unread: 1 });
    await abrirSino();

    expect(h.marcouLidas).toBe(1);
    // O aviso sai por dispensar explícito — é ele que grava `AnnouncementRead`.
    expect(h.dispensados).toEqual([]);
  });
});

/* ── Dispensar ────────────────────────────────────────────────────────────── */

describe("dispensar", () => {
  it("some da lista e grava, com o id certo", async () => {
    montar({ avisos: [aviso(), aviso({ id: "av_2", title: "Novidade no scribe" })] });
    await abrirSino();

    clicar(botaoDispensar("Manutenção programada"));

    await waitFor(() => expect(screen.queryAllByText("Manutenção programada")).toHaveLength(0));
    expect(h.dispensados).toEqual(["av_1"]);
    expect(screen.getAllByText("Novidade no scribe").length).toBeGreaterThan(0);
  });

  /**
   * Otimismo SÓ no sucesso. Sumir da tela sem ter sumido do banco é a pior das
   * duas saídas: o aviso volta no carregamento seguinte sem nada explicando.
   */
  it("gravação falhou: o aviso CONTINUA na lista", async () => {
    h.falhaAoDispensar = true;
    montar({ avisos: [aviso()] });
    await abrirSino();

    clicar(botaoDispensar());

    await waitFor(() => expect(h.dispensados).toEqual([]));
    expect(screen.getAllByText("Manutenção programada").length).toBeGreaterThan(0);
  });
});

/* ── O servidor é a fonte da verdade ──────────────────────────────────────── */

describe("aviso arquivado enquanto o menu está aberto", () => {
  it("some no próximo render, sem erro e sem tela quebrada", async () => {
    const { rerender } = montar({
      avisos: [aviso(), aviso({ id: "av_2", title: "Novidade no scribe" })],
      notificacoes: [notificacao()],
    });
    await abrirSino();
    expect(screen.getAllByText("Manutenção programada").length).toBeGreaterThan(0);

    // O admin arquivou `av_1`: o próximo render do layout traz a lista sem ele.
    rerender(
      <AppShell
        user={USER}
        clinics={CLINICAS}
        activeClinicId="org_1"
        notifications={{ items: [notificacao()], unread: 1 }}
        announcements={{
          items: [aviso({ id: "av_2", title: "Novidade no scribe" })],
          naoLidos: 1,
        }}
      >
        <main>conteúdo</main>
      </AppShell>,
    );

    await waitFor(() => expect(screen.queryAllByText("Manutenção programada")).toHaveLength(0));
    // O menu continua de pé, com o que sobrou.
    expect(screen.getAllByText("Novidade no scribe").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Você tem 4 consultas hoje").length).toBeGreaterThan(0);
  });
});

/* ── D56: o corpo é escapado NO CAMINHO REAL ──────────────────────────────── */

describe("XSS armazenado (D56)", () => {
  it("<script> no corpo vira TEXTO na tela, não elemento", async () => {
    const payload = "<script>alert('xss')</script>";
    montar({ avisos: [aviso({ body: `Atenção: ${payload}` })] });
    await abrirSino();

    const menu = screen.getByRole("menu");
    expect(menu.querySelector("script")).toBeNull();
    expect(menu.textContent).toContain(payload);
  });

  it("<img onerror> no título também é texto", async () => {
    montar({ avisos: [aviso({ title: "<img src=x onerror=alert(1)>" })] });
    await abrirSino();

    const menu = screen.getByRole("menu");
    expect(menu.querySelector("img")).toBeNull();
    expect(menu.textContent).toContain("<img src=x onerror=alert(1)>");
  });

  /**
   * O aviso com link é uma ÂNCORA de verdade, e é o item INTEIRO.
   *
   * Não se busca por `role="link"`: o `DropdownMenuItem asChild` põe
   * `role="menuitem"` na âncora, que é o filho válido de `role="menu"` — era
   * exatamente essa a correção do gate de acessibilidade. O que este teste trava
   * é o par que não pode se perder na próxima refatoração: `target="_blank"`
   * SEMPRE com `rel="noopener noreferrer"`, senão a página aberta alcança o
   * `window.opener` do app clínico.
   */
  it("aviso com link é uma âncora com target=_blank E rel=noopener noreferrer", async () => {
    montar({
      avisos: [aviso({ linkLabel: "Ver status", linkUrl: "https://status.exemplo.com/" })],
    });
    await abrirSino();

    const ancora = screen.getByRole("menu").querySelector("a[href]");
    expect(ancora).not.toBeNull();
    expect(ancora).toHaveAttribute("href", "https://status.exemplo.com/");
    expect(ancora).toHaveAttribute("target", "_blank");
    expect(ancora).toHaveAttribute("rel", "noopener noreferrer");
    expect(ancora?.textContent).toContain("Ver status");
  });

  /** Sem link, nada de âncora — item que não leva a lugar nenhum não é link. */
  it("aviso sem link não renderiza âncora nenhuma", async () => {
    montar({ avisos: [aviso()] });
    await abrirSino();
    expect(screen.getByRole("menu").querySelector("a[href]")).toBeNull();
  });
});

/* ── Indicador de não lidas ───────────────────────────────────────────────── */

describe("badge do sino", () => {
  it("soma avisos e notificações no rótulo acessível", async () => {
    montar({ avisos: [aviso(), aviso({ id: "av_2" })], notificacoes: [notificacao()], unread: 1 });
    expect(screen.getByRole("button", { name: "Notificações: 3 não lidas" })).toBeInTheDocument();
  });

  it("sem nada não lido, o rótulo é só 'Notificações'", async () => {
    montar({ notificacoes: [notificacao({ read: true })], unread: 0 });
    expect(screen.getByRole("button", { name: "Notificações" })).toBeInTheDocument();
  });

  it("dispensar reduz o número — o badge acompanha o que a pessoa fez", async () => {
    montar({ avisos: [aviso()], notificacoes: [notificacao()], unread: 1 });
    /*
     * O gatilho é capturado ANTES de abrir: com o menu aberto, o Radix marca
     * todo o resto da página como `aria-hidden` e a busca por papel não o
     * alcança mais. O nó é o mesmo — o que muda é o rótulo.
     */
    const sino = screen.getByRole("button", { name: "Notificações: 2 não lidas" });
    await abrirSino();

    clicar(botaoDispensar());

    await waitFor(() => expect(sino.getAttribute("aria-label")).toBe("Notificações: 1 não lida"));
  });
});
