import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * ✅ A FRANQUIA DE IA COMO FEATURE — O QUE A TELA DIZ (D78/D79, sprint 3 da
 * SPEC-PRE-PENTEST, critérios 1, 2, 3, 4 e 9).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * POR QUE ESTE TESTE ENTRA PELA TELA E NÃO PELO HELPER
 *
 * A régua desta série é a "ligação sem dono": as duas pontas certas e o fio sem
 * teste (B141, B190, B303, B320, B329 — cinco vezes nesta base). Um teste de
 * `aiQuotaWarning` prova a conta; ele NÃO prova que alguém a chama, nem que o
 * resultado chega a um pixel. Então tudo aqui monta o componente e lê o texto
 * que o médico leria.
 *
 * ⚠️ E "entrar pela tela" não basta por si: o `mensagemDeRecusa` tinha as duas
 * pontas certas e nenhum teste no fio, e uma mutação que o fazia devolver o
 * código cru passava reto pela suíte inteira. O último `describe` deste arquivo
 * existe por causa disso.
 *
 * O runner de componente do app é o D47 da SPEC-WEB-SITE — mesmo padrão de
 * mocks do `session-client.test.tsx` ao lado.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * O QUE CADA CASO REPROVA (a mutação, não a intenção)
 *
 * • critério 1 — apagar o `aiQuota.limit` ou o `aiQuotaResetLabel()` da caixa de
 *   bloqueio: a tela volta a dizer só "esgotada", e os dois casos de "as três
 *   coisas" ficam vermelhos.
 * • critério 2 — remover o cartão "Sem gravação" ou a frase do registro manual
 *   da caixa de bloqueio.
 * • critério 3 — trocar `Math.ceil(limit * 0.75)` por `limit * 0.8` (aparece em
 *   40, e o caso de 38 exige o aviso), por `Math.floor` (37 passaria a avisar, e
 *   o caso de 37 exige silêncio), ou tirar a guarda de `exhausted`.
 * • critério 4 — remover a guarda de `limit === null`: `Math.ceil(null * 0.75)`
 *   é 0, `used >= 0` é sempre verdadeiro, e o plano Pro passa a ser avisado com
 *   uso ZERO.
 * • critério 9 — remover o ramo `snap.aiQuotaBlocked` do estado FALHOU: o
 *   "Tentar novamente" reaparece num lugar onde ele não pode funcionar.
 */

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("qrcode", () => ({ default: { toDataURL: async () => "data:image/png;base64,x" } }));
vi.mock("./recorder", () => ({ Recorder: () => null }));

const acoes = vi.hoisted(() => ({
  chooseCapture: vi.fn(),
  createPairingToken: vi.fn(async () => ({ ok: true as const, data: { token: "tok" } })),
  startManualEntry: vi.fn(async () => ({ ok: true as const })),
  retryProcessing: vi.fn(async () => ({ ok: true as const })),
  /** Capturados para ler o QUE foi dito ao médico, e por QUAL canal. */
  toastError: vi.fn(),
  toastWarning: vi.fn(),
}));

/*
 * ⚠️ O mock expõe `warning` porque o CÓDIGO usa `warning` — não o contrário. Um
 * mock que só conhece `{ success, error }` obrigaria a asserção a se acomodar ao
 * dublê, e o teste passaria a medir o mock em vez da tela.
 */
vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: acoes.toastError, warning: acoes.toastWarning },
}));

vi.mock("@/lib/actions/scribe", () => ({
  chooseCapture: acoes.chooseCapture,
  createPairingToken: acoes.createPairingToken,
  discardSession: vi.fn(),
  reopenMethodChoice: vi.fn(),
  retryProcessing: acoes.retryProcessing,
  startManualEntry: acoes.startManualEntry,
}));

import { MethodChooser, SessionClient } from "./session-client";
import { AI_QUOTA_DRAFT_FAILURE, AI_QUOTA_ERROR } from "@repo/contracts";
import { aiQuotaResetLabel } from "@/lib/ai-quota-notice";

