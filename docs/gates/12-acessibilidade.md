# Sprint 12 · `acessibilidade`

| | |
|---|---|
| **Data** | 2026-08-14 |
| **Dono do gate** | `design-review` (Claude Code) |
| **Veredito** | 🟡 **APROVA COM RESSALVA — 1 correção aplicada (B261), 1 🔴 e 5 🟡 abertos com dono designado.** Nenhum critério de CONTRASTE reprova; o 🔴 é gestão de foco (SC 2.4.3) |
| **Escopo** | `apps/admin/app/(admin)/financeiro/custos/` (`page.tsx`, `_components/custo-dialog.tsx`, `_components/editor-de-faixas.tsx`) + a navegação de mês de `_components/painel-financeiro.tsx` |
| **Commit** | `dev` @ `3d1e41c` |
| **Régua** | WCAG 2.1 AA (+ SC 2.5.8 da 2.2) · `packages/ui/src/styles/theme.css` · os padrões que os sprints 5/9 já escreveram neste painel |
| **Ordem** | Este gate rodou ANTES do `conserta-design-ruim` — o contraste é medido aqui e citado lá |
| **Relatórios anteriores** | `9-acessibilidade.md` · `9-conserta-design-ruim-rerun.md` |

---

> ## ⚠️ O QUE NÃO FOI VERIFICADO, E POR QUÊ
>
> **Sem sessão autenticada.** O painel vive atrás de `requireAdminContext()` com
> 2FA TOTP e sem autocadastro. Ficaram FORA: leitor de tela real (NVDA/VoiceOver),
> foco visível renderizado, zoom a 200%/400%, teclado virtual sobre o diálogo, e o
> comportamento do `<input type="month">` em Safari iOS.
>
> **Captura de tela também ficou fora**, pela mesma razão da rodada anterior: o
> painel do navegador não estava sendo exibido, então a página não compõe quadros.
> Foi tentado e falhou; nenhuma afirmação aqui depende de ter visto a tela.
>
> O que substituiu, e sustenta cada achado:
>
> 1. **Sonda no navegador** — o CSS compilado do próprio `apps/admin`
>    (`.next/dev/static/chunks/[root-of-the-server]__032a419._.css`) e as fontes
>    Inter reais do `next/font` do repositório, servidos em `localhost:4479`, com
>    a marcação copiada dos arquivos do commit. Medida em **320 / 360 / 375 / 640
>    px** com `getBoundingClientRect`, `Range` sobre os nós de texto e
>    `getComputedStyle`. **Nenhuma classe precisou ser acrescentada à mão** nesta
>    rodada — todas as do escopo já estavam no bundle (conferido uma a uma).
> 2. **12 sondas em jsdom** que montam os componentes de verdade e interrogam o
>    DOM — `apps/admin/test/custos-gate-a11y.test.tsx`, **12/12 verdes**.
> 3. **Contraste medido** com o `contrast_check.py` da skill sobre as cores lidas
>    do DOM renderizado (`getComputedStyle`), nos dois temas.
>
> **A sonda não é a tela.** Ela reproduz as classes reais sobre o CSS e a fonte
> reais. Quem tiver sessão deve refazer as medidas do B260 e do B269 (no relatório
> de design), que são as que sustentam os dois vereditos mais duros.

---

## 1. Contraste — MEDIDO, e passa inteiro

16 pares reais, nos dois temas, com as cores lidas do DOM renderizado (não dos
tokens no papel). Os `color-mix` do selo foram resolvidos pelo próprio navegador
antes da leitura, porque o par que importa é o que o olho recebe.

### Tema claro (fundo `--surface` = `#ffffff`)

| Par | Razão | Mín. | |
|---|---|---|---|
| valor presente — `text-h3` 20px `text-text` | **17,08:1** | 3,0 | ✅ |
| valor AUSENTE "—" — `text-h3` 20px `text-muted` | **5,63:1** | 3,0 | ✅ |
| frases de ausência / nota / "até N" / ajuda — `text-xs` 12px `text-muted` | **5,63:1** | 4,5 | ✅ |
| rótulos Estimado/Medido/Diferença — `text-overline` 12px `text-muted` | **5,63:1** | 4,5 | ✅ |
| faixa "500 a 1.999" e rótulo de campo — `text-text-2` | **9,35:1** | 4,5 | ✅ |
| preço da faixa e do histórico — `text-small` `text-text` | **17,08:1** | 4,5 | ✅ |
| selo "vigente" — texto × fundo do selo | **7,36:1** | 4,5 | ✅ |
| aviso da env (`Alert` default) — texto × fundo | **15,49:1** | 4,5 | ✅ |
| borda do campo × fundo do diálogo (componente, 1.4.11) | **3,49:1** | 3,0 | ✅ |

