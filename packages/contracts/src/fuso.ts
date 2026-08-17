import { formatInTimeZone, fromZonedTime } from "date-fns-tz";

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

/* ── O caminho de volta: de data digitada para INSTANTE ───────────────────── */

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ AS DUAS METADES MUDAM JUNTAS, E É POR ISSO QUE ELAS MORAM NO MESMO ARQUIVO
 *
 * As funções acima respondem *"a que mês/dia pertence este instante?"*. As
 * abaixo respondem a pergunta inversa: *"que instante é a meia-noite deste dia
 * aqui?"* — e é ela que a GRAVAÇÃO faz quando alguém digita "1º de agosto".
 *
 * Antes de 17/08/2026 as duas metades eram coerentes **em UTC**: a janela
 * recortava `Date.UTC(ano, mes-1, 1)` e o diálogo gravava `T00:00:00.000Z`. Uma
 * estava errada e a outra também, na mesma direção — então o sistema fechava.
 * **Trocar só a janela faria todo lançamento digitado no dia 1º cair no mês
 * anterior.** Por isso a D77 não é troca de biblioteca: é uma virada em que as
 * duas pontas se movem no mesmo passo, e quem mexer numa sem a outra reintroduz
 * o descasamento com outra cara.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * POR QUE `fromZonedTime` E NÃO SOMAR 3 HORAS
 *
 * `saoPauloMonthStartUtc` somava `-03:00` à mão, declarando a simplificação:
 * *"o Brasil é UTC-3 FIXO desde 2019"*. É verdade **hoje** e foi falso ontem —
 * medido nesta máquina, com a biblioteca:
 *
 *     meia-noite de 01/01/2026 em São Paulo  →  2026-01-01T03:00:00Z   (UTC-3)
 *     meia-noite de 01/01/2018 em São Paulo  →  2018-01-01T02:00:00Z   (UTC-2)
 *
 * O offset fixo erra por uma hora em qualquer data anterior a 2019 — e erraria
 * de novo, em silêncio, no dia em que o Brasil reintroduzir horário de verão.
 * O dono rejeitou o offset fixo por escrito (D77); estas duas linhas são a
 * medição que sustenta a rejeição.
 */

/** Formata `8` como `"08"` — sem depender de `Date`. */
function doisDigitos(n: number): string {
  return String(n).padStart(2, "0");
}

/**
 * Formata `50` como `"0050"`.
 *
 * ⚠️ NÃO É COSMÉTICO. `${50}-03-01` é uma data que a biblioteca recusa (vira
 * `Invalid Date`), e `"0050-03-01"` é uma que ela aceita (ano 50 d.C., com o
 * offset `-03:06:28` que São Paulo tinha antes dos fusos padronizados). Sem o
 * preenchimento, a recusa de um ano absurdo aconteceria por ACIDENTE de
 * formatação de string — e acidente não é guarda: some no dia em que alguém
 * "arruma" o template. Quem recusa ano fora de faixa é o `PeriodoSchema` na
 * borda e o `intervaloDoPeriodo` na aritmética, os dois de propósito.
 */
function quatroDigitos(n: number): string {
  return String(n).padStart(4, "0");
}

/**
 * O INSTANTE da meia-noite de um dia (`"2026-08-01"`) no fuso do negócio.
 *
 * É o que a gravação de data digitada precisa: a pessoa escolhe o dia olhando a
 * nota fiscal, e o que vai para o banco é a fronteira daquele dia **em São
 * Paulo** — `2026-08-01T03:00:00.000Z`, não `T00:00:00.000Z`.
 *
 * ⚠️ LANÇA em vez de devolver `Invalid Date`. Ver `garantirInstanteValido`.
 */
export function inicioDoDiaNoFusoDoNegocio(dia: string): Date {
  return garantirInstanteValido(fromZonedTime(`${dia}T00:00:00`, FUSO_DO_NEGOCIO), dia);
}

