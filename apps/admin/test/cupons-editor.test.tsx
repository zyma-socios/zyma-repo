import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * O DIÁLOGO DE CRIAR CUPOM — `planos/_components/coupon-editor.tsx`.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * O QUE ESTE ARQUIVO PROTEGE
 *
 * D51 tirou a rede: não há tabela local de cupom, não há transação, não há
 * rollback. O que sai deste diálogo chega ao Stripe e vira um desconto aplicável
 * numa cobrança real. As duas mitigações que sobraram do lado da tela são a
 * confirmação em duas etapas e a ESTABILIDADE DO CARIMBO — e a segunda é a que
 * quebra em silêncio.
 *
 * `criadoEm` entra no sha256 que vira a `idempotencyKey` (ver
 * `buildCouponIdempotencyKey`), e o cliente do Stripe roda com
 * `maxNetworkRetries: 0`. Se o carimbo mudar entre duas tentativas da MESMA
 * confirmação, um dos dois desfechos acontece, e nenhum deles aparece na tela:
 * ou o Stripe devolve `idempotency_error`, ou nasce um SEGUNDO desconto ativo.
 *
 * Nada disso é visível a olho nu numa revisão — o código "parece certo" nos dois
 * casos. Daí o relógio FALSO e a comparação byte a byte dos payloads: é a única
 * forma de reprovar a versão em que alguém remonta o pedido a cada retry.
 *
 * Só o `Date` é falsificado (`toFake: ["Date"]`): `setTimeout` e microtasks
 * continuam reais, senão o `startTransition` das actions travaria o `waitFor`.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * A TERCEIRA COISA QUE ESTE ARQUIVO PROTEGE: `primeiraCompraApenas`
 *
 * `restrictions.first_time_transaction` é IMUTÁVEL no Stripe depois da criação —
 * cupom que nascer aberto fica aberto para sempre, e não há retrofit. Foi o
 * replay do B42, e o gate de segurança reprovou a versão em que o painel criava
 * cupom sem a trava.
 *
 * Por isso o contrato tirou o `.default` (ver o docblock do campo em
 * `@repo/contracts/coupon`) e a tela pergunta com DOIS RÁDIOS sem preseleção. O
 * que os testes abaixo defendem é justamente a ausência de default: um `false`
 * que aparecesse sozinho passaria em qualquer teste que só olhasse o payload —
 * ele é um valor legítimo. O que o reprova é o estado inicial NÃO MARCADO e o
 * erro de formulário ao submeter sem responder.
 */

const h = vi.hoisted(() => ({
  /** Todo payload que chegou à action, na ordem. */
  chamadas: [] as Record<string, unknown>[],
  resposta: { ok: true } as
    | { ok: true }
    | { ok: false; code: string; error: string },
  refreshes: 0,
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    refresh: () => {
      h.refreshes += 1;
    },
  }),
}));

vi.mock("@/lib/actions/coupons", () => ({
  createCoupon: async (input: Record<string, unknown>) => {
    h.chamadas.push(input);
    return h.resposta.ok
      ? { ok: true, data: { couponId: "cpn_1", promotionCode: String(input.code) } }
      : { ok: false, code: h.resposta.code, error: h.resposta.error };
  },
}));

const { CouponEditor } = await import("@/app/(admin)/planos/_components/coupon-editor");

const T0 = new Date("2026-08-08T12:00:00.000Z");

beforeEach(() => {
  h.chamadas = [];
  h.resposta = { ok: true };
  h.refreshes = 0;
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(T0);
});

afterEach(() => {
  vi.useRealTimers();
  cleanup();
});

/* ── Helpers ──────────────────────────────────────────────────────────────── */

function abrir() {
  render(<CouponEditor modo="test" />);
  fireEvent.click(screen.getByRole("button", { name: /Novo cupom/ }));
  return screen.getByRole("dialog");
}

/**
 * As duas respostas de "quem pode resgatar", pelo NOME ACESSÍVEL.
 *
 * Buscar por `role: "radio"` e não por texto: as duas frases também aparecem no
 * resumo da etapa 2 (é o ponto do resumo), e um `getByText` casaria com as duas
 * telas. O papel separa o controle da prosa.
 */
