/**
 * Tipos do compilador do pacote de conhecimento.
 *
 * O script é `.mjs` (roda com `node` puro, sem passo de build, como os outros
 * de `scripts/` no repo). Este arquivo existe porque o teste de sincronia o
 * IMPORTA para comparar o gerado com os `.md` — sem declaração, o `tsc` do
 * pacote reprova com TS7016.
 */
export interface FatiaCompiladaCrua {
  id: string;
  titulo: string;
  href: string | null;
  uso: "ajuda" | "prompt";
  texto: string;
}

/** Lê `knowledge/*.md` e devolve as fatias na ordem alfabética congelada. */
export function compilarFatias(): FatiaCompiladaCrua[];

/** Gera o texto do módulo TS a partir das fatias. */
export function gerarModulo(fatias: FatiaCompiladaCrua[]): string;