/**
 * ☠️ POR QUE ESTAS FUNÇÕES LANÇAM — e o que isso APAGA de bom (B130/B174).
 *
 * A aritmética anterior era `Date.UTC`, e ela nunca recusa nada: `2026-13`
 * rolava para janeiro de 2027, e `0050-03` virava **março de 1950**, porque a
 * linguagem remapeia ano de dois dígitos. Os dois casos têm teste próprio em
 * `company-ledger-sabotagem.test.ts`, escritos não como comportamento desejado
 * mas como LEMBRETE de que a função é pura e quem valida é o `PeriodoSchema` na
 * borda — o B174 nasceu de uma action que era borda e não tinha a guarda.
 *
 * Com `date-fns-tz` esses dois valores deixam de produzir uma janela plausível.
 * A escolha era entre:
 *
 *   1. devolver `Invalid Date`, que é o default da biblioteca — a falha viaja
 *      até virar erro dentro de uma query do Prisma, longe da causa, e o
 *      operador vê "erro ao carregar o financeiro";
 *   2. **LANÇAR AQUI**, com o valor ofensor na mensagem. ✅
 *
 * A (2) porque a janela de um relatório de dinheiro que não dá para calcular
 * não tem resposta correta para devolver: silenciosamente varrer 1950 é o
 * defeito que o B174 registrou, e `Invalid Date` é o mesmo defeito adiado.
 *
 * ⚠️ MUDANÇA DE COMPORTAMENTO NÃO PEDIDA PELOS CRITÉRIOS DO SPRINT, e por isso
 * declarada aqui e no relatório do gate: os dois call-sites reais
 * (`costs.ts` e `finance.ts`) validam com `PeriodoSchema` ANTES, então nenhum
 * caminho de produção muda. Quem some é o modo de falhar em silêncio.
 */
function garantirInstanteValido(instante: Date, entrada: string): Date {
  if (Number.isNaN(instante.getTime())) {
    throw new RangeError(
      `Data fora do calendário no fuso do negócio: "${entrada}". ` +
        `Valide na borda (PeriodoSchema) antes de chamar a aritmética.`,
    );
  }
  return instante;
}

/**
 * O INSTANTE do último segundo de um dia no fuso do negócio (`23:59:59`).
 *
 * Existe para o teto de validade do cupom, que é um "vale até o fim deste dia"
 * — e onde o `-03:00` estava escrito dentro de uma string de data.
 */
export function fimDoDiaNoFusoDoNegocio(dia: string): Date {
  return garantirInstanteValido(fromZonedTime(`${dia}T23:59:59`, FUSO_DO_NEGOCIO), dia);
}

/**
 * O INSTANTE em que um período (`"2026-08"`) começa, no fuso do negócio.
 *
 * A ponta esquerda da janela do DRE, do DFC e do painel de custos. A ponta
 * direita é o início do mês SEGUINTE — meia-aberta `[de, ate)`, como sempre
 * foi: intervalo fechado nos dois lados conta o instante da virada duas vezes.
 */
export function inicioDoMesNoFusoDoNegocio(ano: number, mes: number): Date {
  return inicioDoDiaNoFusoDoNegocio(`${quatroDigitos(ano)}-${doisDigitos(mes)}-01`);
}

/* ── O par do `<input type="datetime-local">` (B54) ───────────────────────── */

/**
 * O PAR DE CONVERSÃO DO CAMPO DE DATA E HORA — e ele é um PAR de propósito.
 *
 * `datetime-local` não tem fuso: ele entrega e recebe `"2026-08-10T14:00"`,
 * hora de parede. Alguém precisa dizer de que fuso é essa parede, e as duas
 * pontas têm de dizer o MESMO — ler com uma régua e escrever com outra faz o
 * valor andar a cada ida e volta.
 *
 * ⚠️ É O B54: o editor de avisos convertia com `getTimezoneOffset()`, o fuso do
 * NAVEGADOR, enquanto a tabela ao lado formatava com `America/Sao_Paulo` fixo.
 * Um operador fora do Brasil digitava 14h e lia outro horário na linha de
 * baixo. O comentário do editor defendia o fuso do navegador ("o operador é a
 * Zyma e o fuso certo é o dele") — o argumento cai no instante em que a tela ao
 * lado discorda, e discordava.
 */
export function paraCampoDataHora(instante: Date): string {
  return formatInTimeZone(instante, FUSO_DO_NEGOCIO, "yyyy-MM-dd'T'HH:mm");
}

/** A volta: a hora de parede digitada é lida como hora de São Paulo. */
export function deCampoDataHora(valor: string): Date | null {
  if (!valor) return null;
  const instante = fromZonedTime(valor, FUSO_DO_NEGOCIO);
  return Number.isNaN(instante.getTime()) ? null : instante;
}