const RESGATE = {
  /** `primeiraCompraApenas: false` — "Sim — para qualquer cliente". */
  qualquer: /para qualquer cliente/,
  /** `primeiraCompraApenas: true` — "Não — só para quem nunca assinou". */
  novos: /nunca assinou/,
} as const;

const escolherResgate = (quem: keyof typeof RESGATE) =>
  fireEvent.click(screen.getByRole("radio", { name: RESGATE[quem] }));

/**
 * Preenche a etapa 1 com um cupom válido de percentual.
 *
 * ⚠️ `quemResgata` tem default no HELPER, e de propósito NÃO na tela: os testes
 * que não têm nada a dizer sobre a trava precisam de um formulário completo para
 * chegar à etapa 2, e repetir a escolha em vinte testes esconderia a única coisa
 * que importa aqui — que a TELA não escolhe por ninguém. `null` é o caminho de
 * quem quer justamente não responder (ver "a trava do B42").
 */
function preencher({
  codigo = "LANCAMENTO20",
  percentual = "20",
  usos = "",
  validade = "",
  quemResgata = "qualquer",
}: {
  codigo?: string;
  percentual?: string;
  usos?: string;
  validade?: string;
  quemResgata?: keyof typeof RESGATE | null;
} = {}) {
  fireEvent.change(screen.getByLabelText(/^Código/), { target: { value: codigo } });
  fireEvent.change(screen.getByLabelText(/Percentual de desconto/), {
    target: { value: percentual },
  });
  if (usos) {
    fireEvent.change(screen.getByLabelText(/Limite de usos/), { target: { value: usos } });
  }
  if (validade) {
    fireEvent.change(screen.getByLabelText(/Válido até/), { target: { value: validade } });
  }
  if (quemResgata !== null) escolherResgate(quemResgata);
}

const irParaConfirmacao = () =>
  fireEvent.click(screen.getByRole("button", { name: "Revisar antes de criar" }));

const confirmar = (nome: string | RegExp = "Criar cupom") =>
  fireEvent.click(screen.getByRole("button", { name: nome }));

/**
 * Espera o botão existir COM O NOME PEDIDO e estar habilitado.
 *
 * ⚠️ Duas janelas diferentes se fecham aqui, e a segunda é a que fazia flake.
 *
 *   1. `startTransition` limpa o `isPending` num tick POSTERIOR ao `setState` do
 *      erro, então "o alerta apareceu" não implica "o botão já destravou".
 *      Clicar no intervalo é um no-op silencioso.
 *
 *   2. Enquanto `loading`, o `Button` do DS envolve os filhos num
 *      `<span aria-hidden>` e publica um `role="status"` com "Carregando…" —
 *      ou seja, o NOME ACESSÍVEL do botão deixa de ser "Tentar de novo" e passa
 *      a ser "Carregando…" (`packages/ui/src/button.tsx:89-107`). Uma asserção
 *      seca de `getByRole("button", { name: /Tentar de novo/ })` logo depois do
 *      `waitFor` do alerta joga uma moeda contra esse intervalo: passa sozinha e
 *      falha com a suíte inteira em paralelo. Era a instabilidade reportada pelo
 *      `qa-tester`.
 *
 * `getByRole` com `name` dentro do `waitFor` fecha as duas de uma vez: ele só
 * encontra o botão quando o nome já voltou, e aí o `disabled` também já é final.
 */
async function esperarBotao(nome: string | RegExp): Promise<HTMLButtonElement> {
  return await waitFor(() => {
    const botao = screen.getByRole("button", { name: nome }) as HTMLButtonElement;
    expect(botao.disabled).toBe(false);
    return botao;
  });
}

async function clicarQuandoLiberar(nome: string | RegExp) {
  await esperarBotao(nome);
  fireEvent.click(screen.getByRole("button", { name: nome }));
}

/* ── As duas etapas ───────────────────────────────────────────────────────── */

