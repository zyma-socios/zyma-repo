/**
 * Tipos da trava `check-provider-error-body` — escritos à mão porque o script
 * é um `.mjs` que roda por `node` direto no `lint` da raiz e no CI, sem build.
 *
 * Existem por causa da B390: a trava passou a ter TESTE DELA MESMA
 * (`packages/core/src/adapters/check-provider-error-body.test.ts`), e o teste é
 * TypeScript. Sem este arquivo o `check-types` do `@repo/core` reprovaria por
 * módulo sem declaração.
 *
 * ⚠️ Mexeu na assinatura do `.mjs`? Mexe aqui também — nada casa os dois
 * automaticamente. Se divergirem, o teste continua compilando contra uma forma
 * que não existe mais, que é a armadilha da *fixture escrita a partir da
 * crença do código* que este repositório já pagou uma vez (B388).
 */

export declare const PASTA: string;

export declare const PADROES: { nome: string; re: RegExp }[];

/** Arquivo → motivo escrito. Cada linha é uma dívida com nome. */
export declare const EXCECOES: Map<string, string>;

/** Cada `throw new *Error(...)` como bloco balanceado, achatado em uma linha lógica. */
export declare function blocosDeThrow(src: string): { linha: number; texto: string }[];

/** Varre UM fonte. Puro: não lê disco, não imprime, não sai do processo. */
export declare function varrerFonte(src: string): { linha: number; nome: string; trecho: string }[];

/** Varre a pasta inteira, pulando as exceções declaradas. */
export declare function varrerPasta(pasta?: string): {
  arquivos: string[];
  achados: { linha: number; nome: string; trecho: string; arquivo: string; caminho: string }[];
};
