# 🟢 PASSA — Gate `acessibilidade`, sprint 5 da `SPEC-ICP-CERTILLION` (1ª rodada)

> Rodado em **30/08/2026**, pelo agente `design-review` (o mesmo dos dois
> gates, pelo desenho do sprint 4). **Contra: `5a36caa`** + os 3 commits de
> polish desta worktree (`90281e8`/`8a040ed`/`3643b96` — ver o relatório de
> design, que descreve a bancada, a worktree e o isolamento por sentinela).
> Alvo WCAG 2.1 AA. Superfícies: `/financeiro/assinaturas` (página, KPIs,
> detalhe por tenant, loading) e os editores de entitlement com a chave nova.
>
> ⚠️ O prompt pedia este relatório no repo principal; a escrita lá é bloqueada
> pelo isolamento da worktree — está aqui, commitado, e chega pelo puxão.

---

## Veredito

🟢 **PASSA.** A superfície nova fecha os 8 pilares sem nenhum 🔴 nem 🟡
próprio: **axe 4.12.1 rodado em NAVEGADOR REAL (não jsdom) reporta ZERO
violações nos 7 cenários da tela nova**, o contraste está 100% AA nos dois
temas (medido no DOM — tabela no relatório de design, §3), a semântica está
correta por leitura manual dos padrões, e o teclado alcança tudo. O único
achado `serious` do axe é **PRÉ-existente e de outra superfície** (o `<dl>` do
capital de giro do `/financeiro`, sprint 13) — reportado com dono, não
consertado (fora do escopo deste gate).

| pilar | veredito |
|---|---|
| 1 · Estrutura e semântica | ✅ §2 |
| 2 · Teclado | ✅ §3 |
| 3 · Formulários (o seletor de período) | ✅ §3 |
| 4 · Ícones e imagens | ✅ §2 |
| 5 · Cor e contraste | ✅ (design §3 — 19+14 pares AA, claro+escuro; cor nunca é canal único: os selos têm TEXTO) |
| 6 · Motion e conteúdo dinâmico | ✅ §4 |
| 7 · Widgets custom | ✅ §4 — `role="note"` no banner é a decisão CERTA (B268) |
| 8 · Foco (SPA) | ✅ §3 |
| axe em navegador real | ✅ 0 violações na superfície nova · 🟡 1 fora do escopo (§5) |

---

## 1 · Como foi medido — e por que NÃO foi só axe em jsdom

A lição registrada (leva de 21/08): *axe em jsdom dá zero sobre defeito que só
existe montado*. Então: (1) leitura manual dos padrões nos 5 arquivos novos;
(2) a marcação REAL servida com a folha compilada num navegador real
(bancada `assinaturas-bancada.gate.test.tsx`); (3) **axe-core 4.12.1 injetado
NESSE navegador**, com layout de verdade, cenário a cenário; (4) contraste por
composição alfa no DOM (relatório de design §1). ⚠️ Primeira rodada de axe
saiu poluída por um rebuild que aninhou a página velha na nova — foi detectado
(`<main>` dentro de `<dd>` que não existe em fonte nenhum), o documento foi
regenerado limpo e o axe re-rodado; os números abaixo são do documento limpo.

Suítes rodadas por mim: as 6 de UI do sprint, **34/34 verdes** (inclui os dois
editores de entitlement exibindo e SELECIONANDO a chave nova por
`getByRole("option", { name: "Assinaturas digitais por mês" })` — nome
acessível, não truncado na árvore de acessibilidade).

---

## 2 · ✅ Estrutura, semântica e ícones

