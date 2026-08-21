/**
 * O ASSISTENTE APARECE PARA ESTA PESSOA? (Sprint 4, feature 4.3 — D122/AC-4.3.2)
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ DUAS ENVS COM PAPÉIS OPOSTOS, E A ORDEM ENTRE ELAS É O CRITÉRIO
 *
 * `ASSISTANT_FAB=1` é o interruptor de ROLLOUT (D122): liga-se para um punhado
 * de clínicas primeiro. `ASSISTANT_DISABLED=1` é o KILL-SWITCH (D113): desliga
 * o assistente inteiro, para todo mundo.
 *
 * Com as duas ligadas, quem vence é o kill-switch. Não é estilo: se o rollout
 * vencesse, o botão apareceria, a pessoa perguntaria, e a rota devolveria 503 —
 * porque lá o kill-switch é o PRIMEIRO gate (AC-4.2.1). Prometer e recusar é
 * pior que não prometer, e é literalmente a razão que o comentário antigo do
 * layout dava para esconder a maquete: *"para não prometer ao usuário algo que
 * não funciona"*.
 *
 * ⚠️ Função pura, e é isso que a torna testável. Enquanto a decisão morava
 * dentro do JSX do layout, provar o AC-4.3.2 exigia montar o layout inteiro —
 * com sessão, clínica, notificações e avisos. O critério viraria "confie no
 * `&&`".
 */
export function deveMostrarAssistente(
  env: Readonly<Record<string, string | undefined>>,
): boolean {
  /*
   * O kill-switch primeiro, e com saída própria em vez de um `&&` na mesma
   * expressão: a ordem fica legível para quem chegar depois, e não há como
   * inverter sem mexer em duas linhas.
   */
  if (env.ASSISTANT_DISABLED === "1") return false;
  return env.ASSISTANT_FAB === "1";
}
