# Sprint 8 · `conserta-design-ruim`

| | |
|---|---|
| **Data** | 2026-08-10 |
| **Dono do gate** | `design-review` (Claude Code) |
| **Veredito** | 🔴 **REPROVA — 2 🔴, 5 🟡, 3 🔵.** Relatório emitido, **zero correção aplicada** |
| **Escopo** | As 4 superfícies novas da feature 8.4 |
| **Ordem** | `acessibilidade` rodou ANTES (contraste medido lá, citado aqui). Mobile antes do desktop — com a ressalva do quadro abaixo |

> ## 🔒 PORTÃO DURO — NADA FOI APLICADO
>
> A skill manda: *"aplique as correções no código, NUNCA antes da aprovação"*.
> **Este relatório para aqui.** Nenhum dos 10 achados abaixo foi corrigido.
>
> As **duas** correções que existem no branch são de **acessibilidade**, foram
> aplicadas no gate anterior (foco na troca de etapa e `aria-required`), estão
> listadas em `docs/gates/8-acessibilidade.md` e **não mudam um pixel**.

> ## ⚠️ ESTA AUDITORIA ESTÁ PELA METADE, E A SKILL MANDA DIZER ISSO
>
> A skill exige auditar em **~375px antes do desktop**. **Não foi possível.**
> O painel vive atrás de `requireAdminContext()` com 2FA TOTP obrigatório e sem
> self-signup; a tela do `apps/web` só aparece para uma clínica de fato suspensa.
> **As quatro telas não abrem em navegador nesta máquina.**
>
> O que substituiu: medição **no código** (classes de alvo, contagem de
> caracteres, escala tipográfica, aritmética de largura) e **sondas em jsdom**
> que renderizam o componente real e interrogam o DOM. Cada achado diz qual dos
> dois foi usado.
>
> **O que continua em aberto:** largura renderizada do selo, quebra de linha em
> 320px, altura real dos cards, scroll horizontal acidental — tudo que depende de
> geometria. Isso é conferência humana, com sessão.

## Baseline de branding usado

`packages/ui/src/styles/theme.css` — fonte única dos três apps. Paleta Clinical
Emerald por token; **zero hexadecimal cru é permitido no código**. Tipografia
Inter, escala em token (`h1` 30 · `h2` 24 · `h3` 20 · `body` 16 · `small` 14 ·
`label` 13 · `overline` 12 — **12px é o piso, e é eyebrow, não corpo**). Alvo de
toque 44px (AGENTS.md §6, DS §2.1). Motion por token, com corte global de
`prefers-reduced-motion`.

## Resumo

O acabamento das quatro superfícies é bom nos itens que costumam reprovar
interface gerada por IA: **zero cor crua**, **zero valor arbitrário**, todos os
pares de texto passam AA nos dois temas, dark mode íntegro, e o mobile em cards
já vem resolvido pelo `Table` do DS.

O que reprova são **duas coisas de consequência**, e nenhuma é cosmética:
uma tela promete uma saída que dá em laço, e a confirmação em duas etapas — a
mitigação inteira da ação mais destrutiva do painel — se desfaz num duplo-clique.

---

## 🔴 Falhas — bloqueiam entrega

### 🔴 1 — a saída principal de `/clinica-suspensa` é um laço de redirect · **= B85**

> ⚠️ **Achado de forma independente por dois gates deste sprint.** Cheguei aqui
> pela tela (auditar as duas saídas que ela promete); o gate
> `testar-sistema:features` chegou pelo acceptance criterion e o registrou como
> **B85**, com reprodução vermelha em
> `apps/web/test/suspensao-porta-do-export.regressao.test.ts`. **É o mesmo
> defeito, com o mesmo diagnóstico e o mesmo fix.** Mantenho a seção porque a
> leitura de design acrescenta uma coisa que a de teste não cobre: o que a tela
> **promete** a quem a lê. O rastreio oficial é o B85.

**Onde**: `apps/web/app/clinica-suspensa/page.tsx:103-108` — o link
"Ir para a exportação →", `href="/ajustes/cobranca"`.

