# Gate `testar-sistema:falhas` — sprint 4 da `SPEC-ICP-CERTILLION` (3ª rodada)

> Rodado em **29/08/2026** · alvo **`feat/icp-s4-assinar-de-verdade`**, HEAD
> **`866e54e`** · modo **full** · agente `qa-tester`.
>
> **3ª RODADA.** A 1ª (`…-falhas.md`, HEAD `31181c2`) reprovou com quatro 🔴; a
> 2ª (`…-falhas-rerun.md`, HEAD `437b3d6`) reprovou com um 🔴 novo, o **N2**.
> Este relatório vale contra `866e54e` e **refaz as medições do zero**.
>
> ⛔ **Rodada SÓ DE LEITURA.** Outros gates liam a mesma árvore em paralelo.
> Não houve `git worktree`, `git stash`, `git checkout`, mutação de fonte nem
> `taskkill`. Todas as sondas moram **fora do repositório**, no scratchpad da
> sessão. `git status --porcelain` vazio no início e no fim; HEAD `866e54e` nos
> dois instantes. O único arquivo escrito no repo é este.
>
> A pergunta deste gate continua não sendo *"funciona?"* — é **"como quebra, e
> quem paga?"**. Aqui quem paga é o médico: na Certillion não há sandbox (R2), o
> PDF assinado não se reescreve (invariante 6), não se apaga (invariante 4) e
> não tem backfill (D56).

## 🔴 VEREDITO: REPROVADO

**O N2 fechou** — os dois cenários que o provaram (`[P7]` e `[Q3]`) foram
refeitos pela fronteira das actions e agora dão verde. O bloqueio é a **resposta
à pergunta 4 do pedido**, e ela é afirmativa: a decisão por lista de códigos
**abriu porta**, e por ela passa a MESMA invariante que o N2 fechou —
com uma assinatura ICP-Brasil **já paga**.

| # | cenário | veredito |
|---|---|---|
| **N2** | as duas travas discordavam por 8 min; o deadline destravava a entry | 🟢 **fechado** — remedido em 3 frentes (`R1`, `R2`, `R3`) |
| **N2-custo** | o conserto criou entry presa? | 🟡 **sim, por até 10 min** — medido, limitado, sem gesto de destrave |
| **N4** | **falha DEPOIS do passo cobrado, com código fora da lista: a entry é destravada, o texto é editado, e a assinatura paga POUSA atestando a versão anterior** | 🔴 **medido ponta a ponta, pelas actions, contra o Postgres** |
| **N4b** | a trava de inventário é derivada dos exports de **um** módulo; o domínio real é maior | 🔴 **20 classes de erro invisíveis para ela**, 7 alcançáveis depois da cobrança |
| **F5** | `BAIXADA` gravado antes de o PDF ser guardado | 🟡 **mantido** — e agora medido **pela action** `lerResumoDoLote` |
| **F6** | `signDocument` sem `comDeadline`; nenhum `AbortSignal` | 🟡 **mantido, inalterado** |
| **F7** | botões individuais com trava de estado | 🟡 **mantido** — o arquivo mudou, mas por a11y/contraste, não pela trava |
| **N1 · N3** | (2ª rodada) | 🟡 **inalterados** — não remedidos aqui, ver "o que este gate não afirma" |
| 🔵 CI | as travas de cobrança dobrada não rodavam no CI | 🟢 **fechado** — Postgres 17, `RUN_DB_TESTS=1`, papel `zyma_app` conferido |

**Vermelho de ASSERÇÃO: 4 · vermelho de EXPLOSÃO: 0.** Os quatro chegaram à
asserção e leram a propriedade falsa, nas **três** execuções do arquivo. **Dois
erros de INSTRUMENTO meus** morreram antes de virar veredito — os dois estão
descritos abaixo, e nenhum produziu número neste relatório.

---

## O instrumento, antes do código

### ☠️ A sonda da 2ª rodada NÃO PODIA ser reusada — e isso quase virou 🔴 falso

Na 2ª rodada eu simulei o `finally` de `signProntuario` chamando
`liberarTravaDaAssinatura` **à mão**. O conserto do N2 pôs uma **condição**
dentro da action (`signature.ts:1097`, `if (!assinaturaPodePousar)`). Repetir a
sonda antiga mediria a **minha cópia** do `finally` — que é o código
defeituoso — e devolveria o mesmo vermelho sobre um conserto que funciona. É a
família *cópia de regra*, a mesma que já me mordeu na 1ª rodada com o SQL da
trava.

