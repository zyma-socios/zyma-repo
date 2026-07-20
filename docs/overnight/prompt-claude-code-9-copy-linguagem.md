# Prompt Claude Code — Épico 9 (Onda 2): Copywriting geral + linguagem neutra de gênero

> Rode na raiz do repo (base: `dev`), branch `feat/copy-linguagem`, **depois do Épico 10 (site institucional)** — para revisar as páginas novas também. Contexto obrigatório: `docs/overnight/02-regras-de-negocio.md` §6-bis (labels oficiais e exemplos de reescrita — é a fonte de verdade).

## Decisões já tomadas (não reabrir)
- **Enums internos NÃO mudam** (MEDICO/SECRETARIA/ADMIN, tabelas, actions, RLS). Só texto visível.
- Labels oficiais: MEDICO → "Profissional de saúde" · SECRETARIA → "Recepção" · ADMIN → "Gestão" · composto → "Gestão + Profissional de saúde". Fonte única: `TEAM_ROLE_LABEL`/`memberRoleLabel` em `packages/contracts/src/team.ts`.
- **Zero travessão (—) em texto de UI**. Reescrever com vírgula, dois-pontos, parênteses ou frases separadas — NUNCA trocar por hífen solto. Travessão em código/comentário/docs pode ficar.
- `apps/web/lib/legal-terms.ts` **NÃO se mexe** (texto jurídico; pendências são do advogado). `packages/core/src/adapters/prompt.ts` (prompt do LLM) não é UI: ajustar apenas se citar gênero desnecessariamente, sem alterar semântica clínica.
- Tagline: "O médico é o autor" → "A autoria é sempre do profissional" (site e app).

## Definition of Done
- [ ] `pnpm lint && pnpm check-types && pnpm build` verdes; vitest passando (incl. snapshots/testes que citem labels — atualizar).
- [ ] Grep final `\bsecretári` e `\bmédic[oa]` em strings de UI de apps/web + apps/site retorna zero (exceções permitidas: legal-terms.ts, seed/testes, comentários, "Profissional de saúde" etc. já neutros).
- [ ] Grep final de `—` (U+2014) em JSX/strings de UI de apps/web + apps/site retorna zero (comentários/docs fora).
- [ ] Passada de copy completa nos dois apps: botões verbo-primeiro, erros acionáveis, capitalização de frase consistente, sem redundância ("Clique aqui para..."), microcopy dos empty states úteis.
- [ ] Nada de mudança funcional: diff é só de strings/labels (e testes correspondentes).

## Mapa do trabalho (levantado por auditoria — conferir com grep, números aproximados)
**Gênero:**
- `packages/contracts/src/team.ts` — `TEAM_ROLE_LABEL` (fonte; mudar aqui propaga para badges/selects de `team-client.tsx` e `accept-invitation/[id]`).
- `apps/web/components/ajustes/team-client.tsx` — "Convide sua secretária...", "Convidar secretária", "Convide médicos, secretárias e administradores...".
- `apps/web/components/ajustes/plan-picker.tsx` e `apps/site/components/pricing.tsx` — "Secretárias ilimitadas...", "1 médico(a)", "Até {n} médicos inclusos", "Médico extra", "{n} secretária grátis".
- `apps/web/app/(app)/ajustes/cobranca/page.tsx` (13 hits) — "Médicos na clínica", "A clínica tem mais médicos do que...", "Assinatura por médico/mês".
- `apps/web/app/(onboarding)/onboarding/page.tsx` — "Sou médico(a) e atendo sozinho(a) ou com secretária.", placeholder "Consultório Dr. Silva".
- `apps/web/lib/actions/team.ts` (11) e `apps/web/app/(app)/financeiro/page.tsx` (10) — mensagens/labels ("Todos os médicos" → "Todos os profissionais", aria-labels).
- `apps/web/components/financeiro/finance-client.tsx` (5), `apps/site/app/page.tsx` (6 — "o médico é o autor..."), `apps/web/app/(auth)/signup/page.tsx` (placeholder "Dra. Ana Souza" → "Ana Souza").
- Seed `packages/db/prisma/seed.ts` ("Dra. Ana Souza") — opcional, baixa prioridade.
**Travessões (maiores concentrações):** `apps/site/app/page.tsx` (16), `apps/web/app/(app)/ajustes/cobranca/page.tsx` (12), `components/scribe/session-client.tsx` (13), `scribe/recorder.tsx` (8), `dashboard/patients/import-wizard.tsx` (7), `(onboarding)/onboarding` e `(app)/page.tsx` (6 cada), `ajustes/plan-picker.tsx` (5) + cauda longa (~150 no web, 26 no site).

## Passos
1. Labels: atualizar `TEAM_ROLE_LABEL`/`memberRoleLabel` + `CLINIC_PROFILE_LABEL` se citar gênero; rodar testes.
2. Varredura de gênero arquivo a arquivo (lista acima + grep completo), aplicando as reescritas oficiais de §6-bis; onde não houver reescrita pronta, seguir o princípio "função, não pessoa".
3. Varredura de travessões (grep `—` em .tsx/.ts de apps/web e apps/site, filtrando strings de UI) com reescrita natural, um commit por área (scribe, ajustes, site...).
4. Passada de qualidade de copy nos fluxos principais (auth/onboarding → agenda → consulta/revisão → documentos → cobrança → financeiro → site completo): ajustar o que soar robótico, redundante ou vago. NÃO inventar features nem prometer nada novo no site.
5. Verificação: greps do DoD zerados, build, screenshots dos textos-chave (onboarding, planos, convite) no relatório, lista de qualquer string ambígua deixada para decisão humana.