describe("as duas etapas", () => {
  it("a etapa 1 NÃO cria nada — revisar não é confirmar", async () => {
    abrir();
    preencher();
    irParaConfirmacao();

    await waitFor(() => expect(screen.getByText(/Confirme o cupom/)).toBeTruthy());
    expect(h.chamadas).toEqual([]);
  });

  it("a etapa 2 mostra o resumo em PORTUGUÊS, não os parâmetros da API", async () => {
    abrir();
    preencher({ percentual: "50", usos: "100", validade: "2026-12-31" });
    irParaConfirmacao();

    const dialogo = screen.getByRole("dialog");
    await waitFor(() =>
      expect(dialogo.textContent).toMatch(
        /50% de desconto na primeira cobrança, até 100 usos, válido até 31\/12\/2026/,
      ),
    );
    // O contraexemplo que motivou a etapa: vocabulário de API não é conferível.
    expect(dialogo.textContent).not.toMatch(/percent_off|repeating|maxRedemptions/);
  });

  it("fechar o diálogo na etapa 2 não cria nada", async () => {
    abrir();
    preencher();
    irParaConfirmacao();
    await waitFor(() => expect(screen.getByText(/Confirme o cupom/)).toBeTruthy());

    fireEvent.click(screen.getByRole("button", { name: "Fechar" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(h.chamadas).toEqual([]);
  });

  it("só o clique em Criar cupom chama a action", async () => {
    abrir();
    preencher({ codigo: "PROMO10", percentual: "10" });
    irParaConfirmacao();
    await waitFor(() => expect(screen.getByText(/Confirme o cupom/)).toBeTruthy());

    confirmar();

    await waitFor(() => expect(h.chamadas).toHaveLength(1));
    expect(h.chamadas[0]).toMatchObject({
      code: "PROMO10",
      percentOff: 10,
      amountOffCents: null,
      duration: "once",
      durationInMonths: null,
      maxRedemptions: null,
      redeemBy: null,
    });
    expect(h.refreshes).toBe(1);
  });
});

/* ── O carimbo ────────────────────────────────────────────────────────────── */

describe("o carimbo `criadoEm`", () => {
  it("nasce na ENTRADA da etapa 2, não no clique de criar", async () => {
    abrir();
    preencher();
    irParaConfirmacao();
    await waitFor(() => expect(screen.getByText(/Confirme o cupom/)).toBeTruthy());

    // A pessoa lê a confirmação por meio minuto antes de decidir.
    vi.setSystemTime(new Date(T0.getTime() + 30_000));
    confirmar();

    await waitFor(() => expect(h.chamadas).toHaveLength(1));
    expect(h.chamadas[0]?.criadoEm).toBe(T0.toISOString());
  });

  it("RETRY reenvia o carimbo IDÊNTICO — é o que mantém a idempotência de pé", async () => {
    h.resposta = { ok: false, code: "bad_gateway", error: "O Stripe não respondeu." };
    abrir();
    preencher();
    irParaConfirmacao();
    await waitFor(() => expect(screen.getByText(/Confirme o cupom/)).toBeTruthy());

    confirmar();
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /Tentar de novo/ })).toBeTruthy(),
    );
    expect(h.chamadas).toHaveLength(1);

    // O relógio anda entre as tentativas — que é o ponto inteiro do teste.
    vi.setSystemTime(new Date(T0.getTime() + 5 * 60_000));
    h.resposta = { ok: true };
    await clicarQuandoLiberar(/Tentar de novo/);
    await waitFor(() => expect(h.chamadas).toHaveLength(2));

    /*
     * Byte a byte, e não só o `criadoEm`: a `idempotencyKey` é um sha256 do
     * payload INTEIRO. Qualquer campo que fosse remontado a cada tentativa
     * mudaria a chave do mesmo jeito.
     */
    expect(h.chamadas[1]).toEqual(h.chamadas[0]);
  });

  it("VOLTAR e reconfirmar é uma confirmação NOVA — carimbo novo, cupom novo", async () => {
    h.resposta = { ok: false, code: "conflict", error: "Já existe um cupom com esse código." };
    abrir();
    preencher();
    irParaConfirmacao();
    await waitFor(() => expect(screen.getByText(/Confirme o cupom/)).toBeTruthy());
    confirmar();
    await waitFor(() => expect(screen.getByRole("alert")).toBeTruthy());
    expect(h.chamadas).toHaveLength(1);

    await clicarQuandoLiberar("Voltar e editar");
    await waitFor(() => expect(screen.getByLabelText(/^Código/)).toBeTruthy());

    vi.setSystemTime(new Date(T0.getTime() + 60_000));
    h.resposta = { ok: true };
    fireEvent.change(screen.getByLabelText(/^Código/), { target: { value: "PROMO30" } });
    irParaConfirmacao();
    await waitFor(() => expect(screen.getByText(/Confirme o cupom/)).toBeTruthy());
    confirmar();

    await waitFor(() => expect(h.chamadas).toHaveLength(2));
    // Editar é pedir outra coisa. Repetir o carimbo aqui faria o Stripe recusar
    // com `idempotency_error` (mesma chave, parâmetros diferentes).
    expect(h.chamadas[1]?.criadoEm).not.toBe(h.chamadas[0]?.criadoEm);
    expect(h.chamadas[1]?.code).toBe("PROMO30");
  });

  it("reabrir o diálogo começa do zero — carimbo velho não sobrevive", async () => {
    abrir();
    preencher();
    irParaConfirmacao();
    await waitFor(() => expect(screen.getByText(/Confirme o cupom/)).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    // Um carimbo com mais de 24h é recusado pela action
    // (`COUPON_CARIMBO_JANELA_MS`): a chave de idempotência dele já expirou no
    // Stripe, então ele não protege mais contra duplicata.
    vi.setSystemTime(new Date(T0.getTime() + 26 * 3600_000));
    fireEvent.click(screen.getByRole("button", { name: /Novo cupom/ }));
    await waitFor(() => expect(screen.getByRole("dialog")).toBeTruthy());

    expect((screen.getByLabelText(/^Código/) as HTMLInputElement).value).toBe("");
    expect(screen.getByText(/Etapa 1 de 2/)).toBeTruthy();
  });
});

