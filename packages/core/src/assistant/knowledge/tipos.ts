/**
 * Os tipos do pacote de conhecimento (D106).
 *
 * Arquivo próprio porque o módulo GERADO importa daqui, e o `index.ts` importa
 * o gerado: sem esta separação o gerado importaria do índice que o importa, e o
 * ciclo só apareceria no bundler.
 */

/** Para que serve a fatia. */
export type UsoDaFatia =
  /** Entra no prefixo congelado E na busca `buscar_ajuda`. Tem `href`. */
  | "ajuda"
  /** Entra só no prefixo congelado (voz, registros de cargo, recusas). */
  | "prompt";

/** Uma fatia como o compilador a deixou. `href` só é nulo em fatia de prompt. */
export interface FatiaCompilada {
  readonly id: string;
  readonly titulo: string;
  readonly href: string | null;
  readonly uso: UsoDaFatia;
  readonly texto: string;
}

/**
 * Fatia que a busca pode devolver ao usuário.
 *
 * ⚠️ `href` é `string`, não `string | null`: é o tipo que carrega a promessa da
 * D123 (toda resposta que cita um dado leva o link da tela onde ele mora). O
 * estreitamento acontece uma vez, no `index.ts`, e não em cada ponto de uso.
 */
export interface FatiaDeAjuda extends FatiaCompilada {
  readonly uso: "ajuda";
  readonly href: string;
}

/** Um resultado de busca: a fatia mais o score que a colocou ali. */
export interface AchadoDeAjuda {
  readonly fatia: FatiaDeAjuda;
  readonly score: number;
}
