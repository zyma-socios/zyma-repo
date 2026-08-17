import * as React from "react";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { paraCampoDataHora } from "@repo/contracts";

/**
 * O EDITOR DE AVISO MONTADO — `avisos/_components/announcement-editor.tsx`.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * POR QUE ESTE ARQUIVO EXISTE
 *
 * Era a lacuna de raiz do sprint: o maior arquivo da entrega não era montado por
 * suíte nenhuma. Os dois defeitos que o gate `testar-sistema` pegou (erro
 * genérico em vez de por campo; nenhum dirty state) só existem quando o
 * componente está na tela — nenhum teste de contrato os alcançaria, e conferir à
 * mão não sobrevive à próxima refatoração.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * A ACTION AQUI É A DE VERDADE, NÃO UM DUBLÊ
 *
 * `saveAnnouncement` roda inteira — Zod, mapeamento por campo, 422 de data. O
 * que está dublado é só o BANCO (`@repo/db`) e a SESSÃO (`admin-context`).
 *
 * A diferença importa: um dublê da action devolveria o `campos` que EU escrevi,
 * e o teste provaria que o editor sabe renderizar um mapa que eu mesmo montei.
 * Com a action real, o que se prova é a cadeia inteira — "corpo vazio" sai do
 * Zod, vira `campos.body`, chega ao `<Textarea>` como `aria-invalid` e leva o
 * foco. É essa cadeia que quebrou uma vez.
 */

/* ── Dublês: só banco e sessão ────────────────────────────────────────────── */

interface AvisoFalso {
  id: string;
  title: string;
  body: string;
  linkLabel: string | null;
  linkUrl: string | null;
  kind: string;
  audience: unknown;
  state: string;
  startsAt: Date;
  endsAt: Date | null;
  createdByAdminId: string;
  createdAt: Date;
}

const h = vi.hoisted(() => ({
  avisos: [] as AvisoFalso[],
  auditoria: [] as { action: string }[],
  seq: 0,
  /** Quantas clínicas o `countAudienceReach` vai encontrar. */
  orgs: [] as { id: string }[],
}));

vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {}, push: () => {} }) }));
vi.mock("@/lib/admin-context", () => ({
  requireAdminContext: async () => ({ adminUserId: "adm_1" }),
}));

vi.mock("@repo/db", () => {
  const cliente = {
    announcement: {
      findUnique: async ({ where }: { where: { id: string } }) =>
        h.avisos.find((a) => a.id === where.id) ?? null,
      create: async ({ data }: { data: Omit<AvisoFalso, "id" | "createdAt"> }) => {
        const novo = { ...data, id: `av_${++h.seq}`, createdAt: new Date() } as AvisoFalso;
        h.avisos.push(novo);
        return novo;
      },
      update: async ({ where, data }: { where: { id: string }; data: Partial<AvisoFalso> }) => {
        const alvo = h.avisos.find((a) => a.id === where.id);
        if (!alvo) throw new Error("não encontrado");
        Object.assign(alvo, data);
        return alvo;
      },
      count: async () => h.avisos.length,
      findMany: async () => h.avisos,
    },
    announcementRead: { groupBy: async () => [] },
    organization: { findMany: async () => h.orgs },
    subscription: { findMany: async () => [] },
    adminAuditLog: {
      create: async ({ data }: { data: { action: string } }) => {
        h.auditoria.push({ action: data.action });
        return data;
      },
    },
  };
  return {
    Prisma: {},
    prisma: { ...cliente, $transaction: async (fn: (tx: typeof cliente) => unknown) => fn(cliente) },
  };
});

const { AnnouncementEditor, NovoAvisoButton } = await import(
  "@/app/(admin)/avisos/_components/announcement-editor"
);

/* ── Helpers ──────────────────────────────────────────────────────────────── */

const titulo = () => screen.getByLabelText(/^Título/) as HTMLInputElement;
const corpo = () => screen.getByLabelText(/^Corpo/) as HTMLTextAreaElement;
const comeco = () => screen.getByLabelText(/^Começa em/) as HTMLInputElement;
const fim = () => screen.getByLabelText(/^Termina em/) as HTMLInputElement;

