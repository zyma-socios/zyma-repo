# Sprints 8 + 10 · `conserta-design-ruim`

| | |
|---|---|
| **Data desta emissão** | **2026-08-13 (reemissão · 2ª assinatura)** |
| **Emissão anterior** | 2026-08-13 — 🔴 REPROVA (1 🔴 de design, 5 🟡, 4 🔵) |
| **Dono do gate** | `design-review` (Claude Code) |
| **Branch** | `dev` (os dois sprints já mergeados — antes era `feat/admin-s8-suspensao`) |
| **Veredito** | 🟡 **PASSA COM RESSALVA — 0 🔴 em aberto · 4 🟡 em aberto com dono · 4 🔵** |
| **Escopo** | Sprint 8 (8.4): diálogo de suspensão em duas etapas, selo na lista e no detalhe · Sprint 10 (10.3): aba "Histórico" com a linha do tempo |

> ## 📌 POR QUE ESTE DOCUMENTO FOI REESCRITO
>
> A primeira emissão ficou 🔴. Houve uma rodada de correção depois dela, e o
> veredito **nunca foi reassinado** — era isso que bloqueava o `done` dos dois
> sprints. Esta reemissão confere achado por achado contra o código de hoje.
>
> **O 🔴 que reprovava (B100) está fechado, e desta vez a afirmação foi
> medida, não lida.**

> ## ⚠️ ESTA REEMISSÃO NÃO CONFIOU NO `BUGS.md` NEM NOS COMMITS — E EIS O MOTIVO
>
> O **B100** foi registrado como corrigido em 12/08, entrou na contagem dos
> "treze achados fechados", virou linha de commit e de resumo — e **não tinha
> sido corrigido**. Um evaluator derrubou a afirmação reproduzindo por render,
> dias depois. Era a família do B70: marcar "aplicada" sem aplicar.
>
> Por isso, **todo achado abaixo foi reconferido por leitura do arquivo e, onde
> havia DOM, por render em jsdom com sonda própria** — escrita nesta sessão,
> independente da suíte do projeto, e apagada ao fim. Onde a medida veio de
> sonda, está dito. Nenhum item foi fechado com base em texto de documento.

## O que mudou desde a primeira emissão

| Mudança | Efeito neste gate |
|---|---|
| **B100 consertado de verdade** (`64f96b5`), com `timeline-vazio.test.tsx` validado por mutação | **Derruba o único 🔴 de design.** Reconferido por sonda própria |
| B102, B103, B104, B107 corrigidos | Quatro dos cinco 🟡 fechados — **um deles com efeito colateral, ver B122** |
| B101 (funcional, fora do escopo) corrigido — cursor composto `(ocorridoEm, id)` | Sai da nota de rodapé deste gate |
| **Botões do detalhe ganharam rótulo curto no mobile + grade de 2 colunas** | Já estava contemplado na 1ª emissão; segue correto e sem regressão no desktop |
| **Barra lateral virou `sticky h-dvh self-start`** (B120) | Defeito estrutural que atravessou 4 sprints — **fechado**, conferido pelo dono no console |
| **Linha do tempo PERDEU o `max-h`, por decisão do dono** (B119 aberto) | **Não é achado deste gate.** Conferido por sonda: `max-h` ausente do DOM, e o `role="region"`/`tabIndex` que o acompanhavam saíram junto — o que é correto, região que não rola não deve receber foco |
| **Dono conferiu os critérios visuais em 13/08** (375px, dark mode, selo na lista) — `gates_resultado.confirmacao_do_dono` | Evidência de terceiro. **Cobre exatamente o que eu não podia ver sem sessão** |

---

## 🔒 PORTÃO DURO — UMA correção aplicada, e ela é de acessibilidade

O mandato permite aplicar apenas o que está **objetivamente quebrado**
(contraste abaixo de AA, `aria` errado, foco perdido). Uma coisa se enquadrou:

| # | Arquivo | Mudança | Justificativa |
|---|---|---|---|
| **B122** | `apps/admin/app/(admin)/clientes/[tenantId]/_components/timeline.tsx` — `TOM_CLASSE.atencao` | `text-warning` → **`text-warning-strong`** | Contraste **2,76:1**, abaixo dos 3:1 da WCAG 1.4.11. Detalhe abaixo |

