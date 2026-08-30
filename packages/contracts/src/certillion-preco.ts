/**
 * A TABELA DE PREÇO DA CERTILLION — a constante ÚNICA da proposta (feature 5.2
 * da SPEC-ICP-CERTILLION, caso positivo item 5; AC-5.2.5/AC-5.2.6).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * FONTE, E POR QUE ELA É A QUE É
 *
 * O conteúdo canônico é `contexto_do_fornecedor.preco` da
 * `docs/specs/SPEC-ICP-CERTILLION.json` (⚠️ `docs/notas-reuniao-certillion.md`
 * NÃO existe — o campo da SPEC é a fonte). Ao pé da letra:
 *
 *   "PAdES AD-RB: Flex 0-999 R$0,33 · Essencial 1.000-4.999 R$0,22 (franquia
 *    R$325) · Profissional 5.000-24.999 R$0,15 (franquia R$1.191,67) ·
 *    Empresarial 25.000-49.999 R$0,10 (franquia R$4.080,56). Inclui 200 KB de
 *    transmissão por assinatura (100 KB envio + 100 KB retorno); cada 1 MB
 *    extra equivale a 1 assinatura. Pós-pago, sem franquia mínima."
 *
 * Se a proposta mudar, muda AQUI e em lugar nenhum mais (caso alternativo da
 * 5.2: "e se a tabela de faixas mudar: é constante em um lugar só").
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ TUDO AQUI É INSUMO DE **ESTIMATIVA**, nunca de fatura
 *
 * A régua do admin proíbe número que parece exato e não é: quem exibir um custo
 * derivado destas funções o rotula como ESTIMATIVA, com a data da proposta ao
 * lado (AC-5.2.6). Três leituras desta constante são interpretação declarada:
 *
 *   1. **"Pós-pago, sem franquia mínima" venceu**: o custo estimado é
 *      `volume × preço unitário da faixa`, SEM somar a "franquia" da faixa. A
 *      proposta traz os dois textos e eles apontam para modelos diferentes; se
 *      a fatura real aplicar a franquia como piso mensal, a estimativa fica
 *      ABAIXO nos meses de pouco volume — e o conserto é UMA função aqui
 *      (`custoEstimadoCentavos`), não uma caça pela base.
 *   2. **KB/MB em base 1024** (200 KB = 204.800 bytes; 1 MB = 1.048.576). A
 *      proposta não diz a base; errar aqui desloca a borda do excedente em
 *      ~2,4%, sempre dentro do rótulo de estimativa.
 *   3. **Excedente por MB INICIADO** (`ceil`): na dúvida, a estimativa erra
 *      para CIMA — um teto de custo estimado abaixo da fatura real é o defeito
 *      que este painel existe para evitar.
 */

/**
 * A data que acompanha todo número de custo (AC-5.2.6).
 *
 * ⚠️ Mês, e não dia: a proposta chegou com as credenciais por e-mail em agosto
 * de 2026 (SPEC, `contexto_do_fornecedor.credenciais` — 20/08/2026 é a data do
 * e-mail das credenciais, não necessariamente a da proposta). Escrever um dia
 * exato que ninguém confirmou seria a classe de defeito que a régua do admin
 * proíbe — precisão inventada. Quando o contrato de produção fixar a data, ela
 * troca aqui.
 */
export const DATA_DA_PROPOSTA_CERTILLION = "proposta de agosto/2026";

/** Uma faixa da tabela PAdES AD-RB. Dinheiro em CENTAVOS — todos exatos. */
export interface FaixaDePrecoCertillion {
  nome: string;
  /** Primeiro volume mensal (assinaturas equivalentes) da faixa. */
  de: number;
  /** Último volume da faixa. `null` = topo da TABELA (a proposta não precifica além). */
  ate: number | null;
  /** Preço por assinatura, em centavos. */
  precoCentavos: number;
  /**
   * A "franquia" impressa na proposta, em centavos — exibida na tabela como
   * veio, NÃO somada à estimativa (interpretação 1 do cabeçalho).
   */
  franquiaCentavos: number | null;
}

export const FAIXAS_DE_PRECO_CERTILLION: readonly FaixaDePrecoCertillion[] = [
  { nome: "Flex", de: 0, ate: 999, precoCentavos: 33, franquiaCentavos: null },
  { nome: "Essencial", de: 1_000, ate: 4_999, precoCentavos: 22, franquiaCentavos: 32_500 },
  { nome: "Profissional", de: 5_000, ate: 24_999, precoCentavos: 15, franquiaCentavos: 119_167 },
  { nome: "Empresarial", de: 25_000, ate: 49_999, precoCentavos: 10, franquiaCentavos: 408_056 },
] as const;

