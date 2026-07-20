# Prompt Claude Code — Épico 10 (Onda 2): Site institucional completo (`apps/site`)

> Rode na raiz do repo (base: `dev`), branch `feat/site-institucional`. Contexto obrigatório: `docs/overnight/02-regras-de-negocio.md` §6 (rev. Onda 2). Estado atual do site: 1 página só (`apps/site/app/page.tsx` landing SSG), header com âncoras, CTAs via `apps/site/lib/app-url.ts` (`SIGNUP_URL/LOGIN_URL/PRIVACY_URL` → app), preços de `PLANS`, "Privacidade" do footer redireciona para o WEB (`APP_URL/privacidade`). O texto legal vive em `apps/web/lib/legal-terms.ts`.

## Decisões já tomadas (não reabrir)
- Domínios: site `zymamed.com.br` · dashboard `dashboard.zymamed.com.br`. Nova env `NEXT_PUBLIC_SITE_URL` (declarar em `.env.example` + `turbo.json`).
- Site = casa de TUDO institucional: Home, `/planos`, `/sobre`, `/contato`, `/privacidade`, `/termos` (canônicas), 404. Web = só dashboard (mantém `/privacidade` interna para o TermsGate/signup, renderizando o MESMO conteúdo compartilhado).
- **Fluxo de assinatura com plano**: CTA de cada card → `{APP_URL}/signup?plano=SOLO|CLINICA|PRO&intervalo=mensal|anual`; o param atravessa signup → onboarding → `/ajustes/cobranca`, que pré-seleciona plano e intervalo no PlanPicker.
- Conteúdo legal migra de `apps/web/lib/legal-terms.ts` para **`packages/contracts/src/legal.ts`** (dados puros: TERMS_VERSION, seções, PRIVACY_CONTACT_EMAIL); web e site importam de lá. `/termos` e `/privacidade` renderizam o mesmo documento combinado (é um instrumento único hoje) com canonical/anchors próprios; separar só quando o advogado entregar textos distintos (deixar TODO).
- Contato v1 sem backend: e-mail `contato@zymamed.com.br` + `PRIVACY_CONTACT_EMAIL` + resposta em até 1 dia útil (sem formulário; sem inventar telefone/endereço).
- Sobre: SEM inventar história/números/nomes. Usar o que existe: missão ("menos tela, mais paciente"), princípios (autoria do profissional, LGPD by design, áudio descartado), e um bloco "Feita com médicos" genérico. Deixar `{/* TODO: história dos fundadores */}`.
- Copy: seguir §6-bis (sem travessão, linguagem neutra) JÁ nas páginas novas — o Épico 9 revisa depois, não crie débito de propósito.

## Definition of Done
- [ ] `pnpm lint && pnpm check-types && pnpm build` verdes (site E web); vitest passando.
- [ ] Rotas do site: `/` (landing, header/footer atualizados), `/planos`, `/sobre`, `/contato`, `/privacidade`, `/termos`, `not-found.tsx` — todas SSG, metadata + OG próprios, sitemap.ts + robots.ts.
- [ ] Header do site vira navegação real: Funcionalidades (âncora na home), Planos (página), Sobre, Contato + Entrar/Testar grátis. Footer: colunas (Produto/Empresa/Legal) com todos os links internos + e-mail.
- [ ] `/planos`: cards (reuso de `pricing.tsx`) + tabela comparativa completa de features por plano (derivada de `PLANS` + lista estática de features) + FAQ de cobrança (trial com cartão, troca de plano, profissional adicional, cupom FUNDADOR, cancelamento) + CTA com query param correto por card/intervalo.
- [ ] Query param ponta a ponta: clicar "Assinar Clínica anual" no site → signup guarda `plano/intervalo` (query → sessionStorage ou repasse via `callbackURL`) → após onboarding, `/ajustes/cobranca` abre com Clínica/anual pré-selecionados (implementar leitura no PlanPicker via searchParams; cair no default atual sem param).
- [ ] Legal compartilhado: `packages/contracts/src/legal.ts` criado; `apps/web/lib/legal-terms.ts` vira re-export (zero churn nos imports do web); site renderiza canônicas com banner de rascunho (`NEXT_PUBLIC_TERMS_DRAFT`); footer do site aponta para as páginas DO SITE; web (signup/TermsGate/privacidade) segue funcionando igual.
- [ ] Web: links institucionais (ex.: logo da tela de auth? manter app) — apenas onde o web aponta para conteúdo institucional público, usar `NEXT_PUBLIC_SITE_URL` (ex.: rodapé do `/p/[token]` se houver link de privacidade).
- [ ] Lighthouse ≥ 90 nas páginas novas; a11y (landmarks, headings, foco).

## Passos
1. Envs + `app-url.ts`: adicionar `SITE_URL`; `PRIVACY_URL` passa a ser rota local do site (`/privacidade`).
2. Migrar conteúdo legal para `@repo/contracts` (dados puros, sem JSX; manter estrutura de seções); re-export no web; componente de render compartilhável? NÃO — cada app renderiza com seus componentes (site: layout de leitura próprio; web: mantém o existente de `/privacidade`).
3. Páginas novas do site (layout de leitura/markup semântico, tokens do DS, componentes leves; extrair `site-footer.tsx` de `page.tsx`).
4. Fluxo `?plano=`: schema Zod (`PlanIdSchema` + intervalo) para validar o param; signup persiste; cobranca lê e pré-seleciona; AuditLog não é necessário.
5. Sitemap/robots/OG por página; 404 com CTA de volta.
6. Verificação: navegar tudo nos 2 temas + mobile; fluxo do plano ponta a ponta com conta nova; grep de links quebrados entre site e app; build; screenshots no relatório. TODOs: história da empresa, CNPJ/endereço no footer, formulário de contato (v2), split privacidade/termos pelo advogado.
