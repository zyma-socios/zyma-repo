import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { TooltipProvider } from "@repo/ui/tooltip";
import type { FinanceTxRow } from "@/components/financeiro/types";

/**
 * B68 — DIÁLOGO DE FINANCEIRO REABERTO COM DADO VELHO.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * O QUE ESTE ARQUIVO MEDE (e o que ele deliberadamente NÃO mede)
 *
 * O caso barato — abrir a linha A, fechar, abrir a linha B — PASSA no código
 * defeituoso: a identidade do estado derivado é o `id`, e ids diferentes
 * ressincronizam. Um teste desses daria verde nos dois lados e não provaria
 * nada. Por isso todo teste aqui reabre A MESMA LINHA:
 *
 *   1. abre a linha X;
 *   2. muda o formulário (salvando, ou abandonando o rascunho);
 *   3. reabre a MESMA linha X;
 *   4. exige o valor DO SERVIDOR na tela — nunca o resíduo da abertura anterior.
 *
 * O passo 4 é o que separa os dois estados do código. Ele nunca compara o
 * campo com o texto que a pessoa digitou (isso o código defeituoso também
 * satisfaz, porque o resíduo É o que ela digitou): compara com o valor
 * CANÔNICO que o servidor devolve — dinheiro reformatado (`1.234,5` gravado
 * vira `1234,50` na volta), nome sem espaço nas pontas, ou simplesmente o
 * valor original quando o rascunho foi abandonado.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * POR QUE OS PAIS SÃO RENDERIZADOS, E NÃO OS DIÁLOGOS SOZINHOS
 *
 * O defeito só existe no ciclo abrir → fechar → reabrir, que mora no pai
 * (`LedgerList`, `FinanceSettings`): é ele que guarda o alvo em estado e
 * decide se o diálogo continua montado. Montar o diálogo direto no teste
 * escolheria por ele a metade que está sendo corrigida.
 *
 * O `router.refresh()` do save é simulado por `rerender` com as props novas —
 * as duas telas penduram num Server Component (`app/(app)/financeiro/page.tsx`
 * e `app/(app)/ajustes/financeiro/page.tsx`, ambos `async` + `force-dynamic`),
 * então o refresh de fato repõe as props. Simular isso com props é o
 * equivalente honesto dentro do jsdom.
 */

const h = vi.hoisted(() => ({
  refreshes: 0,
  salvos: [] as Record<string, unknown>[],
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    refresh: () => {
      h.refreshes += 1;
    },
    push: () => {},
  }),
}));

vi.mock("sonner", () => ({
  toast: { success: () => {}, error: () => {} },
}));

/** Toda a borda de servidor destas telas num lugar só: nada aqui toca rede. */
vi.mock("@/lib/actions/financeiro", () => {
  const registra = async (input: Record<string, unknown>) => {
    h.salvos.push(input);
    return { ok: true };
  };
  return {
    settleTransaction: registra,
    updateTransaction: registra,
    cancelTransaction: registra,
    createTransaction: registra,
    createTransfer: registra,
    upsertFinanceAccount: registra,
    upsertFinanceCategory: registra,
    upsertPayoutRule: registra,
    archiveFinanceAccount: registra,
    deleteFinanceCategory: registra,
    deletePayoutRule: registra,
    setClinicPricing: registra,
    issueReceipt: async () => ({ ok: true, data: { url: "https://exemplo/recibo" } }),
    getFinanceAttachmentUrl: async () => ({ ok: true, data: { url: "https://exemplo/anexo" } }),
    uploadFinanceAttachment: registra,
  };
});

const { LedgerList } = await import("@/components/financeiro/ledger-list");
const { FinanceSettings } = await import("@/components/financeiro/finance-settings");

/* ── Fixtures ─────────────────────────────────────────────────────────────── */

const CONTAS = [
  {
    id: "acc_1",
    name: "Banco principal",
    kind: "BANCO" as const,
    cardFeeBps: null,
    archived: false,
    initialCents: 0,
    balanceCents: 0,
  },
];

