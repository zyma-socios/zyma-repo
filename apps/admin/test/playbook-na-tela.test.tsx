import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PLAYBOOK } from "@/lib/playbook";

/**
 * ✅ TRAVA — O PLAYBOOK CHEGA NA TELA (Sprint 15, item 3 do escopo).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * O ITEM QUE O `evaluator` REPROVOU, E POR QUÊ
 *
 * O escopo pedia que o roteiro fosse achado "na hora (não num doc que ninguém
 * abre)". A primeira entrega foi um `.md` no repositório mais uma frase solta no
 * aviso de duplicata — e o `evaluator` mostrou que isso não cumpria:
 *
 *   · a frase não dizia que existe um roteiro, era um fato solto;
 *   · o aviso só renderiza quando HÁ duplicata com saldo, ou seja, não aparece
 *     no cenário majoritário que o próprio roteiro declara na primeira linha;
 *   · a única forma de descobrir o documento era já saber que ele existe.
 *
 * O dono fechou a direção: *"não é nada exclusivamente de cobrança, mas um
 * playbook geral de passos para possíveis coisas técnicas"*, acessível por um
 * botão na tela de suporte.
 *
 * ⚠️ ESTE ARQUIVO PROVA A LIGAÇÃO, que é a parte que já falhou cinco vezes nesta
 * base (B141, B190, B303, B320, B329): as duas pontas certas e o fio sem dono.
 * `playbook.test.ts` prova o CONTEÚDO contra o código; aqui se prova que ele
 * chega à pessoa.
 */

vi.mock("server-only", () => ({}));

const { PlaybookSheet } = await import("@/app/(admin)/suporte/_components/playbook-sheet");

afterEach(cleanup);

async function abrir() {
  const u = userEvent.setup();
  render(<PlaybookSheet />);
  await u.click(screen.getByRole("button", { name: /playbook/i }));
  return { u, gaveta: await screen.findByRole("dialog") };
}