**A bancada desta rodada é outra**: ela importa as **actions reais**
(`signProntuario`, `editEntryWithinWindow`, `lerResumoDoLote`) e fala com o
**Postgres real** (`withTenant` REAL). O dublê cobre só o mundo de fora — o port
do provedor, o storage, o `renderProntuarioPdf`, o `revalidatePath` e o `prisma`
global (este último **apenas** pelo CRM do médico, que não é o objeto da
medição). O `UPDATE` condicional das duas travas é resolvido **pelo banco**, não
por um dublê em memória — e a razão está na história: o dublê deste repositório
já reproduziu o código defeituoso uma vez neste mesmo sprint.

### Os dois erros de instrumento, declarados

1. **`vi.doMock("@repo/db")` registrado sob uma chave que a action nunca
   consultava.** O especificador é resolvido **a partir do arquivo que chama**, e
   a sonda mora fora do repositório: o dublê respondia certo para mim e a action
   lia o `prisma` REAL. Sintoma: `"Cadastre seu CRM antes de assinar"` num
   caminho feliz — um 🔴 perfeito e completamente falso. Resolvido com alias
   ABSOLUTO no config (`@repo/db`, `@repo/core`, `@repo/core/adapters`,
   `next/cache`), que faz as duas resoluções coincidirem.
2. **`vi.doMock` não é desfeito por `vi.resetModules()`.** O `SIGNATURE_TIMEOUT_MS`
   de 40 ms do caso do N2 vazava para os casos seguintes, que morriam com
   `SignatureDeadlineError` **antes** de chegar ao passo cobrado. Sintoma:
   `chamadas=subir`, `cobranças=0`, e a âncora do N4 acusando "o passo cobrado
   não rodou". Resolvido reafirmando o valor de produção em toda bancada.

⚠️ Os dois se manifestaram como vermelho **do alvo**. Se eu tivesse parado no
primeiro sintoma, este relatório teria dois achados inventados.

### Âncoras que provam que a bancada discrimina

```
[R0] ok=true · cobranças=1 · icpSignedAt=true · signedPdfKey=true
     · carimbo=null · edição depois=recusada
```

O caminho feliz atravessa inteiro: assina, cobra **uma** vez, grava a assinatura
na entry, **libera** a trava e passa a recusar a edição pelo ICP. Sem esta
âncora, uma bancada que recusasse tudo "provaria" qualquer trava.

E a âncora oposta, dentro do `[R2]`: com carimbo de 24 h a edição **é aceita** —
senão eu estaria medindo uma bancada que recusa por outro motivo.

### Papel e banco (B425 · B443)

`packages/db/.env`: `DATABASE_URL` sob **`zyma_app`**, endpoint
`ep-falling-mouse-ac8j4kxb` (**dev**); o bloco `#Prod` segue comentado. A
`DIRECT_URL` (`neondb_owner`) **não foi usada em medição nenhuma**. Todo
`deleteMany` das sondas leva `where`. Ao fim: `[LIMPEZA] orgs da sonda antes do
delete: 1 → 0`.

---

## Baseline — a âncora anti-vácuo deste gate

Medido por mim, **em série** (B379), no HEAD `866e54e`:

| suíte | comando | arquivos | passa | falha | skip | exit |
|---|---|---|---|---|---|---|
| `apps/web` | `pnpm --filter web test` | 129 (+11 skip) | **2055** | 0 | 104 | **0** |
| `@repo/core` | `pnpm --filter @repo/core test` | 74 | 973 | 0 | 0 | **0** |
| `@repo/contracts` | `pnpm --filter @repo/contracts test` | 28 | 611 | 0 | 0 | **0** |
| `@repo/db` | `RUN_DB_TESTS=1 pnpm --filter @repo/db test` | 28 | **263** | 0 | 0 | **0** |

E o paralelo, uma vez: `pnpm test` → **7/7, exit 0** (6 de 7 vindos do cache do
turbo, `web` executado: 2055).

