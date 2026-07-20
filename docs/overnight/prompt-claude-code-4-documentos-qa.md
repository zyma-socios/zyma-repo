# Prompt Claude Code — Épico 4: Página Documentos + QA do dashboard (100% funcional)

> Rode na raiz do repo, em branch `feat/documentos-qa`, depois dos Épicos 1–3. Contexto obrigatório: `docs/overnight/01-estado-atual.md` (§1 tabela de stubs, §2, §4), `docs/overnight/02-regras-de-negocio.md` (§4), `docs/handoff-scribe.md`.
>
> Objetivo do Zyma: "garantir que o sistema de documentos e tudo do dashboard atual está 100% funcional". Parte A implementa o que falta; Parte B é caça-bugs sistemática com correção.

## Decisões já tomadas (não reabrir)
- `/documentos` é MEDICO/ADMIN (o nav já esconde de SECRETARIA — `components/dashboard/nav.ts`).
- Download de documento exige MEDICO/ADMIN (corrigido no Épico 1 — não reverter).
- Documento é imutável: sem editar/excluir na v1 (trilha CFM); se emitiu errado, emite outro (deixar claro na UI).
- Não mexer no pipeline do scribe além de bugs comprovados.

## Definition of Done
- [ ] `pnpm lint && pnpm check-types && pnpm build` verdes; vitest passando.
- [ ] `/documentos` funcional: lista global, filtros (tipo, paciente, período), busca, download, link p/ consulta de origem, empty state real, paginação/scroll para volume.
- [ ] Ficha do paciente → aba Documentos lista os documentos do paciente (mesmo componente-base).
- [ ] Rota legada `app/api/scribe/route.ts` + `lib/scribe.ts` + `lib/prontuario.ts`: consolidadas com o fluxo ativo (`lib/scribe-services.ts` + `api/worker/scribe`) — remover duplicação com segurança (ver Passo 3).
- [ ] Checklist de QA (Passo 4) executado; cada item: OK ou corrigido (com commit próprio) ou registrado como issue no relatório.

## Passo 1 — Página `/documentos`
- `app/(app)/documentos/page.tsx` (server, force-dynamic): `requireAppContext()`; bloquear SECRETARIA (redirect `/inicio`); `tenantDb()` → `document.findMany` com include patient (nome), orderBy desc, filtros via searchParams (`?tipo=&paciente=&de=&ate=&q=`), take 50 + cursor.
- Client `components/documents/documents-list.tsx`: tabela/lista responsiva — data, tipo (Badge por `DocumentKind` com labels pt-BR), paciente (link ficha), título, emissor, ações (Baixar → `getDocumentUrl`; Ver consulta → `/consultas/[sessionId]/revisao` quando `draftId` resolver a sessão). Filtros com `<Select>`/inputs do `@repo/ui`, estado na URL.
- Preparar campo visual para o Épico 5: se `Document.signedPdfKey` existir no schema (Épico 5 já rodado), Badge "Assinado ICP"; senão, ignorar (feature-detect pelo schema — escrever o componente tolerante).

## Passo 2 — Aba Documentos da ficha
- `app/(app)/pacientes/[id]/page.tsx`: substituir o placeholder da tab documentos por consulta real (`document.findMany({ patientId })`) reusando `documents-list` (variante compacta, sem coluna paciente). Contador de documentos do header da ficha passa a ser real.

## Passo 3 — Consolidar worker duplicado (com cuidado)
- Confirmar por grep que NADA aponta para `app/api/scribe/route.ts` (fluxo ativo usa `enqueue` → `WORKER_URL` → `api/worker/scribe`). Verificar `lib/scribe.ts` (`enqueueScribeJob`) — quem chama? Se o caminho ativo é `scribe-services.buildQueue()`, então: mover o que for útil, deletar o morto (`api/scribe/route.ts` e exports órfãos), atualizar o matcher de `proxy.ts` (entrada `api/scribe`), rodar testes.
- Se houver uso real dos dois caminhos, NÃO deletar: documentar no relatório qual é qual e unificar apenas os deps (`buildScribeDeps` vs `buildScribeService`).

## Passo 4 — Checklist de QA sistemático (executar de fato, com dev server + Stripe/adapters de dev)
Auth/Onboarding: signup → verificação → login → onboarding → cobrança `?novo=1` · reset de senha · Google (se env) · convite (Épico 1) ponta a ponta.
Agenda: criar/editar/arrastar/cancelar consulta · consulta retroativa (checkbox Realizada) · sobreposição de horários renderiza lado a lado · feed ICS abre no Google Calendar (sem PHI) · rotação de token mata o link antigo.
Pacientes: criar (CPF inválido rejeitado) · editar · importar CSV e XLSX (modelo baixável, erro de linha reportado) · kanban drag + "Mover para" acessível · filtros/busca · stages ADMIN-only (criar/renomear/excluir/reordenar) · ficha: tabs, calendário, briefing.
Scribe: consentimento obrigatório · captura PC (mic) · captura celular (QR, `?t=` uso único/expiração) · manual · SSE atualiza estado · falha de processamento → retry → descartar (agora ADMIN/MEDICO only) · revisão: editar campos, marca "Editado", salvar, aprovar (AlertDialog) → imutável + hash exibido · pós-aprovação: emitir receita/atestado/pedido com PDF correto (acentos, quebra de linha longa, nome/CRM) · compartilhar: criar link, 2º fator errado 8× → rate limit, expirar/revogar, escopos (só documentos / +orientações / prontuário completo).
Documentos: página nova + aba da ficha (este épico).
Billing: gating por status (simular PAST_DUE no banco) · página cobrança com uso (Épico 2) · rotas API pagas retornam 402 sem assinatura (Épico 1).
Notificações: geradas 1×/dia, dedupe, marcar lidas.
Dashboard `/inicio`: métricas batem com o banco de teste · links rápidos CRUD · saudação/tema/dark mode · mobile tab bar · sidebar colapsa e persiste.
A11y/UX transversal: foco visível, `Esc` fecha dialogs, toasts de erro em toda action `{ok:false}`, skeletons, reduced-motion.
Estados vazios: conta nova zerada — toda tela tem empty state digno (sem crash com 0 registros).

## Passo 5 — Correções
- Bugs achados: corrigir no ato se localizados e de baixo risco (commit por bug, mensagem `fix(area): descrição`); estruturais → registrar no relatório com repro. NUNCA "consertar" mudando regra de negócio — consultar `02-regras-de-negocio.md`.

## Passo 6 — Verificação
- `pnpm build` + suíte completa. Relatório final: tabela do checklist (item → OK/corrigido/issue), lista de commits, issues abertas com repro, e qualquer divergência com `01-estado-atual.md`.
