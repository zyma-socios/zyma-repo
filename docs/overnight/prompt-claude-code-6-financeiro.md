# Prompt Claude Code — Épico 6 (OPCIONAL): Aba Financeiro (honorários)

> Rode na raiz do repo, em branch `feat/financeiro`, **por último** — só se os Épicos 1–4 estiverem verdes. Contexto obrigatório: `docs/overnight/02-regras-de-negocio.md` (§5 e §3.1), `docs/overnight/01-estado-atual.md` (§9 do mapa: financeiro é greenfield).
>
> Escopo v1 deliberadamente pequeno: controle de honorários por consulta. **NÃO** implementar: gateway de pagamento de paciente, NFS-e, repasse médico, convênios/TISS, conciliação.

## Decisões já tomadas (não reabrir)
- Model próprio `AppointmentPayment` 1:1 com `Appointment` (não inchar Appointment).
- Valores em centavos (`Int`), BRL only.
- RBAC: ADMIN vê/gerencia tudo; MEDICO vê as próprias consultas; SECRETARIA lança/edita pagamento (default do [DECIDIR] §3.1 — se o Zyma tiver revertido, ajustar) mas não vê agregados de outros médicos.
- Recibo é PDF simples (reusar padrão `lib/pdf.ts`), com aviso "Este recibo não substitui NFS-e".
- Nav: item "Financeiro" na sidebar (ícone Wallet/DollarSign) visível a ADMIN/MEDICO/SECRETARIA conforme acima (`components/dashboard/nav.ts`).

## Definition of Done
- [ ] `pnpm lint && pnpm check-types && pnpm build` verdes; vitest passando.
- [ ] Preço default por tipo de consulta configurável (ADMIN) e aplicado na criação de consulta; editável por consulta.
- [ ] Marcar PAGO/PENDENTE/ISENTO com método (DINHEIRO|PIX|CARTAO|CONVENIO|OUTRO) direto da agenda/dia e da página financeiro.
- [ ] `/financeiro`: cards (recebido no mês, a receber, consultas realizadas no período) + lista filtrável (período, médico [ADMIN], status, método) + CSV export.
- [ ] Recibo PDF por consulta paga (paciente, valor por extenso simples, data, emissor) armazenado no S3 (`receipts/`) e baixável.
- [ ] AuditLog em toda mutação (`payment.recorded`, `payment.updated`, `pricing.updated`).

## Passo 1 — Schema + contratos
- Prisma: `ClinicPricing { id, tenantId, apptType ApptType, priceCents Int, @@unique([tenantId, apptType]) }` e `AppointmentPayment { id, tenantId, appointmentId @unique, priceCents Int, status PaymentStatus @default(PENDENTE), method PaymentMethod?, paidAt DateTime?, receiptPdfKey String?, notes String?, timestamps }` + enums `PaymentStatus { PENDENTE, PAGO, ISENTO }`, `PaymentMethod { DINHEIRO, PIX, CARTAO, CONVENIO, OUTRO }`. RLS nas duas (`enable-rls.sql`) + migration.
- `packages/contracts/src/financeiro.ts` (exportar no index): `SetClinicPricingSchema`, `RecordPaymentSchema` (status+method coerentes: PAGO exige method e paidAt default now; ISENTO zera), `FinanceFilterSchema` (período default mês corrente).

## Passo 2 — Actions (`lib/actions/financeiro.ts`, padrão universal do repo)
- `setClinicPricing` (ADMIN) · `recordPayment(appointmentId, input)` (RBAC acima; cria/atualiza o 1:1; consulta CANCELADO não recebe pagamento; FALTOU pode → cobrança de no-show fica fora, registrar ISENTO/PAGO manual) · `issueReceipt(appointmentId)` (MEDICO/ADMIN; exige PAGO; gera PDF, salva `receiptPdfKey`) · `getReceiptUrl` (mesmo RBAC do download de documentos).
- Na criação de `Appointment` (`lib/actions/appointments.ts`): snapshot do preço default do tipo → criar `AppointmentPayment` PENDENTE junto (na mesma transação) quando houver pricing configurado; sem pricing → sem registro (financeiro "desligado" até configurar).

## Passo 3 — UI
- `/ajustes` → card "Financeiro" (ADMIN): dialog com os 3 preços por tipo (PRIMEIRA/RETORNO/ROTINA), máscara R$.
- `app/(app)/financeiro/page.tsx` (server, force-dynamic) + `components/financeiro/`: cards de resumo (agregações via `tenantDb`), filtros na URL, lista (data, paciente→ficha, médico, tipo, valor, status Badge, método, ações: marcar pago [dialog], recibo). Export CSV client-side (papaparse já disponível).
- Agenda `day-detail.tsx` / `appointment-dialog.tsx`: chip de status de pagamento + ação rápida "Marcar pago" (respeitando RBAC) — mínimo invasivo.
- MEDICO: filtro travado em si mesmo; SECRETARIA: sem cards agregados por médico, só lista + lançar.

## Passo 4 — Recibo PDF
- `lib/pdf.ts`: `renderReceiptPdf` seguindo o visual dos documentos (cabeçalho Zyma/clínica, "RECIBO", nº sequencial por clínica [`AppointmentPayment.id` curto ok na v1], paciente, descrição "Serviços médicos — {tipo} em {data}", valor, método, emissor+CRM, aviso NFS-e).

## Passo 5 — Verificação
- Vitest das actions (RBAC por papel, transições de status, coerência PAGO⇄method).
- Manual: configurar preços → criar consulta (snapshot) → concluir → marcar pago Pix → recibo → conferir `/financeiro` (cards batem com soma manual) → CSV. MEDICO não vê consulta de outro; SECRETARIA lança mas não vê agregados.
- `pnpm build`. Relatório com TODOs (nº de recibo formal, no-show fee, NFS-e ficam para v2).