**Valor MEDIDO** (leitura de código, três arquivos que se contradizem):

| Arquivo | O que faz |
|---|---|
| `apps/web/app/(app)/layout.tsx:39` | `allowSuspendedTenant: true` — o layout **deixa passar** |
| `apps/web/app/(app)/ajustes/cobranca/page.tsx:77` | `requireAppContext({ skipBillingGate: true })` — **sem** `allowSuspendedTenant` |
| `apps/web/lib/app-context.ts:219` | `if (suspensao && !options?.allowSuspendedTenant) redirect("/clinica-suspensa")` |

A clínica suspensa clica em "Ir para a exportação", chega em `/ajustes/cobranca`,
e a página **a manda de volta para `/clinica-suspensa`**. A saída que a tela
inteira existe para oferecer não sai do lugar.

**A action está aberta; a PÁGINA que hospeda o botão não.**
`lib/actions/clinical-export.ts` passa `allowSuspendedTenant: true` em três
call-sites (linhas 98, 315, 352) — o export funciona. Mas o `ClinicExportCard`
que dispara essas actions é renderizado em `cobranca/page.tsx:593-594`, e essa
página fecha antes de renderizar.

**E o teste de alcance passa mesmo assim.** `apps/web/test/app-context-suspensao.test.ts:189`
(*"aparece em exatamente cinco arquivos"*) — rodado agora, **10/10 verdes**. A
lista `PERMITIDOS` guarda o guard, as duas actions, o `support-service` e o
layout. `app/(app)/ajustes/cobranca/page.tsx` **não está nela, e por isso o
teste não o cobra**. O comentário do próprio teste chega perto e para no meio:
*"O layout do grupo (app): roda ANTES da página, então sem ele as portas acima
nunca seriam alcançadas"* — o layout foi lembrado, a página não.

