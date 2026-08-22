import "server-only";
import { z } from "zod";
import { can, type ActionOf, type Resource } from "@repo/contracts";
import {
  lerEstadoDoPlano,
  lerFichaDoPaciente,
  lerPendenciasDeRevisao,
  lerResumoDaAgenda,
  lerResumoFinanceiro,
} from "./data";
import type { ContextoDaFerramenta } from "./tipos";

/**
 * O envelope de tela precisa de QUEM pergunta, não de ONDE a conversa está.
 *
 * ⚠️ Sem o `threadId` de propósito (Sprint 5): a superfície é resolvida uma vez
 * por turno, antes e independentemente da conversa, e exigir a thread aqui faria
 * o tipo mentir sobre a dependência.
 */
type ContextoDaSuperficie = Omit<ContextoDaFerramenta, "threadId">;

/**
 * O registro FECHADO de superfícies de contexto (D108).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * O QUE O BOTÃO "PEDIR AJUDA COM ISTO" MANDA, E O QUE ELE NÃO MANDA
 *
 * Manda `{ id, params }`. Só. O cliente NUNCA manda os números da tela.
 *
 * ☠️ MANDAR OS DADOS DO CLIENTE PARECE MAIS SIMPLES E É UMA PORTA DE
 * FALSIFICAÇÃO: o payload viria do navegador, o servidor o repassaria ao modelo
 * como verdade, e um usuário poderia fazer o assistente "confirmar" um
 * faturamento que não existe. Pior: poderia injetar texto no lugar de número e
 * usar o assistente como veículo de prompt injection contra ele mesmo.
 *
 * Rebuscar no servidor custa uma query que a página já sabe fazer e mata as
 * duas coisas. E mata uma terceira: o RBAC. Quem clica em "explicar" num
 * gráfico que viu por engano continua barrado, porque o resolvedor passa pelo
 * mesmo `can()` da ferramenta. A superfície é uma porta A MENOS, não uma
 * exceção.
 *
 * ⚠️ REGISTRO FECHADO: `id` desconhecido é 400, nunca contexto vazio. Falhar
 * aberto aqui faria o modelo responder sobre NADA com a confiança de quem tem
 * dado na frente — e, pior, um `id` inventado viraria um jeito de descobrir
 * quais superfícies existem pela diferença entre as respostas.
 *
 * ⛔ Raspar o DOM está proibido POR CONSTRUÇÃO: não há caminho no código em que
 * o texto da tela vire prompt.
 */

/** O que o resolvedor devolve, já pronto para entrar no envelope. */
export type ResultadoDeContexto =
  | { readonly ok: true; readonly texto: string }
  | { readonly ok: false; readonly status: 400 | 403; readonly motivo: string };

interface Superficie<R extends Resource, T> {
  readonly params: z.ZodType<T>;
  readonly resource: R;
  readonly action: ActionOf<R>;
  resolver(ctx: ContextoDaSuperficie, params: T): Promise<string>;
}

/**
 * Declara uma superfície com o par `{resource, action}` checado em COMPILAÇÃO.
 *
 * Mesmo desenho do `defineTool` do catálogo: `R` sai de `resource` e `action` é
 * conferida contra `ActionOf<R>`, então um par inválido não compila.
 */
function definirSuperficie<R extends Resource, T>(s: Superficie<R, T>): Superficie<R, T> {
  return s;
}

/**
 * ⚠️ TODO SCHEMA DE `params` É `.strict()`.
 *
 * É ele que cumpre o AC-3.3.3: campo extra que o cliente mandar não viaja para
 * dentro do resolvedor. Sem `.strict()` o Zod IGNORA o desconhecido em silêncio,
 * e "ignorado" e "descartado" só parecem a mesma coisa até alguém ler o objeto
 * cru em vez do validado.
 */
