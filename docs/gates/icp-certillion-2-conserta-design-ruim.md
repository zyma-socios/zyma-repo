# Gate `conserta-design-ruim` — Sprint 2 da `SPEC-ICP-CERTILLION`

> Rodado em **25/08/2026**, modo **full**, com `design-review` como 2ª passada.
> Branch `feat/icp-s2-sessao-do-certificado`.
> **Commit avaliado: `32d05f7`** — o veredito vale contra ELE, não "contra a árvore".
>
> `git status` no **início**: limpo (nenhum arquivo modificado).
> `git status` no **fim**: 4 arquivos modificados por este gate (lista em
> "O que foi corrigido") + 2 arquivos novos de bancada + o relatório do gate de
> segurança, que não é meu.
>
> Escopo: as 4 superfícies do sprint — `signature-panel.tsx` (painel + diálogo),
> `aviso-modo-teste.tsx` (4 contextos), `documents-list.tsx` (badge de teste) e
> os dois avisos de `app/(app)/encontros/page.tsx`.

## Veredito

🟢 **PASSA, com 3 achados CORRIGIDOS e 4 reportados sem correção.**

- 🔴 **1 corrigido** — 37px de rolagem horizontal na página a 375px.
- 🟡 **2 corrigidos** — o badge de teste quebrando dentro da pílula; o
  "Reconectar" com alvo de 32px.
- 🟡 **2 reportados, NÃO corrigidos** — o par de tokens de aviso com 1,11:1
  de separação (é token compartilhado por 4 telas: decisão de `design`, não
  minha) e o `contexto="download"` que é código morto.
- 🔵 **2 reportados** — borda `/40` quase invisível no claro; `aria-modal`
  ausente no `Dialog` de `packages/ui`.
- ⚠️ **1 achado FORA do meu escopo, entregue ao `evaluator`/`qa-tester`**: a
  suíte do `apps/web` é **não determinística** hoje — ver a seção final.

**AC-2.2.5 e AC-2.3.6 ("375px verificado e passada de acessibilidade")**: a
metade de 375px está **provada e medida** por este relatório; a metade de
acessibilidade está em `icp-certillion-2-acessibilidade.md`.

## Como foi medido — e por que não de outro jeito

☠️ *"Trava de geometria lida do FONTE aprova a geometria errada"* — lastro de
três ocorrências no `AGENTS.md`. Por isso **nenhum número deste relatório vem de
refazer conta a partir de classe**. A bancada, na forma que o `AGENTS.md` exige:

1. **dev server do `apps/web` de pé** (porta 3000);
2. **folha de estilo COMPILADA** baixada dele — 109.346 bytes,
   `/_next/static/chunks/[root-of-the-server]__19xvtoa._.css`; ⛔ não o fonte do
   Tailwind;
3. **marcação REAL de produção**, despejada por
   `apps/web/test/icp-s2-bancada.gate.test.tsx` — ⛔ nada montado à mão. O
   arquivo **não tem um único `expect` de pixel**: ele despeja, e a medição
   acontece no navegador;
4. `getBoundingClientRect()` em Chrome real, a **320 e 375px**, com
   `document.documentElement.clientWidth` conferido **antes de cada leitura**;
5. **transições e animações mortas** (`transition:none!important;
   animation:none!important`) antes de qualquer leitura de cor — lastro **B420**,
   em que ler cor durante a transição gerou um 🟡 falso.

⚠️ **Limite da bancada, conferido e NÃO ativo aqui**: *"só existem na folha
compilada as classes que o app JÁ usa"*. As três classes dos meus consertos
(`min-w-0`, `flex-wrap`, `whitespace-nowrap`) já existiam na folha — conferido
por `grep` na folha baixada. Nenhum estilo inline foi necessário.

⚠️ **A cadeia de containers da bancada é a REAL**, não uma caixa solta: `main
px-4` → `mx-auto max-w-[1200px]` → `flex flex-col gap-5` → `grid gap-5
lg:grid-cols-[1fr_20rem]` → `<aside>`. E a classe do `<aside>` é **lida do
fonte** (`review-client.tsx`) pelo compositor da bancada, para a bancada não
poder divergir do código.

⚠️ **Duas armadilhas que MORDERAM durante este gate, e o número errado tinha
cara de certo:**
- **a bancada perdeu o `<meta name="viewport">` numa reconstrução** e o Chrome
  caiu no fallback de **980px** de viewport de layout. Os números daquela rodada
  foram descartados. Desde então **toda leitura confere `clientWidth === 375`
  antes de medir** — e a que aborta está escrita no próprio script.
