# 🟢 PASSA — Gate `conserta-design-ruim`, sprint 4 da `SPEC-ICP-CERTILLION` (4ª rodada, FINAL)

> Rodado em **30/08/2026**, pelo agente `design-review` (um agente para os dois
> gates, por ordem do prompt — na 1ª rodada eles rodaram separados e um
> sobrescreveu o conserto do outro).
> Branch `feat/icp-s4-assinar-de-verdade` · **HEAD `a4e8b1e`** no início e no
> fim · `git status` limpo antes e depois.
>
> ⛔ **SOMENTE LEITURA.** Nenhum arquivo fora de `docs/gates/` foi tocado.
> Consertos DESCRITOS, nenhum aplicado.
>
> **Baseline de branding**: `docs/design-system-app.md` +
> `packages/ui/src/styles/theme.css` — os mesmos da r3, e **0-diff** desde ela.

---

## Veredito

🟢 **PASSA — o 🟢 da r3 se mantém contra `a4e8b1e`, com UM 🟡 novo de copy.**

Esta é uma rodada de **delta**: a r3 passou contra `866e54e`; desde então
entraram ~2.000 linhas, quase tudo servidor. O método aqui foi (1) provar por
`git diff` o que NÃO mudou e reaproveitar a r3 sob essa identidade, declarando-a;
(2) medir de verdade o que mudou — a copy nova das actions e a fronteira do
`content` (N5).

| | |
|---|---|
| ✅ **Identidade git provada** | `git diff 866e54e..a4e8b1e -- packages/ui apps/web/components docs/design-system-app.md` → **vazio**. O DOM, as classes e os tokens que a r3 mediu são byte a byte os mesmos |
| ✅ **N5: a tela de revisão continua exibindo o prontuário** | 4 evidências independentes, §2 — inclusive a trava nova rodada por mim (5/5) e a `ReviewClient` montada com o formato NOVO (57/57) |
| ✅ **Copy nova: 3 de 4 frases na classe certa, literal única nas 4** | §3. Nenhum consumidor decide por frase (C1 mantido: `code`) |
| 🟡 **1 NOVO — a frase do órfão convida a repetir sem nomear o custo** | §4 — e ela é a única mensagem do fluxo em que repetir **cobra**, entregue só num canal de 8 s |
| ✅ **Rótulo, por amostragem** | `rotulo-de-artefato.ts` 0-diff, hora na frente (linha 78) · trava 11/11 verde rodada por mim · **faixa ≥375px agora DECLARADA na trava** (decisão do dono, 29/08) |
| ✅ **B460 · B463 · B464 não pioraram** | §6 — arquivos-fonte 0-diff; contagens recontadas idênticas (157 `<Label`, 15 `<Checkbox`) |
| ✅ **Zero hardcode novo** | o delta não acrescenta cor, espaçamento nem fonte — é servidor, teste, doc e 4 strings |

**Por que 🟢 com um 🟡 novo**: mesma régua da r3 — a propriedade que as rodadas
1 e 2 cobraram continua atendida (e agora com a faixa registrada onde ela
morde), e o 🟡 novo é copy de produto com dono claro, não quebra de uso: o
médico consegue assinar de novo e o painel diz a verdade sobre o estado.

---

## 1 · Como foi medido — o método da rodada de delta

1. **O que não mudou foi provado, não suposto**: `git diff` vazio sobre
   `packages/ui/`, `apps/web/components/`, `docs/design-system-app.md` e
   `apps/web/lib/rotulo-de-artefato.ts`. Sob 0-diff, geometria, contraste e
   truncamento da r3 (folha compilada + Inter real) permanecem válidos — os
   tokens não mudaram e as classes não mudaram. ⚠️ **Condição do
   reaproveitamento**: qualquer commit futuro em `theme.css` ou nos componentes
   invalida esta herança; quem mudar lá mede de novo.
2. **O que mudou foi lido no diff inteiro e medido**: o único `.tsx` de produto
   tocado é `revisao/page.tsx` (mapeamento de dados, zero marcação nova); o
   resto do delta que alcança a tela são **strings de action**.
3. **Testes rodados por mim nesta rodada** (não copiados):
   `pdf-assinado-carrega-o-prontuario.test.ts` +
   `nucleo-clinico-do-encontro-responde.test.tsx` +
   `rotulo-de-artefato.test.tsx` → **73/73 verdes**. A árvore inteira foi medida
   por quem me chamou: `lint` 0 · `check-types` 0 · `test` 0 (web **2184**) ·
   `build` 0, contra `a4e8b1e`.
