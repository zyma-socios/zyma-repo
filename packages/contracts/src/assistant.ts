import { z } from "zod";
import { can, type ActionOf, type Resource } from "./permissions";
/**
 * assistant.ts — os contratos de CONVERSA do assistente (D100).
 *
 * PAPEL: as formas que atravessam o `AssistantPort` — a mensagem de um turno, a
 * chamada de ferramenta que o modelo pediu, o resultado que volta para ele e o
 * consumo daquela chamada. Um provedor pode ser trocado por outro sem que nada
 * aqui mude; é para isso que o port existe.
 *
 * CUIDADO: isto NÃO é o schema das tabelas `AssistantThread`/`AssistantMessage`
 * (sprint 4). O que trafega para o modelo e o que fica gravado têm formas
 * diferentes de propósito: a segunda tem tenant, autor e retenção de 30 dias
 * (D115); esta é só o turno.
 *
 * ⚠️ Resultado de ferramenta é DADO, nunca instrução (D109). Ele volta para o
 * modelo dentro de um bloco rotulado e não altera regra nenhuma — metade dos
 * campos que ele lê é texto que um humano digitou.
 */

/** Papel de quem falou no turno. */
export type AssistantMessageRole = "user" | "assistant" | "tool";

/**
 * Uma chamada de ferramenta pedida pelo modelo.
 *
 * `error` não-nulo quer dizer que o adapter REPROVOU a chamada antes de ela
 * chegar ao laço — argumento fora do Zod do catálogo ou ferramenta que não
 * existe. Nesse caso `args` é o que o modelo mandou, cru, e o laço devolve um
 * erro de FERRAMENTA ao modelo em vez de executar (AC-1.3.4).
 */
export interface AssistantToolCall {
  /** Id do provedor, usado para casar o resultado com a chamada. */
  readonly id: string;
  readonly name: string;
  /** Validado pelo Zod do catálogo quando `error` é `null`. */
  readonly args: unknown;
  readonly error: AssistantToolCallError | null;
}

export type AssistantToolCallErrorCode = "unknown_tool" | "invalid_args";

export interface AssistantToolCallError {
  readonly code: AssistantToolCallErrorCode;
  /** Texto em pt-BR que volta AO MODELO — ele precisa saber o que corrigir. */
  readonly message: string;
}

/** O que a execução de uma ferramenta devolveu, do ponto de vista do modelo. */
export type AssistantToolResult =
  | { readonly ok: true; readonly data: unknown }
  | { readonly ok: false; readonly error: string };

/** Uma mensagem do histórico enviado ao provedor. */
export type AssistantMessage =
  | { readonly role: "user"; readonly content: string }
  | {
      readonly role: "assistant";
      readonly content: string;
      readonly toolCalls?: readonly AssistantToolCall[];
    }
  | {
      readonly role: "tool";
      readonly toolCallId: string;
      readonly name: string;
      readonly result: AssistantToolResult;
    };

/**
 * Consumo de UMA chamada ao provedor.
 *
 * Já nasce com os quatro contadores separados porque cache lido e cache escrito
 * têm preço diferente do token comum — somá-los aqui tornaria o custo do sprint
 * 2 (D110) impossível de reconstruir. Sem preço: quem carimba custo é o sink.
 */
export interface AssistantUsage {
  readonly provider: string;
  /** O id exato enviado ao provedor, não o apelido do adapter. */
  readonly model: string;
  readonly inputTokens: number;
  /**
   * ⚠️ O TOTAL COBRADO COMO SAÍDA — nos dois provedores, por caminhos OPOSTOS
   * (B388/B389). Anthropic: `output_tokens` já é o total inclusivo. Gemini:
   * `candidatesTokenCount` **não** inclui o raciocínio, então é a SOMA dele com
   * `thoughtsTokenCount`. Quem "uniformizar" os dois adapters reabre a perda num
   * lado ou cria contagem dupla no outro.
   */
  readonly outputTokens: number;
  readonly cacheWriteTokens: number;
  readonly cacheReadTokens: number;
  /**
   * Quantos dos `outputTokens` foram RACIOCÍNIO — SUBCONJUNTO, não parcela
   * (B388, letra B do dono): já está dentro de `outputTokens` e **não entra no
   * custo**. Somá-lo cobraria o raciocínio duas vezes.
   *
   * ☠️ ESTE CAMPO É O QUE FALTAVA PARA O ASSISTENTE MEDIR CERTO (B389). Sem ele,
   * mexer só no `gemini-assistant.ts` não levava o valor até o sink: o
   * assistente usa ESTE tipo, e não o `TokensDaChamada` que a B388 alterou — é o
   * passo que passa batido em quem olha só o adapter.
   *
   * Opcional porque provedor que não reporta raciocínio não deve ser forçado a
   * inventar zero: ausente é "não disse", `0` é "disse que não pensou".
   */
  readonly thinkingTokens?: number;
}

