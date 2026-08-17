# Gate `sincronizar-docs` — Sprint 3 da **SPEC-PRE-PENTEST** (A franquia de IA como feature, e o retry do scribe)

> ⚠️ **Pasta compartilhada.** `4-` a `15-` são da `SPEC-ADMIN-OPERACAO` — que
> **também tem um sprint 3**. Este `3-` é da `SPEC-PRE-PENTEST`, e é este. Os
> dois não se misturam.

- **Data**: 2026-08-17
- **Skill**: `sincronizar-docs` (gate universal de fechamento, o último dos cinco)
- **Quem rodou**: `docs-writer`
- **Árvore**: branch `feat/pre-pentest-s3-franquia-e-retry`, sobre `4826b1d`
  (mesmo commit que `dev` — o sprint inteiro está **não commitado** na árvore)
- **Veredito**: 🟢 **PASSA.** Sete documentos conciliados, **12 linhas novas** no
  `docs/BUGS.md` (**B357–B368**), `BUGS-ABERTOS.md` **regenerado pelo script**,
  `Estado atual` do `AGENTS.md` substituído, **duas correções de registro
  obrigatórias** aplicadas, e **cinco divergências reportadas em vez de
  resolvidas em silêncio** — uma delas contra a contagem de outro gate.

> ☠️ **ESTE GATE RODOU DUAS VEZES, E A SEGUNDA DESFEZ UMA CORREÇÃO DA PRIMEIRA.**
> O código mudou depois desta rodada (o F3 entrou, o vazamento real do código cru
> apareceu, o `ASR_TIMEOUT_SECONDS` foi e voltou), e a reconciliação está no
> **§9**, no fim deste arquivo. ⚠️ **A §2.1 abaixo está ERRADA e ficou de pé de
> propósito**, com a marca da reversão em cima: apagá-la esconderia justamente o
> erro mais caro desta sessão. Leia a §2.1 **junto** com o §9.1.

---

## 1. O que foi conciliado

| Documento | O que mudou |
|---|---|
| `docs/BUGS.md` | Seção nova + **12 linhas** (B357–B368), todas com a coluna **Tipo preenchida**. Uma nasce já `corrigido` (B364), duas nascem `bloqueado` (B365, B366) |
| `docs/BUGS-ABERTOS.md` | **Regenerado pelo script**, nunca à mão — comando e contagem no §5 |
| `docs/specs/SPEC-PRE-PENTEST.json` | `sprints[2]` ganhou `gates_resultado`, `correcoes_de_registro`, `divergencias_reportadas`, `pendencias_de_verificacao`, `divida_registrada_e_aberta`, `suites_no_fechamento` e `arquivos_tocados`. ⚠️ **`progress` NÃO foi tocado** (§7) |
| `docs/specs/SPEC-PRE-PENTEST.md` | Espelho do acima + duas correções de registro em prosa + **um número errado do sprint 2** consertado (§4.5) |
| `AGENTS.md` | `Estado atual` **substituído** (não acumulado), com a seção "Árvore" corrigida e dois itens novos em "Não repetir" |
| `docs/guia-setup-aws-sentry.md` | Item 6 saiu de **"(Recomendado)"** para **🔴 controle de PHI com dono**, com bucket, regra, prefixo, prazo e a data da confirmação |
| `docs/CHECKLIST-LANCAMENTO.md` | Item novo para a lifecycle de `tmp-audio/`, marcado ✅ — ela **não estava sendo rastreada** (só `exports/` estava) |

**O que eu NÃO toquei, de propósito:** os quatro relatórios de gate irmãos.
Relatório de gate é **instantâneo de quem o rodou**; reescrever o número de outro
agente apagaria a diferença em vez de mostrá-la. As divergências contra eles estão
no §4, com o valor deles e o meu, lado a lado.

---

## 2. ☠️ Duas correções de registro — obrigatórias

**Afirmação falsa em registro é o padrão B100/B70/B336 desta base**, e o dono
nomeou o padrão. As duas afirmações abaixo estavam no prompt de abertura do sprint
e, uma delas, dentro da própria SPEC.

### 2.1 ~~O código cru `franquia_ia_esgotada` **NÃO** chegava à tela~~

> ☠️ **ESTA CORREÇÃO ESTÁ ERRADA E FOI DESFEITA — 17/08/2026, segunda passada.**
> O código cru **chegava** à tela, por `apps/web/components/scribe/recorder.tsx:243`.
> O erro não foi de prova adulterada: foi de **varredura fechada por uma lista de
> endereços**. Ver **§9.1**. O texto abaixo fica como está, para o erro continuar
> legível.

Afirmava-se que `apps/web/app/(app)/encontros/[sessionId]/page.tsx:46` imprimia a
string na cara do médico ("literalmente essa string", diz o prompt de abertura).
**Conferido por `git show HEAD`: não imprimia.** O ramo de franquia já trazia
prosa em português — título "Franquia de IA esgotada" e corpo "A franquia de
consultas com IA do mês acabou. Use o modo manual no computador ou peça um
upgrade do plano." E no desktop, `session-client.tsx` já mapeava `AI_QUOTA_ERROR`
para prosa nos **três** `toast.error` do `HEAD` (linhas 238, 251, 264).

