# Sprints 8 + 10 · `conserta-design-ruim`

| | |
|---|---|
| **Data** | 2026-08-13 |
| **Dono do gate** | `design-review` (Claude Code) |
| **Branch** | `feat/admin-s8-suspensao` (dois sprints na mesma branch) |
| **Veredito** | 🔴 **REPROVA — 1 🔴 de design, 5 🟡, 4 🔵.** Relatório emitido, **zero correção de design aplicada** |
| **Escopo** | Sprint 8 (8.4): diálogo de suspensão em duas etapas, selo na lista e no detalhe · Sprint 10 (10.3): aba "Histórico" com a linha do tempo |
| **Ordem** | `padroes-ui` lida ANTES (é a régua citada aqui) · mobile ~375px antes do desktop, com a ressalva do quadro abaixo |

> ## 🔒 PORTÃO DURO — NENHUMA CORREÇÃO DE DESIGN FOI APLICADA
>
> A skill manda: *"Se o usuário aprovar o relatório, aplique as correções no
> código — nunca antes da aprovação."* **Este relatório para aqui.**
>
> A **única** alteração de código desta sessão é de **acessibilidade** (nome do
> landmark de paginação), está registrada em `docs/gates/8-10-acessibilidade.md`
> e **não muda um pixel**.

> ## ⚠️ ESTA AUDITORIA ESTÁ PELA METADE, E A SKILL MANDA DIZER ISSO
>
> O painel exige 2FA TOTP sem autocadastro. **Não há sessão autenticada nesta
> máquina — as telas não abrem em navegador.** Vale a mesma ressalva do gate do
> sprint 8 (10/08).
>
> **O que substituiu:** leitura de código, aritmética sobre a escala tipográfica
> e de espaçamento, `contrast_check.py` sobre os pares reais de token, e **sondas
> em jsdom** que renderizam o componente de verdade e interrogam o DOM. Cada
> achado diz qual dos três produziu a medida.
>
> **O que continua NÃO VERIFICÁVEL e precisa de conferência humana com sessão:**
> largura renderizada de cada linha da timeline, se um título longo de fato
> estoura o card em 375px (B103), altura real dos alvos de toque em pixels de
> dispositivo, scroll horizontal acidental, e se `loading.tsx` chega a aparecer
> ao paginar. **Não afirmo ter visto nada disso.**

## Baseline de branding usado

`packages/ui/src/styles/theme.css` — fonte única dos três apps, paleta Clinical
Emerald, tema claro e escuro autossuficientes. Tipografia Inter com escala em
token (`h1` 30 · `h2` 24 · `h3` 20 · `body` 16 · `small` 14 · `label` 13 ·
`overline` 12 — **12px é o piso**). Raio `sm`/`md`/`lg`/`xl`. Motion por token
com corte global de `prefers-reduced-motion`. Alvo de toque **44px**
(AGENTS.md §6 · DS §2.1 · utilitário `.toque-44` no próprio tema).

**Regra 6 do AGENTS.md (cor crua proibida): ✅ PASSA.** Varredura por
`#hex`/`rgb()`/`hsl()` em todo `app/(admin)/clientes/` — **zero ocorrências**. O
único valor arbitrário é `bg-[color-mix(in_srgb,var(--mint)_18%,var(--surface))]`
em `entitlement-editor.tsx:320`, que consome `var()` e portanto respeita a regra
(mas duplica uma receita do DS — ver B111).

## Resumo

A linha do tempo do sprint 10 é a peça mais bem-acabada das duas: tradução de
código para frase na borda, agrupamento por dia com fuso fixo, `temMais` vindo
da camada de dados em vez de adivinhado, e um `default` que mostra o código cru
em vez de inventar "evento desconhecido". Os três ajustes de 375px que o dono
pediu em 11/08 estão aplicados, coerentes entre si e **não regridem o desktop**
(conferido nos três call-sites).

O que reprova não é acabamento: é **um estado que não tem saída**. Paginar para
um ponto sem eventos devolve uma tela com zero links e zero botões — medido em
jsdom, não deduzido. Fora isso, os 🟡 são todos da mesma família: a régua de
44px que o projeto adotou não desceu até esta tela, e a **gravidade dos eventos
é canal exclusivamente de cor para quem varre a lista**.

| Severidade | Contagem |
|---|---|
| 🔴 | 1 (design) + 1 funcional fora do escopo do gate |
| 🟡 | 5 |
| 🔵 | 4 |

---

## 🔴 Falhas — bloqueiam entrega

### B100 · Paginar para o vazio é beco cego: zero links, zero botões

