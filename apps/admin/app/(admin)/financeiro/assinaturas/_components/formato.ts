/**
 * Os formatadores da página de consumo de assinaturas, num lugar só.
 *
 * Mora em `_components/` e não em `lib/`, pela régua dos irmãos
 * (`financeiro/ia/_components/formato.ts`, `financeiro/custos/...`): é
 * formatação DESTA tela. Dinheiro aqui é CENTAVOS (a tabela da Certillion é
 * exata em centavos) — não fundir com o formatador de micros da aba de IA é
 * justamente o que impede a confusão de unidade que aquele arquivo documenta.
 */

const NUM = new Intl.NumberFormat("pt-BR");
const UMA_CASA = new Intl.NumberFormat("pt-BR", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

/** Contagem com separador de milhar — "1.204". */
export function numero(n: number): string {
  return NUM.format(n);
}

/**
 * Bytes → texto humano em base 1024 — a MESMA base da franquia da proposta
 * (`TRANSFERENCIA_INCLUSA_POR_ASSINATURA_BYTES`), para o número exibido e o
 * número que decide o excedente não divergirem por arredondamento de base.
 *
 * KB abaixo de 1 MB, MB com uma casa acima — a franquia é falada em KB e o
 * excedente em MB, então a tela fala as duas línguas onde cada uma vale.
 */
export function transferencia(bytes: number): string {
  if (bytes < 1024) return `${NUM.format(bytes)} B`;
  if (bytes < 1024 * 1024) return `${NUM.format(Math.round(bytes / 1024))} KB`;
  return `${UMA_CASA.format(bytes / (1024 * 1024))} MB`;
}