- **`innerWidth` mente sob emulação móvel** (reportou 412 com viewport de 375).
  A medida boa é `document.documentElement.clientWidth`.

⛔ **O que NÃO foi medido, e por quê**: **screenshot**. O painel do navegador não
compõe frames neste ambiente (`Screenshot timed out … not compositing`). Todo
julgamento visual deste relatório é **geometria e cor medidas**, nunca "olhei e
achei bonito". Nada aqui depende de eu ter visto a tela.

---

## 🔴 Achado 1 — 37px de rolagem horizontal na página inteira a 375px (CORRIGIDO)

**Onde**: `apps/web/components/scribe/review-client.tsx:452` — o `<aside>` da
coluna lateral da tela de revisão, que é onde o `SignaturePanel` mora.

**O que**: com o painel no estado **conectado**, a coluna estourava a viewport e
a **página inteira** ganhava rolagem horizontal no celular.

**Medido a 375px, antes e depois:**

| | antes | depois |
|---|---|---|
| `documentElement.scrollWidth` | **412** | **375** |
| `clientWidth` (viewport) | 375 | 375 |
| rolagem horizontal | **sim, 37px** | **não** |
| trilha do grid | **395,5px** numa caixa de 343px | 343px |
| largura do `<aside>` | 395,5 | 343 |
| título do documento | **não truncava** (283,8px vazando) | trunca, 231,2px |

**A causa, medida e não suposta.** Item de grid nasce com `min-width:auto`, então
o **min-content** dele vira piso da trilha. Medi o min-content de cada bloco do
painel isoladamente:

| bloco | min-content |
|---|---|
| **fileira do documento** (`flex items-center justify-between`) | **361,5px** |
| botão "Reconectar certificado" | 189,8 |
| `<h2>` do painel | 116,8 |
| aviso de modo teste | 108,3 |
| `<dl>` do bloco conectado | 104,5 |
| nota de preservação | 70,4 |

E dentro da fileira: `span` do título **283,8px** + `gap` 8 + botão "Assinar"
69,8 = **361,6px**. O `span` tem `truncate`, que traz `white-space:nowrap` — e o
texto inteiro sobe a árvore como min-content. Com `p-4` do Card (+34) dá os
**395,5px** da trilha.

**Por que o conserto é onde é.** Testei os cinco candidatos na bancada; só um
funciona, e **não é** o que a leitura do código sugere:

| tentativa | scrollWidth | resolveu? |
|---|---|---|
| `min-w-0` na fileira do documento | 412 | não |
| `min-w-0` no bloco de documentos | 412 | não |
| `min-w-0` no `Card` | 412 | não |
| `overflow-hidden` no bloco | 412 | não |
| **`min-w-0` no `<aside>`** (item do grid) | **375** | **sim** |

O `min-w-0` do próprio `span` não resolve: quem precisa poder encolher é o
**item do grid**.

**⚠️ Este defeito é PRÉ-EXISTENTE, e a prova está no `git diff`.** A fileira do
documento (`documents.map`) **não aparece** em `git diff dev...HEAD --
signature-panel.tsx` — é byte-idêntica a `dev`, e o `revisao/page.tsx` mudou
só duas linhas de props. O sprint 2 **não introduziu** o estouro. Corrigi assim
mesmo porque **`AC-2.2.5` exige "375px verificado" para este painel**, e um
painel que empurra a página 37px de lado não passa nesse critério, seja de quem
for a autoria.

**Risco do conserto: medido como nulo em desktop.** A ≥1024px a trilha é fixa
(`20rem`), e medi com e sem a classe: **320px de largura e sem estouro nos dois
casos**, números idênticos. A classe só age no celular.

## 🟡 Achado 2 — o badge "Teste — sem validade" quebrava DENTRO da pílula (CORRIGIDO)

**Onde**: `documents-list.tsx:318` (a fileira) + `aviso-modo-teste.tsx:34` (o
badge). **Código NOVO deste sprint.**

**O que**: a fileira dispõe de **309px** a 375px e os três badges somavam
**309,1px** — o terceiro era espremido e quebrava **dentro** da pílula. Uma
pílula de 2–3 linhas ao lado de duas de 20px.

**Medido a 375px, antes:**

| rótulo do kind | altura do badge | linhas | altura do grupo | altura da fileira |
|---|---|---|---|---|
| Receita | 38px | **2** | 38 | 160 |
| Atestado | 38px | **2** | 38 | 160 |
| **Pedido de exame** | **54px** | **3** | 54 | 176 |

