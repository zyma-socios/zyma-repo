/**
 * O estado "salvando" de um controle, sem `disabled`.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * POR QUE ISTO EXISTE EM VEZ DE `disabled={isPending}`
 *
 * Duas razões, e nenhuma é de estilo:
 *
 * 1. **O foco cai.** `disabled` tira o elemento da árvore de acessibilidade, e
 *    o navegador joga o foco no `<body>`. Num diálogo isso é pior que em
 *    qualquer outro lugar: o menu do Radix fecha e a pessoa perde o lugar no
 *    formulário, sem que o "salvando" chegue a ser lido.
 *
 * 2. **A borda some.** O `disabled:opacity-40` do design system leva a borda do
 *    campo a 1,50:1 (medido no `announcement-editor`, nos dois temas) — e no
 *    tema claro a borda é a ÚNICA coisa que identifica onde o campo começa e
 *    termina. Campo desabilitado é *inativo* e fica fora da 1.4.11, então não é
 *    reprovação AA; é pior que isso, é uma tela que fica ilegível justamente no
 *    instante em que a pessoa está esperando por ela.
 *
 * A opacidade cai só no CONTEÚDO (`span`, `svg`), nunca na caixa. Estado
 * "salvando" não é o mesmo que "desabilitado", e o `aria-busy` é quem conta
 * isso a quem não enxerga.
 *
 * ⚠️ A receita nasceu no `announcement-editor.tsx` e foi COPIADA para cá pelo
 * financeiro — a duplicata foi um achado do gate. Está exportada para o próximo
 * que precisar não copiar de novo.
 */
export const GATILHO_PENDENTE = "aria-busy:[&>span]:opacity-70 aria-busy:[&>svg]:opacity-70";
