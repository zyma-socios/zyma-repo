# Prompt Claude Code — Épico 3: Landing page em `apps/site` (app separado no monorepo)

> **Rev. 2 (20/07 manhã)** — decisão final do Zyma: app separado `apps/site` (confirma P4 de `docs/plano-execucao-mvp.md`). **O dashboard continua em `/` no apps/web — NÃO mover nada no app autenticado, NÃO criar `/inicio`.** Se existir alguma versão anterior deste prompt mencionando mover o dashboard, está obsoleta.
>
> Rode na raiz do repo, em branch `feat/landing-site`, **depois do Épico 2** (a landing exibe os planos de `PLANS`). Contexto obrigatório: `docs/overnight/02-regras-de-negocio.md` (§6 e §1.2), `docs/overnight/01-estado-atual.md` (§6 design system), `docs/design-system-app.md`, `docs/brand/README.md`.

## Decisões já tomadas (não reabrir)
- Novo app Next.js `apps/site` no monorepo, port 3001, compartilhando `@repo/ui`, `@repo/contracts` e os design tokens do app.
- Copy pt-BR, tom sóbrio-humano, slogan **"Menos tela, mais paciente"**. Sem hype vazio de IA, sem stock photo, sem depoimento inventado.
- Preços renderizados de `PLANS` (`@repo/contracts`) — nunca hard-coded.
- CTAs apontam para o app via env **`NEXT_PUBLIC_APP_URL`** (`{APP}/signup`, `{APP}/login`). Footer "Privacidade" → `{APP}/privacidade` (fonte única do texto legal por ora).
- Sem analytics de terceiros na v1. Zero mudança de comportamento em `apps/web`.

## Definition of Done
- [ ] `pnpm lint && pnpm check-types && pnpm build` verdes **para o monorepo inteiro** (site E web — atenção a regressão de tokens no web).
- [ ] `pnpm dev --filter site` sobe a landing completa em `localhost:3001`.
- [ ] Landing estática (SSG; sem `force-dynamic`), Lighthouse mobile ≥ 90 (performance/a11y/SEO), metadata + OG.
- [ ] CTAs corretos (signup/login/âncoras `#planos`, `#como-funciona`, `#faq`).
- [ ] Responsiva mobile-first, dark mode, `prefers-reduced-motion`, a11y (landmarks, AA, foco visível).
- [ ] Tokens compartilhados SEM duplicação: um único arquivo de tema consumido por site e web.

## Passo 1 — Scaffold do `apps/site`
- Criar `apps/site` espelhando a config do `apps/web`: `package.json` (`name: "site"`, `type: module`, scripts `dev` com `--port 3001`/`build`/`start`/`lint`/`check-types`), `next.config.ts` (`transpilePackages: ["@repo/ui", "@repo/contracts"]`), `tsconfig.json` estendendo `@repo/typescript-config/nextjs.json`, `eslint.config.js` com `@repo/eslint-config/next`, Tailwind v4 via `@tailwindcss/postcss` + `postcss.config` igual ao web.
- Deps mínimas: next/react/react-dom (mesmas versões do web), `@repo/ui`, `@repo/contracts`, `lucide-react`, `motion`. NÃO incluir better-auth/prisma/etc.
- `turbo.json`: nada a mudar nas tasks (build/dev já são `turbo run`); conferir que `site` entra no pipeline. Env: `NEXT_PUBLIC_APP_URL` já existe no `globalPassThroughEnv`.
- Copiar assets de marca necessários para `apps/site/public/brand/` (favicon/logo — fonte em `apps/web/public/brand/`).

## Passo 2 — Extrair os design tokens para compartilhar (cuidado: não quebrar o web)
- Criar `packages/ui/src/styles/theme.css` com os blocos de tokens hoje em `apps/web/app/globals.css`: as CSS vars claro/escuro (paleta Clinical Emerald), `@custom-variant dark`, `@theme inline` (mapeamento de cores/radius/fontes) — SEM as regras específicas do app (scrollbar, `.molecule-nodes` podem ir juntas se forem usadas na landing; avaliar).
- `apps/web/app/globals.css` passa a `@import "@repo/ui/styles/theme.css"` (ajustar export no `package.json` do `@repo/ui`: adicionar `"./styles/*": "./src/styles/*"`), mantendo `@import "tailwindcss"`, `tw-animate-css` e `@source` como estão. **Rodar build do web após a extração para garantir zero regressão visual/compilação.**
- `apps/site/app/globals.css`: `@import "tailwindcss"` + `@import "@repo/ui/styles/theme.css"` + `@source "../../../packages/ui/src"`.
- Fonte Inter via `next/font/google` no layout do site (mesma var `--font-inter`).