function digitar(campo: HTMLElement, valor: string) {
  fireEvent.change(campo, { target: { value: valor } });
}

/** Submete pelo botão real, não por `form.submit()` — o caminho da pessoa. */
async function salvar() {
  const botao = screen.getByRole("button", { name: /Criar rascunho|Salvar alterações/ });
  await act(async () => {
    fireEvent.click(botao);
  });
}

/**
 * `datetime-local` no formato que o input entende, deslocado do agora.
 *
 * ⚠️ USA A MESMA RÉGUA DO COMPONENTE (São Paulo), e passou a usar em 17/08/2026
 * junto com o conserto do B54. Antes ela montava a string com
 * `getTimezoneOffset()` — o fuso do NAVEGADOR — enquanto o editor agora lê a
 * parede como São Paulo. Nesta máquina os dois coincidem e nada aparecia;
 * conferido sob `TZ=UTC` que a suíte ainda passava, então não havia defeito
 * ativo. Mas duas réguas para a mesma string é como o B54 nasceu, e um teste
 * com janela curta (`emMinutos(5)`) quebraria só no CI.
 */
function emMinutos(min: number): string {
  return paraCampoDataHora(new Date(Date.now() + min * 60_000));
}

/** Abre "Novo aviso" e espera o diálogo montar. */
async function abrirNovo() {
  render(<NovoAvisoButton />);
  fireEvent.click(screen.getByRole("button", { name: /Novo aviso/ }));
  await waitFor(() => expect(screen.getByRole("dialog")).toBeTruthy());
}

/** O texto de erro ligado a um campo pelo `aria-describedby`. */
function erroLigadoA(campo: HTMLElement): string | null {
  const id = campo.getAttribute("aria-describedby");
  if (!id) return null;
  return document.getElementById(id)?.textContent ?? null;
}

beforeEach(() => {
  h.avisos = [];
  h.auditoria = [];
  h.seq = 0;
  h.orgs = [{ id: "org_1" }, { id: "org_2" }];
});

/**
 * Desmonta E DEIXA O RADIX TERMINAR o que agendou.
 *
 * `cleanup()` sozinho deixava este arquivo flaky (1 falha a cada ~3 execuções,
 * sempre num teste de FOCO). A causa não é o produto: ao fechar, o `Dialog`
 * restaura o foco no gatilho de forma assíncrona, e esse trabalho agendado
 * sobrevivia ao fim do teste — caía no teste SEGUINTE e roubava o foco que o
 * editor tinha acabado de mover para o campo inválido.
 *
 * O `setTimeout(0)` dentro de `act` drena essa fila com a árvore já desmontada,
 * onde a restauração não tem em quem mexer. Teste de foco que "passa quase
 * sempre" é pior do que teste nenhum: ele treina o time a reexecutar até
 * ficar verde.
 */
afterEach(async () => {
  cleanup();
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
});

/* ── R1: erro POR CAMPO ───────────────────────────────────────────────────── */

describe("erro por campo (R1) — corpo vazio", () => {
  it("acende aria-invalid, liga a mensagem por aria-describedby e leva o FOCO ao campo", async () => {
    await abrirNovo();
    digitar(titulo(), "Manutenção programada no domingo");
    // corpo fica vazio

    // Linha de base do teste de FOCO abaixo: se ela não existisse, "o foco está
    // no corpo" poderia ser verdade por acaso e a asserção não provaria nada.
    expect(document.activeElement).not.toBe(corpo());

    await salvar();

    await waitFor(() => expect(corpo().getAttribute("aria-invalid")).toBe("true"));

    // A mensagem não está solta na tela: está LIGADA ao campo.
    const msg = erroLigadoA(corpo());
    expect(msg).toMatch(/pelo menos/i);

    // WCAG 3.3.1: o campo inválido recebe o foco. Sem isso, num diálogo rolável
    // o erro pode nascer fora da viewport e a pessoa vê o botão "não fazer nada".
    await waitFor(() => expect(document.activeElement).toBe(corpo()));

    // E o campo VÁLIDO não é marcado por tabela.
    expect(titulo().getAttribute("aria-invalid")).toBeNull();
  });

  it("a mensagem é anunciada (role=alert), não só pintada de vermelho", async () => {
    await abrirNovo();
    digitar(titulo(), "Manutenção programada no domingo");
    await salvar();

    await waitFor(() => expect(corpo().getAttribute("aria-invalid")).toBe("true"));
    const id = corpo().getAttribute("aria-describedby")!;
    expect(document.getElementById(id)?.getAttribute("role")).toBe("alert");
  });

  it("nada foi gravado — o erro de forma para antes do banco", async () => {
    await abrirNovo();
    digitar(titulo(), "Manutenção programada no domingo");
    await salvar();

    await waitFor(() => expect(corpo().getAttribute("aria-invalid")).toBe("true"));
    expect(h.avisos).toHaveLength(0);
    expect(h.auditoria).toHaveLength(0);
  });
});

