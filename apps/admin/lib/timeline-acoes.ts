import type { AdminAuditAction } from "./admin-audit";

/**
 * Quais ações da trilha do painel são FATO sobre um cliente (Sprint 10).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * POR QUE ESTE ARQUIVO EXISTE SEPARADO
 *
 * Das literais de `AdminAuditAction`, quase metade é LEITURA: `client.viewed`,
 * `usage.viewed`, `dashboard.viewed`, `organizations.listed`… A `AdminAuditLog`
 * grava todas de propósito — quem olhou o quê é a pergunta que uma auditoria de
 * acesso faz.
 *
 * Mas a linha do tempo do cliente responde OUTRA pergunta: "o que aconteceu com
 * esta clínica". Numa aba que mistura as duas, cada vez que alguém abre a ficha
 * nasce uma linha "Fulano visualizou o cliente" — e em uma semana a aba tem
 * cinquenta linhas de visita para cada fato real. Ninguém lê mais nada, e o
 * registro que ia servir numa denúncia vira scroll.
 *
 * O corte é esse: FATO entra, VISITA não.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ É EXAUSTIVO DE PROPÓSITO — E ISSO É O MECANISMO, NÃO BUROCRACIA
 *
 * `Record<AdminAuditAction, ...>` sem chave opcional: o TypeScript recusa
 * compilar quando uma literal nova entra em `AdminAuditAction` e não é
 * classificada aqui. Um `Set` de ações permitidas não teria essa propriedade —
 * a ação nova simplesmente não apareceria, em silêncio, e ninguém descobriria
 * até alguém perguntar por que a suspensão de terça não está na aba.
 *
 * O teste em `timeline-acoes.test.ts` fecha o outro lado: nenhuma ação de
 * leitura pode estar marcada como fato.
 */

/**
 * `"fato"` = aconteceu alguma coisa com esta clínica, e alguém vai querer saber.
 * `"visita"` = alguém do painel olhou. Fica na trilha, fora da linha do tempo.
 * `"global"` = não é sobre um cliente (preço de plano, aviso, cupom). Não tem
 *   `targetTenantId`, então nem chegaria à query — está aqui para o
 *   exaustivo do TypeScript ter uma resposta em vez de uma exceção.
 */
export type ClasseDaAcao = "fato" | "visita" | "global";