O `claim.error` cru aparecia **só no outro ramo**, o do **pareamento expirado** —
e ali a string É uma frase em português, então está **correta**.

**O que faltava de verdade** eram a **2ª e a 3ª** coisas da D78: quantas consultas
o plano inclui e quando a franquia volta. O sprint entregou isso, e a mutação
**M8** (reverter a página ao `HEAD`) continua reprovando 5 de 8 casos sob a
premissa certa. **A premissa errada não invalida o sprint — invalidaria o registro
dele.**

Corrigido em: `o_que_ja_existe.o_gate` no `.json` (com o texto antigo citado
dentro da correção, para a comparação continuar possível) e duas passagens do
espelho `.md`. ⚠️ **O `acceptance_criteria[0]` NÃO foi reescrito** — §4.1.

### 2.2 `app/api/deepgram/token/route.ts:33` está **certa**, e ficou como está

Ela devolve o código num **402** e **não tem consumidor nenhum no app** —
varredura do repositório só acha referências em arquivos gerados dentro de
`.next/`. Devolver um código estável num 402 é **design correto de API**: quem
traduz para humano é o cliente, e aqui não há cliente.

**Deixada como está, deliberadamente.** Não é dívida, não abriu bug, e entrou em
"Não repetir" do `AGENTS.md` para quem encontrar a linha não "consertar".

---

## 3. As 12 linhas novas

⚠️ **Onze das doze são pré-existentes ou dívida de medição.** O sprint consertou
quatro achados dentro da execução (F1 orçamento de tempo, F2 reentrega derrubando
sessão PRONTA, F4 órfão de PHI, e o canal do toast) e **nenhum deles precisou
virar ID** — o que é o resultado bom, não a ausência de rigor. A única linha
nascida no sprint é a **B364**, e ela é de documentação.

| ID | Sev/Tipo | O que é | Por que não foi resolvido agora |
|---|---|---|---|
| **B357** | 🟡 🐛 | Duas entregas do MESMO job em paralelo pagam ASR e LLM **2×** com **UM** débito (`debitos: 1, asr: 2, llm: 2`) | **Decisão do dono: é bug, e não é escopo deste sprint.** A franquia do cliente está protegida; o **fornecedor** não. ⚠️ O retry deste sprint **triplica** a janela. É custo, não risco clínico, e o conserto pede **lease no rascunho** = mudança de desenho |
| **B358** | 🔵 dívida | `leading-none` no `AlertTitle` do DS | Correção definitiva é em `packages/ui` e obriga rodar `ui` + `admin` + `web` |
| **B359** | 🔵 dívida | **14** ícones filhos de `<Alert>` sem `aria-hidden` (de 63 em produção) | Fora da posse de arquivo do sprint. ⚠️ Número **meu**, não o do gate — §4.2 |
| **B360** | 🔵 dívida | `text-[0.625rem]` (10px) na pill "Recomendado" | Hardcode **e** abaixo do piso de 12px do `theme.css`. Pré-existente |
| **B361** | 🔵 dívida | Bordas translúcidas do DS abaixo de 3:1 | **Não é violação** e **não é regressão** — receita do DS. Dívida do dono da paleta |
| **B362** | 🔵 dívida | Link de upgrade sem o indicador de foco do DS | **Não é violação da 2.4.7** — não há reset global de `outline` |
| **B363** | 🟡 dívida | `ASR_TIMEOUT_SECONDS = 90` é palpite, e é **load-bearing** | Só uso real dá o número. **Medir antes do sprint 6** |
| **B364** | 🟡 dívida | O guia da AWS e o checklist **não registravam** a lifecycle ATIVA como controle de PHI | ✅ **Corrigido nesta passada** — era dívida de documentação, não de infraestrutura |
| **B365** | 🟡 ⏸️ | Se `zyma-prod-storage` tiver **versionamento**, a regra `audio-cycle` só cria *delete marker* e o áudio **sobrevive** | Um passo de console, e só o dono tem console. **Sobe para 🔴 se o versionamento estiver habilitado** |
| **B366** | 🔵 ⏸️ | A prova da lifecycle é de **produção**; bucket de dev não está coberto | **Não medido** — e o `AGENTS.md` proíbe o "é dado de teste, tudo bem" |
| **B367** | 🔵 teste | A janela **estreita** da reentrega não é exercida por ninguém | Exigiria banco; o dublê modela a janela larga, que é a realista |
| **B368** | 🔵 dívida | `AuditActionSchema` é lista de **referência**, não fiscal do caminho de escrita | ☠️ A trava óbvia foi **avaliada e RECUSADA pelo dono** — §3.2 |

### 3.1 ✅ A lifecycle de áudio existe, e o que sobrou era registro

O dono mostrou o console. Bucket **`zyma-prod-storage`**, regra **`audio-cycle`**,
**Habilitado**, prefixo **`tmp-audio/`**, Dia 0 → **Dia 1 objetos expiram**,
multipart incompleto excluído após 1 dia.

