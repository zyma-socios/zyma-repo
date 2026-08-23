/**
 * O intervalo escolhido na tela é um MÊS INTEIRO? (Sprint 6)
 *
 * ☠️ EXISTE PARA IMPEDIR UMA DISCORDÂNCIA SILENCIOSA ENTRE A TELA E A RESPOSTA.
 *
 * O filtro do financeiro é um intervalo livre (`de`/`ate`); a superfície
 * `financeiro.resumo` fala em mês (`YYYY-MM`). O atalho tentador é
 * `deISO.slice(0, 7)`, e ele mente sempre que o intervalo atravessa a virada:
 * um filtro de 15/07 a 15/08 viraria "julho", a assistente explicaria julho
 * inteiro, e o cartão ao lado mostraria outro número. Ninguém veria erro
 * nenhum, porque as duas frases são verdadeiras separadamente.
 *
 * Devolve o mês quando as duas pontas caem no MESMO mês e cobrem-no de ponta a
 * ponta; `null` em qualquer outro caso, e `null` apaga o botão.
 *
 * ⚠️ COMPARAÇÃO POR TEXTO, SEM `Date`. As pontas já chegam como data civil da
 * clínica (`toZonedParts(...).date`, por causa da B9), e construir um `Date` a
 * partir delas para "conferir direito" reintroduziria o fuso justamente aqui,
 * que é o defeito que a data civil existe para evitar. Dia final do mês vem de
 * tabela, com bissexto explícito.
 */
const DIAS_NO_MES = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31] as const;

function bissexto(ano: number): boolean {
  return (ano % 4 === 0 && ano % 100 !== 0) || ano % 400 === 0;
}

/** Último dia do mês, `1`–`31`. `mes` é 1-based. */
export function ultimoDiaDoMes(ano: number, mes: number): number {
  if (mes === 2 && bissexto(ano)) return 29;
  return DIAS_NO_MES[mes - 1] ?? 31;
}

const DATA_CIVIL = /^(\d{4})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

export function mesInteiro(deISO: string, ateISO: string): string | null {
  const de = DATA_CIVIL.exec(deISO);
  const ate = DATA_CIVIL.exec(ateISO);
  if (!de || !ate) return null;

  const [, anoDe, mesDe, diaDe] = de;
  const [, anoAte, mesAte, diaAte] = ate;
  if (anoDe !== anoAte || mesDe !== mesAte) return null;
  if (diaDe !== "01") return null;

  const fim = ultimoDiaDoMes(Number(anoDe), Number(mesDe));
  if (Number(diaAte) !== fim) return null;

  return `${anoDe}-${mesDe}`;
}

const NOMES = [
  "janeiro",
  "fevereiro",
  "março",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
] as const;

/**
 * `"2026-08"` vira `"agosto"`.
 *
 * ⚠️ SEM O ANO DE PROPÓSITO, e só porque quem chama é o rótulo de um botão
 * dentro da tela daquele período: "Pedir ajuda com a receita de agosto de 2026"
 * é ruído num `aria-label`. Quem precisar do ano que o componha.
 */
export function nomeDoMes(periodo: string): string {
  const mes = Number(periodo.slice(5, 7));
  return NOMES[mes - 1] ?? periodo;
}
