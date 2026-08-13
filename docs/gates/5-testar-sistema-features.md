# Sprint 5 · `testar-sistema:features`

| | |
|---|---|
| **Data** | 2026-08-10 |
| **Dono do gate** | quem rodou o sprint 5 (Claude Code) |
| **Veredito** | 🟢 passou — 942 testes verdes, 0 falhas, 6 pulados (pré-existentes) |
| **Escopo** | Sprint 5, feature 5.1 — redesenho das 7 telas + as mudanças de design system que ele arrastou |

## ⚠️ Os números são POR PACOTE, não por turbo

O `pnpm` está quebrado nesta máquina (`Permission denied` no binário — Device
Guard ou antivírus), então `turbo test` não roda. Cada suíte foi executada pelo
bin local do próprio pacote (`./node_modules/.bin/vitest run`). O total é soma
manual; não há relatório agregado do turbo para conferir contra.

## O que foi exercido

| Pacote | Arquivos | Testes | Resultado |
|---|---|---|---|
| `apps/admin` | 26 | **517** | 🟢 todos passam |
| `apps/web` | 31 (+1 pulado) | **348** (+6 pulados) | 🟢 todos passam |
| `packages/ui` | 8 | **77** | 🟢 todos passam |
| **Total** | **65** | **942** | 🟢 |

Os 6 pulados são pré-existentes e não têm relação com este sprint.

### As suítes que este sprint colocou em risco, e o que elas provam

| Suíte | Por que estava em risco | Resultado |
|---|---|---|
| `navegacao-em-voo.test.tsx` | O prompt do sprint exigia que o mecanismo continuasse valendo se o nav mudasse de forma. **Não precisou de adaptação**: ele resolve estado de URL de LISTAGEM, e o que mudou foi a moldura — a tira horizontal virou drawer. Nenhuma linha tocada | 🟢 |
| `sort-select-opcoes.test.ts` | O `SortSelect` passou de `sm:hidden` para `xl:hidden` (consequência do corte de coluna do B49) | 🟢 — o teste cobre as opções, e elas não mudaram |
| `cupons-tabela.test.tsx` | Trava a semântica de tabela no modo card de 375px, e o `TableCell` ganhou prop nova | 🟢 — a prop tem default idêntico ao comportamento anterior |
| `sino-avisos.test.tsx` (web) | O B52 mexeu na tipografia dos dois itens do sino | 🟢 — 15 testes |
| `a11y.test.tsx` (`packages/ui`) | Lock de `axe-core`; ganhou um caso novo para o `Sheet` | 🟢 — 14 casos, incluindo o drawer |
| `dialog-focus.test.tsx` | O `Sheet` reusa `use-restore-focus` (B75). Desfazer aquele mecanismo reabriria o B36 em 26 telas | 🟢 — 7 testes |

## Verificações além da suíte

| O quê | Comando | Resultado |
|---|---|---|
| Compilação de produção | `next build` no `apps/admin` | 🟢 **7 rotas compilam**: `/`, `/avisos`, `/clientes`, `/clientes/[tenantId]`, `/login`, `/planos`, `/suporte`, `/suporte/[ticketId]` |
| Tipos | `tsc --noEmit` em `apps/admin`, `apps/web` e `packages/ui` | 🟢 zero erros nos três |
| Guard de dado clínico | `node scripts/check-admin-access.mjs` | 🟢 *"@repo/db só no helper, models dentro do allowlist, sem SQL cru nem dado clínico"* |
| Lint | `eslint . --max-warnings 0` no `apps/admin` | 🟢 limpo |
| Regressão no `apps/web` | `tsc` + suíte completa | 🟢 — a mudança em `packages/ui/table.tsx` é aditiva: a prop `from` tem default igual ao comportamento anterior, e nenhum call-site do web a passa |

## O que este gate NÃO cobriu

- **Cenários de falha** (`testar-sistema:falhas`) não estavam no `gates` deste
  sprint e não foram rodados. O sprint é puramente frontend e não mexe em
  transação, rede externa ou concorrência.
- **Teste de interação real no painel**: todas as telas exigem sessão com 2FA.
  As suítes cobrem componentes e lógica de URL; a navegação ponta a ponta
  autenticada continua sendo conferência humana.
- **Carga**: irrelevante aqui — 22 clínicas, e o sprint não muda nenhuma query
  de listagem. A única mudança de leitura (comparação de período no Início)
  **removeu** uma query (`organization.count`) e acrescentou uma
  (`usageCounter.aggregate` do período anterior): saldo zero.