const CATEGORIAS = [
  {
    id: "cat_1",
    name: "Aluguel",
    type: "DESPESA" as const,
    system: false,
    archived: false,
  },
];

function linha(over: Partial<FinanceTxRow> = {}): FinanceTxRow {
  return {
    id: "tx_1",
    type: "DESPESA",
    status: "PREVISTO",
    description: "Aluguel da sala",
    amountCents: 30_000,
    feeCents: 0,
    method: null,
    accountId: "acc_1",
    accountName: "Banco principal",
    categoryId: "cat_1",
    categoryName: "Aluguel",
    dueDateISO: "2026-08-20T00:00:00.000Z",
    paidAtISO: null,
    installmentIndex: null,
    installmentCount: null,
    recurring: false,
    groupId: null,
    appointmentId: null,
    professionalId: null,
    professionalName: null,
    patientId: null,
    patientName: null,
    hasReceipt: false,
    hasAttachment: false,
    notes: null,
    ...over,
  };
}

/**
 * O `TooltipProvider` vem do `AppShell` na vida real (as duas telas ficam
 * debaixo dele); sem ele o `InfoHint` das duas telas explode ao montar.
 */
function Ledger({ rows }: { rows: FinanceTxRow[] }) {
  return (
    <TooltipProvider>
      <LedgerList
        rows={rows}
        accounts={CONTAS}
        categories={CATEGORIAS}
        canOperate
        canReceipt={false}
        canAttach={false}
        emptyTitle="Nada aqui"
        emptyDescription="Nenhum lançamento."
      />
    </TooltipProvider>
  );
}

const REGRAS = [
  {
    id: "rule_1",
    professionalId: "prof_1",
    professionalName: "Dra. Ana",
    mode: "PERCENTUAL" as const,
    percentBps: 6000,
    fixedCents: null,
    base: "BRUTO" as const,
    active: true,
  },
];

function Ajustes({
  accounts = CONTAS,
  categories = CATEGORIAS,
  rules = REGRAS,
}: {
  accounts?: typeof CONTAS;
  categories?: typeof CATEGORIAS;
  rules?: typeof REGRAS;
} = {}) {
  return (
    <TooltipProvider>
      <FinanceSettings
        accounts={accounts}
        categories={categories}
        rules={rules}
        professionals={[{ id: "prof_1", name: "Dra. Ana" }]}
        initialPricing={{}}
      />
    </TooltipProvider>
  );
}

/* ── Utilitários de interação ─────────────────────────────────────────────── */

async function dialogo() {
  return screen.findByRole("dialog");
}

async function fechado() {
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
}

function digitar(campo: HTMLElement, valor: string) {
  fireEvent.change(campo, { target: { value: valor } });
}

/** Envia o formulário do diálogo pelo botão real. */
async function enviar(rotulo: RegExp) {
  const antes = h.salvos.length;
  fireEvent.click(within(await dialogo()).getByRole("button", { name: rotulo }));
  await waitFor(() => expect(h.salvos.length).toBe(antes + 1));
}

/** Abandona o diálogo pelo "Cancelar" — rascunho não gravado. */
async function cancelar() {
  fireEvent.click(within(await dialogo()).getByRole("button", { name: /^Cancelar$/ }));
  await fechado();
}

beforeEach(() => {
  h.refreshes = 0;
  h.salvos = [];
});

/* ═══ EditTransactionDialog ══════════════════════════════════════════════════ */

