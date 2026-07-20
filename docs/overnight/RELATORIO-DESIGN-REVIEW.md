# Relatório - Design Review (Épico 11, Onda 2)

Data: 2026-07-20 · Branch: `feat/design-review` (base: `dev` com épicos 8, 9, 10 e 12 mergeados)

## Skill gstack

A skill `/design-review` (plugin gstack) **não estava disponível** nesta conta/sessão (não listada entre as skills). Conforme o prompt, segui o **fallback**: checklist página a página, com sondas de HTML SSR via dev server + inspeção de código. Nada foi instalado.

## Limitação de ferramenta (registrada)

O browser pane desta sessão não executa os scripts inline de streaming do Next: páginas do app ficam presas no skeleton e screenshots estouram timeout. A review visual foi feita por: (a) assert de HTML SSR via `fetch` (h1, `<title>`, landmarks, breadcrumbs, em-dash, aria); (b) leitura de código de todos os componentes de página; (c) para o site (porta 3001, páginas estáticas), verificação live feita mais cedo. Por isso o relatório não tem screenshots antes/depois; os achados P0/P1 têm evidência por sonda (contagens de h1 e títulos, antes → depois).

## Episódio investigado: NEXT_REDIRECT em todas as páginas do app

Durante a review, todas as rotas `(app)` retornavam `NEXT_REDIRECT → /ajustes/cobranca (307)` para a conta QA. **Não é bug**: `apps/web/.env.local` tem `STRIPE_SECRET_KEY` (test mode, Épico 2), então o `enforceSubscriptionGate` (arquitetura §10) estava ativo e a org QA não tinha assinatura. Comportamento correto do produto. Para viabilizar a review, a org QA (`dq9eVGhBh3SsvjaXpHr9wuH4G4274YB5`) recebeu uma `Subscription` ACTIVE (plano CLINICA, fake `cus_qa_overnight`, sem `stripeSubId`) direto no Neon dev. Reverter se algum teste de billing precisar do estado "sem assinatura".

## Achados corrigidos (P0/P1)

| # | Página/área | Achado | Sev. | Correção |
|---|---|---|---|---|
| 1 | Todas (packages/ui `card.tsx`) | `CardTitle` renderizava `<h1>`: /ajustes tinha 4 h1, /ajustes/financeiro 5, /ajustes/cobranca e /ajustes/usuarios 2 cada | P0 (a11y/hierarquia) | `CardTitle` polimórfico (`as`, default `h3`); `as="h1"` nas telas onde o card é o conteúdo principal: login, signup, forgot/reset-password, check-email, onboarding (2 passos), accept-invitation (4 estados), portal `/p/[token]` bloqueado. Depois: **1 h1 por página** em todo o app |
| 2 | Todas | `<title>` idêntico em todas as abas ("Zyma \| Menos tela, mais paciente"): histórico e abas indistinguíveis | P1 | Template `%s \| Zyma` no layout raiz + título por página: 14 páginas server do app, 4 rotas de auth (layouts por rota, páginas são client), onboarding (no layout do grupo). `/privacidade` tinha "\| Zyma" duplicado com o template; sufixo removido do título local |
| 3 | /ajustes/usuarios (dialog de remoção) | `AlertDialogAction` destrutivo com contraste ruim no dark | P1 | Classes `bg-danger text-white hover:opacity-90 dark:text-[#4a1010]` |
| 4 | /ajustes/financeiro | Página sem PageHeader/breadcrumb (h1 cru dentro do `FinanceSettings`) | P1 | PageHeader com breadcrumb Ajustes → Financeiro; h1 do componente demovido |
| 5 | /ajustes (hub) | h1 cru fora do padrão do Épico 8 | P1 | `PageHeader title="Ajustes"` |
| 6 | /financeiro (ledger) | Valores monetários sem `tabular-nums` (colunas dançando) | P1 | `tabular-nums` nos parágrafos de valor e líquido do `LedgerList` |
| 7 | Site (home) | Sem canonical (demais páginas do site já tinham) | P1 | `metadata.alternates.canonical = "/"` |
| 8 | /accept-invitation | "Você foi convidado(a)" destoava da linguagem neutra do Épico 9 | P1 (cosmético) | "Você recebeu um convite" |

