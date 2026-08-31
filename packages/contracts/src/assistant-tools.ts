/**
 * assistant-tools.ts — o CATÁLOGO de ferramentas do assistente (D102/D105).
 *
 * PAPEL: fonte única do que o assistente PODE fazer. Cada entrada carrega o
 * nome que o modelo lê, a descrição prescritiva, o schema Zod da entrada, o par
 * `{resource, action}` da matriz de permissões e a classe de risco. O mesmo
 * schema serve duas pontas: vira JSON Schema estrito no payload enviado ao
 * provedor e REVALIDA o argumento que o modelo devolveu.
 *
 * CUIDADO: aqui não mora executor nenhum. Os executores ficam em
 * `apps/web/lib/assistant/tools/*.ts`, porque só lá existem as server actions
 * (D101) — o catálogo precisa ser importável por `@repo/core` e por teste puro.
 *
 * ⚠️ Três travas que este arquivo carrega e que um PR de rotina não pode afrouxar:
 * 1. O par `{resource, action}` é checado pelo COMPILADOR (`defineTool`), não em
 *    runtime — `{resource:'appointment', action:'manage'}` não compila.
 * 2. Todo campo opcional é `.nullable()`, **nunca** `.optional()`. O strict mode
 *    exige `required` com todas as propriedades, e `optional` sumiria de lá — a
 *    falha só apareceria em produção, no primeiro 400 do provedor.
 * 3. `WRITE_TOOLS` é lista fechada (D105). Ferramenta de escrita nova só entra
 *    com decisão de produto; o teste de igualdade de conjunto reprova o resto.
 */
import { z } from "zod";
import { ApptTypeSchema } from "./enums";
import { CancelReasonSchema } from "./anamnese";
import { PaymentMethodSchema } from "./financeiro";
import { SupportCategorySchema } from "./support";
import type { ActionOf, Resource } from "./permissions";

/**
 * Recurso da única ferramenta que não toca dado de clínica (`buscar_ajuda`).
 *
 * Rótulo próprio em vez de um recurso inventado em `PERMISSION_RESOURCES`:
 * ferramenta pública não tem o que filtrar por papel. A D118 deixou a trava —
 * este rótulo tem que continuar com UM ocupante só, senão vira a porta por onde
 * entra a próxima ferramenta sem par de permissão.
 */
export const PUBLIC_TOOL_RESOURCE = "__publica";
export type PublicToolResource = typeof PUBLIC_TOOL_RESOURCE;

export type AssistantResource = Resource | PublicToolResource;

/**
 * A ação daquele recurso — `null` para a ferramenta pública.
 *
 * `null` e não a string "—" da tabela da SPEC: ali o travessão é prosa de tabela
 * significando "não se aplica", e um valor de código que finge ser ação seria
 * comparado com `can()` em algum lugar mais adiante.
 */
export type AssistantActionOf<R extends AssistantResource> = R extends Resource
  ? ActionOf<R>
  : null;

/** Classe de risco. `escrita` implica proposta + confirmação humana (D104). */
export type AssistantToolRisk = "leitura" | "escrita";

/**
 * Uma ferramenta do catálogo, genérica no recurso.
 *
 * O genérico é o que faz o compilador recusar par inválido: `action` é
 * `AssistantActionOf<R>`, e `R` sai de `resource`. Mesmo desenho do `can<R>()`.
 */
export interface ToolDefinition<R extends AssistantResource = AssistantResource> {
  /** snake_case em pt-BR — o modelo lê nome de ferramenta como sinal forte. */
  readonly name: string;
  /** Prescritiva: diz QUANDO chamar, não só o que faz. */
  readonly descricao: string;
  /** Schema da entrada. Vira JSON Schema estrito E revalida a saída do modelo. */
  readonly input: z.ZodType;
  readonly resource: R;
  readonly action: AssistantActionOf<R>;
  readonly risco: AssistantToolRisk;
}

/**
 * Declara uma ferramenta com o par `{resource, action}` checado em COMPILAÇÃO.
 *
 * `R` é inferido de `resource`; `action` é então conferido contra
 * `AssistantActionOf<R>`. Sem esta função a lista inteira teria o tipo alargado
 * para a UNIÃO de todas as ações de todos os recursos, e
 * `{resource:'appointment', action:'manage'}` passaria batido (AC-1.1.1).
 */
export function defineTool<R extends AssistantResource>(
  definition: ToolDefinition<R>,
): ToolDefinition<R> {
  return definition;
}

/* ── Leitura ──────────────────────────────────────────────────────────────
   Nenhuma delas devolve conteúdo clínico (D103) nem telefone/documento de
   paciente: servem para ACHAR e para resumir, não para extrair cadastro. */

