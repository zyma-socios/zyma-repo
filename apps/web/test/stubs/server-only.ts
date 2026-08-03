/**
 * Stub de `server-only` para o runner (D47).
 *
 * `server-only` é um pacote-marcador: ele não tem código útil, só existe para o
 * bundler do Next EXPLODIR se um módulo de servidor for importado por um
 * componente de cliente. No vitest ele nem resolve (vem de dentro do `next`,
 * não das dependências do app), e todo módulo de `lib/` que carrega a marca
 * ficaria fora de teste por causa de um import vazio.
 *
 * Trocá-lo por um módulo vazio no runner NÃO afrouxa a garantia: quem fiscaliza
 * o limite servidor/cliente é o build do Next, que continua vendo o pacote real.
 */
export {};
