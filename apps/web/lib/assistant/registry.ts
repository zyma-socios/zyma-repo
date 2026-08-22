import "server-only";
import type { ToolDefinition } from "@repo/contracts";
import { buscarAjuda } from "./tools/ajuda";
import { resumoDaAgenda } from "./tools/agenda";
import { buscarPaciente, fichaDoPaciente } from "./tools/pacientes";
import { contasAVencer, meuResumoFinanceiro, resumoFinanceiro } from "./tools/financeiro";
import { meusChamados } from "./tools/suporte";
import { estadoDoPlano } from "./tools/plano";
import { pendenciasDeRevisao } from "./tools/prontuario";
import { EXECUTORES_DE_PROPOSTA } from "./tools/escrita";
import {
  papelAlcanca,
  type ContextoDaFerramenta,
  type ExecutorRegistrado,
  type ResultadoDeFerramenta,
} from "./tipos";

/**
 * O registry: junta o catálogo aos executores e FILTRA por papel (D102).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * AS DUAS METADES DA D102, E O QUE CADA UMA FAZ
 *
 * `buildRegistry` é a metade de UX e economia: devolve só o que aquele papel
 * alcança, para a secretária não pagar token pela descrição de uma ferramenta
 * que ela não pode usar e para o modelo não alucinar o que não viu.
 *
 * `executarFerramenta` é a metade de SEGURANÇA, e ela não consulta esta lista:
 * o `can()` roda de novo dentro do executor (ver `definirExecutor`). Filtrar o
 * catálogo não basta, porque o payload do modelo é dado, não autoridade.
 *
 * ⛔ ESTOQUE FICA INTEIRO DE FORA (D118), nem leitura. A razão não é pudor com
 * o dado: `PERMISSION_RESOURCES` não tem entrada para `estoque`, então uma
 * ferramenta de estoque entraria no catálogo com o rótulo `__publica` — que
 * existe para UMA ferramenta só, a `buscar_ajuda`, que não toca dado nenhum.
 * Abrir a exceção esvazia o rótulo e a trava que ele carrega.
 */

/**
 * Os dez executores de LEITURA e as sete PROPOSTAS de escrita, na ordem do
 * catálogo.
 *
 * ☠️ **As sete de escrita estão aqui, e mesmo assim o laço não escreve** — a
 * leitura desta lista que confunde as duas coisas é a mais perigosa do sprint 5.
 * O que está registrado é o executor que grava uma `AssistantProposal` e devolve
 * id + resumo (D104). O invólucro que chama a action de produção vive em
 * `executores.ts`, noutra pilha, e o único importador dele é a action de
 * confirmação. Ver `escrita-estatica.test.ts`, que reprova qualquer módulo deste
 * caminho que cite `executores`.
 */
const EXECUTORES: readonly ExecutorRegistrado[] = [
  buscarAjuda,
  resumoDaAgenda,
  buscarPaciente,
  fichaDoPaciente,
  resumoFinanceiro,
  meuResumoFinanceiro,
  contasAVencer,
  meusChamados,
  estadoDoPlano,
  pendenciasDeRevisao,
  ...EXECUTORES_DE_PROPOSTA,
];

/** Índice por nome. Montado uma vez: a lista é constante. */
const POR_NOME = new Map(EXECUTORES.map((e) => [e.definicao.name, e]));

/** Todos os executores registrados, sem filtro. Para teste e para inventário. */
export const TODOS_OS_EXECUTORES = EXECUTORES;

/**
 * O catálogo que vai ao modelo, filtrado pelo papel de quem pergunta.
 *
 * @param memberRole o `member.role` CRU (CSV, ex. "ADMIN,MEDICO").
 */
export function buildRegistry(memberRole: string): ToolDefinition[] {
  return EXECUTORES.filter((e) => papelAlcanca(memberRole, e.definicao)).map(
    (e) => e.definicao,
  );
}

/**
 * Roda uma ferramenta pelo nome.
 *
 * ⚠️ Ferramenta desconhecida é `not_found`, não exceção: o modelo inventar um
 * nome é comportamento esperado dele, e o laço precisa poder devolver isso como
 * resultado de ferramenta para a conversa seguir.
 */
export async function executarFerramenta(
  ctx: ContextoDaFerramenta,
  nome: string,
  argumentos: unknown,
): Promise<ResultadoDeFerramenta> {
  const executor = POR_NOME.get(nome);
  if (!executor) {
    return { ok: false, reason: "not_found", mensagem: `ferramenta desconhecida: ${nome}` };
  }
  return executor.executar(ctx, argumentos);
}