**Nenhuma correção de design foi aplicada.** B105, B106, B108–B111 continuam
como estavam, esperando o dono.

Suíte reconferida depois da mudança: `timeline-vazio` + `timeline-acoes` +
`timeline-paginacao` + `suspensao-confirmacao` = **19 testes verdes**.

---

## ⚠️ O QUE CONTINUA NÃO VERIFICÁVEL

O painel exige 2FA TOTP sem autocadastro. **Sem sessão autenticada, as telas não
abrem em navegador.** Não afirmo ter visto nenhuma delas.

O que substituiu: leitura de código, aritmética de contraste sobre os pares
reais de token (script próprio, fórmula WCAG 2.x com `color-mix` interpolado em
sRGB gama-codificado, como o CSS faz) e **sondas em jsdom** que renderizam o
componente de verdade.

**Continua sem confirmação por olho meu:** largura renderizada de cada linha em
375px, altura real dos alvos em pixels de dispositivo, scroll horizontal
acidental, e se o anel de gravidade é perceptível a distância de uso.

**O que compensa parcialmente:** o dono conferiu 375px, dark mode e o selo na
lista em 13/08 e os deu por atendidos. Isso é evidência de terceiro sobre
exatamente a geometria que me falta — **mas ele não se pronunciou sobre B105,
B106 nem sobre o anel do B104**, e eu não estendo a confirmação dele a itens que
ele não citou.

---

## Achados fechados — reconferidos um a um

### ✅ B100 🔴 · beco cego do estado vazio — **FECHADO, e medido**

`timeline.tsx:347` — `{temPaginaAnterior ? <VoltarAoTopo tenantId={tenantId} /> : null}`
dentro do ramo vazio, antes do `return`.

**Sonda própria** (`<Timeline pagina={{eventos:[]}} temPaginaAnterior />`):

```
[B100] saidas no vazio+cursor: 1
       ['← Voltar ao mais recente|/clientes/t?tab=historico']
```

Uma saída, e o `href` **descarta o cursor** — que é o comportamento certo:
voltar ao mais recente é justamente largar o `?ate=`. A regressão do projeto
(`apps/admin/test/timeline-vazio.test.tsx`, 5 testes) conta **saídas**, não
procura um texto — sobrevive a reescrita de copy. Verde.

### ✅ B102 🟡 · alvo de toque da paginação — **FECHADO**

Os dois links viraram um componente `LinkDePagina` com `inline-flex min-h-11 items-center`.
**Sonda:** `'← Voltar ao mais recente' min-h-11=true` · `'Ver eventos mais antigos →' min-h-11=true`.
É o mesmo molde do `LinkDeAba` vizinho.

### ✅ B103 🟡 · `break-words` no título e no detalhe — **FECHADO**

`timeline.tsx:504-505`. **Sonda** sobre uma lista de 4 eventos, incluindo uma
chave de capacidade longa sem espaço: os `<p>` de título e de detalhe saem
`break-words=true` em todos. O terceiro `<p>` de cada linha (hora + selo de
fonte) não tem, e **não precisa** — carrega hora formatada e rótulo fixo, nada
de texto livre.

### 🟠 B104 🟡 · gravidade não só por cor — **FECHADO COM EFEITO COLATERAL** (ver B122)

O que entrou está correto no eixo em que foi pedido. **Sonda:**

```
[B104] rotulos sr-only: ['Grave:', 'Atenção:']
[B104] aneis: grave -> bg-color-mix(--danger 16%, --surface)
               atencao -> bg-color-mix(--warning 16%, --surface)
               neutro/bom -> sem anel
```

Forma (anel) + rótulo (`sr-only`) além da cor, e os anéis consomem `var()` —
**regra 6 do AGENTS.md respeitada**.

**Mas o anel mexeu no FUNDO do ícone, e ninguém remediu o par depois.**

---

## 🔧 B122 · O conserto do B104 derrubou o ícone de "atenção" abaixo da AA

**Onde** `timeline.tsx` — `TOM_CLASSE.atencao` contra `TOM_ANEL.atencao`

A primeira emissão certificou `--warning` × `--surface` = **3,25:1**, aprovado
como elemento não-textual "com margem fina". O anel do B104 pinta 16% do próprio
tom atrás do ícone — e a margem fina virou reprovação:

| Tema | Ícone | Fundo (o anel) | Razão | Exigido | |
|---|---|---|---|---|---|
| claro | `--warning` #b8860b | #f4ecd8 | **2,76:1** | 3,0 | 🔴 |
| claro | `--danger` #ba1a1a | #f4dada | 4,89:1 | 3,0 | ✅ |
| escuro | `--warning` #f0c000 | #3b3715 | 7,02:1 | 3,0 | ✅ |
| escuro | `--danger` #ffb4ab | #3d3530 | 7,07:1 | 3,0 | ✅ |

**Por que 1.4.11 se aplica aqui, sendo o ícone `aria-hidden`:** porque o B104
foi corrigido *declarando* que o ícone carrega informação — o anel existe para
responder "o que aqui é grave?" de relance. Elemento gráfico que informa precisa
de 3:1. Se fosse decorativo estaria isento, mas então o conserto do B104 não
entregaria nada a quem enxerga pouco, que é exatamente a população que ele mirou.

**Correção aplicada:** `text-warning` → `text-warning-strong`.

- Claro: **5,02:1** sobre o anel (era 2,76:1). ✅
- Escuro: **inalterado** — `--warning-strong` e `--warning` são o mesmo `#f0c000`
  no tema escuro, então **a conferência de dark mode do dono em 13/08 continua
  valendo byte a byte**.
- E é o token que o resto do painel já usa para ícone de aviso —
  `coupons-orfaos.tsx:129`, `announcement-editor.tsx:398`,
  `support-table.tsx:123`. **A linha do tempo era a exceção.**

### E o que este conserto CUSTOU — dito por inteiro, não escondido

Escurecer o ícone aproxima a luminância de "atenção" da de "bom" no tema claro:

| Par (tema claro) | Antes | Depois |
|---|---|---|
| atenção × bom | 2,07:1 | **1,14:1** |
| grave × bom | 1,04:1 | 1,04:1 |

Troquei separação **entre tons** (que não é norma) por contraste do ícone
**contra o próprio fundo** (que é norma). É a troca certa, e é coerente com o
próprio desenho do B104, que declara carregar a gravidade pela **forma** e pelo
**rótulo**, não pela cor. Mas ela deixa uma ponta solta, abaixo.

---

## 🟡 Em aberto — com dono designado

### 🆕 B123 · O anel entrega menos varredura do que o texto do conserto afirma

**Medido:** o anel contra a superfície é **1,18:1 (atenção)** e **1,32:1
(grave)** no claro; **1,42:1** nos dois no escuro. O comentário do código diz que
é *"visível em escala de cinza e a 50cm de distância"* — **minha medida não
sustenta os 50cm.** O disco tem borda, então existe; mas é um tinte fraco, e
depois do B122 o canal de cor entre atenção e bom praticamente sumiu no claro.

Para leitor de tela está resolvido (o `sr-only` anuncia "Atenção:"/"Grave:") e a
conformidade 1.4.1 nunca esteve em risco (o texto distingue). **Quem fica
descoberto é o usuário que enxerga e varre a lista com daltonismo.**

**Correção proposta (1 linha)** subir o anel de 16% para algo em torno de 30–35%,
ou trocar o anel tonal por um anel **neutro** (`--surface-2`) — o neutro
devolveria a folga de contraste do ícone *e* manteria a forma, resolvendo B122 e
B123 de uma vez. **Não apliquei: muda pixel de decisão visual.**
**Dono: o dono do produto.** Não bloqueia.

### B105 · Ação destrutiva a 12px da rotineira — **continua aberto, confirmado no código**

`client-detail.tsx:193` — `grid w-full grid-cols-2 gap-3 sm:flex sm:w-auto sm:gap-2`. Inalterado.

### B106 · Botões de ação a 40px, contra os 44px do projeto — **continua aberto, confirmado no código**

Os três gatilhos seguem `size="md"` (`suspension-dialog.tsx:185` e `:463`,
`entitlement-editor.tsx:181`), e `button.tsx:33` mantém `md: "h-10"` = **40px**.

### B119 · Altura do documento — aberto, dono `frontend-developer`

Não é achado deste gate. Registro só que a ausência de `max-h` na linha do tempo
foi **confirmada por sonda** (`max-h` não aparece no DOM) e que o
`role="region"`/`tabIndex` saíram junto, corretamente.

---