describe("a gaveta do playbook", () => {
  /** ☠️ Sem isto, apagar `<PlaybookSheet />` das duas páginas passa batido. */
  it("o gatilho existe e abre a gaveta", async () => {
    const { gaveta } = await abrir();

    expect(within(gaveta).getByText(/playbook técnico/i)).toBeDefined();
  });

  /**
   * ⚠️ TODOS OS SINTOMAS CHEGAM. Um filtro quebrado, um `slice` esquecido ou uma
   * lista truncada esconderiam parte do roteiro sem nada acusar — e o sintoma
   * escondido seria justamente o que ninguém procurou ainda.
   */
  it("todos os sintomas do roteiro aparecem", async () => {
    const { gaveta } = await abrir();

    for (const s of PLAYBOOK) {
      expect(
        within(gaveta).getByText(s.oQueOClienteDiz),
        `"${s.id}" não chegou à gaveta`,
      ).toBeDefined();
    }
  });

  /**
   * ⚠️ E O CONTEÚDO DE CADA UM, não só o título. `<details>` mantém os filhos no
   * DOM mesmo fechado, então o que se afirma aqui é que os passos e as respostas
   * foram RENDERIZADOS — uma entrada que virasse só um cabeçalho passaria na
   * trava anterior e seria inútil na mesa.
   */
  it("cada sintoma traz conferência, causas e escalada", async () => {
    const { gaveta } = await abrir();

    for (const s of PLAYBOOK) {
      expect(within(gaveta).getByText(s.conferir[0]!), `${s.id}: sem conferência`).toBeDefined();
      expect(within(gaveta).getByText(s.causas[0]!.resposta), `${s.id}: sem resposta`).toBeDefined();
      expect(
        within(gaveta).getByText(s.quandoEscalar[0]!),
        `${s.id}: sem escalada`,
      ).toBeDefined();
    }
  });

  /** A busca é pelo que o CLIENTE diz — é assim que o chamado chega. */
  it("a busca filtra pelo sintoma do cliente", async () => {
    const { u, gaveta } = await abrir();

    await u.type(within(gaveta).getByLabelText(/procurar sintoma/i), "cobrado duas vezes");

    expect(within(gaveta).getByText(/fui cobrado duas vezes/i)).toBeDefined();
    expect(within(gaveta).queryByText(/o sistema está lento/i)).toBeNull();
  });

  /**
   * ☠️ O VAZIO DIZ O QUE FAZER. "Nenhum resultado" deixaria a pessoa parada com
   * o cliente esperando; o roteiro não cobre tudo, e o caminho quando não cobre
   * é escalar — que é informação, não desculpa.
   */
  it("busca sem resultado manda escalar, em vez de só dizer que não achou", async () => {
    const { u, gaveta } = await abrir();

    await u.type(within(gaveta).getByLabelText(/procurar sintoma/i), "zzzznaoexiste");

    expect(within(gaveta).getByText(/escale em vez de improvisar/i)).toBeDefined();
  });

  /**
   * ⚠️ CADA RESPOSTA TEM O SEU BOTÃO — critério 5. O rótulo é só "Copiar" por
   * decisão do dono: a ressalva de adaptar aparecia em dezessete botões, e
   * instrução repetida dezessete vezes deixa de ser lida. Ela subiu uma vez
   * para o cabeçalho, e há um teste garantindo que subiu.
   *
   * ☠️ E A CONTA NÃO É "TOTAL DE CAUSAS" — era, e a trava anterior FIXAVA o
   * defeito do B347. Enquanto ela exigisse um botão por causa, marcar uma como
   * de dono deixava o teste VERMELHO: a trava defendia a versão em que a gaveta
   * oferecia copiar-e-enviar numa resposta que compromete devolução e prazo.
   * É a quinta trava desta série a afirmar o defeito em vez do conserto.
   */
  it("as causas que o suporte responde têm botão de copiar", async () => {
    const { gaveta } = await abrir();

    const semDono = PLAYBOOK.reduce(
      (t, s) => t + s.causas.filter((c) => !c.exigeODono).length,
      0,
    );
    const copiar = within(gaveta).getAllByRole("button", { name: /^copiar$/i });

    expect(copiar.length).toBe(semDono);
    expect(semDono, "o roteiro perdeu as respostas que o suporte dá sozinho").toBeGreaterThan(0);
  });

  /**
   * ☠️ B347 — E A CAUSA DE DONO NÃO TEM BOTÃO, TEM AVISO.
   *
   * O sintoma da duplicata dizia duas coisas contraditórias: o `exigeODono`
   * listava "prometer prazo de devolução", o `quandoEscalar` listava "o veredito
   * é duplicata" — e a resposta pronta, que promete exatamente isso, vinha com o
   * mesmo botão das outras. Entre ler duas listas e clicar no botão que a tela
   * oferece, o clique ganha sempre.
   */
  it("⚠️ a resposta que compromete devolução não oferece copiar", async () => {
    const { gaveta } = await abrir();

    const deDono = PLAYBOOK.flatMap((s) => s.causas).filter((c) => c.exigeODono);
    expect(deDono.length, "o roteiro deixou de marcar causa de dono").toBeGreaterThan(0);

    for (const c of deDono) {
      /* O texto continua visível: esconder faria a pessoa escrever o dela, pior. */
      expect(within(gaveta).getByText(c.resposta)).toBeDefined();
    }
    expect(within(gaveta).getAllByText(/alinhe com o dono antes de enviar/i).length).toBe(
      deDono.length,
    );
  });

  /** ☠️ E a ressalva não pode ter sumido junto com o rótulo antigo. */
  it("a gaveta diz uma vez que a resposta é ponto de partida", async () => {
    const { gaveta } = await abrir();

    expect(within(gaveta).getByText(/adapte ao tom da conversa/i)).toBeDefined();
  });
});

/* ══════════════════════════════════════════════════════════════════════════
 * A PREMISSA QUE O ROTEIRO INTEIRO APOIA
 * ══════════════════════════════════════════════════════════════════════════ */