describe("Editar lançamento — reabrir a MESMA linha", () => {
  async function abrirEdicao(descricao: string) {
    fireEvent.click(screen.getByRole("button", { name: `Editar ${descricao}` }));
    return dialogo();
  }

  it("salvou e reabriu: os campos mostram o que o SERVIDOR gravou, não o rascunho", async () => {
    const { rerender } = render(<Ledger rows={[linha()]} />);

    await abrirEdicao("Aluguel da sala");
    digitar(screen.getByLabelText("Descrição"), "Aluguel da sala 2");
    // A pessoa digita como fala; o servidor guarda centavos e devolve canônico.
    digitar(screen.getByLabelText("Valor"), "1.234,5");
    await enviar(/Salvar alterações/);
    await fechado();

    expect(h.salvos[0]).toMatchObject({ id: "tx_1", amountCents: 123_450 });
    expect(h.refreshes).toBe(1);

    // O `router.refresh()` repõe as props a partir do Server Component.
    rerender(
      <Ledger rows={[linha({ description: "Aluguel da sala 2", amountCents: 123_450 })]} />,
    );

    await abrirEdicao("Aluguel da sala 2");
    // "1234,50" (do banco) e não "1.234,5" (o que ficou no formulário).
    expect(screen.getByLabelText("Valor")).toHaveValue("1234,50");
    expect(screen.getByLabelText("Descrição")).toHaveValue("Aluguel da sala 2");
  });

  it("rascunho ABANDONADO não sobrevive à reabertura da mesma linha", async () => {
    render(<Ledger rows={[linha()]} />);

    await abrirEdicao("Aluguel da sala");
    digitar(screen.getByLabelText("Descrição"), "rascunho que ninguém salvou");
    digitar(screen.getByLabelText("Valor"), "9999,00");
    await cancelar();

    expect(h.salvos).toEqual([]);

    await abrirEdicao("Aluguel da sala");
    expect(screen.getByLabelText("Descrição")).toHaveValue("Aluguel da sala");
    expect(screen.getByLabelText("Valor")).toHaveValue("300,00");
  });
});

/* ═══ SettleDialog ═══════════════════════════════════════════════════════════ */

describe("Baixa — reabrir a MESMA linha", () => {
  function abrirBaixa() {
    fireEvent.click(screen.getByRole("button", { name: /^Baixar$/ }));
    return dialogo();
  }

  /**
   * O caminho de dinheiro do B68. A baixa nasce preenchida com o valor previsto;
   * se a linha foi EDITADA no meio (mesmo id, valor novo), reabrir a baixa com o
   * valor velho não é só cosmético: confirmar registraria uma baixa PARCIAL —
   * `settleTransaction` fatia o que sobra num lançamento "(restante)" — sem
   * ninguém ter pedido.
   */
  it("a linha mudou de valor: a baixa reabre com o valor NOVO", async () => {
    const { rerender } = render(<Ledger rows={[linha()]} />);

    await abrirBaixa();
    expect(screen.getByLabelText("Valor")).toHaveValue("300,00");
    await cancelar();

    // A mesma linha (mesmo id) passa a valer R$ 400 — edição, reajuste, outro
    // operador: para a tela, é só prop nova vinda do servidor.
    rerender(<Ledger rows={[linha({ amountCents: 40_000 })]} />);

    await abrirBaixa();
    expect(screen.getByLabelText("Valor")).toHaveValue("400,00");
  });

  it("rascunho ABANDONADO não sobrevive à reabertura da mesma linha", async () => {
    render(<Ledger rows={[linha()]} />);

    await abrirBaixa();
    digitar(screen.getByLabelText("Valor"), "10,00");
    await cancelar();

    await abrirBaixa();
    expect(screen.getByLabelText("Valor")).toHaveValue("300,00");
  });
});

/* ═══ AccountDialog ══════════════════════════════════════════════════════════ */