⚠️ **A contenção do Neon NÃO aconteceu nesta rodada.** O
`packages/db/test/verificacao-publica.rls.test.ts` — que na 2ª rodada reprovou
pela **própria guarda de instrumento** ("o pooler trocou de backend entre as
duas sondas") — passou junto com os outros 262, **com o endpoint `-pooler` no
`DATABASE_URL`**. Ou seja: a guarda dispara sob disputa, não pelo pooler em si.
263/263, exit 0. Não há vermelho de contenção para classificar nesta rodada.

### As travas do sprint, isoladas

```
$ RUN_DB_TESTS=1 npx vitest run test/assinatura-concorrencia.db.test.ts     # 23/23 exit 0
$ RUN_DB_TESTS=1 npx vitest run test/assinatura-trava-da-corrida.db.test.ts #  7/7  exit 0
$ RUN_DB_TESTS=1 npx vitest run test/assinatura-resumo-do-lote.db.test.ts   #  9/9  exit 0
$ npx vitest run test/assinatura-tetos-das-travas.test.ts \
                 test/assinatura-trava-da-corrida.test.ts                   # 44/44 exit 0
```

### 🟢 O 🔵 da 2ª rodada FECHOU — o CI roda as travas de banco

`.github/workflows/ci.yml` agora sobe `postgres:17`, aplica as migrations, dá
LOGIN ao papel **`zyma_app`**, **confere que ele não ignora o RLS**, e roda
`pnpm --filter web test` com `RUN_DB_TESTS: "1"`. O `admin` roda sem a flag, e a
exceção está escrita no próprio workflow. A proteção contra cobrança dobrada
deixou de depender de quem lembra de exportar a variável.

---

## 1. O N2 fechou? — 🟢 SIM, remedido em três frentes

### 🟢 `[R1]` — o antigo `[P7]`, refeito pela fronteira das actions

O provedor pendura, o **nosso** deadline estoura, a action responde ao médico —
e a pergunta é se a edição volta a ser aceita.

```
[R1] action.ok=false
     · antes do deadline a edição era recusada? true      ← ÂNCORA
     · DEPOIS do deadline? recusada ✅
     · carimbo no deadline=DE PÉ
     · cobranças=1 · linha=BAIXADA/tx-1
     · icpSignedAt=null · conteúdo={"queixaPrincipal":"texto ORIGINAL"}
 ✓ R1 [P7 refeito]: estourado o DEADLINE, a edição continua RECUSADA
```

A âncora está na primeira coluna. As duas perguntas de saída são feitas pelas
actions REAIS — `editEntryWithinWindow` e a leitura da coluna pelo Postgres —,
não por uma cópia do predicado. **Ponteiro, não cópia.**

### 🟢 `[R2]` — o antigo `[Q3]`: aos 130 s as duas travas dizem a MESMA coisa

Era este o coração do N2: aos 130 s a trava da COBRANÇA recusava e a da EDIÇÃO
aceitava.

```
[R2] aos 130 s → edição=recusada
     · segunda aba=recusada (item_recusado) · cobranças=0
     · ÂNCORA carimbo de 24 h → edição=aceita ✅
 ✓ R2 [Q3 refeito]: aos 130 s as duas travas dizem a MESMA coisa
```

A janela de 8 minutos **não existe mais**. E existe pelo motivo certo:
`TRAVA_DA_EDICAO_MS` é **alias** de `TRAVA_DO_ATO_COBRADO_MS`
(`trava-da-assinatura.ts:91`), não um segundo literal com o mesmo valor — não há
como divergirem na próxima edição de um dos lados, que é exatamente como a
janela nasceu.

### 🟢 `[R3]` — a faixa inteira, e a metade oposta

```
[R3] 1s=recusada · 119s=recusada · 121s=recusada · 300s=recusada
     · 599s=recusada · 601s=ACEITA · 900s=ACEITA
 ✓ R3: a entry abandonada fica INEDITÁVEL até o teto — e a fronteira é 600 s
```

Não existe instante entre 0 e 600 s em que as duas discordem, e passado o teto a
entry solta. As idades são **literais**, não derivadas da constante sob teste
(a doença do M07).

✅ **Declaro o N2 fechado.** As três medições são minhas, pela fronteira das
actions, contra o banco de verdade, e reproduzidas em três execuções idênticas.

---

## 2. O conserto criou entry presa? — 🟡 SIM, por até 10 min. Limitado, e sem gesto

Resposta direta à pergunta 2 do pedido, e o custo é REAL — só não é ilimitado.

**O que mudou**: até o conserto, um processo morto deixava a entry ineditável por
**120 s** (e inassinável por 600 s). Agora ineditável **e** inassinável pelos
mesmos **600 s**. O custo novo é de **+8 minutos de texto que não se corrige**.

**Quem destrava**: medido por varredura — os **únicos** dois escritores de
`ProntuarioEntry.signingStartedAt` em todo o `apps/web` são
`tomarTravaDaAssinatura` (`trava-da-assinatura.ts:141`, que **rouba** carimbo
vencido) e `liberarTravaDaAssinatura` (`:203`, condicional ao dono).

```
$ grep -rn "signingStartedAt" apps/web --include=*.ts --include=*.tsx | grep -v test/
   → 2 escritas, ambas em lib/trava-da-assinatura.ts
```

**Não há cron, job, rota de suporte nem botão** que limpe o carimbo. O destrave é
**exclusivamente** a expiração do teto, pelo predicado de quem chega depois. É
autocurável e limitado — mas **por espera**, nunca por gesto.

**E o que o médico lê nesses 10 minutos é falso**, nas duas telas:

- edição: *"Este prontuário está sendo assinado digitalmente agora."* — ninguém
  está: o processo morreu.
- assinatura: *"Este prontuário já está sendo assinado agora (talvez em outra
  aba)."* — idem.