describe("o painel continua sem estornar no Stripe", () => {
  /**
   * ☠️ É A AFIRMAÇÃO MAIS CONSEQUENTE DO ROTEIRO. Ela é o que impede alguém de
   * procurar um botão que não existe, e o que justifica o estorno ser do dono.
   * Se uma action de estorno no Stripe entrar no painel, o sintoma
   * `cobranca-duplicada` fica errado no ponto que mais importa.
   *
   * ⚠️ B339 — A VARREDURA ERA ESTREITA DEMAIS, e a versão anterior só olhava
   * `actions/clients.ts`. Mutação do `evaluator`: pôr `refundDuplicateCharge` em
   * `actions/suspension.ts` — o arquivo que JÁ fala com o Stripe de cobrança —
   * deixava tudo verde. Agora a varredura é do diretório inteiro.
   *
   * ⚠️ E ALARGAR NÃO ERA O CONSERTO ÓBVIO: `finance.ts` exporta
   * `estornarLancamentoAction`, que é do LIVRO-CAIXA e não move dinheiro no
   * Stripe. Ele entra numa lista de exceções nomeada, com o motivo — porque a
   * exceção sem motivo é o que faz a próxima pessoa ampliar a lista sem pensar.
   */
  it("⚠️ nenhuma action do painel estorna no Stripe", async () => {
    const { readdirSync, readFileSync } = await import("node:fs");
    const { join } = await import("node:path");

    /** Estorno do LIVRO-CAIXA: escrita nossa, não devolução ao cliente. */
    const LEGITIMAS = new Set(["estornarLancamentoAction"]);

    const dir = join(process.cwd(), "lib", "actions");
    const suspeitas: string[] = [];

    for (const arquivo of readdirSync(dir).filter((f) => f.endsWith(".ts"))) {
      const fonte = readFileSync(join(dir, arquivo), "utf8");
      /*
       * ⚠️ B349 — AS DUAS FORMAS. A versão anterior só via `export function`, e
       * `export const refundX = async () => {}` escapava. Nenhuma action da casa
       * usa arrow hoje, mas a trava não pode depender de um estilo de escrita.
       */
      for (const m of fonte.matchAll(
        /export\s+(?:async\s+)?function\s+(\w+)|export\s+const\s+(\w+)\s*[:=]/g,
      )) {
        const nome = m[1] ?? m[2]!;
        if (!/refund|estorn/i.test(nome)) continue;
        if (LEGITIMAS.has(nome)) continue;
        suspeitas.push(`${arquivo}: ${nome}`);
      }
    }

    expect(
      suspeitas,
      "se o painel passou a estornar, o sintoma `cobranca-duplicada` precisa mudar ANTES desta trava",
    ).toEqual([]);
  });
});

/* ══════════════════════════════════════════════════════════════════════════
 * A LIGAÇÃO COM AS DUAS PÁGINAS
 * ══════════════════════════════════════════════════════════════════════════ */

describe("as duas telas de suporte montam a gaveta", () => {
  /**
   * ☠️ A FORMA QUE JÁ FALHOU CINCO VEZES nesta base: as duas pontas escritas e
   * corretas, e a LIGAÇÃO sem dono. As páginas são server components `async` que
   * exigem sessão, então o que se afirma é a montagem no fonte — menos forte que
   * renderizar, e o suficiente para a remoção acidental acender.
   *
   * ⚠️ E a checagem é pelo USO em JSX, não pelo import: um import órfão passaria
   * numa busca por `PlaybookSheet` e não poria nada na tela.
   */
  for (const [tela, arquivo] of [
    ["fila do suporte", "app/(admin)/suporte/page.tsx"],
    ["chamado", "app/(admin)/suporte/[ticketId]/page.tsx"],
  ] as const) {
    it(`${tela}: monta <PlaybookSheet />`, async () => {
      const { readFileSync } = await import("node:fs");
      const { join } = await import("node:path");
      const ts = (await import("typescript")).default;

      const fonte = readFileSync(join(process.cwd(), arquivo), "utf8");

      /*
       * ⚠️ B345 — A VERSÃO ANTERIOR ERA UM REGEX, E O `evaluator` A VENCEU COM UM
       * COMENTÁRIO. Trocar `actions={<PlaybookSheet />}` por
       * `actions={null /* <PlaybookSheet /> *\/}` deixava 9/9 VERDE com o botão
       * fora das duas telas — o B340 reaberto sem nada acender. Reproduzi a
       * mutação antes de consertar: passa mesmo.
       *
       * ⚠️ E O QUE SEGURAVA NÃO ERA ESTA TRAVA: era o `eslint --max-warnings 0`
       * reclamando do import órfão. Garantia dada por outra ferramenta não é
       * garantia desta, e ela cai no dia em que o import continuar sendo usado
       * para outra coisa.
       *
       * O compilador do TypeScript descarta comentário por construção: aqui se
       * caminha a árvore atrás de um `JsxSelfClosingElement` de nome
       * `PlaybookSheet`. Não é um parser meu — é o mesmo que compila o app.
       */
      const arvore = ts.createSourceFile(arquivo, fonte, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);

      let montado = false;
      const visitar = (no: import("typescript").Node): void => {
        if (
          (ts.isJsxSelfClosingElement(no) || ts.isJsxOpeningElement(no)) &&
          no.tagName.getText(arvore) === "PlaybookSheet"
        ) {
          montado = true;
        }
        ts.forEachChild(no, visitar);
      };
      visitar(arvore);

      expect(montado, `<PlaybookSheet /> não é montado em ${arquivo}`).toBe(true);
    });
  }
});