**Depois** (`flex-wrap` no grupo + `whitespace-nowrap` no badge):

| rótulo do kind | altura do badge | linhas | altura do grupo | altura da fileira |
|---|---|---|---|---|
| Receita | **22px** | **1** | 50 | **172** |
| Atestado | **22px** | **1** | 50 | **172** |
| Pedido de exame | **22px** | **1** | 50 | **172** |

O ganho real não é a altura: é que a fileira **para de depender do rótulo do
kind**. Antes ela oscilava entre 160 e 176px conforme o tipo do documento; agora
é 172px sempre, com a pílula inteira em uma linha.

⚠️ Os dois lados são necessários: só `whitespace-nowrap` faria o badge **vazar**
(309,1px de conteúdo em 309px, e 340,2px no caso "Pedido de exame"); só
`flex-wrap` deixaria a pílula quebrada por dentro em algumas larguras.

**Confirmado também a 320px**: 1 linha, 22px, fileira de 188px nos dois kinds.

## 🟡 Achado 3 — "Reconectar certificado" com alvo de 32px (CORRIGIDO)

**Onde**: `signature-panel.tsx` — botão novo da feature 2.3.

**Medido**: `size="sm"` → **32px** de altura. O botão **"Conectar certificado
digital"**, que é *a mesma ação no outro estado do painel*, tem **40px**. A mesma
ação mudava de alvo conforme o estado.

**Corrigido** para `size="md"` → **40px medidos**, igual ao par dele.

⚠️ **40px ainda está abaixo do piso de 44px** do `docs/design-system-app.md`
§4.1 regra 4. **Não subi para 44** e a razão é medida: o painel **inteiro** está
em 40px (`Assinar prontuário` 40px) e em 32px (`Assinar` por documento, 32px) —
tudo pré-existente. Subir só este botão o deixaria **mais alto que o botão
primário** da mesma seção. Isso é dívida de painel, não deste sprint → vai para
"Reportado sem correção".

---

## Reportado, NÃO corrigido

### 🟡 R1 — o aviso mais consequencial da tela tem 1,11:1 de separação do cartão

**Onde**: token `--surface-warning`, consumido por `AvisoModoTeste` nos 3
contextos vivos.

**Medido** (canvas pixel readback, tema claro):

| par | razão |
|---|---|
| fundo do aviso (`rgb(248,243,231)`) × cartão branco | **1,11:1** |
| borda `border-warning/40` × cartão | **1,54:1** |
| borda × o próprio fundo do aviso | 1,39:1 |

No escuro: 1,22:1 e 2,66:1.

Isto **não é reprovação de AA** — a informação é carregada pelo texto (15,43:1)
e pelo ícone (5,34:1), e a WCAG 1.4.11 não exige contraste de um contêiner
decorativo. Mas a caixa que diz *"esta assinatura não tem validade jurídica"* lê
como um retângulo levemente creme, não como um alerta.

**Por que NÃO corrigi**: `--surface-warning` e `border-warning/40` são o padrão
de aviso **já em uso em `appointment-dialog`, `management-panel` e
`imported-record-review`**. Mexer no token muda 4 telas — é direção de design,
não polish. **Dono: `design`.**

### 🟡 R2 — `contexto="download"` é código morto

**Onde**: `aviso-modo-teste.tsx:41-54`.

O docblock do componente afirma que **três** superfícies o usam. O `grep` diz
outra coisa: `contexto` é chamado com `"painel"`, `"dialogo"` e `"linha"`. A
superfície de download usa um **`toast.warning`** em `documents-list.tsx:137`, e
a variante `"download"` **nunca é renderizada**.

Não é bug de tela — as três superfícies avisam. É um docblock que vai enganar a
próxima sessão sobre onde mexer. **Dono: `frontend-developer`** (decidir entre
apagar a variante ou usá-la no lugar do toast; a segunda muda comportamento e por
isso não é minha).

### 🟡 R3 — o piso de 44px do DS não vale no painel de assinatura (pré-existente)

**Medido a 375px**, alvos abaixo de 44px na altura:

| controle | altura | onde |
|---|---|---|
| `Assinar prontuário` | 40px | painel (pré-existente) |
| `Assinar` (por documento) | **32px** | painel (pré-existente) |
| `Ver consulta` / `Baixar` | **32px** | lista de documentos (pré-existente) |
| botão do `InfoHint` | **16×16px** | lista de documentos (pré-existente) |

