import { DRAFT_FAILURE_BY_CLASS, type DraftFailureClass } from "@repo/contracts";

/**
 * failure-message.ts — o erro que o worker pegou → a frase que o médico lê.
 *
 * PAPEL: função pura, a única ponte entre um erro do domínio e o texto gravado
 * em `ProntuarioDraft.errorMessage`. Existe para separar duas coisas que
 * estavam grudadas no worker e que têm donos diferentes:
 *
 *   • QUAL erro descreve a falha — decisão do sprint 3 da SPEC-PRE-PENTEST: é
 *     o PRIMEIRO, não o último. O primeiro diagnostica ("o Deepgram caiu"), o
 *     último costuma ser consequência do estado em que o primeiro deixou o
 *     rascunho. Essa regra vive no `processWithRetry` e NÃO muda aqui;
 *   • COMO ele é dito — decisão do sprint 4 (B373): uma constante nossa,
 *     escolhida pela CLASSE do erro. Nunca o texto do provedor.
 *
 * ☠️ CUIDADO: `errorMessage` é publicado no SSE (`api/consulta/[id]/stream`) e
 * mora no lado METADADO da fronteira de autorização clínica — o lado servido a
 * quem NÃO pode ler conteúdo. Enquanto o worker gravava `error.message`, o
 * corpo do 400 do Gemini (que ECOA o ditado enviado) chegava aos dois lugares.
 * Por isso o retorno daqui é sempre uma constante do catálogo, e por isso o
 * `default` é `desconhecida` em vez de "aproveitar" o texto que veio.
 *
 * ⚠️ O despacho é pelo `code` do `DomainError`, não por `instanceof`: `code` é
 * estável por contrato ("serializar nas fronteiras", diz o docblock dele), e
 * `instanceof` falha quando a classe atravessa fronteira de bundle — o tipo de
 * quebra que passa em teste e some em produção.
 */

/** `code` do `DomainError` → classe de falha do rascunho. */
const CLASSE_POR_CODE: Record<string, DraftFailureClass> = {
  "asr.failed": "asr",
  "llm.failed": "llm",
  // Fila e storage caem no mesmo balde: para o médico, os dois significam "nem
  // chegou a processar". A distinção entre eles é de operação, e essa vive no
  // logger, não na tela.
  "queue.failed": "fila",
  "storage.failed": "fila",
};

/**
 * A classe da falha, para quem precisa dela sem a frase (log, métrica).
 *
 * ☠️ NUNCA LANÇA, e isso não é zelo decorativo — é o achado do gate
 * `testar-sistema:falhas` deste sprint.
 *
 * Esta função é chamada DE DENTRO do `catch` do worker, na linha que decide o
 * que gravar em `errorMessage`. Se a leitura de `.code` lançar (um getter que
 * explode, um `Proxy` hostil, um erro exótico de SDK de terceiro), a exceção
 * sobe POR CIMA do tratamento de falha: o `failDraft` não acontece, o rascunho
 * fica pendurado e a tela gira para sempre. É o mesmo sintoma que o
 * `maxDuration` do worker documenta, alcançado por outro caminho.
 *
 * O acesso é barato e a proteção é uma linha. Falhar em classificar vira
 * `desconhecida`, que é o balde honesto — nunca uma exceção.
 */
export function draftFailureClass(error: unknown): DraftFailureClass {
  let code: unknown;
  try {
    code = typeof error === "object" && error !== null && "code" in error
      ? (error as { code: unknown }).code
      : undefined;
  } catch {
    return "desconhecida";
  }
  return typeof code === "string" ? (CLASSE_POR_CODE[code] ?? "desconhecida") : "desconhecida";
}

/**
 * A frase que o médico lê quando o rascunho falha.
 *
 * Sempre uma constante do `DRAFT_FAILURE_BY_CLASS` — nunca deriva do texto do
 * erro recebido, nem quando ele "parece seguro".
 */
export function draftFailureMessage(error: unknown): string {
  return DRAFT_FAILURE_BY_CLASS[draftFailureClass(error)];
}
