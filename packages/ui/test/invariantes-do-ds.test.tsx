import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Alert, AlertDescription, AlertTitle } from "../src/alert";
import { Badge } from "../src/badge";
import { DialogFooter } from "../src/dialog";
import { Input } from "../src/input";
import { Tabs, TabsList, TabsTrigger } from "../src/tabs";
import { Textarea } from "../src/textarea";

/**
 * ✅ AS INVARIANTES DO DESIGN SYSTEM — as que cascateiam para os três apps.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * POR QUE ESTE ARQUIVO EXISTE
 *
 * Os consertos de 15/08/2026 (B51, B61, B62, B159, B204, B208, B270, B327)
 * mexeram em primitivos que **seis telas do painel e o app inteiro** consomem.
 * Cada um deles nasceu de um achado medido, e cada um pode ser desfeito por uma
 * classe a menos num arquivo que ninguém relaciona ao defeito original.
 *
 * ⚠️ ESTE ARQUIVO NÃO MEDE PIXEL NEM CONTRASTE. jsdom não faz layout. O que ele
 * afirma são as DECISÕES expressas em classe e em atributo — e é o suficiente
 * para pegar a remoção acidental, que é o modo de falha real. As medidas de
 * verdade (contraste resolvido, altura em px) estão nos relatórios de gate, e a
 * bancada que as produziu está em `apps/admin/test/cobrancas-bancada.gate.test.tsx`.
 */

afterEach(cleanup);

/* ══════════════════════════════════════════════════════════════════════════
 * B204 — "salvando" tem sinal visual, e ele NÃO toca a borda
 * ══════════════════════════════════════════════════════════════════════════ */

describe("Input e Textarea — o estado `aria-busy`", () => {
  /**
   * ☠️ O painel já tinha a receita para não usar `disabled={isPending}`
   * (`pendente.tsx`, com as duas razões medidas: o foco cai, e o
   * `disabled:opacity-40` leva a borda a 1,50:1). Mas aquela constante age em
   * `[&>span]`/`[&>svg]`, e `<input>` é elemento VAZIO — os campos ficavam com
   * o `aria-busy` certo para o leitor de tela e sinal visual NENHUM.
   */
  it("o campo atenua o TEXTO quando ocupado", () => {
    render(<Input aria-busy defaultValue="x" />);

    const campo = screen.getByRole("textbox");
    expect(campo.className).toContain("aria-busy:text-muted");
    expect(campo.className).toContain("aria-busy:cursor-progress");
  });

  /**
   * ☠️ E A BORDA NÃO ENTRA — é o ponto inteiro do conserto. No tema claro ela é
   * a única coisa que diz onde o campo começa e termina; atenuá-la deixa a tela
   * ilegível justamente no instante em que a pessoa está esperando por ela.
   */
  it("⚠️ e NÃO atenua a borda nem a caixa", () => {
    render(<Input aria-busy />);

    const campo = screen.getByRole("textbox");
    expect(campo.className).not.toMatch(/aria-busy:border/);
    expect(campo.className).not.toMatch(/aria-busy:opacity/);
    expect(campo.className).not.toMatch(/aria-busy:bg-/);
  });

  it("a Textarea segue a mesma regra — o par não pode divergir", () => {
    render(<Textarea aria-busy />);

    const campo = screen.getByRole("textbox");
    expect(campo.className).toContain("aria-busy:text-muted");
    expect(campo.className).not.toMatch(/aria-busy:border/);
  });

  /** `aria-busy` é estado, não desabilitação: o campo continua alcançável. */
  it("campo ocupado continua na árvore de acessibilidade", () => {
    render(<Input aria-busy />);

    expect(screen.getByRole("textbox").hasAttribute("disabled")).toBe(false);
  });
});

/* ══════════════════════════════════════════════════════════════════════════
 * B62 — o nível do título do alerta é do call-site
 * ══════════════════════════════════════════════════════════════════════════ */

describe("AlertTitle — o nível do título", () => {
  /**
   * ⚠️ O DEFAULT CONTINUA `h5`, e isso é deliberado: trocá-lo mudaria a
   * semântica dos ~20 usos existentes de uma vez, e alerta de erro dentro de
   * formulário — que é a maioria deles — não deveria mesmo virar `h2`.
   */
  it("sem prop, continua `h5` — o padrão não muda sozinho", () => {
    render(
      <Alert>
        <AlertTitle>Erro</AlertTitle>
      </Alert>,
    );

    expect(screen.getByText("Erro").tagName).toBe("H5");
  });

  /** ☠️ E o call-site pode escolher, que era o defeito do B62. */
  it("com `as`, o call-site escolhe o nível pela posição na página", () => {
    render(
      <Alert>
        <AlertTitle as="h2">Não foi possível carregar</AlertTitle>
      </Alert>,
    );

    expect(screen.getByText("Não foi possível carregar").tagName).toBe("H2");
  });
});

/* ══════════════════════════════════════════════════════════════════════════
 * B61 / B268 — a variante de aviso, e o papel ARIA
 * ══════════════════════════════════════════════════════════════════════════ */