/** Por que o modelo parou. `tool_use` = há `toolCalls` para o laço resolver. */
export type AssistantStopReason = "end" | "tool_use" | "max_tokens";

/** O que um turno devolve. */
export interface AssistantTurn {
  /** Texto do turno. Vazio é legítimo quando o modelo só chamou ferramenta. */
  readonly text: string;
  readonly toolCalls: readonly AssistantToolCall[];
  readonly stopReason: AssistantStopReason;
  readonly usage: AssistantUsage;
}

/* ── O protocolo do stream (Sprint 4, feature 4.2) ────────────────────── */

/**
 * Por que a conversa parou, quando ela para mal.
 *
 * ⚠️ CÓDIGO, NUNCA FRASE. É o que a interface lê para escolher qual dos seis
 * estados renderizar (AC-4.3.1) — e para distinguir os DOIS 429, que precisam
 * de textos diferentes (AC-4.2.4). Um 429 mudo faz o usuário repetir a ação que
 * acabou de ser barrada; um que diz "a clínica toda atingiu o limite" faz ele
 * esperar, que é a coisa certa.
 *
 * ⚠️ E nenhum deles carrega detalhe do provedor. O que atravessa o SSE chega ao
 * navegador — é a última fronteira antes do usuário (invariante 5).
 */
export const ASSISTANT_STREAM_ERROR_CODES = [
  /** `ASSISTANT_DISABLED=1` — o assistente está desligado (D113). */
  "disabled",
  /** O teto de gasto da EMPRESA no mês foi cruzado (D113). */
  "budget_exceeded",
  /** 11ª mensagem DESTE usuário em 60s. */
  "rate_limited_user",
  /** 41ª mensagem DESTA clínica em 60s. */
  "rate_limited_tenant",
  /** A franquia de mensagens do mês acabou (D112). */
  "quota_exhausted",
  /** Sem assinatura ativa, ou plano não resolvido — capacidade zero. */
  "no_entitlement",
  /** O provedor falhou. A mensagem parcial foi persistida (AC-4.2.6). */
  "provider",
  /** A conversa ficou longa demais para o provedor (`P6`). */
  "context_too_long",
  /**
   * ☠️ O pedido está errado e INSISTIR NÃO ADIANTA (D158).
   *
   * ⚠️ Ele existe por causa da metade de PRODUTO da inversão do 400. Sem código
   * próprio, um erro permanente cairia em `provider`, cujo texto convida a
   * tentar de novo — e a pessoa tentaria, para sempre, com o mesmo resultado.
   * Foi exatamente o que a B421 teria causado em produção.
   *
   * ⛔ Continua sem detalhe do provedor: o que atravessa o SSE chega ao
   * navegador (invariante 5).
   */
  "pedido_invalido",
  /**
   * ☠️ O PAPEL NÃO PODE VER A SUPERFÍCIE DE ONDE A PERGUNTA VEIO (AC-6.1.3).
   *
   * ⚠️ É A ÚNICA FALHA DE CONTEXTO QUE DERRUBA O TURNO, e a exceção é
   * deliberada. O desenho do sprint 4 diz que o contexto é "um enfeite útil" e
   * não pode tirar o assistente do ar: superfície com BUG falha para `null` e a
   * conversa segue. Autorização não é bug, é resposta. Engolir um 403 daria ao
   * cliente que chama a rota direto o mesmo desfecho de quem tem permissão (200
   * com a resposta), e o critério exige o contrário, com razão: esconder o botão
   * é cliente, e cliente não é trava.
   *
   * ⚠️ ID DESCONHECIDO NÃO CAI AQUI, e a ordem importa: ele continua sendo 400
   * mais adiante e é ENGOLIDO. Responder 403 a um id inventado contaria que ele
   * existe para alguém, que é a mesma classe de vazamento do "sem permissão" no
   * lugar de "não encontrei".
   */
  "surface_forbidden",
  /** Qualquer outra coisa. Nunca leva detalhe junto. */
  "internal",
] as const;
export type AssistantStreamErrorCode = (typeof ASSISTANT_STREAM_ERROR_CODES)[number];

