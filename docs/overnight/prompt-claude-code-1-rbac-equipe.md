# Prompt Claude Code — Épico 1: RBAC fechado + Gestão de equipe + Perfis de onboarding

> **Rev. 2 (20/07 manhã)**: inclui os perfis de conta no onboarding (`02-regras-de-negocio.md` §3.0 — decisão nova do Zyma).
>
> Rode na raiz do repo, em branch `feat/rbac-equipe`. Contexto obrigatório: `docs/overnight/01-estado-atual.md` (§2 furos), `docs/overnight/02-regras-de-negocio.md` (§3.0 perfis + §3.1 matriz oficial), `docs/arquitetura-mvp.md` (§9). **Este épico vem PRIMEIRO: destrava multi-usuário (pré-requisito dos planos com vários médicos) e fecha furos de segurança.**
>
> ⚠️ **Pré-check P0:** confirme que o `DATABASE_URL` de runtime usa role sem BYPASSRLS (`zyma_app`), não `neondb_owner` (ver `docs/plano-execucao-mvp.md` P0). Se ainda for owner, PARE e avise — não é você que rotaciona credencial.

## Decisões já tomadas (não reabrir)
- Matriz oficial de permissões = `02-regras-de-negocio.md` §3.1. Divergência matriz×código se resolve assim: MEDICO **ganha** `patient.create` (atualizar `lib/permissions.ts`); todos os outros furos corrigem o **código**.
- ADMIN não-médico **não abre conteúdo clínico** de prontuário (lê metadados).
- Enforcement continua server-side por checagem de `ctx.role` — mas **centralizado**: criar helper `can(role, resource, action)` em `apps/web/lib/permissions.ts` que lê a matriz (`statement`), e substituir as checagens ad-hoc espalhadas. UI continua escondendo via `nav.ts`.
- Papel composto ("ADMIN,MEDICO") continua válido; resolução de papel efetivo permanece a de `app-context.ts` (primeiro segmento válido) para exibição, mas `can()` deve considerar TODOS os segmentos do `member.role`.

## Definition of Done
- [ ] `pnpm lint && pnpm check-types && pnpm build` verdes; testes vitest existentes passando.
- [ ] `discardSession` bloqueia SECRETARIA (`assertCanRecord` em `lib/actions/scribe.ts:379`).
- [ ] `getDocumentUrl` exige MEDICO/ADMIN (`lib/actions/documents.ts:96`).
- [ ] `api/deepgram/token` e `api/consulta/[id]/stream` checam assinatura ativa do tenant (reusar `getSubscription` + `isSubscriptionActive`; 402/403 JSON, sem redirect).
- [ ] `/ajustes/usuarios` funcional (ADMIN): listar, convidar, reenviar, cancelar, trocar papel, remover.
- [ ] `/accept-invitation/[id]` ponta a ponta: convite por e-mail → aceite (logado e não-logado) → membro na clínica com papel certo → `syncSeatQuantity` disparado.
- [ ] Guard-rails: não remover a si mesmo; não remover/rebaixar o último ADMIN.
- [ ] Onboarding com perfil (§3.0): CONSULTORIO → criador vira `ADMIN,MEDICO`; CLINICA + "você atende?" → `ADMIN,MEDICO` ou `ADMIN`; perfil salvo em `organization.metadata`; CRM pedido quando o criador recebe MEDICO.
- [ ] `AuditLog` em toda mutação de equipe (`team.invited`, `team.role_changed`, `team.removed`...).
- [ ] Limpeza: ramo redundante do 2º fator em `lib/actions/share.ts:160-163`; entrada obsoleta `api/share` no matcher de `proxy.ts`.

## Passo 1 — Helper `can()` + matriz
- `lib/permissions.ts`: adicionar `patient.create` a MEDICO; exportar `type Resource`, `type ActionOf<R>` e `can(memberRole: string, resource, action): boolean` (parseia CSV do `member.role`, une permissões dos papéis). Teste unitário do `can()` (casos: composto, SECRETARIA×prontuario, MEDICO×patient.create).
- `app-context.ts`: expor `ctx.memberRole` (string crua CSV) além do `role` de exibição, para o `can()`.

## Passo 2 — Corrigir furos nas actions/rotas
- `lib/actions/scribe.ts` `discardSession`: `assertCanRecord(ctx)`.
- `lib/actions/documents.ts` `getDocumentUrl`: bloquear SECRETARIA (mesma mensagem de erro do `issueDocument`).
- `app/api/deepgram/token/route.ts` e `app/api/consulta/[id]/stream/route.ts`: após resolver sessão+tenant, `const sub = await getSubscription(tenantId)`; se `!isSubscriptionActive(sub?.status)` (e Stripe configurado — manter comportamento dev-aberto de `lib/billing.ts`) → `Response.json({error:"assinatura_inativa"}, {status:402})`. Extrair essa checagem para função `assertActiveSubscriptionApi(tenantId)` em `lib/billing.ts`.
- Migrar as checagens ad-hoc existentes (`assertCanRecord`, `assertCanManageColumns`, checks de SECRETARIA/ADMIN em actions) para `can()` — sem mudar comportamento além do especificado.

