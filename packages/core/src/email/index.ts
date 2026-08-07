/**
 * Templates de e-mail transacional (Épico auth + suporte).
 *
 * Subpath separado do índice raiz pelo mesmo motivo do `./observability`: isto é
 * código PURO (string de HTML), e quem só precisa montar um e-mail não deve
 * arrastar meio SDK da AWS junto.
 */
export {
  supportReplyEmail,
  supportTicketOpenedEmail,
  verificationEmail,
  welcomeEmail,
  type EmailContent,
} from "./templates";