/** Junta o texto visível da tela — a copy é escrita em pedaços (JSX aninhado). */
function textoDaTela(): string {
  return document.body.textContent ?? "";
}

function renderChooser(aiQuota: { used: number; limit: number | null; exhausted: boolean }) {
  return render(
    <MethodChooser
      sessionId="sess_1"
      aiQuota={aiQuota}
      isAdmin={false}
      onComputer={async () => {}}
      onCelular={async () => {}}
      onDitar={async () => {}}
      onManual={() => {}}
      /* B446 fatia 4c: a trava do "Digitar o prontuário" passou a vir do pai.
         Em repouso aqui — este arquivo mede a tela de franquia, não a janela
         sem resposta (essa mora na grade da fatia). */
      manualPending={false}
      onDiscard={() => {}}
    />,
  );
}

/* ── Critérios 1 e 2: o bloqueio explicado, com o manual aberto ──────────── */

describe("franquia esgotada: a tela diz o quê, quantas e quando volta", () => {
  it("as TRÊS coisas aparecem — e não o código cru `franquia_ia_esgotada`", () => {
    renderChooser({ used: 50, limit: 50, exhausted: true });

    const texto = textoDaTela();

    // (1) O QUÊ.
    expect(
      screen.getByRole("heading", { name: /a franquia de consultas com IA do mês acabou/i }),
    ).toBeInTheDocument();
    // (2) QUANTAS o plano inclui — o número do plano, não uma frase genérica.
    expect(texto).toMatch(/50 consultas com IA por mês/i);
    // (3) QUANDO volta — o primeiro dia do mês seguinte, por extenso.
    expect(texto).toContain(aiQuotaResetLabel());
    expect(texto).toMatch(/1º de \p{L}+ de \d{4}/u);

    // ⚠️ O que a tela mostrava antes deste sprint em três caminhos diferentes.
    expect(texto, "código de erro cru na cara do médico").not.toContain("franquia_ia_esgotada");
  });

  it("o teto do plano vem do dado, não de um 50 escrito na tela", () => {
    // Plano Clínica. Um `50` fixo na copy passaria no caso anterior e morre aqui.
    renderChooser({ used: 200, limit: 200, exhausted: true });

    expect(textoDaTela()).toMatch(/200 consultas com IA por mês/i);
  });

  it("o registro manual continua oferecido NA MESMA tela (critério 2)", () => {
    renderChooser({ used: 50, limit: 50, exhausted: true });

    // A ação: o cartão "Sem gravação" segue com botão, ao contrário dos três de IA.
    expect(screen.getByRole("heading", { level: 3, name: /sem gravação/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /digitar o prontuário/i })).toBeEnabled();
    // E a caixa de bloqueio DIZ que ele continua liberado — bloquear a IA não
    // pode dar a entender que a consulta não acontece.
    expect(textoDaTela()).toMatch(/registro manual continua liberado/i);
  });

  it("os três métodos com IA ficam sem botão — nada que prometa o que não vai acontecer", () => {
    renderChooser({ used: 50, limit: 50, exhausted: true });

    expect(screen.queryByRole("button", { name: /gravar neste aparelho/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /usar o microfone do PC/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /ditar pelo microfone/i })).toBeNull();
  });
});

/* ── Critério 3: o aviso de proximidade, na consulta exata ──────────────── */