🟡 e não 🔴 porque o desenho **é** o que a decisão do dono escolheu (paciência
contra assinatura irreversível), o teto tem trava própria (≤ 30 min) e o estado
se resolve sozinho. O que falta é honestidade de texto e um gesto — não é uma
invariante quebrada.

---

## 3. 🔴 A PORTA QUE A LISTA DE CÓDIGOS ABRIU (achado N4)

**Este é o achado que bloqueia o `done` sozinho.** Ele responde à pergunta 4 do
pedido, e a resposta é sim.

### O mecanismo, em uma frase

`assinaturaAindaPodePousar` (`signature-attempt.ts:557`) decide por uma lista de
**dois códigos** (`:546`). Mas *"a assinatura ainda pode pousar"* não é um
predicado sobre a CLASSE do erro — é sobre **onde** o fluxo estava quando ele
aconteceu. Depois de `requestSignature` voltar, **qualquer** exceção deixa uma
assinatura paga que ainda pode pousar, e nenhuma delas tem código na lista.

### 🔴 `[R4]` — falha no download, já cobrado: a entry é destravada e o texto muda

```
[R4] action.ok=false · cobranças=1 · linha=ASSINADA/tx-1
     · carimbo depois da falha=null
     · a tela mostra assinado? icpSignedAt=null
     · EDIÇÃO=ACEITA 🔴
× 🔴 a entry foi destravada com uma assinatura JÁ PAGA que ainda pode pousar:
     expected null not to be null
```

As âncoras estão dentro do caso, e são duas: `cobranças=1` (o passo caro
ACONTECEU) e `transactionId` não-nulo na linha (a prova FICOU). Sem elas, isto
mediria uma falha barata.

### 🔴 `[R4c]` — e com o erro que o PRÓPRIO fornecedor documenta

Para não medir um erro escolhido por mim, o mesmo cenário com o código que
`throwFromStatus` (`certillion-signature.ts:498`) produz para o **301 TIMEOUT**,
que o kit do fornecedor documenta como erro real:

```
[R4c] cobrancas=1 · linha=ASSINADA/tx-1 · carimbo=null · EDICAO=ACEITA 🔴
× 🔴 `signature.timeout` destrava a entry com a assinatura paga ainda podendo pousar
```

### 🔴 `[R4b]` — e a retomada POUSA: o prontuário fica assinado atestando o texto ANTERIOR

A sequência inteira, num run só, pelas actions:

```
[R4b] 2ª action.ok=true · cobranças TOTAIS=1
      · icpSignedAt=PREENCHIDO · signedPdfKey=PREENCHIDO
      texto no registro AGORA   = {"queixaPrincipal":"texto CORRIGIDO pelo médico"}
      texto que a assinatura ATESTA = PDF::{...:"texto ORIGINAL"}
× 🔴 a assinatura ICP-Brasil atesta o texto de ANTES da correção
```

1. O download falha depois da cobrança. A linha fica `ASSINADA/tx-1`.
2. A entry é **destravada**, e `icpSignedAt` é nulo — a tela diz **não
   assinado**. O gesto seguinte é o que a própria frase de erro induz.
