import type {
  AssistantMessage,
  AssistantTurn,
  ToolDefinition,
} from "@repo/contracts";

/**
 * AssistantPort — conversa multi-turno com uso de ferramentas (D100).
 *
 * PAPEL: o TERCEIRO port de IA do produto, ao lado de `LLMPort` (estruturação
 * do prontuário) e `IntentPort` (uma resposta de paciente). Não é generalização
 * de nenhum dos dois: os dois têm saída FIXA e uma chamada só; aqui a saída é
 * "texto ou pedido de ferramenta", e o laço decide o que vem depois.
 *
 * CUIDADO: o port NÃO executa ferramenta e NÃO tem laço — ele faz UM turno. Quem
 * executa, conta passos e grava consumo é o laço (`apps/web/lib/assistant/loop.ts`,
 * sprint 4). Manter isso separado é o que permite o stub roteirado servir de
 * bancada para os sprints seguintes sem tocar em rede.
 */
export interface AssistantTurnRequest {
  /**
   * O prefixo CONGELADO (D107): identidade, regras e pacote de conhecimento.
   *
   * ⚠️ Nada volátil entra aqui — nem data, nem nome da clínica, nem papel do
   * usuário. Cache de prompt é casamento de PREFIXO: um byte diferente
   * invalida tudo dali para frente, e o pior é que isso NÃO dá erro, só some
   * com o desconto. O que varia entra como primeira mensagem de usuário.
   */
  readonly system: string;
  /** O histórico do turno, do mais antigo ao mais novo. */
  readonly messages: readonly AssistantMessage[];
  /**
   * O catálogo JÁ FILTRADO por `can()` (D102).
   *
   * O port confia nesta lista para saber o que existe e para revalidar os
   * argumentos que o modelo devolver — mas ela não é autorização: o executor
   * checa `can()` de novo, sem consultar o que foi enviado.
   */
  readonly tools: readonly ToolDefinition[];
  /** Teto de saída do turno. O adapter aplica o seu padrão quando ausente. */
  readonly maxOutputTokens?: number;
}

export interface AssistantPort {
  converse(request: AssistantTurnRequest): Promise<AssistantTurn>;
}
