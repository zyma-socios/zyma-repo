import { z } from "zod";

/**
 * Formulário de contato do site institucional (Épico 19, Bloco 5).
 *
 * Canal PÚBLICO e COMERCIAL. Nada de dado de paciente aqui: o texto do campo
 * de mensagem avisa, e o produto não tem como impedir que alguém escreva
 * assim mesmo. Por isso a mensagem tem teto de tamanho e a rota nunca loga o
 * conteúdo — só o resultado do envio.
 *
 * Mora em @repo/contracts, e não no app, porque o mesmo schema valida os dois
 * lados: o cliente para dar erro por campo, e o route handler para decidir se
 * manda o e-mail. Validação só no cliente é decoração.
 */
export const ContactMessageSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Informe o seu nome.")
    .max(120, "Nome até 120 caracteres."),
  email: z
    .string()
    .trim()
    .min(1, "Informe o seu e-mail.")
    .email("Informe um e-mail válido.")
    .max(160, "E-mail até 160 caracteres.")
    .toLowerCase(),
  /** Opcional: campo vazio vira `undefined`, não string vazia. */
  phone: z
    .string()
    .trim()
    .max(30, "Telefone até 30 caracteres.")
    .optional()
    .transform((v) => (v ? v : undefined)),
  message: z
    .string()
    .trim()
    .min(20, "Conte um pouco mais: pelo menos 20 caracteres.")
    .max(2000, "Mensagem até 2000 caracteres."),
  /**
   * Honeypot. Fica escondido no formulário, então humano nunca preenche e bot
   * quase sempre preenche. Aceita qualquer string de propósito: quem rejeita
   * é a rota, respondendo SUCESSO e descartando — devolver erro de validação
   * aqui ensinaria o bot qual campo deixar em branco na próxima tentativa.
   */
  website: z.string().max(200).optional(),
  /**
   * Token anti-spam assinado (B45). Emitido pelo servidor no render do
   * formulário e devolvido pelo cliente num campo hidden. Opcional AQUI para
   * não travar a validação do cliente por um campo que ele não digita — a
   * obrigatoriedade real é da rota, que trata ausência como inválido e verifica
   * a assinatura com `verifyContactToken` (@repo/contracts/contact-token).
   */
  token: z.string().max(200).optional(),
});
export type ContactMessageInput = z.infer<typeof ContactMessageSchema>;

/** Teto de mensagens por IP na janela. Baixo: é contato comercial. */
export const CONTACT_RATE_LIMIT = { max: 3, windowMs: 10 * 60 * 1000 } as const;