describe("aviso de proximidade a partir de 75% do teto", () => {
  /**
   * ☠️ O PAR QUE DEFINE A RÉGUA. Com teto 50, 75% dá 37,5 — e como não existe
   * meia consulta, o arredondamento é PARA CIMA: nada em 37, aviso em 38. Os dois
   * casos juntos é que fixam o limiar; um só deixaria passar tanto o `floor`
   * quanto um ratio diferente.
   */
  it("NADA em 37 usadas de 50", () => {
    renderChooser({ used: 37, limit: 50, exhausted: false });

    expect(textoDaTela()).not.toMatch(/consultas com IA neste mês/i);
  });

  it("AVISA em 38 usadas de 50, dizendo quantas restam", () => {
    renderChooser({ used: 38, limit: 50, exhausted: false });

    expect(
      screen.getByRole("heading", { name: /restam 12 consultas com IA neste mês/i }),
    ).toBeInTheDocument();
    // O aviso também já diz quando volta e que o manual segue — a pessoa decide
    // com a informação inteira, não só com o susto.
    expect(textoDaTela()).toContain(aiQuotaResetLabel());
  });

  it("o mesmo limiar no teto de 200: nada em 149, aviso em 150", () => {
    const { unmount } = renderChooser({ used: 149, limit: 200, exhausted: false });
    expect(textoDaTela()).not.toMatch(/consultas com IA neste mês/i);
    unmount();

    renderChooser({ used: 150, limit: 200, exhausted: false });
    expect(
      screen.getByRole("heading", { name: /restam 50 consultas com IA neste mês/i }),
    ).toBeInTheDocument();
  });

  it("uma única restante fala no singular", () => {
    renderChooser({ used: 49, limit: 50, exhausted: false });

    expect(
      screen.getByRole("heading", { name: /resta 1 consulta com IA neste mês/i }),
    ).toBeInTheDocument();
  });

  /** ⚠️ Depois de esgotar quem fala é a caixa do critério 1, e ela sozinha. */
  it("não repete o aviso depois de esgotado", () => {
    renderChooser({ used: 50, limit: 50, exhausted: true });

    expect(textoDaTela()).not.toMatch(/restam? \d+ consultas? com IA neste mês/i);
    expect(
      screen.getByRole("heading", { name: /a franquia de consultas com IA do mês acabou/i }),
    ).toBeInTheDocument();
  });
});

/* ── Critério 4: plano sem teto nunca é avisado ─────────────────────────── */

describe("plano sem teto (limit null) não recebe aviso nenhum", () => {
  /**
   * ☠️ O CASO QUE QUEBRA EM SILÊNCIO. `used >= limit * 0.8` com `limit === null`
   * vira `used >= 0` — sempre verdadeiro. O plano Pro, cuja franquia é
   * "unlimited", seria avisado de que está acabando com uso ZERO.
   */
  it("uso zero: nada", () => {
    renderChooser({ used: 0, limit: null, exhausted: false });

    expect(textoDaTela()).not.toMatch(/consultas com IA neste mês/i);
    expect(textoDaTela()).not.toMatch(/acabou/i);
  });

  it("uso alto: continua nada — não há teto do qual se aproximar", () => {
    renderChooser({ used: 4210, limit: null, exhausted: false });

    expect(textoDaTela()).not.toMatch(/consultas com IA neste mês/i);
    // E os três métodos com IA seguem disponíveis.
    expect(screen.getByRole("button", { name: /usar o microfone do PC/i })).toBeEnabled();
  });
});

/* ── Critério 9: falha irrecuperável leva ao manual, sem botão inútil ───── */

/**
 * O `SessionClient` assina o SSE ao montar. jsdom não tem `EventSource`, e o
 * stub é local (não vai para o `test/setup.ts`): quem precisa de stream é esta
 * tela, e stub global some do radar de quem lê o teste.
 */
class EventSourceFalso {
  static ultima: EventSourceFalso | null = null;
  onmessage: ((e: { data: string }) => void) | null = null;
  constructor(readonly url: string) {
    EventSourceFalso.ultima = this;
  }
  close() {}
  /** Empurra um quadro do stream, como o worker faria pelo banco. */
  emitir(payload: Record<string, unknown>) {
    this.onmessage?.({ data: JSON.stringify(payload) });
  }
}

const eventSourceOriginal = globalThis.EventSource;

beforeEach(() => {
  EventSourceFalso.ultima = null;
  acoes.startManualEntry.mockClear();
  acoes.retryProcessing.mockClear();
  acoes.chooseCapture.mockReset();
  acoes.toastError.mockClear();
  acoes.toastWarning.mockClear();
  globalThis.EventSource = EventSourceFalso as unknown as typeof EventSource;
});

afterEach(() => {
  globalThis.EventSource = eventSourceOriginal;
});

