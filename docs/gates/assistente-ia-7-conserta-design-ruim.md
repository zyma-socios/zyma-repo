# Gate `conserta-design-ruim` — Sprint 7 da `SPEC-ASSISTENTE-IA`

> Rodado em 23/08/2026. Escopo: as três telas que o sprint mexeu — a faixa de
> ações do `/financeiro`, a `/financeiro/ia` (nova) e a coluna da lista de
> clientes. ⛔ Prefixo `assistente-ia-7-` obrigatório.

## Veredito

🟢 **PASSA** — **1 achado 🟡 CORRIGIDO** (o esqueleto, com 982px de salto), mais
**1 achado 🟡 PRÉ-EXISTENTE reportado e NÃO corrigido**, com a razão escrita.

## Como foi medido — e por que não de outro jeito

Bancada, na forma que o `AGENTS.md` exige e pelas razões que ele registra:

1. dev server do `apps/admin` de pé (porta 3002);
2. folha de estilo **COMPILADA** baixada dele (73 KB), não o fonte do Tailwind;
3. marcação **REAL** dos componentes de produção, despejada por
   `test/ia-bancada.gate.test.tsx` — ⛔ nada montado à mão;
4. `getBoundingClientRect()` no navegador, a **320, 360, 375, 414, 640, 1024 e
   1280px**.

☠️ **Trava de geometria lida do fonte aprova a geometria errada** — lastro de
TRÊS ocorrências no "Não repetir", incluindo o `AC-6.1.5` do sprint 6, que
reprovou em dois lugares com o teste verde. Por isso o arquivo de bancada **não
tem um único `expect` de pixel**: ele despeja, e a medição acontece aqui.

⚠️ **E a folha foi rebaixada DEPOIS de mudar as classes.** As alturas novas
(`h-[134px]` etc.) não existiam na folha da primeira rodada — medir com a folha
velha teria dado o número errado com cara de certo. É o limite da bancada que o
`AGENTS.md` declara: *"só existem na folha compilada as classes que o app JÁ
USA"*.

## Achado 1 🟡 — o esqueleto errava a altura em 982px (CORRIGIDO)

A `/financeiro/ia` é `force-dynamic` e o seletor de período recarrega tudo: o
esqueleto aparece a **cada troca de mês**, que é o gesto principal da tela.

**Medido a 375px, antes:**

| bloco | real | esqueleto | diferença |
|---|---|---|---|
| cabeçalho + seletor | 133,5 | 80 | **−53,5** |
| aviso do Deepgram | 117,0 | 80 | **−37,0** |
| grade de KPIs | 616,4 | 272 | **−344,4** |
| quebra por tipo | 409,2 | 256 | **−153,2** |
| quebra por modelo | 409,2 | 256 | **−153,2** |
| tabela de preços | 529,2 | 288 | **−241,2** |
| **total** | **2214,5** | **1232** | **−982,5** |

**Depois, remedido com a folha recompilada:**

| bloco | real | esqueleto | diferença |
|---|---|---|---|
| cabeçalho | 133,5 | 134 | +0,5 |
| aviso | 117,0 | 117 | 0 |
| KPIs | 616,4 | 617 | +0,6 |
| quebra ×2 | 409,2 | 409 | −0,2 |
| preços | 529,2 | 529 | −0,2 |
| **total** | **2214,5** | **2215** | **+0,5** |

⚠️ **Calibrado para 375px**, e a escolha está escrita no arquivo: é onde o salto
é maior em absoluto. A 640px os blocos são mais baixos que o esqueleto (encolhe
em vez de saltar) — a tabela dos dois conjuntos está no docblock do
`loading.tsx`, para ninguém remedir do zero.

⚠️ **A grade de KPIs mantém as classes da `KpiGrid` de produção**, e isso não é
cosmético: é o que faz o esqueleto reflowar nos mesmos pontos (1 → 2 → 3
colunas). Um bloco sólido acertaria 375px e erraria todo o resto.

## A faixa de ações do `/financeiro` — 🟢 COUBE, e agora tem número

O comentário do próprio componente avisa que aquela faixa *"já bateu no limite de
largura uma vez"* e que *"um quarto controle a reabriria"*. O sprint acrescentou
um **segundo** botão ali. Medido:

| largura | altura da fileira | folga após a navegação de mês | alvo 1 | alvo 2 | sobrepõe? |
|---|---|---|---|---|---|
| 320px | 44px | 8,0px | 44×44 | 44×44 | não |
| 360px | 44px | 28,2px | 44×44 | 44×44 | não |
| **375px** | **44px** | **43,2px** | **44×44** | **44×44** | **não** |
| 414px | 44px | 82,2px | 44×44 | 44×44 | não |
| **640px** | **44px** | **12,0px** | 121,3×36 | 148,6×36 | **não** |