describe("Alert — variantes e semântica", () => {
  /** ☠️ Sem esta variante, o mesmo estado saía âmbar numa tela e cinza noutra. */
  it("`warning` pinta com os tokens de aviso, e o ícone com o `-strong`", () => {
    const { container } = render(<Alert variant="warning">x</Alert>);

    const caixa = container.firstElementChild!;
    expect(caixa.className).toContain("bg-surface-warning");
    expect(caixa.className).toContain("text-warning-strong");
    // O ícone acompanha: `--warning` puro sobre o fundo tingido dá 2,94:1 e
    // reprova a 1.4.11 — é a mesma aritmética do B122.
    expect(caixa.className).toContain("[&>svg]:text-warning-strong");
  });

  it("`success` reusa a receita que o call-site escrevia inline (B111)", () => {
    const { container } = render(<Alert variant="success">x</Alert>);

    expect(container.firstElementChild!.className).toContain("var(--mint)");
  });

  /**
   * ☠️ B268 — `role="alert"` é região viva ASSERTIVA. O padrão continua ele
   * (a maioria dos usos é erro que precisa interromper), mas uma ressalva
   * permanente de escopo não interrompe nada, e anunciá-la a cada render é
   * ruído para quem usa leitor de tela.
   */
  it("o papel padrão é `alert`, e o call-site pode trocar por `note`", () => {
    const { container, rerender } = render(<Alert>erro</Alert>);
    expect(container.firstElementChild!.getAttribute("role")).toBe("alert");

    rerender(<Alert role="note">ressalva permanente</Alert>);
    expect(container.firstElementChild!.getAttribute("role")).toBe("note");
  });

  it("a descrição não impõe cor — ela herda a da variante", () => {
    const { container } = render(
      <Alert variant="warning">
        <AlertDescription>x</AlertDescription>
      </Alert>,
    );

    expect(container.querySelector(".text-sm")!.className).not.toMatch(/text-(danger|primary)/);
  });
});

/* ══════════════════════════════════════════════════════════════════════════
 * B327 — o gatilho de aba tem 44px no toque
 * ══════════════════════════════════════════════════════════════════════════ */

describe("Tabs — o alvo de toque", () => {
  /**
   * ☠️ Era `h-9` (36px) dentro de uma `TabsList` de `h-11` com `p-1`: sobrava um
   * anel MORTO de 4px que não é controle. 36px passa a SC 2.5.8 (piso de 24) e
   * reprova a régua do projeto, que é 44 e é de DEDO.
   */
  it("o gatilho é 44px no toque e 36 no ponteiro", () => {
    render(
      <Tabs value="a">
        <TabsList>
          <TabsTrigger value="a">A</TabsTrigger>
        </TabsList>
      </Tabs>,
    );

    const gatilho = screen.getByRole("tab");
    expect(gatilho.className).toContain("h-11");
    expect(gatilho.className).toContain("sm:h-9");
  });

  /**
   * ⚠️ E a LISTA não pode voltar a ter altura fixa: era ela que criava o anel
   * morto. `h-auto` faz a altura sair do gatilho, e não há mais dois valores
   * para manter em acordo.
   */
  it("a lista tem altura automática — ela acompanha o gatilho", () => {
    render(
      <Tabs value="a">
        <TabsList>
          <TabsTrigger value="a">A</TabsTrigger>
        </TabsList>
      </Tabs>,
    );

    const lista = screen.getByRole("tablist");
    expect(lista.className).toContain("h-auto");
    expect(lista.className).not.toMatch(/\bh-11\b/);
  });
});

/* ══════════════════════════════════════════════════════════════════════════
 * B270 — o rodapé do diálogo não rola junto
 * ══════════════════════════════════════════════════════════════════════════ */

describe("DialogFooter — o rodapé em formulário longo", () => {
  /**
   * ☠️ Medido no diálogo de custos a 375×812 com cinco faixas: conteúdo de
   * 1.593px contra 729px de janela ⇒ 864px de rolagem, com o "Salvar" 785px
   * abaixo da dobra. Somado ao erro global no topo, o ciclo de correção virava
   * rolar-enviar-rolar-ler-rolar-enviar.
   */
  it("é `sticky` no rodapé da caixa de rolagem", () => {
    const { container } = render(<DialogFooter>x</DialogFooter>);

    const rodape = container.firstElementChild!;
    expect(rodape.className).toContain("sticky");
    expect(rodape.className).toContain("bottom-0");
  });

  /**
   * ⚠️ E com fundo OPACO. Sem ele o conteúdo passa por baixo e o rodapé fica
   * translúcido — pior que rolar, porque parece defeito de renderização.
   */
  it("e tem fundo próprio, senão o conteúdo passa por baixo", () => {
    const { container } = render(<DialogFooter>x</DialogFooter>);

    expect(container.firstElementChild!.className).toContain("bg-surface");
  });
});

/* ══════════════════════════════════════════════════════════════════════════
 * B159 / B51 — o selo, e o vazamento de ícone
 * ══════════════════════════════════════════════════════════════════════════ */

describe("Badge — a pílula que precisa saltar", () => {
  /**
   * ☠️ A 15% o selo dava 1,17:1 contra o card: pílula que não se distingue do
   * fundo lê como texto solto. ⚠️ E 24% é TETO — a 28% o texto cai para 4,39 e
   * reprova a AA. Quem mexer nisto mede os DOIS.
   */
  it("o `warning` mistura 24% — o valor que bate a régua do B53 sem derrubar o texto", () => {
    const { container } = render(<Badge variant="warning">modo de teste</Badge>);

    expect(container.firstElementChild!.className).toContain("var(--warning)_24%");
  });
});