## ❓ B105 e B106 bloqueiam o veredito? **NÃO.** Com quatro razões e uma condição

1. **Nenhum dos dois viola norma.** WCAG 2.5.8 exige 24px; os dois passam. O que
   eles violam é a régua **interna** do projeto (AGENTS.md §6, DS §2.1: 44px) —
   e a régua interna é do dono, que pode deferi-la conscientemente. Norma
   externa, não.
2. **Severidade 🟡 desde a 1ª emissão, e nada surgiu que a escale.** Reconferi os
   dois no código: estão idênticos, sem agravante novo.
3. **B105 tem controle mitigador PROVADO, não presumido.** O toque errado abre um
   diálogo, não suspende — e a etapa 2 do B88 nasce `disabled` até a caixa ser
   marcada. Isso está coberto por 4 testes verdes, **incluindo a regressão de
   duplo-clique**, que eu rodei nesta sessão.
4. **Têm dono e estado registrados** ("espera aprovação do dono"), o que é um
   adiamento documentado — não um achado órfão. Meu critério de bloqueio é
   *"zero 🔴 em aberto sem dono designado"*, e nenhum dos dois é 🔴 nem órfão.

> **A condição:** eles não podem virar silêncio. B106 contradiz uma regra que o
> projeto **escreveu para si mesmo** e repetiu em dois documentos; adiar é
> legítimo, esquecer não é. Se o dono decidir que 40px está bom, **a régua dos
> 44px em AGENTS.md §6 precisa ganhar a exceção por escrito** — senão o próximo
> gate reabre isto, e com razão.
>
> ⚠️ E a ironia do B106 continua de pé: `client-detail.tsx:190` afirma que a grade
> de duas colunas *"de quebra dá alvo de toque maior nos dois"*. Ela cresceu só a
> **largura**. A altura, que é a dimensão curta, ficou nos 40px.

---

## 🔵 Recomendações — todas em aberto, nenhuma bloqueia

| # | Onde | O quê | Correção |
|---|---|---|---|
| **B108** | `timeline.tsx:480` | O `AvisoDeInicio` é legível (5,63:1 claro · 7,52:1 escuro) mas ocupa posição de cabeçalho da lista com peso de nota de rodapé — 12px, o piso da escala, na cor mais fraca. **Reconferido: continua `text-xs text-muted` no topo.** ✅ *Nota boa:* a data literal "11/08/2026" saiu da frase, porque afirmava coisa diferente em cada base | Virar `Alert variant="default"`, ou descer para o pé da lista |
| **B109** | `client-detail.tsx:619` | `<Badge>{change.status}</Badge>` ainda cospe `APLICADA`/`PENDENTE`/`FALHOU`/`CANCELADA` cru do enum, enquanto a timeline ao lado traduz tudo. Duas gerações de copy na mesma página | Mapa `PLAN_CHANGE_STATUS_LABEL` reusando as frases da timeline |
| **B110** | `client-detail.tsx:196` | Comentário ainda diz *"suspender é `secondary` (tonal)"*; em `button.tsx:20-25` `tonal` e `secondary` são variantes diferentes. Doc de código que mente sobre o token | Trocar por "`secondary` (contorno)" |
| **B111** | `entitlement-editor.tsx:320` | `bg-[color-mix(in_srgb,var(--mint)_18%,var(--surface))]` inline, byte a byte a receita de `badge.tsx:43`. Respeita a regra 6, mas é DS reescrito num call-site | Usar o token/`Badge` existente |

---

## Sprint 8 — os dois achados que a reemissão tinha de conferir

### ✅ B88 🔴 · confirmação em duas etapas atravessável — **FECHADO, rodado nesta sessão**

Teclado resolvido pelo gate de acessibilidade (foco vai para o corpo da etapa);
ponteiro resolvido pela **caixa de confirmação** na etapa 2, escolhida pelo dono
entre três alternativas. O botão nasce `disabled` — clique herdado cai em botão
inerte, e `disabled` também o tira da ordem de foco. A caixa **desmarca ao voltar
para a etapa 1**, porque "sim" herdado é o mesmo defeito um passo atrás.

`apps/admin/test/suspensao-confirmacao.test.tsx` — **4 verdes**, incluindo
`REGRESSÃO: duplo-clique em 'Revisar' NÃO suspende`.

### ✅ B87 🔴 · a porta do export — **FECHADO, conferido no arquivo**

