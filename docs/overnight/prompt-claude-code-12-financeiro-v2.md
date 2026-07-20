# Prompt Claude Code — Épico 12 (Onda 2): Financeiro v2 (fluxo de caixa, contas a pagar/receber, repasse)

> Rode na raiz do repo (base: `dev`), branch `feat/financeiro-v2`. Contexto obrigatório: `docs/overnight/02-regras-de-negocio.md` §5.2 (modelo decidido) e §5.3 (integrações = roadmap, **NÃO implementar aqui**). Estado v1 (Épico 6): `AppointmentPayment` 1:1 (PENDENTE/PAGO/ISENTO), `ClinicPricing`, `/financeiro` com cards/filtros/CSV/recibo, `PricingCard` em Ajustes. Benchmark que orienta o escopo: table-stakes do mercado BR = parcelas, contas a pagar com categoria/recorrência, fluxo previsto vs realizado, repasse por profissional, multi-contas, relatórios (pesquisa 20/07 — iClinic/Feegow/Amplimed/etc.).

## Decisões já tomadas (não reabrir)
- **Ledger único** `FinanceTransaction` como espinha dorsal (§5.2): RECEITA|DESPESA|TRANSFERENCIA · PREVISTO|REALIZADO · conta, categoria, competência/vencimento/pagamento, parcelas via `groupId` (x/N), recorrência mensal, vínculos opcionais (`appointmentId`, `professionalId`, `patientId`).
- Consulta continua gerando receita automaticamente (preservar a integração agenda→financeiro do v1). `AppointmentPayment` é **absorvido**: migração de dados para o ledger + código v1 adaptado (recibo continua existindo por transação de receita de consulta).
- Repasse: `PayoutRule` por profissional (% ou fixo; base BRUTA ou LÍQUIDA de taxa de cartão); fechamento de período gera DESPESA "Repasse — {profissional} {período}" PREVISTA, baixável.
- Taxas de cartão: por método/config da clínica (`feePercent` em formas CARTAO), armazenando `feeCents` calculado na transação (líquido derivável).
- RBAC (§5.2): Gestão tudo · Profissional vê as próprias receitas + repasse próprio · Recepção lança/edita recebimentos, sem agregados nem despesas. Usar `can()` com recurso `financeiro` ampliado (`read_all`, `read_own`, `record_income`, `manage_expenses`, `manage_settings`).
- Valores em centavos, BRL. Sem gateway/OFX/NFS-e/Open Finance nesta onda (§5.3 é roadmap).
- Linguagem neutra (§6-bis) desde já: "profissional", não "médico".

## Definition of Done
- [ ] `pnpm lint && pnpm check-types && pnpm build` verdes; vitest passando (incl. novos de domínio).
- [ ] Schema novo + RLS + migration + **script de migração de dados** v1→ledger (idempotente, com dry-run e contagem conferida; `AppointmentPayment` deprecado sem drop nesta onda).
- [ ] `/financeiro` reorganizado em tabs: **Visão geral** (fluxo de caixa), **A receber**, **A pagar**, **Repasses** (+ tab Config em Ajustes).
- [ ] Fluxo de caixa: saldo por conta + consolidado, série diária do período (entradas/saídas/saldo acumulado), **previsto vs realizado**, comparativo mensal 12 meses. Gráficos com componentes leves (SVG próprio ou recharts se já for dependência — NÃO adicionar lib nova sem justificar).
- [ ] A receber: lista com parcelas (x/N), vencimento, atraso destacado, baixa (total/parcial via ajuste da parcela), lançamento avulso (não ligado a consulta), parcelamento na criação (N parcelas com datas), recibo por transação paga.
- [ ] A pagar: CRUD com categoria, recorrência mensal (gera as próximas PREVISTAS; editar "só esta" vs "esta e futuras"), alerta visual de vencidas, anexo de comprovante (S3, prefixo `finance/`, mesmo padrão de storage).
- [ ] Contas (`FinanceAccount`): CRUD em Ajustes → Financeiro, transferência entre contas (par de transações atômicas), saldo inicial.
- [ ] Repasses: regra por profissional, tela de fechamento (período → prévia por profissional → confirmar → gera despesa + relatório CSV/PDF), status pago.
- [ ] Relatórios/CSV mantidos + XLSX (SheetJS `xlsx` já é dependência do web): receita por profissional/tipo, despesa por categoria, extrato por conta.
- [ ] AuditLog em toda mutação; Zod em `@repo/contracts` (`financeiro.ts` ampliado); zero regressão no fluxo v1 (consulta → receita → pagar → recibo).

## Passos
1. **Contratos + schema**: enums (`FinanceType`, `FinanceStatus`, `AccountKind`, `PayoutMode`, `PayoutBase`), models `FinanceAccount`, `FinanceCategory` (seed enxuto: Consultas, Procedimentos, Outras receitas · Aluguel, Pessoal, Insumos, Repasse, Impostos, Taxas de cartão, Outras despesas — `system: true` não deletável), `FinanceTransaction`, `PayoutRule`. RLS nas 4. Índices por `[tenantId, status, dueDate]` e `[tenantId, accountId]`.
2. **Domínio puro** (`packages/core/src/finance/`): cálculo de fluxo (agregação diária/mensal, previsto vs realizado), geração de parcelas, expansão de recorrência, cálculo de repasse (com base bruta/líquida) — funções puras com testes vitest.
3. **Migração**: script `packages/db/prisma/migrate-finance-v1.ts` (tsx): cria conta default "Caixa", categoria "Consultas", converte cada `AppointmentPayment` em transação (PAGO→REALIZADO com paidAt/method; PENDENTE→PREVISTO com dueDate = data da consulta; ISENTO→REALIZADO valor 0 com nota); relatório de contagem.
4. **Actions** (`lib/actions/financeiro.ts` ampliado, padrão universal): `createTransaction` (avulsa/parcelada), `settleTransaction` (baixa c/ conta+método+taxa), `updateTransaction`/`cancelTransaction` (regras: realizada só estorna, não edita valor), `createTransfer`, CRUD contas/categorias/regras de repasse, `closePayout(period)`, adaptação de `recordPayment`/`issueReceipt` v1 para o ledger.
5. **UI**: tabs + componentes (`components/financeiro/`): visão geral (cards + gráfico de barras/linha simples), listas com filtros na URL (período/conta/categoria/status/profissional conforme papel), dialogs de lançamento/baixa/transferência (máscara R$, datas pt-BR), Ajustes → Financeiro (contas, categorias, regras de repasse, taxas, preços por tipo de consulta do v1).
6. **Verificação**: cenários vitest de domínio (parcelas somam total com ajuste na última; repasse líquido desconta taxa; recorrência não duplica); manual: consulta nova gera receita prevista → concluir → baixar em "Banco" com cartão (taxa aplicada) → fechamento de repasse do mês gera despesa → fluxo de caixa bate com soma manual → export XLSX abre no Excel; papéis: Recepção não vê "A pagar"/agregados, Profissional só o próprio. `pnpm build`. Relatório final com o que ficou para §5.3 (OFX, NFS-e, Asaas, Pluggy).