4. **Vizinhos lidos antes de afirmar**: a r5 do `testar-sistema:falhas`
   (🔴 contra `985a5b6`, N6/N7/N8 — todos de servidor, consertados em
   `ab547a1`/`754f4c5`/`fd60234`) para este verde não contradizer aquele
   vermelho. Nenhum dos três é superfície deste gate.

---

## 2 · ✅ N5 — a fronteira achatou e a tela de revisão NÃO regrediu

O risco que o prompt mandou conferir: `revisao/page.tsx` era o consumidor que
**compensava** o embrulho duplo (`entry.content?.content`); com a fronteira
achatada, uma compensação esquecida mostraria a tela **vazia**.

**Quatro evidências, independentes entre si:**

1. **O tipo tornou a compensação incompilável.** `ClinicalEntry.content` agora é
   `StructuredProntuario | null` (`apps/web/lib/clinical-access.ts:193`), e
   `StructuredProntuarioSchema` tem **13 chaves fixas, nenhuma chamada
   `content`** (`packages/contracts/src/prontuario.ts:13`). `entry.content.content`
   deixa de compilar — e `check-types` = 0 contra `a4e8b1e` (medido pelo
   chamador). Grep meu: **zero** leituras `.content.content` restantes em código
   de produto (as 3 ocorrências são comentários contando a história).
2. **A página lê o formato novo**: `revisao/page.tsx:250` passa
   `entry.content ?? {}` — mesmo valor final que a versão antiga entregava
   (a coluna), sem `as`.
3. **A trava do N5 prova a fronteira pelo caminho REAL**:
   `pdf-assinado-carrega-o-prontuario.test.ts` chama `signProntuario` (a action
   de produção, que lê por `readEntry` do `clinical-access` —
   `signature.ts:905`) e afirma sobre **os bytes que o provedor recebeu**, com
   âncora de conteúdo vazio. Rodada por mim: **5/5**.
4. **A tela monta com o formato novo**:
   `nucleo-clinico-do-encontro-responde.test.tsx` renderiza a `ReviewClient`
   real com `approved.content = { queixaPrincipal: "dor de cabeça" }` — o
   formato FLAT da fronteira nova — e o campo responde. Rodada por mim:
   **57/57**.

⚠️ O que estas quatro **não** cobrem: a página autenticada SERVINDO (sem sessão
neste ambiente — mesmo limite declarado nas três rodadas anteriores).

---

## 3 · ✅ A copy nova chega à tela — e 3 das 4 frases estão na classe certa

O caminho até o pixel, conferido no fonte: as quatro frases voltam em
`ActionResult.error` e desembocam em `tratarFalhaDeAssinatura` →
`toast.error(res.error)` (`signature-panel.tsx:433-449`), nos três fluxos
(prontuário individual `:490`, documento `:651`, lote por item `:610`). Nenhuma
entra nos `<span aria-live>` por item (que seguem mostrando só
`ROTULO_DO_ESTADO`) nem no `<p role="status">` do resumo — **a geometria dos
painéis medida na r3 não é tocada por texto novo**.

A régua é a **regra permanente escrita no próprio produto**
(`packages/core/src/errors.ts:151-153`): *"a classe da frase se decide pela
consequência de repetir"*. Frase a frase:

| frase (local) | consequência de repetir | classe da frase | veredito |
|---|---|---|---|
| *"Seu papel não permite ler o prontuário para assiná-lo."* (`signature.ts:926`) | recusa pré-cobrança, grátis | recusa seca, sem convite | ✅ |
| *"…anterior ao registro de integridade… Fale com o suporte antes de tentar de novo."* (`:949-953`) | recusa pré-cobrança, grátis e reversível (backfill) | desvia a repetição para o suporte | ✅ |
| *"Este prontuário já está sendo assinado agora…"* (`:1017-1024`, **recondicionada**) | outra execução pode estar cobrando AGORA | manda aguardar e CONFERIR, nunca "tente de novo" | ✅ — e **melhorou**: ver abaixo |
| *"…ela não foi aplicada — ela vale para o texto anterior. Confira o texto e assine novamente."* (`:1540-1543`) | **repetir = nova assinatura = nova cobrança/franquia** | convida a repetir **sem nomear o custo** | 🟡 **§4** |

**Literal única: as 4 passam.** Cada frase existe UMA vez no código de produto
(grep no repo). O par pré-existente *"Este item já está sendo assinado agora"*
(`errors.ts:157`) × *"Este prontuário já está…"* (`signature.ts:1022`) é
deliberado (artefato ≠ prontuário), os dois obedecem a régua, e é **anterior a
esta janela** — fica anotado, não é achado novo.

