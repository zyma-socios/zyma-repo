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
 * A frase do 429. Uma só, e no plural do ato — quem bate no teto num painel
 * interno não precisa saber qual dos limitadores foi, precisa saber que é
 * temporário e que nada se perdeu.
 */
export const ADMIN_RATE_LIMIT_MSG =
  "Muitas ações seguidas. Espere alguns instantes e tente de novo.";