✅ **E o cruzamento que não era garantido confere**: o prefixo bate com o que
produção escreve de verdade — `tmp-audio/{tenantId}/{sessionId}/{ts}.webm`
(`apps/web/lib/actions/scribe.ts:563`). O achado **F7** do gate de falhas
encontrou fixtures usando `audio/…`, e **regra apontada para o prefixo errado não
pega objeto nenhum**: era exatamente o modo de falha em que o controle existe no
console e não faz nada.

⚠️ **Ela deixou de ser "(Recomendado)" por medição, não por opinião**: o **F1**
mostrou que a invocação morta pelo runtime (estouro de `maxDuration`) **não roda
`catch` nem `finally`** — o áudio fica no bucket, e o que o apaga nesse caminho é
esta regra e mais nada. Por isso o guia e o checklist passaram a tratá-la como
**controle de PHI com dono**.

⚠️ **E duas perguntas NOVAS saíram da mesma tela** (B365, B366), as duas sobre
PHI, nenhuma medida, nenhuma afirmada como defeito: o versionamento do bucket e a
existência de um bucket de dev.

### 3.2 ☠️ A trava de auditoria foi avaliada e RECUSADA — e o motivo fica escrito

O `AuditActionSchema` não fiscaliza nada: **113** chamadas diretas de
`auditLog.create` gravam `action` como string crua (106 em `apps/web`, 7 em
`packages/db`) contra **4** que passam pelo caminho validado
(`RecordAuditSchema.parse`), e o `AuditLogSchema.action` é `z.string()`. O
docblock que **afirmava** existir "para evitar strings soltas" já foi corrigido —
o arquivo agora se declara lista de referência não fiscalizada, com os números
dentro dele.

A opção óbvia — um `scripts/check-audit-actions.mjs` ligado ao lint, no modelo do
`check-clinical-access.mjs` — foi **avaliada e recusada pelo dono em 17/08/2026**,
com razão **medida**: o `check-fuso.mjs` é exatamente essa classe de varredura e
**cobre grafia, não comportamento, com 6 furos declarados no próprio script**. Uma
trava por texto pega string literal e passa batido em ação montada em variável —
troca manutenção real por **confiança falsa**. A trava de verdade é
**arquitetural** (as 113 escritas passarem por helper tipado, como as 4 já
passam), e é trabalho próprio.

**A consequência aceita está escrita**, porque decisão sem consequência escrita é
decisão pela metade: um typo em nome de ação entra na trilha sem ninguém
reclamar, e o registro fica não-consultável naquela ação. Nada quebra em runtime.
Manter a lista é **convenção, não mecanismo**.

⚠️ Entrou em "Não repetir" do `AGENTS.md`, junto do padrão geral: **nesta base,
trava por varredura de texto cobre grafia, não comportamento** — quem propuser
trava nova por `grep` declara os furos no primeiro dia ou não a propõe.

### 3.3 Verificação própria antes de publicar cada número

Nenhuma das afirmações de código nas 12 linhas foi copiada de outro relatório sem
conferência. Conferidos por leitura direta do arquivo: `AuditLogSchema.action` é
`z.string()` (`audit.ts:69`) e o worker escreve com literal (`route.ts:291,379`);
`leading-none` no `AlertTitle` (`packages/ui/src/alert.tsx:125`);
`text-[0.625rem]` (`session-client.tsx:601`) contra o *"12px É O PISO"* do
`theme.css:316`; o link de upgrade sem anel de foco (`session-client.tsx:529`)
contra os dois irmãos que o têm; o prefixo `tmp-audio/` (`scribe.ts:563`); e a
trava do adapter que afirma **existência** do timeout e **nunca** o valor 90
(`deepgram-asr.test.ts:141,153`).

⚠️ Um número **não** bateu ao ser reconferido (§4.2), e um `grep` ingênuo devolveu
115 onde o certo é 113 (os dois excedentes são menções dentro do docblock novo) —
que é a razão de a conferência existir.

---

## 4. ⚠️ Cinco divergências REPORTADAS, não resolvidas em silêncio

### 4.1 ~~O `acceptance_criteria[0]` da SPEC contém uma afirmação falsa~~ — **RETIRADA**

> ✅ **A pergunta ao dono está RETIRADA (segunda passada).** A cláusula é
> **verdadeira**, o AC fica íntegro e não há decisão de escopo pendente sobre
> ele. Ver **§9.1**. O texto abaixo fica pelo registro.

#### (texto da primeira passada)

A cláusula é *"— hoje aparece `franquia_ia_esgotada`"*. A parte observável do
critério é válida e foi executada; a cláusula final é falsa (§2.1).

**Não reescrevi** porque critério de aceite é o texto que o dono leu e aprovou, e
o precedente desta própria SPEC é o `inventario_do_fuso` do sprint 2 — que ficou
íntegro, com a correção num campo declarado. **Decisão de escopo para o dono /
`product-manager`**: editar um AC aprovado para tirar a cláusula falsa, ou
deixá-la com o ponteiro para `correcoes_de_registro`?

### 4.2 A contagem de ícones sem `aria-hidden` do gate de a11y está **subcontada**

