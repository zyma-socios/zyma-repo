# Bugs — Zyma

Log de bugs encontrados e corrigidos. IDs sequenciais e estáveis, alinhados à
triagem em `docs/TRIAGEM-BETA.md` (nunca reaproveite um `B<n>` — marque
`duplicado de B<n>` em vez de reciclar o número).

## Legenda

Severidade: 🔴 crítico (dado/dinheiro/acesso) · 🟡 degradado (funciona mas
mal) · 🔵 cosmético.
Status: `aberto` → `investigando` → `corrigido` → `verificado`.

## Tabela principal

| ID | Data | Sev | Módulo | SPEC/US afetado | Causa raiz | Fix | Status |
|----|------|-----|--------|------------------|-----------|-----|--------|
| B2 | 2026-07-28 | 🔴 | onboarding | Onboarding §3.0 · Épico 14 §5.4 | `completeOnboardingProfile` aplicava o teto de assentos do plano antes de existir assinatura — sem plano, `entitlements` resolve `max_doctors: 0` e `0 + 1 > 0` derruba a criação da clínica | fix/B2-B3-onboarding-plan-gate | corrigido |
| B3 | 2026-07-28 | 🔴 | onboarding | Onboarding §3.0 | Mesmo `return` de B2: a promoção do criador a `ADMIN,MEDICO` ficava inalcançável, então quem marcava "eu também atendo" nascia só como gestão | fix/B2-B3-onboarding-plan-gate | corrigido |
| B33 | 2026-07-28 | 🟡 | onboarding | Onboarding §3.0 | `onSubmit` fazia `router.push` + `router.refresh()` cruzando de `(onboarding)` para `(app)` logo após `setActive` — o refresh invalida o cache do router no meio do push e a transição para `/ajustes/cobranca` trava em "rendering". Mascarado pelo B2 (ninguém passava do onboarding) | fix/B2-B3-onboarding-plan-gate | corrigido |
| B11 | 2026-07-28 | 🟡 | equipe | Épico 20 · Épico 14 §3 | UI escondia "Trocar papel" da própria linha por um comentário falso; `team.ts` só barra TIRAR o próprio ADMIN, então ADMIN→ADMIN,MEDICO era possível mas inacessível pela UI | fix/beta-bugs | verificado |
| B29 | 2026-07-28 | 🔴 | encontros | Épico 29 · matriz §3.1 | 5 de 12 links para `/encontros/novo` não checavam o papel, e o guard da página redirecionava a gestão para `/agenda` sem explicar (redirect mudo) | fix/beta-bugs | verificado |

## B2/B3 — Teto de assentos derruba a criação da clínica

**Reportado**: 2026-07-28, beta interno (JV, via `docs/TRIAGEM-BETA.md`) — ao
clicar "Criar clínica e entrar" aparecia "O plano atual comporta até 0
profissional(is) de saúde".

**Reproduzido**: sim, quando o Stripe está configurado (beta e branch `dev`
usam `sk_test_`). Em dev sem `STRIPE_SECRET_KEY` não reproduz — `entitlements`
devolve `DEV_UNLIMITED` e o gate passa; por isso "não reproduzia local".

**Causa raiz**: `apps/web/lib/actions/onboarding.ts` chamava
`assertDoctorWithinPlan()` antes de existir assinatura. Sem assinatura ativa,
`apps/web/lib/entitlements.ts` cai em `zeroResolution()` e
`packages/contracts/src/entitlements.ts` define `ZERO_ENTITLEMENTS.max_doctors
= 0`; em `team.ts` a conta vira `0 + 1 > 0` → erro (B2). O mesmo `return`
tornava inalcançável a promoção a `["ADMIN","MEDICO"]` (B3), e `perfil`/`atende`
se perdiam por só serem gravados depois do ponto de falha. Agravante: a
organização já era criada no cliente antes da chamada, então cada retry gerava
uma clínica órfã.

**Classificação (Passo 3)**: 🐛 bug de código. O teto do plano é correto para
promoção/convite (team.ts, Épico 14 §5.4), mas não deve valer no primeiro
assento, antes de existir plano.

