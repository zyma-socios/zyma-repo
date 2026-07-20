# Prompt Claude Code — Épico 7: Aceite de termos com evidência + página de privacidade real

> Rode na raiz do repo, em branch `feat/legal-consent`, a qualquer momento após o Épico 1 (independe dos demais). Contexto obrigatório: `docs/overnight/03-validacao-juridica.md` (validação e lacunas), `docs/legal/politica-privacidade-termos-v1.0.md` (texto-fonte transcrito), `docs/overnight/01-estado-atual.md` (§1 — placeholders em `lib/legal.ts` e `/privacidade`).
>
> ⚠️ **O texto v1.0 é RASCUNHO** (aguarda correções do advogado — checklist na validação). Este épico implementa a **mecânica** (aceite, evidência, versionamento, página) usando o v1.0 como conteúdo provisório com aviso de rascunho controlado por env. Trocar o texto depois = trocar 1 arquivo + bump de versão. **NÃO alterar `CONSENT_TERM_TEXT`/`CONSENT_TERM_VERSION`** (termo de gravação é artefato separado, ainda pendente do advogado).

## Decisões já tomadas (não reabrir)
- Aceite obrigatório no signup (checkbox único: "Li e concordo com a Política de Privacidade e os Termos de Uso e Consentimento", com link) — exigência do §3.2 do documento.
- Evidência registrada (§3.3): userId, versão, data/hora, IP, user-agent. Nova versão publicada ⇒ re-aceite no próximo acesso (§13).
- Texto versionado vive no código (não em CMS): `apps/web/lib/legal-terms.ts` exporta `TERMS_VERSION` e o conteúdo estruturado.
- Enquanto `NEXT_PUBLIC_TERMS_DRAFT=1`, a página exibe banner "Versão preliminar — em revisão jurídica" (substitui o selo "PENDENTE — Dudu" atual).

## Definition of Done
- [ ] `pnpm lint && pnpm check-types && pnpm build` verdes; vitest passando.
- [ ] Signup exige o checkbox; aceite gravado em `TermsAcceptance` com evidência completa; signup Google também colhe aceite (checkbox na tela antes do redirect OAuth).
- [ ] `/privacidade` renderiza o documento real (v1.0) com sumário, âncoras por seção, data/versão, banner de rascunho condicional — substituindo `POLICY_PLACEHOLDER`.
- [ ] Re-aceite: bump de `TERMS_VERSION` ⇒ modal bloqueante no próximo acesso autenticado registra novo aceite (sem quebrar rotas públicas/API).
- [ ] E-mail do DPO: constante `PRIVACY_CONTACT_EMAIL` exibida em `/privacidade` §12 (placeholder `privacidade@zyma.com.br` + TODO no relatório para criar a caixa).
- [ ] `AuditLog` `terms.accepted` (com versão) em cada aceite.

## Passo 1 — Conteúdo e versão
- `apps/web/lib/legal-terms.ts` (server-safe, sem `server-only` — a página pública usa): converter `docs/legal/politica-privacidade-termos-v1.0.md` em estrutura `{ TERMS_VERSION: "1.0-rascunho", sections: [{ id, title, html|md }] }` — **remover as "(nota interna: ...)"** do texto renderizado (são anotações da validação, não conteúdo). Manter fidelidade total ao restante.
- `lib/legal.ts`: `POLICY_URL` continua `/privacidade`; marcar `POLICY_PLACEHOLDER` como deprecated e remover usos.

## Passo 2 — Schema
- Prisma: `TermsAcceptance { id, userId, version String, acceptedAt DateTime @default(now()), ip String?, userAgent String?, @@index([userId, version]) }` — **camada auth, sem tenantId/RLS** (o aceite é do usuário, pode preceder a clínica). Migration.

## Passo 3 — Signup + evidência
- `app/(auth)/signup/page.tsx`: checkbox obrigatório (Zod refine em `SignupSchema` — `@repo/contracts/auth`: `acceptedTerms: z.literal(true)`), links para `/privacidade` (target _blank). Google: mesmo checkbox gate antes de habilitar o `GoogleButton` (estado local; sem aceite, botão disabled com tooltip).
- Registro do aceite server-side: action `recordTermsAcceptance(version)` chamada pós-signup (e no 1º login Google — detectar ausência de aceite); IP/user-agent dos headers (`x-forwarded-for` com fallback). Não bloquear o fluxo se o insert falhar (log + retry no próximo acesso via mecânica do Passo 4).

## Passo 4 — Re-aceite por versão
- No `(app)/layout.tsx` (após `requireAppContext`): checar aceite da `TERMS_VERSION` corrente (query leve com `cache()` por request; considerar coluna `latestTermsVersion` no user se ficar caro — decidir e justificar). Sem aceite → renderizar `<TermsGate>` (dialog bloqueante client com o resumo + link + botão "Aceitar e continuar" → `recordTermsAcceptance`). Não interceptar `/privacidade`, rotas públicas, API routes.

## Passo 5 — Página `/privacidade`
- Reescrever `app/privacidade/page.tsx` com o design system (era estilos inline): layout de leitura (máx ~72ch), sumário lateral/topo com âncoras, cabeçalho com versão + vigência, banner condicional de rascunho, rodapé com `PRIVACY_CONTACT_EMAIL`. Estática (sem force-dynamic). Metadata própria. Acessível (headings hierárquicos).

## Passo 6 — Verificação
- Signup sem checkbox → erro de validação; com checkbox → `TermsAcceptance` gravado (conferir IP/UA/versão) + AuditLog.
- Bump manual de versão em dev → modal aparece 1× → aceite novo gravado → não reaparece.
- Google flow: botão só habilita com checkbox; 1º login registra aceite.
- `/privacidade` renderiza tudo, âncoras funcionam, banner some com env desligada.
- `pnpm build`. Relatório: TODOs (texto final do advogado, e-mail DPO real, termo de gravação pendente — NÃO tocado).
