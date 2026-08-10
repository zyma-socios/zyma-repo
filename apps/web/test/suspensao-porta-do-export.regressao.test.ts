import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * 🔴 TESTE DE REGRESSÃO DO B85 — a porta do export está FECHADA na prática.
 * Sprint 8, feature 8.2, acceptance criterion "Clínica suspensa EXPORTA o
 * acervo" (D65). Escrito pelo gate `testar-sistema:features`.
 *
 * ⚠️ ESTE ARQUIVO NASCE VERMELHO, DE PROPÓSITO. Ele prova que o defeito
 * reproduz; quando o coder consertar, ele fica verde e passa a ser a trava
 * permanente. Não o marque como `skip` — a régua do projeto é "prova que
 * reproduz, prova que consertou".
 *
 * ─────────────────────────────────────────────────────────────────────────
 * O DEFEITO, EM QUATRO PASSOS
 *
 * As TRÊS server actions da exportação passam `allowSuspendedTenant: true`, e o
 * teste de alcance (`app-context-suspensao.test.ts`) confirma isso. Só que
 * NENHUM humano chega a chamá-las:
 *
 *   1. a clínica suspensa abre o app e cai em `/clinica-suspensa`;
 *   2. a tela oferece "Ir para a exportação →", apontando para
 *      `/ajustes/cobranca` — o único lugar que renderiza o `ClinicExportCard`;
 *   3. o LAYOUT do grupo `(app)` deixa passar (ele tem a opção);
 *   4. a PÁGINA `app/(app)/ajustes/cobranca/page.tsx` chama
 *      `requireAppContext({ skipBillingGate: true })` — SEM a opção — e o guard
 *      redireciona de volta para `/clinica-suspensa`.
 *
 * Resultado: um laço entre o aviso e o destino que ele indica. A exportação
 * existe no servidor e é inalcançável pela interface, que é o mesmo que não
 * existir para a clínica que precisa dela.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * POR QUE O TESTE DE ALCANCE EXISTENTE NÃO PEGOU
 *
 * Ele conta ARQUIVOS QUE TÊM a opção e reprova quem entra na lista sem ser
 * convidado. É a metade certa do problema — mas a metade de fora: nada nele
 * pergunta se a TELA que leva à porta consegue abrir. Um teste que só olha
 * quem tem a chave não percebe que o corredor até a porta está murado.
 *
 * Este arquivo é a metade que faltava, e ele olha o CAMINHO: quem renderiza o
 * cartão de exportação precisa deixar a clínica suspensa entrar.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * O CONSERTO NÃO É DESTE GATE (o qa-tester não mexe em código de produção).
 * A forma mínima é acrescentar `allowSuspendedTenant: true` à chamada da página
 * de cobrança — e, com ela, aquele arquivo entra na lista `PERMITIDOS` do
 * teste de alcance, que hoje espera cinco e passaria a esperar seis.
 */

const raiz = [process.cwd(), `${process.cwd()}/apps/web`]
  .map((base) => base.replace(/\\/g, "/").replace(/\/$/, ""))
  .find((base) => existsSync(`${base}/lib/app-context.ts`))!;

const ler = (rel: string) => readFileSync(`${raiz}/${rel}`, "utf8");

/** A única página que renderiza o cartão de exportação do acervo. */
const PAGINA_DO_EXPORT = "app/(app)/ajustes/cobranca/page.tsx";

describe("B85 — a exportação do acervo tem de ser ALCANÇÁVEL na suspensão (D65)", () => {
  it("a varredura achou os arquivos (senão o teste passaria vazio)", () => {
    expect(existsSync(`${raiz}/${PAGINA_DO_EXPORT}`)).toBe(true);
    expect(existsSync(`${raiz}/app/clinica-suspensa/page.tsx`)).toBe(true);
  });

  /** Fixa a premissa: se o cartão mudar de casa, este arquivo precisa saber. */
  it("o cartão de exportação continua morando na página de cobrança", () => {
    expect(ler(PAGINA_DO_EXPORT)).toContain("ClinicExportCard");
  });

  it("a tela de clínica suspensa aponta para essa mesma página", () => {
    expect(ler("app/clinica-suspensa/page.tsx")).toContain('href="/ajustes/cobranca"');
  });

  /**
   * 🔴 O DEFEITO. A página faz o próprio `requireAppContext` e não abre exceção
   * para a clínica suspensa — então o guard a manda de volta para o aviso.
   */
  it("a página que hospeda a exportação deixa a clínica SUSPENSA entrar", () => {
    const fonte = ler(PAGINA_DO_EXPORT);

    expect(fonte).toContain("requireAppContext");
    expect(
      fonte.includes("allowSuspendedTenant"),
      `${PAGINA_DO_EXPORT} chama requireAppContext sem \`allowSuspendedTenant\`: ` +
        "a clínica suspensa é redirecionada para /clinica-suspensa, que por sua vez " +
        "aponta para cá. Laço de redirect, e a exportação da D65 fica inalcançável.",
    ).toBe(true);
  });

  /**
   * A porta gêmea, para contraste: o chamado FUNCIONA. `/suporte` não faz guard
   * próprio — herda o do layout, que tem a opção. É a prova de que o problema é
   * da página de cobrança e não do desenho do gate.
   */
  it("a porta do CHAMADO continua alcançável — o contraste que localiza o defeito", () => {
    const suporte = ler("app/(app)/suporte/page.tsx");
    const layout = ler("app/(app)/layout.tsx");

    expect(layout).toContain("allowSuspendedTenant");
    expect(suporte).not.toContain("requireAppContext");
  });
});