| | gate `3-acessibilidade.md` §2.1 | recontado por mim |
|---|---|---|
| Ícones filhos diretos de `<Alert>` | 54 | **63** (arquivos de produção) |
| Com `aria-hidden` | 45 | **49** |
| **Sem** | **9** | **14** |

Os 9 do gate estão **todos** na minha lista. Faltavam **cinco**, e os cinco foram
lidos um a um: são o mesmo padrão (ícone `lucide` como primeiro filho de
`<Alert>`, `strokeWidth={1.5}`, sem `aria-hidden`) —
`apps/web/components/ajustes/plan-change-dialog.tsx:222`,
`apps/web/components/ajustes/subscription-manager.tsx:99` e `:128`,
`apps/web/app/(app)/layout.tsx:61`,
`apps/web/app/acesso-suspenso/page.tsx:65`.

Método: varredura de `apps/` + `packages/` em `*.tsx`, excluindo `node_modules`,
`.next`, `*.test.*`, `/test/` e `*.gate.*`, casando a tag `<Alert …>` seguida do
primeiro filho auto-fechado. **O `BUGS.md` (B359) usa o meu número, com os 14
endereços.** O relatório do gate não foi alterado.

⚠️ E há uma armadilha de contagem que vale registrar, porque foi ela que me pegou
na primeira tentativa: filtrar nomes que começam com `Alert` para excluir
`AlertTitle`/`AlertDescription` **também exclui `AlertCircle` e `AlertTriangle`**,
que são ícones. Com esse filtro eu obtive 10 em vez de 14 — número que parecia
plausível e estava errado.

### 4.3 Os números de suíte dos quatro relatórios de gate estão defasados

Os quatro publicam `core` **44 arquivos / 578 casos**; o fechamento mede **45 /
584**. A diferença é o `packages/core/src/adapters/deepgram-asr.test.ts`, escrito
**depois** que os gates fecharam. **Não é erro de ninguém** — é o custo de medir
uma árvore que ainda se move, que é a lição §7.1 do próprio gate de falhas.

Os números canônicos deste sprint são os de `suites_no_fechamento` na SPEC,
medidos com árvore limpa e **4 rodadas idênticas**.

### 4.4 O achado 🟡 **F1-b** do gate de falhas (§4.4) está **vencido**

Ele diz que o `DeepgramASRAdapter` "não tem arquivo de teste nenhum" e que a
mutação **M14** deixa o monorepo verde. Depois do gate nasceu
`packages/core/src/adapters/deepgram-asr.test.ts`, que **trava o mecanismo**
(`maxRetries: 0`, com a razão escrita) e afirma **existência e sanidade** do
timeout — deliberadamente **sem** travar o valor 90.

Ou seja: M14 hoje **reprova**. O que segue sem guarda é apenas o **VALOR**, e isso
é de propósito — travar um palpite como se fosse medição é o que transforma número
provisório em número permanente. Registrado em **B363**.

### 4.5 O espelho `.md` da SPEC contradizia a si mesmo sobre a suíte do `admin`

A linha do sprint 2 dizia "`admin` 1184 → **1190**", enquanto a caixa de
fechamento do **mesmo sprint, no mesmo arquivo**, diz **1204** — número que o
`.json` já havia registrado como o correto (`terceira_passada`, achado **N5**).
**Corrigido para 1204**, com o 1190 nomeado como o número errado que estava ali.

---

## 5. `BUGS-ABERTOS.md` — regenerado pelo script

```
python .claude/bugs_abertos.py docs/BUGS.md -o docs/BUGS-ABERTOS.md
```

| | antes | depois |
|---|---|---|
| Linhas no total | 282 | **294** |
| **Abertas (com você)** | 28 | **37** |
| **Bloqueadas (esperando terceiro)** | 2 | **4** |
| Fechadas | 252 | **253** |

A aritmética fecha: **+12** linhas = +9 abertas +2 bloqueadas +1 fechada (a B364,
que nasceu já corrigida). As duas bloqueadas novas são **B365** e **B366**, as
duas perguntas de console da AWS — juntam-se a B25 (templates na Meta) e B80
(chave do Stripe / CNPJ).

⚠️ **Este arquivo nunca é editado à mão.** Ele já esteve errado por **57
unidades** ("86 abertas" contra 29 reais) exatamente por isso, e o `AGENTS.md`
proíbe a edição manual.

---

## 6. `AGENTS.md` — `Estado atual` substituído, não acumulado

O que **entrou de novo** e a próxima sessão não deve reperguntar:

1. ⚠️ **A seção "Árvore" estava DEFASADA.** Dizia
   `fix/pre-pentest-s1-corridas-do-suporte`, 2 commits à frente, "ainda sem PR e
   não mergeada", com `dev` em `550e063`. **Medido**: a branch de hoje é
   `feat/pre-pentest-s3-franquia-e-retry`, no **mesmo commit** que `dev`
   (`4826b1d`) — o sprint 3 inteiro está **não commitado** na árvore de trabalho;
   `550e063` é hoje **ancestral de `dev`** (sprints 1 e 2 mergeados); e `dev`
   local está **93 commits à frente de `origin/dev`**, sem nada a puxar.
