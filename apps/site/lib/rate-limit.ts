/**
 * Rate-limit em memória (janela deslizante) para as rotas públicas do site.
 * Cópia deliberada de `apps/web/lib/rate-limit.ts`: os dois apps sobem
 * separados e um utilitário de 20 linhas não justifica um pacote. Suficiente
 * para uma instância; em produção multi-região, trocar por Upstash Redis sem
 * mudar o call-site.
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
 * IP do cliente a partir dos cabeçalhos de proxy. `x-forwarded-for` pode vir
 * com a cadeia inteira; o primeiro item é o cliente. Sem cabeçalho (dev
 * local), cai em "local" — todo mundo compartilha o mesmo balde, que é
 * exatamente o que se quer numa máquina só.
 */
export function clientIp(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]?.trim() || "local";
  return headers.get("x-real-ip")?.trim() || "local";
}
