/**
 * Os dois formatadores da tela de custos, num lugar só.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ ELES ESTAVAM DUPLICADOS EM `page.tsx` E EM `custo-dialog.tsx`
 *
 * E a duplicação não era inofensiva: o `nomeDoMes` carrega a lição do **B271**
 * no corpo (ver abaixo), e uma cópia que não a carregasse voltaria a imprimir
 * "Julho De 2026" sem ninguém notar — a tela já teria a versão certa a um
 * arquivo de distância, o que faz o erro parecer impossível justamente onde
 * ele é possível.
 *
 * Fica em `_components/` e não em `lib/`: é formatação DESTA tela. O irmão
 * `formatPeriodLabel` de `lib/period.ts` resolve outro problema (rótulo de
 * eixo e de seletor, sem maiúscula inicial) e os dois não devem ser fundidos
 * até que alguém precise do mesmo texto nos dois lugares.
 */

const BRL = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

/** Centavos → "R$ 0,85". */
export function money(centavos: number): string {
  return BRL.format(centavos / 100);
}

const MES = new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" });

/**
 * AAAA-MM → "julho de 2026". Devolve o próprio texto quando não parseia.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ MINÚSCULA, E O CAMINHO ATÉ AQUI TEM DUAS VOLTAS ERRADAS
 *
 * 1. A tela usava `capitalize` do Tailwind, que maiusculiza TODA palavra:
 *    "julho de 2026" virava **"Julho De 2026"**, com o "De" no meio. Medido
 *    pelo gate de design (**B271**) — português tem preposição no meio do nome
 *    do mês, e nenhuma classe de CSS sabe disso.
 *
 * 2. O conserto tirou o CSS e pôs a maiúscula AQUI, no formatador. Trocou dois
 *    "Julho **De** 2026" por oito "desde **O**utubro de 2026" (**B309**) — e
 *    ainda travou o errado num teste, que é a forma do B124.
 *
 * A régua que fecha as duas: **maiúscula é decisão de FRASE, não de dado.**
 * Este formatador não sabe onde vai ser colado, e nenhum dos oito chamadores
 * desta pasta começa frase — todos dizem "em …", "desde …", "correção de …".
 * Em português, mês no meio de frase é minúsculo.
 *
 * Se algum dia um chamador ABRIR frase com o mês, a maiúscula é dele: uma
 * linha no ponto de uso, onde a informação sobre a frase existe. Pôr aqui é
 * empurrar essa decisão para oito lugares que não a têm.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ ENTRADA PARCIAL: ELA CHEGA AQUI, E ANTES DERRUBAVA A TELA (B302)
 *
 * Esta função é chamada durante a RENDERIZAÇÃO do diálogo, com o valor cru do
 * campo de mês. Dois caminhos reais levam lixo até ela:
 *
 *   1. em Chrome, o `<input type="month">` pode ser ESVAZIADO — `""` chegava e
 *      `MES.format(new Date(NaN))` lançava `RangeError`, derrubando o diálogo
 *      com o formulário preenchido dentro;
 *   2. em Firefox e Safari iOS o widget não existe e o campo degrada para TEXTO
 *      LIVRE (B278b) — `"2026-"` virava **"Dezembro de 2025"** e `"0000-01"`
 *      virava **"Janeiro de 1900"**, os dois em silêncio.
 *
 * O segundo é o pior: não quebra, MENTE. A tela que existe para dizer "quais
 * meses fechados mudam de valor" passava a nomear um mês que não está em jogo.
 *
 * A saída é a do irmão `formatPeriodLabel` (`lib/period.ts`), que já fazia isto
 * há dois sprints: **texto que não parseia volta como veio.** Não inventa mês,
 * não lança, e o que aparece na tela é reconhecidamente incompleto — que é a
 * informação certa para quem está no meio da digitação.
 *
 * ⚠️ Isto NÃO é validação. O dado continua guardado pelo `SalvarCustoSchema` na
 * borda e pela action; o que esta função protege é a EXIBIÇÃO, que é a
 * obrigação que a D70 criou.
 */
export function nomeDoMes(periodo: string): string {
  const [ano, mes] = periodo.split("-").map((n) => Number.parseInt(n, 10));
  /*
   * `Number.isInteger` em vez de truthiness: `Number("")` é 0, e `0` é falsy —
   * mas `"0000-01"` tem ano 0 e precisa cair fora por ser ano inválido, não por
   * acidente de coerção. O piso de 1000 é o mesmo do `PeriodoSchema` em
   * espírito (a régua do B174: "ano que a linguagem não reescreve"), aplicado
   * aqui só para a EXIBIÇÃO não remapear dois dígitos.
   */
  if (!Number.isInteger(ano) || !Number.isInteger(mes)) return periodo;
  if (ano! < 1000 || mes! < 1 || mes! > 12) return periodo;

  /* Como o `Intl` devolve: minúsculo, com a preposição no meio. Sem retoque. */
  return MES.format(new Date(Date.UTC(ano!, mes! - 1, 1)));
}