describe("Conta — reabrir a MESMA conta", () => {
  function abrirConta(nome: string) {
    fireEvent.click(screen.getByRole("button", { name: `Editar conta ${nome}` }));
    return dialogo();
  }

  it("salvou e reabriu: mostra o que o servidor gravou, não o rascunho", async () => {
    const { rerender } = render(<Ajustes />);

    await abrirConta("Banco principal");
    digitar(screen.getByLabelText("Nome"), "  Banco Itaú  ");
    await enviar(/Salvar conta/);
    await fechado();

    expect(h.salvos[0]).toMatchObject({ id: "acc_1", name: "Banco Itaú" });

    rerender(<Ajustes accounts={[{ ...CONTAS[0]!, name: "Banco Itaú" }]} />);

    await abrirConta("Banco Itaú");
    // Sem os espaços das pontas: é o nome do banco, não o texto digitado.
    expect(screen.getByLabelText("Nome")).toHaveValue("Banco Itaú");
  });

  it("rascunho ABANDONADO não sobrevive à reabertura da mesma conta", async () => {
    render(<Ajustes />);

    await abrirConta("Banco principal");
    digitar(screen.getByLabelText("Nome"), "rascunho que ninguém salvou");
    await cancelar();

    await abrirConta("Banco principal");
    expect(screen.getByLabelText("Nome")).toHaveValue("Banco principal");
  });
});

/* ═══ CategoryDialog ═════════════════════════════════════════════════════════ */

describe("Categoria — reabrir a MESMA categoria", () => {
  function abrirCategoria(nome: string) {
    fireEvent.click(screen.getByRole("button", { name: `Renomear categoria ${nome}` }));
    return dialogo();
  }

  it("salvou e reabriu: mostra o que o servidor gravou, não o rascunho", async () => {
    const { rerender } = render(<Ajustes />);

    await abrirCategoria("Aluguel");
    digitar(screen.getByLabelText("Nome"), "  Aluguel e condomínio  ");
    await enviar(/Salvar categoria/);
    await fechado();

    expect(h.salvos[0]).toMatchObject({ id: "cat_1", name: "Aluguel e condomínio" });

    rerender(<Ajustes categories={[{ ...CATEGORIAS[0]!, name: "Aluguel e condomínio" }]} />);

    await abrirCategoria("Aluguel e condomínio");
    expect(screen.getByLabelText("Nome")).toHaveValue("Aluguel e condomínio");
  });

  it("rascunho ABANDONADO não sobrevive à reabertura da mesma categoria", async () => {
    render(<Ajustes />);

    await abrirCategoria("Aluguel");
    digitar(screen.getByLabelText("Nome"), "rascunho que ninguém salvou");
    await cancelar();

    await abrirCategoria("Aluguel");
    expect(screen.getByLabelText("Nome")).toHaveValue("Aluguel");
  });
});

/* ═══ RuleDialog ═════════════════════════════════════════════════════════════ */

describe("Regra de repasse — reabrir a MESMA regra", () => {
  function abrirRegra(profissional: string) {
    fireEvent.click(screen.getByRole("button", { name: `Editar regra de ${profissional}` }));
    return dialogo();
  }

  it("salvou e reabriu: mostra o percentual que o servidor gravou", async () => {
    const { rerender } = render(<Ajustes />);

    await abrirRegra("Dra. Ana");
    expect(screen.getByLabelText("Percentual (%)")).toHaveValue("60.00");
    digitar(screen.getByLabelText("Percentual (%)"), "55,5");
    await enviar(/Salvar regra/);
    await fechado();

    expect(h.salvos[0]).toMatchObject({ professionalId: "prof_1", percentBps: 5550 });

    rerender(<Ajustes rules={[{ ...REGRAS[0]!, percentBps: 5550 }]} />);

    await abrirRegra("Dra. Ana");
    // "55.50" (canônico, do banco) e não "55,5" (o que ficou no formulário).
    expect(screen.getByLabelText("Percentual (%)")).toHaveValue("55.50");
  });

  it("rascunho ABANDONADO não sobrevive à reabertura da mesma regra", async () => {
    render(<Ajustes />);

    await abrirRegra("Dra. Ana");
    digitar(screen.getByLabelText("Percentual (%)"), "99");
    await cancelar();

    await abrirRegra("Dra. Ana");
    expect(screen.getByLabelText("Percentual (%)")).toHaveValue("60.00");
  });
});

/* ═══ Caminho de CRIAÇÃO ═════════════════════════════════════════════════════ */