/* ── A franquia de transmissão (caso positivo item 4) ─────────────────────── */

/** 200 KB inclusos por assinatura (100 KB envio + 100 KB retorno). */
export const TRANSFERENCIA_INCLUSA_POR_ASSINATURA_BYTES = 200 * 1024;

/** Cada 1 MB de excedente vira UMA assinatura na fatura. */
export const BYTES_POR_ASSINATURA_EXTRA = 1024 * 1024;

/**
 * Quantas assinaturas o EXCEDENTE de transferência acrescenta à fatura.
 *
 * `ceil` por MB iniciado (interpretação 3 do cabeçalho: estimativa erra para
 * cima, nunca para baixo). Entradas negativas não existem no mundo (contagens
 * e somas do banco); `Math.max(0, …)` é cinto de segurança, não caminho.
 */
export function assinaturasExtrasPorTransferencia(
  assinaturas: number,
  bytesTransferidos: number,
): number {
  const inclusos = Math.max(0, assinaturas) * TRANSFERENCIA_INCLUSA_POR_ASSINATURA_BYTES;
  const excedente = Math.max(0, bytesTransferidos - inclusos);
  return Math.ceil(excedente / BYTES_POR_ASSINATURA_EXTRA);
}

/**
 * O volume que a fatura enxerga: atos cobrados + excedente de transferência
 * convertido em assinaturas. É SOBRE ESTE número que faixa e custo se decidem —
 * a fatura da Certillion cobra o equivalente, não a contagem crua.
 */
export function assinaturasEquivalentes(
  assinaturas: number,
  bytesTransferidos: number,
): number {
  return Math.max(0, assinaturas) + assinaturasExtrasPorTransferencia(assinaturas, bytesTransferidos);
}

/* ── Faixa e custo ────────────────────────────────────────────────────────── */

/**
 * A faixa em que um volume mensal cai.
 *
 * ⚠️ Volume ACIMA do topo da tabela (49.999) fica na última faixa: a proposta
 * não precifica além, e a estimativa extrapola o preço dela — coberto pelo
 * rótulo de ESTIMATIVA (e a anos de distância do volume real: o hard cap da
 * credencial é 200/mês, D57).
 */
export function faixaDoVolume(volume: number): FaixaDePrecoCertillion {
  const v = Math.max(0, volume);
  for (const faixa of FAIXAS_DE_PRECO_CERTILLION) {
    if (faixa.ate === null || v <= faixa.ate) return faixa;
  }
  // Inalcançável enquanto a última faixa cobrir o resto — o `at(-1)!` explícito
  // deixa o TypeScript e o leitor de acordo sobre o fallback.
  return FAIXAS_DE_PRECO_CERTILLION[FAIXAS_DE_PRECO_CERTILLION.length - 1] as FaixaDePrecoCertillion;
}

/**
 * A PRÓXIMA faixa e quanto falta para alcançá-la (AC-5.2.5 — "a informação que
 * muda decisão comercial"). `null` quando o volume já está na última faixa da
 * tabela: não existe "próxima" para anunciar, e inventar uma seria a classe de
 * número que a régua do admin proíbe.
 */
export function proximaFaixa(
  volume: number,
): { faixa: FaixaDePrecoCertillion; faltam: number } | null {
  const atual = faixaDoVolume(volume);
  const indice = FAIXAS_DE_PRECO_CERTILLION.indexOf(atual);
  const proxima = FAIXAS_DE_PRECO_CERTILLION[indice + 1];
  if (!proxima) return null;
  return { faixa: proxima, faltam: proxima.de - Math.max(0, volume) };
}

/**
 * O custo ESTIMADO do mês, em centavos: volume equivalente × preço unitário da
 * faixa em que ele cai (interpretação 1 do cabeçalho — a "franquia" da proposta
 * NÃO entra na soma). Quem exibe rotula como estimativa, com
 * `DATA_DA_PROPOSTA_CERTILLION` ao lado (AC-5.2.6).
 */
export function custoEstimadoCentavos(volumeEquivalente: number): number {
  const v = Math.max(0, volumeEquivalente);
  return v * faixaDoVolume(v).precoCentavos;
}
