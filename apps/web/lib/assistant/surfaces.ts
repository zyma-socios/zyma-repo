import "server-only";
import { z } from "zod";
import {
  can,
  PARES_DE_SUPERFICIE,
  PedidoDeContextoSchema,
  type PedidoDeContexto,
  type Resource,
  type SuperficieId,
} from "@repo/contracts";
import {
  lerEstadoDoPlano,
  lerFichaDoPaciente,
  lerFunilDePacientes,
  lerKpisDoPainel,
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

interface Superficie<T> {
  readonly params: z.ZodType<T>;
  readonly resource: Resource;
  readonly action: string;
  resolver(ctx: ContextoDaSuperficie, params: T): Promise<string>;
}

/**
 * Declara uma superfície. O par `{resource, action}` NÃO se escreve aqui: ele
 * vem de `PARES_DE_SUPERFICIE`, em `@repo/contracts`.
 *
 * ☠️ ANTES O PAR ERA LITERAL NESTE ARQUIVO, e mudou na D147 por uma razão que o
 * `AC-6.1.3` torna concreta: o BOTÃO da tela também precisa do par para decidir
 * se aparece, e o navegador não pode importar este módulo (`server-only`).
 * Duas listas do mesmo par é a receita para "o botão sumiu mas a rota liberou"
 * — ou o contrário, que é pior: um beco sem saída silencioso para o usuário.
 *
 * ⚠️ A checagem de COMPILAÇÃO do par não se perdeu, ela mudou de lugar: o
 * `satisfies Record<string, ParDeSuperficie>` lá no contrato é que reprova um
 * par inválido, e o `id` aqui é tipado como `SuperficieId`, então superfície
 * registrada sem entrada no contrato não compila.
 */
function definirSuperficie<T>(
  id: SuperficieId,
  s: Omit<Superficie<T>, "resource" | "action">,
): Superficie<T> {
  return { ...s, ...PARES_DE_SUPERFICIE[id] };
}

/**
 * ⚠️ TODO SCHEMA DE `params` É `.strict()`.
 *
 * É ele que cumpre o AC-3.3.3: campo extra que o cliente mandar não viaja para
 * dentro do resolvedor. Sem `.strict()` o Zod IGNORA o desconhecido em silêncio,
 * e "ignorado" e "descartado" só parecem a mesma coisa até alguém ler o objeto
 * cru em vez do validado.
 */
const SUPERFICIES: Record<string, Superficie<never>> = Object.assign(Object.create(null), {
  "financeiro.resumo": definirSuperficie("financeiro.resumo", {
    /* Mesmo aperto do catálogo: `\d{2}` aceita mês 13, e mês 13 rola para
       janeiro do ano seguinte em vez de dar erro. Ver o MesSchema em
       `@repo/contracts/assistant-tools`. */
    params: z.object({ periodo: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/) }).strict(),
    async resolver(ctx, { periodo }) {
      const r = await lerResumoFinanceiro(ctx, { periodo });
      return [
        `Resumo financeiro de ${periodo}:`,
        `receita ${reais(r.receitaCents)}, despesa ${reais(r.despesaCents)}, saldo ${reais(r.saldoCents)}.`,
        `Tela: ${r.href}`,
      ].join(" ");
    },
  }),

  "agenda.dia": definirSuperficie("agenda.dia", {
    params: z.object({ data: z.iso.date() }).strict(),
    async resolver(ctx, { data }) {
      const consultas = await lerResumoDaAgenda(ctx, {
        de: data,
        ate: data,
        profissionalId: null,
      });
      return `Agenda de ${data}: ${consultas.length} encontro(s). Tela: /agenda`;
    },
  }),

  "paciente.ficha": definirSuperficie("paciente.ficha", {
    params: z.object({ pacienteId: z.string().min(1) }).strict(),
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

  "plano.estado": definirSuperficie("plano.estado", {
    params: z.object({}).strict(),
    async resolver(ctx) {
      const p = await lerEstadoDoPlano(ctx);
      return [
        `Plano: ${p.assentosUsados} de ${p.assentosContratados ?? "ilimitados"} assento(s) em uso.`,
        `Consultas com IA no mês: ${p.consultasComIa.usadas} de ${p.consultasComIa.limite ?? "ilimitadas"}.`,
        `Tela: ${p.href}`,
      ].join(" ");
    },
  }),

  "encontros.pendencias": definirSuperficie("encontros.pendencias", {
    params: z.object({}).strict(),
    async resolver(ctx) {
      const p = await lerPendenciasDeRevisao(ctx);
      return `${p.total} rascunho(s) esperando revisão. Tela: ${p.href}`;
    },
  }),

  /**
   * ☠️ A ÚNICA SUPERFÍCIE COM DUAS TRAVAS, E A SEGUNDA MORA AQUI DENTRO (D147).
   *
   * A faixa de KPIs do painel cruza QUATRO recursos: `financeiro` (caixa de
   * hoje), `appointment` (faltas e consultas), `patient` e `prontuario`
   * (rascunhos, documentadas, assinados). Um par único só tinha saídas ruins:
   * par fraco VAZA DINHEIRO (a SECRETARIA ganharia do assistente uma explicação
   * sobre o caixa que a própria tela esconde dela), e par forte APAGA o botão
   * para MEDICO puro e SECRETARIA, que são a maioria de quem abre o painel.
   *
   * ✅ A PÁGINA JÁ TINHA RESOLVIDO ISSO, e a solução dela é a certa: ela não
   * trava a faixa inteira, ela esconde os CARTÕES por papel (`cashboxHidden`,
   * `canSeeProntuario`). O par declarado aqui é o PISO que os três papéis têm,
   * e o recorte fino é refeito abaixo com o mesmo `can()`.
   *
   * ⚠️ LOGO O `can()` DO REGISTRO NÃO É A ÚNICA TRAVA DESTA SUPERFÍCIE, e a de
   * dentro precisa de prova própria: um caso por papel afirmando que o texto
   * devolvido a quem não tem `financeiro:read_all` NÃO CONTÉM o caixa. Sem esse
   * caso, apagar as duas linhas de `can()` abaixo passa despercebido.
   *
   * ⚠️ E o `AC-6.1.3` (o 403) NÃO se prova aqui: os três papéis passam no par
   * `appointment:read`. Prove-o em `financeiro.resumo` com SECRETARIA.
   */
  "dashboard.kpis": definirSuperficie("dashboard.kpis", {
    params: z.object({}).strict(),
    async resolver(ctx) {
      const podeVerCaixa = can(ctx.memberRole, "financeiro", "read_all");
      const podeVerProntuario = can(ctx.memberRole, "prontuario", "read_metadata");
      const k = await lerKpisDoPainel(ctx, {
        caixa: podeVerCaixa,
        prontuario: podeVerProntuario,
      });

      /*
       * Só o que a pessoa VERIA na tela entra na frase. Ausente é ausente:
       * nada de "caixa: sem permissão", que conta o que ela não pode saber.
       *
       * ☠️ A CONDIÇÃO OLHA A PERMISSÃO, NÃO SÓ O VALOR — e esta linha já esteve
       * errada. A versão anterior filtrava por `k.caixaDeHojeCents !== null`
       * apenas, quer dizer, delegava a decisão de EXPOSIÇÃO ao leitor: se um dia
       * `lerKpisDoPainel` devolvesse o valor apesar do `caixa: false`, o número
       * ia para a frase sem que nada aqui reprovasse. Em produção não vazava,
       * porque o leitor honra o flag — mas a trava ficava a um refactor de
       * distância, e quem a apagasse não veria teste nenhum ficar vermelho.
       *
       * ⚠️ Quem achou foi uma fixture que se recusou a fazer o trabalho do
       * código: ela devolve o caixa SEMPRE, e as duas condições juntas são o que
       * a mantém fora da frase. Fixture que já vem filtrada concordaria com o
       * defeito, que é a armadilha registrada no "Não repetir".
       */
      const partes = [
        `${k.faltasHoje} falta(s) hoje`,
        `${k.consultasNaSemana} consulta(s) na semana`,
        `${k.consultasAgendadas} consulta(s) agendada(s)`,
        `${k.pacientes} paciente(s) no cadastro`,
      ];
      if (podeVerCaixa && k.caixaDeHojeCents !== null) {
        partes.unshift(`caixa de hoje ${reais(k.caixaDeHojeCents)}`);
      }
      if (podeVerProntuario) {
        if (k.rascunhosParaRevisar !== null) {
          partes.push(`${k.rascunhosParaRevisar} rascunho(s) esperando revisão`);
        }
        if (k.documentadasNaSemana !== null) {
          partes.push(`${k.documentadasNaSemana} documentada(s) na semana`);
        }
        if (k.prontuariosAssinados !== null) {
          partes.push(`${k.prontuariosAssinados} prontuário(s) assinado(s)`);
        }
      }
      return `Painel da clínica: ${partes.join(", ")}. Tela: ${k.href}`;
    },
  }),

  /*
   * `patientStage:manage` é o par que a própria tela usa para decidir se o
   * quadro é editável (`canManage` em `app/(app)/pacientes/page.tsx`), e hoje
   * só ADMIN o tem. Quem não pode mexer no funil também não recebe o botão de
   * explicá-lo, e o 403 da rota é de verdade para MEDICO e SECRETARIA.
   */
  "pacientes.funil": definirSuperficie("pacientes.funil", {
    params: z.object({}).strict(),
    async resolver(ctx) {
      const f = await lerFunilDePacientes(ctx);
      const colunas = f.etapas.map((e) => `${e.nome}: ${e.total}`).join(", ");
      const sobra = f.semEtapa > 0 ? `, sem etapa: ${f.semEtapa}` : "";
      return `Funil de pacientes. ${colunas}${sobra}. Tela: ${f.href}`;
    },
  }),
});

/**
 * Os ids REALMENTE registrados aqui, que não é a mesma lista que
 * `IDS_DE_SUPERFICIE` do contrato.
 *
 * ☠️ AS DUAS PRECISAM SER IGUAIS, E NADA NO TIPO GARANTE ISSO. O contrato
 * reprova em compilação o caminho fácil (registrar aqui um id sem par lá), mas
 * o inverso passa liso: uma entrada em `PARES_DE_SUPERFICIE` sem resolvedor
 * neste arquivo compila, o botão da tela aparece, e a rota responde 400
 * "superfície desconhecida". Por isso os dois conjuntos são comparados por
 * teste, e é o teste que fecha o buraco — não o tipo.
 */
export const IDS_REGISTRADOS: string[] = Object.keys(SUPERFICIES);

function reais(cents: number): string {
  return `R$ ${(cents / 100).toFixed(2).replace(".", ",")}`;
}

/**
 * O schema do que o CLIENTE pode mandar. Dois campos, e nada mais.
 *
 * ☠️ A DEFINIÇÃO MUDOU DE CASA NA D148, e o reexport aqui é deliberado. Ela
 * agora mora em `@repo/contracts` porque a BORDA precisa dela: o corpo da rota
 * declarava `superficie` como string solta e os `params` não tinham como
 * viajar. Duas cópias da mesma forma, uma na borda e uma aqui, seria o mesmo
 * defeito com mais passos: elas divergiriam no primeiro campo novo, e o sintoma
 * seria de novo silencioso.
 *
 * ⚠️ A validação continua em DOIS TEMPOS: este schema barra campo extra no
 * envelope, e o `.strict()` de cada superfície barra campo extra dentro de
 * `params`, já sabendo qual superfície é.
 */
export { PedidoDeContextoSchema };
export type { PedidoDeContexto };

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

  return { ok: true, texto: aparar(await superficie.resolver(ctx, conferido.data)) };
}

/**
 * ☠️ O TETO DO QUE UMA SUPERFÍCIE PODE EMPURRAR PARA DENTRO DO PROMPT.
 *
 * Achado do gate `verificar-seguranca:full` do sprint 6. O campo `mensagem` da
 * rota tem `.max(2_000)` com a razão escrita ao lado — *"sem ele, um cliente
 * pode empurrar megabytes para dentro do prefixo do provedor, que cobra por
 * token e cujo 400 de contexto estourado a gente paga para descobrir"*. O texto
 * da SUPERFÍCIE ia para o MESMO prompt, pela porta ao lado, **sem teto nenhum**.
 *
 * ⚠️ E deixou de ser hipótese no sprint 6: a `pacientes.funil` interpola UMA
 * LINHA POR ETAPA, e nada limita quantas etapas uma clínica cria. Cada nome tem
 * 40 caracteres (`StageNameSchema`), então o tamanho é `N × ~50` com `N` livre.
 * Quinhentas colunas viram 25 KB de envelope, em toda pergunta feita daquela
 * tela.
 *
 * ⛔ **NÃO É RECUSA, É CORTE.** Falhar fechado aqui apagaria o contexto de uma
 * clínica legítima que só tem muitas colunas, e em silêncio — o
 * `resolverContextoSeguro` engole `ok:false` como `null`. Cortar e DIZER que
 * cortou é o único desfecho em que o modelo não conclui que viu tudo.
 *
 * ⚠️ O teto é global de propósito, e não um `take` dentro do resolvedor do
 * funil: quem escrever a próxima superfície não vai lembrar deste parágrafo, e
 * a defesa precisa valer para ela também.
 */
const TETO_DO_CONTEXTO = 2_000;

function aparar(texto: string): string {
  if (texto.length <= TETO_DO_CONTEXTO) return texto;
  return `${texto.slice(0, TETO_DO_CONTEXTO)} […cortado: a tela tem mais itens do que cabe aqui]`;
}
