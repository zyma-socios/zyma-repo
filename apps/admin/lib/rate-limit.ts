/**
 * Rate-limit em memória (janela deslizante) das server actions do painel.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * POR QUE O PAINEL PRECISA DISSO, se toda action já exige sessão + 2FA
 *
 * A `api_spec` do sprint 3 lista `429` para `listSupportTickets` e para
 * `replyToTicket`, e não era capricho: server action é endpoint HTTP como
 * qualquer outro, e o MESMO fluxo de suporte do lado da clínica já tem três
 * limitadores (`apps/web/lib/actions/support.ts`). O painel nunca portou o
 * módulo — o gate `verificar-seguranca:full` chamou isso de regressão de padrão,
 * e está certo.
 *
 * O agravante é o custo por chamada: cada resposta dispara um e-mail pelo
 * Resend. Sem teto, um laço de UI ou uma sessão comprometida queima a cota de
 * e-mail da empresa E bombardeia a caixa de entrada da clínica — o dano sai da
 * fronteira do produto.
 *
 * ⚠️ A CHAVE É O ADMIN, NUNCA O IP. O painel tem três pessoas atrás,
 * possivelmente da mesma rede; por IP, uma delas trabalhando esgotaria o teto
 * das outras duas. `ctx.adminUserId` vem de `requireAdminContext()`, que é
 * fail-closed — não há caminho anônimo para limitar.
 *
 * Cópia deliberada de `apps/web/lib/rate-limit.ts`, com a MESMA dívida
 * registrada: `Map` em memória vale para uma instância, e a troca prevista é
 * Upstash Redis (que tem free tier) sem mudar o call-site. Um segundo processo
 * serverless tem o próprio mapa, então o teto real é por instância — o que é
 * folgado para três operadores e insuficiente no dia em que não for.
 */
const hits = new Map<string, number[]>();

export function rateLimit(
  key: string,
  { max, windowMs }: { max: number; windowMs: number },
): boolean {
  const now = Date.now();
  const list = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (list.length >= max) {
    hits.set(key, list);
    return false;
  }
  list.push(now);
  hits.set(key, list);
  // Faxina ocasional para não crescer sem limite.
  if (hits.size > 5000) {
    for (const [k, v] of hits) {
      if (v.every((t) => now - t >= windowMs)) hits.delete(k);
    }
  }
  return true;
}

/**
 * Os tetos do suporte no painel — números diferentes dos do lado da clínica, e
 * de propósito.
 *
 * LEITURA é alta: navegar entre páginas, filtros e busca com debounce é uso
 * normal de quem passa a manhã na fila, e cada tecla que sobrevive ao debounce
 * é uma chamada. O piso existe só contra laço automatizado.
 *
 * ESCRITA é mais apertada que a do usuário (20 em 5 min) porque cada resposta
 * do painel manda um e-mail para FORA. Trinta em cinco minutos é mais do que
 * qualquer humano digita e ainda assim é um teto que uma automação estoura.
 *
 * MUDANÇA DE ESTADO/ATRIBUIÇÃO fica no meio: são cliques, não digitação, e
 * arrastar um seletor por engano não pode travar a tela.
 */
export const ADMIN_SUPPORT_LIST_LIMIT = { max: 180, windowMs: 60_000 } as const;
export const ADMIN_SUPPORT_REPLY_LIMIT = { max: 30, windowMs: 5 * 60_000 } as const;
export const ADMIN_SUPPORT_MUTATE_LIMIT = { max: 60, windowMs: 60_000 } as const;

/**
 * Os tetos dos CUPONS (Sprint 4). Números próprios, e mais apertados que os do
 * suporte em todas as três linhas — porque aqui cada chamada sai do produto.
 *
 * LEITURA (120/min) é folgada para um humano e menor que a do suporte (180) por
 * um motivo que não tem a ver com o painel: cada listagem é uma request na conta
 * Stripe INTEIRA, e a cota de API é compartilhada com o checkout dos clientes.
 * Um laço de UI aqui não degrada só a tela de cupons — degrada quem está
 * pagando. Somado ao backoff em leitura (`stripe-admin.ts`), um teto alto
 * multiplicaria o problema em vez de conter.
 *
 * ESCRITA (10 em 5 min) é o teto mais apertado do painel, e de longe. Criar
 * cupom não é digitação, é decisão comercial: dez em cinco minutos já é mais do
 * que qualquer sessão honesta de trabalho produz. E o custo de errar não é uma
 * linha a mais numa tabela — é desconto ativo em cobrança real, que continua
 * valendo para quem resgatar antes de alguém perceber.
 *
 * ⚠️ SÃO DOIS BALDES DE 10, NÃO UM DE 10 COMPARTILHADO. Esta constante é o VALOR
 * do teto; o balde é a CHAVE, e a chave é `cupom:${acao}:${adminUserId}`
 * (`lib/actions/coupons.ts:81`). Logo `criar` e `desativar` contam separado, e o
 * teto real de escrita por admin é 20 operações em 5 minutos.
 *
 * É deliberado — quem acabou de criar dez cupons e percebeu o erro precisa
 * conseguir desativar os dez, e um balde único faria o limitador travar
 * justamente a correção. Está escrito aqui porque a redação anterior ("vale para
 * criar E para desativar") se lia como balde único, e quem dimensionar o
 * limitador pelo docblock erraria o número pela metade. Unificar os baldes um
 * dia é decisão, não conserto: `cupons-sabotagem.test.ts` trava o comportamento
 * atual para que a mudança não passe em silêncio.
 *
 * RECONCILIAÇÃO (12/min) é a leitura mais CARA que o painel tem: uma chamada
 * varre até 500 promotion codes no Stripe (5 páginas de 100, por lado) e ainda
 * lê a `AdminAuditLog`. Doze por minuto é um teto que um humano abrindo a tela e
 * clicando "atualizar" nunca encosta, e que impede que a tela de planos vire um
 * varredor da conta Stripe.
 */
/**
 * A leitura da ficha do cliente (B96).
 *
 * ⚠️ TETO NOMEADO ONDE NÃO HAVIA NENHUM. `getClientTimeline` é chamada em TODA
 * abertura de ficha, junto do detalhe, e cada página da linha do tempo é uma
 * leitura nova — recarregar a aba num laço (F5 preso, script) multiplicava
 * consultas paginadas e linhas de auditoria sem nada segurando.
 *
 * 240/min é folgado de propósito: o painel é de três sócios e a navegação
 * legítima entre páginas do histórico é rápida. O balde existe para o laço, não
 * para a pessoa.
 */
export const ADMIN_CLIENT_READ_LIMIT = { max: 240, windowMs: 60_000 } as const;

export const ADMIN_COUPON_LIST_LIMIT = { max: 120, windowMs: 60_000 } as const;
export const ADMIN_COUPON_WRITE_LIMIT = { max: 10, windowMs: 5 * 60_000 } as const;
export const ADMIN_COUPON_RECONCILE_LIMIT = { max: 12, windowMs: 60_000 } as const;

/**
 * A frase do 429. Uma só, e no plural do ato — quem bate no teto num painel
 * interno não precisa saber qual dos limitadores foi, precisa saber que é
 * temporário e que nada se perdeu.
 */
export const ADMIN_RATE_LIMIT_MSG =
  "Muitas ações seguidas. Espere alguns instantes e tente de novo.";
