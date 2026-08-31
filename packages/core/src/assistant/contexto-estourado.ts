/**
 * "Este payload é grande demais" × "o provedor caiu" — a classificação que o
 * `P6` pediu (decidido pelo dono em 20/08/2026).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ INSPECIONAR NÃO É PROPAGAR, E A DIFERENÇA É O ARQUIVO INTEIRO
 *
 * A invariante 5 proíbe o corpo do erro do provedor de sair daqui — ele ecoa o
 * payload, e o payload do assistente carrega nome de paciente. Medido no gate
 * `testar-sistema:falhas` do sprint 1: com o corpo embutido, "Maria Silva, CPF
 * ..." aparecia na mensagem do erro.
 *
 * Mas a invariante proíbe **carregar** o texto adiante, não **olhar** para ele
 * aqui dentro para decidir uma classe. É exatamente o que esta função faz: lê,
 * responde `true`/`false`, e o texto morre no escopo. Nada do que ela recebe
 * entra na mensagem, no `cause`, no log ou no Sentry — quem chama constrói a
 * própria frase.
 *
 * ⚠️ POR QUE PRECISA OLHAR O TEXTO. Os dois provedores devolvem **400** tanto
 * para "seu prompt tem 1.048.577 tokens" quanto para "o campo X do schema está
 * errado". O status não separa, e o `type` do erro também não
 * (`invalid_request_error` nos dois). O único sinal é a frase. Casar a frase é
 * frágil por natureza — e é por isso que o modo de falha é o certo: se o
 * provedor mudar o texto, a classificação volta a ser `unavailable`, que é o
 * comportamento de HOJE. Degrada para o estado anterior, nunca para pior.
 */

/**
 * Os padrões, um por provedor, deliberadamente ESTREITOS.
 *
 * ⚠️ Estreitos porque o custo dos dois erros é assimétrico. Classificar um 400
 * qualquer como `context_too_long` faria a queda automática (D128) DESISTIR de
 * um provedor que estava só com um schema errado — e a conversa morreria sem
 * ninguém entender. Deixar passar um contexto estourado apenas mantém o
 * comportamento atual. Na dúvida, não classifique.
 */
const PADROES: readonly RegExp[] = [
  /*
   * Anthropic: "prompt is too long: 250000 tokens > 200000 maximum".
   * Casa a frase, não os números — eles mudam com o modelo.
   */
  /prompt is too long/i,
  /*
   * Gemini: "The input token count (1048577) exceeds the maximum number of
   * tokens allowed (1048576)".
   */
  /input token count[^.]{0,80}exceeds the maximum/i,
  /*
   * A forma genérica que os dois usam em variantes ("context length exceeded",
   * "exceeds the maximum context length"). ⚠️ Exige as DUAS palavras juntas: só
   * "exceeds" casaria com teto de requisições, de imagens e de saída — três
   * coisas que não são esta.
   */
  /context (length|window)[^.]{0,40}(exceed|too long)/i,
  /(exceed|larger than)[^.]{0,40}context (length|window)/i,
];

/**
 * A mensagem do provedor descreve um contexto estourado?
 *
 * @param mensagem texto CRU do provedor. ⚠️ Pode conter dado de paciente — não
 *   o registre, não o repasse, não o guarde. Ele existe só para esta decisão.
 */
export function ehContextoEstourado(mensagem: string | null | undefined): boolean {
  if (!mensagem) return false;
  return PADROES.some((padrao) => padrao.test(mensagem));
}
