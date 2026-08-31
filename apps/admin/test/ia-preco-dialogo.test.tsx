import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * ☠️ O FORMULÁRIO DE PREÇO — o bloqueio B2 da 1ª rodada do `evaluator`
 * (`AC-7.1.4` e `AC-7.1.5`).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * O QUE ELE ACHOU: 626 LINHAS SEM UM ÚNICO RENDER
 *
 * `grep -rn "PrecoDialog" apps/admin/test/` devolvia vazio, e o gate citava
 * para os dois criteria **apenas** o `ptax-sabotagem.test.ts`. Aqueles 13 casos
 * são bons — e provam o **adapter** `buscarCotacaoPtax`.
 *
 * ⚠️ **Adapter honesto é PRÉ-CONDIÇÃO, não é o criterion.** Os dois critérios
 * falam do FORMULÁRIO, com estas palavras: *"cotação BUSCADA ao abrir o
 * formulário, já preenchida"* · *"o formulário continua utilizável — cai para
 * manual, mostra a instrução de onde tirar o número e para qual data, e o último
 * valor conhecido como referência"* · *"falha na busca NUNCA impede cadastrar
 * preço"*.
 *
 * ☠️ E o que ficava sem prova era caro: apagar o `setOrigem("ptax")` do
 * `aplicaCotacao` faria **toda** cotação buscada ser gravada como *"digitada"* —
 * destruindo, em silêncio, exatamente a auditabilidade que o `AC-7.1.6` existe
 * para dar.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ O QUE ESTE ARQUIVO NÃO PROVA, e está declarado no gate
 *
 * A gestão de FOCO do Radix. O `AGENTS.md` registra, com lastro B401/B63, que
 * *"o jsdom não decide o que é do navegador"* — foco e visibilidade divergem, e
 * a divergência concorda com o código bugado. O que se prova aqui é o
 * COMPORTAMENTO do formulário: o que ele busca, o que ele mostra, o que ele
 * envia.
 */

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => {}, push: () => {} }),
}));

const h = vi.hoisted(() => ({
  /** O que a busca de cotação devolve — trocado por caso. */
  cotacao: null as unknown,
  /** Quantas vezes a busca foi chamada. */
  buscas: 0,
  /** O payload que chegou na action de gravar. */
  enviados: [] as unknown[],
  /** A resposta da action de gravar. */
  respostaDoSalvar: { ok: true, data: { priceId: "prc_1" } } as unknown,
}));

vi.mock("@/lib/actions/ai", () => ({
  buscarCotacaoAction: async () => {
    h.buscas += 1;
    return h.cotacao;
  },
  criarPrecoAction: async (input: unknown) => {
    h.enviados.push(input);
    return h.respostaDoSalvar;
  },
}));

const { PrecoDialog } = await import(
  "@/app/(admin)/financeiro/ia/_components/preco-dialog"
);

/** A cotação real do Banco Central em 21/08/2026 — medida, não inventada. */
const COTACAO_BOA = {
  ok: true,
  data: { encontrou: true, valor: 5.1625, dia: "2026-08-21" },
};

const ULTIMA_CONHECIDA = { valor: 5.4321, dia: "01/08/2026" };

beforeEach(() => {
  h.cotacao = COTACAO_BOA;
  h.buscas = 0;
  h.enviados.length = 0;
  h.respostaDoSalvar = { ok: true, data: { priceId: "prc_1" } };
});
afterEach(cleanup);

async function abrir(ultimaCotacao: { valor: number; dia: string } | null = ULTIMA_CONHECIDA) {
  const user = userEvent.setup();
  render(<PrecoDialog ultimaCotacao={ultimaCotacao} />);
  await user.click(screen.getByRole("button", { name: /novo preço/i }));
  const dialogo = await screen.findByRole("dialog");
  return { user, dialogo };
}

const campo = (dialogo: HTMLElement, rotulo: RegExp) =>
  within(dialogo).getByLabelText(rotulo) as HTMLInputElement;

