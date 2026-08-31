/**
 * Os formatadores da aba de IA, num lugar só.
 *
 * Mora em `_components/` e não em `lib/`, pela mesma régua do irmão
 * `financeiro/custos/_components/formato.ts`: é formatação DESTA tela. Os dois
 * não devem ser fundidos até alguém precisar do mesmo texto nos dois lugares —
 * e hoje não precisa, porque aquele formata CENTAVOS e este formata MICROS, que
 * é justamente a diferença que este arquivo existe para não deixar escapar.
 */

const BRL = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const NUM = new Intl.NumberFormat("pt-BR");

/**
 * O menor valor que a moeda consegue MOSTRAR. Abaixo disto, formatar em reais
 * imprime "R$ 0,00".
 */
const MEIO_CENTAVO_EM_MICROS = 5_000;

/**
 * Micros de real → texto de moeda.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ "R$ 0,00" É RESERVADO PARA GASTO ZERO. GASTO PEQUENO DIZ QUE É PEQUENO.
 *
 * Este é o mesmo problema do B244 e do `api-cost-block.tsx` numa terceira face,
 * e ele NÃO é hipotético: o gasto de IA medido no banco de dev em 21/08/2026 era
 * de **1.994 micros** — R$ 0,001994. Formatado em reais, isso imprime
 * exatamente `R$ 0,00`, que é o mesmo texto de um mês sem chamada nenhuma.
 *
 * A tela toda foi construída para separar "não gastou" de "não sei quanto
 * gastou"; deixar o formatador fundir "não gastou" com "gastou pouco" reabriria
 * a mesma classe pela porta de trás, e por arredondamento — que é onde ninguém
 * procura.
 *
 * ⚠️ O corte é MEIO centavo, e não um centavo, porque é aí que o `Intl` começa a
 * arredondar para baixo até zero. Acima disso ele imprime `R$ 0,01`, que é
 * verdade suficiente.
 *
 * ⛔ NÃO "conserte" isto aumentando as casas decimais. Um painel de dinheiro com
 * quatro casas é ilegível e convida a comparar frações de centavo entre linhas
 * que ninguém vai agir sobre — a informação que falta aqui é "é pequeno", não
 * "é 0,001994".
 */
export function reaisDeMicros(micros: number): string {
  if (micros === 0) return BRL.format(0);
  if (micros > 0 && micros < MEIO_CENTAVO_EM_MICROS) return `menos de ${BRL.format(0.01)}`;
  return BRL.format(micros / 1_000_000);
}

/** Contagem com separador de milhar — "1.204.331". */
export function numero(n: number): string {
  return NUM.format(n);
}

/**
 * O rótulo humano de cada `kind`.
 *
 * ⚠️ O vocabulário é o do `UsageCounter` (`AI_USAGE_KINDS`), e a tradução mora
 * aqui em vez de no contrato de propósito: o contrato é a chave que o banco
 * grava, e ela não pode mudar porque alguém quis outro nome na tela.
 *
 * ⚠️ Um `kind` que não esteja neste mapa aparece CRU, e não some. A tabela é
 * lida do banco: um vocabulário novo que ninguém traduziu aqui precisa aparecer
 * feio, não desaparecer — sumir levaria junto o custo dele do total visível.
 */
const ROTULO_DO_KIND: Record<string, string> = {
  scribe: "Consulta com IA",
  ai_import: "Importação de prontuário",
  assistant: "Assistente",
  whatsapp_intent: "WhatsApp",
};

export function rotuloDoKind(kind: string): string {
  return ROTULO_DO_KIND[kind] ?? kind;
}

/**
 * Fração → percentual com uma casa: `0.746` vira `"74,6%"`.
 *
 * Uma casa e não zero: 74,6% e 75,0% precisam continuar distinguíveis na tela,
 * porque é essa a comparação que o alerta da D130 faz — e um painel que
 * arredondasse os dois para "75%" faria o operador achar que o e-mail já devia
 * ter saído.
 */
export function percentual(fracao: number): string {
  return `${(fracao * 100).toLocaleString("pt-BR", {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  })}%`;
}