### Tema escuro (fundo `--surface` = `#181d19`)

| Par | Razão | Mín. | |
|---|---|---|---|
| valor presente — `text-h3` `text-text` | **13,78:1** | 3,0 | ✅ |
| valor AUSENTE "—" — `text-h3` `text-muted` | **7,52:1** | 3,0 | ✅ |
| frases de ausência / nota / "até N" / ajuda — 12px `text-muted` | **7,52:1** | 4,5 | ✅ |
| rótulos Estimado/Medido/Diferença — `text-overline` `text-muted` | **7,52:1** | 4,5 | ✅ |
| faixa e rótulo de campo — `text-text-2` | **10,04:1** | 4,5 | ✅ |
| preço da faixa e do histórico — `text-text` | **13,78:1** | 4,5 | ✅ |
| selo "vigente" — texto × fundo do selo | **7,18:1** | 4,5 | ✅ |
| aviso da env — texto × fundo | **12,13:1** | 4,5 | ✅ |
| borda do campo × fundo do diálogo | **3,31:1** | 3,0 | ✅ |

**Zero reprovações.** O `text-muted` a 12px — que é o tamanho mais usado da tela
nova (todas as frases de ausência, o "até N" derivado e as duas ajudas) — passa
com folga nos dois temas.

**Fora da 1.4.11, medidos e registrados como decoração:** fundo do selo × card
**1,27** claro / **1,40** escuro · `divide-border` e a borda do bloco de faixa ×
card **1,18** / **1,32** · **fundo do `Alert` da env × card 1,10 / 1,14** — este
último vira achado no relatório de design (**B275**), porque é o aviso que o
próprio código declara obrigatório e é o bloco menos saliente do card.

**Nenhuma cor crua nos arquivos novos.** `grep` por `#hex`/`rgb(`/`hsl(` em
`financeiro/custos/` volta vazio (regra 6 do `AGENTS.md` ✅).

---

## 2. 🔴 B260 — remover a penúltima faixa deixa o foco no `<body>` (SC 2.4.3)

**Onde:** `_components/editor-de-faixas.tsx:146` — a guarda
`porFaixa && linhas.length > 1` que decide se o botão de remover existe.

**A mecânica:** o botão de remover só é renderizado quando há **mais de uma**
faixa. Com duas faixas, acionar qualquer um dos dois botões leva a lista a uma
faixa — e a condição desmonta **os dois botões de uma vez**, inclusive aquele que
acabou de ser acionado e que está com o foco. O navegador não tem para onde
devolver o foco e o joga no `<body>`.

**Provado em jsdom**, com estado de verdade (não com `rerender` forçado):

```
gestão de foco > remover a penúltima faixa deixa o foco órfão no body   ✓
  document.activeElement === document.body
```

**Por que é 🔴, e não 🟡:** é o mesmo critério e a mesma consequência do **B161**,
que este painel classificou como 🔴 no sprint 9 e corrigiu. Quem navega por
teclado num diálogo perde o lugar no formulário; a próxima tabulação recomeça do
topo do documento, e num diálogo com cinco faixas isso são dezenas de Tabs para
voltar. Quem usa leitor de tela ouve silêncio: nada anuncia que a faixa foi
removida (não há região viva na tela).

**Correção proposta** — mover o foco explicitamente antes de o nó sumir, para o
vizinho lógico. O alvo natural é o botão **"Acrescentar faixa"**, que é o único
controle que sempre existe e é o irmão semântico da ação:

```tsx
function remover(i: number) {
  const restantes = linhas.filter((_, j) => j !== i);
  if (restantes.length > 0 && i === 0) restantes[0] = { ...restantes[0]!, minQty: "1" };
  if (restantes.length === 1) requestAnimationFrame(() => acrescentarRef.current?.focus());
  onChange(restantes);
}
```

**Não aplicada:** escolher para ONDE o foco vai é decisão de desenho de interação
(o outro candidato defensável é o campo de preço da faixa que sobrou), e a
correção completa pede junto uma região viva anunciando a remoção — que é o
B264/B265. Vai inteira para o dono.

**Dono designado:** `frontend-developer`.

---

## 3. Correção APLICADA nesta rodada

### 🟡 B261 — o obrigatório era visível e mudo · **corrigido**