/* ── O espelho do Zod ─────────────────────────────────────────────────────── */

describe("a validação espelhada barra a etapa 2 sem tocar a rede", () => {
  it("código fora de A-Z0-9 não avança", async () => {
    abrir();
    preencher({ codigo: "PROMO-10" });
    irParaConfirmacao();

    await waitFor(() =>
      expect(screen.getByText(/apenas letras de A a Z e números/)).toBeTruthy(),
    );
    expect(screen.queryByText(/Confirme o cupom/)).toBeNull();
    expect(h.chamadas).toEqual([]);
  });

  it("código curto demais não avança", async () => {
    abrir();
    preencher({ codigo: "AB" });
    irParaConfirmacao();

    await waitFor(() => expect(screen.getByText(/pelo menos 3 caracteres/)).toBeTruthy());
    expect(h.chamadas).toEqual([]);
  });

  it("percentual acima de 100 não avança", async () => {
    abrir();
    preencher({ percentual: "150" });
    irParaConfirmacao();

    await waitFor(() => expect(screen.getByText(/não pode passar de 100%/)).toBeTruthy());
    expect(h.chamadas).toEqual([]);
  });

  it("percentual quebrado não avança — o contrato exige inteiro", async () => {
    abrir();
    preencher({ percentual: "33.3" });
    irParaConfirmacao();

    await waitFor(() => expect(screen.getByText(/número inteiro/)).toBeTruthy());
    expect(h.chamadas).toEqual([]);
  });

  it("data de validade no passado não avança — espelho do 422, não do 400", async () => {
    abrir();
    preencher({ validade: "2020-01-01" });
    irParaConfirmacao();

    await waitFor(() => expect(screen.getByText(/data de validade já passou/)).toBeTruthy());
    expect(h.chamadas).toEqual([]);
  });

  it("o campo com erro é marcado para o leitor de tela, não só pintado", async () => {
    abrir();
    preencher({ codigo: "AB" });
    irParaConfirmacao();

    await waitFor(() =>
      expect(screen.getByLabelText(/^Código/).getAttribute("aria-invalid")).toBe("true"),
    );
    const descrito = screen.getByLabelText(/^Código/).getAttribute("aria-describedby") ?? "";
    expect(descrito).toMatch(/-erro\b/);
  });

  it("o FOCO vai para o primeiro campo inválido — senão a tela não responde", async () => {
    /*
     * O `<form>` é `noValidate`: não há bolha nativa. Sem mover o foco, clicar
     * em "Revisar" com o código inválido pinta os campos e não diz NADA a quem
     * usa leitor de tela — `aria-invalid` e `aria-describedby` só são lidos ao
     * FOCAR o campo, e o foco continuaria no botão. A tela simplesmente não
     * responderia (WCAG 3.3.1 / 4.1.3).
     */
    abrir();
    preencher({ codigo: "AB" });
    irParaConfirmacao();

    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByLabelText(/^Código/)),
    );
  });

  it("o foco vai para o PRIMEIRO na ordem visual, não para o último validado", async () => {
    // Código e percentual errados ao mesmo tempo: o foco é do código, que vem
    // antes na tela. Procurar o erro de baixo para cima é o que ninguém faz.
    abrir();
    preencher({ codigo: "AB", percentual: "999" });
    irParaConfirmacao();

    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByLabelText(/^Código/)),
    );
  });
});