2. ☠️ **Número medido enquanto outro agente edita a árvore não é número** — as
   três ocorrências desta sessão e os dois remédios que funcionaram (confirmar
   árvore estável por hash; **sentinela de bancada** que aborta a medição se um
   token conhecido não resolver). A direção perigosa é o **verde falso**.
3. ☠️ **Meio conserto travado parece conserto inteiro** — e a régua que resolveu:
   travar o **mecanismo**, não o **palpite**.
4. ✅ **A lifecycle de áudio existe e está ativa** (não perguntar de novo), com as
   duas perguntas de console que sobraram.
5. **Não repetir**: não propor o `check-audit-actions.mjs` (recusado, com razão
   medida) · o padrão geral de que trava por `grep` cobre grafia, não
   comportamento · não "consertar" a rota do token do Deepgram.

O que **saiu**, por ser histórico e não instantâneo: a reorganização de `docs/` de
17/08 (a régua vive em `docs/ESTRUTURA.md`), a reconciliação da
`SPEC-CORRECOES-BETA` (o "Não repetir" já cobre), o registro da composição
normativa (a seção acima dela já a carrega) e a ressincronização dos 15 agentes.

⚠️ **Declarado como custo**: a seção ficou com ~140 linhas, contra ~98 antes. Está
dentro da exceção controlada que o próprio `AGENTS.md` abre para ela, mas é o
limite — o próximo `sincronizar-docs` deve **comprimir**, não acrescentar.

---

## 7. ❌ O que este gate NÃO fez

- **Não tocou `progress`** — nem no `.json` nem no `.md`. É do `evaluator`, pela
  regra 7 e pelo ciclo de agentes do `AGENTS.md`. O sprint 3 segue `todo`, e a
  tabela de gates que escrevi na SPEC diz isso em cima.
- **Não commitou nada.** Todo o sprint 3, incluindo estes documentos, está na
  árvore de trabalho. ⚠️ O sprint 2 registrou o achado **F7** do `evaluator`
  ("33 linhas de `Estado atual` novo ficaram SEM COMMIT") — quem commitar precisa
  incluir `AGENTS.md`, os dois arquivos da SPEC, `docs/BUGS.md`,
  `docs/BUGS-ABERTOS.md`, `docs/guia-setup-aws-sentry.md`,
  `docs/CHECKLIST-LANCAMENTO.md` e os cinco `docs/gates/3-*.md`.
- **Não preencheu `gates` retroativamente** em `SPEC-admin.json` nem em
  `SPEC-CORRECOES-BETA.json`, e não reescreveu os **65** status `fechado` antigos
  para `verificado` — as duas coisas estão em "Não repetir" e as duas SPECs já
  carregam o `aviso_de_leitura`.
- **Não classificou retroativamente** a coluna Tipo das 278 linhas antigas. As 12
  novas nascem com o Tipo preenchido.
- **Não criou arquivo novo de contexto** para o fechamento — a régua do
  `docs/ESTRUTURA.md` manda escrever no `Estado atual`, e foi lá.
- **Não editou os relatórios dos quatro gates irmãos**, mesmo tendo encontrado um
  número subcontado num deles (§4.2) e um achado vencido em outro (§4.4).
- **Não rodou as suítes.** Os números deste relatório e da SPEC são os do
  coordenador, medidos com árvore limpa e determinismo provado por 4 rodadas
  idênticas. Rodar de novo aqui, com a árvore em movimento, é exatamente o erro
  que a lição §2 do `Estado atual` registra.

---

## 8. Para a próxima sessão

- **Decisão de escopo do dono / `product-manager`**: editar o
  `acceptance_criteria[0]` para tirar a cláusula falsa, ou deixá-la com o ponteiro
  (§4.1)?
- **Duas perguntas de console, as duas PHI** (B365, B366): o `zyma-prod-storage`
  tem versionamento? Existe bucket de dev?
- **B363 — medir os 90s do ASR antes do sprint 6.** É o único número
  load-bearing deste sprint que ninguém mediu.
- **B357 (lease no rascunho)** é o item de código com dinheiro em jogo: decisão
  de quando é do dono.
- O `evaluator` é o próximo, e o que ele precisa ler está nomeado no §1.

---

# §9 — SEGUNDA PASSADA (17/08/2026): a reconciliação depois que o código mudou

> O sprint continuou depois da rodada acima. Esta seção é a reconciliação, e ela
> **desfaz uma correção da primeira passada**.

## 9.1 ☠️ A correção do §2.1 estava ERRADA — e é o achado mais caro da sessão

**A cláusula do `acceptance_criteria[0]` — *"hoje aparece `franquia_ia_esgotada`"*
— é VERDADEIRA.** O que estava errado eram os **endereços**.

O código cru chegava ao médico por **`apps/web/components/scribe/recorder.tsx:243`**,
via `toast.error(done.error)` sobre o retorno de `finalizeRecording`
(`lib/actions/scribe.ts:590`). **Três** actions devolvem `AI_QUOTA_ERROR`, não uma:

| Action | Linha | No `HEAD` |
|---|---|---|
| `chooseCapture` | `scribe.ts:232` | tratado |
| `claimPairing` | `scribe.ts:523` | tratado no `page.tsx` |
| **`finalizeRecording`** | `scribe.ts:590` | ☠️ **renderizado CRU** |