- **uma linha só** em todas as larguras — nada quebrou;
- os dois alvos com **44px nos dois eixos** no celular (piso de toque do projeto,
  B153) — e `w-11` explícito, não só `h-11`, porque alvo só de ícone é onde isso
  vale;
- **640px é o caso mais apertado**, com 12px de folga: é onde os rótulos
  aparecem (`sm:inline`) e as duas caixas passam de 44 para 121,3 e 148,6px;
- ⚠️ **medido também no PIOR PAR DE MESES** (janeiro: "dezembro de 2025" ×
  "fevereiro de 2026", os nomes mais longos do português): **exatamente os mesmos
  12,0px**. A navegação de mês tem largura estável (330,1px nos dois casos).

⛔ **Um TERCEIRO controle não cabe**: 44 + 4 de gap = 48px contra 43,2px de folga
a 375px. Está escrito no código, agora com o número.

## Achado 2 🟡 — o B271 está VIVO na navegação de mês (NÃO corrigido)

Medido, não deduzido:

```
textContent  : "julho de 2026"        ← o formatador está certo
innerText    : "Julho De 2026"        ← o que a pessoa LÊ
textTransform: "capitalize"
classes      : "hidden whitespace-nowrap capitalize sm:inline"
```

`text-transform: capitalize` maiusculiza **toda palavra**, e português tem
preposição no meio do nome do mês. É literalmente o B271, num terceiro lugar:
três ocorrências na mesma fileira (mês anterior, atual e seguinte).

**Pré-existente** — a navegação de mês é do sprint 9/13 e este diff não a tocou.

⛔ **NÃO corrigido, e a razão é histórico, não preguiça.** O `formato.ts` dos
custos documenta **duas voltas erradas** nesta mesma pergunta: o primeiro
conserto trocou dois `"Julho De 2026"` por oito `"desde Outubro de 2026"`
(B309), e ainda travou o errado num teste. A régua que fechou os dois é
*"maiúscula é decisão de FRASE, não de dado"* — e decidir a frase de um link de
navegação é decisão do dono, não de quem passou por aqui medindo outra coisa.
**Vai como bug com a medição junto.**

## A coluna `IA (mês)` — 🟢 `AC-7.3.4` MEDIDO nos dois lados

A metade estrutural (a opção no `SortSelect`) está na suíte. Esta é a metade de
LARGURA, e ela não se prova lendo classe:

| largura | `xl` ativo | coluna IA | largura da tabela | container | rolagem horizontal |
|---|---|---|---|---|---|
| **1024px** | não | **ausente** (`width: 0`) | 988,0 | 990,0 | **0** |
| **1280px** | sim | **presente** (`table-cell`, 167,0px) | 1244,0 | 1246,0 | **0** |

- a 1024px somem **Membros, IA (mês) e Cadastro** — o corte do B49 continua de
  pé, e a coluna nova entrou do lado certo dele;
- **rolagem horizontal ZERO nas duas larguras**. O B49 nasceu de 243px de
  rolagem num notebook de 1024px; a coluna nova não a reabriu;
- `aria-sort="descending"` presente no cabeçalho quando a ordenação é por `ia`, e
  a célula lê **"412 / 500"**.

### E a pergunta que reprovou o sprint 6: a coluna engordou a linha?

☠️ O `AC-6.1.5` reprovou **duas vezes** porque um controle novo foi posto onde
parecia haver espaço — e em `/pacientes` a fileira foi de 48px para 104px. A
mesma pergunta, medida aqui escondendo a coluna e remedindo:

| | altura da linha | largura da tabela | rolagem |
|---|---|---|---|
| sem a coluna IA | 63,0 | 1244,0 | 0 |
| **com a coluna IA** | **63,0** | **1244,0** | **0** |
| **delta** | **0** | **0** | **0** |

**A geometria da linha é IDÊNTICA à de antes do sprint.**

## O que ficou VISÍVEL na bancada, para o dono validar

`test/ia-bancada.gate.test.tsx` deixa 7 cenários em
`%TEMP%/zyma-bancada-ia.html`. Para abrir: casar com a folha do dev server (o
procedimento está no docblock do arquivo).

⚠️ **Um defeito da BANCADA foi corrigido no caminho**: a fixture do capital de
giro não tinha `faltaParaMetaCents`, e a tela imprimia **"R$ NaN"**. Não é
caminho alcançável em produção (a camada de dados sempre entrega o campo), mas
alguém olharia a bancada e abriria um bug que não existe. **Fixture incompleta
que MOSTRA defeito é tão cara quanto a que o esconde.**

## O que este gate NÃO mediu

- **a rota inteira** — a bancada tem os BLOCOS, sem a grade da página, sem o
  shell e sem as abas. A rota atrás de login com 2FA continua exigindo sessão;
- **aparelho físico** — segue dispensado pela **D152**, com o gatilho de
  reabertura antes do go-live;
- **a rota de clientes inteira** — a bancada tem a `ClientsTable`, não a página
  com busca, filtros e paginação em volta.