O `InfoHint` de **16×16** é o mais grave e é o mais antigo. O DS tem
`.toque-44` exatamente para isto (amplia o alvo por pseudo-elemento sem mudar o
desenho) e ele **não está aplicado** ali.

**Não corrigi**: nada disso é do sprint 2, e o conserto certo é uma passada de
alvo de toque no painel e na lista inteiros — escopo próprio. **Dono:
`design-mobile`.**

✅ **O que o sprint 2 acrescentou está todo em conformidade**: os dois selects
novos medem **293×44** a 375px e **238×44** a 320px; os botões do rodapé do
diálogo, **293×44**; o "Fechar" do diálogo, **44×44**.

### 🔵 R4 — `aria-modal` ausente no `Dialog` de `packages/ui`

Medido no diálogo real: `role="dialog"`, `aria-labelledby` e `aria-describedby`
resolvem corretamente, mas **`aria-modal` é `null`**. O efeito prático está
coberto porque o Radix marca o fundo com `aria-hidden="true"` (medido). É
`packages/ui`, afeta todo diálogo do app, e não é deste sprint. Detalhe completo
no relatório de acessibilidade.

---

## O que foi CORRIGIDO — arquivo por arquivo

| arquivo | mudança | natureza |
|---|---|---|
| `components/scribe/review-client.tsx` | `<aside>` ganha `min-w-0` | 1 classe, layout puro |
| `components/documents/documents-list.tsx` | grupo de badges ganha `flex-wrap` | 1 classe, layout puro |
| `components/assinatura/aviso-modo-teste.tsx` | badge `"linha"` ganha `whitespace-nowrap` | 1 classe, layout puro |
| `components/scribe/signature-panel.tsx` | "Reconectar" `size="sm"` → `"md"` | 1 prop, tamanho |

Mais os `aria-describedby`/`aria-required` do gate de acessibilidade, no mesmo
`signature-panel.tsx` (detalhados no outro relatório).

**Zero mudança de comportamento**: nenhuma linha de lógica de assinatura, de
estado, de ação de servidor ou de fluxo foi tocada. Todos os comentários novos no
código citam o **número medido**, nunca "ajustado para caber".

**Verificação depois dos consertos** (nesta ordem, com a medição por ÚLTIMO —
lastro: *"número escrito antes da última medição"*):

- `tsc --noEmit` no `apps/web` → **exit 0**
- `eslint --max-warnings 0` nos 5 arquivos tocados → **exit 0**
- bancada redespejada, folha recompilada rebaixada, medição refeita a 375 e 320px

## Estado final medido — 375px e 320px

| medida | 375px | 320px |
|---|---|---|
| rolagem horizontal | **não** | **não** |
| `scrollWidth` × viewport | 375 × 375 | 320 × 320 |
| `<aside>` | 343px | 288px |
| diálogo | 343px | 288px |
| select de provedor | **293×44** | **238×44** |
| select de duração | **293×44** | **238×44** |
| selects em duas colunas? | **não** — empilhados, 121,9px de distância vertical | **não** |
| `<dl>`: folga `dt`↔`dd` | 171,8 / 204,2 / **172,3** | 116,8 / 149,2 / **117,3** |
| `<dl>`: linhas por par | 1 / 1 / **1** | 1 / 1 / **1** |
| "Do seu provedor" colide? | **não** | **não** |
| badge de teste | 1 linha, 22px | 1 linha, 22px |
| fileira de documento | 172px (constante) | 188px (constante) |

**A pergunta específica do `<dl>` com `justify-between` e "Do seu provedor"**:
medida nas duas larguras, em todos os três pares. **Nenhum quebra em duas linhas
e nenhum colide** — a folga mais apertada é **117,3px**, no par "Franquia / Do
seu provedor" a 320px.

## Contraste — medido, com conversão de espaço de cor

⚠️ **`border-warning/40` computa para `oklab(0.652072 0.0194076 0.130779 / 0.4)`**
— exatamente a armadilha do 🟡 falso. E o `canvas.fillStyle` **devolve `oklab`
sem converter**, então o truque usual de conversão também falha. A medição usa
**leitura de pixel**: pinta a cor sobre um fundo conhecido e lê os bytes sRGB de
volta. Nenhuma matemática de espaço de cor escrita à mão.

**Texto e ícone — os dois temas, todos passam:**