/**
 * A cura não pode custar a criação: os três diálogos de ajustes abrem tanto
 * com uma linha quanto com o alvo `"new"`, e é justamente o alvo `"new"` que
 * um remount mal feito quebraria — nascendo com o resíduo da última edição.
 */
describe("criação (alvo 'new') continua limpa", () => {
  it("nova conta depois de EDITAR uma conta nasce vazia", async () => {
    render(<Ajustes />);

    fireEvent.click(screen.getByRole("button", { name: "Editar conta Banco principal" }));
    expect(screen.getByLabelText("Nome")).toHaveValue("Banco principal");
    await cancelar();

    fireEvent.click(screen.getByRole("button", { name: /Nova conta/ }));
    await dialogo();
    expect(screen.getByLabelText("Nome")).toHaveValue("");
    expect(screen.getByLabelText("Saldo inicial (R$)")).toHaveValue("");
    expect(screen.getByRole("heading", { name: "Nova conta" })).toBeInTheDocument();
  });

  it("nova conta depois de CRIAR uma conta nasce vazia de novo", async () => {
    const { rerender } = render(<Ajustes />);

    fireEvent.click(screen.getByRole("button", { name: /Nova conta/ }));
    await dialogo();
    digitar(screen.getByLabelText("Nome"), "Caixa da recepção");
    await enviar(/Salvar conta/);
    await fechado();
    expect(h.salvos[0]).toMatchObject({ name: "Caixa da recepção" });
    expect(h.salvos[0]).not.toHaveProperty("id");

    rerender(
      <Ajustes
        accounts={[...CONTAS, { ...CONTAS[0]!, id: "acc_2", name: "Caixa da recepção" }]}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /Nova conta/ }));
    await dialogo();
    expect(screen.getByLabelText("Nome")).toHaveValue("");
  });

  it("nova categoria depois de renomear uma categoria nasce vazia e com o tipo liberado", async () => {
    render(<Ajustes />);

    fireEvent.click(screen.getByRole("button", { name: "Renomear categoria Aluguel" }));
    await cancelar();

    fireEvent.click(screen.getByRole("button", { name: /Nova categoria/ }));
    await dialogo();
    expect(screen.getByLabelText("Nome")).toHaveValue("");
    // Editando o tipo é travado; criando, não pode nascer travado.
    expect(screen.getByLabelText("Tipo")).not.toBeDisabled();
  });

  it("nova regra depois de editar uma regra nasce sem o profissional travado", async () => {
    render(<Ajustes />);

    fireEvent.click(screen.getByRole("button", { name: "Editar regra de Dra. Ana" }));
    expect(screen.getByLabelText("Profissional")).toBeDisabled();
    await cancelar();

    fireEvent.click(screen.getByRole("button", { name: /Nova regra/ }));
    await dialogo();
    expect(screen.getByLabelText("Percentual (%)")).toHaveValue("");
    expect(screen.getByLabelText("Profissional")).not.toBeDisabled();
  });
});

/* ═══ B36 não regride ════════════════════════════════════════════════════════ */

/**
 * Desmontar o diálogo ao fechar é a correção do B68 — e é exatamente o tipo de
 * mudança que poderia levar embora a devolução de foco do B36, que depende do
 * `onCloseAutoFocus` do Radix disparar. Aqui a saída é por DESMONTAGEM do
 * `Dialog` inteiro, não por `open={false}`: se o `FocusScope` não devolvesse o
 * foco nesse caminho, quem navega por teclado voltaria ao topo do documento.
 *
 * O diálogo de REGRA é o controle desta bateria: ele nunca teve `autoFocus` e
 * já devolvia o foco certo antes do B75. Ele fica aqui para provar que a
 * correção do B75 (em `packages/ui`) não trocou um bug por outro.
 */