`apps/web/app/(app)/ajustes/cobranca/page.tsx:96-98` passa
`allowSuspendedTenant: true` no `requireAppContext`, com o porquê do laço escrito
no lugar. O laço estava entre `/clinica-suspensa` ("Ir para a exportação →") e
o destino que ele indicava — a clínica suspensa era redirigida antes de a tela
existir, e a D65 (reter registro médico por bloqueio comercial é risco jurídico
maior que o problema que a suspensão resolve) ficava sem efeito.

---

## O que foi conferido e está CERTO

- **Regra 6 do AGENTS.md (cor crua proibida): ✅ PASSA.** Zero `#hex`/`rgb()`/`hsl()`
  em `app/(admin)/clientes/`. Os anéis novos do B104 usam `color-mix` sobre
  `var()` — dentro da regra.
- **Contraste: todos os pares passam AA nos dois temas**, agora **incluindo** o
  par que o B104 tinha quebrado. Detalhamento em `docs/gates/8-10-acessibilidade.md`.
- **Landmark de paginação nomeado** — sonda: `nav aria-label="Paginação do histórico"`. Único no escopo.
- **Hierarquia de headings íntegra** — `h1` → `h2` ("Histórico") → `h3` (dia).
- **Paginação em vez de scroll infinito**, com estado na URL e `temMais` vindo do
  servidor — o que `padroes-ui/dados-e-tabelas.md` §2 manda para tela de admin.
- **Selo de suspensão: cor + texto** nos dois lugares, com o motivo junto no
  detalhe. Nunca só cor. Confirmado pelo dono em 13/08.
- **Ajustes de 375px do dono aplicados sem regredir o desktop** — rótulo curto
  até `sm` com `aria-label` carregando o nome completo, grade de duas colunas,
  metadados `text-xs sm:text-small`. Os três usam prefixo `sm:`.
- **Barra lateral fixa de verdade** (B120): `lg:sticky lg:top-0 lg:h-dvh
  lg:self-start`. As três andam juntas — sem `self-start`, o `align-items:
  stretch` do flex sobrescreve o `h-dvh` **em silêncio**, e foi por isso que a
  primeira tentativa pareceu certa no código e continuou errada na tela.
- **`default` da tradução não inventa frase** — tipo novo aparece com o código
  cru. Isso faz alguém consertar; "Evento desconhecido" faria todo mundo ignorar.

## 🧹 Higiene — não é achado, mas alguém precisa ver

Dois arquivos **não rastreados** sobraram na árvore de teste do admin:
`test/zz-tmp-timeline-mutante.tsx` e `test/zz-tmp-timeline-vazio-mutante.test.tsx`
— aparentemente resíduo da validação por mutação do B100. **Não toquei neles**
(há outro gate rodando na mesma árvore). Vale apagar ou versionar.

---

## Veredito

# 🟡 PASSA COM RESSALVA

**Zero 🔴 em aberto.** O único 🔴 de design (B100) está fechado, e desta vez a
afirmação está amarrada a um teste de render validado por mutação — não a uma
linha de commit. Os dois 🔴 do sprint 8 (B87, B88) estão fechados e foram
reconferidos aqui, um no arquivo e outro rodando a suíte.

**Este gate não bloqueia mais o `done` dos sprints 8 e 10.**

O que fica pendurado, todo com dono e nenhum bloqueante: **B105** e **B106**
(régua interna de 44px e proximidade da ação destrutiva, esperando decisão do
dono), **B123** (o anel de gravidade entrega menos varredura do que o
comentário do código afirma), **B119** (altura do documento, dono
`frontend-developer`) e os quatro 🔵.

**Duas condições para o fechamento ser honesto:**

1. Se o dono aprovar 40px, **AGENTS.md §6 precisa registrar a exceção por
   escrito** — adiar é legítimo, apagar a régua em silêncio não é.
2. **A auditoria segue pela metade e continuo dizendo isso.** Nada foi visto em
   navegador. A confirmação do dono em 13/08 cobre 375px, dark mode e o selo —
   e é o que me permite assinar 🟡 em vez de "indeterminado". Ela **não** cobre
   B105, B106 nem o anel do B104, e eu não estico a assinatura dele até lá.
   Recomendo a passada com axe + teclado + leitor de tela assim que houver sessão.
