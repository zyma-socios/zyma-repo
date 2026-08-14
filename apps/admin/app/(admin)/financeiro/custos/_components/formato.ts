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
 * AAAA-MM → "Julho de 2026".
 *
 * ⚠️ A MAIÚSCULA É AQUI, E NÃO NO CSS.
 *
 * `capitalize` do Tailwind maiusculiza TODA palavra: "julho de 2026" virava
 * **"Julho De 2026"**, com o "De" no meio. Medido pelo gate de design, não
 * deduzido (B271). Português tem preposição no meio do nome do mês, e nenhuma
 * classe de CSS sabe disso — quem sabe é quem escreve a string.
 */
export function nomeDoMes(periodo: string): string {
  const [ano, mes] = periodo.split("-").map(Number) as [number, number];
  const texto = MES.format(new Date(Date.UTC(ano, mes - 1, 1)));
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}
