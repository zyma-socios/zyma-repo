/**
 * Nível do microfone a partir das amostras de `getByteTimeDomainData` (B13).
 *
 * O medidor da gravação lia zeros porque o AudioContext nascia `suspended`
 * (política de autoplay) e ninguém chamava `resume()`. Com o contexto ativo,
 * estas funções puras dizem SE está captando som — extraídas para cá porque é a
 * única lógica testável do conserto (o `resume()`/`close()` é I/O de Web Audio).
 */

/**
 * RMS normalizado (0..1) das amostras de tempo. `getByteTimeDomainData` centra o
 * silêncio em 128; a amplitude é o desvio em relação a esse centro.
 */
export function micLevelFromTimeDomain(data: Uint8Array): number {
  if (data.length === 0) return 0;
  let sum = 0;
  for (const v of data) {
    const d = (v - 128) / 128;
    sum += d * d;
  }
  return Math.sqrt(sum / data.length);
}

/** Piso pequeno para separar som real de ruído numérico do conversor. */
export const MIC_SILENCE_LEVEL = 0.01;

/** Há captação de áudio de verdade? */
export function isMicHearing(level: number): boolean {
  return level > MIC_SILENCE_LEVEL;
}