| alvo | claro | escuro | piso |
|---|---|---|---|
| aviso de teste — texto | **15,43** | **11,26** | 4,5 |
| aviso de teste — ícone | **5,34** | **8,14** | 3 |
| badge "Teste — sem validade" — texto | 15,43 | 11,26 | 4,5 |
| aviso de propriedade (D58) | **5,63** | **7,52** | 4,5 |
| nota de preservação | 5,63 | 7,52 | 4,5 |
| `<dl>` — `dt` | **9,35** | **10,04** | 4,5 |
| `<dl>` — `dd` | **17,08** | **13,78** | 4,5 |
| erro do callback — texto | **15,49** | **12,13** | 4,5 |
| erro do callback — ícone | **5,86** | **8,86** | 3 |
| sucesso do callback — texto | 15,49 | 12,13 | 4,5 |
| sucesso do callback — ícone | **6,12** | **9,08** | 3 |

**Nenhuma reprovação de contraste de texto ou de ícone, em nenhum dos dois
temas.** As bordas `/40` estão em R1/R4.

⚠️ Confirmei `getAnimations().length === 0` no documento **antes** de ler cor —
sem isso a leitura pós-troca de tema mede a interpolação (B420).

## Tokens do design system

✅ Nenhum hardcode de cor, espaçamento ou fonte nas 4 superfícies. Tudo sai de
`bg-surface-warning`, `text-warning-strong`, `border-warning/40`, `text-text`,
`text-text-2`, `text-muted`, `border-danger/40`, `border-primary/40`.

🔵 **Uma observação de token, e ela é do repositório inteiro, não do sprint**: as
superfícies novas usam `text-xs` (a escala **padrão do Tailwind**) onde o tema
tem `--text-caption` (`text-caption`), criado no **B158** justamente porque
*"quem precisava de uma linha de apoio de 12px … escrevia `text-xs`: a escala
PADRÃO do Tailwind, exatamente o que o docblock manda não fazer"*. Medi: os dois
resolvem para **12px**, então **não há diferença visual hoje** e nada reprova.
Não troquei — `text-xs` é o que o painel e a lista já usavam antes deste sprint
(pré-existente), e trocar só as linhas novas deixaria o arquivo com dois tokens
para o mesmo tamanho, que é pior que um errado consistente. **Dono: quem fizer a
varredura do B158.**

## ⚠️ Achado FORA do escopo deste gate — para o `evaluator` e o `qa-tester`

**A suíte do `apps/web` é não determinística hoje, e isso afeta a leitura de
verde/vermelho do sprint.**

Medido em quatro execuções da suíte completa:

| execução | falhas | tempo das falhas |
|---|---|---|
| 1ª (com a bancada) | `AC-1.3.4`, `AC-2.1.2`, bancada | 5012 / 5123 / 5415 ms |
| 2ª (sem a bancada) | `AC-1.3.4`, `AC-2.1.2` | 5035 / 5038 ms |
| 3ª (**base limpa, `git stash`**) | `AC-1.3.4`, `AC-2.1.2` | 5012 / 5197 ms |
| 4ª (com os consertos) | `enforceSubscriptionGate` ×2, `consumeAiConsult` | 6248 / 974 / 6272 ms |

Três fatos, medidos:

1. **Todas as falhas são timeout**, nenhuma é asserção.
2. **O conjunto que falha MUDA entre execuções** — a 4ª rodada reprovou arquivos
   completamente diferentes.
3. **Em isolamento tudo passa.** `AC-2.1.2` sozinho leva **2967 ms** — **59% do
   orçamento de 5 s** para um único caso. Qualquer concorrência o estoura.

⚠️ **Não é causado por este gate.** Provei rodando a suíte na **base limpa**
(`git stash` das minhas 4 edições): as mesmas duas falhas, com os mesmos tempos.
É pré-existente no commit `32d05f7`.

⚠️ **A consequência é a que importa**: enquanto isso estiver de pé, *"a suíte do
`apps/web` passou"* **não é evidência confiável** para fechar o sprint — e o
padrão *"rodei de novo e passou"* vai fazer alguém arquivar isto como flake.
O `AGENTS.md` já avisa: *"suíte que alterna de contagem não é flake até prova;
estabeleça determinismo antes de medir"*. Aqui a prova foi feita e o mecanismo
está nomeado: **casos caros demais para o timeout padrão de 5 s**.

**Dono: `qa-tester`** (subir o `testTimeout` desses casos ou baratear o que os
faz custar 3 s). **Não abri ID no `BUGS.md`**: o precedente do `AGENTS.md` é que
achado que nasce e morre dentro do sprint fica no relatório do gate — mas este
**sobreviveu** a três rodadas e é pré-existente, então se o `evaluator` decidir
que merece ID, a evidência está aqui.