**O recondicionamento é ganho de veracidade, medido no diff**: a frase "já está
sendo assinado agora" passa a NÃO aparecer quando existe assinatura **paga
pendente** (`podeApenasRetomar`, `:1010-1015`) — era exatamente o cenário em que
ela era falsa ("está sendo assinado" sobre processo morto). Isso estreita UMA
das duas janelas de frase falsa da **B468** sem fechá-la: no ramo
abandonado-sem-cobrança a frase segue aparecendo por até 10 min. O status da
B468 fica com o dono dela (`product-manager`) — registro o ganho, não mexo no
bug.

---

## 4 · 🟡 NOVO — a frase do órfão convida "assine novamente" sem nomear o que isso custa

**Onde**: `apps/web/lib/actions/signature.ts:1540-1543` (a única mensagem do
caminho `pousou === 0`) × o canal `toast.error` de 8 s
(`apps/web/components/app-toaster.tsx`, `DURACAO_MS = 8000`).

**O que está errado, em duas metades:**

**(a) A classe da frase não bate com a consequência de repetir.** É a única
mensagem do fluxo inteiro em que seguir a instrução **cobra**: assinar de novo é
outro documento e consome outra unidade da franquia (D58 da
`SPEC-ICP-CERTILLION`) — e a anterior, órfã, **já foi cobrada**. O próprio
código recusa a retentativa automática exatamente por isso (*"reassinar sozinho
gastaria a franquia do médico (D58) por uma decisão que é dele"*, comentário em
`:1531-1533`) — mas a frase que entrega essa decisão ao médico omite o preço
dela. Pela régua permanente de `errors.ts:151-153`, frase que convida a repetir
carrega a consequência da repetição; esta lê como se repetir fosse grátis.

**(b) A única explicação de uma cobrança não aplicada vive num canal que se
auto-descarta.** Medido: **170 caracteres · 28 palavras ≈ 8,4 s de leitura a
200 wpm**, contra 8 s de toast — a mensagem mais longa do fluxo agora (a
recordista anterior, `ASSINATURA_SEM_CONFIRMACAO`, tem ~152). Depois que o
toast some, o painel volta a "Assinar prontuário" (correto) e **nada na tela
registra que houve uma assinatura paga que não pousou** — a trilha grava
(`prontuario.signature_orphaned`), mas o médico não vê trilha. Ele descobre na
fatura/franquia.

**Por que 🟡 e não 🔴**: o uso não quebra — o painel diz a verdade sobre o
estado, o médico consegue assinar o texto corrigido, e a cobrança dupla real (o
mesmo texto duas vezes) está barrada pela trava do ato cobrado (B451). O dano é
de transparência e surpresa de cobrança, não de fluxo.

**Correção proposta (não apliquei — copy é de produto):**
1. Uma oração a mais na própria frase, ex.: *"…Confira o texto e assine
   novamente — a nova assinatura vale para o texto corrigido e conta como outro
   documento na sua franquia."* (sobe para ~35 palavras: se ficar, o canal
   precisa da metade 2);
2. e/ou dar POUSO persistente ao aviso — o fluxo individual não tem equivalente
   do `<p role="status">` que o lote tem; é o mesmo tipo de conserto que a
   B462 já pede.

**Dono**: `product-manager` (a frase e a decisão de transparência de cobrança) +
`frontend-developer` (o pouso). **Candidata a ID novo no `BUGS.md`** — não abro
IDs daqui.

---

## 5 · ✅ Rótulo — amostragem, e o que foi reaproveitado

**Medido nesta rodada**: `apps/web/lib/rotulo-de-artefato.ts` **0-diff** desde
`866e54e`; a hora segue na FRENTE (linha 78:
`` `${formatClinicTime(...)} · ${doc.title}` ``); a trava
`rotulo-de-artefato.test.tsx` rodada por mim, **11/11 verde**, incluindo o caso
🔴 *"o painel de ASSINATURA não EXIBE duas linhas iguais"*.

**O que mudou na trava — e é a saída que a r3 propôs**: o bloco novo (+39
linhas) **declara a faixa ≥375px como decisão do dono (29/08)** e registra a
análise de sensibilidade da r3 (o 24 não é o que protege o 🔴; quem morde é o
caso do tipo, limiar 23, margem de 1). É a opção B do "Preciso que você faça"
nº 1 da r3, executada. Consequência: o 🟡 da r3 sobre 320px (**B464**) virou
**risco declarado e não coberto** — abaixo de 375px a trava não afirma nada, e
está escrito nela.

**Reaproveitado sob identidade git (0-diff), não re-medido**: os números de
truncamento/desempate da r3 (4 de 4 distintos a 320/375/1280), o contraste dos
7 estados × 2 temas, os 0px de rolagem horizontal, os alvos de toque. A folha
compilada só muda se classes ou tokens mudarem; nenhum dos dois mudou.

---

## 6 · ✅ Os 🟡 abertos com ID — nenhum piorou