⚠️ **E era o pior lugar possível.** Nos outros pontos a franquia barra por
antecipação e a pessoa perde a **opção**; ali ela perde o **trabalho** — gravou a
consulta inteira, apertou finalizar com o paciente já atendido, e recebeu um toast
escrito `franquia_ia_esgotada`.

### ☠️ A lição de método: uma LISTA DE ENDEREÇOS FECHA A BUSCA

O prompt de abertura do sprint listou **três** lugares. **Quatro agentes**
trabalharam por essa lista e **nenhum dos três era o que importava**. Depois, esta
mesma skill conferiu os mesmos três, não os achou, e **declarou a cláusula falsa**
— uma "correção de registro" que quase enterrou o defeito.

**A prova do §2.1 não estava adulterada. Estava INCOMPLETA**: conferia três
endereços e concluía sobre o repositório inteiro.

> **A pergunta que teria achado isso em minutos é "QUEM MAIS PRODUZ ESTE CÓDIGO DE
> ERRO?"** — não "os três pontos foram consertados?". E ela é um `grep` pela
> constante.
>
> **Lista num prompt é PISTA, nunca INVENTÁRIO.** Vale em dobro para correção de
> registro: corrigir um registro é **afirmar sobre o repositório inteiro**, e prova
> parcial não sustenta afirmação total.

Registrada no `AGENTS.md` → "Não repetir", como primeiro item.

**O que continua valendo do §2:** o `page.tsx` de fato **não** imprimia o código no
ramo de franquia (tinha prosa; faltavam a 2ª e a 3ª coisas da D78, entregues), e a
rota `api/deepgram/token/route.ts:33` **está certa** e ficou como está — 402 sem
consumidor no app é design correto de API. ✅ As duas confirmadas.

## 9.2 O que foi implementado depois da primeira passada

| # | O quê | Trava |
|---|---|---|
| **a** | O vazamento acima, consertado — `aiQuotaAfterRecordingMessage()` em `lib/ai-quota-notice.ts`, `toast.warning` (limite de plano é feature, D78), dizendo que **esta gravação não será processada**, mais `onAiQuotaExhausted` levando ao registro manual | `components/scribe/recorder-franquia.test.tsx`, **5 casos** — inclusive "não sugere que a gravação ficou guardada para depois" (D79) e "outro erro do `finalizeRecording` passa inteiro" |
| **b** | ✅ **F3 CONSERTADO — a B357 fecha.** Lease com expiração sobre `AiUsageEvent`, **sem migration** (`lib/scribe-lease.ts`) | `test/scribe-worker-concorrencia.test.ts`, **10 casos**. Medido: paralelo → **ASR 1×, LLM 1×, débito 1** (era 1/2/2) |
| **c** | `ASR_TIMEOUT_SECONDS` foi a **150 e voltou a 90** | ⚠️ **nenhuma linha de teste tocada** — §9.3 |
| **d** | `AuditActionSchema` — opção (a) do dono: docblock corrigido, trava recusada | já registrado na 1ª passada (B368), agora com a razão junto |

**Os dois pontos do lease que alguém vai querer "simplificar" de volta:**

- ☠️ **A tomada fica ACIMA do `try/finally`.** O `finally` apaga o áudio no S3: o
  perdedor passando por ele apagaria o áudio que o **vencedor ainda está
  transcrevendo** — trocaria custo dobrado (dinheiro) por consulta perdida (a do
  paciente).
- ☠️ **O perdedor devolve 409, não 200.** 200 é para "feito" (é o F2); 409 é para
  "ocupado, volte". Com 200 o QStash encerraria a mensagem, e se o vencedor fosse
  abatido pelo runtime na janela de ~60s entre a morte (300s) e o TTL (360s), o
  rascunho **encalharia** sem sweeper nenhum. ⚠️ **Este ponto foi erro de briefing,
  corrigido** — e é por isso que está escrito em três lugares.
- **Fail-open** quando o lease não pode ser avaliado: segue como antes do F3, com
  log alto. O lease é guarda de **custo**, não invariante de segurança; falhar
  fechado trocaria "pagar duas vezes" por "perder a consulta e deixar PHI no
  bucket".

## 9.3 ✅ O `ASR_TIMEOUT_SECONDS` provou a régua do sprint

Foi a **150** e **voltou a 90** no mesmo dia, por decisão do dono. A razão é
aritmética: o orçamento do worker é **280s**; com 150s, 2 × 150 = 300 > 280 e a
**segunda tentativa nem inicia** — o retry sumiria justamente na falha lenta, que
é a que ele existe para cobrir. Com 90: 3 × 90 + 1,5 = **271,5 < 280**.

✅ **E o que isso provou**: o valor mudou **duas vezes sem uma linha de teste
tocada**, porque a trava do adapter afirma que o teto **existe e é finito**
(`maxRetries: 0`), **nunca o valor**. A régua *"travar o mecanismo, não o palpite"*
deixou de ser enunciado e virou exercício.

⚠️ **A dívida permanece inteira** — ninguém cronometrou uma transcrição real de
30–40 min. **B363**, medir antes do sprint 6.

