import type { AssistantStreamErrorCode } from "@repo/contracts";

/**
 * Os SEIS ESTADOS do painel (Sprint 4, feature 4.3 — AC-4.3.1).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ "DESLIGADO" É UM ESTADO **E** UM MOTIVO PARA NADA RENDERIZAR — e isso
 * parece contradição até se olhar QUANDO cada coisa acontece.
 *
 * O `AC-4.3.2` diz que com `ASSISTANT_DISABLED=1` **nada renderiza**: é a
 * checagem do SERVIDOR, no momento em que o layout monta. O botão não existe, e
 * a pessoa nunca vê que há um assistente.
 *
 * O estado `desligado` daqui é outro instante: a pessoa já estava com o painel
 * aberto quando a env mudou, ou a aba ficou aberta desde antes. Ela manda a
 * mensagem, a rota devolve `503 disabled`, e o painel precisa dizer alguma
 * coisa. Sem este estado, o kill-switch acionado no meio do expediente
 * apareceria como "erro" genérico para quem já estava conversando.
 *
 * Os dois são verdade ao mesmo tempo, e quem ler só um dos critérios vai achar
 * que o outro está errado.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ CADA RECUSA TEM TEXTO PRÓPRIO, e é a razão de o protocolo mandar CÓDIGO e
 * não frase (AC-4.2.4). "A franquia do mês acabou" e "o assistente está fora do
 * ar" pedem ações opostas de quem lê: a primeira é falar com quem administra o
 * plano, a segunda é esperar. Um texto genérico faz as duas pessoas fazerem a
 * coisa errada.
 */
export type EstadoDoPainel =
  /** Sem mensagem nenhuma: as três sugestões do cargo (AC-4.3.7). */
  | { readonly tipo: "vazio" }
  /** Conversa em andamento (pode ter passo de ferramenta visível). */
  | { readonly tipo: "conversando" }
  /** Uma recusa ou falha, com o código que decide o texto. */
  | { readonly tipo: "recusado"; readonly codigo: AssistantStreamErrorCode };

export interface TextoDaRecusa {
  readonly titulo: string;
  readonly corpo: string;
  /** `true` quando faz sentido a pessoa tentar de novo agora. */
  readonly podeTentarDeNovo: boolean;
}

/**
 * O texto de cada recusa.
 *
 * ⚠️ SEM TRAVESSÃO e sem "Ótima pergunta" — esta copy divide a tela com a voz
 * da D125, e uma interface que usa travessão ao lado de uma assistente que não
 * usa faz a voz dela parecer acidente em vez de escolha.
 */
