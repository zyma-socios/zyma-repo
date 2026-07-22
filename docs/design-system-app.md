# Zyma — Design System do App (componentes) v1

> Constrói sobre o `DESIGN.md` (Clinical Emerald). Aqui: foundations + biblioteca de componentes com variantes/estados, mapeados para **shadcn/ui + Tailwind v4**, prontos para virar `design-handoff` e código. Vive em `packages/ui`.

## 1. Fundamentos

### 1.1 Cores (papéis semânticos)
Mapear os tokens do DESIGN.md para **papéis** (não usar hex solto nos componentes):

| Papel | Light | Dark | Uso |
|---|---|---|---|
| `bg` | #f7faf5 | #0c100e | fundo da página |
| `surface` | #ffffff | #181d19 | cards, painéis |
| `surface-2` | #f1f5ef | #222823 | zebra, hover sutil, sidebar |
| `border` | #e4efe8 | #2d332e | divisórias, inputs |
| `text` | #181d1a | #e3e8e4 | texto primário |
| `text-2` | #3f4943 | #bfc9c1 | secundário |
| `muted` | #5b6b63 | #9fb0a6 | placeholder, captions |
| `primary` | #006948 | #5ee0a4 | marca, ações principais |
| `on-primary` | #ffffff | #00382a | texto sobre primary |
| `mint` | #34b27b | #5ee0a4 | realce, sucesso |
| `sec-container` | #adedd3 | #0b513d | chips, badges suaves |
| `danger` | #ba1a1a | #ffb4ab | erro/destrutivo |
| `warning` | #b8860b | #f0c000 | atenção |
| `info` | #185fa5 | #85b7eb | informação |

**Cores de status do prontuário** (usar consistentemente em badges/timeline):
- `Rascunho` → neutro (muted) · `Processando` → info · `Pronto` → mint/sucesso · `Em revisão` → warning · `Aprovado` → primary/verde forte · `Falhou` → danger.

### 1.2 Tipografia (Inter — pesos 400/600/700/800)
| Token | Tamanho | LH | Peso | Uso |
|---|---|---|---|---|
| display | clamp(2.25rem,4vw,3rem) | 1.05 | 800 | hero institucional |
| h1 | 1.875rem | 1.15 | 700 | título de página |
| h2 | 1.5rem | 1.2 | 700 | seção |
| h3 | 1.25rem | 1.3 | 600 | card/subtítulo |
| body-lg | 1.125rem | 1.6 | 400 | texto de destaque |
| body | 1rem | 1.6 | 400 | padrão |
| small | 0.875rem | 1.5 | 400 | apoio, tabela |
| label | 0.8125rem | 1.4 | 600 | labels de campo |
| overline | 0.75rem | 1.4 | 600 | eyebrow, UPPERCASE, 0.08em |

### 1.3 Espaçamento
Base 4px: `4 8 12 16 24 32 48 64 96`. Gutter 24. Padding de card 24. Gap de form 16.

### 1.4 Radius
`sm 8` (controles) · `md 12` (cards internos) · `lg 16` (cards) · `xl 24` (containers/modais) · `full` (pills/avatar).

### 1.5 Elevação
Elevação por **camada tonal** (DESIGN.md), não sombra. Ordem: `bg` < `surface-2` < `surface`. Sombra só em flutuantes (dropdown, popover, modal), sutil.

### 1.6 Motion
150–300ms, `ease-out`. Hover/press 150ms; entrada de painel 200–250ms; reveal com fade+translate 6–8px. Respeitar `prefers-reduced-motion`.

### 1.7 Ícones
**Lucide**, stroke 1.5, 20px inline / 24px máx. Nunca emoji. Ícone decorativo → `aria-hidden`; botão só-ícone → `aria-label`.

### 1.8 Grid & breakpoints
App shell: sidebar 260px + conteúdo fluido (máx. 1200 em páginas de leitura). Breakpoints 375 / 768 / 1024 / 1440. Sidebar vira drawer < 1024.