**Onde:** `editor-de-faixas.tsx`, os dois campos de toda faixa.

**O quê:** `<Label htmlFor={…} required>` estava nos dois — o `*` desenhado, e
`aria-hidden` como manda o componente. Mas **nenhum dos dois `<Input>` tinha o
atributo `required`**, então nenhum dos dois virava `aria-required`. Quem enxerga
via o asterisco; quem usa leitor de tela não recebia informação nenhuma de que o
campo era obrigatório. **WCAG 3.3.2.**

**Por que é reintrodução, e não descuido novo:** é o **B162** do sprint 9, de
volta e invertido — lá faltava o lado visual, aqui faltava o lado anunciado. O
arquivo irmão `repasse-dialog.tsx:199-203` escreve a regra por extenso:

> `required` NOS DOIS LADOS (WCAG 3.3.2) — gate de acessibilidade […] sem o
> `aria-required`, quem [usa leitor de tela não sabe]

E o campo "Vale a partir de", no **mesmo diálogo**, já tinha os dois lados. A
divergência era interna ao formulário.

**Aplicado:** `required` nos dois `<Input>` do editor, com o docblock apontando
para a regra do irmão. **O formulário é `noValidate`**, então isto não liga bolha
nativa nenhuma, não muda uma linha do que já era recusado no envio e não altera
comportamento observável: acrescenta `aria-required` à árvore de acessibilidade e
nada mais. Verificado em jsdom (`os obrigatórios são anunciados E marcados`).

---

## 4. Achados ABERTOS

### 🟡 B262 — `disabled={isPending}` de volta, em sete controles

**Onde:** `custo-dialog.tsx:192` passa `disabled={isPending}` ao editor;
`editor-de-faixas.tsx:105, 133, 153, 170` o aplica.

Medido em jsdom com `disabled`: **sete controles saem da árvore de
acessibilidade** (2 preços + 2 mínimos + 2 remover + 1 acrescentar), e **zero**
recebem `aria-busy`.

O diretório irmão tem um arquivo inteiro — `_components/pendente.tsx` — cujo
título é *"POR QUE ISTO EXISTE EM VEZ DE `disabled={isPending}`"*, com as duas
razões medidas: o foco cai, e o `disabled:opacity-40` leva a borda do campo a
**1,50:1**, que no tema claro é a única coisa que delimita o campo. `GATILHO_PENDENTE`
está **exportado** de lá justamente para o próximo não copiar — e cinco telas do
painel o usam. Esta é a única que voltou ao padrão antigo.

O caminho de perda de foco é real e não teórico: **Enter dentro do campo de preço
envia o formulário** (submissão implícita), o foco está no `<input>`, o `isPending`
o desabilita e o foco cai no `<body>`.

**Não aplicada, e por um motivo que este gate mesmo levantou:** o `GATILHO_PENDENTE`
age em `[&>span]` e `[&>svg]` — e `<input>` **não tem filho**. Aplicá-lo aqui
devolveria o foco mas deixaria os campos sem sinal visual nenhum de "salvando",
que é exatamente o **B204**, ainda aberto. A correção certa é a regra `aria-busy`
no `Input` de `packages/ui` que o B204 já propôs (atenuar texto e cursor, nunca a
borda), e aí este achado fecha junto. **Mesmo dono, mesma correção.**

**Dono designado:** `design-mobile` / `packages/ui` (junto do B204).

### 🟡 B263 — o erro é global, e com cinco faixas não diz qual preço falta

**Onde:** `custo-dialog.tsx:114-118`.

O `Alert` tem `role="alert"` e recebe o foco via `alertaRef` — as duas metades
boas, e as duas verificadas em jsdom (`o erro é falado e recebe o foco` ✓). O que
falta é a outra metade do padrão que o sprint 9 fechou no **B165**: os dois
diálogos irmãos têm `focarPrimeiroErro` com `ORDEM` visual explícita, `propsErro`
com `aria-invalid` + `aria-describedby` **por campo**, e levam o foco ao campo
culpado. Aqui:

- **nenhum campo fica `aria-invalid`** — verificado em jsdom, `0` ocorrências;
- a mensagem é *"Informe o preço de todas as faixas, no formato brasileiro
  (0,33)"* — com cinco faixas num diálogo que rola **864px** (ver B270), ela não
  diz qual, e o foco no alerta põe a pessoa no topo, longe do campo em branco.

**Correção proposta:** reusar a receita dos irmãos — marcar a faixa culpada, dar
`aria-invalid` ao `<Input>` dela e focar esse campo em vez do alerta.
**Não aplicada: muda comportamento.**

