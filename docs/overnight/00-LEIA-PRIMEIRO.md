# Sessão overnight 20/07/2026 — Como executar este pacote no Claude Code

> Gerado na sessão overnight (Cowork) e ampliado ao longo de 20/07. **Onda 1 (épicos 1–7): EXECUTADA** pelo Claude Code e mergeada na `dev` (ver `RELATORIO-EXECUCAO-NOTURNA.md`). **Onda 2 (épicos 8–12): prompts prontos abaixo** — navegação, copy/linguagem neutra, site institucional completo, design review e financeiro v2.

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
| **ONDA 2** | |
| `prompt-claude-code-8-navegacao.md` | Breadcrumbs (`PageHeader`) + sidebar com accordion |
| `prompt-claude-code-9-copy-linguagem.md` | Copy geral (zero travessão) + linguagem neutra de gênero |
| `prompt-claude-code-10-site-institucional.md` | Site completo: Planos/Sobre/Contato/Privacidade/Termos + `?plano=` no signup |
| `prompt-claude-code-11-design-review.md` | Review de design de TODAS as páginas (gstack `/design-review` ou fallback) |
| `prompt-claude-code-12-financeiro-v2.md` | Ledger, contas a pagar/receber, fluxo de caixa, repasses |

## Antes de rodar qualquer prompt (5 min)

1. ~~Decisões~~ ✅ Todas batidas em 20/07 — ver `02-regras-de-negocio.md` §7.
2. **Confirme o P0 de 13/07** (`docs/plano-execucao-mvp.md`): `DATABASE_URL` de runtime já está na role `zyma_app` sem BYPASSRLS? Credenciais vazadas rotacionadas? Os prompts 1 e 2 têm pré-check disso.
3. `git status` limpo + `pnpm install` + `pnpm build` verde no baseline.

## Ordem de execução — Onda 2 (épicos 1–7 já mergeados na `dev`)

```
10. Site institucional ──► 9. Copy + linguagem neutra ─┐
8. Navegação (paralelo ok) ────────────────────────────┼──► 11. Design review (SEMPRE POR ÚLTIMO)
12. Financeiro v2 (paralelo ok) ───────────────────────┘
```

- 10 antes do 9 (a passada de copy revisa as páginas novas do site).
- 8 e 12 são independentes entre si e dos demais (bases: `dev`).
- 11 por último — revisa o estado final de tudo. Requer a skill `/design-review` (gstack) instalada no Claude Code; se não aparecer lá, o prompt tem fallback com checklist equivalente.
- Merge na `dev` a cada épico verde, como na onda 1.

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
- ~~**BRy** (quando retomar o ICP): conta dev no BRy Cloud…~~ ⛔ **CADUCOU em 20/08/2026 (D50): o fornecedor NÃO é mais a BRy.** É a **Certillion (e-Sec)**, as credenciais já chegaram por e-mail em 20/08, e o adapter da BRy foi removido do código em 24/08. O que resta de ação sua está na `SPEC-ICP-CERTILLION` (`passos_humanos`) — em resumo: **uma assinatura real com certificado ICP + print do validador externo**, e os dois e-mails ao fornecedor (aval por escrito para usar a credencial de integração em produção, e quem paga a franquia do PSC). ⚠️ Não existe homologação nesta API: toda assinatura é real e sai do balde de 200/mês.
- **DPO/contato**: criar caixa `privacidade@` (ou definir e-mail) para o canal do titular exigido pelo §12 dos termos.
- **Domínios/deploy**: 2 projetos (site no domínio raiz, app em `app.`) quando a landing sair.