## 9.4 Linhas: três fecham, uma nasce

| Linha | Movimento |
|---|---|
| **B357** | ✅ **fecha** — o lease, com ASR 1×/LLM 1×/débito 1 medidos |
| **B365** | ✅ **fecha** — versionamento do `zyma-prod-storage` **DESABILITADO**; a regra apaga de verdade |
| **B366** | ✅ **fecha** — **existe bucket de dev com as mesmas configurações** |
| **B369** | 🆕 **nasce** 🔵 — a **semântica real do Postgres** para o SQL do lease não está coberta |

**B369, com a razão da recusa junto:** os 10 casos provam a **lógica** contra um
dublê que modela o **resultado** do `ON CONFLICT` — não travamento de linha, não
MVCC, não a ordem em que dois `UPDATE` concorrentes reavaliam o `WHERE`. É
exatamente a camada onde a exclusão mútua acontece. ☠️ **Um teste de banco atrás de
`RUN_DB_TESTS=1` foi avaliado e RECUSADO pelo dono**: `packages/db` já tem **104
testes skipped**, e teste que ninguém roda é **cobertura cega**. A lacuna fica
**nomeada em vez de coberta**.

## 9.5 `BUGS-ABERTOS.md` — regenerado de novo, pelo script

```
python .claude/bugs_abertos.py docs/BUGS.md -o docs/BUGS-ABERTOS.md
```

| | 1ª passada | 2ª passada |
|---|---|---|
| Linhas no total | 294 | **295** |
| **Abertas (com você)** | 37 | **37** |
| **Bloqueadas (esperando terceiro)** | 4 | **2** |
| Fechadas | 253 | **256** |

A aritmética fecha: **+1** linha (B369) · **+3** fechadas (B357, B365, B366) ·
**−2** bloqueadas (as duas de console eram B365 e B366; sobram B25 e B80) ·
abertas ficam em 37 porque a B357 saiu e a B369 entrou.

## 9.6 Suítes — a árvore se moveu de novo

`web` **52 Test Files (51 + 1 skipped) · 541 tests (535 + 6 skipped)** · `core` 45
· 584 · `contracts` 22 · 488 · `admin` 71 · 1204 · `db` 26 (+104 skipped) · `ui`
92. **`pnpm lint --force` 7/7 com 0 cached** (não do cache) · `check-fuso.mjs` ✓ ·
`check-clinical-access.mjs` ✓.

> ☠️ **ERRATA — este parágrafo dizia "`check-types` limpo" e a afirmação era
> MINHA e ERRADA (B371).** Eu rodei `check-types` **por pacote** (`web`, `core`,
> `contracts`) e escrevi "limpo" como se fosse do monorepo. Na raiz: **6
> successful, 8 total · Failed: `site#check-types`** — três `TS2307: Cannot find
> module '@sentry/nextjs'`, por symlink pendurado, **ambiental e anterior ao
> sprint**.
>
> ☠️ **A lição, e ela é irmã da §9.1: "limpo" sem dizer EM QUÊ é afirmação de
> escopo, e escopo não declarado vira escopo inteiro na cabeça de quem lê.** É a
> mesma falha de forma que a lista de endereços — eu medi uma parte e concluí
> sobre o todo, na mesma passada em que cobrava rigor de medição dos outros. Todo
> número de trava daqui para frente sai com o escopo colado nele.

Os **+2 arquivos e +15 casos** contra a 1ª passada (50/526) são exatamente o
`scribe-worker-concorrencia.test.ts` (10) e o `recorder-franquia.test.tsx` (5).

⚠️ **Três números circulam agora, e nenhum é erro**: gates (`core` 44/578, `web`
46/497), 1ª passada (`web` 50/526), fechamento (`web` 52/541). Instantes
diferentes. Os canônicos são os de `suites_no_fechamento`.

## 9.7 Divergência doc↔código que EU achei e resolvi

O docblock de `apps/web/lib/scribe-lease.ts` afirmava que **o perdedor devolve
200** e tratava o encalhe do rascunho como preço aceito — enquanto o worker devolve
**409**. Era a correção do briefing (200 → 409) que não tinha alcançado o segundo
arquivo. **Corrigida**: é reescrita de comentário, escopo do `docs-writer`, e era o
único lugar do repositório ainda afirmando 200.

## 9.8 ❌ O que a segunda passada NÃO fez

- **Não tocou `progress`** — segue `todo`, e quem o move é o `evaluator`.
- **Não commitou nada.**
- **Não rodou as suítes** — os números do §9.6 são do coordenador, medidos com
  árvore estável.
- **Não apagou o §2.1 nem o §4.1**, que estão errados: ficaram com a marca da
  reversão em cima. Apagar esconderia o erro mais instrutivo desta sessão.
- **Não editou os relatórios dos quatro gates irmãos**, nem o do `testar-sistema:falhas`
  que ainda diz "F3 aberto" — está certo para o instante em que foi escrito, e a
  SPEC registra que o F3 entrou depois.
- **Não numerou as decisões do lease como `D81`/`D82`.** Elas estão em
  `decisoes_de_implementacao_do_lease`, no `.json`. **Promovê-las a `D*` é decisão
  do dono.**