- **Ordem de títulos sem salto**: `h1` único (PageHeader "Assinaturas
  digitais") → `h2` no banner (`AlertTitle as="h2"`), `h2` no card da tabela
  (`CardTitle as="h2"`), `h2` nos alertas de erro. A prop `as` do B62 usada
  certo nos 4 pontos.
- **Regiões nomeadas E distinguíveis** (a lição do B170): `<section
  aria-label="Indicadores de agosto de 2026">` e `<section aria-label="Consumo
  por cliente em agosto de 2026">` — o nome carrega o PERÍODO, então dois
  meses da mesma tela não colidem na lista de regiões.
- **Breadcrumb** com `aria-current` de graça (`BreadcrumbPage`) — a rota é
  profunda de verdade, exatamente o caso que o `PageHeader` documenta.
- **Tabela**: elementos nativos com papéis explícitos (o padrão do
  `table.tsx` que sobrevive ao modo card), `<caption>` presente (`sr-only`),
  `<th scope="col">`, e no card do mobile o rótulo de cada célula é TEXTO REAL
  (`label` prop) — nunca lido duas vezes (some no desktop via `sm:hidden`).
- **Ícones**: 100% dos lucide novos com `aria-hidden` (grep nos 5 arquivos:
  todos os `<CircleAlert>`, `<FileSignature>`, `<Wallet>`, `<Layers>`,
  `<ArrowRightLeft>`, `<Info>`). Nenhuma informação existe só em ícone.
- **Selo sempre cor + TEXTO** ("no teto", "perto do teto", "sem teto
  resolvido") — SC 1.4.1 atendida por construção do `Badge`.

**O que um leitor de tela anuncia no fluxo principal** (descrito, não testado
com NVDA — limite declarado em §6): ao navegar por regiões, "Indicadores de
agosto de 2026, região" → nos cards, "ASSINATURAS NO PERÍODO, 168" com o hint
na sequência; na tabela, "Consumo por cliente, região" → caption com a
descrição → "Cliente, coluna 1 de 5…" → na linha da Clínica Alfa, "Situação:
perto do teto". No banner: "nota: O consumo global está perto do teto da
credencial…" — **nota, não interrupção** (ver §4).

---

## 3 · ✅ Teclado, formulário e foco

- **Tudo alcançável**: os interativos da tela são o seletor de período, o
  container rolável da tabela e (no erro) o retry. Retry é `<button>` real
  (Enter+Espaço de graça), 189,4×44px, `variant="secondary"` com
  `:focus-visible` do DS. O container da tabela tem `tabindex={0}` +
  `aria-label` + anel de foco — o conteúdo que rola em ≥640px não é prisão
  nem território inalcançável (WCAG 2.1.1).
- **Seletor de período**: label visível ligada por `aria-labelledby` (id de
  `useId`), e o padrão anti-roubo-de-foco herdado: SEM `disabled={isPending}`
  (o Radix devolveria o foco a um elemento no-op e ele cairia no `<body>` —
  WCAG 2.4.3); `aria-busy` sinaliza a pendência. Estado na URL — voltar do
  navegador funciona.
- **Nada de `tabindex` positivo, nada de `onClick` em div/span, nada de
  `outline: none` sem substituto** (grep nos 5 arquivos: zero ocorrências).
- **Nenhuma interação exclusiva de hover**: os `title=` existentes carregam
  informação REDUNDANTE (o porquê do "—" está na descrição visível do card) —
  🔵 em §6, não bloqueio.
- **Foco em SPA**: página server component sem diálogo próprio; o retry usa
  `router.refresh()` (não navega, não perde foco). Nada a gerir além do que o
  shell já faz.

---

## 4 · ✅ Estado dinâmico, motion e o tempo verbal do banner

- **`role="note"` no banner de 80% é a decisão certa, e está explicada no
  código** (B268): o banner vem do servidor e está presente DESDE o load —
  região viva anuncia MUDANÇA, e não haverá uma. `role="alert"` aqui seria
  interrupção falsa a cada visita. Conferido na marcação: o único
  `role="alert"` da tela é o dos ERROS de widget (que é interrupção legítima e
  consistente com todo o painel).
- **Selo e banner só no período corrente** — o tempo verbal correto também é
  a11y: o que o leitor de tela anuncia sobre julho não afirma risco de agora,
  e a coluna "Situação" diz "—" com a razão na descrição da tabela (texto
  visível, não só tooltip).
- **Motion**: a tela não anima nada próprio; o skeleton (`aria-busy` no
  container, mesma grade responsiva da tela real) usa `animate-pulse` com
  `motion-reduce:animate-none`, e o corte global de `prefers-reduced-motion`
  do `theme.css` está na folha compilada (conferido). Nada pisca.

---

## 5 · Achados do axe (navegador real, documento limpo)

| id | impacto | onde | veredito |
|---|---|---|---|
| — | — | os 7 cenários da SUPERFÍCIE NOVA | **0 violações** |
| `definition-list` | serious | `capital-de-giro.tsx:219-222` (via cenários da fileira) | 🟡 **REAL, PRÉ-existente, FORA do escopo** — ver abaixo |
| `landmark-unique` | moderate | 7 nós entre cenários | **artefato da bancada**: a mesma página repetida 5× no mesmo documento duplica os nomes de região; numa rota real cada um existe uma vez (conferido dentro de um único cenário: únicos) |

**O 🟡 fora do escopo** (não é do sprint 5 — está no `/financeiro` desde o
sprint 13, e o axe só o viu porque a fileira entra na bancada): o `<dl>` do
capital de giro tem `div` filhos com `dt`+`dd`+**`<p class="text-caption">`**
— e o modelo de conteúdo só admite `dt`/`dd` dentro do agrupador. Leitor de
tela pode desassociar rótulo↔valor da lista inteira. **Correção de 1 linha**:
mover o `<p>` para DENTRO do `<dd>` (mesmo pixel, semântica válida).
**Dono**: `frontend-developer`. Candidata a ID no `BUGS.md` — não abro IDs
daqui. Não consertei: mexer no capital de giro (sprint 13, em `review`
próprio) por fora do gate dele é exatamente o que o desenho de gates proíbe.

---

## 6 · 🔵 Refinamentos e limites declarados

1. **`title=` como canal único do porquê** ("sem teto", "—") — redundância
   perdida no toque/teclado; a informação essencial já está visível. Paridade
   plena = texto visível ou tooltip acessível do DS (decisão de DS, não desta
   tela).
2. **`TableCaption` + descrição visível duplicadas** — o leitor ouve o mesmo
   texto duas vezes em sequência; padrão herdado das irmãs. Se mudar, no DS.
3. **O `loading.tsx` da página tem `aria-busy` mas nenhum texto de status**
   (o `TableSkeleton` do DS tem `role="status"` sr-only; o loading de página
   não) — igual aos irmãos `ia/loading` e `financeiro/loading`; se padronizar,
   nos três de uma vez.

**O que este 🟢 NÃO afirma**: leitor de tela real (NVDA/VoiceOver), foco
visível RENDERIZADO com a aba em foco, `prefers-reduced-motion` acionado no
SO, zoom 200%, e a rota autenticada servindo — os mesmos limites declarados
dos gates anteriores; o `AC-5.2.9:manual` (🙋) cobre a parte humana.

---

## Entreguei

- Veredito 🟢 contra `5a36caa` — axe 4.12.1 em navegador real: 0 violações na
  superfície nova; leitura manual dos 8 pilares com evidência por arquivo.
- Contraste AA claro+escuro por medição no DOM (tabela no relatório de design).
- Editores de entitlement: chave nova com nome acessível correto e
  selecionável por role — 34/34 verdes rodados por mim.
- 1 🟡 pré-existente FORA do escopo (dl do capital de giro) com correção de 1
  linha e dono nomeado; 3 🔵.
- A poluição da primeira rodada de axe detectada, explicada e re-medida limpa.

## Decisões que tomei sozinho

- **Não consertei o `definition-list` do capital de giro**, mesmo sendo 1
  linha. Palpite: é superfície do sprint 13 (em `review` próprio) e conserto
  fora do gate dono é o padrão que o projeto já pagou para não repetir. Se o
  dono preferir que entre já, é 1 edit em `capital-de-giro.tsx` + re-rodar
  `financeiro-gate-a11y`.
- **Classifiquei o `landmark-unique` como artefato de bancada** após conferir
  unicidade DENTRO de um cenário único. Se a rota real um dia renderizar dois
  meses na mesma página, o achado volta a valer.
- **Não rodei axe em jsdom** (dá zero sobre defeito montado — memória da
  casa); o axe daqui rodou com layout real, que é estritamente mais forte.

## Preciso que você faça

1. **AC-5.2.9 `:manual` (🙋)**: percurso de teclado + leitor de tela na rota
   autenticada — a única parte que a bancada não substitui.
2. **Encaminhar o 🟡 do `<dl>`** (capital de giro) ao dono do sprint 13 — ou
   autorizar o conserto de 1 linha com o gate daquela tela re-rodado.
3. **Registrar os 🔵 1–3 no `sincronizar-docs`** se quiser que não se percam —
   são de design system, não desta tela.
