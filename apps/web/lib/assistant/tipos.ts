import { log } from "@/lib/observability";
import {
  PUBLIC_TOOL_RESOURCE,
  can,
  findAssistantTool,
  type Resource,
  type ToolDefinition,
} from "@repo/contracts";

/**
 * O contrato dos executores de ferramenta e o gate duplo da D102.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ POR QUE O `can()` MORA NA FÁBRICA, E NÃO DENTRO DE CADA EXECUTOR
 *
 * A D102 exige DUAS checagens com papéis diferentes: o catálogo é FILTRADO
 * antes de virar payload (economia e UX: a secretária não paga token por uma
 * ferramenta que não pode usar, e modelo que não vê a ferramenta não a
 * alucina), e o executor CHECA de novo ao rodar (segurança: o payload do modelo
 * é dado, não autoridade).
 *
 * A segunda checagem é a que se esquece. Dez executores, dez oportunidades de
 * escrever o `if` errado ou de não escrevê-lo. Aqui ela é estrutural: não
 * existe caminho para registrar um executor sem passar por `definirExecutor`, e
 * o `can()` acontece ANTES de o handler ser chamado. Um executor novo nasce com
 * o gate, mesmo que quem o escreveu nunca tenha lido a D102.
 *
 * ⚠️ A checagem NÃO consulta a lista que foi enviada ao modelo. Ela refaz o
 * `can()` com o papel da sessão — se um dia a filtragem tiver um bug, ou se o
 * histórico da conversa carregar uma chamada de quando o papel do usuário era
 * outro, o executor recusa sozinho.
 */

/** Quem está perguntando. Vem da sessão já validada, nunca do payload. */
export interface ContextoDaFerramenta {
  readonly tenantId: string;
  readonly userId: string;
  /** `member.role` cru (CSV, ex. "ADMIN,MEDICO") — a entrada do `can()`. */
  readonly memberRole: string;
  /**
   * A conversa em que a ferramenta está sendo chamada (Sprint 5). Vem do
   * SERVIDOR, junto do resto do contexto.
   *
   * ☠️ Ele NÃO é argumento de ferramenta, e a diferença é de segurança: um
   * `threadId` vindo do payload do modelo faria a proposta nascer dentro da
   * conversa de outra pessoa — e o cartão apareceria para quem nunca pediu nada.
   * Argumento é dado; contexto é autoridade.
   */
  readonly threadId: string;
}

/**
 * Por que a ferramenta não devolveu dado.
 *
 * ⚠️ `forbidden` e `not_found` NÃO são intercambiáveis, e a diferença é de
 * segurança: responder "sem permissão" para um id de outro tenant CONFIRMA que
 * o registro existe. Quando o papel não alcança o recurso, é `forbidden`;
 * quando o registro não aparece sob o RLS de quem perguntou, é `not_found`,
 * exatamente como se ele não existisse.
 */
export type MotivoDeRecusa = "forbidden" | "not_found" | "invalid_args" | "failed";

export type ResultadoDeFerramenta =
  | { readonly ok: true; readonly dados: unknown }
  | { readonly ok: false; readonly reason: MotivoDeRecusa; readonly mensagem?: string };

export interface ExecutorRegistrado {
  readonly definicao: ToolDefinition;
  executar(
    ctx: ContextoDaFerramenta,
    argumentos: unknown,
  ): Promise<ResultadoDeFerramenta>;
}

/** O papel alcança esta ferramenta? Ferramenta pública alcança todo mundo. */
export function papelAlcanca(memberRole: string, definicao: ToolDefinition): boolean {
  if (definicao.resource === PUBLIC_TOOL_RESOURCE) return true;
  // O par vem do catálogo, que o compilador já validou contra a matriz.
  return can(memberRole, definicao.resource as Resource, definicao.action as never);
}

/**
 * Declara um executor com validação de argumento e `can()` já embutidos.
 *
 * A definição sai do CATÁLOGO pelo nome: `resource`, `action` e o schema de
 * entrada não se redigitam aqui. Redigitá-los abriria a porta para uma
 * ferramenta cujo gate aponta para um par diferente do que o catálogo declara,
 * que é um furo impossível de ver lendo qualquer um dos dois arquivos sozinho.
 */
export function definirExecutor<T>(
  nome: string,
  handler: (ctx: ContextoDaFerramenta, argumentos: T) => Promise<ResultadoDeFerramenta>,
): ExecutorRegistrado {
  const definicao = findAssistantTool(nome);
  if (!definicao) {
    // Erro de programação, não de runtime do usuário: o nome não está no catálogo.
    throw new Error(`ferramenta "${nome}" não existe no catálogo de @repo/contracts`);
  }

  return {
    definicao,
    async executar(ctx, argumentos) {
      /* 1. O GATE (D102). Antes da validação de argumento de propósito: quem
         não alcança a ferramenta não merece nem a mensagem de erro de schema,
         que já conta o formato do que existe do outro lado. */
      if (!papelAlcanca(ctx.memberRole, definicao)) {
        return { ok: false, reason: "forbidden" };
      }

      /* 2. REVALIDAÇÃO DO ARGUMENTO. O modelo devolve JSON livre; o mesmo
         schema que virou JSON Schema no payload confere a volta. */
      const conferido = definicao.input.safeParse(argumentos);
      if (!conferido.success) {
        return { ok: false, reason: "invalid_args", mensagem: "argumentos inválidos" };
      }

      /*
       * 3. CONTENÇÃO DE FALHA.
       *
       * ☠️ Achado do gate `testar-sistema:falhas` deste sprint: sem isto, um
       * banco fora do ar faz a exceção ATRAVESSAR o executor e derrubar a
       * conversa inteira. Uma ferramenta que falha é um resultado ruim, não o
       * fim do diálogo: o laço recebe `failed`, o modelo diz que não conseguiu
       * (a fatia de recusa tem a frase, na voz) e a pessoa pode perguntar outra
       * coisa.
       *
       * ⚠️ O erro NÃO é engolido: ele vai para o log com o nome da ferramenta.
       * E não viaja para o modelo — mensagem de erro de banco carrega nome de
       * coluna, e às vezes o valor que falhou.
       */
      try {
        return await handler(ctx, conferido.data as T);
      } catch (erro) {
        /* ⚠️ `log.assistant`, não `console.error`: o logger do projeto raspa PHI
           antes de mandar para o Sentry, e erro de banco pode ecoar o valor que
           falhou (nome de paciente, telefone). Só o NOME da ferramenta entra em
           campo estruturado — nunca o argumento, que veio da conversa. */
        log.assistant.error("ferramenta do assistente falhou", erro, { ferramenta: nome });
        return { ok: false, reason: "failed" };
      }
    },
  };
}