**Por que é 🔴 e não 🟡**: fere a **D65** ("a exportação permanece disponível
durante a suspensão. Obrigatoriamente") e o acceptance criterion 8.2
*"Clínica suspensa EXPORTA o acervo"* na leitura de quem **usa** a tela — que é a
única leitura que importa aqui. E fere o motivo declarado no docblock de
`/clinica-suspensa`: *"O que ela mostra são as DUAS PORTAS QUE CONTINUAM
ABERTAS, e isso não é cortesia: são as saídas da clínica."* Uma das duas está
murada.

**A outra saída está OK**: `/suporte` não chama `requireAppContext` na página —
o guard roda dentro de `listSupportTickets` (`support.ts:106`), que passa a
opção. Testado por leitura; a porta abre.

**Correção proposta**: `requireAppContext({ skipBillingGate: true,
allowSuspendedTenant: true })` em `cobranca/page.tsx:77`, entrada
correspondente em `PERMITIDOS`, e um teste que exercite a **página** e não só a
action — o buraco que este achado ocupa é exatamente o espaço entre as duas.

⚠️ **Não é polish, é comportamento.** Fora do meu escopo por definição.
**Dono: `fullstack-developer`** (o `coder_agent_id` do sprint).

### 🔴 2 — a confirmação em duas etapas colapsa num duplo-clique

**Onde**: `suspension-dialog.tsx`, `DialogFooter` do `SuspendDialog`.

**Valor MEDIDO** (sonda em jsdom, componente real): o segundo botão do rodapé é
**o mesmo nó DOM** nas duas etapas — `confirmar === revisar` devolve `true`. O
React reconcilia por posição e tipo, e as duas etapas rendem um par de `<Button>`
na mesma posição.

Some a isso a geometria: `DialogFooter` é `sm:justify-end`, então os botões são
**alinhados à direita** nas duas etapas. "Revisar" tem ~90px, "Suspender agora"
~150px, **bordas direitas coincidentes** — o cursor que clicou no meio de
"Revisar" (~45px da borda direita) está **dentro** de "Suspender agora".

Um duplo-clique em "Revisar" suspende a clínica sem que a etapa 2 tenha sido
lida. A confirmação em duas etapas é a mitigação inteira desta tela — o docblock
do arquivo diz, com todas as letras: *"a etapa 1 ESCOLHE, a etapa 2 MOSTRA O QUE
VAI ACONTECER e só então libera o botão"*. Ela não libera nada: o botão já estava
sob o dedo.

**A metade do teclado já foi fechada** no gate de acessibilidade (o foco agora sai
do botão ao trocar de etapa). **A metade do ponteiro só se fecha por desenho**, e
por isso está aqui, sem correção aplicada.

**Valor esperado**: o controle que confirma a ação destrutiva **não ocupa a
posição de tela do controle que avançou para ela**.

**Correção proposta — escolher uma** (todas são desenho, nenhuma é polish):

1. **Inverter a ordem do rodapé na etapa 2** — "Suspender agora" à esquerda,
   "Voltar" à direita. Um caractere de custo, mas quebra a simetria do rodapé
   entre as etapas, o que é feio de propósito.
2. **Migrar para `AlertDialog`** com o confirm em `variant="destructive"`
   (resolve junto os 🟡 nº 3 e 🔵 nº 3, e é o precedente do painel —
   `planos/_components/coupon-deactivate.tsx`).
3. **Desabilitar o confirm por ~400ms** ao entrar na etapa 2. Resolve, mas
   inventa um padrão que esta base não tem em lugar nenhum — recomendo por
   último.

**Dono: o dono do desenho**, com implementação por `frontend-developer`.

---

## 🟡 Achados — antes do cliente ver

### 🟡 3 — o botão que confirma a ação mais destrutiva do painel é VERDE

**Onde**: `suspension-dialog.tsx`, `<Button type="button" size="md" loading={isPending} onClick={confirmar}>Suspender agora</Button>`.

**Valor MEDIDO**: sem `variant`, então `defaultVariants: { variant: "primary" }`
(`button.tsx:39`) → `bg-primary text-on-primary` → **#006948, o verde da marca**.

**Valor esperado**: `variant="destructive"` — `bg-danger text-on-danger`, que
existe no DS desde o §7 e tem token nos dois temas.

**Precedente, na mesma pasta e numa ação MENOS grave**:
`planos/_components/coupon-deactivate.tsx:174` usa `variant="destructive"` para
*"Impedir novos usos"* — desativar um cupom, que não tira o acesso de ninguém ao
próprio prontuário.

⚠️ **Não é falha WCAG**: o rótulo diz "Suspender agora", então a cor não é o
único indicador. É hierarquia — a tela pinta de verde de marca o botão que corta
o acesso de uma clínica no meio de um dia de atendimento.

**Correção proposta**: `variant="destructive"` no confirm da etapa 2. O de
"Reativar agora" continua `primary`, que está certo.

### 🟡 4 — alvo de toque de 40px nos rodapés dos diálogos

**Onde**: os 6 botões de rodapé dos dois diálogos + os 2 gatilhos do
`PageHeader`, todos `size="md"`.

**Valor MEDIDO**: `button.tsx:33` → `md: "h-10 px-4 text-sm"` = **40px**.

**Valor esperado**: **44px** no mobile (AGENTS.md §6, DS §2.1).

> ⚠️ **24px é piso de PONTEIRO (SC 2.5.8), não de toque.** A SC 2.5.8 não
> reprova isto. Quem reprova é a régua do projeto e a SC 2.5.5 (AAA). Registro
> para o número não ser citado errado depois.

**Precedente, outra vez o mesmo arquivo**: `coupon-deactivate.tsx:174` traz
`className="h-11 sm:h-10"` nos **dois** botões, com o comentário —
*"`h-11` no celular nos DOIS: o piso de toque vale para a ação destrutiva
(DS §2.1), e alturas diferentes empilhadas no mobile ficariam tortas."* O sprint
8 copiou o `size="md"` e deixou a correção para trás.

**Correção proposta**: `className="h-11 sm:h-10"` nos 6 botões de rodapé. Os
gatilhos do `PageHeader` seguem o padrão do painel e podem ficar — a decisão de
subir os dois é do dono.

O resto da tela **já está certo** e mostra que o padrão existe: `Input` e
`SelectTrigger` são `h-11`, o fechar do diálogo é `size-11`, e os dois links de
`/clinica-suspensa` têm `min-h-11`.

### 🟡 5 — duas ações `secondary` idênticas no hero, e nenhuma primária

**Onde**: `client-detail.tsx:176-195`, `actions` do `PageHeader`, com a clínica
**ativa**.

**Valor MEDIDO**: `SuspensionDialog` → gatilho `variant="secondary" size="md"`.
`EntitlementEditor` (`entitlement-editor.tsx:178`) → gatilho
`variant="secondary" size="md"`. **Mesma variante, mesmo tamanho, mesmo peso,
lado a lado.**

**Valor esperado**: o docblock do próprio `PageHeader` (`page-header.tsx:34`)
cravou a regra — *"Uma ação primária por tela (`padroes-ui`), com as demais em
tonal ou no overflow."* Hoje a tela tem **zero** primárias, e a ação mais
destrutiva do painel é visualmente indistinguível da mais rotineira. A hierarquia
inteira está apoiada na ordem das palavras.

O comentário do sprint 8 no arquivo defende a escolha — *"a hierarquia visual é o
que as separa: suspender é `secondary` (tonal) quando a clínica está ativa"* —
mas `secondary` **não é tonal** neste DS: `tonal` é uma variante própria
(`bg-sec-container`, `button.tsx:21`) e `secondary` é a de contorno. As duas
acabaram na mesma variante e a separação prometida não existe.

**No estado suspenso está correto**: "Reativar clínica" (`primary`) + "Editar
exceção" (`secondary`) — uma primária, como a regra pede.

**Correção proposta**: `variant="tonal"` no gatilho de suspender (a variante que
o comentário já dizia estar usando), ou mandar "Editar exceção" para um overflow.

### 🟡 6 — o selo do hero pode estourar a coluna em 375px

**Onde**: `client-detail.tsx:160-164` — `<Badge variant="danger">Suspensa · {SUSPENSION_REASON_LABEL[...]}</Badge>`.

**Valor MEDIDO** — aritmética de largura, **não render** (declarado):

- Coluna disponível em 375px: `375 − 32` (`px-4` do `layout.tsx:115`) `− 44`
  (avatar `size-11`) `− 12` (`gap-3`) = **287px**.
- Rótulo mais longo: `"Suspensa · Ordem de autoridade competente"` = **41
  caracteres**.
- `badge.tsx:35` → `text-xs font-semibold` (12px/600) + `px-2.5` (20px de
  padding). A 12px/600 em Inter, ~6,2px por caractere: `41 × 6,2 + 20` ≈ **276px**.
- **Folga: ~11px em 375px. NEGATIVA em 320px** (232px úteis → estouro de ~44px).

O `Badge` é `whitespace-nowrap`, então ele **não quebra**: ele transborda. O
`flex-wrap` do wrapper resolve a convivência com o `StatusBadge` (eles vão para
linhas separadas), não o comprimento do selo sozinho.

> ⚠️ Estimativa por contagem de caractere. A métrica real do Inter pode mover
> isso nos dois sentidos, e **medir de verdade exige o painel logado**. O que
> torna o achado sério não é o número, é a folga: 11px em 4% de margem não é
> desenho, é sorte.

**Correção proposta**: o selo diz só **"Suspensa"** (como já faz na listagem) e o
motivo desce para a linha de `meta`, junto de slug/CNPJ/data — onde ele quebra
linha sem estourar nada e onde metadado de identidade já mora. Bônus: o motivo é
classificação interna, e ele fica menos gritante fora da pílula vermelha.

### 🟡 7 — a pílula `danger` sobre a zebra fica abaixo do piso que o B53 fixou

**Onde**: `clients-table.tsx:159`, `<Badge variant="danger">Suspensa</Badge>` na
célula primária — nas linhas **pares** da tabela, que recebem `bg-table-zebra`
(`table.tsx:192`).

**Valor MEDIDO** com `contrast_check.py` (composições em
`docs/gates/8-acessibilidade.md`):

| Fundo do selo contra… | Claro | Escuro | Piso do B53 (claro) |
|---|---|---|---|
| `--surface` (linha ímpar, card do mobile, diálogo) | 1,22:1 | 1,29:1 | 1,28 |
| **`--table-zebra` (linha par)** | **1,14:1** | 1,18:1 | **1,19** |
| `--bg` (hero do `PageHeader`) | 1,16:1 | 1,45:1 | — |

**Valor esperado**: ≥ 1,19:1 contra a zebra — o número que o **B53** estabeleceu
como aceitável no sprint 5, quando a pílula `neutral` foi reconstruída
justamente por sumir contra a listra.

⚠️ **Não é falha WCAG** — a 1.4.11 não alcança decoração de rótulo, e o texto
(5,28:1) carrega a informação sozinho. É o mesmo tipo de defeito do B53: ritmo
visual quebrado, numa tabela em que metade das linhas mostra a pílula e metade a
faz parecer texto solto. E é a **mesma tabela**.

**Correção proposta**: subir a proporção da mistura da variante `danger` de 12%
para ~16% (as irmãs estão em 14–18%), remedindo os três cruzamentos nos dois
temas — e reconferindo o texto, que hoje tem folga (5,28 contra 4,5).

---

## 🔵 Recomendações

### 🔵 8 — `text-xs` (12px) no texto de ajuda do campo de referência

`suspension-dialog.tsx:197` — `<p id="caseref-ajuda" className="text-xs text-muted">`.

O piso de **corpo** do DS é 14px (`small`); 12px é `overline`, que é **eyebrow em
caixa alta**, e foi exatamente o achado do **B52** no sprint 5. Contraste passa
(`--muted` × `--surface` = 5,63:1) — o problema é a escala.

⚠️ **A família já diverge**: `entitlement-editor.tsx:214` e `:263` usam `text-xs`
para a mesma coisa. Por isso é 🔵 e não 🟡 — o achado não é "este arquivo errou",
é "os diálogos de formulário do painel nunca foram normalizados". Normalizar as
três de uma vez, ou registrar a divergência como decisão.

### 🔵 9 — não mostrar o motivo em `/clinica-suspensa` está certo, mas falta dizer a QUEM o e-mail foi

A decisão registrada no docblock **se sustenta da perspectiva de quem lê**, e vale
a pena escrever por quê: quem abre o app pode ser a recepção, a auxiliar, um
médico contratado. Estampar *"suspeita de uso irregular"* na tela transforma uma
comunicação da Zyma para a gestão numa **acusação pública dentro da clínica**,
para gente que não tem nada a ver com o assunto e não pode fazer nada a respeito.
Manter o motivo no e-mail, que tem destinatário, é a leitura correta.

**A ressalva**: a tela diz *"Enviamos um e-mail para quem administra a clínica"* e
**não diz quem é essa pessoa**. Quem lê fica sabendo que existe uma explicação e
não sabe a quem pedir — que é o mesmo beco que a tela existe para evitar.

**Sugestão**: nomear o destino sem expor pessoa — *"para o e-mail de quem
administra a clínica no cadastro"* — ou, melhor, exibir o e-mail do `OWNER` da
organização, que a página já consegue ler.

### 🔵 10 — a saída de exportação depende de permissão que a tela promete incondicionalmente

`cobranca/page.tsx:195` — `podeExportarAcervo = can(ctx.memberRole, "prontuario",
"read_content")`. Depois que o 🔴 nº 1 for resolvido, quem **não** tem a
permissão vai chegar numa página que manda pedir a outra pessoa.

Não é grave hoje (o 🔴 nº 1 impede qualquer um de chegar lá), mas vira o próximo
defeito assim que ele for corrigido. Vale a copy antecipar: *"quem tiver acesso
ao prontuário na clínica pode exportar"*.

---

## O que PASSOU — nomeado

- **Zero cor crua nas quatro superfícies.** Grep de `#hex`, `rgb(`, `rgba(`,
  `hsl(`, `oklch(`, `bg-[`, `text-[`, `p-[`, `gap-[`: **nenhuma ocorrência**. O
  único valor arbitrário do trecho é `focus-visible:ring-[3px]`, que é o padrão
  do DS em 116 lugares.
- **Todos os pares de TEXTO passam AA nos dois temas** — 4 pares medidos, entre
  5,28:1 e 10,32:1. Tabela completa em `docs/gates/8-acessibilidade.md`.
- **Dark mode íntegro.** A pílula `danger` no escuro tem mais presença que no
  claro (1,29 × 1,22) e o texto sobra (7,79:1). Nenhuma das quatro superfícies
  tem cor que só funcione num tema.
- **O acceptance criterion central PASSA**, verificado por render:

  > *"Etapa 2 nomeia os três efeitos, e diz quando a clínica NÃO será avisada
  > (conta de teste)"*

  Com `VIOLACAO_DOS_TERMOS`: *"A cobrança será pausada… A clínica será avisada
  por e-mail… Ela continua podendo exportar o acervo clínico e abrir chamado."*
  Com `CONTA_DE_TESTE`, o segundo efeito troca corretamente: *"A clínica NÃO será
  avisada (conta de teste). Os demais admins recebem aviso mesmo assim."*
  Os três efeitos estão nomeados, na ordem da SPEC, e o caso alternativo funciona.
- **Mobile em cards já resolvido pelo DS.** O selo entra na célula
  `mobile="primary"` junto do slug, num `flex-wrap gap-1.5`, **sem gastar uma das
  linhas eleitas** do card — o que respeita o B56 (teto de linhas por card) em vez
  de reabri-lo. A decisão de não virar coluna própria (caso alternativo da SPEC)
  foi honrada.
- **`/clinica-suspensa` está bem construída**: hierarquia clara (aviso → o que
  continua disponível → as duas portas), **inteiramente em `text-small`+** (nenhum
  12px), links com `min-h-11`, ícone por porta, e a copy assume a decisão em vez
  de esconder — *"Suspender é tirar a ferramenta, nunca o acervo"* e *"Se você
  discorda desta decisão, este é o canal para contestar"*. É a tela mais bem
  acabada do sprint. O problema dela é que uma das duas portas não abre (🔴 1).
- **Estados completos**: erro (Alert `destructive` dentro do diálogo), pendência
  (spinner no botão, largura estável), vazio e sucesso (`router.refresh()`
  recompõe o hero com o selo).

## Verificação executada

| | |
|---|---|
| `./node_modules/.bin/eslint "app/(admin)/clientes"` | limpo |
| `node ../../node_modules/typescript/bin/tsc --noEmit` (admin) | 0 erros |
| `./node_modules/.bin/vitest run` (admin) | **629/629 verdes** |
| `./node_modules/.bin/vitest run test/app-context-suspensao.test.ts` (web) | 10/10 verdes — **e é essa a questão do 🔴 1**: o teste de alcance passa com a porta fechada |
| `contrast_check.py` com `PYTHONIOENCODING=utf-8` | 11 pares, `color-mix()` composto à mão |

## Donos designados — nenhum 🔴 em aberto sem dono

| # | Achado | Dono |
|---|---|---|
| 🔴 1 | Export inalcançável para a clínica suspensa (**= B85**, já em `docs/BUGS.md`) | `fullstack-developer` (comportamento + teste) |
| 🔴 2 | Duas etapas colapsam no duplo-clique | dono do desenho → `frontend-developer` |
| 🟡 3, 4, 5, 6, 7 | Cor do confirm · toque 40px · hierarquia do hero · selo estourando · pílula na zebra | aguardando aprovação; aplico assim que houver ok |
| 🔵 8, 9, 10 | Escala do texto de ajuda · copy do destinatário · permissão do export | backlog |

**Próximo passo**: aprovação do dono sobre 🟡 3 a 7. Com o ok, aplico os cinco
(são todos de polish e nenhum muda comportamento) e atualizo este relatório. Os
dois 🔴 não são meus — são mudança de comportamento e de desenho.