/**
 * Um evento do SSE do assistente.
 *
 * ⚠️ Os nomes são CURTOS de propósito (`t`, e não `tipo`): o campo vai em toda
 * linha do stream, e o stream é o caminho quente da feature.
 */
export const AssistantStreamEventSchema = z.discriminatedUnion("t", [
  /** A conversa começou; o id serve para a interface casar o que já mostrou. */
  z.object({ t: z.literal("inicio"), threadId: z.string(), messageId: z.string() }),
  /** O modelo pediu uma ferramenta — é o "passo de ferramenta" visível na tela. */
  z.object({ t: z.literal("passo"), passo: z.number().int().min(1), ferramenta: z.string() }),
  /** Um pedaço de texto da resposta. */
  z.object({ t: z.literal("texto"), texto: z.string() }),
  /**
   * Fim do turno.
   *
   * `incompleta` é a marca do AC-4.2.6: a resposta parou no meio e o que o
   * usuário leu FOI persistido. A interface a mostra como tarja, não apaga.
   */
  z.object({
    t: z.literal("fim"),
    /**
     * `null` quando a gravação falhou — ver `guardada`. A resposta existe na
     * tela e não tem linha no banco, então não tem id.
     */
    messageId: z.string().nullable(),
    incompleta: z.boolean(),
    passos: z.number().int().min(0),
    /**
     * ☠️ `false` quando o BANCO caiu ao gravar a resposta que a pessoa já leu
     * (B404). Ausente no caminho feliz, de propósito: um campo sempre presente
     * convidaria a interface a mostrar "guardada ✓", que é ruído.
     *
     * ⚠️ NÃO confundir com `incompleta`, que é o provedor caindo NO MEIO — ali
     * o texto é parcial e **foi** persistido. Aqui o texto é inteiro e **não**
     * foi. Os dois avisam a pessoa, por motivos opostos.
     */
    guardada: z.literal(false).optional(),
    /**
     * ☠️ Horários que a resposta citou e que NÃO estavam no dado lido (B409).
     *
     * Ausente no caso normal. A assistente inventou `9h30` sobre uma agenda de
     * 9h em três rodadas medidas, sempre o mesmo minuto — e hora de consulta é
     * o que faz o paciente aparecer na porta.
     *
     * ⚠️ **A marca não corrige o texto**: adivinhar qual horário do dado ela
     * quis dizer é pior que o defeito, porque some o rastro. Ela AVISA.
     */
    horariosSuspeitos: z.array(z.string()).optional(),
    /**
     * ☠️ As PROPOSTAS de escrita nascidas no turno (Sprint 5, D104). Ausentes no
     * caso normal — a maioria das perguntas só lê.
     *
     * Cada uma vira um cartão que a pessoa confirma ou rejeita. ⚠️ O prazo vai
     * em ISO, e é a ÚNICA saída do assistente em que isso acontece: a régua da
     * B402/D134 é sobre o que o MODELO lê (hora de parede, um relógio só), e
     * isto aqui não passa pelo modelo — é a interface contando o tempo contra o
     * relógio de quem está olhando.
     */
    propostas: z
      .array(
        z.object({
          propostaId: z.string(),
          tool: z.string(),
          /** O que vai acontecer, com NOME e não com id (D140). */
          resumo: z.string(),
          expiraEmISO: z.string(),
          /** O aviso de dado de paciente, quando a ferramenta pede (AC-5.2.6). */
          aviso: z.string().nullable(),
          /**
           * ☠️ O que o CARTÃO mostra e o MODELO não vê (achado do gate de
           * segurança): nome inteiro, telefone e documento de um cadastro. Vem
           * dos `args` da proposta, que nunca viajam ao provedor — enquanto o
           * `resumo`, que viaja, leva só o primeiro nome (D132).
           */
          detalhe: z.string().nullable(),
        }),
      )
      .optional(),
  }),
  z.object({ t: z.literal("erro"), codigo: z.enum(ASSISTANT_STREAM_ERROR_CODES) }),
]);
export type AssistantStreamEvent = z.infer<typeof AssistantStreamEventSchema>;