function renderSessao() {
  return render(
    <SessionClient
      sessionId="sess_1"
      patientName="Ana"
      initialState="FALHOU"
      captureMethod={null}
      isPairedDevice={false}
      canStart
      aiQuota={{ used: 10, limit: 50, exhausted: false }}
      isAdmin={false}
    />,
  );
}

describe("tela FALHOU: a ação certa para cada tipo de falha", () => {
  it("falha de pipeline: oferece reprocessar E o manual", () => {
    renderSessao();
    act(() => {
      EventSourceFalso.ultima?.emitir({
        state: "FALHOU",
        error: "Deepgram fora do ar",
        aiQuotaBlocked: false,
      });
    });

    expect(screen.getByRole("button", { name: /tentar novamente/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /continuar no modo manual/i })).toBeInTheDocument();
  });

  /**
   * ☠️ O CASO QUE MENTIA. A recusa por franquia é definitiva até virar o mês, e a
   * tela oferecia "Tentar novamente" como ação PRIMÁRIA — um botão cuja única
   * consequência possível é repetir a negativa.
   *
   * ⚠️ E o sinal chega pelo STREAM, não pelo prop do render: a `aiQuota` desta
   * sessão diz `exhausted: false` (a página foi montada antes da gravação, quando
   * ainda havia folga). Uma implementação que decidisse pelo prop mostraria o
   * botão aqui — é exatamente a corrida em que outro médico da clínica consome os
   * últimos créditos enquanto esta consulta é gravada.
   */
  it("recusa por franquia: NÃO oferece reprocessar, e o manual é a ação primária", () => {
    renderSessao();
    act(() => {
      EventSourceFalso.ultima?.emitir({
        state: "FALHOU",
        error: AI_QUOTA_DRAFT_FAILURE,
        aiQuotaBlocked: true,
      });
    });

    expect(
      screen.queryByRole("button", { name: /tentar novamente/i }),
      "botão que só repete a negativa",
    ).toBeNull();
    expect(
      screen.getByRole("button", { name: /registrar o prontuário manualmente/i }),
    ).toBeEnabled();
    // E a tela explica por quê, com o quando volta — não é um erro genérico.
    expect(textoDaTela()).toContain(aiQuotaResetLabel());
  });

  it("o botão do manual chama a action de registro manual", async () => {
    renderSessao();
    act(() => {
      EventSourceFalso.ultima?.emitir({ state: "FALHOU", aiQuotaBlocked: true });
    });

    await act(async () => {
      screen.getByRole("button", { name: /registrar o prontuário manualmente/i }).click();
    });

    expect(acoes.startManualEntry).toHaveBeenCalledWith({ sessionId: "sess_1" });
  });
});

/* ── A CORRIDA: a recusa que chega DEPOIS da tela já ter sido montada ────── */

/**
 * ☠️ A LIGAÇÃO SEM DONO QUE ESTE SPRINT CRIOU (B141, B190, B303, B320, B329).
 *
 * A tela explica a franquia esgotada quando ela JÁ estava esgotada no render. Mas
 * existe um segundo caminho: a franquia estoura ENTRE o render e o clique —
 * outro médico da clínica consome os últimos créditos enquanto esta tela está
 * aberta. Aí a `chooseCapture` recusa e a única coisa que o médico vê é um toast.
 *
 * ⚠️ Este sprint consolidou três call-sites que repetiam essa frase (com duas
 * redações diferentes) num helper só — `mensagemDeRecusa`. E o helper nasceu SEM
 * TRAVA: uma mutação que o fizesse devolver `error` cru deixava a suíte INTEIRA
 * verde, com `franquia_ia_esgotada` de volta à cara do médico — o defeito exato
 * que a D78 existe para consertar. Medido, não suposto.
 *
 * ⚠️ E o que se afirma aqui é a AUSÊNCIA do código cru e a PRESENÇA dos fatos —
 * nunca a redação literal. Trava que exige a frase inteira reprova qualquer
 * melhoria de copy e vira ruído que a próxima pessoa desliga.
 */
