import { buscarNoConhecimento } from "@repo/core";
import { definirExecutor } from "../tipos";

/**
 * `buscar_ajuda` — a única ferramenta que não toca dado de clínica.
 *
 * ⚠️ O `href` vem do PACOTE, nunca do modelo (D123). É esta a razão de a busca
 * existir mesmo com o pacote inteiro já dentro do prompt: o modelo tem o texto,
 * mas o endereço precisa ser o que está escrito no pacote, senão vira 404 na
 * cara do usuário.
 *
 * ☠️ Lista VAZIA é resposta legítima e o handler não a maquia. Devolver a fatia
 * mais próxima com score baixo é como um assistente passa a inventar com
 * confiança.
 */
export const buscarAjuda = definirExecutor<{ pergunta: string }>(
  "buscar_ajuda",
  async (_ctx, { pergunta }) => ({
    ok: true,
    dados: buscarNoConhecimento(pergunta).map((achado) => ({
      titulo: achado.fatia.titulo,
      texto: achado.fatia.texto,
      href: achado.fatia.href,
    })),
  }),
);