describe("erro por campo (R1) — dois campos inválidos ao mesmo tempo", () => {
  /**
   * O sintoma pior da versão antiga: só a PRIMEIRA issue do Zod voltava, então
   * quem errasse título E corpo consertava um, reenviava, e só então descobria
   * o outro.
   */
  it("título E corpo acendem DE UMA VEZ", async () => {
    await abrirNovo();
    digitar(titulo(), "ab"); // mínimo é 3
    digitar(corpo(), "curto"); // mínimo é 10
    await salvar();

    await waitFor(() => expect(titulo().getAttribute("aria-invalid")).toBe("true"));
    expect(corpo().getAttribute("aria-invalid")).toBe("true");
    expect(erroLigadoA(titulo())).toMatch(/pelo menos 3/i);
    expect(erroLigadoA(corpo())).toMatch(/pelo menos 10/i);
  });

  it("o foco vai ao PRIMEIRO na ordem visual (título), não ao último a falhar", async () => {
    await abrirNovo();
    digitar(titulo(), "ab");
    digitar(corpo(), "curto");
    await salvar();

    await waitFor(() => expect(document.activeElement).toBe(titulo()));
  });

  it("corpo inválido e título válido: o foco desce para o corpo", async () => {
    await abrirNovo();
    digitar(titulo(), "Título perfeitamente válido");
    digitar(corpo(), "curto");
    await salvar();

    await waitFor(() => expect(document.activeElement).toBe(corpo()));
  });

  it("consertar um campo e reenviar limpa o erro dele", async () => {
    await abrirNovo();
    digitar(titulo(), "ab");
    digitar(corpo(), "curto");
    await salvar();
    await waitFor(() => expect(titulo().getAttribute("aria-invalid")).toBe("true"));

    digitar(titulo(), "Agora o título está bom");
    digitar(corpo(), "E o corpo também está com tamanho suficiente.");
    await salvar();

    await waitFor(() => expect(h.avisos).toHaveLength(1));
    // Diálogo fechou: o sucesso não deixa erro para trás.
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("erro por campo (R1) — o link é um par, e o erro sabe de qual metade", () => {
  it("URL sem rótulo acende o RÓTULO", async () => {
    await abrirNovo();
    digitar(titulo(), "Aviso com link pela metade");
    digitar(corpo(), "Corpo com tamanho suficiente para passar.");
    digitar(screen.getByLabelText(/^Endereço do link/), "https://status.exemplo.com");
    await salvar();

    const rotulo = screen.getByLabelText(/^Rótulo do link/);
    await waitFor(() => expect(rotulo.getAttribute("aria-invalid")).toBe("true"));
    expect(erroLigadoA(rotulo)).toMatch(/rótulo/i);
  });

  it("URL não-https acende a URL, e o foco vai para ela", async () => {
    await abrirNovo();
    digitar(titulo(), "Aviso com link inseguro");
    digitar(corpo(), "Corpo com tamanho suficiente para passar.");
    digitar(screen.getByLabelText(/^Rótulo do link/), "Ver status");
    digitar(screen.getByLabelText(/^Endereço do link/), "http://status.exemplo.com");
    await salvar();

    const url = screen.getByLabelText(/^Endereço do link/);
    await waitFor(() => expect(url.getAttribute("aria-invalid")).toBe("true"));
    expect(erroLigadoA(url)).toMatch(/https/i);
    await waitFor(() => expect(document.activeElement).toBe(url));
  });
});

describe("erro por campo (R1) — o 422 de data também aponta um campo", () => {
  /**
   * 422 não é erro de forma: as duas datas são datas. Mas a pessoa precisa saber
   * ONDE mexer, então ele acende `endsAt` E mantém a frase geral no alerta —
   * a explicação ("senão o aviso nunca aparece") não cabe embaixo do campo.
   */
  it("fim antes do início acende o campo Termina em E o alerta do topo", async () => {
    await abrirNovo();
    digitar(titulo(), "Janela invertida");
    digitar(corpo(), "Corpo com tamanho suficiente para passar.");
    digitar(comeco(), emMinutos(120));
    digitar(fim(), emMinutos(60));
    await salvar();

    await waitFor(() => expect(fim().getAttribute("aria-invalid")).toBe("true"));
    expect(erroLigadoA(fim())).toMatch(/depois do início/i);

    const dialogo = screen.getByRole("dialog");
    expect(within(dialogo).getByText(/nunca aparece/i)).toBeTruthy();
    expect(h.avisos).toHaveLength(0);
  });

  it("data de início ilegível não chega ao servidor — acende o campo na hora", async () => {
    await abrirNovo();
    digitar(titulo(), "Sem data de início");
    digitar(corpo(), "Corpo com tamanho suficiente para passar.");
    digitar(comeco(), "");
    await salvar();

    await waitFor(() => expect(comeco().getAttribute("aria-invalid")).toBe("true"));
    await waitFor(() => expect(document.activeElement).toBe(comeco()));
  });
});

/* ── R4: dirty state ──────────────────────────────────────────────────────── */

describe("dirty state (R4)", () => {
  /** Relógio congelado pelo mesmo motivo do teste de "digitar e apagar" abaixo. */
  it("fechar SEM alterações não pede confirmação", async () => {
    const relogio = vi.spyOn(Date, "now").mockReturnValue(new Date("2026-08-06T10:00:00Z").getTime());
    try {
      await abrirNovo();
      fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));

      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
      expect(screen.queryByText(/Descartar as alterações/)).toBeNull();
    } finally {
      relogio.mockRestore();
    }
  });

  /**
   * A REGRESSÃO DA DERIVA DE RELÓGIO — e é ela que faltava.
   *
   * O `baseline` do dirty state já foi comparado contra `estadoInicial(aviso)`
   * RECOMPUTADO a cada render. Para um aviso novo, esse baseline contém
   * `startsAt = agora + 1h`: virado o minuto com o diálogo aberto, ele deixava
   * de bater com o campo e o formulário ficava sujo PARA SEMPRE. Como escrever
   * um aviso leva mais de um minuto, todo "Novo aviso" pedia confirmação ao
   * cancelar, mesmo intocado.
   *
   * Os outros testes desta seção congelam `Date.now`, então nenhum deles pegava
   * isso — o `evaluator` provou mutando a correção de volta e vendo os 19
   * continuarem verdes. Este avança o relógio DE PROPÓSITO entre abrir e
   * cancelar, que é a única forma de trancar a correção.
   */
  it("o relógio andar durante a edição NÃO deixa o formulário sujo", async () => {
    const t0 = new Date("2026-08-06T10:00:30Z").getTime();
    const relogio = vi.spyOn(Date, "now").mockReturnValue(t0);
    try {
      await abrirNovo();
      digitar(corpo(), "escrevi");
      // Um minuto e um segundo depois. O segundo `digitar` é essencial: ele
      // força o re-render em que o `sujo` é recalculado. Sem um render depois
      // da virada, o valor continua o da renderização anterior e o teste
      // passaria mesmo com o bug de volta — foi assim que uma primeira versão
      // deste caso sobreviveu à mutação e teve de ser jogada fora.
      relogio.mockReturnValue(t0 + 61_000);
      digitar(corpo(), "");

      fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));

      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
      expect(screen.queryByRole("alertdialog")).toBeNull();
    } finally {
      relogio.mockRestore();
    }
  });

  it("fechar COM alterações pede confirmação, e o editor continua montado atrás", async () => {
    await abrirNovo();
    digitar(corpo(), "Um rascunho que custou dez minutos para escrever.");
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));

    await waitFor(() => expect(screen.getByRole("alertdialog")).toBeTruthy());
    expect(screen.getByText(/Descartar as alterações/)).toBeTruthy();
    // O editor NÃO foi desmontado — é o que permite voltar com o texto.
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("'Continuar editando' preserva o texto — é o ponto inteiro da confirmação", async () => {
    await abrirNovo();
    const rascunho = "Um rascunho que custou dez minutos para escrever.";
    digitar(corpo(), rascunho);
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    await waitFor(() => expect(screen.getByRole("alertdialog")).toBeTruthy());

    fireEvent.click(screen.getByRole("button", { name: "Continuar editando" }));

    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(corpo().value).toBe(rascunho);
  });

  it("'Descartar' fecha os dois diálogos", async () => {
    await abrirNovo();
    digitar(corpo(), "Texto que será jogado fora de propósito.");
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    await waitFor(() => expect(screen.getByRole("alertdialog")).toBeTruthy());

    fireEvent.click(screen.getByRole("button", { name: "Descartar" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("Esc também passa pela confirmação — é a tecla que joga fora sem querer", async () => {
    await abrirNovo();
    digitar(corpo(), "Texto em risco.");
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });

    await waitFor(() => expect(screen.getByRole("alertdialog")).toBeTruthy());
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  /**
   * ⚠️ RELÓGIO CONGELADO, e não é preciosismo de teste.
   *
   * `sujo` compara o formulário contra `estadoInicial(aviso)` RECOMPUTADO a cada
   * render, e para um aviso NOVO esse baseline inclui
   * `startsAt = agora + 1h` — um valor que muda de minuto em minuto. Assim que o
   * relógio de parede cruza um minuto com o diálogo aberto, o baseline deixa de
   * bater com o que está no campo e o formulário fica "sujo" para sempre, sem
   * ninguém ter digitado nada (defeito reportado no gate; repro nos comentários
   * do relatório).
   *
   * Sem congelar, este teste passaria quase sempre e falharia quando a suíte
   * calhasse de cruzar a virada do minuto — um flaky de 1 em 60 que ninguém
   * consegue reproduzir. Congelado, ele testa o que diz testar: apagar o que se
   * digitou volta a ser limpo.
   */
  it("digitar e APAGAR volta a ser limpo — o dirty compara com o inicial, não com 'foi tocado'", async () => {
    const relogio = vi.spyOn(Date, "now").mockReturnValue(new Date("2026-08-06T10:00:00Z").getTime());
    try {
      await abrirNovo();
      digitar(corpo(), "escrevi");
      digitar(corpo(), "");
      fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));

      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
      expect(screen.queryByRole("alertdialog")).toBeNull();
    } finally {
      relogio.mockRestore();
    }
  });

  it("na EDIÇÃO, voltar o campo ao valor original também volta a ser limpo", async () => {
    const linha = {
      id: "av_1",
      title: "Título original",
      body: "Corpo original com tamanho suficiente.",
      linkLabel: null,
      linkUrl: null,
      kind: "AVISO" as const,
      state: "RASCUNHO" as const,
      audience: { tipo: "TODOS" as const },
      startsAtISO: new Date(Date.now() - 3600_000).toISOString(),
      endsAtISO: null,
      clinicasAlcancadas: 2,
      leituras: 0,
      noAr: false,
    };
    function Host() {
      const [open, setOpen] = React.useState(true);
      return <AnnouncementEditor aviso={linha} open={open} onOpenChange={setOpen} />;
    }
    render(<Host />);
    await waitFor(() => expect(screen.getByRole("dialog")).toBeTruthy());

    digitar(titulo(), "Título mexido");
    digitar(titulo(), "Título original");
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("salvar com sucesso fecha DIRETO, sem perguntar sobre descarte", async () => {
    await abrirNovo();
    digitar(titulo(), "Aviso completo e válido");
    digitar(corpo(), "Corpo com tamanho suficiente para passar no schema.");
    await salvar();

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(h.avisos).toHaveLength(1);
    expect(h.auditoria.map((l) => l.action)).toEqual(["announcement.created"]);
  });
});