describe("foco volta para quem abriu, mesmo com o diálogo desmontando (B36)", () => {
  it("Editar lançamento: fechar por Esc devolve o foco ao botão da linha", async () => {
    render(<Ledger rows={[linha()]} />);
    const gatilho = screen.getByRole("button", { name: "Editar Aluguel da sala" });

    gatilho.focus();
    fireEvent.click(gatilho);
    const d = await dialogo();
    await waitFor(() => expect(d.contains(document.activeElement)).toBe(true));

    fireEvent.keyDown(d, { key: "Escape" });

    await waitFor(() => expect(document.activeElement).toBe(gatilho));
  });

  it("Editar regra (SEM autoFocus — o controle): fechar por Esc devolve o foco ao botão da linha", async () => {
    render(<Ajustes />);
    const gatilho = screen.getByRole("button", { name: "Editar regra de Dra. Ana" });

    gatilho.focus();
    fireEvent.click(gatilho);
    const d = await dialogo();
    await waitFor(() => expect(d.contains(document.activeElement)).toBe(true));

    fireEvent.keyDown(d, { key: "Escape" });

    await waitFor(() => expect(document.activeElement).toBe(gatilho));
  });
});

/* ═══ B75 — `autoFocus` não pode derrotar a devolução de foco ════════════════ */

/**
 * B75 — DIÁLOGO COM `autoFocus` DEVOLVIA O FOCO AO `<body>`.
 *
 * O `autoFocus` do React roda no commit, e o commit visita os FILHOS antes dos
 * pais: quando o `FocusScope` do Radix roda o efeito de montagem, o foco JÁ está
 * dentro do conteúdo. O `FocusScope` então nem dispara o `onOpenAutoFocus` —
 * é o `hasFocusedCandidate` dele —, e era exatamente ali que o
 * `use-restore-focus` (B36) capturava quem tinha aberto o diálogo. Sem gatilho
 * capturado, o handler de fechamento não tinha a quem devolver, o handler
 * interno do Radix dava `preventDefault()` mirando um `DialogTrigger` que não
 * existe, e o foco terminava no `<body>`.
 *
 * ⚠️ A asserção destes casos é POSITIVA — `activeElement === gatilho`. Afirmar
 * apenas "não é o `<body>`" passa com meia-correção: basta o foco parar em
 * qualquer nó sobrevivente para o teste ficar verde sem o bug ter saído.
 *
 * O primeiro `waitFor` de cada caso não é cerimônia: ele prova que o `autoFocus`
 * DE FATO agiu (o foco está no primeiro campo, não no primeiro tabulável que o
 * Radix escolheria). Sem essa prova, o caso poderia estar medindo um diálogo
 * onde o `autoFocus` nunca rodou — e aí não mediria o B75.
 */
describe("foco volta para quem abriu mesmo com autoFocus no primeiro campo (B75)", () => {
  it("Editar conta: fechar por Esc devolve o foco ao botão da linha", async () => {
    render(<Ajustes />);
    const gatilho = screen.getByRole("button", { name: "Editar conta Banco principal" });

    gatilho.focus();
    fireEvent.click(gatilho);
    const d = await dialogo();
    await waitFor(() =>
      expect(document.activeElement).toBe(within(d).getByLabelText("Nome")),
    );

    fireEvent.keyDown(d, { key: "Escape" });

    await waitFor(() => expect(document.activeElement).toBe(gatilho));
  });

  it("Renomear categoria: fechar pelo Cancelar devolve o foco ao botão da linha", async () => {
    render(<Ajustes />);
    const gatilho = screen.getByRole("button", { name: "Renomear categoria Aluguel" });

    gatilho.focus();
    fireEvent.click(gatilho);
    const d = await dialogo();
    await waitFor(() =>
      expect(document.activeElement).toBe(within(d).getByLabelText("Nome")),
    );

    fireEvent.click(within(d).getByRole("button", { name: /^Cancelar$/ }));
    await fechado();

    await waitFor(() => expect(document.activeElement).toBe(gatilho));
  });

  it("Nova conta: o botão que abriu recebe o foco de volta", async () => {
    render(<Ajustes />);
    const gatilho = screen.getByRole("button", { name: /Nova conta/ });

    gatilho.focus();
    fireEvent.click(gatilho);
    const d = await dialogo();
    await waitFor(() =>
      expect(document.activeElement).toBe(within(d).getByLabelText("Nome")),
    );

    fireEvent.keyDown(d, { key: "Escape" });

    await waitFor(() => expect(document.activeElement).toBe(gatilho));
  });
});