3. O médico corrige a nota. **A edição passa.**
4. Ele clica em assinar de novo. `pdfKey` continua na entry, então o PDF **não é
   regerado**: a action relê os bytes ANTIGOS do storage, o `sourceSha256` é o
   mesmo, a linha da 4.1 é reencontrada com `transactionId` e a execução é uma
   **retomada pura** — não cobra de novo (`cobranças TOTAIS=1`, correto) e
   **grava `icpSignedAt` e `signedPdfKey`**.
5. Fim: o prontuário consta **assinado por ICP-Brasil**, e o PDF assinado atesta
   o texto de antes da correção.

### Por que isto é a MESMA invariante do N2

É a frase do docblock de `packages/core/src/assinatura/trava.ts`, palavra por
palavra: *"a assinatura passa a atestar uma versão que não existe mais"*. Não se
reescreve (invariante 6), não se apaga (invariante 4), não tem backfill (D56).

⚠️ **O que muda em relação ao N2**: ali o custo era **dinheiro e** documento
errado. Aqui **não há segunda cobrança** — o custo é só o documento errado. Não é
menor: é um registro clínico assinado que diverge do prontuário, e ele é
irreversível.

### 🔴 `[N4b]` — a trava de inventário não cobre o domínio

A varredura de `assinatura-tetos-das-travas.test.ts` é **derivada dos exports**,
que é a forma certa. Mas ela pergunta a **um** módulo, e o `catch` de
`signProntuario` recebe erro do caminho inteiro:

```
[INV] a varredura enxerga 3 classes: signature.rate_limited,
      signature.deadline, signature.prova_perdida
[INV] o @repo/core publica 20 classes com código; 20 delas são INVISÍVEIS
      para a varredura
[INV] das que o adapter pode lançar no DOWNLOAD (já cobrado), o predicado responde:
   SignatureTimeoutError          (signature.timeout)             → podePousar=false · na varredura? NÃO
   SignatureError                 (signature.failed)              → podePousar=false · na varredura? NÃO
   SignatureAuthExpiredError      (signature.auth_expired)        → podePousar=false · na varredura? NÃO
   SignatureDocumentRejectedError (signature.document_rejected)   → podePousar=false · na varredura? NÃO
   SignatureCertificateInvalidError (signature.certificate_invalid) → podePousar=false · na varredura? NÃO
   SignatureRejectedError         (signature.rejected)            → podePousar=false · na varredura? NÃO
   SignatureNoCreditsError        (signature.no_credits)          → podePousar=false · na varredura? NÃO
× 🔴 não há classe fora do alcance da varredura: expected 20 to be +0
```

A promessa do docblock — *"um `DomainError` novo exportado por este módulo nasce
vermelho"* — é **verdadeira e cumprida**. O problema é o escopo: a classe nova
que abre a porta não nasce em `@/lib/signature-attempt`, nasce em
`@repo/core/errors.ts`, e ali a varredura não olha. Ela guarda 3 de 23.

### ☠️ E a suíte do repositório PRENDE a porta aberta

`apps/web/test/assinatura-trava-da-corrida.test.ts`, no bloco *"a entry nunca
fica presa"*, tem três classes de falha — e a terceira é **"exceção depois de a
assinatura ter voltado (o download)"**, com dois casos que **afirmam** o
comportamento que acabo de medir como defeito:

```
✓ exceção depois de a assinatura ter voltado (o download) — destrava a entry @spec:AC-4.2.3
✓ exceção depois de a assinatura ter voltado (o download) — e a edição volta a ser aceita @spec:AC-4.2.3
```

Os dois passam, e passam **corretamente sobre o código atual**. O que eles
carregam é uma premissa não examinada: que "a assinatura acabou" e "a nossa
execução acabou" são a mesma coisa. Na terceira classe elas não são — a
assinatura foi **paga** e a prova está na linha. **Um teste que afirma o defeito
é pior que teste nenhum**, porque o próximo conserto nasce vermelho.

⚠️ **O que NÃO afirmo**: não observei o provedor real falhando no download. O que
está medido é que, QUANDO isso acontece, o resto da sequência acontece — e as
três origens que produzem esse estado (exceção crua, `signature.timeout` do
fornecedor, e a falha da nossa própria gravação) estão todas no caminho normal,
não num canto exótico.