**Fix**:
- `packages/contracts/src/billing.ts` — predicado `isPreCheckout(status)`
  (sem assinatura ou `INCOMPLETE`).
- `apps/web/lib/actions/onboarding.ts` — pula `assertDoctorWithinPlan` quando
  `isPreCheckout`; grava `perfil`+`atende` em `organization.metadata` antes de
  qualquer gate.
- `apps/web/app/(onboarding)/onboarding/page.tsx` — reaproveita a clínica já
  criada no retry (`createdOrgIdRef`), acabando com as órfãs.
- team.ts **não muda**: o teto segue valendo na promoção/convite.

**Teste de regressão**: `packages/contracts/src/billing.test.ts` — prova que
`isPreCheckout` é `true` sem assinatura/`INCOMPLETE` (pula o teto) e `false` em
`TRIALING/ACTIVE/PAST_DUE/CANCELED` (teto volta a valer, cobrindo "2º médico em
SOLO ainda bloqueia").

**Branch**: `fix/B2-B3-onboarding-plan-gate`.

**Status**: corrigido. Verificado localmente: teste unitário verde + E2E no dev
(banco confirma `atende=true → ADMIN,MEDICO`, `atende=false → ADMIN`, 1 clínica
por usuário). Falta o smoke no beta + CI para virar `verificado`.

## B33 — Transição do onboarding para a cobrança trava em "rendering"

**Reportado**: 2026-07-28, descoberto ao verificar B2 ao vivo — com o B2
corrigido, "Criar clínica e entrar" concluía no servidor mas a página de
cobrança nunca pintava (overlay "rendering" do Next, console limpo, servidor
respondendo `200`).

**Reproduzido**: sim. Carga direta em `/ajustes/cobranca` renderiza; só a
transição vinda do onboarding trava.

**Causa raiz**: `onSubmit` fazia `router.push(...)` seguido de `router.refresh()`
cruzando de `(onboarding)` para `(app)` logo após `setActive`. O refresh invalida
o cache do router no meio do push e a navegação não conclui. O login faz a mesma
transição auth→app só com `router.push` (sem refresh) e funciona.

**Classificação (Passo 3)**: 🐛 bug de código, mascarado pelo B2.

**Fix**: navegação dura (`window.location.href`) no lugar de `push`+`refresh` —
entra no app com um load completo, já com o novo tenant no cookie. Mesmo padrão
de `components/scribe/signature-panel.tsx`.

**Status**: corrigido (verificação ao vivo da transição na sequência).

## B29/B11 — "Novo encontro" sem gate e troca do próprio papel bloqueada na UI

**Reportado**: 2026-07-28, beta interno (reunião 27/07, via `docs/TRIAGEM-BETA.md`)
— "Clico em Novo encontro e vou parar na agenda", sem mensagem.

**Causa raiz**: registrar encontro é do profissional de saúde (matriz §3.1), mas
5 de 12 links para `/encontros/novo` não checavam o papel; o guard redirecionava
a gestão para `/agenda` em silêncio (B29). E `team-client.tsx` escondia "Trocar
papel" da própria linha por um comentário falso — `team.ts` só bloqueia TIRAR o
próprio ADMIN, então ADMIN→ADMIN,MEDICO era permitido mas inacessível (B11).

**Classificação (Passo 3)**: 🐛 bug de código (ambos). A regra RBAC está certa; a
UI é que não a refletia.

**Fix**:
- `components/scribe/new-encounter-button.tsx` (novo): CTA ativo para o médico;
  chip cinza desabilitado + popover explicativo para a gestão (aponta Ajustes ›
  Usuários). Usado em Início, Encontros e ficha do paciente; listas densas
  escondem o botão.
- `encontros/novo/page.tsx`: redirect mudo vira um `EmptyState` que explica.
- `team-client.tsx`: "Trocar papel" também na própria linha; o diálogo desabilita
  as opções que removem o próprio ADMIN.

**Regressão**: grep confirma que todo `<Link .../encontros/novo>` está atrás de
`canRecord`/`canStart`/`podeAtender` ou do componente. Verificado ao vivo no dev.

**Status**: verificado (teste ao vivo pelo usuário, 2026-07-28).