/**
 * ☠️ OS PARES DE PERMISSÃO DAS SUPERFÍCIES, NUM LUGAR SÓ — e o "um lugar só" é
 * a razão de este bloco existir aqui, num pacote que o NAVEGADOR importa.
 *
 * O `AC-6.1.3` pede DUAS coisas ao mesmo tempo: quem não pode ver a superfície
 * não vê o botão, E a rota chamada direto devolve 403. Com duas listas de pares
 * (uma no registro do servidor, outra na regra de renderização do botão), as
 * duas respostas podem DISCORDAR no dia em que alguém mexer numa e esquecer a
 * outra. E as duas formas de discordar são ruins: botão visível com rota 403 é
 * um beco sem saída para o usuário; botão escondido com rota liberada é um
 * "esconder" que se confunde com "proteger".
 *
 * ⚠️ QUEM RENDERIZA O BOTÃO NÃO ESCOLHE O PAR. A tentação natural era o cartão
 * receber um `podeVer` já calculado pela página, e ela é ruim: espalha o par por
 * N chamadas e transforma esquecer o `can()` numa omissão SILENCIOSA, que é a
 * classe de defeito que este projeto mais pagou. Aqui o botão sabe só o `id`.
 *
 * ⛔ O registro do servidor (`apps/web/lib/assistant/surfaces.ts`) LÊ daqui em
 * vez de repetir os pares, e há teste afirmando que os dois conjuntos de ids
 * batem. Acrescentar superfície lá sem entrada aqui não compila.
 */
export type ParDeSuperficie = {
  [R in Resource]: { readonly resource: R; readonly action: ActionOf<R> };
}[Resource];

export const PARES_DE_SUPERFICIE = {
  "financeiro.resumo": { resource: "financeiro", action: "read_all" },
  "agenda.dia": { resource: "appointment", action: "read" },
  "paciente.ficha": { resource: "prontuario", action: "read_metadata" },
  "plano.estado": { resource: "billing", action: "manage" },
  "encontros.pendencias": { resource: "prontuario", action: "read_metadata" },
  /* Sprint 6 (D145). O par do `dashboard.kpis` é o PISO que os três papéis têm,
     e o recorte fino do caixa é refeito DENTRO do resolvedor (D147) — ver o
     docblock dele em `surfaces.ts`, que é onde a segunda trava mora. */
  "dashboard.kpis": { resource: "appointment", action: "read" },
  "pacientes.funil": { resource: "patientStage", action: "manage" },
} as const satisfies Record<string, ParDeSuperficie>;

export type SuperficieId = keyof typeof PARES_DE_SUPERFICIE;

export const IDS_DE_SUPERFICIE = Object.keys(PARES_DE_SUPERFICIE) as SuperficieId[];

/**
 * Quem pergunta pode ver esta superfície?
 *
 * ⚠️ `Object.hasOwn` e não `id in`/`PARES[id]`: com acesso cru, `__proto__`
 * devolve o prototype (truthy) e a função responderia sobre uma superfície que
 * não existe. É o mesmo furo que o `evaluator` achou no registro do servidor na
 * 1ª rodada do sprint 3, e ele reaparece em toda tabela indexada por string que
 * vem do cliente.
 *
 * ⚠️ Id desconhecido é `false`, nunca `true`: falhar FECHADO. Aqui isso só
 * esconde um botão; a recusa de verdade (400 vs. 403, nessa ordem) é do
 * servidor, e ela continua sendo a única que protege.
 */
/**
 * O id está no registro?
 *
 * ⚠️ EXISTE PARA SEPARAR O 400 DO 403, que é uma ordem, não um detalhe. Quem
 * decide a recusa precisa saber se o id é desconhecido (400, e a rota engole)
 * ou conhecido-e-negado (403, e a rota recusa). Sem esta separação,
 * `podeVerSuperficie` sozinha responderia `false` nos dois casos e um id
 * inventado viraria 403 — contando que ele existe para alguém.
 */
