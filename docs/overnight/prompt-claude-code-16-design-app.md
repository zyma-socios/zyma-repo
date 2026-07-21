# Épico 16 — Auditoria de design do app + ajuda contextual

> Branch: `feat/design-app` (base: `dev`)
> **Use as skills `conserta-design-ruim` e `anima-ai`.** Os achados abaixo vêm de uma auditoria já feita contra `docs/design-system-app.md` e `packages/ui/src/styles/theme.css` — não repita a varredura, use o tempo para consertar bem.
> Tema claro e escuro são requisito em tudo. Tokens sempre, hex nunca.

---

## Bloco 1 (P0) — o gráfico de fluxo de caixa

`apps/web/components/financeiro/cashflow-chart.tsx`. É SVG escrito à mão (não há lib de chart no repo). O usuário descreveu como "difícil de enxergar"; a auditoria achou a causa exata — são três defeitos somados.

**1.1 O estado vazio é código morto.** `:18` faz `if (points.length === 0) return null`, mas `aggregateDaily` (`packages/core/src/finance/cashflow.ts:75-85`) emite um ponto **por dia do intervalo, mesmo zerado** — comentário explícito em `:64`. Então `points.length` é sempre 28-31 e a guarda nunca dispara. O resultado é uma tela em branco de 720×220 fingindo ser gráfico.

Crie um empty state de verdade, baseado em "há movimento no período?", não em "há pontos?".

**1.2 A linha de saldo cai em cima da baseline invisível.** `:31-33`:
```ts
const accMin = Math.min(0, ...accValues);
const accMax = Math.max(1, ...accValues);
```
Com saldo acumulado 0 em todos os dias (que é o caso quando só há PREVISTO), `yAcc(0)` cai exatamente no pixel da baseline desenhada em `:66-73` com `stroke="var(--border)"`. No escuro isso é **≈1,32:1** — abaixo do mínimo de 3:1 do DS §4. Linha e eixo somem juntos.

O caso simétrico também quebra: saldo constante não-zero cola a linha no topo, encostando no padding.

Corrija a escala para tratar domínio degenerado (adicionar folga quando `min === max`) e **não use `--border` como cor de eixo** — é token de divisória. Use `--muted`.

**1.3 A barra "previsto" é quase invisível.** `:84-93` e `:106-115` usam `opacity="0.25"`: ≈1,83:1 no escuro, ≈1,35:1 no claro. Como a única transação da clínica hoje é previsão, a única marca do gráfico é justamente a mais apagada. Troque opacidade por hachura ou contorno.

**1.4 Além disso, no mesmo componente:**

| Problema | Linha |
|---|---|
| **Nenhum eixo Y, nenhum gridline, nenhum valor** — `PAD.left = 8`, sem espaço para rótulo. É impossível ler quanto vale qualquer barra. | `:15` |
| **Duas escalas Y diferentes, nenhuma rotulada** — `yBar` normaliza por `maxBar`, `yAcc` por `[accMin, accMax]`. Barras e linha não são comparáveis e nada avisa. Isso é enganoso, não só feio. | `:37-39` |
| Só 2 rótulos no eixo X (primeiro e último dia) | `:139-155` |
| `fontSize="10"` dentro de viewBox 720 escalado com `w-full` → **≈5px renderizados a 375px** | `:143`, `:240` |
| Altura por aspect-ratio: o gráfico encolhe para ≈114px de altura no mobile em vez de manter mínimo legível | `:13-14`, `:64` |
| Tooltip é `<title>` nativo do SVG: delay de ~1s, sem estilo, sem teclado | `:80-82` |

**1.5 Acessibilidade (P0).** `:61-62` põe `role="img"` com `aria-label` genérico no `<svg>`, o que faz o leitor de tela tratar tudo como imagem única e **ignorar os `<title>` internos**. Não há tabela equivalente. Hoje os dados do fluxo de caixa são simplesmente inacessíveis. Resolva com uma tabela visualmente oculta ou um `<desc>` estruturado.

**Decisão que é sua para tomar:** este componente precisa de eixo Y, gridlines, tooltip real, escala robusta e responsividade. Isso é reescrever. Avalie honestamente se vale adotar uma lib (recharts já está disponível no ecossistema do projeto) em vez de reconstruir tudo à mão — e **registre a decisão no relatório com o motivo**, seja qual for.