describe("recusa na corrida: o toast diz os fatos, nunca o código cru", () => {
  /** Renderiza a escolha de método com folga na franquia e clica no método pedido. */
  async function clicarComRecusa(nomeDoBotao: RegExp, error: string) {
    acoes.chooseCapture.mockResolvedValue({ ok: false, error });
    render(
      <SessionClient
        sessionId="sess_1"
        patientName="Ana"
        initialState="CONSENTIDA"
        captureMethod={null}
        isPairedDevice={false}
        canStart
        // Com folga de propósito: no render havia crédito. A recusa vem do servidor.
        aiQuota={{ used: 10, limit: 50, exhausted: false }}
        isAdmin={false}
      />,
    );

    await act(async () => {
      screen.getByRole("button", { name: nomeDoBotao }).click();
    });

    const avisos = acoes.toastWarning.mock.calls;
    const erros = acoes.toastError.mock.calls;
    expect(avisos.length + erros.length, "nenhum toast, ou mais de um").toBe(1);
    return {
      canal: avisos.length === 1 ? ("warning" as const) : ("error" as const),
      mensagem: String((avisos[0] ?? erros[0])?.[0] ?? ""),
    };
  }

  it("pelo computador: nada de `franquia_ia_esgotada`, e diz o que acabou e quando volta", async () => {
    const { mensagem, canal } = await clicarComRecusa(
      /usar o microfone do PC/i,
      AI_QUOTA_ERROR,
    );

    // ☠️ O código cru vem da constante, não escrito à mão: se ela mudar, a trava acompanha.
    expect(mensagem, "o código de erro cru chegou ao médico").not.toContain(AI_QUOTA_ERROR);
    // Os FATOS que a D78 manda dizer, sem exigir a redação.
    expect(mensagem, "não diz que a franquia acabou").toMatch(/franquia/i);
    expect(mensagem).toMatch(/acabou|esgotad/i);
    expect(mensagem, "não diz quando volta").toContain(aiQuotaResetLabel());
    expect(mensagem, "não aponta a saída").toMatch(/manual/i);
    /*
     * ⚠️ E PELO CANAL DE AVISO, não de erro. A D78 diz que limite de plano "é
     * feature de produto, não erro de sistema" — as outras quatro superfícies já o
     * tratam como aviso, e o sonner anuncia `error` como erro (vermelho do
     * `richColors`, e "erro" no leitor de tela).
     */
    expect(canal, "franquia esgotada saiu pelo canal de ERRO").toBe("warning");
  });

  /**
   * ⚠️ Os três métodos com IA passam pelo MESMO helper agora. Se um deles voltar a
   * ter tradução própria, é aqui que aparece — foi a duplicação com duas redações
   * diferentes que este sprint removeu.
   */
  it("por ditado: mesma tradução e mesmo canal, sem código cru", async () => {
    const { mensagem, canal } = await clicarComRecusa(/ditar pelo microfone/i, AI_QUOTA_ERROR);

    expect(mensagem).not.toContain(AI_QUOTA_ERROR);
    expect(mensagem).toContain(aiQuotaResetLabel());
    expect(canal).toBe("warning");
  });

  /**
   * ⚠️ E o helper NÃO pode engolir os outros erros. Traduzir só o que se sabe
   * traduzir: um "Sessão não encontrada." precisa chegar inteiro, senão o médico
   * (e quem estiver de plantão) perde o diagnóstico.
   */
  /**
   * ⚠️ E o helper NÃO pode engolir os outros erros — nem no texto, nem no canal.
   * "Sessão não encontrada." continua ERRO, porque é erro: rebaixar tudo a aviso
   * para a franquia caber seria trocar um sinal errado por outro.
   */
  it("erro que não é de franquia passa inteiro, e continua no canal de erro", async () => {
    const { mensagem, canal } = await clicarComRecusa(
      /usar o microfone do PC/i,
      "Sessão não encontrada.",
    );

    expect(mensagem).toBe("Sessão não encontrada.");
    expect(mensagem).not.toMatch(/franquia/i);
    expect(canal, "erro de verdade foi rebaixado a aviso").toBe("error");
  });
});