export const CLASSE_DA_ACAO: Record<AdminAuditAction, ClasseDaAcao> = {
  /* ── Visitas: ficam na trilha, fora da aba ──────────────────────────── */
  "organizations.listed": "visita",
  "client.viewed": "visita",
  "usage.viewed": "visita",
  "entitlements.viewed": "visita",
  "plans.viewed": "visita",
  "dashboard.viewed": "visita",
  "announcements.listed": "visita",
  "support.queue_listed": "visita",
  "support.ticket_viewed": "visita",
  "coupons.viewed": "visita",
  "coupons.reconciliation_viewed": "visita",
  /* Varredura da conta INTEIRA do Stripe (B83): cross-tenant, sem alvo. É
     "visita" e não "global" porque quem a dispara é uma pessoa do painel
     olhando — e a trilha existe para responder QUEM olhou o dinheiro de
     quem, ainda que a resposta seja "de todo mundo de uma vez". */
  "tenant.suspension_reconciliation_viewed": "visita",
  "client.timeline_viewed": "visita",
  /*
   * Sprint 14. Visita, e a razão é a mesma da linha acima levada ao extremo:
   * abrir a aba de cobrança para investigar uma denúncia criaria uma linha "o
   * histórico de cobrança foi aberto" DENTRO da própria investigação. O dado
   * continua na `AdminAuditLog`, que é onde uma auditoria de acesso o procura.
   */
  "client.charges_viewed": "visita",

  /* ── Globais: não são sobre um cliente ──────────────────────────────── */
  "plan.price_changed": "global",
  "plan.entitlement_changed": "global",
  "announcement.created": "global",
  "announcement.updated": "global",
  "announcement.published": "global",
  "announcement.archived": "global",
  "coupon.created": "global",
  "coupon.creation_partial": "global",
  "coupon.deactivated": "global",
  /*
   * Financeiro DA ZYMA (Sprint 9). "global" no sentido mais literal que esta
   * lista tem: não é sobre um cliente, é sobre a EMPRESA. Nenhuma delas leva
   * `targetTenantId`, então nem chegariam à query da linha do tempo — estão
   * aqui porque o `Record` é exaustivo, e foi ele que exigiu esta decisão no
   * momento em que as literais nasceram. É o mecanismo funcionando.
   */
  "finance.revenue_imported": "global",
  "finance.entry_created": "global",
  "finance.entry_voided": "global",
  "finance.payout_recorded": "global",
  "finance.cost_rule_set": "global",
  "finance.costs_viewed": "global",
  "finance.cash_balance_reported": "global",
  "finance.viewed": "global",
  /*
   * Custo de IA (sprint 7 da SPEC-ASSISTENTE-IA). As duas são `global` pela
   * mesma razão das linhas de finanças acima: é dinheiro da EMPRESA, não fato
   * sobre uma clínica.
   *
   * ⚠️ `ai_spend.viewed` é a que engana. Ela LÊ o consumo de todas as clínicas,
   * então é tentador classificá-la como "visita" (como a reconciliação do
   * Stripe, que também é cross-tenant). A diferença é o que a aba do CLIENTE
   * faria com ela: nenhuma das duas tem `targetTenantId`, mas "visita" carrega a
   * promessa de que existe um cliente de quem se visitou a ficha — e aqui não
   * existe. O painel de IA não é a ficha de ninguém. A trilha de acesso continua
   * completa na `AdminAuditLog`, que é onde uma auditoria de acesso a procura.
   */
  "ai_spend.viewed": "global",
  "ai_price.created": "global",
  /*
   * Consumo de assinaturas ICP-Brasil (sprint 5 do ICP, 5.2). `global` pela
   * régua exata da `ai_spend.viewed` acima: leitura cross-tenant do custo da
   * EMPRESA, sem cliente de quem se visitou a ficha — o painel de consumo não
   * é a ficha de ninguém.
   */
  "signature_consumption.viewed": "global",

  /* ── Fatos sobre A CLÍNICA ──────────────────────────────────────────── */
  "entitlement.overridden": "fato",
  "tenant.suspended": "fato",
  "tenant.reactivated": "fato",
  /*
   * O meio-caminho entra, e é o que mais importa entrar.
   *
   * `tenant.suspension_partial` marca a divergência entre o Stripe e o nosso
   * banco — a clínica ficou num estado que nenhuma tela mostra. Se existe um
   * lugar onde alguém vai procurar por que a cobrança não bate, é aqui.
   */
  "tenant.suspension_partial": "fato",
  /*
   * ⚠️ `tenant.suspension_notice` fica de FORA, e a escolha é discutível.
   *
   * Ela registra se o aviso da suspensão saiu, e isso é operação nossa — não
   * fato da clínica. Duplicaria cada suspensão em duas linhas, com a segunda
   * dizendo "o e-mail saiu para 1 pessoa", que é informação de plantão. O dado
   * continua na trilha e continua consultável; ele só não disputa espaço com o
   * que a clínica fez.
   */
  "tenant.suspension_notice": "visita",
  "support.replied": "fato",
  "support.status_changed": "fato",
  "support.assigned": "fato",
};

/** As ações que a linha do tempo lê. Derivada, nunca escrita à mão. */
export const ACOES_DA_TIMELINE: AdminAuditAction[] = (
  Object.keys(CLASSE_DA_ACAO) as AdminAuditAction[]
).filter((a) => CLASSE_DA_ACAO[a] === "fato");