/* ── A trava do B42: `primeiraCompraApenas` ───────────────────────────────── */

describe("quem pode resgatar — a trava que o Stripe não deixa mudar depois", () => {
  it("abre SEM preseleção — o silêncio não pode virar `false`", () => {
    /*
     * O teste que reprova o `.default(false)`.
     *
     * Um default passaria despercebido em qualquer asserção sobre o payload:
     * `false` é um valor legítimo, e a criação funcionaria. O que denuncia o
     * default é o estado INICIAL — se alguma das duas opções já vem marcada, a
     * tela respondeu a pergunta no lugar da pessoa, numa restrição permanente
     * que decide quem consegue tirar dinheiro da conta.
     */
    abrir();
    const radios = screen.getAllByRole("radio") as HTMLInputElement[];
    expect(radios).toHaveLength(2);
    expect(radios.every((r) => !r.checked)).toBe(true);
  });

  it("submeter sem escolher é ERRO de formulário, e não avança nem toca a rede", async () => {
    abrir();
    preencher({ quemResgata: null });
    irParaConfirmacao();

    await waitFor(() =>
      expect(screen.getByText(/Escolha quem pode resgatar/)).toBeTruthy(),
    );
    // O resto do formulário estava VÁLIDO: o único motivo de não avançar é a
    // ausência de resposta.
    expect(screen.queryByText(/Confirme o cupom/)).toBeNull();
    expect(h.chamadas).toEqual([]);
  });

  it("a recusa é dita ao leitor de tela: grupo inválido e mensagem ligada", async () => {
    // Pintar o texto de vermelho não chega — sem `aria-invalid` no grupo e sem o
    // `aria-describedby` apontando para a mensagem, quem usa leitor de tela ouve
    // "grupo de rádio" e nada mais.
    abrir();
    preencher({ quemResgata: null });
    irParaConfirmacao();

    const grupo = await waitFor(() => {
      const g = screen.getByRole("radiogroup");
      expect(g.getAttribute("aria-invalid")).toBe("true");
      return g;
    });
    const descrito = grupo.getAttribute("aria-describedby") ?? "";
    expect(descrito).toMatch(/-erro\b/);
    const idErro = descrito.split(" ").find((id) => id.endsWith("-erro"))!;
    expect(document.getElementById(idErro)?.textContent).toMatch(/Escolha quem pode resgatar/);
  });

  it("o foco recusado vai para o PRIMEIRO rádio do grupo", async () => {
    /*
     * Com nenhuma opção marcada, o primeiro rádio é o ponto de entrada do grupo
     * (é onde o Tab cai) — e é o que o leitor de tela anuncia junto do rótulo do
     * grupo e do `aria-describedby` com a mensagem. Focar o segundo faria a
     * leitura começar pelo meio da pergunta.
     */
    abrir();
    preencher({ quemResgata: null });
    irParaConfirmacao();

    await waitFor(() => {
      const radios = screen.getAllByRole("radio");
      expect(document.activeElement).toBe(radios[0]);
    });
  });

  it("a ajuda avisa que a trava é PERMANENTE — é o que justifica perguntar", () => {
    // O mesmo fato que o estado vazio da seção ensina sobre o FUNDADOR (B42). Sem
    // esta frase, a pergunta parece burocracia e a resposta vira chute.
    abrir();
    const grupo = screen.getByRole("radiogroup");
    const descrito = grupo.getAttribute("aria-describedby") ?? "";
    const idAjuda = descrito.split(" ").find((id) => id.endsWith("-ajuda"))!;
    expect(document.getElementById(idAjuda)?.textContent).toMatch(/não dá para mudar depois/i);
  });

  it("escolher a resposta LIMPA o erro — a tela não fica devendo o vermelho", async () => {
    abrir();
    preencher({ quemResgata: null });
    irParaConfirmacao();
    await waitFor(() => expect(screen.getByText(/Escolha quem pode resgatar/)).toBeTruthy());

    escolherResgate("novos");

    await waitFor(() => expect(screen.queryByText(/Escolha quem pode resgatar/)).toBeNull());
  });
});

