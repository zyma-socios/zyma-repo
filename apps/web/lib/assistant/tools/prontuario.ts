import { lerPendenciasDeRevisao } from "../data";
import { definirExecutor } from "../tipos";

/**
 * `pendencias_de_revisao` — CONTAGEM e datas dos rascunhos esperando revisão.
 *
 * ⛔ Contagem e data. Nunca o texto: o `state` de um rascunho é metadado, o
 * `structured` dele é conteúdo clínico (D103, invariante 3).
 */
export const pendenciasDeRevisao = definirExecutor<Record<string, never>>(
  "pendencias_de_revisao",
  async (ctx) => ({ ok: true, dados: await lerPendenciasDeRevisao(ctx) }),
);