describe("a cotação é buscada AO ABRIR o formulário", () => {
  /**
   * ⚠️ AO ABRIR, e não na MONTAGEM — o diálogo monta junto com a página, e uma
   * busca na montagem consultaria o Banco Central toda vez que alguém abrisse
   * `/financeiro/ia` para olhar o gasto, que é a razão de a tela existir.
   */
  it("🔴 não busca nada enquanto o diálogo está fechado @spec:AC-7.1.4", () => {
    render(<PrecoDialog ultimaCotacao={ULTIMA_CONHECIDA} />);
    expect(h.buscas).toBe(0);
  });

  it("🔴 ao abrir, o campo nasce PREENCHIDO com o valor buscado @spec:AC-7.1.4", async () => {
    const { dialogo } = await abrir();

    await waitFor(() => expect(h.buscas).toBe(1));
    await waitFor(() =>
      expect(campo(dialogo, /cotação do dólar/i).value).toBe("5.1625"),
    );
  });

  it("🔴 o DIA da cotação também vem preenchido — o PTAX só sai em dia útil @spec:AC-7.1.4", async () => {
    const { dialogo } = await abrir();

    await waitFor(() =>
      expect(campo(dialogo, /de que dia é a cotação/i).value).toBe("2026-08-21"),
    );
  });

  /**
   * ☠️ A ORIGEM É O QUE O `AC-7.1.6` EXISTE PARA DAR, e ela não aparece na tela
   * do formulário como palavra — aparece no PAYLOAD.
   *
   * Apagar o `setOrigem("ptax")` do `aplicaCotacao` não muda um pixel: o valor
   * continua preenchido, o cadastro continua funcionando, e **toda cotação
   * buscada passa a ser gravada como "digitada"**. A tabela de preços passaria a
   * afirmar que ninguém conferiu número nenhum.
   */
  it("🔴 a cotação buscada é enviada com origem `ptax` @spec:AC-7.1.6", async () => {
    const { user, dialogo } = await abrir();
    await waitFor(() => expect(h.buscas).toBe(1));

    await user.type(campo(dialogo, /modelo/i), "claude-sonnet-4-5");
    await user.type(campo(dialogo, /entrada \/ mtok/i), "3");
    await user.type(campo(dialogo, /saída \/ mtok/i), "15");
    await user.click(within(dialogo).getByRole("button", { name: /acrescentar preço/i }));

    await waitFor(() => expect(h.enviados).toHaveLength(1));
    expect(h.enviados[0]).toMatchObject({
      cotacao: { valor: 5.1625, dia: "2026-08-21", origem: "ptax" },
    });
  });

  /**
   * 🔴 DIGITAR POR CIMA MARCA A LINHA COMO DIGITADA — a outra metade do B244
   * aplicado a este campo. Sem isso, alguém corrige a cotação à mão e a tabela
   * continua afirmando que o número veio do Banco Central.
   */
  it("🔴 digitar por cima do valor buscado troca a origem para `manual` @spec:AC-7.1.6", async () => {
    const { user, dialogo } = await abrir();
    await waitFor(() => expect(h.buscas).toBe(1));

    const cotacao = campo(dialogo, /cotação do dólar/i);
    await user.clear(cotacao);
    await user.type(cotacao, "5,90");

    await user.type(campo(dialogo, /modelo/i), "gemini-2.5-flash");
    await user.type(campo(dialogo, /entrada \/ mtok/i), "1");
    await user.type(campo(dialogo, /saída \/ mtok/i), "4");
    await user.click(within(dialogo).getByRole("button", { name: /acrescentar preço/i }));

    await waitFor(() => expect(h.enviados).toHaveLength(1));
    expect(h.enviados[0]).toMatchObject({ cotacao: { valor: 5.9, origem: "manual" } });
  });
});