/**
 * Mês no formato `AAAA-MM`, com o MÊS de verdade entre 01 e 12.
 *
 * ☠️ `^\d{4}-\d{2}$` aceita `2026-13`, e o estrago não é um erro: é uma
 * RESPOSTA ERRADA COM CARA DE CERTA. Medido em 21/08/2026, no gate de falhas
 * do sprint 3: `zonedMonthRange(2026, 13)` rola silenciosamente para
 * **janeiro de 2027**, e `2026-99` vai parar em **março de 2034**. A ferramenta
 * devolveria o faturamento de outro mês, e a assistente o diria com a mesma
 * confiança de quando acerta.
 *
 * ⚠️ É a família do **B381/F2** (o relatório do admin aceitava `2026-13`,
 * `9999-99` e `0000-01` com exit 0). Ali o custo era um relatório esquisito;
 * aqui é um número de dinheiro dito em voz alta para o dono da clínica.
 */
const MesSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);

export const READ_TOOLS = [
  defineTool({
    name: "buscar_ajuda",
    descricao:
      "Responde 'como faço X na Zyma'. Chame SEMPRE antes de explicar qualquer funcionamento do produto — não responda de memória.",
    input: z.object({ pergunta: z.string().min(2).max(300) }),
    resource: PUBLIC_TOOL_RESOURCE,
    action: null,
    risco: "leitura",
  }),
  defineTool({
    name: "resumo_da_agenda",
    descricao:
      "Consultas de um intervalo, com status e profissional. Use para 'como está meu dia', 'quantos pacientes amanhã', 'tenho buraco na quinta'.",
    input: z.object({
      de: z.iso.date(),
      ate: z.iso.date(),
      // nullable e não optional: ver a trava 2 no topo do arquivo.
      profissionalId: z.string().min(1).nullable(),
    }),
    resource: "appointment",
    action: "read",
    risco: "leitura",
  }),
  defineTool({
    name: "buscar_paciente",
    descricao:
      "Encontra pacientes por nome, telefone ou documento. Use quando o usuário citar alguém por nome antes de qualquer outra ferramenta que precise de id.",
    input: z.object({
      termo: z.string().min(2).max(120),
      incluirArquivados: z.boolean().nullable(),
    }),
    resource: "patient",
    action: "read",
    risco: "leitura",
  }),
  defineTool({
    name: "ficha_do_paciente",
    descricao:
      "Panorama de UM paciente: consultas, estágio, retorno agendado e CONTAGEM de prontuários. Não traz conteúdo clínico.",
    input: z.object({ pacienteId: z.string().min(1) }),
    resource: "prontuario",
    action: "read_metadata",
    risco: "leitura",
  }),
  defineTool({
    name: "resumo_financeiro",
    descricao:
      "Receita, despesa e saldo de um período. Use para 'como foi o mês', 'quanto entrou essa semana'.",
    input: z.object({
      periodo: z.union([MesSchema, z.object({ de: z.iso.date(), ate: z.iso.date() })]),
    }),
    resource: "financeiro",
    action: "read_all",
    risco: "leitura",
  }),
  defineTool({
    name: "meu_resumo_financeiro",
    descricao: "As próprias receitas e o próprio repasse do profissional no período.",
    input: z.object({ periodo: MesSchema }),
    resource: "financeiro",
    action: "read_own",
    risco: "leitura",
  }),
  defineTool({
    name: "contas_a_vencer",
    descricao:
      "Contas a pagar que vencem nos próximos N dias. Use para 'o que tenho pra pagar', 'tem conta vencendo?'.",
    input: z.object({ dias: z.number().int().min(1).max(60) }),
    resource: "financeiro",
    action: "manage_expenses",
    risco: "leitura",
  }),
  defineTool({
    name: "meus_chamados",
    descricao: "Chamados de suporte abertos e o status de cada um.",
    input: z.object({ apenasAbertos: z.boolean().nullable() }),
    resource: "support",
    action: "read_own",
    risco: "leitura",
  }),
  defineTool({
    name: "estado_do_plano",
    descricao:
      "Plano vigente, assentos usados e franquias consumidas no mês (consultas com IA, importações, mensagens do assistente).",
    input: z.object({}),
    resource: "billing",
    action: "manage",
    risco: "leitura",
  }),
  defineTool({
    name: "pendencias_de_revisao",
    descricao:
      "Quantos rascunhos de prontuário estão esperando revisão, e de quando. CONTAGEM e datas, nunca conteúdo.",
    input: z.object({}),
    resource: "prontuario",
    action: "read_metadata",
    risco: "leitura",
  }),
] as const;

/* ── Escrita ──────────────────────────────────────────────────────────────
   Sete, e a régua para entrar é REVERSIBILIDADE (D105): a mesma pessoa desfaz
   pela interface, em um clique, sem suporte. Nenhuma delas EXECUTA quando o
   modelo a chama — vira proposta e espera clique humano (D104). */

