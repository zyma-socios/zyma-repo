import { lerMeusChamados } from "../data";
import { definirExecutor } from "../tipos";

/**
 * `meus_chamados` — os chamados que a PRÓPRIA pessoa abriu.
 *
 * ⚠️ O recorte é `openedByUserId = ctx.userId`, como manda o `support:read_own`.
 * Quem administra vê os da clínica inteira NA TELA, e isso é de propósito: a
 * ferramenta serve a pergunta "como está o meu chamado", não a fila da gestão.
 */
export const meusChamados = definirExecutor<{ apenasAbertos: boolean | null }>(
  "meus_chamados",
  async (ctx, argumentos) => ({
    ok: true,
    dados: await lerMeusChamados(ctx, argumentos),
  }),
);
