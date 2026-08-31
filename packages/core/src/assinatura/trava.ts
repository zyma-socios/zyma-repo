/**
 * A TRAVA DA CORRIDA do prontuário (lacuna L1, feature 4.2) — função pura.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 O QUE ELA IMPEDE
 *
 * O PDF que vai ao provedor atesta o conteúdo do instante em que foi gerado. Se
 * o médico salvar uma edição enquanto a assinatura está em voo, a assinatura
 * passa a atestar uma versão que não existe mais — e o PDF assinado não se
 * reescreve (invariante 6), não se apaga (invariante 4) e não tem backfill
 * (D56). Não é um conflito que dê para desfazer depois.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ POR QUE A PERGUNTA NÃO É "`signingStartedAt` ESTÁ PREENCHIDO?"
 *
 * Porque carimbo velho é entry **ABANDONADA**, não entry travada. O processo
 * que gravou o carimbo pode ter morrido — deploy no meio, lambda derrubada,
 * rede caída — e nesse caso ninguém vai limpá-lo. Um predicado que só olhasse a
 * presença do campo deixaria o prontuário do médico **preso para sempre**, e o
 * sintoma seria *"não consigo mais corrigir a nota"* sem nada nos logs.
 *
 * É a mesma classe do predicado do saneamento da sessão (sprint 2 do ICP), que
 * errou duas vezes em direções opostas: `status != 'ATIVA'` varria a sessão EM
 * VOO; a lista fechada `status = 'EXPIRADA'` deixava `'REVOGADA'` para sempre.
 * A pergunta certa é sempre sobre o ESTADO ÚTIL — aqui, *"há uma assinatura
 * que ainda pode voltar?"*.
 *
 * ⚠️ E a resposta é DUPLA de propósito: `travada` e `expirada` são coisas
 * diferentes e cada uma manda uma ação. `travada` recusa a edição; `expirada`
 * é a permissão para LIMPAR o carimbo e registrar no AuditLog que a assinatura
 * estourou o teto. Um booleano só forçaria quem chama a recalcular a segunda.
 */

export interface TravaDaAssinaturaInput {
  /** O carimbo escrito ANTES do upload; nulo quando não há assinatura em voo. */
  signingStartedAt: Date | null | undefined;
  /** Agora. Parâmetro e não `new Date()` — teste de tempo precisa de relógio. */
  now: Date;
  /**
   * O teto de espera por uma assinatura.
   *
   * ⛔ Hoje `SIGNATURE_TIMEOUT_MS` é **teto de segurança CHUTADO** (120 s), não
   * medição — está escrito no `CHECKLIST-LANCAMENTO`, item A6, e a D78 registra
   * que o certificado de teste que permitiria medir foi pedido ao fornecedor e
   * o pedido está EM VOO. Não escrever, em lugar nenhum, que este número foi
   * medido enquanto isso não fechar.
   */
  timeoutMs: number;
}

export interface TravaDaAssinatura {
  /** Há assinatura em voo AGORA: a edição é recusada. */
  travada: boolean;
  /**
   * Havia carimbo, e ele estourou o teto. Quem lê isto tem licença para
   * destravar a entry e registrar — é o caminho de "a assinatura travou e não
   * voltou" do caso alternativo da 4.2.
   */
  expirada: boolean;
  /** Há quanto tempo o carimbo existe, em ms. Zero quando não há carimbo. */
  decorridoMs: number;
}

export function travaDaAssinatura(input: TravaDaAssinaturaInput): TravaDaAssinatura {
  if (!input.signingStartedAt) {
    return { travada: false, expirada: false, decorridoMs: 0 };
  }
  /*
   * `Math.max(0, …)` porque relógio adiantado em outra instância produz
   * decorrido NEGATIVO — e negativo é "começou agora", nunca "já expirou".
   * Fail-closed: na dúvida, travado.
   */
  const decorridoMs = Math.max(0, input.now.getTime() - input.signingStartedAt.getTime());
  const expirada = decorridoMs >= input.timeoutMs;
  return { travada: !expirada, expirada, decorridoMs };
}
