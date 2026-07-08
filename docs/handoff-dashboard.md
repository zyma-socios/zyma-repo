# Handoff — Dashboard (leva 1: Shell · Início · Pacientes · Ficha)

> Para o Claude Code. Stack: Next.js 16 App Router + TS + Tailwind v4 + shadcn/ui. Tokens: `design-system-app.md`. Complementa `handoff-auth.md`. Só telas autenticadas (com organização/clínica ativa).

## Overview
A primeira leva do app pós-login: a moldura (app shell) + as três telas iniciais. Persona: médico (principal), secretária, admin. Tudo escopado por `tenantId`/RLS; RBAC controla ações.

Telas: **App shell** (sidebar + topbar) · **Início** · **Pacientes** (kanban) · **Ficha do paciente**.

---

## 1. App shell

### Layout
- **≥1024px:** sidebar fixa (colapsável) 210px + conteúdo. Toggle de colapsar fica **à esquerda da busca** no topbar; colapsada vira 64px (só ícones, tooltip no hover).
- **<1024px:** sidebar some; navegação vira **tab bar inferior** fixa (Início, Pacientes, Agenda, Consultas, + "Mais" para o resto). Topbar simplificado.
- Estado do colapso persiste (localStorage).

### Sidebar
- **Logo encostada à esquerda** (sem padding-left extra) no topo.
- Itens: Início, Pacientes, Agenda, Consultas, Documentos, Ajustes — cada `ícone (lucide) + label`; ativo com `bg sec-container` + texto `on-sec-container` + peso 600 + barrinha à esquerda (cue não-cromático).
- **RBAC:** esconder itens que o papel não acessa (ex.: Ajustes/billing → admin).
- **Rodapé:** linha perfil (avatar iniciais + nome + clínica) e **botão "Sair"** (`lucide logout`) logo abaixo.
- "Agenda" = calendário/agendamentos; "Consultas" = lista de atendimentos gravados/rascunhos. (Papéis distintos, não fundir.)

### Topbar
- `[toggle colapsar]` · busca global (placeholder "Buscar paciente, consulta…", `aria-label`) · `[toggle tema]` · `[notificações]` · avatar (menu: perfil, trocar clínica, sair). Botões só-ícone com `aria-label`. Ao rolar, hairline aparece.

---

## 2. Início

### Ordem (de cima para baixo)
1. **Saudação + destaque:** "Bom dia/Boa tarde/Boa noite, {primeiro nome}" (por horário) + data. À direita, **card destaque com o nº de consultas do dia** (`bg primary`, número grande). Grafismo molecular sutil no fundo do bloco. Sem "você tem X consultas" (redundante). Sem emoji.
2. **Ações:** `Nova consulta` (botão **primário** sólido) e `Novo paciente` (botão **tonal** — `bg sec-container`/`text on-sec-container`; NUNCA outline/link). 44px.
3. **Consultas de hoje:** painel com toggle **Calendário (padrão) / Lista** (segmented). Calendário = agenda do dia (faixas por hora com blocos de consulta; bloco tem paciente, horário, e ação `Iniciar` para agendadas / `Ver rascunho` para feitas). Lista = mesma info em linhas.
4. **Rascunhos para revisar:** lista (paciente, horário da consulta, badge "Pronto", ação `Revisar`). "Ver todos" → Consultas.
5. **Métricas (fim):** cards pequenos — `Rascunhos p/ revisar`, `Documentadas na semana`. (Sem "tempo economizado".)

### Dados
- nº consultas hoje, agenda do dia = `Appointment` do dia (tenant). Rascunhos = `ProntuarioDraft state=READY`. Métricas: contagens.

---

## 3. Pacientes (kanban)

### Layout
- Header: título "Pacientes" + `Importar planilha` (secundário/outline) + `Novo paciente` (tonal).
- **Filtros em chips** (não botão "Filtros"): "Todos", "Meus pacientes", "Com retorno", "Rascunho pendente" + **busca** (nome/CPF). Chip ativo `bg primary`/texto `on-primary`.
- **Board kanban** com colunas **configuráveis pela clínica** + coluna tracejada `+ Coluna` ao fim; cada header tem nome, contagem e menu (`⋯` → renomear/remover/reordenar). "Gerenciar colunas" abre o mesmo controle.
- **Card do paciente:** avatar (iniciais), nome, meta curta (última consulta / retorno / cadastro) e **tag secundária** opcional (ex.: "Rascunho pronto", "Retorno agendado") — é informação, não a posição. Card é **arrastável** (dnd) entre colunas → muda o estágio.
- Clicar no card → **Ficha do paciente**.

### Schema (adição necessária)
- `PatientStage` (tenant-scoped): `id, tenantId, name, order`. Seed default por clínica: "Novos", "Em acompanhamento", "Aguardando retorno", "Alta".
- `Patient.stageId` → referência (nullable → cai em "Novos"). Mover card = update `stageId` + `AuditLog`.

### Importar planilha (bulk insert)
Fluxo em passos (Dialog/Sheet): **1)** baixar modelo (CSV/XLSX com colunas Nome, Nascimento, Telefone, CPF…), **2)** upload, **3)** mapear colunas → campos, **4)** preview com validação (Zod; linhas inválidas destacadas), **5)** confirmar → cria em lote (tenant) + resumo (X criados, Y ignorados). Parsers: CSV via papaparse, XLSX via SheetJS.

---

## 4. Ficha do paciente

