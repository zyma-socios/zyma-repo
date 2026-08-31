import "server-only";
import { prisma, Prisma } from "@repo/db";

/**
 * Gravação da trilha de auditoria do Admin (US4, Feature 3.3).
 *
 * ─────────────────────────────────────────────────────────────────────────
 * POR QUE ESTE ARQUIVO PODE TOCAR `@repo/db`
 *
 * O guard `scripts/check-admin-access.mjs` proíbe `@repo/db` fora de
 * `lib/business-data-access.ts`. Este arquivo é uma EXCEÇÃO registrada lá (com
 * motivo): ele NÃO lê dado de negócio — só grava a linha de auditoria. É a
 * contrapartida obrigatória de cada leitura, então precisa do cliente base.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * FAIL-CLOSED (US4)
 *
 * `recordAdminAudit` NÃO engole o erro. Se a gravação falhar, a exceção sobe
 * para a função de leitura que a chamou — e essa função, por chamar o audit
 * ANTES de devolver o dado, não devolve nada. A regra é literal: "sem
 * auditoria, sem dado". Um `try/catch` silencioso aqui quebraria justamente a
 * garantia que a tabela existe para dar.
 *
 * O cliente é o `prisma` BASE do `@repo/db` (o Admin roda fora do RLS por
 * natureza, D5). `AdminAuditLog` não tem RLS.
 */

/**
 * Ações auditáveis conhecidas. É um union tipado de propósito: um `action`
 * digitado errado ("client.view" em vez de "client.viewed") viraria uma linha
 * de auditoria órfã, que ninguém encontra depois filtrando por ação. Sprints
 * seguintes ACRESCENTAM aqui (ex.: "entitlement.overridden",
 * "plan.price_changed") — não passam string crua.
 */
