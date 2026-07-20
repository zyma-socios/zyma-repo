# Relatório - Execução da Onda 2 (Épicos 8, 9, 10, 11, 12)

Data: 2026-07-20 · Tudo mergeado em `dev` (HEAD `4c9728d`) · Ordem executada: 10 → 9, com 8 e 12 em paralelo (subagentes em worktrees), 11 por último. Verificação final: `pnpm lint`, `pnpm check-types`, `pnpm test` e `pnpm build` verdes.

## O que entrou

### Épico 10 - Site institucional (`d746e29`, merge `2fb6fba`)
- `apps/site` completo: Planos (reuso do Pricing + tabela comparativa gerada de `PLANS` + FAQ de cobrança), Sobre, Contato, Privacidade e Termos (documento único versionado vindo de `@repo/contracts/legal`), 404, sitemap, robots.
- Header com navegação real (next/link) e footer 3 colunas (Produto/Empresa/Legal).
- CTA de planos leva `?plano=SOLO|CLINICA|PRO&intervalo=mensal|anual` até o app: signup → verificação de e-mail → onboarding → `/ajustes/cobranca` com plano pré-selecionado (`parsePlanQuery`/`planQueryString` em `@repo/contracts/billing`). Cadeia verificada de ponta a ponta no dev.
- Documento legal movido para `packages/contracts/src/legal.ts` (shim de re-export mantido no web); e-mails oficiais `privacidade@` / `contato@zymamed.com.br`.

### Épico 9 - Copy e linguagem neutra (`22ab710`, `ed06858`, merge `e356b31`, passada final `01b8f91`)
- Labels oficiais por função (enums intactos): MEDICO → "Profissional de saúde", SECRETARIA → "Recepção", ADMIN → "Gestão".
- Zero travessão (em-dash) em strings de UI do app e do site (títulos com "|", ICS "Consulta (Zyma)").
- ~40 arquivos revisados (actions, scribe, agenda, dialogs, layouts).

### Épico 8 - Navegação (`7a015b9`, merge `d7a8bf8`)
- `packages/ui`: Breadcrumb e Collapsible (novo dep @radix-ui/react-collapsible).
- PageHeader padrão (breadcrumbs/título/descrição/ações, h1 sr-only quando a página tem hero) aplicado em todas as páginas do app.
- Sidebar com accordion (persistência em localStorage `zyma.nav-expanded`), sub-rotas ativas via `isActiveSubPath`.

### Épico 12 - Financeiro v2 ledger (`eec5bca` → `4f611d1`, UI `5094de9`, merge `b909dcc`)
- Schema: FinanceAccount, FinanceCategory, FinanceTransaction (RECEITA|DESPESA|TRANSFERENCIA × PREVISTO|REALIZADO, parcelas via groupId, recorrência), PayoutRule - tudo com RLS.
- Domínio puro em `@repo/core/finance` (fluxo diário/mensal, parcelas, recorrência, repasse bruto/líquido com taxa de cartão) - 21 testes.
- 17 server actions v2 (transações, baixa, estorno, transferência, contas, categorias, regras de repasse, fechamento de repasse, anexos, recibo).
- UI: `/financeiro` em tabs (Visão geral com gráficos e saldos, A receber, A pagar, Repasses com preview e fechamento), exportação CSV/XLSX, `/ajustes/financeiro` (contas com taxa de cartão, categorias, regras de repasse, preços por consulta).
- RBAC granular: ADMIN tudo; MEDICO `read_own` (vê as próprias receitas/repasses); SECRETARIA `record_income` (lança e baixa recebimentos).
- Migração v1→v2 idempotente com dry-run default (`migrate-finance-v1.ts`); rodada no dev: 0 registros a migrar. Em produção com dados reais, rodar com `--apply`.
- Agenda passou a gerar receita PREVISTO ao concluir consulta com preço definido.

### Épico 11 - Design review (`c5c8b22`, relatório `50d1bd9`, merge `4c9728d`)
- Detalhes em `RELATORIO-DESIGN-REVIEW.md`. Destaques: CardTitle era `<h1>` (páginas com até 5 h1) → polimórfico com default h3; título de aba por rota (template `%s | Zyma`); breadcrumb em /ajustes/financeiro; contraste do botão destrutivo no dark; tabular-nums no ledger; canonical na home do site.
- Skill gstack `/design-review` indisponível nesta conta → fallback por checklist (registrado no relatório).

## Incidente da noite: subagentes derrubados por limite de sessão

Os dois subagentes paralelos (Épicos 8 e 12, worktrees isolados) morreram no limite de sessão do provider antes de commitar tudo. Recuperação: o trabalho do 8 estava completo no worktree (verifiquei e commitei `7a015b9`); o 12 estava sem a UI final - completei `finance-tabs.tsx`, `finance-settings.tsx` e a página de ajustes diretamente (`5094de9`). Worktrees removidos após o merge; os branches de épico foram mantidos para histórico.

## Conflitos de merge resolvidos

- 9 ↔ 8 em `documentos/page.tsx` e `team-client.tsx` (PageHeader + copy neutra).
- 8 ↔ 12 em `financeiro/page.tsx` (estrutura v2 + PageHeader com descrição por papel).
- Pós-merge do 8 reintroduziu copy antiga em aria-labels/descrições → corrigido em `b5b5069` e `01b8f91`.

## Notas de ambiente / QA

- `STRIPE_SECRET_KEY` (test mode) está no `.env.local` do web → o gate de assinatura está ATIVO no dev. A org QA (`qa-overnight@zyma.dev`, org `dq9eVGhBh3SsvjaXpHr9wuH4G4274YB5`) recebeu uma Subscription ACTIVE fake (plano CLINICA, `cus_qa_overnight`) direto no Neon para desbloquear QA/review. Para testar o estado "sem assinatura", apagar essa linha.
- Deploy: web precisa de `NEXT_PUBLIC_SITE_URL`; o projeto do site precisa de `NEXT_PUBLIC_APP_URL` e `NEXT_PUBLIC_TERMS_DRAFT` (banner de rascunho até o jurídico aprovar). Domínios alvo: zymamed.com.br (site) e dashboard.zymamed.com.br (app).

## Pendências para o dia

1. **Stripe test-mode de ponta a ponta**: checkout real com cartão de teste + webhook (`STRIPE_WEBHOOK_SECRET` está vazio; usar `stripe listen`).
2. **Checklist visual com o Dudu**: P2 do design review (paleta do recorder, /ajustes/cobranca densa, títulos dinâmicos por paciente/consulta).
3. **Caixa postal do DPO** em zymamed.com.br (privacidade@ e contato@ referenciados no legal e no site).
4. **BRy**: credenciais reais para tirar a assinatura ICP do mock.
5. **Migração financeiro v1→v2 em produção** com `--apply` (dev tinha 0 registros).
6. **Chip de pagamento na agenda** (ficou fora do Épico 12 de propósito - decidir se entra).
7. **Rotação do owner do Neon** (pendência de segurança da Onda 1).
