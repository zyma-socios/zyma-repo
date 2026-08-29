"use server";

/*
 * ⚠️ `"use server"` e não `import "server-only"`: quem chama `podeAssinar` é o
 * PAINEL, que é componente de cliente — o item 3 do caso positivo da 4.3 pede a
 * checagem ANTES de o lote começar, e essa decisão é tomada no navegador. Com
 * `server-only` o import quebraria o build do cliente; como server action, o
 * corpo continua 100% no servidor e o cliente só carrega a referência.
 *
 * ⛔ Consequência do `"use server"`: este módulo só pode exportar função ASSÍNCRONA
 * (tipos são apagados na compilação e não contam). Constante nova aqui não
 * compila — se a 5.1 precisar de uma, ela mora em `@repo/contracts`.
 */

/**
 * A FRANQUIA DE ASSINATURAS DO PLANO — o ponto de extensão da feature 5.1.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⛔ NA 4.3 ELA SEMPRE LIBERA, E ISSO NÃO É UM ESQUECIMENTO
 *
 * O teto por plano é a feature **5.1**, e o sprint 5 está `bloqueado` pela
 * **Q2** — quantas assinaturas cabem em SOLO, CLINICA e PRO é decisão
 * comercial do dono, não de implementação. Inventar um número aqui seria criar
 * uma regra de cobrança que ninguém decidiu, e ela travaria médico de verdade.
 *
 * A 4.3 cria a função e a CHAMA no lugar certo (antes da primeira assinatura
 * do lote). A 5.1 implementa o corpo neste mesmo arquivo, sem tocar na 4.3.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 POR QUE A CHECAGEM É ANTES DO LOTE, E NÃO POR ITEM
 *
 * *"Nunca assinar 2 e travar na 3ª"* — está no item 3 do caso positivo da 4.3.
 * O médico já teria PAGO pelas duas (na Certillion não existe sandbox: toda
 * assinatura é real e cobrada, R2) e ficaria com a consulta pela metade, sem
 * como desfazer: o PDF assinado não se reescreve (invariante 6) nem se apaga
 * (invariante 4).
 *
 * ⚠️ Perguntar por `n` e não por 1 é o ponto inteiro. Uma versão que
 * respondesse "cabe mais uma?" a cada item produziria exatamente o desfecho
 * que a função existe para impedir.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⛔ NÃO É O TETO CONTRA ABUSO
 *
 * Aquele é o `rateLimit` de `lib/actions/signature.ts` (20 assinaturas por 5
 * min, por médico, Q5) e serve a outro propósito: impedir que uma sessão
 * roubada queime a franquia em laço. São duas coisas com donos diferentes — um
 * é defesa, o outro é comercial — e confundi-las faria a franquia do plano
 * virar limite de segurança ou o contrário.
 *
 * ⚠️ Mora em `apps/web` e NÃO em `lib/entitlements.ts`, que só LÊ o catálogo. É
 * o que a `file_structure` da SPEC determina.
 */

export interface FranquiaDeAssinatura {
  /** O lote pode começar? */
  ok: boolean;
  /**
   * Quantas assinaturas ainda cabem no mês. `null` = **não há teto conhecido**
   * — o estado da 4.3.
   *
   * ⚠️ `null` e não `Infinity` nem um número grande: quem exibir isto na tela
   * precisa ser obrigado pelo tipo a tratar o caso "ainda não sabemos", em vez
   * de anunciar uma folga inventada ao médico. A 5.1 é que passa a devolver
   * número — e, junto dele, a mensagem de franquia que o resumo do lote exibe.
   */
  restante: number | null;
  /**
   * A frase que o médico lê quando `ok` é falso. Ausente enquanto libera.
   *
   * ⛔ A 5.1 a preenche. Não inventar copy de franquia aqui: ela fala de
   * dinheiro e de plano, e nenhum dos dois foi decidido.
   */
  mensagem?: string;
}

/**
 * O lote de `n` assinaturas pode começar?
 *
 * @param n Quantos artefatos o médico selecionou. ⚠️ O lote INTEIRO, nunca 1.
 */
export async function podeAssinar(n: number): Promise<FranquiaDeAssinatura> {
  /*
   * `void n` para o parâmetro não sumir num refactor: ele é o contrato que a
   * 5.1 vai consumir, e um parâmetro sem uso é o primeiro que alguém remove
   * "limpando" o código — levando junto a razão de a função existir.
   */
  void n;
  return { ok: true, restante: null };
}