---

## Bloco 2 (P1) — a barra de ações do `/financeiro`

`apps/web/components/financeiro/finance-tabs.tsx:169-299`. Um único `flex flex-wrap items-end gap-3` com **9 controles heterogêneos** e um `ml-auto` no meio.

**2.1 Cinco variantes de botão em sequência** (`:248-297`): `Nova receita` primary, `Nova despesa` tonal, `Transferir` secondary, `CSV` ghost, `XLSX` ghost. Isso anula a hierarquia — o olho vê um degradê, não "uma ação principal e o resto". Pior: Nova receita e Nova despesa são **ações irmãs e simétricas** com pesos diferentes sem justificativa.

**2.2 O `ml-auto` em `:248` é a causa exata da "segunda linha desalinhada"** que o usuário reclamou: quando os filtros preenchem a linha, o grupo de ações quebra e o `ml-auto` o joga para a direita enquanto os filtros ficam à esquerda. Duas linhas com âncoras opostas.

**2.3 Três padrões de rótulo no mesmo arquivo:** `<label>` visível nos campos de data (`:170-189`), só `aria-label` nos três selects (`:191-246`), `<Label htmlFor>` do shadcn no PayoutPanel (`:466-479`). Com `items-end`, os que têm rótulo ficam mais altos e os outros "flutuam".

**2.4 Abaixo de 768px são ~7 linhas de toolbar antes de qualquer conteúdo** — o usuário abre `/financeiro` no celular e não vê uma métrica sequer sem rolar. É a pior quebra responsiva do app.

**Direção sugerida** (o DS §2.8 já prevê as peças): ações primárias no `PageHeader` à direita; filtros num agrupamento próprio abaixo, colapsável no mobile; CSV e XLSX num `DropdownMenu` único ("Exportar"), já que são o mesmo verbo; `Transferir` para dentro desse menu ou para overflow — não é ação de topo.

---

## Bloco 3 (P1) — sistema: tipografia, espaçamento, densidade

**3.1 A escala tipográfica do DS §1.2 não existe em código.** `packages/ui/src/styles/theme.css:61-89` define cor, fonte e radius — e **nenhum token de tipografia**. Resultado: cada arquivo reinventa `h2` e `h3`.

| Onde | Classe | Renderiza | DS pede |
|---|---|---|---|
| `page-header.tsx:77` (h1) | `text-3xl` | 30px | 30px ✓ |
| `(app)/page.tsx:123` (h1) | `text-5xl` | **48px** | 30px ✗ |
| `(app)/page.tsx:195` (h2) | `text-lg` | 18px | 24px ✗ |
| `finance-tabs.tsx:332` (h2) | `text-sm` | **14px** | 24px ✗ |
| `pacientes/[id]/page.tsx:205` (h3) | `text-sm` | 14px | 20px ✗ |
| `card.tsx:35` (CardTitle) | `text-xl` | 20px | 20px ✓ |

**Nenhuma página usa a escala h2/h3 do DS.** O caso mais absurdo é `finance-tabs.tsx:332`: "Fluxo de caixa do período" é um `<h2>` de 14px, **menor que o body de 16px** — hierarquia invertida. E `CardTitle` de 20px convive com `<h2>` manual de 14px na mesma tela, criando dois "níveis 2" concorrentes.

Crie tokens de tipografia e aplique. Esta é a correção de maior alcance do épico.

**3.2 Espaçamento e largura inconsistentes:**

- Gap raiz: `gap-6` na maioria, mas `gap-4` em `agenda-client.tsx:211` e `finance-tabs.tsx:167` — Agenda e Financeiro com 33% menos respiro que o resto.
- Três larguras de conteúdo entre páginas irmãs: 1200 do shell, `max-w-5xl` (1024) em `cobranca/page.tsx:126`, `max-w-4xl` (896) em `ajustes/financeiro/page.tsx:51`.
- `p-5` (20px, **fora da rampa** do DS §1.3) em 9 lugares: `finance-tabs.tsx:331,341,350,465,512`, `pacientes/[id]/page.tsx:204,214,267`, `agenda-today.tsx:70`. Convivem com cards de `p-6`.
- Três tratamentos do mesmo `MetricCard`: `(app)/page.tsx:242` (carrossel com snap), `finance-tabs.tsx:311` (`grid-cols-2 lg:grid-cols-5` — entre 768 e 1024px dá 2 colunas com órfã), `pacientes/[id]/page.tsx:404`.

