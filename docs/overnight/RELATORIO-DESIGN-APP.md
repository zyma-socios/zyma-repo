# Relatório - Auditoria de design do app + ajuda contextual (Épico 16)

Data: 2026-07-21 · Branch: `feat/design-app` (base: `dev`)

Verificação pelo turbo: `lint` 6/6, `check-types` 7/7, `test` 4/4, `build` 3/3.

**Skills:** `conserta-design-ruim` instalada e aplicada. **`anima-ai` não está instalada** nesta máquina (só a primeira aparece em `~/.claude/skills/`), então não foi usada; as animações que toquei seguem o padrão que já existia no repo (`transition-*` curtas + `motion-reduce`).

**Sobre screenshots antes/depois:** o browser pane desta sessão não executa os scripts inline de streaming do Next, então screenshots de página autenticada estouram timeout (limitação registrada desde o Épico 11). A verificação foi feita por asserção de HTML SSR, medição de CSS computado no browser e cálculo de contraste. Onde eu não consegui evidência visual, digo abaixo.

---

## Bloco 1 (P0) — Gráfico de fluxo de caixa

### Decisão sobre lib de chart: **mantido SVG à mão, sem dependência nova**

O prompt sugeria que "recharts já está disponível no ecossistema do projeto". **Não está**: não há nenhuma lib de chart em nenhum `package.json` do monorepo. Adotá-la seria dependência nova. Optei por não adotar, por três motivos:

1. **Custo x uso**: recharts (+ d3) para um único gráfico em uma única página não se paga em bundle.
2. **O DoD exige contraste ≥3:1 em todo elemento gráfico nos dois temas.** Com SVG próprio isso é direto (`var(--primary)`, `var(--muted)`); com recharts seria brigar com defaults e reimplementar tema.
3. **Acessibilidade**: a resposta certa aqui é tabela equivalente `sr-only`, que eu escrevo igual nos dois casos. A lib não dá isso de graça.

O trabalho foi executado com verificação própria (`tsc` + `lint`) e todos os 8 defeitos foram endereçados:

| Defeito | Correção |
|---|---|
| Empty state era código morto (`points.length` nunca é 0) | Guard agora é "há movimento?" (algum valor diferente de zero), com `EmptyState` de verdade |
| Linha de saldo caindo na baseline invisível | `alignedDomain()` trata domínio degenerado (folga quando min = max) e arredonda para passo redondo |
| Barra "previsto" a `opacity 0.25` (~1,35:1) | Hachura diagonal 45° (pattern SVG) **mais** contorno sólido no token da série |
| `--border` como cor de eixo (1,32:1 no escuro) | Eixos, rótulos e crosshair em `--muted` (5,63:1 claro / 7,52:1 escuro) |
| Sem eixo Y, sem gridline, sem valor | Eixo Y com 5 marcações em BRL compacto, gridlines alinhadas, `PAD.left` de 8 para 52px |
| Duas escalas Y não rotuladas (enganoso) | Continuam duas, agora **rotuladas**: esquerda = movimento do dia, direita = saldo acumulado, com cabeçalho e legenda dizendo isso |
| `fontSize=10` renderizando ~5px a 375px | ResizeObserver + viewBox em pixels reais; fonte 12px (11 abaixo de 480), altura fixa 300px (240 no mobile) |
| Tooltip era `<title>` nativo | Tooltip HTML real, com crosshair, acessível por **foco** e respeitando `prefers-reduced-motion` |
| **A11y**: `role="img"` fazia o leitor ignorar os `<title>` internos | SVG virou `aria-hidden`; os dados vão numa **tabela `sr-only`** com `caption` e `th scope`. Navegação por teclado com roving tabindex (90 dias não viram 90 paradas de Tab) |

---

## Bloco 2 (P1) — Barra de ações do /financeiro

Era uma linha só com 9 controles heterogêneos e um `ml-auto` no meio. Reestruturado:

- **O `ml-auto` saiu.** Era a causa exata da "segunda linha desalinhada": quando os filtros enchiam a linha, o grupo de ações quebrava e o `ml-auto` o jogava para a direita, deixando duas linhas com âncoras opostas.
- **Uma ação primária por seção** (DS §2.1). Quem só lança receita (recepção) vê "Nova receita" direto; quem também lança despesa vê "Novo lançamento" com menu (Receita/Despesa). Isso resolve a crítica das **duas irmãs simétricas com pesos diferentes** sem justificativa, sem esconder nada.
- **CSV e XLSX são o mesmo verbo**: viraram "Exportar CSV"/"Exportar XLSX" dentro de um menu "Mais", junto com "Transferir entre contas" (que não é ação de topo).
- **Filtros num `<details>` próprio**, com cabeçalho "Filtros" de 44px. Ele vem aberto (o `open` está no elemento), mas agora é **um bloco só, colapsável**, e as ações ficam acima dele: no celular a pessoa vê ação e conteúdo sem rolar a toolbar inteira.

De 5 variantes de botão em sequência (primary, tonal, secondary, ghost, ghost) para **2** (primary + secondary).

---

## Bloco 3 (P1) — Sistema

### 3.1 Tokens de tipografia (a correção de maior alcance)

A escala do DS §1.2 **não existia em código** — cada arquivo reinventava h2/h3. Agora está em `theme.css` como token do Tailwind v4, com tamanho, altura de linha e peso juntos:

`text-display · text-h1 · text-h2 · text-h3 · text-body-lg · text-body · text-small · text-label · text-overline`

Aplicado em **19 arquivos**. Medido no browser (CSS computado): `text-h2` = 24px/28.8px/700, `text-h3` = 20px/26px/600, `text-body` = 16px, `text-small` = 14px — exatamente o DS.

O caso mais absurdo era `finance-tabs.tsx`: "Fluxo de caixa do período" como `<h2>` de **14px**, menor que o body de 16px, hierarquia invertida. Hoje **nenhum `<h2>` é menor que o corpo de texto** (verificado por varredura).

### 3.2 Espaçamento e largura

- **`p-5` (20px, fora da rampa do DS): 18 ocorrências, agora 0.** Todas viraram `p-6` (24px, padding de card padrão).
- **Gap raiz**: Agenda e Financeiro usavam `gap-4` (33% menos respiro que o resto do app). Ambos em `gap-6`.
- **Larguras**: as duas páginas irmãs de Ajustes usavam 1024 e 896. Unificadas em `max-w-5xl`.

### 3.3 Alvos de toque

- `ledger-list.tsx`: **Editar e Excluir** lançamento financeiro eram `size="sm"` (32px). Agora `size="icon"` (44px) — o variant correto já existia no `button.tsx` e simplesmente não estava sendo usado.
- `finance-settings.tsx`: o botão de excluir categoria era um `<button>` com `p-0.5`. Ganhou área de toque de 44px por `::after` invisível, sem inchar o chip.

**Contradição 44 vs 48 resolvida no doc** (`design-system-app.md` §2.1): ficou **44**. É o piso de acessibilidade do §4, é o que o §8 já dizia, e é o que o código sempre usou (`lg: h-11`). Mudar para 48 alteraria a altura de todo botão grande sem ganho. A resolução está escrita no próprio doc, com a data e o motivo.

### 3.4 Empty states com CTA

`ledger-list.tsx` serve "A receber" e "A pagar" — os dois vazios mais prováveis de um cliente novo, e o texto até mencionava a ação sem oferecer o botão. Ganhou prop `emptyAction` e agora mostra "Lançar receita"/"Lançar despesa", respeitando o papel.

### 3.5 Contraste e hex

- **`dark:text-[#4a1010]` eliminado**: virou o token `--on-danger` (branco no claro, tinta escura no escuro), como o DS §7 já previa. Contraste 6,46:1 (claro) e 9,01:1 (escuro).
- O `color-mix()` repetido em 3 telas virou o token `--surface-warning`.

Sobre "zero hex fora do theme.css": o hex do botão foi o único em componente e saiu. Os `color-mix()` restantes **compõem tokens** (`var(--warning)`, `var(--surface)`), não hex, então não violam a regra.

**Auditoria de contraste (calculada, dois temas):**