---

## 2. Componentes (variantes · estados · shadcn)

Estados padrão para todo controle: `default · hover · focus-visible · active · disabled · loading` e, quando houver entrada, `error`. Foco sempre visível (anel `primary` 2px).

### 2.1 Button — `shadcn: button`
- Variantes: `primary` (fill verde), `secondary` (outline), `ghost` (sem borda), `destructive` (danger), `link`.
- Tamanhos: `sm 32` · `md 40` · `lg 44`. Só-ícone quadrado (`icon` = 44).
  > **Contradição resolvida em 21/07/2026 (Épico 16).** Este item dizia `lg 48`
  > enquanto o §4 exige alvo ≥ 44px no toque e o §8 falava em 44px — e o código
  > (`packages/ui/src/button.tsx`) já usava 44. Ficou **44**: é o piso de
  > acessibilidade, é o que o §8 e o código dizem, e mudar para 48 alteraria a
  > altura de todo botão grande do app sem ganho. `sm 32` e `md 40` seguem
  > válidos para densidade em desktop/mouse — **em ação de toque, e em toda
  > ação destrutiva, use `lg` ou `icon` (44)**.
- Estados: hover escurece (primary→#004f35), loading com spinner + texto, disabled 40% sem sombra.
- Regra: **1 botão primário por tela/seção**; o resto secondary/ghost.

### 2.2 Input / Textarea / Select — `shadcn: input, textarea, select`
- Estrutura de campo: `Label` + controle + `helper`/`error`. Altura 40 (md). Borda `border`; focus anel primary; erro borda+texto `danger`.
- Select e Combobox (busca de paciente) via `command`/`popover`.

### 2.3 Checkbox · Radio · Switch — `shadcn: checkbox, radio-group, switch`
Marca em `primary`; foco visível; label clicável.

### 2.4 Badge / Status pill — `shadcn: badge`
- Suave: fundo `sec-container`/tint + texto do mesmo tom escuro.
- Usar o mapa de **status do prontuário** (2.1 cores). Ícone opcional à esquerda.

### 2.5 Card / Surface
`surface`, borda `border`, radius `lg`, padding 24. Sub-partes: header (título + ações), body, footer.

### 2.6 Table / DataTable — `shadcn: table` (+ TanStack Table)
Cabeçalho `surface-2`, linhas com hover `surface-2`, seleção por checkbox, densidade confortável (linha 48). Estados: `empty` (ilustração + CTA), `loading` (skeleton rows), paginação no rodapé. Uso: lista de pacientes, prontuários, agenda.

### 2.7 Navegação
- **Tabs** (`tabs`), **Breadcrumb** (`breadcrumb`), **Pagination**.
- **Sidebar** (app shell): logo no topo, itens `ícone + label`, item ativo com barra/again `sec-container`, agrupado por seção; colapsável; respeita RBAC (esconde o que o papel não acessa).
- **Topbar**: título da página, busca global, sino (futuro), **theme toggle**, menu do usuário (avatar → perfil, clínica, sair).

### 2.8 Overlays — `shadcn: dialog, sheet, popover, dropdown-menu, tooltip`
- `Dialog` (confirmações, formulários curtos), `Sheet` (drawer lateral p/ detalhe/edição), `Popover`/`DropdownMenu` (ações), `Tooltip` (dicas). Sombra sutil, radius `xl`, foco preso (focus trap), `Esc` fecha.

### 2.9 Feedback
- **Toast** (`sonner`): sucesso/erro/info; texto curto, sem "!".
- **Alert/Banner** (`alert`): avisos persistentes (ex.: consentimento pendente, assinatura vencida).
- **Skeleton** e **Spinner** para carregamento. **Empty state** e **Error state** padronizados (ícone + título + 1 linha + CTA).

### 2.10 Avatar / Iniciais — `shadcn: avatar`
Fallback com iniciais sobre `sec-container`.

### 2.11 Padrão de formulário — `shadcn: form` (react-hook-form + zod)
Label 600/label-size, campo, helper `muted`, erro `danger`; gap 16; ações fixas no rodapé (primário à direita). Validação por Zod (mesma da fronteira do backend).

---

## 3. Padrões de página

- **App shell:** Sidebar + Topbar + Content. `Page header` = título (h1) + breadcrumb + ações à direita.
- **Lista → detalhe:** DataTable → `Sheet`/página de detalhe (pacientes, prontuários).
- **Formulário:** card centralizado (auth) ou página com seções.
- **Estados sempre desenhados:** loading (skeleton), vazio (empty state), erro (retry). Nada de tela "morta".
- **Auth layout:** coluna centralizada, logo no topo, card `surface`, largura máx. 400; fundo com o grafismo molecular sutil.

---

## 4. Acessibilidade (AA)
Contraste ≥ 4.5:1 (texto) / 3:1 (UI); foco visível em tudo; navegação por teclado completa; `aria-label` em ícones-ação; alvos ≥ 44px no toque; `prefers-reduced-motion`; mensagens de erro associadas ao campo (`aria-describedby`).

### 4.1 Regras fixadas no Épico 25 — leia antes de criar componente

Parte do público é **médico de 50+, alguns com baixa visão, no celular entre
consultas**. Aqui acessibilidade não é conformidade abstrata: é a pessoa
conseguir usar. As regras abaixo já estão travadas por teste
(`packages/ui/test/a11y.test.tsx`, roda no `pnpm test` do turbo) — quebrar
qualquer uma reprova o build.

**1. Nome acessível em todo controle.** Botão só com ícone **precisa** de
`aria-label`. Sem ele, o leitor de tela anuncia "botão" — e a pessoa não sabe
se aquilo apaga a consulta ou abre o menu. É o erro mais repetido do
repositório.

**2. Ícone decorativo leva `aria-hidden`.** Se o ícone repete o que o texto ao
lado já diz, ele é decoração e não deve ser anunciado duas vezes. Ícone que
carrega informação sozinho precisa de rótulo, não de `aria-hidden`.

**3. Foco visível, sempre.** Nunca remova `outline` sem colocar outra coisa no
lugar. O padrão do DS é `focus-visible:ring-[3px] focus-visible:ring-ring` — se
você escreveu `outline-none`, a linha seguinte tem que devolver um indicador.

**4. Alvo de toque ≥ 44px.** Vale para ícone de ação em lista, chip, menu de
três pontos e paginação. Um ícone de 16px dentro de um botão de 44px está
certo; um botão de 24px não está. Área de toque pode crescer por padding sem
mudar o desenho.

**5. Rótulo associado, e erro em texto.** `<Label htmlFor>` ligado ao `id` do
campo; erro descrito por `aria-describedby`, **em texto** — cor sozinha não
transmite informação (WCAG 1.4.1). O mesmo vale para "obrigatório": marque
além da cor.

**6. Borda de campo é componente, não decoração.** `--input-border` precisa de
**3:1** contra o fundo do campo (WCAG 1.4.11). No tema claro o campo é branco
sobre superfície branca, então a borda é a **única** coisa que identifica o
campo. Valores atuais: `#5ba180` (claro, 3,06:1) e `#42715c` (escuro, 3,05:1).
Se mudar o matiz do DS, recalcule os dois.

**7. Movimento respeita `prefers-reduced-motion`.** Qualquer animação nova
entra pelos tokens de motion, que já têm o corte.

> **Onde corrigir:** se o problema está num componente de `packages/ui`,
> conserte lá. Foi assim que contraste por token e alvo de 44px escalaram — e
> é a diferença entre uma correção e trinta remendos.

---

## 5. Implementação (Tailwind v4 + shadcn)
- Tokens no `@theme` do `globals.css` (papéis da §1.1 como CSS vars, com `.dark`). shadcn lê as vars.
- `npx shadcn@latest add button input textarea select checkbox switch badge card table tabs dialog sheet dropdown-menu popover tooltip sonner avatar skeleton form alert breadcrumb` — depois re-tematizar pelas vars (não hardcode).
- Componentes compartilhados em `packages/ui`; o app importa de lá. Ícones `lucide-react`.
- Cada componente com estados `default/hover/focus/disabled/loading/error` já no estilo base.

---

## 6. Próximo passo
Aplicar este sistema desenhando as **telas de login/onboarding** (login, cadastro, recuperar senha, criar clínica), depois dashboard, depois institucional — cada uma com `design-critique` + `accessibility-review` + `design-handoff` antes de codar.

---

## 7. Tokens por tema (referência de implementação)

Cada tema é **autossuficiente**: nunca deixar o controle nativo herdar o tema do navegador. Definir `background`, `color` e `border-color` explicitamente via CSS vars.

### Botão
| Variante | Claro (bg / texto / borda) | Escuro (bg / texto / borda) |
|---|---|---|
| Primário | #006948 / #ffffff / — | #5ee0a4 / #00382a / — |
| Tonal | #adedd3 / #004f35 / — | #0b513d / #b0f0d6 / — |
| Secundário | transparent / #006948 / #006948 | transparent / #5ee0a4 / #5ee0a4 |
| Ghost | transparent / #006948 / — | transparent / #5ee0a4 / — |
| Destrutivo | #ba1a1a / #ffffff / — | #ffb4ab / #4a1010 / — |
| Disabled | opacidade 40%, sem sombra | opacidade 40%, sem sombra |

Hover: claro escurece primária → #004f35; escuro clareia → #7fe9b8. Foco: anel 3px `primary` a 15–18%.

### Input / Select / Textarea
| | Claro | Escuro |
|---|---|---|
| Fundo | #ffffff | **transparent** (sobre `surface`) |
| Texto | #181d1a | #e3e8e4 |
| Borda | #9cc7b3 (verde suave) | #3f6b57 (verde suave) |
| Foco (borda + anel) | #006948 + rgba(0,105,72,.15) | #5ee0a4 + rgba(94,224,164,.18) |
| Erro (borda + texto) | #ba1a1a | #ffb4ab |
| Placeholder | #5b6b63 | #9fb0a6 |

> Regra: fundo do input é branco (claro) ou transparente (escuro) — **nunca** um tom escuro chapado. A cor que identifica o campo é a **borda verde**, não o preenchimento.

### Badge de status (bg / texto)
| Status | Claro | Escuro |
|---|---|---|
| Rascunho | #eef1ee / #5b6b63 | #222823 / #bfc9c1 |
| Processando | #e6f1fb / #185fa5 | #0c2a44 / #85b7eb |
| Pronto | #e1f5ee / #0f6e56 | #0b3d30 / #5ee0a4 |
| Em revisão | #faeeda / #8a5a12 | #3d2f10 / #f0c000 |
| Aprovado | #adedd3 / #004f35 | #0b513d / #b0f0d6 |
| Falhou | #fcebeb / #ba1a1a | #3d1414 / #ffb4ab |

Implementação: declarar tudo como CSS vars em `:root` (claro) e `.dark` no `@theme` do Tailwind v4; os componentes shadcn só consomem as vars.

---

## 8. Adendo — Botão tonal (novo variant)

Além de primário/secundário/ghost/destrutivo, existe o **tonal** (preenchido suave, verde), para ações secundárias que precisam ter cara de botão (não de link) — ex.: "Novo paciente", "Editar".

| Variante | Claro (bg / texto) | Escuro (bg / texto) |
|---|---|---|
| Tonal | #adedd3 / #004f35 | #0b513d / #b0f0d6 |

Hover: escurece levemente o fundo. Mesmo alvo/altura dos demais (44px). Regra: **nunca** usar outline/link para ações primárias ou secundárias de destaque numa tela — outline fica reservado a ações neutras (ex.: "Importar planilha").