export const TEXTO_DA_RECUSA: Record<AssistantStreamErrorCode, TextoDaRecusa> = {
  disabled: {
    titulo: "O assistente está desligado",
    corpo: "Ele foi desativado para toda a clínica. Quando voltar, aparece aqui de novo.",
    podeTentarDeNovo: false,
  },
  budget_exceeded: {
    titulo: "O assistente está de volta em breve",
    corpo:
      "Ele atingiu o limite de uso deste mês e está pausado. Nada mais do sistema foi afetado.",
    podeTentarDeNovo: false,
  },
  rate_limited_user: {
    /*
     * ☠️ "VOCÊ", e não "a clínica". É o balde individual, e a saída é esperar um
     * minuto. Culpar a clínica aqui manda a pessoa procurar o colega errado.
     */
    titulo: "Devagar um pouquinho",
    corpo: "Você mandou muitas mensagens seguidas. Espere um minutinho e tente de novo.",
    podeTentarDeNovo: true,
  },
  rate_limited_tenant: {
    /* E aqui é o oposto: o teto é da clínica, e esperar sozinha não resolve. */
    titulo: "A clínica está usando bastante o assistente agora",
    corpo:
      "Muitas pessoas da clínica mandaram mensagem ao mesmo tempo. Tente de novo em um minuto.",
    podeTentarDeNovo: true,
  },
  quota_exhausted: {
    titulo: "A franquia de mensagens do mês acabou",
    corpo:
      "A clínica usou todas as mensagens do plano neste mês. Ela volta na virada, e quem administra o plano pode aumentar o limite.",
    podeTentarDeNovo: false,
  },
  no_entitlement: {
    titulo: "O assistente não está disponível neste plano",
    corpo: "Confira a situação da assinatura em Ajustes, na aba Cobrança.",
    podeTentarDeNovo: false,
  },
  provider: {
    titulo: "Não consegui terminar",
    corpo: "Alguma coisa falhou no meio da resposta. Pode tentar de novo.",
    podeTentarDeNovo: true,
  },
  context_too_long: {
    /*
     * O `P6` chegando à tela. Diferente de `provider` porque a ação é outra:
     * tentar de novo NESTA conversa falha igual — o caminho é começar outra.
     */
    titulo: "Essa conversa ficou longa demais",
    corpo: "Comece uma conversa nova e me pergunte de novo. O histórico antigo continua salvo.",
    podeTentarDeNovo: false,
  },
  pedido_invalido: {
    /*
     * ☠️ A METADE DE PRODUTO DA D158, e é ela que muda o que a pessoa faz.
     *
     * `provider` diz "pode tentar de novo" — e num 400 permanente isso é um
     * convite a insistir para sempre, com o mesmo resultado. Foi o que a B421
     * teria causado: toda mensagem de ADMIN falhando idêntico, e a tela pedindo
     * mais uma.
     *
     * ⚠️ **A CULPA É NOSSA E O TEXTO DIZ ISSO.** Não é "você fez algo errado" —
     * a pessoa só perguntou. Sem essa frase, quem lê tenta reformular a pergunta
     * (que não muda nada) em vez de avisar alguém, e o defeito fica invisível
     * exatamente enquanto está acontecendo com todo mundo.
     *
     * ⛔ Sem detalhe do provedor: o status HTTP não é assunto de quem usa.
     */
    titulo: "Não consegui montar o pedido",
    corpo:
      "O problema é nosso, não seu — e tentar de novo agora daria no mesmo. Já registramos aqui; se for urgente, fale com o suporte.",
    podeTentarDeNovo: false,
  },
  surface_forbidden: {
    /*
     * ⚠️ NA PRÁTICA QUASE NINGUÉM VÊ ESTE TEXTO, e mesmo assim ele importa: o
     * botão que leva aqui não renderiza para quem não pode ver a superfície, e
     * quem chega é ou um cliente desatualizado, ou alguém chamando a rota na
     * mão. Os dois merecem uma frase que não os deixe no escuro.
     *
     * ⚠️ SEM JARGÃO E SEM ACUSAÇÃO (D125): nada de "403", "sem permissão para o
     * recurso" ou "acesso negado". A pessoa não fez nada de errado, e a régua da
     * voz é a de sempre — se a palavra não aparece na interface, não sai da boca
     * dela. E ela diz o que a pessoa PODE fazer, que é continuar perguntando.
     *
     * ⚠️ `podeTentarDeNovo: false`: repetir dá o mesmo desfecho. Sugerir a
     * retentativa aqui seria mandar a pessoa bater na mesma porta.
     */
    titulo: "Não consigo falar desses números",
    corpo: "Essa parte do sistema não está liberada para o seu acesso. Pergunte outra coisa que eu ajudo.",
    podeTentarDeNovo: false,
  },
  internal: {
    titulo: "Não consegui terminar",
    corpo: "Deu alguma coisa errada aqui. Pode tentar de novo.",
    podeTentarDeNovo: true,
  },
};

/**
 * O aviso da janela de retenção, na lista de histórico (AC-4.1.10).
 *
 * ⚠️ Ele existe porque a janela é CURTA (30 dias, D115) e porque descobrir pela
 * ausência é a pior forma de descobrir. Com 90 dias a purga era faxina de
 * fundo; com 30, ela é rotina visível, e a tela precisa avisar antes em vez de
 * o usuário procurar uma conversa que o produto apagou como prometeu.
 */
export const AVISO_DE_RETENCAO = "As conversas somem depois de 30 dias.";
