import { buscarPacientes, lerFichaDoPaciente } from "../data";
import { definirExecutor } from "../tipos";

/** `buscar_paciente` — acha por nome, telefone ou documento. */
export const buscarPaciente = definirExecutor<{
  termo: string;
  incluirArquivados: boolean | null;
}>("buscar_paciente", async (ctx, argumentos) => ({
  ok: true,
  dados: await buscarPacientes(ctx, argumentos),
}));

/**
 * `ficha_do_paciente` — panorama de UM paciente, sem conteúdo clínico.
 *
 * ☠️ Paciente de OUTRO tenant devolve `not_found`, não `forbidden` (AC-3.2.7).
 * O RLS já não o entrega; a tradução para "não encontrei" é o que impede a
 * resposta de CONFIRMAR que o registro existe em algum lugar.
 */
export const fichaDoPaciente = definirExecutor<{ pacienteId: string }>(
  "ficha_do_paciente",
  async (ctx, argumentos) => {
    const ficha = await lerFichaDoPaciente(ctx, argumentos);
    if (!ficha) return { ok: false, reason: "not_found" };
    return { ok: true, dados: ficha };
  },
);
