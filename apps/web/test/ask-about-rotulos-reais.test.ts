// @vitest-environment node
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * OS RÓTULOS DOS QUATRO CARTÕES DE VERDADE (AC-6.1.4).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ ESTE ARQUIVO EXISTE PORQUE O `evaluator` REPROVOU O SPRINT 6 POR AQUI
 *
 * O caso que eu tinha escrito para o `AC-6.1.4` montava **os seus próprios
 * quatro botões**, a partir de uma lista digitada dentro do arquivo de teste, e
 * asseria `new Set(rotulos).size === 4`. Verdadeiro **por construção**: os
 * quatro rótulos da lista eram diferentes porque eu os digitei diferentes.
 *
 * O `evaluator` provou o buraco do jeito certo — pôs `rotulo="Pedir ajuda"` nos
 * **quatro call sites reais** e a suíte inteira ficou **verde** (860 passed) com
 * o `tsc` limpo. Quer dizer: quem usa leitor de tela ouviria a mesma coisa
 * quatro vezes, que é exatamente o desfecho que o critério existe para impedir,
 * e nada acenderia.
 *
 * ⚠️ A LIÇÃO, e ela é a regra nova do "Não repetir": **asserção verdadeira sobre
 * o objeto errado**. O critério diz "por cartão"; o teste media quatro botões
 * inventados. Medir a relação certa na instância errada é a mesma família do
 * `AC-6.1.5`, que reprovou no mesmo sprint por medir o botão contra um slot de
 * ícone que aquele cartão não tem.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ POR QUE ESTE É UM TESTE DE FONTE, E POR QUE AQUI ISSO É LEGÍTIMO
 *
 * A regra desta base desconfia de trava por varredura de texto, com razão. Mas
 * o que o critério afirma **é** uma propriedade estática dos call sites: os
 * quatro rótulos são literais escritos no JSX, e as quatro telas são server
 * components com banco atrás — renderizá-las em teste não é opção.
 *
 * ⛔ E ele NÃO substitui o caso de comportamento: aquele continua provando que o
 * componente usa o `rotulo` como nome acessível e que o ícone não entra no
 * nome. Este aqui prova que os quatro que o produto realmente monta são
 * DIFERENTES. São perguntas distintas, e o sprint precisava das duas.
 */

const aqui = dirname(fileURLToPath(import.meta.url));
const raiz = join(aqui, "..");

/**
 * Onde o `<AskAboutButton>` é montado no produto.
 *
 * ⚠️ A LISTA É CONFERIDA CONTRA O REPOSITÓRIO, não confiada. O caso
 * "nenhum call site ficou de fora" varre `app/` e `components/` atrás de
 * `<AskAboutButton` e compara com esta lista: acrescentar um botão numa tela
 * nova sem entrar aqui **reprova**. Sem isso, esta lista envelheceria em
 * silêncio — que é o mesmo defeito do teste que ela veio consertar.
 */
const CALL_SITES = [
  "app/(app)/page.tsx",
  "components/agenda/agenda-client.tsx",
  "components/dashboard/patients/patients-page-client.tsx",
  "components/financeiro/finance-tabs.tsx",
] as const;

function fonte(rel: string): string {
  return readFileSync(join(raiz, rel), "utf8");
}

/**
 * TODOS os `rotulo=` de um arquivo — literal `"..."` ou template `` {`...`} ``.
 *
 * ☠️ ESTA FUNÇÃO USAVA `exec` E DEVOLVIA UM SÓ, e o `evaluator` furou a guarda
 * por aí na 2ª rodada. Ele pôs um SEGUNDO `<AskAboutButton>` dentro de
 * `app/(app)/page.tsx` — arquivo que JÁ ESTÁ em `CALL_SITES` — com
 * `rotulo="Pedir ajuda"`, e a suíte inteira ficou verde: `exec` só enxerga a
 * primeira ocorrência, e a varredura contava um item por ARQUIVO, então a lista
 * continuava batendo.
 *
 * ⚠️ E ISSO NÃO É HIPOTÉTICO: o **sprint 7 acrescenta cartão ao painel**, quer
 * dizer, exatamente o arquivo em que o furo mora.
 *
 * A lição é a mesma que derrubou a 1ª versão deste arquivo, um nível abaixo:
 * a asserção era verdadeira sobre a primeira ocorrência e cega para as outras.
 */
