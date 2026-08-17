import { formatInTimeZone } from "date-fns-tz";

/**
 * O FUSO DO NEGÓCIO — a única fonte de conversão do repositório (D77).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * POR QUE ESTE MÓDULO EXISTE, E POR QUE ELE MORA EM `packages/contracts`
 *
 * Decisão do dono em 17/08/2026: *"vamos padronizar em são paulo"*, com
 * `date-fns-tz` e *"migra tudo junto"*. A alternativa — somar um offset fixo de
 * `-03:00` à mão, como `saoPauloMonthStartUtc` fazia — foi **REJEITADA por ele**,
 * e a rejeição é o que fica registrado: offset escrito à mão fica errado no dia
 * em que o Brasil mudar de regra outra vez, e essa mudança já aconteceu duas
 * vezes na vida de quem está lendo isto.
 *
 * ⚠️ **ISTO MUDA A FRONTEIRA DO PACOTE, E A MUDANÇA É DECLARADA.** Até 17/08
 * `packages/contracts` dependia de UMA coisa (`zod`) — era puro de propósito. A
 * D77 aceita `date-fns-tz` aqui porque as funções que recortam mês
 * (`usagePeriod`, `intervaloDoPeriodo`) moram neste pacote e são compartilhadas
 * pelos três apps; empurrá-las para fora só para preservar a pureza espalharia a
 * regra de negócio. A biblioteca é pura (sem API de Node) e usa o banco de fusos
 * do próprio runtime.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * O DEFEITO QUE ISTO CORRIGE, MEDIDO (B352)
 *
 * `usagePeriod()` derivava o mês com `getFullYear()`/`getMonth()`, que são hora
 * LOCAL DO PROCESSO. Não há `TZ` configurado em lugar nenhum do repositório e
 * **na Vercel o runtime é UTC**. Executado nesta máquina, com o instante
 * `2026-09-01T01:00:00Z` (31/08 às 22h em São Paulo):
 *
 *     TZ=America/Sao_Paulo  →  2026-08   ✓
 *     TZ=UTC                →  2026-09   ✗
 *
 * Ou seja: **consulta feita entre 21h e meia-noite do último dia do mês era
 * debitada da franquia do mês SEGUINTE** — a clínica perdia uma consulta de um
 * mês que ainda nem começou.
 *
 * ⚠️ E a forma do defeito é a pior possível: funciona na máquina de quem
 * desenvolve (São Paulo) e só quebra em produção. É por isso que o teste
 * FORÇA `TZ=UTC` e confere que forçou — ver `fuso.test.ts`.
 */

/**
 * O identificador IANA, escrito UMA vez.
 *
 * Os `Intl.DateTimeFormat` que já usam a string literal continuam válidos e
 * **não migram** (decisão da D77): eles já leem o banco de fusos do runtime, que
 * é exatamente o que queremos — trocá-los por `date-fns-tz` seria mudança sem
 * ganho. Esta constante existe para quem CONVERTE, não para quem formata.
 */
export const FUSO_DO_NEGOCIO = "America/Sao_Paulo";

/**
 * O mês (`"2026-08"`) a que um instante pertence **no fuso do negócio**.
 *
 * É a régua de recorte mensal do produto inteiro: franquia de IA, período do
 * livro-caixa e as janelas de relatório respondem todos a esta pergunta, e
 * responder diferente em dois lugares é como o numerador e o denominador de um
 * mesmo indicador passam a brigar (foi o que o B227 registrou).
 *
 * `formatInTimeZone` converte e formata num passo só, sem `Date` intermediário
 * em fuso local — que é justamente onde o B352 se escondia.
 */
export function mesNoFusoDoNegocio(instante: Date): string {
  return formatInTimeZone(instante, FUSO_DO_NEGOCIO, "yyyy-MM");
}

/**
 * O dia (`"2026-08-31"`) a que um instante pertence no fuso do negócio.
 *
 * Irmão do de cima, para quem precisa da borda do DIA — a gravação de data
 * digitada no livro-caixa é o caso que vem a seguir neste sprint.
 */
export function diaNoFusoDoNegocio(instante: Date): string {
  return formatInTimeZone(instante, FUSO_DO_NEGOCIO, "yyyy-MM-dd");
}