| ID | onde | prova de que não piorou |
|---|---|---|
| **B460** (cursor `pointer` fora de `@layer`) | `theme.css:493-501` × `label.tsx:31` | os dois arquivos **0-diff**; raio recontado: **157** `<Label` (idêntico à r3) |
| **B463** (`Checkbox` `size-5`) | `checkbox.tsx:16` | arquivo **0-diff**; **15** call-sites em código de produto (idêntico); o único `toque-44` segue `signature-panel.tsx:835` |
| **B464** (320px corta `Pedido de exam`) | trava do rótulo | **melhorou de posição**: virou risco DECLARADO na trava + registrado assim no `BUGS.md`; a realidade da tela a 320px é a mesma (nada mudou no CSS) |
| **B459** (a classe do desempate) | — | fechada na r3; a produção do rótulo 0-diff e a trava verde mantêm o fechamento |

🔵 da r3 (resumo a 193px do retentar · botões 32/40px · comentário "13
call-sites") — **inalterados por 0-diff**; o comentário errado de contagem
segue lá (`signature-panel.tsx:859`).

---

## 7 · O que o VERDE desta rodada NÃO afirma

- **Nada sobre a VERACIDADE do resumo** ("N de M assinados") no cenário do
  deadline — o `falhas` r5 mediu que a **F5/B465 PIOROU** (o caminho do órfão
  criou instância nova e determinística). A r3 daqui mediu **concordância
  gramatical** da frase, nunca a verdade dela; a verdade é do gate `falhas`.
- **Nada sobre N6/N7/N8** (idempotência de cobrança, trilha do órfão, chave do
  PDF): servidor, superfície do `falhas`; os consertos `ab547a1`/`754f4c5`/
  `fd60234` são posteriores à r5 dele e quem os fecha é aquele gate/evaluator.
- **Nada abaixo de 375px** — faixa declarada, por decisão do dono.
- **Nada re-medido de contraste/geometria** — herdado sob 0-diff; mudou
  `theme.css`, caducou a herança.
- **A tela autenticada servindo, `:focus-visible`, `prefers-reduced-motion`
  emulado, toque de dedo real** — os mesmos limites declarados da r3; seguem no
  AC-4.3.13 `:manual`.

---

## Entreguei

- Veredito 🟢 contra `a4e8b1e`, com o método de delta declarado (identidade git
  + amostragem executada) — `git diff 866e54e..a4e8b1e` sobre as superfícies de
  UI: **vazio**.
- N5 conferido na tela por 4 evidências, 2 delas rodadas por mim (5/5 e 57/57).
- As 4 frases novas julgadas pela régua da consequência de repetir, com a
  régua citada do próprio produto (`errors.ts:151-153`); literal única: 4/4.
- 1 achado 🟡 novo (§4) com local, medição (170 ch · 28 palavras · 8,4 s vs
  8 s), correção proposta e dono — **nada aplicado**.
- Rótulo amostrado (0-diff + 11/11 + faixa declarada) e B459/B460/B463/B464
  reconferidos, nenhum pior.

## Decisões que tomei sozinho

- **Dei 🟢 com o 🟡 do órfão em aberto.** Palpite: é copy de produto com dono
  claro e o uso não quebra. Se o dono ler "cobrança surpresa em dado de saúde"
  como bloqueio, sobe para 🔴 e o sprint não fecha por este gate.
- **Reaproveitei contraste e geometria da r3 sob 0-diff em vez de re-medir.**
  Palpite: folha compilada é função de classes+tokens, e os dois estão
  intocados. Se existir CSS gerado por outra via (não achei nenhuma), a herança
  está furada e é preciso re-medir.
- **Tratei o recondicionamento da frase da trava como melhora da B468 sem
  mexer no status.** Palpite: estreita uma janela de frase falsa; a outra
  continua. Se o dono entender que resolve, é ele quem fecha.
- **Não abri ID novo no `BUGS.md`** (sou somente-leitura fora de `docs/gates/`);
  o §4 está descrito de forma auto-suficiente para virar ID no `sincronizar-docs`.

## Preciso que você faça

1. **Decidir a copy do órfão (§4)**: nomear o custo na frase e/ou dar pouso
   persistente ao aviso. É a única pendência NOVA deste gate — e é decisão de
   produto (transparência de cobrança, D58 da `SPEC-ICP-CERTILLION`).
2. **B460 continua esperando a decisão de camada** (`theme.css` →
   `@layer base`): raio de 157 `<Label>`, mudança de DS com gate próprio.
3. **AC-4.3.13 `:manual` segue com você**: toque real, `:focus-visible` com a
   aba em foco, `prefers-reduced-motion` acionado — nada disso é automatizável
   desta bancada.