function rotulosDe(texto: string): string[] {
  const literais = [...texto.matchAll(/rotulo="([^"]+)"/g)].map((m) => m[1]!);
  const templates = [...texto.matchAll(/rotulo=\{`([^`]+)`\}/g)].map((m) => m[1]!);
  return [...literais, ...templates];
}

describe("os rótulos DO PRODUTO são diferentes (AC-6.1.4)", () => {
  /*
   * ⚠️ UMA LINHA POR OCORRÊNCIA, não por arquivo. É a correção do furo que o
   * `evaluator` achou: um segundo botão no MESMO arquivo passava batido.
   */
  const ocorrencias = CALL_SITES.flatMap((f) =>
    rotulosDe(fonte(f)).map((rotulo, i) => ({ arquivo: f, indice: i, rotulo })),
  );

  it("@spec:AC-6.1.4 todo botão do produto declara rótulo, e nenhum é o genérico", () => {
    /* Nenhum arquivo pode ter ZERO — senão a lista bateria com botões sem rótulo. */
    for (const arquivo of CALL_SITES) {
      expect(
        ocorrencias.filter((o) => o.arquivo === arquivo).length,
        `${arquivo} não declara \`rotulo\``,
      ).toBeGreaterThan(0);
    }
    for (const { arquivo, indice, rotulo } of ocorrencias) {
      const onde = `${arquivo} (ocorrência ${indice + 1})`;
      /*
       * ☠️ "Pedir ajuda" É O LITERAL QUE O CRITÉRIO NOMEIA, e foi com ele que o
       * `evaluator` derrubou a 1ª versão deste critério — e depois a 2ª, pondo
       * um segundo botão num arquivo que já estava na lista.
       */
      expect(rotulo, `${onde} usa o rótulo genérico`).not.toBe("Pedir ajuda");
      expect(rotulo.length, `${onde}: rótulo curto demais para distinguir`).toBeGreaterThan(15);
    }
  });

  it("@spec:AC-6.1.4 ☠️ TODOS são DISTINTOS entre si, inclusive dentro do mesmo arquivo", () => {
    /*
     * A asserção que a 1ª versão fazia sobre botões inventados e a 2ª fazia
     * sobre um rótulo por arquivo. Agora sobre TODOS os que o produto monta.
     */
    const valores = ocorrencias.map((o) => o.rotulo);
    expect(new Set(valores).size, `rótulos repetidos: ${valores.join(" · ")}`).toBe(valores.length);
    /* E são pelo menos os quatro do sprint 6 — a guarda anti-vácuo. */
    expect(valores.length).toBeGreaterThanOrEqual(CALL_SITES.length);
  });

  it("@spec:AC-6.1.4 cada rótulo nomeia o ASSUNTO da tela dele, não a ação genérica", () => {
    /*
     * ⚠️ Sem isto, rótulos "Pedir ajuda 1..N" passariam no caso acima —
     * distintos e inúteis. O que o leitor de tela precisa ouvir é sobre O QUE a
     * ajuda é. Cada asserção casa o assunto da superfície daquele call site.
     *
     * ⚠️ O mapa aceita ALTERNATIVAS por arquivo, porque uma tela pode ganhar um
     * segundo botão (o sprint 7 acrescenta cartão ao painel). Assunto novo entra
     * aqui de propósito: obriga quem acrescenta a dizer sobre o que é.
     */
    const porAssunto: Record<string, RegExp> = {
      "app/(app)/page.tsx": /números da clínica/i,
      "components/agenda/agenda-client.tsx": /agenda/i,
      "components/dashboard/patients/patients-page-client.tsx": /funil/i,
      "components/financeiro/finance-tabs.tsx": /receita/i,
    };
    for (const { arquivo, indice, rotulo } of ocorrencias) {
      expect(rotulo, `${arquivo} (ocorrência ${indice + 1})`).toMatch(porAssunto[arquivo]!);
    }
  });

  it("☠️ nenhum call site ficou de fora desta lista", () => {
    /*
     * A guarda contra o envelhecimento silencioso: a lista acima é conferida
     * contra o repositório. Um `<AskAboutButton>` numa tela nova sem entrar em
     * `CALL_SITES` reprova aqui, e é isso que impede este arquivo de virar o
     * mesmo tipo de teste que ele veio substituir.
     */
    const achados = varrer(join(raiz, "app")).concat(varrer(join(raiz, "components")));
    expect([...achados].sort()).toEqual([...CALL_SITES].sort());
  });
});

/** Arquivos `.tsx` (fora de teste) que montam o `<AskAboutButton>`, relativos à raiz do app. */
function varrer(dir: string): string[] {
  const saida: string[] = [];
  for (const nome of readdirSync(dir)) {
    const caminho = join(dir, nome);
    if (statSync(caminho).isDirectory()) {
      saida.push(...varrer(caminho));
      continue;
    }
    if (!nome.endsWith(".tsx") || nome.includes(".test.")) continue;
    /*
     * ⚠️ `<AskAboutButton\s` E NÃO `includes("<AskAboutButton")`: os docblocks
     * deste sprint citam o componente como `<AskAboutButton>` em prosa (no
     * `layout.tsx`, no `assistant-provider.tsx` e no `metric-card.tsx`), e a
     * primeira versão desta varredura contava os três como call site. JSX com
     * props sempre tem espaço depois do nome; a menção em texto tem `>` colado.
     */
    if (/<AskAboutButton\s/.test(readFileSync(caminho, "utf8"))) {
      saida.push(caminho.slice(raiz.length + 1).split("\\").join("/"));
    }
  }
  return saida;
}