describe("a etapa 2 mostra a restrição — omiti-la desmontaria a razão da etapa", () => {
  it("restrito: a frase termina em `só para quem nunca assinou`", async () => {
    abrir();
    preencher({ percentual: "50", usos: "100", quemResgata: "novos" });
    irParaConfirmacao();

    const dialogo = screen.getByRole("dialog");
    await waitFor(() =>
      expect(dialogo.textContent).toMatch(
        /50% de desconto na primeira cobrança, até 100 usos, só para quem nunca assinou\./,
      ),
    );
  });

  it("aberto: a frase diz `para qualquer cliente` — informação, não silêncio", async () => {
    /*
     * O caso aberto PRECISA aparecer. Uma frase que só falasse do caso restrito
     * ensinaria, pelo silêncio, que o outro não tem consequência — e o outro é
     * justamente o que o B42 mostrou ser caro.
     */
    abrir();
    preencher({ percentual: "50", quemResgata: "qualquer" });
    irParaConfirmacao();

    const dialogo = screen.getByRole("dialog");
    await waitFor(() =>
      expect(dialogo.textContent).toMatch(/50% de desconto na primeira cobrança, para qualquer cliente\./),
    );
  });

  it("o payload leva a resposta escolhida, nos DOIS sentidos", async () => {
    abrir();
    preencher({ codigo: "SONOVOS", quemResgata: "novos" });
    irParaConfirmacao();
    await waitFor(() => expect(screen.getByText(/Confirme o cupom/)).toBeTruthy());
    confirmar();
    await waitFor(() => expect(h.chamadas).toHaveLength(1));
    expect(h.chamadas[0]).toMatchObject({ code: "SONOVOS", primeiraCompraApenas: true });

    cleanup();
    abrir();
    preencher({ codigo: "ABERTO", quemResgata: "qualquer" });
    irParaConfirmacao();
    await waitFor(() => expect(screen.getByText(/Confirme o cupom/)).toBeTruthy());
    confirmar();
    await waitFor(() => expect(h.chamadas).toHaveLength(2));
    expect(h.chamadas[1]).toMatchObject({ code: "ABERTO", primeiraCompraApenas: false });
  });

  it("reabrir o diálogo ESQUECE a resposta anterior — reabrir não é responder", async () => {
    /*
     * O caso que um `useState(false)` reaproveitado deixaria passar: a pessoa cria
     * um cupom restrito, abre de novo para criar outro e a tela traz a resposta do
     * anterior. O segundo cupom herdaria uma trava permanente que ninguém escolheu
     * para ele.
     */
    abrir();
    preencher({ codigo: "PRIMEIRO", quemResgata: "novos" });
    irParaConfirmacao();
    await waitFor(() => expect(screen.getByText(/Confirme o cupom/)).toBeTruthy());
    confirmar();
    await waitFor(() => expect(h.chamadas).toHaveLength(1));

    fireEvent.click(screen.getByRole("button", { name: /Novo cupom/ }));
    await waitFor(() => expect(screen.getByRole("dialog")).toBeTruthy());

    const radios = screen.getAllByRole("radio") as HTMLInputElement[];
    expect(radios.every((r) => !r.checked)).toBe(true);
  });
});