**Onde** `apps/admin/app/(admin)/clientes/[tenantId]/_components/timeline.tsx:284-296`

**Medido em jsdom** (sonda que renderizou `<Timeline eventos={[]}
temPaginaAnterior={true}>`):

```
VAZIO+cursor -> links: 0  botoes: 0
texto: "Não há eventos mais antigos que este ponto."
```

O `return` antecipado do estado vazio acontece **antes** do `<nav>` de
paginação. Quem chega nesse estado lê uma frase correta e não tem nenhum
caminho de volta na tela — só o botão voltar do navegador.

**Por que importa** `padroes-ui/estados-e-feedback.md` §2, Piso: *"Exatamente
uma ação primária clara — vazio sem saída é beco"* e *"Ofereça rota de escape
lateral"*. O agravante é que a copy deste estado **foi escrita de propósito** —
o autor previu o caso e parou antes da saída.

**Alcançabilidade** (para o dono poder discordar da severidade): o link "Ver
eventos mais antigos" só existe sob `temMais && proximoCursor`, então a
navegação normal não cai aqui. Cai quem **compartilha ou favorita** a URL com
`?tab=historico&ate=…` — que é exatamente o que pôr o cursor na URL habilita — e
volta depois de a janela ter mudado.

**Correção proposta (1 linha)** mover o `<nav>` para fora do `if`, ou repetir o
link "← Voltar ao mais recente" dentro do bloco vazio quando `temPaginaAnterior`.

---

## 🟡 Avisos — corrigir antes de o dono ver

### B102 · Os dois links de paginação têm ~21px de alvo, contra os 44px do DS

**Onde** `timeline.tsx:323-351` (os dois `<Link>`)

**Medido** classe `text-small` sem padding → `--text-small` 0.875rem com
`line-height: 1.5` = **21px de altura de caixa**. Nenhum `min-h`, nenhum `py`.

**WCAG 2.5.8 (AA): PASSA — e quero ser exato sobre isso.** A exceção de
espaçamento salva: no `flex-wrap` de 375px os dois links quebram em duas linhas
com `gap-3` (12px), o que dá 21 + 12 = **33px entre os centros das caixas**, e o
critério pede ≥24px. Nenhum outro alvo passa perto verticalmente (os `<li>` da
lista não são interativos). **Não é falha de norma.**

**O que é, então:** o projeto adotou **44px** (AGENTS.md §6, DS §2.1) e o
respeita no vizinho imediato — `LinkDeAba`, em `client-detail.tsx:439`, usa
`min-h-11` **no mesmo detalhe de cliente**. Estes dois links são os controles
mais usados da aba e são os menores da tela.

**Correção proposta** `inline-flex min-h-11 items-center` nos dois `<Link>`, o
mesmo molde do `LinkDeAba` que já existe ao lado.

---

### B103 · Título e detalhe da timeline sem `break-words` — risco de estouro em 375px

**Onde** `timeline.tsx:381-382` (`<p className="text-small text-text">{titulo}</p>`
e o `<p>` do detalhe)

**Por que** o pai tem `min-w-0` (correto), mas `<p>` nasce com
`overflow-wrap: normal`: uma **sequência sem espaço** maior que a coluna estoura
em vez de quebrar. E há títulos montados com material sem espaço:

- `entitlement.overridden` → `` `Exceção de capacidade: ${chave} ${JSON.stringify(d.newValue)}` `` (timeline.tsx:127)
- `default` → `` `Evento sem tradução: ${e.tipo}` ``
- o `detalhe` de `entitlement.overridden` é o **`reason` digitado pelo admin** — texto livre, onde um id ou URL colado é plausível

**Largura disponível estimada em 375px:** 375 − 32 (padding da página) − 48
(`p-6` do Card) − 16 (ícone) − 12 (`gap-3`) ≈ **267px** para o texto.

**O projeto já tem o hábito e ele se perdeu aqui:** `client-detail.tsx:475` usa
`break-all` no `priceId` do Stripe e `page-header.tsx` usa `break-words` no
`<h1>`.

**Não verificável sem navegador** — é geometria. O risco é de código, a
confirmação é humana.

**Correção proposta** `break-words` nos dois `<p>` da `LinhaDoEvento`.

---

### B104 · A gravidade (tom) é canal exclusivamente de COR para quem varre a lista

**Onde** `timeline.tsx:266-271` (`TOM_CLASSE`) e `timeline.tsx:379` (o ícone)

**Isto NÃO é falha de WCAG 1.4.1, e a distinção importa.** Medi caso a caso: a
informação de cada item está redundante no **texto**.