**Dono designado:** `frontend-developer`.

### 🟡 B264 — `key={i}` troca a identidade do botão sob o foco, sem anúncio

**Onde:** `editor-de-faixas.tsx:94` (`<div key={i}>`).

Com índice como chave, remover uma faixa do **meio** faz o React reaproveitar o
mesmo nó de DOM para a faixa seguinte. Provado em jsdom:

```
o mesmo nó continua com o foco    document.activeElement === noMeio   ✓
aria-label antes:  "Remover a faixa que começa em 500"
aria-label depois: "Remover a faixa que começa em 2000"
```

O foco não se perde — mas o botão sob o foco passou a comandar **outra** faixa,
com outro nome acessível, e **nada é anunciado**. O próximo Enter apaga uma linha
diferente da que a pessoa pensava estar apagando, e num controle destrutivo isso
é o pior lugar para uma troca silenciosa.

**Correção proposta:** chave estável por linha (um `id` gerado ao criar a faixa,
não o índice) + uma região viva `polite` anunciando *"faixa removida — restam N"*.
A chave estável também é higiene de React independente de acessibilidade.

**Dono designado:** `frontend-developer`.

### 🟡 B265 — o "até" derivado muda, e quem o causou não percebe

**Onde:** `editor-de-faixas.tsx:115-119`.

**A pergunta do briefing era se isso precisa ser anunciado ou se seria ruído. A
resposta medida é: nenhum dos dois — o problema está em qual campo é descrito.**

Hoje o `<p>` "até 499" é `aria-describedby` do campo **da própria faixa**, e ele
se recalcula a partir da faixa **seguinte**. Verificado em jsdom: mudar a faixa 2
de `500` para `800` muda a descrição da faixa 1 de "até 499" para "até 799" ✓. E
o `<p>` **não** é região viva (`aria-live` e `role` ausentes, conferidos).

Consequência: quem digita "800" no campo da faixa 2 altera a descrição da faixa 1
e **não tem como saber** — e o campo que a pessoa está editando é descrito por
*"daí para cima"* (conferido em jsdom), que não menciona o intervalo que ela
acabou de fechar.

**`aria-live` aqui seria ruído** e este gate não o recomenda: dispararia a cada
tecla digitada, e são até cinco textos vivos no mesmo formulário. A correção
certa é fazer o campo descrever **o próprio efeito**: a descrição da faixa *i*
passa a ser o intervalo fechado dela (*"de 500 a 1.999"*), que é lido no foco e
relido quando a pessoa volta ao campo, sem interromper ninguém.

**Não aplicada: muda o texto e a semântica da ajuda — é desenho de conteúdo.**

**Dono designado:** `frontend-developer` + produto (copy).

### 🔵 B266 — nome acessível pendurado quando o campo está vazio

**Onde:** `editor-de-faixas.tsx:154`.

`aria-label={`Remover a faixa que começa em ${l.minQty}`}` monta o nome com o
valor **cru** do campo. Apagar o "A partir de" deixa o botão chamado
**"Remover a faixa que começa em "** — verificado em jsdom. O momento em que a
pessoa mais precisa saber qual linha está apagando é justamente aquele em que ela
ainda não digitou o número.

Fora esse caso, os nomes são **distintos por faixa** e corretos — a lista de
botões do leitor de tela não repete (verificado com três faixas).

**Correção proposta:** cair para o ordinal quando o valor está vazio —
`começa em ${l.minQty || `— faixa ${i + 1}`}`.

### 🔵 B267 — dois `<h2>` quase homônimos, e as regiões seguem sem nome

A árvore de cabeçalhos de `/custos` está **correta e sem salto**: `h1` "Custos
variáveis" (do `PageHeader`) → `h2` "Consulta com IA em agosto de 2026" (card do
topo) → `h2` por custo → `h3` "Histórico". Duas coisas ficam:

1. **Os dois primeiros `h2` são quase o mesmo nome.** Quem navega por cabeçalhos
   ouve *"Consulta com IA em agosto de 2026"* e depois *"Consulta com IA"* — e os
   dois são coisas diferentes (o confronto estimado × medido, e a configuração da
   regra). Sugestão: o card do topo vira *"Estimado × medido em agosto de 2026"*.
2. **Nenhuma das regiões tem nome** — é o **B170**, ainda aberto, alcançando a
   tela nova. O Início envolve faixas equivalentes em `<section aria-label=…>`.

### 🔵 B268 — `role="alert"` num aviso que já nasce na página