### Layout
- Back "← Pacientes". **Cabeçalho:** avatar grande, nome, meta (idade, sexo, telefone, CPF mascarado), **tag do estágio** (kanban) + ações `Nova consulta` (primário) e `Editar` (tonal). Grafismo molecular sutil.
- **Stats:** Consultas · Última consulta · Próximo retorno · Documentos.
- **Tabs:** Visão geral (padrão) · Consultas · Documentos · Dados.
- **Visão geral:** 2 colunas.
  - **Esquerda:** `Histórico de consultas` em **timeline** (data, tipo, título/queixa, ações: Ver prontuário, Receita).
  - **Direita:** **Calendário mensal dos dias de consulta** (dia com consulta = `bg primary`; retorno futuro = borda tracejada `warning`; hoje = anel `mint`; navegável ‹ ›; legenda). Abaixo: **Resumo (Zyma IA)** [ver nota] e **Documentos recentes** (ícone + nome + data + download).

### Nota — Resumo (IA)
Diferencial (copiloto resume o histórico do paciente). Decisão pendente: **MVP-light** (resumo simples do último prontuário) ou **roadmap**. Marcar como opcional/feature-flag; não bloquear a ficha.

---

## 5. Componentes (shadcn + custom)
| Componente | Base | Notas |
|---|---|---|
| Sidebar + colapso | custom | RBAC, tooltip colapsada, persist |
| Tab bar mobile | custom | <1024px, fixa embaixo |
| Topbar | custom | busca, tema, avatar-menu |
| Botão primário / **tonal** / outline | `button` | tonal = novo variant (sec-container) — adicionar ao DS |
| Metric card | custom | label + número |
| Segmented (Calendário/Lista) | `tabs`/custom | — |
| Day agenda (Início) | custom (date-fns) | blocos por hora |
| Month calendar (ficha) | custom (date-fns) | dias destacados |
| Kanban board | `@dnd-kit` | colunas + cards arrastáveis, teclado |
| Filter chips | `toggle`/custom | seleção |
| Import wizard | `dialog` + papaparse/SheetJS | passos + preview |
| Patient card | `card` | avatar, tag |
| Timeline | custom | histórico |
| Tabs (ficha) | `tabs` | — |
| Avatar, Badge, Dropdown, Tooltip, Sonner, Skeleton, Alert | shadcn | — |

Botão **tonal** (novo): claro `bg #adedd3 / text #004f35`; escuro `bg #0b513d / text #b0f0d6`. Hover levemente mais escuro. Adicionar ao `design-system-app.md`.

---

## 6. Estados & interações
| Elemento | Estado | Comportamento |
|---|---|---|
| Sidebar | toggle | expande/colapsa 210↔64px, persiste |
| Card kanban | drag | segue o cursor; coluna alvo realça; solta → update stage + toast; falha → volta |
| Consultas | toggle | Calendário↔Lista (padrão Calendário), persiste |
| Card/linha | hover | leve `surface-2`; foco visível |
| Ações | loading | spinner, sem "pulo" |
| Tema | toggle | claro↔escuro (next-themes) |

---

## 7. Responsivo
| BP | Mudanças |
|---|---|
| ≥1280 | shell completo; kanban 4+ colunas visíveis; ficha 2 colunas |
| 1024–1280 | kanban com scroll horizontal; ficha 2 colunas mais estreitas |
| 768–1024 | sidebar → **tab bar inferior**; Início em 1 coluna; kanban scroll-x; ficha 1 coluna (calendário acima do histórico) |
| <768 | tudo empilhado; hero com número acima da saudação; cards full-width; import em tela cheia |

---

## 8. Edge cases
- **Sem pacientes:** empty state com grafismo molecular + "Cadastre o primeiro paciente" / "Importar planilha".
- **Sem consultas hoje:** card destaque "0" + mensagem "Nada agendado — que tal iniciar uma consulta avulsa?".
- **Paciente sem histórico:** timeline vazia com CTA "Nova consulta".
- **Muitas colunas no kanban:** scroll horizontal com sombra de borda.
- **Nomes/planilhas longos:** truncar com tooltip; import valida tamanho.
- **Loading:** skeletons (cards, linhas, calendário). **Erro:** estado com retry.

---

## 9. Acessibilidade
- Alvos ≥44px; foco visível (anel `primary`); **botões só-ícone com `aria-label`**.
- Badges/tags = cor **+ texto** (nunca só cor). Item ativo da sidebar com cue não-cromático (peso + barra).
- **Kanban por teclado:** mover card via foco + setas/atalho (dnd-kit keyboard sensor); anunciar mudança de coluna (aria-live).
- **Calendário:** grid navegável por teclado; cada dia com `aria-label` ("8 de julho, 1 consulta"); dias com consulta não dependem só de cor (marcador + label).
- Tabelas/kanban com `role` adequado; landmarks (`nav`, `main`); `<h1>` por página.
- Contraste AA (texto `#5b6b63`/`#9fb0a6`; primária ok nos dois temas). `prefers-reduced-motion` desliga drag-spring e reveal.

---

## 10. Motion
Reveal de seções (fade+translate 6–8px, stagger). Drag do kanban com leve spring. Colapso da sidebar 200ms. Toggle Calendário/Lista com crossfade. Tudo respeitando `prefers-reduced-motion`.

---

## 11. RBAC (resumo)
- **Médico:** tudo clínico (consultas, prontuário, documentos, pacientes).
- **Secretária:** agenda, pacientes, import; sem aprovar prontuário/emitir receita.
- **Admin:** + Ajustes (usuários, clínica, billing, gerenciar colunas do kanban).
Aplicar checagem no server (não só esconder na UI).

## 12. Backlog ligado
"Queremos te ouvir" (feedback), kanban configurável (settings + `PatientStage`), import de planilha, Resumo IA — ver `backlog-produto.md`.