```
TOM compra:     tom=bom      icone=UserPlus   titulo="Comprou 3 assento(s) — de 2 para 5"
TOM devolve:    tom=atencao  icone=UserPlus   titulo="Devolveu 3 assento(s) — de 5 para 2"
TOM statusBom:  tom=bom      icone=RefreshCw  titulo="Assinatura com pagamento em atraso → ativa"
TOM statusRuim: tom=atencao  icone=RefreshCw  titulo="Assinatura ativa → com pagamento em atraso"
```

O título distingue os pares. **A conformidade está de pé.**

**O defeito é de varredura.** O `tom` existe para responder *"o que aqui é
grave?"* de relance, numa lista de 25 itens — e esse canal é só cor. Dois pares
de eventos usam o **mesmo ícone com toms opostos** (`UserPlus`, `RefreshCw`),
então nem a forma ajuda. E as cores não se separam por luminosidade
(`contrast_check.py`, tom contra tom):

| Par | Claro | Escuro |
|---|---|---|
| **grave × bom** | **1,04:1** | **1,02:1** |
| grave × neutro | 1,15:1 | 1,34:1 |
| bom × neutro | 1,20:1 | 1,37:1 |
| atenção × neutro | 1,73:1 | 1,33:1 |

`--danger` e `--primary` têm **a mesma luminosidade** nos dois temas. Em escala
de cinza, ou para deuteranopia/protanopia, um evento grave e um bom são o mesmo
ícone cinza. É a mesma dívida que o próprio `theme.css:137-141` já registra para
as séries de gráfico — *"distinguem-se só por MATIZ"*.

**Correção proposta** escolher o ícone **pelo tom** (não pelo tipo) nos casos
ambíguos, ou dar aos `grave`/`atencao` um selo textual curto além da cor.

---

### B105 · Ação destrutiva a 12px da rotineira na grade do mobile

**Onde** `client-detail.tsx:193` — `grid w-full grid-cols-2 gap-3 sm:flex sm:w-auto sm:gap-2`

"Suspender" (a ação mais destrutiva do painel) fica encostada em "Editar
exceção" (a mais rotineira): **12px no mobile, 8px no desktop**.

**Por que importa** `padroes-ui/estados-e-feedback.md` §6, Piso: *"Separe
fisicamente a opção destrutiva da benigna — proximidade causa erro"* (NN/g,
*Proximity of Consequential Options*). No mobile o polegar erra mais, e a régua
de mobile da mesma reference repete isso.

**Atenuante real, que a severidade já considera:** suspender abre um diálogo de
duas etapas com caixa de confirmação (B88) — o toque errado não suspende nada,
só abre um diálogo. Por isso 🟡 e não 🔴.

**Correção proposta** ou separar com um `gap` maior no mobile, ou tirar
"Suspender" da faixa de ações do topo para o rodapé da aba "Visão geral".

---

### B106 · Botões de ação a 40px de altura, contra os 44px que o projeto adotou

**Onde** `suspension-dialog.tsx:186` e `:463`, `entitlement-editor.tsx:181` — todos `size="md"`

**Medido** `button.tsx:38` → `md: "h-10 px-4 text-sm"` = **40px**. O mesmo
componente oferece `lg` (`h-11` = 44px) e `icon` (`size-11`).

**WCAG 2.5.8: passa** (piso de 24px). **A régua do projeto: não** — AGENTS.md §6
e o DS §2.1 cravam 44px, e o tema tem até um utilitário `.toque-44` criado
justamente para isso (`theme.css:461`).

**A ironia está no comentário do próprio código:** `client-detail.tsx:190` diz
que a grade de duas colunas *"de quebra dá alvo de toque maior nos dois"* — mas
ela só cresceu a **largura**. A altura, que é a dimensão curta, continuou em 40px.

**Correção proposta** `size="lg"` nos gatilhos de ação do topo, ou `min-h-11` na
grade. Confirmar que 44px não quebra a faixa no desktop.

---

## 🔵 Recomendações

### B108 · O aviso de início do registro: legível, mas na posição errada

**Resposta direta à pergunta 4 do dono: é legível, não é ruído — mas está mal
ancorado.**

**Medido** `timeline.tsx:366` → `text-xs text-muted` = 12px, que é o **piso** da
escala. Contraste **5,63:1 no claro** e **7,52:1 no escuro** sobre `--surface` —
passa AA com folga nos dois temas.

**O problema é hierárquico, não de legibilidade:** o menor texto na cor mais
fraca da tela ocupa a posição de **cabeçalho da lista** (acima do primeiro grupo
de dia), e reaparece em toda primeira página. Peso de nota de rodapé em lugar de
título.

