/**
 * Templates de e-mail transacional — REEXPORT.
 *
 * O conteúdo mora em `@repo/core/email` desde o sprint 3 do painel admin: o
 * e-mail "o suporte respondeu" passou a ser disparado pelo módulo compartilhado
 * `@repo/db/support-reply`, que os DOIS apps chamam, e um pacote não importa de
 * `apps/`. Duas cópias do template divergiriam na primeira revisão de copy, e a
 * pessoa receberia um e-mail diferente conforme o app que respondeu.
 *
 * Este arquivo continua existindo para os pontos de chamada do web
 * (`lib/auth.ts`, `lib/support-inbox.ts`, `lib/support-notify.ts` e a suíte)
 * não trocarem de caminho por uma mudança que não é deles.
 */
export {
  supportReplyEmail,
  supportTicketOpenedEmail,
  verificationEmail,
  welcomeEmail,
  type EmailContent,
} from "@repo/core/email";
