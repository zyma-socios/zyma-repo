/**
 * "Há quanto tempo esse chamado está parado" em texto curto.
 *
 * Vive FORA do `_components` e fora do `business-data-access.ts` de propósito,
 * pelo mesmo motivo do `like-escape.ts`: aquele módulo carrega `server-only` e o
 * cliente do Prisma, então nenhum teste consegue importá-lo. Uma função pura
 * não deveria ser inauditável por causa disso.
 *
 * ⚠️ Recebe `agora` em vez de chamar `Date.now()`. A fila é um server component
 * e o texto é renderizado no servidor: um relógio implícito aqui faria o teste
 * depender do horário de execução, e é exatamente esse tipo de acoplamento que
 * o gate do sprint 2 cobrou nos avisos.
 */

const MINUTO = 60_000;
const HORA = 60 * MINUTO;
const DIA = 24 * HORA;

/**
 * Texto da coluna "Espera" — a mais varrida da fila.
 *
 * Escala grossa de propósito: "há 3 dias" responde a pergunta ("isso está
 * parado demais?") e "há 3 dias, 4 horas e 12 minutos" não responde melhor,
 * só ocupa a linha inteira num card de 375px.
 *
 * O futuro (relógio do banco à frente do da aplicação, ou um `lastMessageAt`
 * adulterado) cai em "agora": um "há -2 horas" na tela é pior que impreciso,
 * é um bug visível sem explicação.
 */
export function tempoDeEspera(desdeISO: string, agora: Date): string {
  const desde = new Date(desdeISO).getTime();
  if (Number.isNaN(desde)) return "—";

  const ms = agora.getTime() - desde;
  if (ms < MINUTO) return "agora";
  if (ms < HORA) {
    const minutos = Math.floor(ms / MINUTO);
    return `há ${minutos} min`;
  }
  if (ms < DIA) {
    const horas = Math.floor(ms / HORA);
    return horas === 1 ? "há 1 hora" : `há ${horas} horas`;
  }
  const dias = Math.floor(ms / DIA);
  return dias === 1 ? "há 1 dia" : `há ${dias} dias`;
}