**Recomendação** ou virar `Alert variant="default"` (o DS já tem, e é o
componente para "aviso persistente de escopo da tela"), ou descer para o pé da
lista, junto de "Este é o começo do registro." — que é a outra frase que fala da
borda do histórico.

### B109 · `{change.status}` cru na prévia de mudanças de plano

**Onde** `client-detail.tsx:619` — `<Badge>{change.status}</Badge>` mostra
`APLICADA`, `PENDENTE`, `FALHOU`, `CANCELADA` em caixa alta, direto do banco.

A linha do tempo do sprint 10 traduziu **tudo** ("Aplicada.", "Cancelada antes
de valer.") — e a prévia na mesma tela continua exibindo o enum. Duas gerações
de copy na mesma página.

### B110 · Comentário diz "`secondary` (tonal)", mas são variantes diferentes

**Onde** `client-detail.tsx:196` — *"suspender é `secondary` (tonal)"*.

Em `button.tsx:20-25`, `tonal` é `bg-sec-container` e `secondary` é
`border border-primary bg-transparent` (contorno). O botão usa `secondary`; o
comentário nomeia a outra. Não muda pixel, mas é doc de código que mente sobre o
token — o tipo de coisa que a próxima pessoa copia.

### B111 · Receita do `Badge variant="success"` duplicada inline

**Onde** `entitlement-editor.tsx:320` —
`bg-[color-mix(in_srgb,var(--mint)_18%,var(--surface))]`, byte a byte a mesma
expressão de `badge.tsx:43`.

Respeita a regra 6 (consome `var()`), mas é uma receita do design system
reescrita num call-site: quando o `badge.tsx` for recalibrado (já foi, no B53),
este ponto fica para trás em silêncio.

---

## O que foi conferido e está CERTO

Registro explícito, porque gate que só lista defeito não informa o que não
precisa ser mexido:

- **Os três ajustes de 375px pedidos pelo dono em 11/08 estão aplicados e
  coerentes** — rótulo curto até `sm` com `aria-label` carregando o nome
  completo (`suspension-dialog.tsx:205`, `:467`, `entitlement-editor.tsx:187`),
  grade de duas colunas (`client-detail.tsx:193`), metadados em `text-xs`
  com `sm:text-small` (`page-header.tsx:126`). **Nada regride no desktop**: os
  três usam prefixo `sm:` para voltar ao comportamento anterior, e o wrapper de
  ações do `PageHeader` já era `w-full sm:w-auto`.
- **Contraste: todos os pares passam AA nos dois temas.** 14 pares medidos com
  `contrast_check.py` — detalhamento em `docs/gates/8-10-acessibilidade.md`.
- **Regra 6 (cor crua): zero violações** em todo `app/(admin)/clientes/`.
- **Hierarquia de headings íntegra** — `h1` (PageHeader) → `h2` (Section
  "Histórico") → `h3` (dia), medido em jsdom.
- **Estados completos na aba** — vazio distingue "nunca houve evento" de "não há
  mais antigos"; erro de leitura é honesto e local (`client-detail.tsx:587`) em
  vez de lista vazia; `loading.tsx` desenha esqueleto fiel à estrutura real.
- **Paginação, e não scroll infinito**, em tela de admin — é o que
  `padroes-ui/dados-e-tabelas.md` §2 manda (GOV.UK desaconselha infinito por
  quebrar navegação por teclado). Estado na URL, com `temMais` vindo do servidor
  em vez de inferido do tamanho da página.
- **Selo de suspensão**: cor **+ texto** nos dois lugares (lista e detalhe), com
  o motivo junto no detalhe. Nunca só cor.

---

## ⚠️ Fora do escopo deste gate, mas achado ao rodar a suíte

**Dois testes vermelhos em `apps/admin/test/timeline-paginacao.test.ts`** —
perda de evento na borda da paginação quando dois eventos empatam no mesmo
instante. É defeito **funcional** da camada de dados do sprint 10, não de
design; registrado como **B101** e **sem dono designado por mim**. Ver o
relatório de acessibilidade e a linha em `docs/BUGS.md`.

## Recomendação de fechamento

**Não fechar o sprint 10 com o B100 em aberto** — é o único achado que deixa uma
tela sem saída. Os cinco 🟡 são baratos e todos do mesmo eixo (a régua de 44px e
os canais redundantes); vale corrigir em lote, com uma passada de navegador
depois, já que B103 e B106 só se confirmam com geometria real.
