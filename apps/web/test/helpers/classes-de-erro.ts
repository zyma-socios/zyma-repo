/**
 * O DOMÍNIO DAS CLASSES DE ERRO QUE O `catch` DA ASSINATURA PODE RECEBER —
 * derivado dos exports, e de TODOS os módulos que ele alcança.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ POR QUE ISTO EXISTE: A DERIVAÇÃO ESTAVA CERTA E O DOMÍNIO ERRADO
 *
 * A trava de inventário de `assinatura-tetos-das-travas.test.ts` perguntava a
 * **um** módulo (`@/lib/signature-attempt`) quais classes de erro ele publica —
 * forma certa, a mesma regra de *"conjunto derivado, nunca lista escrita à
 * mão"*. Só que o `catch` de `signProntuario` recebe o erro do caminho INTEIRO,
 * e o adapter da Certillion lança as classes do `@repo/core`. Medido pelo gate
 * `testar-sistema:falhas` (3ª rodada, achado N4b):
 *
 *   a varredura enxergava  3 classes
 *   o `@repo/core` publica 20, TODAS invisíveis para ela
 *   7 delas são alcançáveis DEPOIS da cobrança
 *
 * A promessa do docblock — *"um `DomainError` novo nasce vermelho"* — era
 * verdadeira e cumprida; ela guardava 3 de 23. É a regra permanente do
 * `AGENTS.md`: **a trava afirma sobre TODO o domínio da propriedade, nunca
 * sobre um ponto dele** — e escolher a propriedade certa não basta se o domínio
 * varrido for menor que o da SPEC.
 *
 * ⚠️ Quem usa isto varre o domínio; ninguém aqui decide o que cada classe
 * significa. Classificação por classe de erro foi exatamente o eixo errado do
 * N4 — ver `signProntuario`.
 */

/** Uma classe de erro achada por varredura, pronta para ser lançada. */
export interface ClasseDeErro {
  /** O nome do export, para a mensagem do caso reprovado. */
  nome: string;
  /** O módulo de onde ela veio. */
  modulo: string;
  /** O `code` estável do domínio. */
  codigo: string;
  /** Uma instância construída a partir DESTE grafo de módulos. */
  instancia: Error;
}

/**
 * Os módulos cujo erro chega ao `catch` da assinatura.
 *
 * ⚠️ `@repo/core` primeiro porque é de lá que vem o erro do adapter — o que o
 * fornecedor devolve traduzido. `@/lib/signature-attempt` publica as três que
 * o NOSSO lado inventa (deadline, prova perdida, teto de assinaturas).
 */
export const MODULOS_COM_ERRO_DE_ASSINATURA = [
  "@repo/core",
  "@/lib/signature-attempt",
] as const;

/**
 * Varre os módulos e devolve TODA classe de erro com `code` estável.
 *
 * ☠️ O `import()` é dinâmico de propósito: quem chama roda depois de
 * `vi.resetModules()`, e as instâncias precisam sair do MESMO grafo que o
 * código sob teste importou. Uma classe construída antes da bancada cai no ramo
 * default de todo `instanceof` — furo declarado deste repositório.
 *
 * ⚠️ `DomainError` (a base) sai sozinha, sem lista de exceções: o `code` dela
 * vem do PRIMEIRO argumento do construtor, então duas construções com
 * mensagens diferentes devolvem códigos diferentes. Toda classe de domínio de
 * verdade fixa o `code` no corpo e sobrevive a essa prova. Excluir por NOME
 * seria a lista escrita à mão voltando pela porta dos fundos.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * 📐 O QUE A PROVA DEIXA DE FORA HOJE — medido, para ninguém ler como buraco
 *
 * De 21 classes de erro exportadas pelo `@repo/core`, a varredura devolve
 * **18**. As três que ficam de fora saem pelo PREDICADO, nunca por nome:
 *
 *   `DomainError`             — a base; o `code` é o 1º argumento.
 *   `AssistantError`          — o `code` é `assistant.${reason}`, também vindo
 *                               do argumento. Mesmo predicado, mesma razão.
 *   `SupportEmailTimeoutError`— estende `Error` e não tem `code` nenhum.
 *
 * ⚠️ Nenhuma das três é lançada pelo caminho da assinatura. E a classe de
 * comportamento que a terceira representa — **erro sem `code`** — continua no
 * domínio de quem varre: quem usa esta lista acrescenta um `Error` e um
 * `TypeError` crus, que é o que o `catch` recebe quando a rede cai.
 *
 * ⛔ Os números acima são de 29/08/2026 e vão envelhecer — eles estão aqui
 * como leitura, não como trava. Quem trava a relação (o domínio dos dois
 * módulos é estritamente maior que o de um) é
 * `test/assinatura-tetos-das-travas.test.ts`.
 */
export async function varrerClassesDeErro(
  modulos: readonly string[] = MODULOS_COM_ERRO_DE_ASSINATURA,
): Promise<ClasseDeErro[]> {
  const achadas: ClasseDeErro[] = [];
  const codigosVistos = new Set<string>();

  for (const especificador of modulos) {
    const modulo: Record<string, unknown> = await import(/* @vite-ignore */ especificador);
    for (const [nome, valor] of Object.entries(modulo)) {
      if (typeof valor !== "function") continue;
      if (!(valor.prototype instanceof Error)) continue;
      const Classe = valor as new (a?: string, b?: string) => Error;

      let instancia: Error;
      let controle: Error;
      try {
        /* Os argumentos extras são ignorados pelos construtores sem parâmetro;
           os que exigem dois (`InvalidTransitionError`, `NotFoundError`) só
           precisam de algo para interpolar na mensagem. */
        instancia = new Classe("mensagem qualquer", "outra");
        controle = new Classe("mensagem DIFERENTE", "outra");
      } catch {
        continue;
      }

      const codigo = (instancia as { code?: unknown }).code;
      const codigoDeControle = (controle as { code?: unknown }).code;
      if (typeof codigo !== "string") continue;
      /* O `code` depende da mensagem: é a base `DomainError`, não uma classe. */
      if (codigo !== codigoDeControle) continue;
      /* Mesmo `code` exportado por dois módulos é a MESMA classe do domínio. */
      if (codigosVistos.has(codigo)) continue;

      codigosVistos.add(codigo);
      achadas.push({ nome, modulo: especificador, codigo, instancia });
    }
  }

  return achadas;
}