## O que NÃO deu para medir, e por quê

| não medido | por quê | como fechar |
|---|---|---|
| **Screenshot / julgamento visual** | o painel do navegador não compõe frames neste ambiente (`not compositing`) | conferência a olho por um humano, ou rodar o gate onde haja compositor |
| **Teclado nativo (`Tab`, `Esc` de verdade)** | **nenhum evento de tecla nativo chega à página** — testado com `Tab` e `Escape` e o `activeElement` não mudou | detalhado no relatório de acessibilidade |
| **A página `/encontros` renderizada de verdade** | é server component com acesso a banco; não monta em jsdom e a rota autenticada não renderiza aqui (`loading.tsx`) | a marcação dos dois avisos foi **copiada do fonte** e a bancada **exige por `expect` que cada `className` exista literalmente em `page.tsx`** — cópia que divergir reprova o teste |
| **Tema escuro em geometria** | medi o escuro só em **cor**; as larguras foram medidas no claro | os tokens de tema não alteram caixa — mas isto é raciocínio, não medição, e está escrito como tal |

---

**Arquivos de bancada** (não são produto):
`apps/web/test/icp-s2-bancada.gate.test.tsx` (despejo) e
`docs/gates/icp-s2-bancada.json` (a marcação despejada, para remedir sem refazer
tudo).

---

# Delta `32d05f7..ea45416` — 2ª passada, 26/08/2026

> **Commit avaliado e APROVADO: `ea45416`** (`feat/icp-s2-sessao-do-certificado`).
> Rodado em **26/08/2026**, modo **full**, pelo `design-review`.
> Motivo: o `evaluator` devolveu o sprint porque o veredito acima vale contra
> `32d05f7`, e desde ele vieram **9 commits** com **369 inserções em 10 arquivos**
> de UI — incluindo um componente que **não existia** quando aquele gate rodou.
>
> ⚠️ **Medido numa `git worktree` separada** (`C:/Users/fabio/dev/medicine-audit-s2`,
> detached em `ea45416`) para não colidir com a medição simultânea do
> `security-auditor` — foi essa colisão que estragou a 1ª rodada. A árvore
> principal ficou **intocada** durante todo o gate.

## Veredito do delta

🟢 **PASSA**, com **1 🔴 CORRIGIDO** e **2 🔵 reportados**.

- 🔴 **1 corrigido** — na página do PACIENTE, a pílula "Sem validade" espremia o
  título do documento a ponto de **dois documentos diferentes ficarem
  indistinguíveis**.
- 🔵 **2 reportados** — `target="_blank"` sem aviso (pré-existente); o piso de
  44px do DS §4.1 segue em 40px no painel (dívida já reportada na 1ª passada).
- ✅ **Zero transbordo horizontal** em 375px e 320px, nos **13 casos** medidos.
- ✅ **Zero hardcode** de cor/espaçamento/fonte no delta inteiro.

## Como foi medido (a bancada, refeita do zero)

O `apps/web/test/icp-s2-bancada.gate.test.tsx` da 1ª passada **não existe mais na
árvore** — foi apagado no fim daquele gate. A bancada foi **refeita** com a mesma
disciplina, e apagada de novo ao fim deste:

1. `pnpm install` + `prisma generate` na worktree em `ea45416`;
2. **dev server do `apps/web` de pé** na worktree (porta **3010**, para não
   colidir com a 3000 da árvore principal);
3. **folha de estilo COMPILADA** baixada dele — **109.473 bytes**,
   `/_next/static/chunks/[root-of-the-server]__19xvtoa._.css`; ⛔ não o fonte;
4. **marcação REAL de produção** despejada por um arquivo de bancada que **não
   tem um único `expect` de pixel** — ele só despeja; a medição é no navegador;
5. `getBoundingClientRect()` em **Chrome real**, a **375px e 320px** (e 1280px
   para conferir regressão de desktop), com `document.documentElement.clientWidth`
   conferido **antes de cada leitura**;
6. **transições e animações mortas** antes de qualquer leitura de cor (lastro B420);
7. **contraste resolvido por canvas**, não por parser de string — ver abaixo.

### ☠️ A armadilha que quase produziu um veredito falso — e como ela apareceu

*"Só existem na folha compilada as classes que o app JÁ usa."* A 1ª passada
nomeou esse limite e **não foi atingida por ele**. Esta foi.