export type AdminAuditAction =
  | "organizations.listed"
  | "client.viewed"
  | "usage.viewed"
  | "entitlements.viewed"
  | "entitlement.overridden"
  // Catálogo de planos (Sprint 6 / US7): leitura do catálogo e as duas escritas
  // comerciais globais (preço sincronizado com o Stripe; capacidade do plano).
  | "plans.viewed"
  | "plan.price_changed"
  | "plan.entitlement_changed"
  // Dashboard "Início" (redesign): leitura agregada de TODAS as clínicas
  // (custo de IA do mês, novos clientes, MRR, planos ativos, série mensal).
  | "dashboard.viewed"
  // Avisos de plataforma (Sprint 2). As quatro escritas ficam separadas de
  // propósito: "publicado" é o ato que alcança a base inteira de clientes, e
  // achatá-lo num "updated" genérico tiraria da trilha justamente a linha que
  // alguém vai procurar primeiro. Enquanto o painel não tiver RBAC (DIV1),
  // saber QUEM publicou é a única mitigação real de um admin comprometido
  // mandando link de phishing para todas as clínicas de uma vez.
  | "announcements.listed"
  | "announcement.created"
  | "announcement.updated"
  | "announcement.published"
  | "announcement.archived"
  // Controle do suporte (Sprint 3). Cinco ações, e o corte entre elas é o que
  // uma investigação vai querer filtrar: LER A FILA é rotina (uma linha por
  // abertura da tela, inclusive por tecla digitada na busca), enquanto ABRIR UM
  // CHAMADO é ler o texto de uma clínica específica — que pode conter dado de
  // paciente digitado apesar do aviso. Achatar as duas num "support.viewed"
  // afogaria a segunda no volume da primeira.
  //
  // ⚠️ O metadata NUNCA leva assunto nem corpo, nas cinco. São os dois campos de
  // texto livre do chamado, e a `AdminAuditLog` é append-only e vive para
  // sempre: copiar PHI para lá é criar uma cópia que ninguém consegue apagar.
  // Vai o `ticketId`, que é um cuid opaco, e o `tenantId` como alvo.
  //
  // ⚠️ Os nomes divergem do atalho da `api_spec` ("support.listed"): são
  // `queue_listed` e `ticket_viewed`, como o dono especificou na abertura deste
  // sprint. Registrado aqui para quem cruzar as duas fontes não achar que é
  // esquecimento.
  | "support.queue_listed"
  | "support.ticket_viewed"
  | "support.replied"
  | "support.status_changed"
  | "support.assigned"
  // Cupons (Sprint 4, D51). Cinco ações, e o corte entre elas segue a mesma
  // régua do suporte: separa o que é ROTINA do que é ATO.
  //
  // `coupons.viewed` é rotina (uma linha por abertura da seção de cupons, e
  // outra por página do cursor). `coupon.created` e `coupon.deactivated` são
  // atos que mexem em COBRANÇA REAL — achatá-los num "coupon.changed" tiraria
  // da trilha a diferença entre "alguém criou 50% de desconto" e "alguém
  // fechou a porta", que são o oposto uma da outra em consequência.
  //
  // ⚠️ `coupon.created` é a ÂNCORA DA RECONCILIAÇÃO, não só um registro. D51
  // dispensou a tabela local, então esta linha é o ÚNICO lugar do nosso lado
  // que sabe que um cupom nasceu aqui: `listOrphanCoupons` cruza o
  // `metadata.couponId` daqui contra o que o Stripe tem com
  // `metadata.origem = "admin"`. Mudar o nome da ação, ou parar de gravar o
  // `couponId` no metadata, cega a reconciliação inteira em silêncio.
  //
  // `coupons.reconciliation_viewed` fica separada de `coupons.viewed` porque é
  // uma leitura de natureza diferente: varre até 500 promotion codes no Stripe
  // E lê a própria `AdminAuditLog` (a primeira leitura dela no painel). Saber
  // com que frequência alguém foi conferir órfãos é justamente o que uma
  // investigação de cupom fantasma vai querer olhar primeiro.
  //
  // `coupon.creation_partial` é a QUINTA, e nasceu do gate `testar-sistema`.
  // `createStripeCoupon` são DUAS escritas (Coupon, depois Promotion Code);
  // quando a segunda falha, o Coupon fica na conta — a operação MUDOU a conta de
  // cobrança e, até esta linha existir, deixava rastro só em `console.error`, que
  // não se consulta nem se filtra por ação.
  //
  // ⚠️ LITERAL PRÓPRIA, e o corte é o ponto. Reusar `coupon.created` faria o
  // `couponId` do cupom parcial entrar em `readCouponCreationIds()` e sumir do
  // cruzamento da reconciliação: a linha ESCONDERIA o defeito em vez de
  // registrá-lo. Separada, o cupom parcial continua órfão aos olhos do
  // cruzamento (lado `sem_codigo` de `listStripeCouponsByOrigin`) E tem trilha.
  //
  // ⚠️ Quem escrever consulta de auditoria de cupom precisa lembrar das DUAS:
  // filtrar só por `coupon.created` responde "o que nasceu inteiro", não "o que
  // a operação de criar produziu na conta".
  | "coupons.viewed"
  | "coupons.reconciliation_viewed"
  | "coupon.created"
  | "coupon.creation_partial"
  | "coupon.deactivated"
  // Suspensão de clínica (Sprint 8, D61-D66). TRÊS literais, e o corte segue a
  // mesma régua do cupom: o ato, o desfazer, e o meio-caminho.
  //
  // `tenant.suspended` é a ação mais destrutiva do painel — corta o acesso de uma
  // clínica inteira ao próprio prontuário E pausa a cobrança dela. O metadata
  // leva o CÓDIGO do motivo (enum fechado, D62), o `caseRef` quando houver, e o
  // `stripeSubId` pausado. NUNCA prosa: esta trilha é append-only e vive para
  // sempre, então um campo de texto livre aqui é um registro permanente escrito
  // no calor de uma suspensão — e o lugar mais provável para alguém digitar nome
  // de paciente sem perceber.
  //
  // ⚠️ `tenant.suspension_partial` é a literal que o B70 ensinou a existir, e
  // aqui o estado que ela registra é o pior dos dois lados: o Stripe JÁ pausou a
  // cobrança e a gravação do nosso lado falhou. A clínica fica COM acesso e SEM
  // ser cobrada — divergência que não aparece em tela nenhuma, porque a tela lê
  // o nosso banco, e no nosso banco a suspensão não existe. Sem esta linha o
  // rastro seria só um `console.error`, que não se filtra por ação.
  //
  // Reusar `tenant.suspended` para o caso parcial seria pior que não registrar:
  // faria a trilha AFIRMAR uma suspensão que o produto não tem.
  //
  // O meio-caminho tem DOIS sentidos, e `metadata.etapa` os separa:
  //   • `etapa: "banco"` — o Stripe pausou com CERTEZA e a gravação falhou;
  //   • `etapa: "stripe"` — o `update` pode ter aplicado e a resposta se perdeu
  //     (timeout, queda). Aí `cobrancaPausada` é a string `"indeterminado"`, e
  //     não um booleano: é a única resposta honesta, porque a informação que
  //     diria sim ou não é justamente a que não chegou.
  //
  // ⚠️ `tenant.suspension_notice` existe porque o aviso NÃO É fail-closed, e não
  // pode ser: com uma única conta de admin a lista de destinatários é vazia, e
  // derrubar a suspensão porque o e-mail não saiu trocaria um problema de
  // comunicação por um de acesso. Só que o oposto — engolir a falha em silêncio —
  // deixava a única mitigação que existe hoje contra "agir no escuro" (não há
  // papéis no painel) sem forma de auditar se ela funcionou.
  //
  // Esta linha registra o QUE FOI ENVIADO: quantos e-mails saíram para a clínica,
  // quantos para os outros admins, e o erro quando algum lote falhou. É uma linha
  // SEPARADA de `tenant.suspended` porque aquela commita na transação, antes de
  // qualquer envio — cravar o resultado do e-mail nela seria impossível sem
  // afirmar o futuro.
  // Leitura da linha do tempo (Sprint 10). É VISITA, não fato — e por isso ela
  // não aparece na própria aba que a gera, o que evitaria o absurdo de abrir o
  // histórico e ver "alguém abriu o histórico" como primeiro item.
  | "client.timeline_viewed"
  // Leitura do histórico de COBRANÇA (Sprint 14). Também visita, pelo mesmo
  // motivo — mas registrada com literal PRÓPRIA, e isso não é detalhe: numa
  // denúncia de cobrança duplicada, "quem do painel abriu o dinheiro deste
  // cliente, e quando" é uma pergunta diferente de "quem abriu a ficha".
  | "client.charges_viewed"
  | "tenant.suspended"
  | "tenant.suspension_partial"
  | "tenant.suspension_notice"
  // A varredura da B83, e ela é literal PRÓPRIA pelo mesmo motivo que a de
  // cupons: reconciliação lê a conta INTEIRA do Stripe — cross-tenant, sem alvo
  // — e misturá-la com `tenant.suspended` faria a trilha de uma clínica
  // específica ganhar linhas de uma varredura que não era sobre ela.
  | "tenant.suspension_reconciliation_viewed"
  | "tenant.reactivated"
  // Financeiro DA ZYMA (Sprint 9, D68). Dado da EMPRESA — nenhuma destas leva
  // `targetTenantId`, e a ausência é informação: se um dia aparecer uma linha
  // de finanças com alvo de clínica, alguma coisa se misturou.
  //
  // `finance.revenue_imported` é a IMPORTAÇÃO, não a receita: ela registra
  // quantas faturas viraram lançamento e quantas já existiam. O `externalRef`
  // impede a duplicata no banco; esta linha é como se descobre que alguém
  // tentou.
  | "finance.revenue_imported"
  | "finance.entry_created"
  | "finance.entry_voided"
  | "finance.payout_recorded"
  // ⚠️ `cost_rule_set`, e nunca `cost_rule_changed`: a regra de custo é
  // VERSIONADA. Mudar o custo não edita a linha de agosto — cria uma nova, com
  // o mês a partir do qual vale. O verbo no nome da ação carrega essa diferença,
  // e quem ler a trilha em janeiro precisa dela para não procurar um UPDATE que
  // nunca existiu (Sprint 12).
  | "finance.cost_rule_set"
  // A LEITURA da tela de custos. Ela existe pelo mesmo motivo que
  // `finance.viewed`: o painel não tem papéis, e o `SEGURANCA-ADMIN.md`
  // registra a trilha como a única mitigação que existe hoje contra agir no
  // escuro. Faltava justamente na tela do número que decide o rateio entre
  // sócios — as outras treze telas do painel gravam (B240).
  | "finance.costs_viewed"
  // ⚠️ `cash_balance_reported`, e nunca `cash_balance_updated`: o saldo é
  // APPEND-ONLY como o livro-caixa. Informar de novo cria linha nova e a
  // anterior fica — é a série que mostra se o caixa cresce ou mingua, que é a
  // pergunta por trás de "quanto tenho". O verbo carrega isso, pelo mesmo
  // motivo do `cost_rule_set` (Sprint 13).
  //
  // O metadata leva `observedAt` SEPARADO de `createdAt`: conferir o extrato de
  // sexta na segunda produz um saldo de sexta, e a trilha precisa distinguir
  // "quando o dinheiro estava lá" de "quando alguém digitou".
  | "finance.cash_balance_reported"
  | "finance.viewed"
  // Custo MEDIDO de IA (SPEC-ASSISTENTE-IA sprint 7, D110/D111/D116). DUAS
  // literais, e o corte é o mesmo dos cupons e do suporte: rotina × ato.
  //
  // `ai_spend.viewed` é rotina — uma linha por abertura de `/financeiro/ia` e
  // por troca de período. É a leitura que atravessa TODAS as clínicas (papel com
  // BYPASSRLS), então saber quem foi olhar o consumo da base inteira, e quando,
  // é exatamente o que uma investigação vai querer primeiro. O metadata leva só
  // o `period`.
  //
  // ⚠️ A leitura por clínica NÃO ganha literal nova: o `Medido` da ficha
  // (AC-7.2.1) entra dentro de `client.viewed`, que já é gravada ao abrir a
  // página, e a coluna da lista dentro de `organizations.listed`. Uma linha por
  // bloco da mesma tela afogaria a trilha no mesmo volume que o corte do suporte
  // existe para evitar.
  //
  // `ai_price.created` é o ato, e é APPEND-ONLY dos dois lados: não existe
  // `ai_price.updated` nem `ai_price.deleted` porque o `zyma_admin` não tem
  // `UPDATE` nem `DELETE` em `AiModelPrice` (grant-admin-write.sql:404). Se um
  // dia aparecer uma dessas literais aqui, é sinal de que alguém afrouxou o
  // GRANT — não de que a trilha ficou mais completa. O metadata leva provider,
  // model, a vigência e a ORIGEM da cotação ('ptax' ou 'manual'), que é o que
  // torna o número auditável (AC-7.1.6).
  | "ai_spend.viewed"
  | "ai_price.created"
  // Consumo de assinaturas ICP-Brasil (SPEC-ICP-CERTILLION sprint 5, feature
  // 5.2). Rotina, na régua de `ai_spend.viewed`: uma linha por leitura da
  // página de consumo (e por troca de período). É a PRIMEIRA leitura de
  // `SignatureAttempt` pelo painel — cross-tenant, papel com BYPASSRLS — então
  // "quem foi olhar o consumo de assinaturas da base inteira, e quando" precisa
  // de literal própria para ser filtrável. O metadata leva `period` e o `alvo`
  // ("kpis" ou "por-tenant": são duas leituras independentes, porque a falha de
  // um widget não pode derrubar o outro — AC-5.2.3). Sem `targetTenantId`: a
  // leitura é da instalação inteira, como toda linha `*_spend.viewed`.
  | "signature_consumption.viewed";