/* ═══ B76 — a opção destrutiva não sobrevive ao fechamento ═══════════════════ */

/**
 * B76 — "EXCLUIR TAMBÉM AS PRÓXIMAS" FICAVA LIGADO ENTRE ABERTURAS.
 *
 * O `CancelTransactionDialog` era o irmão que sobrou do B68: continuou vivendo
 * montado (`open={!!row}`) e só zerava o checkbox no caminho de SUCESSO. Marcar
 * e desistir deixava a opção ligada, e ela reaparecia marcada na abertura
 * seguinte — em qualquer linha. O que persistia era a opção que APAGA
 * lançamentos futuros.
 *
 * ⚠️ Um caso que só conferisse o reset DEPOIS de confirmar passa com o bug: o
 * `setIncludeFuture(false)` do sucesso já existia. Por isso todo caso aqui fecha
 * SEM confirmar, e o segundo vai até a consequência — o que a ação recebe na
 * reabertura tem de ser `scope: "uma"`.
 */
describe("Excluir lançamento — a opção destrutiva não sobrevive ao fechamento (B76)", () => {
  const serie = () => linha({ recurring: true, groupId: "grp_1" });

  async function abrirExclusao() {
    fireEvent.click(screen.getByRole("button", { name: "Excluir Aluguel da sala" }));
    return dialogo();
  }

  async function fecharSemConfirmar(d: HTMLElement) {
    fireEvent.click(within(d).getByRole("button", { name: /^Voltar$/ }));
    await fechado();
  }

  it("marcar e desistir não deixa a opção marcada na reabertura da MESMA linha", async () => {
    render(<Ledger rows={[serie()]} />);

    const d1 = await abrirExclusao();
    const opcao = within(d1).getByRole("checkbox", { name: /próximas ocorrências/ });
    fireEvent.click(opcao);
    expect(opcao).toBeChecked();
    await fecharSemConfirmar(d1);

    expect(h.salvos).toHaveLength(0); // nada foi excluído: a pessoa desistiu

    const d2 = await abrirExclusao();
    expect(within(d2).getByRole("checkbox", { name: /próximas ocorrências/ })).not.toBeChecked();
  });

  it("confirmar na reabertura apaga SÓ a ocorrência — não a série que ninguém pediu", async () => {
    render(<Ledger rows={[serie()]} />);

    const d1 = await abrirExclusao();
    fireEvent.click(within(d1).getByRole("checkbox", { name: /próximas ocorrências/ }));
    await fecharSemConfirmar(d1);

    const d2 = await abrirExclusao();
    fireEvent.click(within(d2).getByRole("button", { name: /^Excluir$/ }));
    await waitFor(() => expect(h.salvos).toHaveLength(1));

    expect(h.salvos[0]).toMatchObject({ id: "tx_1", scope: "uma" });
  });

  it("a opção também não vaza de uma linha para outra", async () => {
    render(
      <Ledger
        rows={[serie(), linha({ id: "tx_2", description: "Internet", recurring: true, groupId: "grp_2" })]}
      />,
    );

    const d1 = await abrirExclusao();
    fireEvent.click(within(d1).getByRole("checkbox", { name: /próximas ocorrências/ }));
    await fecharSemConfirmar(d1);

    fireEvent.click(screen.getByRole("button", { name: "Excluir Internet" }));
    const d2 = await dialogo();
    expect(within(d2).getByRole("checkbox", { name: /próximas ocorrências/ })).not.toBeChecked();
  });
});