Ao aplicar o conserto, medi a correção e ela **não funcionou**: o título continuou
com 99px. A causa não era o conserto — era a bancada. `basis-40`, `gap-x-2.5` e
`gap-y-1.5` **não existiam** na folha compilada, porque nenhum componente do app
as usava ainda. Eu estava medindo um elemento **parcialmente sem estilo**.

O conserto só pôde ser avaliado depois de **rebaixar a folha do dev server** (que
recompilou ao ver o fonte editado): 109.346 → **109.473 bytes**, com as três
classes presentes. ⚠️ **Registrado como procedimento**: depois de editar classe
nova, a folha compilada tem de ser **rebaixada** antes de remedir — senão o gate
reprova o próprio conserto.

E uma segunda: a primeira remedição leu **HTML em cache** do servidor estático.
A conferência que salvou (`aFlexWrap === 'wrap'`, lida do `getComputedStyle`
ANTES de medir) é hoje parte do roteiro.

## 🔴 Achado 1 — a pílula do paciente tornava dois documentos indistinguíveis · CORRIGIDO

**Onde**: `apps/web/components/scribe/share-access.tsx:108-133` — a lista de
documentos de `/p/[token]`, **a página do paciente**.

**O que estava errado.** A pílula "Sem validade" entrou com `shrink-0` numa
fileira `flex` **sem `flex-wrap`**, ao lado de um título `flex-1 min-w-0
truncate`. Como a pílula não encolhe, quem encolhe é o título. Medido:

| | título sem pílula | título com pílula | custo |
|---|---|---|---|
| 375px | 215px | **99px** | −116px |
| 320px | 215px | **44px** | −171px |

A 320px, 44px comportam **4 dos 62 caracteres**: `"Pedi…"`.

**Por que é 🔴 e não 🟡 — a prova da colisão.** Não parei no "ficou apertado".
Montei o caso real (um paciente recebe mais de um pedido de exame) e medi:

```
375px  "Pedido de exame — hemograma completo com contagem de plaquetas" → "Pedido de ex…"
375px  "Pedido de exame — ressonância de joelho direito"               → "Pedido de ex…"
       INDISTINGUIVEIS: true          (a 320px, ambos viram "Pedi…")
```

Duas receitas/pedidos diferentes renderizam **exatamente o mesmo texto**. O
paciente escolhe qual PDF baixar sem ter como saber qual é qual. Isso é **quebra
de uso**, na superfície de quem tem menos condição de se defender do erro.

**A assimetria que denuncia o achado**: `documents-list.tsx` — a lista do MÉDICO
— **já tinha recebido exatamente este conserto** na 1ª passada deste sprint
(`flex-wrap` + `basis-56`, com comentário citando a medição). A lista do
**paciente** não herdou o padrão. O mesmo defeito ficou de pé justamente onde
importa mais.

**Correção aplicada** (layout puro; nenhuma mudança de comportamento):

```diff
- className="flex items-center gap-2.5 rounded-md border ..."
+ className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 rounded-md border ..."
- <span className="min-w-0 flex-1 truncate">{d.title}</span>
+ <span className="min-w-0 flex-1 basis-40 truncate">{d.title}</span>
```

⚠️ **`basis-40` é a peça que trabalha**, e isso foi medido, não deduzido:
`flex-1` sozinho é `flex: 1 1 0%`. Com base 0 a linha sempre "cabe", o wrap
nunca dispara e o título é espremido em vez de a pílula descer. Com
`flex-basis: 160px` a pílula não cabe e desce inteira.

**Resultado medido depois do conserto:**

| | antes | depois |
|---|---|---|
| título a 375px | 99px | **241px** |
| título a 320px | 44px | **186px** |
| os dois "Pedido de exame" | `INDISTINGUIVEIS: true` | **`false`** |
| altura da fileira (mobile, com pílula) | 44px | 70px |
| **desktop (`max-w-lg` = 512px)** | 44px, pílula inline | **44px, pílula inline — inalterado** |
| transbordo horizontal 375/320px | 0 | **0** |

O conserto age **só onde estava quebrado**: no desktop a fileira é byte a byte a
mesma.

## 🔵 Achado 2 — `target="_blank"` sem aviso na lista do paciente

**Onde**: `share-access.tsx:108` (`target="_blank" rel="noopener noreferrer"`).

Os três links abrem em nova aba sem que nada — texto visível ou nome acessível —
anuncie isso. Medido: `avisaQueAbreNovaAba: false` nos três.