**Onde:** `page.tsx:213` — o `<Alert>` do `vemDaEnv`.

O `Alert` de `packages/ui` traz `role="alert"` embutido (é uma região **assertiva**),
e aqui ele é renderizado no servidor, presente desde o load. Região viva anuncia
MUDANÇA: conteúdo presente na montagem costuma passar em silêncio — é o mesmo
raciocínio do **B169**. E se fosse anunciado, seria assertivo, interrompendo o
leitor por um aviso de transição permanente que não tem urgência nenhuma.

Não é reprovação: o texto está no fluxo do documento e é lido na leitura normal
do card. É ARIA que não faz o que parece fazer.

**Correção proposta:** um `<div>` com a mesma pintura do `Alert` (ou uma variante
`role={undefined}`) para avisos estáticos, reservando o `role="alert"` para o erro
do formulário — que é onde ele funciona e onde já está certo.

---

## 5. O que foi exercido e PASSOU

- **Nome acessível em todos os campos do diálogo** — jsdom. O `type="month"`, o
  preço, o "A partir de" e a nota; e os botões de remover, **distintos entre si**.
- **`aria-describedby` com alvo existente** — varredura de todos os
  `[aria-describedby]` do editor confirmando que cada `id` existe no DOM.
  `describedby` órfão é silêncio, não ajuda. **Zero órfãos.**
- **"Cancelar" no rodapé** ✓ — o padrão do **B156**, mantido. O `DialogFooter` é
  `flex-col-reverse` no celular: os dois botões esticam à largura do diálogo, com
  44px de altura cada.
- **O envio NÃO nasce inerte** ✓ — o **B164** continua fechado: nem `disabled`
  nem `aria-disabled` no "Salvar" ao abrir, e a reentrância é barrada pela guarda
  `if (isPending) return;`, não pelo atributo.
- **`loading={isPending}` no "Salvar"**, nunca `disabled` ✓ — o **B161** continua
  fechado neste diálogo (o defeito voltou nos CAMPOS, não no botão — ver B262).
- **Erro com `role="alert"` + `ref` + `tabIndex={-1}` e foco no envio** ✓ — a
  metade boa do B165.
- **Devolução do foco ao fechar** — `<DialogTrigger>` + `DialogContent` compondo
  o mecanismo do B36/B75 (`use-restore-focus.ts`), com a captura na fase de
  render. Leitura de código: o caminho é do primitivo, não da tela.
- **`Esc` fecha e o foco fica preso no diálogo** — `DialogPrimitive` do Radix.
- **Ícones decorativos com `aria-hidden`** — todos, nos três arquivos novos.
- **Campos com 44px e `text-base`** (16px é o que impede o iOS de dar zoom ao focar).
- **SC 2.5.8 (24px), a norma externa: passa em tudo.** O menor alvo da tela nova
  tem 40×44px. *O piso de 44px do PROJETO é outra conversa e está no relatório de
  design (B272).*
- **`prefers-reduced-motion`** — o corte global do `theme.css` cobre; a tela não
  anima nada por conta própria.
- **Semântica** — `<dl>/<dt>/<dd>` nos três números e nas faixas vigentes, `<ul>/<li>`
  no histórico, `<nav aria-label="Mês do relatório">` nomeado, `<h3>` no Histórico.
- **A navegação de mês com o 4º elemento não quebra em largura nenhuma** — medido,
  e está no relatório de design com os números.

---

## 6. Como reproduzir

```
cd apps/admin && ./node_modules/.bin/vitest run test/custos-gate-a11y.test.tsx
```

**12/12 verdes.** As suítes vizinhas do sprint 12 (`custos-editor`, `custos-fonte`)
passam com a correção aplicada, e a suíte completa do admin está em **884/884**
(`vitest run`), com `tsc --noEmit` e `lint` limpos.

A sonda de navegador está em `…/scratchpad/probe12/` (`index.html`, `app.css`
copiado do bundle do `apps/admin`, `fonts/` do `next/font`), servida por
`serve.js` em `localhost:4479`.

> **Nota de convivência.** O `BUGS.md` registra que a árvore vinha sendo mutada
> por outra corrida durante a auditoria de segurança deste mesmo sprint, e cita
> `editor-de-faixas.tsx` entre os arquivos tocados. Este gate conferiu:
> `git diff 3d1e41c` sobre `financeiro/` devolve **exatamente e somente as duas
> correções deste relatório** (o `required` aqui, o `w-11` no relatório de
> design). Nada mais foi lido nem citado a partir do working tree.
