import { lerEstadoDoPlano } from "../data";
import { definirExecutor } from "../tipos";

/** `estado_do_plano` — assentos e franquias consumidas no mês. */
export const estadoDoPlano = definirExecutor<Record<string, never>>(
  "estado_do_plano",
  async (ctx) => ({ ok: true, dados: await lerEstadoDoPlano(ctx) }),
);
