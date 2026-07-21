import type { WhatsAppConnectionResult, WhatsAppSignupStart } from "@repo/contracts";

/**
 * WhatsAppConnectionPort — a clínica conectando a própria conta.
 *
 * O mecanismo de mercado é o **Embedded Signup** da Meta: um fluxo hospedado
 * em que o cliente final autoriza o WABA dele sem sair do produto. Ele existe
 * em dois sabores — direto com a Meta (exige virar Tech Provider, com Business
 * Verification e App Review) ou intermediado por um BSP, que hospeda o fluxo e
 * costuma custodiar o token.
 *
 * **A escolha ainda não foi feita** (decisão comercial do JV com os sócios).
 * Este port existe para que ela não bloqueie o resto: hoje só há o stub, que
 * roda o fluxo inteiro sem contrato nenhum, e o provedor real entra como mais
 * um adapter.
 *
 * O fluxo tem dois tempos porque toda variante tem: o usuário é mandado para
 * algum lugar autorizar (`startSignup`) e volta com um código de uso único que
 * o servidor troca pelas credenciais (`completeSignup`).
 */
export interface WhatsAppConnectionPort {
  /** Nome do provedor, gravado na conexão para auditoria e suporte. */
  readonly provider: string;

  startSignup(input: { tenantId: string }): Promise<WhatsAppSignupStart>;

  /**
   * Troca o código de uso único pelas credenciais da clínica.
   *
   * O que volta aqui **não inclui o segredo persistível**: enquanto a custódia
   * não estiver decidida, o `credentialRef` é um ponteiro opaco e o token vive
   * só em memória.
   */
  completeSignup(input: { tenantId: string; code: string }): Promise<WhatsAppConnectionResult>;
}
