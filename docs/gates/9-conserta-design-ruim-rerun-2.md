# Sprint 9 · `conserta-design-ruim` — RERODADA 2

| | |
|---|---|
| **Data** | 2026-08-14 |
| **Dono do gate** | `design-review` (Claude Code) |
| **Veredito** | 🟡 **APROVA COM RESSALVA — 0 🔴, 3 🟡, 2 🔵.** O 🔴 da rodada anterior (**B200**) **fecha com medida**. **B201 fecha.** **B203 REABRE.** **B208 continua aberto, com a mecânica e os números do relatório anterior CORRIGIDOS.** **1 achado novo** (B327) e **1 de higiene** (B328). **Nenhuma correção aplicada** — ver §7 |
| **Encomendado contra** | `dev` @ `d9dbe1d` — ⚠️ **essa revisão não existe nesta árvore** (ver §1) |
| **Terminado contra** | `dev` @ `235d33e` — árvore **parada** do início ao fim |
| **Escopo** | `apps/admin/app/(admin)/financeiro/` · `PageHeader`, `Tabs`, `Card`, `Badge` como régua |
| **Régua** | `docs/DESIGN-ADMIN.md` · `packages/ui/src/styles/theme.css` · piso de toque 44px do projeto (**B153**) · WCAG 2.1 AA |
| **Suíte** | `admin` **1013 passed / 54 files** ANTES e DEPOIS — sem oscilação |

---

## 1. ⚠️ A revisão encomendada não existe nesta árvore

O prompt declara HEAD `d9dbe1d`. Não existe:

```
$ git rev-parse HEAD
235d33e675c021eb3caa6736ec810bc3a8e87110

$ git log --oneline -3 d9dbe1d
fatal: ambiguous argument 'd9dbe1d': unknown revision or path not in the working tree
```

