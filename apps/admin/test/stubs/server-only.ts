/**
 * Stub do pacote-marcador `server-only`.
 *
 * Espelha `apps/web/test/stubs/server-only.ts`, pela mesma razão: `server-only`
 * vem de dentro do `next` e não resolve fora do bundler dele. Sem este stub,
 * `lib/business-data-access.ts` — que é onde mora TODA a máquina de estado dos
 * avisos (400 × 422, publicar/arquivar, fail-closed da auditoria) — fica
 * intestável, e os casos alternativos da SPEC viram "confere à mão".
 *
 * O stub NÃO afrouxa a regra que o marcador existe para impor: quem garante que
 * `@repo/db` só é tocado por este módulo é o `scripts/check-admin-access.mjs`,
 * que roda no `lint` e continua valendo. Aqui ele só deixa o módulo carregar num
 * runner de Node.
 */
export {};