## Passo 3 — Layout e página
- `apps/site/app/layout.tsx`: html `lang="pt-BR"`, ThemeProvider simples (ou detecção por `prefers-color-scheme` sem toggle — mais leve; decidir pelo menor JS), metadata: title "Zyma — Prontuário com IA que devolve seu tempo", description (scribe + documentos + LGPD), OG via `opengraph-image.tsx` (logo sobre fundo `--primary`).
- Header sticky: `ZymaLogo` (copiar componente de marca para o site ou movê-lo para `@repo/ui` — preferir mover para `@repo/ui/brand` e importar nos dois apps) + âncoras Funcionalidades/Planos/FAQ + "Entrar" (ghost → `{APP}/login`) + CTA primary.
- Footer: logo, © 2026 Zyma, Privacidade (`{APP}/privacidade`), e-mail de contato (placeholder `contato@` — TODO no relatório), CNPJ placeholder.

## Passo 4 — Seções e copy (adaptar mantendo o sentido; pt-BR)
1. **Hero**: eyebrow "Prontuário eletrônico com IA" · H1 "Menos tela, mais paciente." · sub: "A Zyma escuta a consulta, escreve o prontuário e emite receitas e atestados prontos para assinar — você só revisa e aprova." · CTA "Começar teste grátis de 14 dias" + "Ver planos" · microcopy "Sem fidelidade · Cancele quando quiser" · visual: mock estilizado do dashboard sobre grafismo molecular (reproduzir `MolecularBackdrop` no site ou mover para `@repo/ui`).
2. **Como funciona** (3 cards): Atenda falando (consentimento registrado; o celular vira o microfone via QR) → Revise e aprove (IA estrutura em SOAP; o médico é o autor) → Documentos na mão (receita/atestado em PDF; compartilhamento seguro com o paciente).
3. **Funcionalidades** (grid 6): Agenda inteligente · Pacientes em kanban (importação por planilha) · Prontuário por voz · Documentos (CFM 2.381/2024; assinatura ICP-Brasil em breve) · Compartilhamento LGPD (2º fator, expiração) · Equipe e papéis (consultório ou clínica).
4. **Confiança** (faixa): áudio descartado após a transcrição · dados isolados por clínica e criptografados · LGPD by design · "O médico é o autor — a IA nunca aprova nada sozinha" · "Feita com médicos".
5. **Planos** (`#planos`): 3 cards de `PLANS` + toggle mensal/anual ("2 meses grátis") + linha do médico extra + "Secretárias não pagam" + banner FUNDADOR (50% por 3 meses — lista de espera) + trial 14 dias (cartão pedido no checkout, cobrança só no fim do teste — dizer isso com clareza) + CTA → `{APP}/signup`.
6. **FAQ** (accordion, 6): Preciso de certificado digital? · Meus dados e dos pacientes? · A IA erra? · Funciona no celular? · Como cancelo? · Migração de outro sistema?
7. **CTA final**: "Volte a olhar nos olhos do paciente." + botão.

## Passo 5 — Qualidade e verificação
- Sem JS além do necessário (accordion/toggle podem ser `details`/CSS ou client components pontuais). Zero CLS no toggle de preços. `next/image` para rasters.
- Rodar: build monorepo completo, dev do site, dev do web (conferir visual intacto pós-extração de tokens), Lighthouse, navegação por teclado.
- Relatório final: screenshots mobile/desktop, TODOs (OG definitiva, e-mail de contato, CNPJ, domínio/deploy — 2 projetos Vercel: site no raiz, web em `app.`), e confirmação explícita de que `apps/web` não mudou de comportamento.