const SUPERFICIES: Record<string, Superficie<Resource, never>> = Object.assign(Object.create(null), {
  "financeiro.resumo": definirSuperficie({
    /* Mesmo aperto do catálogo: `\d{2}` aceita mês 13, e mês 13 rola para
       janeiro do ano seguinte em vez de dar erro. Ver o MesSchema em
       `@repo/contracts/assistant-tools`. */
    params: z.object({ periodo: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/) }).strict(),
    resource: "financeiro",
    action: "read_all",
    async resolver(ctx, { periodo }) {
      const r = await lerResumoFinanceiro(ctx, { periodo });
      return [
        `Resumo financeiro de ${periodo}:`,
        `receita ${reais(r.receitaCents)}, despesa ${reais(r.despesaCents)}, saldo ${reais(r.saldoCents)}.`,
        `Tela: ${r.href}`,
      ].join(" ");
    },
  }),

  "agenda.dia": definirSuperficie({
    params: z.object({ data: z.iso.date() }).strict(),
    resource: "appointment",
    action: "read",
    async resolver(ctx, { data }) {
      const consultas = await lerResumoDaAgenda(ctx, {
        de: data,
        ate: data,
        profissionalId: null,
      });
      return `Agenda de ${data}: ${consultas.length} encontro(s). Tela: /agenda`;
    },
  }),

  "paciente.ficha": definirSuperficie({
    params: z.object({ pacienteId: z.string().min(1) }).strict(),
    resource: "prontuario",
    action: "read_metadata",
    async resolver(ctx, { pacienteId }) {
      const ficha = await lerFichaDoPaciente(ctx, { pacienteId });
      // Some sob o RLS = não existe. Nada de dizer que existe e está trancado.
      if (!ficha) return "A ficha pedida não foi encontrada nesta clínica.";
      return [
        `Ficha de ${ficha.nome}:`,
        `${ficha.totalDeEncontros} encontro(s), ${ficha.prontuariosAprovados} prontuário(s) aprovado(s).`,
        `Tela: ${ficha.href}`,
      ].join(" ");
    },
  }),

  "plano.estado": definirSuperficie({
    params: z.object({}).strict(),
    resource: "billing",
    action: "manage",
    async resolver(ctx) {
      const p = await lerEstadoDoPlano(ctx);
      return [
        `Plano: ${p.assentosUsados} de ${p.assentosContratados ?? "ilimitados"} assento(s) em uso.`,
        `Consultas com IA no mês: ${p.consultasComIa.usadas} de ${p.consultasComIa.limite ?? "ilimitadas"}.`,
        `Tela: ${p.href}`,
      ].join(" ");
    },
  }),

  "encontros.pendencias": definirSuperficie({
    params: z.object({}).strict(),
    resource: "prontuario",
    action: "read_metadata",
    async resolver(ctx) {
      const p = await lerPendenciasDeRevisao(ctx);
      return `${p.total} rascunho(s) esperando revisão. Tela: ${p.href}`;
    },
  }),
});

export type SuperficieId = string;

/** Os ids registrados. Existe para teste e para a UI não inventar id. */
export const IDS_DE_SUPERFICIE: SuperficieId[] = Object.keys(SUPERFICIES);

function reais(cents: number): string {
  return `R$ ${(cents / 100).toFixed(2).replace(".", ",")}`;
}

/**
 * O schema do que o CLIENTE pode mandar. Dois campos, e nada mais.
 *
 * ⚠️ `params` entra aqui como objeto genérico e é revalidado pelo schema
 * ESTRITO da superfície logo depois. A validação em dois tempos é de propósito:
 * este schema não sabe qual superfície virá, e um `passthrough` aqui seria
 * inofensivo só até alguém ler `pedido.params` antes da segunda validação.
 */
export const PedidoDeContextoSchema = z
  .object({
    id: z.string().min(1),
    params: z.record(z.string(), z.unknown()).default({}),
  })
  .strict();

export type PedidoDeContexto = z.infer<typeof PedidoDeContextoSchema>;

/**
 * Resolve o contexto da tela, no servidor, sob o RBAC de quem perguntou.
 *
 * ⚠️ A ORDEM DAS RECUSAS IMPORTA: id desconhecido (400) vem ANTES do `can()`
 * (403). Inverter faria o 403 de uma superfície inexistente contar que ela
 * existe para alguém — a mesma classe de vazamento do "sem permissão" no lugar
 * de "não encontrei".
 */
export async function resolverContexto(
  ctx: ContextoDaSuperficie,
  pedido: PedidoDeContexto,
): Promise<ResultadoDeContexto> {
  /*
   * ☠️ `Object.create(null)` E `Object.hasOwn`, e as duas coisas por causa do
   * MESMO defeito, achado pelo `evaluator` na 1ª rodada do sprint 3.
   *
   * Com um objeto literal, `SUPERFICIES["__proto__"]` devolve o PROTOTYPE — que
   * é truthy. O `if (!superficie)` não disparava, o fluxo seguia para o `can()`
   * com `resource === undefined`, e quem fechava o "registro fechado" era o
   * `?? false` do `can()`, **por acidente**. O sintoma media exatamente o que
   * o docblock acima proíbe: `__proto__` respondia **403**, não 400 — ou seja,
   * uma superfície inexistente respondia "sem permissão", que é a resposta que
   * CONTA que ela existe para alguém. Mesma classe para `constructor`,
   * `toString`, `valueOf` e `hasOwnProperty`.
   *
   * ⚠️ E a trava daqui passava verde: ela afirmava só `resultado.ok === false`,
   * e o 403 é `ok:false`. É a TERCEIRA vez neste sprint que um teste passa por
   * um motivo mais fraco do que o que ele afirma.
   */
  const superficie = Object.hasOwn(SUPERFICIES, pedido.id)
    ? SUPERFICIES[pedido.id]
    : undefined;
  if (!superficie) {
    return { ok: false, status: 400, motivo: `superfície desconhecida: ${pedido.id}` };
  }

  if (!can(ctx.memberRole, superficie.resource, superficie.action as never)) {
    return { ok: false, status: 403, motivo: "sem permissão para esta superfície" };
  }

  const conferido = superficie.params.safeParse(pedido.params);
  if (!conferido.success) {
    return { ok: false, status: 400, motivo: "parâmetros inválidos para esta superfície" };
  }

  return { ok: true, texto: await superficie.resolver(ctx, conferido.data) };
}