---

# §10 — TERCEIRA PASSADA: o que a avaliação do `evaluator` devolveu

> O `evaluator` **APROVOU**, e o `progress` está `done`. ⚠️ **Este `done` é
> aprovação por avaliação, não decisão do dono** — a distinção que o sprint 2
> ensinou, e que está escrita no `AGENTS.md` e no `.json`. **O `progress` foi
> movido por ele; este gate não o tocou em nenhuma das três passadas.**

## 10.1 Três linhas novas, e as três são a mesma família

☠️ **B370, B371 e B372 apontam todas para o REGISTRO afirmando mais do que o
código sustenta** — a família do B352/B100/D80. Desta vez ela pegou o próprio gate
que existe para evitá-la.

| ID | O quê | Por que é bug e não curiosidade |
|---|---|---|
| **B370** 🔵 doc | `aiQuotaWarning`: apagar só `limit === null \|\|` deixa a suíte **inteira verde**, porque `null <= 0` é `true` (conferido). Quem segura o critério 4 é `limit <= 0` | O docblock gasta **seis linhas** sob *"☠️ UMA FUNÇÃO, UMA DECISÃO"* defendendo justamente a cláusula que **não** carrega o peso. O critério 4 continua 🟢 — é dívida de **registro** |
| **B371** 🟡 ambiente | `pnpm check-types` da raiz: **6 successful, 8 total · Failed: `site#check-types`**, três `TS2307: Cannot find module '@sentry/nextjs'`. Causa: **symlink pendurado** para um alvo de install de 04/08 que não existe mais | ☠️ **A afirmação errada foi MINHA** — ver §10.2 |
| **B372** 🔵 teste | `zonedNextMonthStart` (`packages/core/src/time/sao-paulo.ts:211`): trocar a delegação por `Date.UTC(y, m, 1, 3)` — o que a **D77** proíbe — passa reto por `core` 584 **e** por `check-fuso.mjs` | **Segundo ponto com a forma da D80, e nasceu NESTE sprint.** A D80 é decisão registrada; este não tem registro nenhum. ⚠️ **Guardar ou registrar é decisão do dono** — a linha não afirma que está coberto |

## 10.2 ☠️ O `check-types` — a segunda afirmação minha derrubada nesta sessão

Eu rodei `check-types` **por pacote** (`web`, `core`, `contracts`) e publiquei
**"check-types limpo"** como se fosse do monorepo. Reconferido por mim na raiz:

```
pnpm check-types  →  Tasks: 6 successful, 8 total · Failed: site#check-types
```

**O certo, e é isto que passou a estar publicado:** limpo em `web`, `core`,
`contracts` e `admin`; **`site` reprova**, por dependência quebrada **ambiental e
anterior a este sprint** (`apps/site` não tem uma linha tocada aqui).

> ☠️ **A lição, irmã da §9.1: "limpo" sem dizer EM QUÊ é afirmação de escopo, e
> escopo não declarado vira escopo inteiro na cabeça de quem lê.** As duas falhas
> desta sessão têm a mesma forma — **medi uma parte e concluí sobre o todo**: na
> §9.1 foram três endereços virando "o repositório"; aqui, três pacotes virando "o
> monorepo". E cometi a segunda na mesma passada em que cobrava rigor de medição
> dos outros. **Todo número de trava sai com o escopo colado nele.**

Corrigido em: `suites_no_fechamento` no `.json`, o espelho `.md`, o `Estado atual`
do `AGENTS.md` e o §9.6 acima. ⚠️ **Dois relatórios de gate de outros agentes**
(`3-acessibilidade.md`, `3-conserta-design-ruim.md`) ainda dizem "check-types e
lint limpos" sem escopo e **não foram reescritos** — relatório é instantâneo de
quem o rodou. Os dois `3-testar-sistema-*` estão **certos**: dizem
`pnpm --filter web/core check-types`, com o escopo explícito.

## 10.3 B359 — arbitrada, e o que importa é a MEDIDA, não o número

Três contagens circulavam: gate de a11y **9 de 54**, eu **14 de 63**, `evaluator`
**21 de 74**. ✅ **Arbitrada pelo coordenador: 14 sem `aria-hidden`, de 67**, com a
medida declarada — *componente importado de `lucide-react`, filho direto de
`<Alert>`*.

⚠️ **As três divergiam por DEFINIÇÃO, não por erro de contagem** — e é por isso que
a B359 passou a carregar a medida escrita junto do número. Sem ela, a quarta
contagem diverge de novo. **Os relatórios de gate não foram reescritos.**

## 10.4 `BUGS-ABERTOS.md` — regenerado pelo script

```
python .claude/bugs_abertos.py docs/BUGS.md -o docs/BUGS-ABERTOS.md
```

| | 2ª passada | 3ª passada |
|---|---|---|
| Linhas no total | 295 | **298** |
| **Abertas (com você)** | 37 | **40** |
| **Bloqueadas** | 2 | **2** |
| Fechadas | 256 | **256** |

Aritmética: **+3** linhas, as três abertas (B370, B371, B372). Nada fechou nem
desbloqueou nesta passada.