**Pré-existente** (o `target` já estava em `32d05f7`), e entrou no escopo porque
o delta trouxe esta lista. É advisory (G201), não falha de AA — por isso 🔵.
**Não corrigi**: acrescentar "(abre em nova aba)" é texto de interface e cabe ao
`copywriting-persuasivo`, não a mim. **Dono: `frontend-developer` + copy.**

## 🔵 Achado 3 — o piso de 44px do DS §4.1 continua em 40px

Remedido neste delta, sem mudança: "Reconectar certificado" e "Assinar
prontuário" a **40px**, os "Assinar" por documento a **32px**. O delta subiu o
"Reconectar" de 32 → 40 (o conserto da 1ª passada, confirmado aqui), mas o piso
do DS é 44. **Dívida pré-existente do painel inteiro, já reportada na 1ª
passada** — repetida aqui só para não sumir. **Dono: `design`** (é decisão de
escala do painel, não polish de um botão).

## O que foi medido e passou — a lista explícita

**Geometria a 375px e 320px — 13 casos, transbordo máximo `0px` em todos:**
o aviso de retorno do PSC nos **9 estados** (sucesso + os 8 motivos), o painel
conectado em 2 variantes, a lista do paciente e o aviso do `ShareDialog`.

**O painel conectado (features 2.2 + 2.3), a 375px** — o `dl` tem 309px e todas
as três linhas cabem em **uma linha cada**, sem transbordo:

| linha | valor medido | largura do `dd` |
|---|---|---|
| Certificado | `VIDaaS (Valid)` | 77px |
| Certificado | `Certificado no seu computador` (**o rótulo mais longo do mapa**) | 169px (dt 57 + dd 169 = 226 de 309) |
| Conectado até | `14:42` (hoje) | 28px |
| Conectado até | `27/08 às 08:00` (**a variante com data, nova no delta**) | 79px |
| Franquia (**nova no delta**) | `Do seu provedor` | 91px |

⚠️ Testei `provider="LOCAL"` primeiro e ele caiu no fallback (`"LOCAL"`), que
**não** é o pior caso. O rótulo mais longo real é `CERTILLION_SIGNER` →
`"Certificado no seu computador"`, e foi com ele que a linha foi medida.

**Contraste — os dois temas, e a armadilha do `color-mix`.** Lastro:
*"converta `oklab()`/`color(srgb)` antes de calcular contraste, senão saem 🟡
falsos"*. `--surface-warning` é `color-mix(in srgb, ...)`. Em vez de parsear
string, **pintei cada cor num canvas 1×1 e li os bytes sRGB de volta** —
resolve qualquer formato pelo próprio motor do navegador — e compus o alpha
subindo a árvore. `color-mix` resolveu para `rgb(248,243,231)`, e **tudo passa**:

| superfície | claro | escuro | piso |
|---|---|---|---|
| aviso PSC erro — texto | 15,49:1 | 12,13:1 | 4,5 |
| aviso PSC erro — ícone | 5,86:1 | 8,86:1 | 3 |
| aviso PSC sucesso — texto | 15,49:1 | 12,13:1 | 4,5 |
| pílula do paciente — texto | 15,43:1 | 11,26:1 | 4,5 |
| pílula do paciente — ícone | 5,34:1 | 8,14:1 | 3 |
| aviso do `ShareDialog` — texto | 15,43:1 | 11,26:1 | 4,5 |
| painel — `dt`/`dd` da Franquia | 10,04 / 13,78:1 | — | 4,5 |

**Fidelidade ao design system**: **zero hardcode** de cor, espaçamento ou fonte
no delta. Todo `px` que aparece no diff está **dentro de comentário** — são as
medições da 1ª passada, documentadas. Tokens usados: `surface-warning`,
`warning-strong`, `warning/40`, `danger/40`, `primary/40`, `surface-2`, `text`,
`text-2`, `muted` — todos existentes em `packages/ui/src/styles/theme.css`.

## Limites — o que este gate NÃO provou

- ⛔ **Screenshot não foi possível**: o painel do navegador não estava sendo
  exibido ("not compositing frames"), então **não há prova visual** neste
  relatório. Tudo aqui é `getBoundingClientRect()` e `getComputedStyle()` — que é
  prova mais forte que olho, mas **não substitui** alguém olhando a tela.
- ⛔ **`prefers-reduced-motion` não foi exercitado** neste delta (o `Reveal`
  envolve o aviso novo em `/encontros`). A bancada mata as animações para poder
  ler cor, o que é o oposto de testá-las. **Fica pendente.**
- ⛔ O tema escuro foi medido **injetando `.dark`** na bancada, não pelo seletor
  real do app.