export interface RecordAdminAuditInput {
  /** Identidade do admin (de `requireAdminContext`) — quem fez a ação. */
  adminUserId: string;
  action: AdminAuditAction;
  /** Clínica alvo; `null`/ausente = ação sem alvo único (ex.: listar). */
  targetTenantId?: string | null;
  /** Contexto estruturado (filtros, valores antigo/novo). Sempre JSON. */
  metadata?: Prisma.InputJsonValue;
}

/**
 * Grava UMA linha imutável em `AdminAuditLog`. Propaga o erro em caso de falha
 * (fail-closed) — ver o cabeçalho.
 *
 * `db` opcional é o cliente de transação (`$transaction`): passá-lo faz a linha
 * de auditoria commitar JUNTO da mutação que a acompanha (US5, Feature 5.1),
 * atômico. Sem ele, cai no `prisma` base — o caminho das leituras, onde a
 * auditoria antecede o dado e não há mutação a casar. Tanto o cliente base
 * quanto o de transação expõem `adminAuditLog.create`, então a assinatura serve
 * aos dois sem duplicar o gravador de auditoria.
 */
export async function recordAdminAudit(
  input: RecordAdminAuditInput,
  db: Prisma.TransactionClient = prisma,
): Promise<void> {
  await db.adminAuditLog.create({
    data: {
      adminUserId: input.adminUserId,
      action: input.action,
      targetTenantId: input.targetTenantId ?? null,
      // `undefined` deixa a coluna como NULL (Json?); um objeto vira JSONB.
      metadata: input.metadata,
    },
  });
}