### O conserto (descrito, não aplicado — rodada só de leitura)

Não prescrevo a forma; a decisão é do coder e do `A*`. O que a medição sustenta é
que **o predicado está no eixo errado**: ele pergunta *"que erro foi?"* quando a
pergunta é *"o passo cobrado já voltou?"* — e essa resposta já existe, tipada,
dentro de `assinarComRetomada`: o `EstadoDaCobranca` (`estado.cobrada`).

Dois caminhos que fecham:

1. **Inverter o default**: a entry NÃO é liberada quando a cobrança aconteceu,
   qualquer que seja o erro; a lista passa a ser de exceções conhecidas ANTES da
   cobrança (`signature.rate_limited`, `signature.in_flight`) — fail-closed em
   vez de fail-open. O domínio some junto com a lista.
2. **Propagar o estado**: `assinarComRetomada` já sabe se cobrou; fazer esse
   fato subir (num campo do erro, ou num erro de domínio próprio) faz a action
   decidir com o dado, e não com um proxy dele.

⚠️ **E os dois casos da suíte precisam mudar junto** — hoje eles travam o
contrário.

---

## 4. Os 🟡 da 2ª rodada

### 🟡 F5 — mantido no mecanismo, e agora medido PELA ACTION

O mecanismo não foi tocado: `registrarDownload` grava `BAIXADA`
(`signature-attempt.ts:372`) **dentro** de `assinarComRetomada`, e quem guarda o
PDF é o chamador, depois. Na 2ª rodada eu li a regra de contagem no código
(`signature.ts:569`); agora ela foi **executada**:

```
[R5] linha=BAIXADA · entry.icpSignedAt=null · entry.signedPdfKey=null
     · RESUMO DO LOTE: assinados=1 falharam=0 naoTentados=0
× 🔴 o resumo conta como ASSINADO um prontuário sem assinatura nenhuma na entry
```