**Este gate foi rodado contra `235d33e`** (*"test(admin,web): o adendo do sprint 10
— 18 mutações sobreviveram"*), que é o HEAD real de `dev`. A árvore não mudou
entre a primeira e a última medida, e o `git status` no fim é idêntico ao do
início (só os 13 `.md` não-rastreados que já estavam lá).

**Sem colisão.** A suíte deu **1013** nas duas execuções, com os mesmos 54
arquivos. O sintoma que o prompt manda vigiar (contagem que oscila) **não
apareceu**.

---

## 2. A sonda — reconstruída, e calibrada DUAS vezes

A sonda do gate anterior foi **descartada**, não reusada: o `app.css` dela é de
um build antigo e **não continha** as classes de hoje. Medi: `h-44`, `h-[26rem]`,
`h-[30rem]`, `lg:flex-row`, `sm:w-64`, `sm:w-44`, `px-2.5`, `sm:grid-cols-3`,
`lg:grid-cols-2` — **nove ausentes**. Completar isso à mão é exatamente onde o
erro de medição entra.

A sonda nova compila **Tailwind de verdade** contra a árvore de hoje:

```
@import "tailwindcss";
@import "@repo/ui/styles/theme.css";
@source ".../sonda.html";
```

rodado de dentro de `apps/admin` (para o `@repo/ui` resolver), com as Inter reais
do `next/font`. **Nenhuma classe escrita à mão.** Breakpoints confirmados no CSS
gerado: `sm` = 640px, `lg` = 1024px.

### As duas calibrações

| Medida de controle | Valor do gate anterior | Valor medido agora | |
|---|---|---|---|
| `<h1>` a 640px | `left 24 → right 178` | `left 24 → right 178` | ✅ idêntico |
| "Registrar repasse" (rótulo ANTIGO) a 375px | precisa **177,0** / coluna 167,5 → **−9,5** | precisa **177,0** / coluna 167,5 → **−9,5** | ✅ idêntico |

A segunda é a mais forte: repus o rótulo antigo no DOM e a sonda reproduziu o
número que sustentava o B201, **até a décima**. O instrumento mede o que dizia
medir.

---

## 3. Os quatro vereditos pedidos

### B200 🔴 → **FECHA**

Medido a **640px**, o pior ponto da banda `sm`:

| | |
|---|---|
| Faixa de ações (`#acoes`) | **389,8px** |
| Coluna do título | **186,2px** |
| `<h1>` precisa | **154,0px** |
| Sobreposição | **nenhuma** — `−48,2px` de distância entre o fim do h1 e o início da faixa |
| **Folga da coluna** | **+32,2px** |

**640px é o pior ponto e não um ponto qualquer**, e a razão é aritmética: a faixa
de ações tem largura **fixa** (389,8px, três botões `whitespace-nowrap`), e a
coluna do título é `viewport − 48 − 16 − 389,8`, que **cresce** com o viewport.
Abaixo de 640px o `sm:flex-row` nem existe — o cabeçalho empilha e não há o que
sobrepor. Logo: se passa em 640, passa em toda a banda. Passa.

> ### ⚠️ Quem fechou foi o B201, e a mecânica continua de pé
>
> O `PageHeader` **não foi consertado**. Conferido em
> `apps/admin/app/(admin)/_components/page-header.tsx:140`:
>
> ```
> <div className="flex w-full shrink-0 flex-wrap items-center gap-2 sm:w-auto">
> ```
>
> O `shrink-0` continua lá, e o `flex-wrap` que ele ganhou é **inerte**:
> `FinanceiroAcoes` é o **único filho** do slot, e um flex container com um item
> só não tem onde quebrar. O `<h1>` (`:114`) segue sem `min-w-0`.
>
> **O que fechou o achado foi encurtar o rótulo** ("Registrar repasse" →
> "Repasse"), que derrubou a faixa de 451,0 para 389,8px. A folga é de
> **32,2px**: **qualquer ação nova, ou qualquer rótulo que cresça mais que 32px
> somados, reabre a sobreposição** — e reabre em 667px, o iPhone SE deitado.
>
> `painel-financeiro.tsx:147-149` já registra essa dívida por escrito, e foi por
> ela que a entrada dos custos ficou fora do cabeçalho. A trava, hoje, é um
> comentário. Fechar o B200 **não** quita o **B209** nem a decisão de componente
> compartilhado.

### B201 🟡 → **FECHA**

Medido a **375px** (colunas de 167,5px):

| Botão | Texto | Precisa (ícone+gap+texto+padding+borda) | Coluna | Folga |
|---|---|---|---|---|
| "Lançar" | 46,4 | **102,4** | 167,5 | **+65,1** |
| **"Repasse"** | 57,8 | **115,8** | 167,5 | **+51,7** |
| "Buscar receita" | 97,6 | **155,6** | 343 (2 colunas) | **+187,4** |

Alturas: **44 / 44 / 44px**. Sem transbordo (`scrollWidth − clientWidth = 0` nos
três), sem rolagem horizontal na página.

A **337px** (o mínimo que o painel do navegador aceitou) os três continuam
íntegros: colunas de 140px, "Repasse" com 28,1px de padding efetivo por lado
contra os 16px nominais — ou seja, **sobra**, não falta.

### B203 🟡 → **REABRE**

O `loading.tsx` foi reescrito (os `min-h-*` viraram `h-*`, os dois cards do pé
viraram um) e a linha do `BUGS.md` se declara **corrigida**. **Não está.** Medido
a 375px:

| Faixa | Esqueleto | Tela real | Δ |
|---|---|---|---|
| **Capital de giro** | **AUSENTE (0px)** | **481,9px** | **−505,9** (com o `gap-6`) |
| Navegação de mês | **100,0px** | **44,0px** | **+56,0** |

**(a) O esqueleto não desenha o card do capital de giro.** O sprint 13 pôs o
`CapitalDeGiroCard` como **primeiro** bloco do painel
(`painel-financeiro.tsx:83`) — e é o primeiro de propósito, porque não pertence
ao mês. O `loading.tsx` nunca soube dele. Como o bloco que falta é o do **topo**,
tudo que vem depois desliza: a página inteira salta **~450px para baixo** quando
o dado chega, **a cada clique de mês** (a página é `force-dynamic`).

**(b) A navegação de mês continua sendo a ANTIGA.** O esqueleto desenha
`flex-wrap` com `h-11 w-32` + `h-5 w-28` + `h-11 w-32`, que em 375px quebra em
três linhas = **100px**. A tela real é uma barra `justify-between` de três
posições que mede **44px**. Este é o defeito (c) do B203 original — apontado na
rodada anterior, **não corrigido**, e o conserto que a linha declara mexeu só na
contagem de cards e nas alturas.

**É o mesmo defeito pela terceira vez** (B154 → B203 → aqui), e a causa
estrutural é sempre a mesma: o esqueleto é uma lista de retângulos de altura
adivinhada, então **todo sprint que mexe no painel o deixa mentindo**. A correção
que não se repete é a que o gate anterior já propôs e que segue sem dono: montar
o esqueleto com as **cascas reais** (`<Card>`/`CardHeader`/`CardContent` com
`<Skeleton>` só nos textos), que acompanha a tela de graça.

**Fora do alcance declarado:** não remedi as faixas de KPIs, relatórios e
movimentações contra a tela real — isso exigiria a árvore de componentes inteira
na sonda, e os números do gate anterior para elas são de `f01a208`, que não vale
mais. O esqueleto mede hoje 560 / 848 / 480px nessas três; **não afirmo** o Δ
delas.

### B208 🟡 → **CONTINUA ABERTO** — e o relatório anterior errou a mecânica

Aqui está a divergência que o prompt mandou resolver com medida. **As duas
medições estavam certas sobre coisas diferentes.**

O que o relatório anterior diz — *"`TabsList` é `inline-flex`, precisa de 299,9px
contra 295px úteis do card"* — **é falso hoje**. Medido:

```
getComputedStyle(TabsList).display  →  "flex"      (não "inline-flex")
TabsList.width                      →  293,0px
borda direita da TabsList           →  exatamente a borda útil do card (Δ 0,0px)
```

**Por quê:** desde a reescrita, a `TabsList` é filha de
`<div class="flex flex-col gap-3 lg:flex-row …">` (`movimentacoes.tsx:164`). Item
de flex é **blocificado** pelo CSS — `inline-flex` vira `flex` — e com
`align-items: stretch` ela passa a ocupar a largura toda do contêiner. Ela
**não transborda o card**. Foi isso que a segunda medição viu (291,5px, sem
transbordo), e ela estava certa.

**Mas o defeito existe — ele mudou de lugar.** O transbordo agora é **dentro** da
`TabsList`: os gatilhos são `whitespace-nowrap`, e `min-width: auto` impede que
encolham abaixo do próprio texto. A caixa de conteúdo da lista é
`293 − 4 − 4 = 285px`:

**A 375px:**

| Contagens | Gatilhos precisam | Caixa de conteúdo | Transbordo |
|---|---|---|---|
| `3` / `4` | 279,7 | 285 | **+5,3** ✅ |
| `12` / `4` | 284,6 | 285 | **+0,4** ✅ (por 0,4px) |
| **`128` / `4`** | 292,3 | 285 | **−7,3** ❌ |
| `1.284` / `12` | 308,6 | 285 | **−23,6** ❌ |
| `12.840` / `128` | 323,9 | 285 | **−38,9** ❌ |

**A 360px** (caixa de 270px) transborda **já com um dígito**: `3`/`4` → **−9,7**.

**O que se vê:** o gatilho "Repasses" ultrapassa a borda direita da lista em
**3,3px** com três dígitos, e em **19,6px** com quatro — o selo de contagem fica
**fora do fundo cinza** da barra, pendurado no padding do card. Não há rolagem
horizontal na página (`scrollWidth = 375`, confirmado).

**Conclusão: o veredito e o limiar do achado original estavam certos** (quebra a
partir de três dígitos em 375px; quebra com um dígito em 360px) — **a explicação
e os números, não.** A linha do `BUGS.md` precisa da mecânica corrigida, senão o
próximo a lê-la vai procurar o defeito no lugar errado, medir a `TabsList`, ver
293px encaixados e fechar o achado por engano. **Foi exatamente isso que quase
aconteceu nesta rodada.**

**Correção proposta:** `TabsList` com `w-full` e `TabsTrigger` com `flex-1
min-w-0` **mais tratamento do texto** (`truncate`, ou o selo só do `sm` para
cima) — sem isso o `min-w-0` só troca transbordo por texto cortado. **Não
aplicada: é layout, e o `Tabs` é compartilhado (6 consumidores).**

---

## 4. 🟡 Achado novo

### B327 — os gatilhos das abas têm 36px de altura, contra o piso de 44 do projeto

**Onde:** `packages/ui/src/tabs.tsx:18` (`TabsList` = `h-11 … p-1`) e `:33`
(`TabsTrigger` = `h-9`).

**Medido a 375px:** `TabsList` **44,0px** de altura · `TabsTrigger` **36,0px**.

A aritmética é fechada: `44 − 4 (p-1 em cima) − 4 (embaixo) = 36`. O gatilho
preenche a caixa de conteúdo exatamente, e sobra um **anel morto de 4px** em cima
e embaixo, mais **4px de `gap`** entre os dois gatilhos. **Tocar nessas faixas
acerta a `TabsList`, que não é um controle** — o toque não faz nada.

**Por que é achado, e não repetição do B153:** conferi a trava. O
`financeiro-gate-a11y.test.tsx:289` afirma sobre **um** botão:

```js
it("'Estornar' respeita o piso de toque no celular (B153 fechado)", () => {
  const botao = screen.getByRole("button", { name: /estornar/i });
  expect(botao.className).toContain("h-11");
```

O B153 fechou "cinco alvos" e o B272 cuidou da **largura** de alvos só-de-ícone.
**Nenhum dos dois alcançou `TabsTrigger`** — as abas não existiam quando o B153
foi escrito (vieram em `f01a208`), e o primitivo `Tabs` nunca passou por um gate
de toque.

**Severidade 🟡 e não 🔴, e a distinção importa:** 36px **passa** na SC 2.5.8 do
WCAG 2.2 (piso de 24px). O que ele viola é o **piso de 44px do próprio projeto**,
escrito em `admin-nav.tsx` e citado no docblock da trava acima: *"o piso de toque
não cede à densidade — 24px é piso de PONTEIRO (SC 2.5.8), outra coisa"*. É
divergência interna, não falha de norma externa.

**Alcance:** `packages/ui/src/tabs.tsx` serve **6 consumidores** —
`financeiro/movimentacoes`, `clientes/[tenantId]/client-tabs`,
`planos/planos-tabs`, `web/patient-tabs`, `web/finance-tabs` e um teste.

**Correção proposta:** `h-11` no `TabsTrigger` com a `TabsList` subindo para
`h-13`/`h-auto` (ou `p-1` → `p-0` com o estado ativo desenhado por
`ring`/`bg` sem padding externo), e `sm:h-9` para devolver a densidade ao
desktop, no molde que o B153 usou nos botões. **Não aplicada: primitivo
compartilhado + mudança de altura visual em 6 telas.**

**Dono designado:** `design-mobile` / `packages/ui`.

---

## 5. 🔵 Higiene

### B209 — segue aberto, e a duplicata **se espalhou**

O item 1 do B209 (`max-h-[90dvh] overflow-y-auto` repetido no call-site, quando
`packages/ui/src/dialog.tsx:43` já traz os dois) era **dois** arquivos na rodada
anterior. Hoje são **três**:

```
lancamento-dialog.tsx:250
repasse-dialog.tsx:180
saldo-dialog.tsx:190   ← novo (sprint 13)
```

O 🔵 que não foi consertado virou **molde**: quem escreveu o diálogo do saldo
copiou o padrão do vizinho. É o custo exato que a rodada anterior previu, e ele
já cobrou.

Os outros dois seguem intactos e confirmados: `sm:col-auto` continua **classe
morta** em `acoes.tsx:35` (do `sm` para cima o pai é `flex`, e propriedade de
grid não se aplica a item de flex), e a linha `l.source === "MANUAL" && (` segue
na **coluna 0** em `lista-de-lancamentos.tsx:167`.

### B328 — um worktree vencido sombreia toda busca de código na árvore

**Onde:** `.claude/worktrees/bold-thompson-e16b0e/` — `6cc7874`, detached,
**parado desde 30/07/2026** (duas semanas).

```
$ git worktree list
C:/Users/fabio/dev/medicine                 235d33e [dev]
C:/.../worktrees/bold-thompson-e16b0e       6cc7874 (detached HEAD)
```

Ele contém uma cópia **inteira e velha** do repo, então todo `find`/`grep` que
não a exclua devolve **dois** resultados por arquivo — e o do worktree costuma
vir **primeiro**. Aconteceu duas vezes nesta rodada: `page-header.tsx` e
`theme.css` apareceram primeiro na cópia vencida. Ler a versão errada de um
componente compartilhado e concluir sobre ela é uma falha silenciosa — não dá
erro, dá o resultado errado.

**Não é achado de design**, e entra aqui porque atrapalhou **este** gate e
atrapalhará os próximos. **Correção proposta:** `git worktree remove` se estiver
morto, ou entrar no `.gitignore`/nas exclusões de busca das skills.

---

## 6. Contraste — MEDIDO nos dois temas, tudo passa

Cores lidas do DOM renderizado (`getComputedStyle`), com o `color-mix` dos selos
normalizado de `color(srgb 0–1)` para 0–255 antes do cálculo — sem isso o selo
sai com um valor falso de 2,23:1.

| Elemento | Claro | Escuro | Mín. | |
|---|---|---|---|---|
| Aba **ativa**: texto vs. fundo do gatilho | **6,74:1** | **10,32:1** | 4,5 | ✅ |
| Aba **inativa**: texto vs. fundo da lista | **8,48:1** | **8,84:1** | 4,5 | ✅ |
| Selo de contagem: texto vs. fundo do selo | **7,33:1** | **7,14:1** | 4,5 | ✅ |

Registro de passagem: o `dl` do **capital de giro** a 640px dá colunas de
**170,0px**, e o maior valor ("R$ 84.320,00", `text-h3`) precisa de **132,8px** —
**+37,2px de folga**. A faixa de 3 colunas do sprint 13 **não** repete o aperto
do **B205**, que segue aberto e vale para o `KpiGrid` (`grid-cols-1
sm:grid-cols-3`, inalterado em `kpi-card.tsx:178`).

---

## 7. Correções aplicadas: **NENHUMA**

Declarado de propósito, e com o motivo de cada uma:

| Achado | Por que não apliquei |
|---|---|
| **B203** | Acrescentar o card que falta exige **escolher uma altura**, e a altura do capital de giro muda por breakpoint (481,9px a 375px · 244,3px a 640px). Chutar um número é o defeito que o achado descreve, cometido de novo. A correção certa é reescrever o arquivo com as cascas reais |
| **B208** | Layout, e o `Tabs` é compartilhado por 6 telas. `flex-1 min-w-0` sem tratar o texto troca transbordo por corte |
| **B327** | Primitivo compartilhado; muda a altura visual de 6 telas |
| **B204 · B205 · B209** | Componente compartilhado, tratamento visual e copy — todos já com dono designado nas rodadas anteriores |
| **B328** | Não é código de produto; é decisão do dono da árvore se o worktree morre |

A régra do papel manda corrigir 🔴/🟡 **de acabamento**. Nesta rodada não sobrou
nenhum: os três 🟡 abertos são **layout ou primitivo compartilhado**, e os 🔵 são
higiene de código. Mexer neles daria diff sem gate por cima — e a suíte de 1013
não cobre pixel.

---

## 8. Placar

| ID | Sev | Uma linha | Estado / Dono |
|---|---|---|---|
| **B200** | 🔴 | `<h1>` por cima do "Lançar" entre 640 e 668px | ✅ **FECHA** — 389,8px de faixa, 186,2px de coluna, sem sobreposição. Fechou pelo B201; mecânica intacta, folga de 32,2px |
| **B201** | 🟡 | "Registrar repasse" não cabia na coluna de 167,5px | ✅ **FECHA** — "Repasse" precisa de 115,8px, folga +51,7 |
| **B203** | 🟡 | Esqueleto não espelha a tela | 🔁 **REABRE** — falta o card de 481,9px do capital de giro; nav 100px contra 44px reais → salto de ~450px |
| **B208** | 🟡 | Barra de abas transborda no celular | **ABERTO** — mecânica e números **corrigidos**: o transbordo é dos gatilhos DENTRO da lista (−7,3px a 375px com 3 dígitos; −9,7px a 360px com 1) |
| **B327** | 🟡 | `TabsTrigger` tem 36px contra o piso de 44 do projeto | **NOVO** — `design-mobile` / `packages/ui` |
| **B209** | 🔵 | 4 acabamentos; a duplicata do `max-h` foi de 2 para **3** arquivos | **ABERTO** |
| **B328** | 🔵 | Worktree de 30/07 sombreia toda busca de código | **NOVO** |

**Continuam abertos e NÃO reavaliados aqui** (código conferido, não remedido):
**B204** (sem sinal visual de "salvando" — `input.tsx` segue sem regra
`aria-busy`), **B205** (`KPI_GRID[3]` inalterado). Das rodadas anteriores e fora
do escopo desta: B158, B159, B160, B170.

---

## 9. O que ficou FORA do alcance — declarado, não presumido

1. **Captura de tela: nenhuma.** O painel do navegador não estava sendo exibido,
   então a página não compõe quadros e `zoom`/`screenshot` falham por timeout.
   **Todo número deste relatório vem de `getBoundingClientRect`,
   `getComputedStyle` e `Range` — nenhum de inspeção visual.**
2. **320px não foi alcançado.** O painel travou a largura mínima em **337px**. As
   linhas de 320px do relatório anterior **não foram reconferidas**.
3. **A sonda não é a tela.** Ela reproduz as classes reais sobre o CSS e as
   fontes reais — e as duas calibrações da §2 mostram que bate —, mas o painel
   vive atrás de `requireAdminContext()` com 2FA e **não houve sessão
   autenticada**.
4. **Δ de altura dos KPIs, relatórios e movimentações no B203**: não medido
   contra a tela real de hoje (ver §3, B203).
5. **Não verificados:** teclado virtual sobre o diálogo, `dvh` real no Safari
   iOS, leitor de tela, e o comportamento de foco do `Tabs` por teclado.
6. **`pnpm check-types` na raiz não foi rodado** — o prompt declara que ele falha
   por EPERM no `db:generate` com o dev server do dono no ar. Não rodei por
   pacote porque **este gate não alterou uma linha de código**.

---

## 10. Como reproduzir

Sonda em `…/87193cda-…/scratchpad/probe2/` (`sonda.html`, `app.css` compilado,
`font.css` + `media/` com as Inter do `next/font`), servida por um `http` de node
em `localhost:4479`.

```bash
# regerar o CSS (de dentro de apps/admin, para o @repo/ui resolver)
cd apps/admin
cat > .probe-input.css <<'EOF'
@import "tailwindcss";
@import "@repo/ui/styles/theme.css";
@source "<caminho>/probe2/sonda.html";
EOF
npx @tailwindcss/cli@4 -i .probe-input.css -o <caminho>/probe2/app.css
rm .probe-input.css        # ⚠️ não deixar dentro do app
```

Medido em **337 / 360 / 375 / 640px**. As duas calibrações da §2 devem ser
refeitas **antes** de qualquer medida nova: se o `<h1>` a 640px não der
`left 24 → right 178`, ou se "Registrar repasse" não der `−9,5`, a sonda está
descalibrada e os números não valem.
