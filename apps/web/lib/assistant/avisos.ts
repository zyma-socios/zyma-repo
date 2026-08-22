/**
 * O aviso de dado de paciente (D44, estendida ao assistente pelo AC-5.2.6).
 *
 * ☠️ POR QUE A FRASE MORA AQUI E NÃO NOS DOIS LUGARES QUE A MOSTRAM
 *
 * Ela já existia no formulário de chamado (`components/suporte/
 * support-body-field.tsx`) e passa a existir no cartão de proposta de
 * `abrir_chamado_de_suporte`. Duas cópias do MESMO aviso divergem — e o jeito
 * como divergem é o pior possível: alguém aperta o texto de um lado depois de um
 * incidente, o outro lado continua com a versão frouxa, e o produto passa a
 * avisar duas coisas diferentes sobre a mesma regra.
 *
 * ⚠️ Módulo sem `server-only` de propósito: o campo do formulário é componente
 * de cliente, e uma constante de texto não carrega nada do servidor com ela.
 */
export const AVISO_DADO_DE_PACIENTE =
  "Não escreva nome nem dado de paciente aqui. Para falar de um atendimento " +
  "específico, mande só a data e a hora — nós localizamos pelo registro da clínica.";