export function superficieExiste(id: string): id is SuperficieId {
  return Object.hasOwn(PARES_DE_SUPERFICIE, id);
}

export function podeVerSuperficie(memberRole: string, id: string): boolean {
  if (!Object.hasOwn(PARES_DE_SUPERFICIE, id)) return false;
  const par: ParDeSuperficie = PARES_DE_SUPERFICIE[id as SuperficieId];
  return can(memberRole, par.resource, par.action as never);
}

/**
 * O que o CLIENTE pode mandar sobre a tela de onde perguntou. Dois campos, e
 * nada mais (D108).
 *
 * ☠️ ESTE SCHEMA MORA AQUI PORQUE A BORDA PRECISA DELE, e essa é a lição da
 * D148. Até o sprint 6 o corpo declarava `superficie: z.string()` — só o ID —
 * enquanto o registro do servidor sempre aceitou `{ id, params }`. Quem nunca
 * carregou os `params` foi o FIO: a rota chamava o resolvedor com `params: {}`
 * literal. O efeito é o pior tipo: `financeiro.resumo` exige
 * `params: { periodo }` num Zod `.strict()`, o `safeParse` reprovava, e o
 * resolvedor de borda engolia a falha como `null` DE PROPÓSITO (contexto é
 * enfeite útil, não derruba a conversa). Resultado: a assistente respondia sem
 * contexto nenhum, com a suíte inteira verde.
 *
 * ⚠️ `params` entra como objeto genérico e é REVALIDADO pelo schema estrito da
 * superfície, no servidor. A validação em dois tempos é de propósito: aqui não
 * se sabe qual superfície virá, e este schema não pode virar a única checagem.
 * O `.strict()` desta camada barra campo extra no ENVELOPE (`{id, params, foo}`);
 * o `.strict()` de lá barra campo extra DENTRO de `params`.
 *
 * ⛔ Nenhum NÚMERO da tela entra aqui, e é por isso que o schema é fechado: o
 * servidor rebusca sob o RBAC de quem clicou. Ver `AC-6.1.2`.
 */
export const PedidoDeContextoSchema = z
  .object({
    id: z.string().min(1),
    params: z.record(z.string(), z.unknown()).default({}),
  })
  .strict();

export type PedidoDeContexto = z.infer<typeof PedidoDeContextoSchema>;

/** Corpo do `POST /api/assistant/stream`. */
export const AssistantStreamRequestSchema = z.object({
  /** Ausente = conversa nova. */
  threadId: z.string().min(1).nullable().default(null),
  /**
   * A pergunta. Teto generoso, mas FINITO: sem ele, um cliente pode empurrar
   * megabytes para dentro do prefixo do provedor — que cobra por token e cujo
   * 400 de contexto estourado a gente paga para descobrir.
   *
   * ☠️ ERA `4_000` ATÉ 23/08/2026, E NÃO POR DECISÃO — POR AUSÊNCIA DELA.
   *
   * O `api_spec` da SPEC sempre disse `1..2000` e o código sempre disse 4.000.
   * Os dois conviveram desde o sprint 4 sem que ninguém escolhesse, e a
   * divergência só apareceu na conciliação do fechamento do sprint 6. **O dono
   * escolheu 2.000** (D151): cada caractere vira token, token é cobrado, e o
   * teto entra no prompt de TODO turno — 2.000 corta o pior caso pela metade.
   *
   * ⚠️ É MUDANÇA DE COMPORTAMENTO, não ajuste de documentação: uma pergunta de
   * 2.500 caracteres passava e agora é recusada com 400. Quem for mexer, mexa
   * nos DOIS lugares — foi a distância entre eles que criou o problema.
   */
  mensagem: z.string().min(1).max(2_000),
  /**
   * A superfície de onde a pessoa perguntou (D108): o ID e os PARÂMETROS que
   * identificam o recorte, nunca o dado. `null` = perguntou de lugar nenhum.
   */
  superficie: PedidoDeContextoSchema.nullable().default(null),
});
export type AssistantStreamRequest = z.infer<typeof AssistantStreamRequestSchema>;
