# Prompt Claude Code — Épico 8 (Onda 2): Breadcrumbs + sidebar com accordion

> Rode na raiz do repo (base: `dev`), branch `feat/navegacao`. Contexto: `docs/overnight/02-regras-de-negocio.md` §5-bis. Estado atual mapeado: NÃO existe nenhum breadcrumb no projeto; só `pacientes/[id]` e `/privacidade` têm "voltar"; a sidebar (`components/dashboard/app-shell.tsx`, linhas ~129-166) renderiza `nav.ts` como lista plana sem subitens; as subpáginas `ajustes/usuarios`, `ajustes/cobranca`, `consultas/nova`, `consultas/[sessionId]`, `consultas/[sessionId]/revisao` e `/financeiro` não têm navegação de volta.

## Decisões já tomadas (não reabrir)
- Componente `PageHeader` (breadcrumb + título + slot de ações) reutilizável; breadcrumb com itens intermediários clicáveis e o atual como texto (aria-current="page").
- Sidebar: item com subpáginas vira grupo accordion — hoje só **Ajustes** (Usuários, Cobrança). Estrutura de dados genérica (`children` em `NavItem`) para futuros grupos.
- Accordion expande automaticamente quando uma subrota está ativa; chevron rotaciona; estado persistido em localStorage (`zyma.nav-expanded`); com sidebar colapsada, subitens aparecem em tooltip/flyout (ou o clique expande a sidebar — escolher o mais simples e documentar).
- MobileTabBar inalterada (subpáginas seguem acessíveis via página índice + breadcrumb).

## Definition of Done
- [ ] `pnpm lint && pnpm check-types && pnpm build` verdes; vitest passando.
- [ ] `@repo/ui/breadcrumb` (+ uso via `PageHeader` em `apps/web/components/dashboard/page-header.tsx`): acessível (nav aria-label="breadcrumb", ol/li, separador decorativo aria-hidden), truncamento com ellipsis p/ nomes longos (ex.: paciente).
- [ ] Breadcrumbs aplicados: `ajustes/usuarios` (Ajustes → Usuários), `ajustes/cobranca` (Ajustes → Cobrança), `consultas/nova` (Consultas → Nova consulta), `consultas/[sessionId]` (Consultas → Sessão), `consultas/[sessionId]/revisao` (Consultas → Sessão → Revisão), `pacientes/[id]` (Pacientes → {nome}; substitui o ArrowLeft atual mantendo a estética), `/documentos`, `/financeiro`, `/agenda`, `/consultas`, `/pacientes` (nível 1: só título via PageHeader, sem trilha).
- [ ] Sidebar: RBAC por subitem (Usuários/Cobrança = ADMIN — herda do pai hoje, mas o campo `roles` existe por subitem); `isActivePath` marca pai E subitem corretos (Ajustes ativo em /ajustes/*, subitem exato).
- [ ] Zero regressão: colapso da sidebar, tooltips, MobileTabBar "Mais", foco visível/teclado no accordion (setas/Enter/Escape, aria-expanded).

## Passos
1. `packages/ui/src/breadcrumb.tsx` (tokens do DS, sem hex) + `apps/web/components/dashboard/page-header.tsx` (server-safe; recebe `breadcrumbs: {label, href?}[]`, `title`, `actions?: ReactNode`).
2. `nav.ts`: `NavItem` ganha `children?: NavSubItem[]`; Ajustes ganha os 2 subitens; ajustar `navItemsFor` (filtra subitens por role) e `isActivePath`.
3. `app-shell.tsx`: renderizar grupos com accordion (Radix Collapsible ou details estilizado — preferir Radix, já é dependência via @repo/ui); persistência; comportamento colapsado.
4. Aplicar `PageHeader` página a página (títulos h1 atuais migram para dentro dele — sem duplicar h1).
5. Verificação: navegar todas as rotas com os 3 papéis (Recepção não vê Ajustes), teclado, mobile, build. Relatório com screenshots antes/depois de Ajustes e Revisão.
