import "server-only";
import { WRITE_TOOLS } from "@repo/contracts";
import { proporEscrita } from "../propostas";
import { definirExecutor, type ExecutorRegistrado } from "../tipos";

/**
 * AS SETE FERRAMENTAS DE ESCRITA (Sprint 5, feature 5.2 — D104/D105).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ TODAS FAZEM A MESMA COISA, E ISSO É A FEATURE
 *
 * Nenhuma delas executa. Cada uma valida o argumento (pelo `definirExecutor`,
 * que já roda o `can()` e o Zod do catálogo), grava uma `AssistantProposal` e
 * devolve id + resumo. A diferença entre agendar uma consulta e lançar um
 * recebimento aparece só no TEXTO do resumo e, depois do clique, no invólucro
 * de produção — que vive noutra pilha e o laço não alcança.
 *
 * ⚠️ A lista é DERIVADA de `WRITE_TOOLS`, não digitada. Sete `definirExecutor`
 * escritos à mão são sete oportunidades de esquecer um — e o esquecido não
 * apareceria como erro: a ferramenta simplesmente não existiria para o modelo, e
 * ele responderia que não sabe fazer aquilo. Falha silenciosa em superfície de
 * produto é o que esta forma impede.
 *
 * ⛔ Este arquivo NÃO fala com o banco (invariante 2): quem abre a transação de
 * tenant é a camada de serviço (`../propostas.ts`), exatamente como nas leituras
 * (D101/D131). ⚠️ A trava que cobra isso lê o TEXTO do arquivo — inclusive
 * comentário —, então nem citar o nome da função aqui dá certo. Ver o cabeçalho
 * de `escrita-estatica.test.ts`.
 */
export const EXECUTORES_DE_PROPOSTA: readonly ExecutorRegistrado[] = WRITE_TOOLS.map(
  (nome) =>
    definirExecutor<Record<string, unknown>>(nome, (ctx, argumentos) =>
      proporEscrita(ctx, nome, argumentos),
    ),
);