**3.3 Alvos de toque abaixo de 44px em ações destrutivas.** DS §4 exige ≥44px no toque. `ledger-list.tsx:200-217` usa `size="sm"` (32px) em botões só-ícone de **Editar e Excluir** lançamento financeiro; `finance-settings.tsx:231` idem. O variant correto **já existe** em `packages/ui/src/button.tsx:33` (`icon: "size-11"`) e não está sendo usado.

Note também que `button.tsx:32` define `lg: h-11` (44px) enquanto o DS §2.1 diz 48px — e o §8 do mesmo doc fala em 44px. **O doc se contradiz**: resolva a contradição no doc antes de mexer no código, e registre.

**3.4 Quatro empty states sem CTA**, sendo que o componente suporta (`empty-state.tsx:16`): `ledger-list.tsx:116-124` (serve "A receber" e "A pagar" — os dois estados vazios mais prováveis de um cliente novo, e o texto até menciona a ação sem oferecer o botão), `documents-list.tsx:208-215`, `finance-tabs.tsx:501-510` (aponta para "Ajustes, Financeiro" sem link). Referências de como fazer certo: `agenda-today.tsx:72-85`, `consultas/page.tsx:150-172`.

**3.5 Contraste no escuro, além do gráfico:** `button.tsx:26` tem `dark:text-[#4a1010]` **hex hardcoded**, violando o DS §5 — e o §7 já define esse valor como token. Crie `--on-danger`. `pacientes/[id]/page.tsx:267` usa `color-mix()` em arbitrary value, escapando do sistema.

---

## Bloco 4 (P1) — `/ajustes` e navegação

**4.1** A página tem 3 LinkCards ocupando ~140px no topo de um container de 1200px, com toda a dobra vazia (`ajustes/page.tsx:18-53`). Três cards num grid de 3 colunas lêem como "faltam cards".

Direção: troque por **lista de configuração** (ícone + título + descrição + **estado atual** + chevron, divididas dentro de um Card). E puxe dado vivo para cada linha — "Cobrança · Plano Clínica, ativo até 12 de agosto", "Usuários · 4 membros, 1 convite pendente", "Financeiro · 2 contas, 8 categorias". Isso transforma um menu em painel e sozinho justifica a página existir.

Depois ocupe a dobra com o que falta: dados da clínica (nome, CNPJ, logo, endereço), preferências do usuário (tema, notificações) e a seção legal — hoje o `TermsGate` só aparece como dialog bloqueante (`layout.tsx:42`), sem lugar para reler depois.

**4.2 Bug de navegação:** `components/dashboard/nav.ts:47-50` declara só `usuarios` e `cobranca` como filhos de `/ajustes`. **`/ajustes/financeiro` existe na página mas não no accordion da sidebar.**

---

## Bloco 5 — ajuda contextual e página de ajuda

**Hoje não existe nenhuma ajuda no produto.** Varredura completa: não há `/ajuda`, `/faq`, `/tutorial`, `/guia`. O `@repo/ui/tooltip` existe e é usado **exclusivamente** no shell (sidebar colapsada e botão Sair) — zero tooltips explicativos em conteúdo de página. O único gesto nessa direção é um `title=` nativo em `patients-page-client.tsx:66`, que não funciona no toque.

E os empty states, que hoje carregam algum texto educativo, **somem exatamente quando o usuário começa a usar e passa a ter dúvidas**.

**5.1 Ícones de informação.** Crie um componente (`InfoHint` ou similar: ícone `Info` 16px, `aria-label`, dentro de Tooltip no desktop e Popover no toque) e aplique nesta ordem de prioridade:

*Vocabulário que ninguém adivinha:*
1. `finance-tabs.tsx:332` "Fluxo de caixa do período" — barras têm duplo eixo, sólido é realizado, translúcido é previsto, linha é saldo acumulado, e **transferências não entram** (regra real em `cashflow.ts:88`, hoje invisível).
2. `finance-tabs.tsx:312` "Saldo consolidado" — é soma de contas não arquivadas com saldo inicial mais realizado. E "Recebido no período" ≠ "A receber": a diferença é REALIZADO vs PREVISTO.
3. `finance-tabs.tsx:492-497` — hoje é um parágrafo de 5 linhas em `text-xs` fazendo trabalho de documentação dentro da UI. Vire 1 linha + Info.
4. `ledger-list.tsx:171` "líquido" — valor menos a taxa de cartão da conta.
5. `ledger-list.tsx:209-217` vs `:220-229` — **Excluir** e **Estornar** são dois destrutivos com consequências diferentes (estorno mantém trilha) e nenhuma explicação.
6. `finance-settings.tsx` — `cardFeeBps` em basis points, base bruta vs líquida, categoria `system`, "arquivar" vs "excluir".

*Regra de negócio invisível:*
7. "Recibos não substituem NFS-e" está na descrição da página (`financeiro/page.tsx:300`) mas **não no botão que emite o recibo** (`ledger-list.tsx:235-244`), que é onde importa. Mesma coisa com "Documentos são imutáveis" (`documentos/page.tsx:115`).
8. `consultas/page.tsx:22-45` — 8 estados de sessão como badges, sem legenda. "Aguardando gravação" vs "Gravando" vs "Processando" não é auto-evidente.
9. `(app)/page.tsx:243-278` — 6 métricas com **três definições implícitas diferentes de janela temporal** (semana começa segunda; "retornos" são consultas futuras não canceladas; "assinados" é total histórico).
10. `cobranca/page.tsx:239-249` — "Consultas com IA no mês" não diz quando zera nem o que acontece ao estourar (a resposta existe em outra tela, `consultas/nova/page.tsx:58-60`).
11. `agenda-client.tsx:300-306` — "Conectar Calendário" gera feed ICS com token rotacionável; o botão não sugere nada disso.
12. `board.tsx` — estágios são configuráveis e arrastáveis, sem nenhuma dica de que isso é possível.

**5.2 Página de ajuda.** Crie `/ajuda` com: primeiros passos por módulo, glossário financeiro (é onde está toda a fricção), FAQ, e link para suporte. Adicione na sidebar (`nav.ts`). Escreva o conteúdo em pt-BR, linguagem de consultório, sem jargão de software.

**Não** construa tour guiado nem onboarding interativo neste épico — primeiro tooltips e página estática, que resolvem 80% com 20% do custo. Se sobrar fôlego, proponha o tour no relatório.

---

## Verificação (DoD)

- [ ] Gráfico: empty state real, eixo Y com valores, escala robusta em domínio degenerado, contraste ≥3:1 em todo elemento gráfico nos dois temas, legível a 375px, dados acessíveis a leitor de tela
- [ ] Decisão sobre lib de chart registrada com motivo
- [ ] `/financeiro` a 375px: conteúdo visível sem rolar a toolbar inteira
- [ ] Tokens de tipografia criados e aplicados; nenhum `<h2>` menor que o body
- [ ] Nenhum `p-5`; gap raiz consistente; larguras de conteúdo unificadas
- [ ] Alvos de toque ≥44px em toda ação destrutiva
- [ ] Contradição 44 vs 48px resolvida no `docs/design-system-app.md`
- [ ] Zero hex hardcoded fora do `theme.css`
- [ ] Todo empty state com CTA ou justificativa
- [ ] `/ajustes` com estado vivo; `/ajustes/financeiro` na sidebar
- [ ] `InfoHint` aplicado nos 12 pontos; `/ajuda` no ar e na navegação
- [ ] Contraste auditado nos dois temas (a skill tem script para isso)
- [ ] `pnpm lint`, `check-types`, `test`, `build` verdes pelo turbo
- [ ] Relatório em `docs/overnight/RELATORIO-DESIGN-APP.md` com antes/depois das telas tocadas

---

## Fora do escopo

Site institucional (é o Épico 17), financeiro ERP (Épico 18), IA, ICP. Se a auditoria de design apontar mudança de **funcionalidade** do financeiro, anote — não implemente.
