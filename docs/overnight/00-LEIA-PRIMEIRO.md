# Sessão overnight 20/07/2026 — Como executar este pacote no Claude Code

> Gerado na sessão overnight (Cowork). Conteúdo: auditoria do estado atual, regras de negócio consolidadas e 6 prompts prontos para o Claude Code implementar. **Nenhum código de app foi alterado nesta sessão — só esta pasta `docs/overnight/` foi criada.**

## Arquivos

| Arquivo | O que é |
|---|---|
| `01-estado-atual.md` | Auditoria fiel do codebase (o que funciona, stubs, furos com arquivo:linha) |
| `02-regras-de-negocio.md` | Regras de produto consolidadas — **rev. 2, todas as decisões batidas (§7)** |
| `03-validacao-juridica.md` | Validação do doc jurídico enviado (5 lacunas + checklist p/ Dudu) |
| `prompt-claude-code-1-rbac-equipe.md` | RBAC fechado + convites/equipe + **perfis de onboarding** (rev. 2) |
| `prompt-claude-code-2-billing-planos.md` | Planos Solo/Clínica/Pro + ciclo de vida + e-mails + franquia IA |
| `prompt-claude-code-3-landing.md` | Landing em **`apps/site`** (app separado — rev. 2) |
| `prompt-claude-code-4-documentos-qa.md` | Página Documentos + QA sistemático do dashboard |
| `prompt-claude-code-5-assinatura-icp-bry.md` | Assinatura ICP-Brasil (BRy, mock-first — **contratação adiada pelo Zyma**) |
| `prompt-claude-code-6-financeiro.md` | (Opcional) Honorários por consulta |
| `prompt-claude-code-7-legal-consent.md` | Aceite de termos com evidência + `/privacidade` real |
| `../legal/politica-privacidade-termos-v1.0.md` | Texto jurídico v1.0 transcrito (RASCUNHO — aguarda correções) |

## Antes de rodar qualquer prompt (5 min)

1. ~~Decisões~~ ✅ Todas batidas em 20/07 — ver `02-regras-de-negocio.md` §7.
2. **Confirme o P0 de 13/07** (`docs/plano-execucao-mvp.md`): `DATABASE_URL` de runtime já está na role `zyma_app` sem BYPASSRLS? Credenciais vazadas rotacionadas? Os prompts 1 e 2 têm pré-check disso.
3. `git status` limpo + `pnpm install` + `pnpm build` verde no baseline.

## Ordem de execução e dependências

```
1. RBAC/Equipe/Onboarding ──┬──► 2. Billing planos ──► 3. Landing (apps/site)
                            ├──► 4. Documentos+QA ───► 6. Financeiro (opcional)
                            └──► 7. Legal/aceite (independente, roda quando quiser)
5. Assinatura ICP: adiada (mock-first quando o Zyma retomar; depende do 1 e 4).
```

- **1 primeiro sempre** (multi-usuário destrava seats dos planos; furos de segurança fechados; onboarding de perfis).
- 2 antes da 3 (a landing renderiza `PLANS`).
- 7 pode rodar cedo — a mecânica de aceite não depende do texto final do advogado.

## Como rodar cada épico

```bash
git checkout main && git pull
git checkout -b feat/rbac-equipe   # branch indicada no topo de cada prompt
claude                              # na raiz do repo
```
Cole o conteúdo do prompt (ou: `Leia e execute docs/overnight/prompt-claude-code-1-rbac-equipe.md`). Ao final de cada épico:

1. Claude Code deve reportar: DoD checado item a item, TODOs, divergências.
2. Você revisa (`git diff main...HEAD`), testa o roteiro de "Verificação" do prompt, e faz merge antes do próximo épico dependente.
3. Um épico NÃO está pronto com `pnpm lint`/`check-types`/`build` vermelhos.

## Regras globais para o Claude Code (valem em todos os épicos)

- Seguir o padrão do repo à risca (`01-estado-atual.md` §7): `requireAppContext` → Zod `@repo/contracts` → `withTenant` + AuditLog → `revalidatePath` → `ActionResult`. Componentes de `@repo/ui`, tokens do DS (nunca hex), pt-BR na UI.
- Env nova ⇒ `.env.example` + `turbo.json` `globalPassThroughEnv`.
- Tabela nova com `tenantId` ⇒ RLS em `prisma/sql/enable-rls.sql` + migration.
- Commits pequenos com prefixo (`feat(billing): ...`, `fix(scribe): ...`). Não commitar `.env*`.
- Em conflito entre prompt e código real: o código real vence em COMO, `02-regras-de-negocio.md` vence em O QUÊ; divergência relevante → reportar, não improvisar regra de negócio.
- Não tocar em: textos jurídicos (`lib/legal.ts` — pendência do Dudu), pipeline do scribe (salvo bugs comprovados no Épico 4), credenciais.

## Ações que dependem de VOCÊ (não do Claude Code)

- **Dudu/advogado**: aplicar o checklist de `03-validacao-juridica.md` no doc v1.0 (a lacuna crítica é a cláusula de gravação/IA) + escrever o termo curto de consentimento de gravação. O doc atual NÃO deve ser publicado como final.
- **Stripe**: rodar `scripts/stripe-setup.mjs` novo em test mode, conferir no dashboard, depois live mode.
- **BRy** (quando retomar o ICP): conta dev no BRy Cloud (10 créditos grátis em homolog) + cotar com comercial@bry.com.br; depois `BRY_CLIENT_ID/SECRET` no `.env`.
- **DPO/contato**: criar caixa `privacidade@` (ou definir e-mail) para o canal do titular exigido pelo §12 dos termos.
- **Domínios/deploy**: 2 projetos (site no domínio raiz, app em `app.`) quando a landing sair.