export const WRITE_TOOL_DEFINITIONS = [
  defineTool({
    name: "agendar_consulta",
    descricao:
      "Cria uma consulta. SEMPRE confirme paciente, data, hora e profissional com o usuário antes de propor.",
    input: z.object({
      pacienteId: z.string().min(1),
      profissionalId: z.string().min(1),
      inicio: z.iso.datetime(),
      tipo: ApptTypeSchema,
      observacao: z.string().max(500).nullable(),
    }),
    resource: "appointment",
    action: "create",
    risco: "escrita",
  }),
  defineTool({
    name: "remarcar_consulta",
    descricao: "Muda a data/hora de uma consulta existente.",
    input: z.object({
      appointmentId: z.string().min(1),
      novoInicio: z.iso.datetime(),
    }),
    resource: "appointment",
    action: "update",
    risco: "escrita",
  }),
  defineTool({
    name: "cancelar_consulta",
    descricao: "Cancela uma consulta, com motivo.",
    input: z.object({
      appointmentId: z.string().min(1),
      motivo: CancelReasonSchema,
    }),
    resource: "appointment",
    action: "delete",
    risco: "escrita",
  }),
  /*
   * ☠️ SEM `email`, e a ausência é DECISÃO (D143, 22/08/2026). `Patient` não tem
   * coluna de e-mail e `CreatePatientSchema` não tem o campo — uma ferramenta
   * que o aceitasse faria o e-mail ditado pela pessoa sumir em silêncio no
   * caminho até a action. Ferramenta não promete o que o produto não guarda.
   * Voltar a pedi-lo exige a coluna primeiro, e a tela de cadastro junto.
   */
  defineTool({
    name: "cadastrar_paciente",
    descricao:
      "Cria um paciente novo. Peça nome completo e ao menos um contato antes de propor.",
    input: z.object({
      nome: z.string().min(2).max(120),
      telefone: z.string().max(30).nullable(),
      nascimento: z.iso.date().nullable(),
      /** Vira `cpf` na action — CPF inválido volta como recusa legível dela. */
      documento: z.string().max(30).nullable(),
    }),
    resource: "patient",
    action: "create",
    risco: "escrita",
  }),
  defineTool({
    name: "mover_paciente_de_estagio",
    descricao: "Move um paciente entre estágios do funil.",
    input: z.object({
      pacienteId: z.string().min(1),
      estagioId: z.string().min(1),
    }),
    resource: "patientStage",
    action: "manage",
    risco: "escrita",
  }),
  defineTool({
    name: "lancar_recebimento",
    descricao: "Registra um pagamento recebido de uma consulta.",
    input: z.object({
      appointmentId: z.string().min(1),
      valorCents: z.number().int().positive(),
      metodo: PaymentMethodSchema,
      data: z.iso.date().nullable(),
    }),
    resource: "financeiro",
    action: "record_income",
    risco: "escrita",
  }),
  defineTool({
    name: "abrir_chamado_de_suporte",
    descricao:
      "Abre um chamado para a equipe da Zyma. Use quando o usuário pedir algo que você não sabe fazer.",
    input: z.object({
      categoria: SupportCategorySchema,
      assunto: z.string().min(3).max(120),
      /*
       * ☠️ MÍNIMO 10, igual ao da action (D143). Com 3, uma proposta passava
       * aqui e MORRIA na confirmação — o usuário gastava o clique para descobrir
       * uma regra que dava para conferir antes de o cartão nascer. Regra que
       * existe nas duas pontas tem de ter o mesmo número nas duas.
       */
      corpo: z.string().min(10).max(4000),
    }),
    resource: "support",
    action: "create",
    risco: "escrita",
  }),
] as const;

/** O catálogo inteiro, na ordem em que o payload é montado. */
export const ASSISTANT_TOOLS: readonly ToolDefinition[] = [
  ...READ_TOOLS,
  ...WRITE_TOOL_DEFINITIONS,
];

/**
 * A lista FECHADA de ferramentas de escrita (D105).
 *
 * É contrato, não convenção: o teste de igualdade de conjunto contra o que o
 * catálogo marca como `risco: 'escrita'` reprova quem acrescentar ferramenta de
 * escrita sem passar por aqui. Crescer esta lista é decisão de produto com `D`
 * novo, não PR de rotina.
 */
export const WRITE_TOOLS = [
  "agendar_consulta",
  "remarcar_consulta",
  "cancelar_consulta",
  "cadastrar_paciente",
  "mover_paciente_de_estagio",
  "lancar_recebimento",
  "abrir_chamado_de_suporte",
] as const;

export type WriteToolName = (typeof WRITE_TOOLS)[number];

/** A ferramenta escreve? Pergunta à lista fechada, nunca ao nome. */
export function isWriteTool(name: string): name is WriteToolName {
  return (WRITE_TOOLS as readonly string[]).includes(name);
}

/** Busca no catálogo pelo nome. `undefined` = o modelo inventou a ferramenta. */
export function findAssistantTool(name: string): ToolDefinition | undefined {
  return ASSISTANT_TOOLS.find((tool) => tool.name === name);
}