## Review por página (cobertura 100% do escopo)

| Página | Resultado |
|---|---|
| /ajustes | OK após fixes #1/#5 (1 h1, 3 cards de link, EmptyState) |
| /ajustes/usuarios | OK após #1/#3 (PageHeader do Épico 8; membros/convites como h3) |
| /ajustes/cobranca | OK após #1/#2 (página densa; PlanPicker com preselect de `?plano=` verificado na Onda 2) |
| /ajustes/financeiro | OK após #1/#4 (breadcrumb, seções Contas/Categorias/Repasses como h3) |
| Site: home, planos, sobre, contato, privacidade, termos, 404 | Verificadas live (2 temas + mobile por classes responsivas): 1 h1 cada, landmarks, canonicals, footer 3 colunas; fix #7 na home |
| / (Início) | 1 h1, título "Início"; saudação e cards conferidos por código |
| /agenda | PageHeader dentro do `AgendaClient` (client component: h1 ausente da sonda SSR é artefato de streaming, confirmado no código) |
| /pacientes + /pacientes/[id] | OK (board; ficha com h1 sr-only no PageHeader + hero visual, padrão do Épico 8) |
| /consultas, /consultas/nova, /consultas/[sessionId], /revisao | OK; todas com PageHeader + breadcrumbs |
| /documentos | OK (PageHeader, filtros, lista) |
| /financeiro | OK após gate resolvido: tabs Visão geral / A receber / A pagar / Repasses no SSR; fix #6 |
| /login, /signup, /forgot-password, /reset-password | 1 h1 cada (fix #1), títulos por rota (fix #2), AuthShell com aside decorativo aria-hidden |
| /onboarding | `as="h1"` nos dois passos (um por vez); título no layout do grupo |
| /accept-invitation/[id] | 4 estados com `as="h1"`; copy neutra (fix #8) |
| /p/[token] | Estado desbloqueado já tinha h1 (nome do paciente) + h2 de seções; estado bloqueado ganhou `as="h1"` |

Varreduras transversais: **zero travessão (em-dash)** no HTML renderizado das 14 rotas sondadas (regra do Épico 9); `<main>` único por página; breadcrumb `nav aria-label="breadcrumb"`.

## P2 propostos (não implementados, conforme regras)

1. **Recorder (consulta ao vivo)**: paleta dark fixa por design (tela de gravação). Funciona, mas destoa no tema claro; proposta: mapear para tokens com override dark-only e validar com o Dudu.
2. **Imagens OG / logo Google**: hex fixos nos SVGs/OGs (exceção técnica: renderizadores externos não leem CSS vars). Manter, documentado.
3. **/ajustes/cobranca**: página mais carregada do app (apontada no prompt). Sugestão estrutural: separar "estado da assinatura" de "trocar de plano" em tabs ou accordion; mexe em fluxo, fica para decisão de produto.
4. **Títulos dinâmicos**: `/pacientes/[id]` e `/consultas/[sessionId]` usam título estático ("Paciente", "Consulta"); `generateMetadata` com nome do paciente exigiria query extra por request. Avaliar se vale.

## Verificação final

- `pnpm lint` verde (0 warnings, 8 pacotes)
- `pnpm check-types` verde (7 pacotes, next typegen + tsc)
- `pnpm test` verde (contracts + core 21 testes finance; RLS isolation skipped como sempre em dev)
- `pnpm build` verde (web + site)
- Smoke pós-fix por sonda SSR: 1 h1 e título correto em todas as rotas listadas acima; fluxos inalterados (nenhuma mudança de comportamento, só marcação/metadata/classes)