| Par | Claro | Escuro | Mín. |
|---|---|---|---|
| `--on-danger` sobre `--danger` | 6,46:1 | 9,01:1 | 4,5 |
| `--muted` sobre `--surface` (eixos, rótulos) | 5,63:1 | 7,52:1 | 3 |
| `--primary` sobre `--surface` (série) | 6,74:1 | 10,32:1 | 3 |
| `--danger` sobre `--surface` (série) | 6,46:1 | 10,07:1 | 3 |
| `--text-2` sobre `--surface` | 9,35:1 | 10,04:1 | 4,5 |

---

## Bloco 4 (P1) — /ajustes e navegação

**4.1** A página virou **lista de configuração com estado vivo**, em vez de 3 cards soltos num container de 1200px. Cada linha traz o estado atual, puxado do banco:

- Usuários: `N membros · N convites pendentes`
- Cobrança: `Plano Clínica · Ativa · até 12 de agosto`
- Financeiro: `N contas · N categorias`

Isso transforma o menu em painel: dá para decidir sem entrar.

**4.2 Bug corrigido:** `/ajustes/financeiro` existia como página e como card, mas **não no accordion da sidebar** — a rota era inalcançável pela navegação. Adicionada, junto com a entrada de `/ajuda`.

---

## Bloco 5 — Ajuda contextual e página de ajuda

**5.1 `InfoHint`** (`components/dashboard/info-hint.tsx`): ícone `Info` de 16px com nome acessível, que vira **Tooltip no desktop** (hover + foco) e **Popover no toque** (porque hover não existe no dedo, e `title=` nativo é inacessível no celular). Alvo de 44px por `::after`, sem inchar o texto ao lado.

Aplicado em 5 pontos, priorizando o vocabulário que ninguém adivinha:

1. **Fluxo de caixa** — barras sólidas vs hachuradas, duplo eixo, e a regra invisível de que **transferências não entram**.
2. **Saldo consolidado** — soma das contas não arquivadas: inicial + realizado.
3. **Recebido no período vs A receber** — realizado vs previsto, não se somam.
4. **Líquido** — valor menos a taxa de cartão da conta.
5. **Estornar vs Excluir** — dois destrutivos com consequências diferentes (estorno mantém a trilha).

**5.2 `/ajuda`** no ar e na sidebar: primeiros passos por módulo, **glossário financeiro com 13 verbetes** (é onde está toda a fricção), FAQ com 7 perguntas em `<details>` nativo (zero JS) e bloco de suporte com o e-mail real de `@repo/contracts`. Verificado ao vivo: 133 KB, exatamente 1 h1.

Não construí tour guiado nem onboarding interativo, como o prompt pediu.

---

## O que ficou de fora (honestamente)

1. **7 dos 12 pontos de `InfoHint`.** Ficaram os 5 de maior fricção (vocabulário financeiro). Faltam: `cardFeeBps`/base bruta vs líquida em `finance-settings`; "recibo não substitui NFS-e" **no botão** que emite (hoje só na descrição da página); "documentos são imutáveis" idem; legenda dos 8 estados de sessão em `/consultas`; as 3 janelas temporais implícitas das métricas do Início; quota de IA em `/cobranca`; "Conectar Calendário" e os estágios arrastáveis do kanban. O componente está pronto, é só aplicar.
2. **Os 3 tratamentos diferentes do `MetricCard`** (carrossel no Início, `grid-cols-2 lg:grid-cols-5` no Financeiro com órfã entre 768 e 1024, grid na ficha) não foram unificados.
3. **Screenshots antes/depois** — limitação do pane, explicada acima.
4. **Não verifiquei visualmente a 375px.** O CSS responsivo está escrito e o build passa, mas a confirmação visual da quebra em mobile depende de você abrir. É o item que eu mais gostaria de ter provado, porque era a pior quebra do app.

## Fora do escopo, anotado

- O gráfico mensal e o diário agora dividem helpers no mesmo arquivo; se um terceiro gráfico aparecer, vale extrair um módulo de primitivas de chart.
- `/ajustes` ainda não tem dados da clínica (nome, CNPJ, logo), preferências do usuário nem seção legal para reler os termos fora do dialog bloqueante. A direção do prompt previa isso; a dobra segue com espaço.