Depois do deadline, a action `lerResumoDoLote` responde **"1 de 1 assinado"**
sobre um prontuário cuja entry não tem `icpSignedAt` nem `signedPdfKey`. É
exatamente a pergunta que o docblock da própria função manda fazer (*"isto é
verdade no instante em que é escrito?"*, B432/D68) — e a resposta neste estado é
não.

**O teste novo (`assinatura-resumo-do-lote.db.test.ts`, 9/9 verde) é bom e não
fecha isto.** Ele grava os status **à mão** (`gravarTentativa({… status:
"BAIXADA"})`) e prova as regras de contagem, inclusive que `ASSINADA` não conta.
O que ele não pode perguntar é se um `BAIXADA` **pode existir** sem PDF guardado
— e pode. O F5 era o vácuo do AC-4.3.3; ganhou trava para a contagem e continua
sem trava para a **verdade** do status.

🟡 e não 🔴: continua não gastando dinheiro novo. Mas a severidade encolheu de
novo pelo mesmo motivo da 2ª rodada — no estado do deadline ninguém vai retentar,
porque a tela do lote diz que está pronto.

### 🟡 F6 — mantido, inalterado, e agora com uma consequência a mais

```
$ grep -n "comDeadline\|AbortSignal\|AbortController\|signal:" \
    apps/web/lib/actions/signature.ts apps/web/lib/signature-attempt.ts \
    apps/web/lib/signature.ts packages/core/src/adapters/certillion-signature.ts
apps/web/lib/actions/signature.ts:777:function comDeadline<T>(…)
apps/web/lib/actions/signature.ts:980:    … = await comDeadline(   ← só signProntuario
(nenhum AbortSignal / AbortController em lugar nenhum)
```

Idêntico à 2ª rodada. O caminho do DOCUMENTO não tem teto nosso, e o abort foi
**recusado pelo dono** com razão registrada (se o POST chegou, a cobrança
aconteceu). A consequência nova: a âncora
`expect(SIGNATURE_TIMEOUT_MS).toBeLessThan(TRAVA_DA_EDICAO_MS)` guarda uma
relação que, no caminho do documento, compara o teto com um deadline que ali
**não é aplicado**. Segue 🟡 e segue sendo o mesmo item de triagem do N1.

### 🟡 F7 — mantido; o arquivo mudou por outro gate

`components/scribe/signature-panel.tsx` mudou (45 linhas), mas as duas mudanças
são de **acessibilidade e contraste** — `peer-disabled:opacity-100` no rótulo e
`aria-label` com o rótulo do artefato. A trava dos botões individuais continua
`disabled={loteEmCurso}` + `loading={busy === …}`: estado de React, e a janela do
**mesmo tick** segue aberta. A metade cara continua fechada pela trava do ato
cobrado (23/23 em `assinatura-concorrencia.db.test.ts`). Sem mudança de veredito.

---

## Sobre o que este gate NÃO afirma

- **Não rodei `lint`, `check-types` nem `build`** — foram medidos por quem abriu
  esta rodada (todos exit 0) e não são escopo deste gate.
- **Não remedi o N1 nem o N3** da 2ª rodada. Eles não foram endereçados por este
  lote e as medições daquele relatório continuam valendo; o N1 segue amarrado ao
  mesmo conserto do F6.
- **Não medi carga (k6).** Sem PRD de produto não há pico com lastro. O único
  teto numérico existente (`TETO_DE_ASSINATURAS`, 20/5 min) tem trava própria —
  10 casos verdes em `signature-quota.test.ts`. ⚠️ Dívida conhecida e não medida
  aqui: `rateLimit` é em MEMÓRIA e a app roda em serverless.
- **Não medi o AC-4.2.1** (homologação com validador externo): é `:manual` e está
  travado pela D78.
- **Não observei o provedor real** — nem demorando além do deadline (premissa do
  N1/N2), nem falhando no download (premissa do N4). Os três estão declarados
  como premissa em cada achado.
- **Não medi** o que aconteceria se a edição invalidasse o `pdfKey`. Pela medição
  `[P3c]` da 2ª rodada (conteúdo diferente abre linha nova e cobra na hora), o
  provável é que o N4 vire **segunda cobrança** em vez de documento errado — mas
  isso é dedução sobre um código que não existe, e não escrevo número sobre ela.
- **Não consertei nada, não toquei em `progress`**, e não escrevi nenhum arquivo
  fora de `docs/gates/`.

---

## Achados propostos para o `BUGS.md`

⚠️ Proposta minha; quem abre ID é a triagem.

| # | sev | uma linha |
|---|---|---|
| N4 | 🔴 | falha DEPOIS do passo cobrado com código fora da lista (download, `301 TIMEOUT`, gravação nossa) destrava a entry; o médico corrige o texto e a retomada POUSA uma assinatura ICP-Brasil que atesta a versão anterior. Sem segunda cobrança, e irreversível |
| N4b | 🔴 | a trava de inventário é derivada dos exports de **um** módulo (3 classes) enquanto o `catch` da action recebe as **20** do `@repo/core` — 7 delas alcançáveis já cobrado. E dois casos de `assinatura-trava-da-corrida.test.ts` **afirmam** o comportamento defeituoso |
| N2-custo | 🟡 | entry abandonada fica ineditável **e** inassinável por até 10 min, sem gesto nenhum de destrave, e as duas frases mostradas nesse intervalo ("está sendo assinado agora") são falsas |
| F5 | 🟡 | `BAIXADA` gravado antes de o PDF ser guardado: medido pela action, `lerResumoDoLote` responde "1 de 1 assinado" sobre entry sem `icpSignedAt` nem `signedPdfKey` |
| F6 | 🟡 | `signDocument` sem `comDeadline` e sem abort — inalterado; a trava da relação dos 10 min é vazia para o caminho do documento |
| F7 | 🟡 | janela do mesmo tick nos botões individuais (ruído de UI; a metade cara está fechada) |
| N1 · N3 | 🟡 | inalterados desde a 2ª rodada — ver `…-falhas-rerun.md` |

## Atualizações de SPEC / doc que este gate propõe

1. **Corrigir os dois casos de `assinatura-trava-da-corrida.test.ts`** (bloco *"a
   entry nunca fica presa"*, classe *"exceção depois de a assinatura ter
   voltado (o download)"*): hoje eles travam o defeito do N4.
2. **Criterion novo na 4.2**, complementando o que o N2 introduziu — *"a entry só
   é liberada quando NENHUMA assinatura paga pode mais pousar sobre ela; quem
   decide é o estado da COBRANÇA, não a classe do erro."* O AC-4.2.2 cobra a
   recusa da segunda assinatura, o AC-4.2.3 cobra que a entry não fique presa;
   nenhum cobra o eixo do N4.
3. **Estender a trava de inventário** para as classes de `@repo/core` que o
   adapter lança — ou trocá-la por uma trava sobre o EIXO (cobrou/não cobrou),
   que não tem domínio para enumerar.
4. **Regra permanente candidata ao `AGENTS.md`** — *lista de códigos de erro é
   partição de um conjunto ABERTO: use-a para exceções conhecidas, nunca para
   decidir o caminho seguro. O default de uma trava de artefato é NÃO soltar.*
   Lastro: N4 medido, e o N2 medido na 2ª rodada.
5. **Corrigir o docblock de `assinaturaAindaPodePousar`** — ele afirma que a lista
   cobre "os desfechos em que a assinatura ainda pode pousar". Cobre dois deles.
6. **Trava de verdade para o `BAIXADA`** (F5): hoje o `assinatura-resumo-do-lote`
   prova a contagem sobre status gravados à mão, e nada prova que o status é
   verdadeiro no instante em que é escrito.
7. **Frase e gesto para a entry travada** (N2-custo): o texto mostrado nos 10 min
   precisa admitir que a assinatura pode ter morrido, e alguém precisa poder
   destravar.

---

## Como reproduzir

⛔ **Rodada só de leitura**: as sondas moram fora do repositório e não devem
entrar nele. O config e os arquivos estão em `…/scratchpad/g4b/`
(`vitest.gate.config.ts`, `r3-porta.probe.ts`, `r3-inventario.probe.ts`,
`stub-next-cache.ts`, mais as cinco sondas da 2ª rodada).

```bash
# baseline (em série — B379)
pnpm --filter web test                       # 129 arquivos · 2055 · exit 0
pnpm --filter @repo/core test                # 973 · exit 0
pnpm --filter @repo/contracts test           # 611 · exit 0
RUN_DB_TESTS=1 pnpm --filter @repo/db test   # 263 · exit 0 (com -pooler)
pnpm test                                    # 7/7 · exit 0

# as travas do sprint, ISOLADAS (⛔ RUN_DB_TESTS=1, papel zyma_app — B425·B443)
cd apps/web
RUN_DB_TESTS=1 npx vitest run test/assinatura-concorrencia.db.test.ts      # 23/23
RUN_DB_TESTS=1 npx vitest run test/assinatura-trava-da-corrida.db.test.ts  #  7/7
RUN_DB_TESTS=1 npx vitest run test/assinatura-resumo-do-lote.db.test.ts    #  9/9
npx vitest run test/assinatura-tetos-das-travas.test.ts \
                test/assinatura-trava-da-corrida.test.ts                   # 44/44

# as sondas deste gate (actions REAIS + Postgres REAL)
RUN_DB_TESTS=1 npx vitest run --config <scratchpad>/g4b/vitest.gate.config.ts r3-porta
#   → 4 passam (R0 R1 R2 R3) · 4 vermelhos de ASSERÇÃO (R4 R4b R4c R5)
RUN_DB_TESTS=1 npx vitest run --config <scratchpad>/g4b/vitest.gate.config.ts r3-inventario
#   → 1 vermelho de ASSERÇÃO (20 classes fora do alcance da varredura)
```

**Determinismo**: o `r3-porta` foi executado **três vezes** e devolveu os mesmos
4 vermelhos, nas mesmas asserções, com as mesmas mensagens. Pelo critério do
repositório — asserção errada falha **sempre e no mesmo lugar** — não há flake
aqui.

Se alguma sonda for promovida a trava permanente, ela precisa de tag `@spec:`
**no título do `it(`** (B424 — conferir por ARQUIVO) e de decisão sobre o pacote
dono. A candidata óbvia é a **R4b**: ela guarda a invariante da lacuna L1 no
único ponto em que ela hoje se desfaz.

### Estado da árvore ao fim

```
$ git status --porcelain
?? docs/gates/icp-certillion-4-testar-sistema-falhas-r3.md
$ git rev-parse HEAD
866e54ea460715938d9cb8ae2ac7fa363e1c22c2
```

Nenhum arquivo do repositório foi criado, alterado ou removido fora de
`docs/gates/`. As organizações de fixture das sondas foram apagadas do banco de
dev (`orgs da sonda restantes: 0`).