/* ── Os códigos de erro do servidor ───────────────────────────────────────── */

describe("cada código de erro leva a uma providência diferente", () => {
  it("502 do Stripe: diz que nada foi alterado e MANTÉM o caminho do retry", async () => {
    h.resposta = {
      ok: false,
      code: "bad_gateway",
      error: "Não foi possível criar o cupom no Stripe. Confira a lista antes de tentar de novo.",
    };
    abrir();
    preencher();
    irParaConfirmacao();
    await waitFor(() => expect(screen.getByText(/Confirme o cupom/)).toBeTruthy());
    confirmar();

    await waitFor(() => expect(screen.getByRole("alert")).toBeTruthy());
    expect(screen.getByRole("alert").textContent).toMatch(/nada foi alterado/i);
    // `esperarBotao` e não `getByRole` seco: enquanto o `isPending` não limpa, o
    // nome acessível do botão ainda é "Carregando…". Ver o docblock do helper.
    expect(await esperarBotao(/Tentar de novo/)).toBeTruthy();
  });

  it("429: diz que nada se perdeu, em vez de erro genérico", async () => {
    h.resposta = {
      ok: false,
      code: "rate_limit",
      error: "Muitas ações seguidas. Espere alguns instantes e tente de novo.",
    };
    abrir();
    preencher();
    irParaConfirmacao();
    await waitFor(() => expect(screen.getByText(/Confirme o cupom/)).toBeTruthy());
    confirmar();

    await waitFor(() => expect(screen.getByRole("alert")).toBeTruthy());
    expect(screen.getByRole("alert").textContent).toMatch(/nada se perdeu/i);
  });

  it("409: o problema é o código, não o formulário", async () => {
    h.resposta = {
      ok: false,
      code: "conflict",
      error: "Já existe um cupom com o código PROMO10. Escolha outro código.",
    };
    abrir();
    preencher({ codigo: "PROMO10" });
    irParaConfirmacao();
    await waitFor(() => expect(screen.getByText(/Confirme o cupom/)).toBeTruthy());
    confirmar();

    await waitFor(() => expect(screen.getByRole("alert")).toBeTruthy());
    expect(screen.getByRole("alert").textContent).toMatch(/já está em uso/i);
    // Ainda dá para voltar e trocar o código — o caminho que resolve.
    expect(screen.getByRole("button", { name: "Voltar e editar" })).toBeTruthy();
  });

  it("500 (o ÓRFÃO): o botão de confirmar SOME — repetir criaria um segundo desconto", async () => {
    /*
     * O passo 5 de `createCoupon`: o Stripe confirmou e a auditoria falhou. O
     * cupom PODE existir, e a própria mensagem do servidor manda NÃO repetir.
     * Deixar "Tentar de novo" ali seria a tela convidando exatamente a ação que
     * a mensagem desaconselha — com carimbo novo, criando um segundo cupom
     * ativo.
     */
    h.resposta = {
      ok: false,
      code: "internal",
      error:
        "O cupom PROMO10 PODE ter sido criado no Stripe, mas não conseguimos registrar a operação. NÃO repita — confira a lista de cupons.",
    };
    abrir();
    preencher({ codigo: "PROMO10" });
    irParaConfirmacao();
    await waitFor(() => expect(screen.getByText(/Confirme o cupom/)).toBeTruthy());
    confirmar();

    await waitFor(() => expect(screen.getByRole("alert")).toBeTruthy());
    expect(screen.queryByRole("button", { name: /Tentar de novo/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Criar cupom" })).toBeNull();
    expect(screen.getByRole("button", { name: /Fechar e conferir a lista/ })).toBeTruthy();
  });
});

/* ── O modo, no instante da decisão ───────────────────────────────────────── */

describe("o selo de modo", () => {
  it("aparece DENTRO do diálogo — o modal cobre o cabeçalho da seção", () => {
    render(<CouponEditor modo="live" />);
    fireEvent.click(screen.getByRole("button", { name: /Novo cupom/ }));

    const dialogo = screen.getByRole("dialog");
    expect(dialogo.textContent).toMatch(/modo real/i);
  });

  it("o modo entra na DESCRIÇÃO do diálogo — é o que o leitor de tela lê na abertura", () => {
    /*
     * O selo é visual. O que chega a quem não enxerga é o `aria-describedby` que
     * o Radix liga ao diálogo — lido uma vez, na abertura, sem depender de
     * região viva. Sem esta frase, o aviso mais caro do painel só existiria para
     * quem vê a cor.
     */
    render(<CouponEditor modo="live" />);
    fireEvent.click(screen.getByRole("button", { name: /Novo cupom/ }));

    const descricaoId = screen.getByRole("dialog").getAttribute("aria-describedby")!;
    expect(document.getElementById(descricaoId)?.textContent).toMatch(/MODO REAL/);
  });

  it("no modo teste a descrição diz que nada real é afetado", () => {
    render(<CouponEditor modo="test" />);
    fireEvent.click(screen.getByRole("button", { name: /Novo cupom/ }));

    const descricaoId = screen.getByRole("dialog").getAttribute("aria-describedby")!;
    expect(document.getElementById(descricaoId)?.textContent).toMatch(
      /nenhuma cobrança real/i,
    );
  });
});

/* ── Foco entre as etapas ─────────────────────────────────────────────────── */

describe("o foco acompanha a etapa", () => {
  it("entrar na etapa 2 leva o foco ao resumo — o conteúdo que a etapa existe para ler", async () => {
    // Sem isto, o botão "Revisar" é desmontado com o foco em cima dele e o foco
    // cai no `<body>`; volta só porque o `FocusScope` do Radix refoca o
    // container — comportamento certo, mas acidental.
    abrir();
    preencher();
    irParaConfirmacao();

    await waitFor(() => {
      const foco = document.activeElement as HTMLElement | null;
      expect(foco?.textContent).toMatch(/O cupom que será criado/);
    });
  });

  it("no erro sem retry seguro, o foco vai para a EXPLICAÇÃO, não para o botão trocado", async () => {
    /*
     * O botão "Criar cupom" vira "Fechar e conferir a lista" na MESMA posição: o
     * React reaproveita o nó DOM, o foco fica onde estava e o botão troca de
     * significado em silêncio (WCAG 3.2.2). Um Enter reflexo depois do erro
     * faria a coisa oposta da esperada — que aqui é criar um segundo desconto
     * ativo.
     */
    h.resposta = {
      ok: false,
      code: "internal",
      error: "O cupom PODE ter sido criado. NÃO repita.",
    };
    abrir();
    preencher();
    irParaConfirmacao();
    await waitFor(() => expect(screen.getByText(/Confirme o cupom/)).toBeTruthy());
    confirmar();

    await waitFor(() => {
      const foco = document.activeElement as HTMLElement | null;
      expect(foco?.textContent).toMatch(/NÃO repita/);
    });
  });
});

/* ── A confirmação de sucesso ─────────────────────────────────────────────── */

describe("a confirmação de sucesso", () => {
  it("some ao abrir o diálogo de novo — ela fala de um cupom que não é mais o assunto", async () => {
    abrir();
    preencher({ codigo: "PROMO10" });
    irParaConfirmacao();
    await waitFor(() => expect(screen.getByText(/Confirme o cupom/)).toBeTruthy());
    confirmar();
    await waitFor(() => expect(screen.getByText(/Cupom PROMO10 criado/)).toBeTruthy());

    fireEvent.click(screen.getByRole("button", { name: /Novo cupom/ }));

    await waitFor(() => expect(screen.queryByText(/Cupom PROMO10 criado/)).toBeNull());
  });
});