## Passo 3 — Gestão de equipe (`/ajustes/usuarios`)
- Página server (`app/(app)/ajustes/usuarios/page.tsx`, force-dynamic, ADMIN — redirect `/` como em `ajustes/page.tsx`): lista membros (nome, e-mail, papel, desde) + convites pendentes (e-mail, papel, expira, reenviar/cancelar) + botão "Convidar".
- Usar a API do organization plugin do Better Auth (`auth.api.*` server-side ou `authClient.organization.*` no client — seguir o que o plugin já oferece: `inviteMember`, `cancelInvitation`, `removeMember`, `updateMemberRole`). O `sendInvitationEmail` já existe em `lib/auth.ts:116-123`.
- Dialog de convite: e-mail + papel (Select MEDICO/SECRETARIA/ADMIN; múltiplo permitido para ADMIN+MEDICO). Validação Zod em `@repo/contracts` (novo `team.ts`: `InviteMemberSchema`, `UpdateMemberRoleSchema`).
- Guard-rails do DoD implementados no server. Card "Usuários" em `app/(app)/ajustes/page.tsx` linkando (substituir parte do EmptyState).

## Passo 4 — Aceite de convite
- `app/(public)/accept-invitation/[id]/page.tsx` (pública, noindex): carrega convite (id → email, clínica, papel, status, expiração).
  - Logado com e-mail do convite → botão "Entrar na clínica" → `organization.acceptInvitation` → `setActive` → `/` (o dashboard permanece na raiz — a landing vive em `apps/site`).
  - Logado com OUTRO e-mail → aviso + trocar de conta.
  - Deslogado → CTA login/signup com `?redirect=/accept-invitation/[id]` (login/signup devem respeitar `redirect` seguro — só paths internos).
  - Convite expirado/cancelado/aceito → estados claros (EmptyState).
- Adicionar a rota nas exclusões do matcher de `proxy.ts` (é pública).
- `databaseHooks.session.create.before` (`lib/auth.ts:86-100`) já cobre sessão nova; para sessão existente, o `setActive` resolve.

## Passo 5 — Perfis de conta no onboarding (§3.0 das regras)
- `app/(onboarding)/onboarding/page.tsx`: acrescentar o passo de perfil ANTES do form atual (vira "Passo 2 de 3"): duas opções em cards ("Consultório próprio" / "Clínica com equipe"); se Clínica, checkbox/pergunta "Você também atende como médico(a)?"; se o criador vai receber MEDICO e `user.crm` está vazio, campo CRM obrigatório no mesmo passo.
- Após `authClient.organization.create` (que cria o member como ADMIN via `creatorRole`): quando aplicável, promover o papel do criador para `"ADMIN,MEDICO"` via API do organization plugin (e persistir CRM via update de user) — fazer server-side numa action `completeOnboardingProfile` para não confiar no client; gravar `organization.metadata.perfil` = CONSULTORIO|CLINICA; `AuditLog org.profile_set`.
- Redirect final mantém `/ajustes/cobranca?novo=1`; a tela de cobrança destaca o plano sugerido pelo perfil (Solo p/ CONSULTORIO, Clínica p/ CLINICA — se o Épico 2 já rodou; senão, ignorar destaque).
- `/ajustes/usuarios` (Passo 3): se perfil CONSULTORIO, header vira "Sua equipe" com atalho "Convidar secretária" (papel pré-selecionado SECRETARIA) — mesma tela, só presets.
- Remover o `TODO(produto)` de `lib/billing.ts:65` (resolvido: fundador médico agora recebe MEDICO e conta como seat).

## Passo 6 — Verificação
- Testes: `can()` unitário; fluxo de convite com 2 usuários locais (criar conta B, convidar, aceitar, ver clínica); SECRETARIA tentando `discardSession`/`getDocumentUrl` (deve falhar); rota deepgram com assinatura cancelada (mock/status no banco) → 402.
- Onboarding: criar conta CONSULTORIO → member.role = "ADMIN,MEDICO", CRM salvo, `countMedicoSeats` = 1; criar conta CLINICA gestor → role "ADMIN", seats piso 1 mantido; conferir metadata.
- `stripe listen` NÃO é necessário aqui; seats: trocar papel de um membro para MEDICO e conferir chamada `syncSeatQuantity` (log/AuditLog).
- Rodar `pnpm build`. Reportar TODOs e qualquer divergência encontrada com `01-estado-atual.md`.
