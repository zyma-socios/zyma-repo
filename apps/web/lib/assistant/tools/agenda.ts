import { lerResumoDaAgenda } from "../data";
import { definirExecutor } from "../tipos";

/** `resumo_da_agenda` — consultas de um intervalo, com status e profissional. */
export const resumoDaAgenda = definirExecutor<{
  de: string;
  ate: string;
  profissionalId: string | null;
}>("resumo_da_agenda", async (ctx, argumentos) => ({
  ok: true,
  dados: await lerResumoDaAgenda(ctx, argumentos),
}));