describe("🔴 sabotagem: o Banco Central fora do ar NÃO impede cadastrar", () => {
  beforeEach(() => {
    h.cotacao = { ok: true, data: { encontrou: false, motivo: "timeout" } };
  });

  it("🔴 o formulário continua utilizável, e o cadastro vai até o fim @spec:AC-7.1.5", async () => {
    const { user, dialogo } = await abrir();
    await waitFor(() => expect(h.buscas).toBe(1));

    // O campo está vazio — e utilizável.
    const cotacao = campo(dialogo, /cotação do dólar/i);
    expect(cotacao.value).toBe("");
    expect(cotacao.disabled).toBe(false);

    await user.type(cotacao, "5,4321");
    await user.type(campo(dialogo, /de que dia é a cotação/i), "2026-08-21");
    await user.type(campo(dialogo, /modelo/i), "claude-sonnet-4-5");
    await user.type(campo(dialogo, /entrada \/ mtok/i), "3");
    await user.type(campo(dialogo, /saída \/ mtok/i), "15");
    await user.click(within(dialogo).getByRole("button", { name: /acrescentar preço/i }));

    // ⛔ O critério é literal: falha na busca NUNCA impede cadastrar preço.
    await waitFor(() => expect(h.enviados).toHaveLength(1));
    expect(h.enviados[0]).toMatchObject({ cotacao: { valor: 5.4321, origem: "manual" } });
  });

  /**
   * ☠️ A INSTRUÇÃO É METADE DO CRITÉRIO, e é a metade que se esquece.
   *
   * "Não foi possível buscar a cotação" sozinho deixa a pessoa parada: ela sabe
   * que precisa de um número e não sabe de qual DIA nem de qual FONTE, e
   * qualquer chute vira um preço gravado com cara de conferido.
   */
  it("🔴 mostra ONDE buscar e PARA QUAL data @spec:AC-7.1.5", async () => {
    const { dialogo } = await abrir();
    await waitFor(() => expect(h.buscas).toBe(1));

    const aviso = await within(dialogo).findByRole("note");
    expect(aviso.textContent).toMatch(/dólar comercial de venda/i);
    expect(aviso.textContent).toMatch(/bcb\.gov\.br/i);
    expect(aviso.textContent).toMatch(/último dia útil/i);
  });

  it("🔴 mostra o ÚLTIMO valor conhecido como referência @spec:AC-7.1.5", async () => {
    const { dialogo } = await abrir();
    await waitFor(() => expect(h.buscas).toBe(1));

    const aviso = await within(dialogo).findByRole("note");
    expect(aviso.textContent).toMatch(/5,4321/);
    expect(aviso.textContent).toMatch(/01\/08\/2026/);
    /*
     * ⚠️ REFERÊNCIA, não default: ela NÃO preenche o campo. Uma cotação de três
     * semanas atrás preenchida sozinha seria gravada por quem não reparou, e
     * viraria um preço errado com origem "digitada" e cara de conferido.
     */
    expect(campo(dialogo, /cotação do dólar/i).value).toBe("");
    expect(aviso.textContent).toMatch(/referência, não valor a copiar/i);
  });

  it("sem cotação anterior na base, o aviso não inventa referência @spec:AC-7.1.5", async () => {
    const { dialogo } = await abrir(null);
    await waitFor(() => expect(h.buscas).toBe(1));

    const aviso = await within(dialogo).findByRole("note");
    expect(aviso.textContent).not.toMatch(/última que esta base gravou/i);
    // A instrução continua — ela é o que destrava a pessoa.
    expect(aviso.textContent).toMatch(/bcb\.gov\.br/i);
  });

  /**
   * ⚠️ CADA MOTIVO TEM FRASE PRÓPRIA. "Demorou demais" e "não publicou cotação"
   * pedem reações diferentes, e a segunda costuma significar que o Banco Central
   * está perfeitamente no ar — diagnóstico errado é pior que diagnóstico nenhum.
   */
  it("o motivo da falha é dito por extenso, e muda com o motivo @spec:AC-7.1.5", async () => {
    const { dialogo } = await abrir();
    await waitFor(() => expect(h.buscas).toBe(1));
    expect((await within(dialogo).findByRole("note")).textContent).toMatch(/3 segundos/i);
    cleanup();

    h.cotacao = { ok: true, data: { encontrou: false, motivo: "sem_publicacao" } };
    const outro = await abrir();
    await waitFor(() => expect(h.buscas).toBe(2));
    expect((await within(outro.dialogo).findByRole("note")).textContent).toMatch(
      /não publicou cotação/i,
    );
  });

  /**
   * 🔴 NENHUMA RETENTATIVA AUTOMÁTICA — e o botão de tentar de novo é MANUAL.
   *
   * Duas tentativas de três segundos são seis segundos de diálogo parado para
   * preencher um campo que a pessoa digita em cinco.
   */
  it("🔴 uma abertura = UMA busca; a retentativa é do usuário @spec:AC-7.1.5", async () => {
    const { user, dialogo } = await abrir();
    await waitFor(() => expect(h.buscas).toBe(1));

    // Nada automático acontece depois.
    await new Promise((r) => setTimeout(r, 50));
    expect(h.buscas).toBe(1);

    h.cotacao = COTACAO_BOA;
    await user.click(within(dialogo).getByRole("button", { name: /tentar buscar de novo/i }));
    await waitFor(() => expect(h.buscas).toBe(2));
    // E a busca que deu certo preenche, com a origem certa.
    await waitFor(() =>
      expect(campo(dialogo, /cotação do dólar/i).value).toBe("5.1625"),
    );
  });
});

describe("o formulário não oferece editar nem apagar", () => {
  /**
   * ⚠️ `AC-7.1.3` na porta de ENTRADA: o diálogo se chama "passa a valer a partir
   * de", não "editar preço". A palavra importa — quem lê "editar" espera que o
   * número mude em todo lugar sem cerimônia.
   */
  it("o título é sobre VIGÊNCIA, não sobre edição @spec:AC-7.1.3", async () => {
    const { dialogo } = await abrir();

    expect(within(dialogo).getByText(/passa a valer a partir de/i)).toBeDefined();
    for (const nome of [/editar/i, /apagar/i, /excluir/i, /remover/i]) {
      expect(within(dialogo).queryByRole("button", { name: nome })).toBeNull();
    }
  });

  it("recusa gravar sem entrada e saída, sem chamar a action @spec:AC-7.1.2", async () => {
    const { user, dialogo } = await abrir();
    await waitFor(() => expect(h.buscas).toBe(1));

    await user.type(campo(dialogo, /modelo/i), "claude-sonnet-4-5");
    await user.click(within(dialogo).getByRole("button", { name: /acrescentar preço/i }));

    expect(h.enviados).toHaveLength(0);
    expect(await within(dialogo).findByRole("alert")).toBeDefined();
  });
});
