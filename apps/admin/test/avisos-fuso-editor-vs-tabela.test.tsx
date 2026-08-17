import * as React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { AnnouncementRow } from "@repo/contracts";

/**
 * B54 / CRITÉRIO 6 — O EDITOR E A TABELA MOSTRAM O MESMO HORÁRIO.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ POR QUE ESTE ARQUIVO EXISTE: O CRITÉRIO NUNCA TINHA SIDO EXECUTADO
 *
 * O critério 6 do sprint 2 da SPEC-PRE-PENTEST diz, literalmente: *"O editor de
 * avisos e a tabela mostram o MESMO horário para o mesmo aviso, com `TZ` do
 * processo diferente de São Paulo."*
 *
 * O gate daquele sprint deu 🟢 citando "a régua única em `fuso.ts`" — prova por
 * CONSTRUÇÃO, não por execução. O `evaluator` derrubou com uma medição simples:
 * **revertendo o B54 inteiro e rodando a suíte do admin com `TZ=UTC`, passavam
 * 69 arquivos e 1190 testes, zero vermelho.** O conserto era integralmente
 * revertível sem nenhum sinal.
 *
 * É a forma de falha que esta base já nomeou cinco vezes: as duas pontas certas
 * e o fio entre elas sem dono (B141, B190, B303, B320, B329). Aqui as duas
 * pontas são duas TELAS, e o fio é a régua que elas dividem.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * COMO ESTE ARQUIVO MEDE
 *
 * Um aviso, UM instante, as duas telas renderizadas na mesma execução:
 *
 *   • a TABELA formata com `Intl` e `timeZone: "America/Sao_Paulo"` fixo — ela
 *     sempre esteve certa, e é a régua que o editor passou a seguir;
 *   • o EDITOR preenche o `<input type="datetime-local">` com a hora de parede.
 *
 * Se as duas concordarem, a hora que a pessoa LÊ na lista é a mesma que ela vê
 * ao abrir para editar. Se discordarem, ela reagenda um aviso para consertar um
 * erro que não existe — que é o B54 inteiro em uma frase.
 *
 * ⚠️ E o `TZ` do processo é FORÇADO para UTC, com sonda conferindo que pegou.
 * Sem isso o arquivo não prova nada: a máquina de quem desenvolve está em São
 * Paulo, onde o código defeituoso ACERTA. É a mesma armadilha do B352.
 */

const TZ_ORIGINAL = process.env.TZ;

/** 10/08/2026 às 03:00 em São Paulo. Em UTC é 06:00 do mesmo dia. */
const INSTANTE = "2026-08-10T06:00:00.000Z";
/** O que a tela deve mostrar, nas duas, quando lida em São Paulo. */
const HORA_EM_SAO_PAULO = "03:00";
/** O que apareceria se alguém lesse em UTC — o defeito do B54. */
const HORA_EM_UTC = "06:00";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {}, push: () => {} }) }));
vi.mock("@/lib/actions/announcements", () => ({
  saveAnnouncement: async () => ({ ok: true, data: { id: "an_1" } }),
  publishAnnouncement: async () => ({ ok: true, data: {} }),
  archiveAnnouncement: async () => ({ ok: true, data: {} }),
  countAnnouncementReach: async () => ({ ok: true, data: { clinicas: 0 } }),
}));

const { AnnouncementEditor } = await import(
  "@/app/(admin)/avisos/_components/announcement-editor"
);
const { AnnouncementsTable } = await import(
  "@/app/(admin)/avisos/_components/announcements-table"
);

const AVISO: AnnouncementRow = {
  id: "an_1",
  title: "Manutenção programada",
  body: "O sistema fica indisponível por uma hora.",
  linkLabel: null,
  linkUrl: null,
  kind: "NOVIDADE",
  state: "RASCUNHO",
  audience: { tipo: "TODOS" },
  startsAtISO: INSTANTE,
  endsAtISO: null,
  clinicasAlcancadas: 0,
  leituras: 0,
  noAr: false,
};

beforeAll(() => {
  process.env.TZ = "UTC";
});

afterAll(() => {
  if (TZ_ORIGINAL === undefined) delete process.env.TZ;
  else process.env.TZ = TZ_ORIGINAL;
});

afterEach(cleanup);

describe("B54 — a mesma hora nas duas telas, com o processo fora de São Paulo", () => {
  it("SONDA DO AMBIENTE: o processo realmente enxerga UTC", () => {
    /*
     * Se esta asserção falhar, NADA neste arquivo vale — o `TZ` não pegou e
     * estaríamos medindo São Paulo contra São Paulo, onde o defeito não aparece.
     */
    /*
     * ⚠️ `getHours()` e NÃO `getTimezoneOffset()`, e a escolha tem história: a
     * primeira versão desta sonda usava o offset, e a trava `check-fuso.mjs`
     * reprovou o arquivo — com razão, é o padrão do B54. A saída fácil seria
     * pôr este arquivo na allowlist; a certa é não precisar dela, porque
     * allowlist é por ARQUIVO INTEIRO e cegaria estes testes para os quatro
     * padrões, para sempre.
     *
     * `getHours()` discrimina sozinho: 6 sob UTC, 3 sob São Paulo.
     */
    expect(new Date(INSTANTE).getHours()).toBe(6);
  });

  it("a TABELA mostra a hora de São Paulo", () => {
    render(<AnnouncementsTable rows={[AVISO]} />);

    const texto = document.body.textContent ?? "";
    expect(texto).toContain(HORA_EM_SAO_PAULO);
    expect(texto).not.toContain(HORA_EM_UTC);
  });

  /**
   * ☠️ ESTE É O CASO QUE REPROVA COM O B54 DE VOLTA.
   *
   * Com `getTimezoneOffset()` e o processo em UTC, o campo vinha
   * `2026-08-10T06:00` — a hora de UTC —, enquanto a tabela ao lado dizia 03:00.
   */
  it("o EDITOR mostra a MESMA hora que a tabela — não a do processo", () => {
    render(<AnnouncementEditor aviso={AVISO} open onOpenChange={() => {}} />);

    const campo = screen.getByLabelText(/começa em/i) as HTMLInputElement;
    expect(campo.value).toBe(`2026-08-10T${HORA_EM_SAO_PAULO}`);
    expect(campo.value).not.toBe(`2026-08-10T${HORA_EM_UTC}`);
  });

  /**
   * A afirmação do critério, escrita como ele a escreve: as duas telas, o mesmo
   * aviso, o mesmo horário. Não é redundante com os dois de cima — eles fixam
   * cada lado contra um literal; este fixa a RELAÇÃO, que é o que o B54
   * quebrava. Se um dia as duas mudarem juntas de régua, os de cima reprovam e
   * este continua verde, e é assim que se distingue "mudou" de "divergiu".
   */
  it("editor e tabela concordam — a relação, que é o que o B54 quebrava", () => {
    const { unmount } = render(<AnnouncementsTable rows={[AVISO]} />);
    const daTabela = (document.body.textContent ?? "").match(/\d{2}:\d{2}/)?.[0];
    unmount();

    render(<AnnouncementEditor aviso={AVISO} open onOpenChange={() => {}} />);
    const doEditor = (screen.getByLabelText(/começa em/i) as HTMLInputElement).value.slice(11, 16);

    expect(daTabela).toBeTruthy();
    expect(doEditor).toBe(daTabela);
  });
});
