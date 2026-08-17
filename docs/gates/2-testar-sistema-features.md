# Gate `testar-sistema:features` — Sprint 2 da **SPEC-PRE-PENTEST** (Fuso em São Paulo, e o vazio no fim da página)

> ⚠️ Pasta compartilhada: `4-` a `15-` são da `SPEC-ADMIN-OPERACAO`. Este `2-` é
> da `SPEC-PRE-PENTEST` — que também tem sprint 2, e é este.

- **Data**: 2026-08-17
- **Skill**: `testar-sistema`, passo 1 (features contra a SPEC)
- **Árvore**: branch `fix/pre-pentest-s1-corridas-do-suporte`, sobre `7a7357b`
- **Modo**: 🔴 full (risco `alto` declarado pela própria SPEC)
- **Veredito**: 🟢 **PASSA na 2ª rodada** (17/08). ⚠️ A 1ª rodada foi REPROVADA
  pelo `evaluator`, e o motivo está no §7 — o critério 6 estava marcado 🟢 com
  prova por CONSTRUÇÃO, e o conserto do B54 era integralmente revertível sem um
  vermelho. Este relatório foi corrigido, não reescrito: o erro fica visível.

---

## 1. Critério a critério

| # | Critério (resumido) | Onde se roda | Resultado |
|---|---|---|---|
| 1 | Lançamento digitado no dia 1º aparece NESSE mês, no DRE e no DFC | `financeiro-acoes.test.ts` "critério 1" + `financeiro-gravacao-fuso.test.tsx` | 🟢 |
| 2 | Lançamento no ÚLTIMO dia não vaza para o seguinte | idem, "critério 2" | 🟢 |
| 3 | Receita do Stripe paga 21h–00h do último dia cai no mês de São Paulo | `financeiro-acoes.test.ts` "critério 3" + `company-ledger.test.ts` | 🟢 |
| 4 | ☠️ B352 — consulta às 22h debita a franquia do mês CORRENTE | `packages/contracts/src/fuso.test.ts` (11 casos, `TZ` forçado) | 🟢 |
| 5 | Numerador e denominador respondem ao MESMO mês, e é São Paulo | idem, "a régua do mês é uma só" | 🟢 |
| 6 | Editor de avisos e tabela mostram o MESMO horário | `avisos-fuso-editor-vs-tabela.test.tsx` — as DUAS telas, sob `TZ=UTC` | 🟢 (§7) |
| 7 | Com caixa de altura limitada, a altura do documento acompanha o conteúdo | **medido no NAVEGADOR** — §2 | 🟢 |
| 8 | Não sobra aritmética de fuso à mão, com allowlist nomeada | `scripts/check-fuso.mjs`, ligado ao `lint` da raiz | 🟢 **com os furos MEDIDOS** — §10 |
| 9 | O fuso do DINHEIRO tem fonte única (**critério reescrito**, §8) | `check-fuso.mjs` + `equivalencia-com-contracts.test.ts` | 🟢 sob o texto novo |

### 1.1 As duas metades, e por que cada uma precisou da própria trava

A SPEC avisa que a janela e a gravação mudam no mesmo passo e que *"o teste tem
de reprovar com só metade feita"*. **A primeira leva de testes não cumpria isso**,
e a mutação é que mostrou:

| Mutação | O que reprova |
|---|---|
| Só a JANELA volta para UTC (gravação nova fica) | 2 casos de `financeiro-acoes.test.ts` (critério 3 e a janela auditada) |
| Só a GRAVAÇÃO volta para UTC (janela nova fica) | **nenhum**, na primeira leva — os testes de action semeiam o banco com o helper e nunca passam pelo diálogo |

Por isso nasceu `apps/admin/test/financeiro-gravacao-fuso.test.tsx`: 3 casos que
entram pelo formulário e afirmam o que chega à action. Refeita a mutação da
gravação, **os 3 reprovam**. As duas metades agora têm guarda própria.

---

## 2. Critério 7 (B119) — medido no navegador, com sessão do dono

O critério exige navegador porque o jsdom devolve zero em
`getBoundingClientRect` (B127). O painel exige 2FA; **o dono autenticou e a
medição foi feita na tela real** (`/clientes/[id]?tab=historico`, `next dev`).

O teto de altura foi aplicado **ao vivo pelo console**, sem tocar no código —
o `timeline.tsx` pede explicitamente que ninguém reintroduza `max-h` antes de
fechar o B119, e reproduzir sem editar respeita isso.

| Estado | documento | shell | caixa | **sobra** |
|---|---|---|---|---|
| Linha do tempo real, sem teto | 2136 | 2136 | 338 | **0** |
| Mesma, com teto de 200px | 1998 | 1998 | 200 | **0** |
| **Inflada** (30 seções clonadas), sem teto | 5669 | 5669 | 3872 | **0** |
| **Inflada, com teto de 420px** | 2218 | 2218 | 420 | **0** |

A caixa perdeu 3452px e o documento perdeu 3451px (1px de arredondamento). **O
documento acompanha o container** — que é exatamente o que o defeito negava — e
a medição foi feita a 5669px, bem além dos 2976px do relato original.

O passo que o registro do bug dizia nunca ter sido feito também foi feito: os
**filhos diretos do `body`** são o shell mais scripts `display:none` e dois
`absolute` de altura zero (`next-route-announcer`). Nada estica.

⚠️ **E "não reproduz" NÃO é "consertei".** A causa do desaparecimento não foi
encontrada. Entre o registro (13/08) e a medição passaram sete commits pelo
shell, pela ficha do cliente e pelo `globals.css`; algum fechou isto de carona.
Bug que some sem causa conhecida pode voltar sem aviso — está escrito assim no
`BUGS.md` e no `timeline.tsx`.

### 2.1 Uma bancada que quase mentiu

Antes da sessão autenticada, montei uma bancada fora do Next reproduzindo o
shell com a folha compilada. A primeira medição deu **sobra 0** — e não valia
nada: `max-h-[420px]` **não existe no CSS compilado**, porque o Tailwind v4 só
gera classe que aparece no fonte, e essa classe não aparece em lugar nenhum do
`apps/admin`. A condição do defeito estava ausente e eu teria concluído "não
reproduz". Só apareceu porque conferi o `getComputedStyle` (`maxHeight: "none"`)
antes de acreditar no número. Com o teto por estilo inline, a bancada deu
`documento 720 = janela 720 = shell 720` — a estrutura do shell é inocente.

---

## 3. ⚠️ Divergência da SPEC, reportada (AGENTS, regra 1) — e o critério 9

**O `inventario_do_fuso` está incompleto.** A D77 diz "migra tudo junto" e lista
7 pontos. Existe um oitavo que ela não menciona:
`packages/core/src/time/sao-paulo.ts` (+ `clinic-date.ts`), um módulo inteiro de
conversão de fuso — **achado pela trava do critério 8, não pela leitura da
spec**. Ou seja: a D77 foi decidida sem que ele fosse conhecido.

Ele **não migra**, e o motivo está escrito na allowlist da trava e no B353:

- é o fuso da **CLÍNICA** (`CLINIC_TIMEZONE`), outro domínio, previsto virar
  coluna em `Clinic`;
- **não usa offset fixo** — resolve por `Intl.DateTimeFormat` com IANA time
  zone, inclusive histórico, que é exatamente o que a D77 quer. Cumpre a RAZÃO
  da decisão;
- migrar são **22 arquivos** (⚠️ eu publiquei 11 primeiro, contando só o `sao-paulo.ts` e deixando o `clinic-date.ts` de fora — derrubado pelo `evaluator` na 2ª rodada), incluindo `agenda/availability.ts`
  e os lembretes de WhatsApp, e `fromZonedWallClock` devolve `null` para hora
  que não existe (buraco de horário de verão) — semântica que `date-fns-tz`
  trata diferente. É mudança de comportamento no caminho clínico.

Por isso o critério 9 ficava 🟡 na 1ª rodada: a letra ("nenhum arquivo
reimplementa") não estava cumprida, a razão sim. **O dono decidiu em 17/08
reescrever o critério** — ver §8, e a natureza da prova que isso produz.

---

## 4. Os dois achados novos

### 4.1 `intervaloDoPeriodo` passou a LANÇAR (mudança não pedida, declarada)

`Date.UTC` nunca recusava nada: `"2026-13"` rolava para janeiro de 2027 e
`"0050-03"` virava março de **1950**. Trocar de biblioteca não conserta isso —
`date-fns-tz` aceita `"0050-03-01"` de bom grado e devolve o ano 50 d.C. (com o
offset `-03:06:28` que São Paulo tinha antes dos fusos padronizados).

A recusa agora é **explícita**, não efeito colateral de formatação de string. Os
dois call-sites reais (`costs.ts`, `finance.ts`) validam com `PeriodoSchema`
antes, então nenhum caminho de produção muda — o que some é o modo de falhar em
silêncio. Os dois testes de sabotagem que **afirmavam** o transbordo foram
virados, com o porquê no lugar.

### 4.2 O helper de teste do editor de avisos usava a régua antiga

`emMinutos` em `avisos-editor.test.tsx` montava a string do campo com
`getTimezoneOffset()` enquanto o componente passou a ler São Paulo. Nesta
máquina os dois coincidem; **conferido sob `TZ=UTC` que a suíte ainda passava**,
então não havia defeito ativo — mas um caso de janela curta quebraria só no CI.
Alinhado à mesma régua.

---

## 5. ⚠️ O que este gate NÃO cobriu

- **Escrita real no livro-caixa pela tela.** Provar os critérios 1–3 clicando
  exigiria inserir um lançamento no livro-caixa da Zyma em dev — registro
  financeiro do dono, que não se apaga (estorno deixa trilha). **Não feito sem
  autorização.** A costura está provada no nível da action e do formulário, que
  é repetível; o clique não é.
- **Build de PRODUÇÃO.** O B119 foi medido em `next dev`, como o relato
  original. A hipótese "só acontece em dev" ficou sem teste — mas perdeu
  urgência, porque não reproduz nem em dev.
- **Carga e stress** (passos 3 e 4 da skill).

---

## 6. Suítes

| Pacote | Antes | Depois |
|---|---|---|
| `@repo/contracts` | 475 | **488** |
| `admin` | 1184 | **1204** |
| `web` | 458 (+6 skipped) | 458 (+6 skipped) |
| `@repo/core` | 565 | **573** |

`check-types` e `lint` verdes nos seis pacotes. `scripts/check-fuso.mjs` verde
(6 exceções nomeadas). Todos os arquivos de teste **carregando** — conferido por
`Test Files`, não só pela contagem de casos (§ do gate irmão).

⚠️ **Uma falha intermitente observada**: `playbook.test.ts` reprovou 1 vez em 4
execuções da suíte cheia, por TEMPO (import pesado dentro do caso, arquivo em
3287ms sob carga). Passa isolado. Registrado como **B354** em vez de tratado
como flake — a régua deste projeto é "suíte que alterna de contagem não é flake
até prova". ⚠️ E não afirmo que é pré-existente: o sprint acrescentou 2 arquivos
ao `apps/admin` e pode ter sido o que tombou.


---

## 7. ⚠️ A 2ª rodada — o que o `evaluator` derrubou, e o que mudou

**A 1ª versão deste gate deu 🟢 no critério 6 citando "a régua única em
`fuso.ts`".** Isso é prova por CONSTRUÇÃO. O `evaluator` mediu: revertendo o
B54 inteiro e rodando a suíte do admin com `TZ=UTC` — a condição literal do
critério — passavam **69 arquivos e 1190 testes, zero vermelho**.

É a forma de falha que esta base nomeou cinco vezes: as duas pontas certas e o
fio sem dono. Aqui as pontas são duas TELAS.

**O que passou a existir**: `apps/admin/test/avisos-fuso-editor-vs-tabela.test.tsx`
— o mesmo aviso renderizado nas duas telas, na mesma execução, com `TZ=UTC`
forçado e sonda conferindo que pegou. Revertendo o B54 hoje:

```
× o EDITOR mostra a MESMA hora que a tabela → expected '2026-08-10T06:00' to be '2026-08-10T03:00'
× editor e tabela concordam                 → expected '06:00' to be '03:00'
```

⚠️ **E a trava do critério 8 reprovou o teste novo**, porque a sonda de ambiente
usava `getTimezoneOffset()`. A saída fácil seria a allowlist; a certa foi trocar
por `getHours()`, que discrimina igual — allowlist é por arquivo inteiro e
cegaria estes testes para os quatro padrões para sempre (é a crítica F5 do
`evaluator`, aplicada).

### O que o `evaluator` achou e este gate não tinha visto

| # | Achado | Estado |
|---|---|---|
| F2 | **B355** — `saldo-dialog` gravava `${data}T12:00:00.000Z`; informar o saldo de HOJE entre 00:00 e 09:00 de São Paulo era recusado. Nove horas por dia | **corrigido**, com teste que entra pelo formulário |
| F4 | "140 call-sites em 16 arquivos" não reproduz — são **22 arquivos** (⚠️ publiquei 11 como "correção" e ele também estava errado; o 22 foi confirmado pelo `evaluator` na 3ª rodada) | **corrigido nos 4 lugares** |
| F5 | A trava é mais frouxa e mais grosseira do que declara | **parcialmente**: o padrão do B355 entrou e foi AMPLIADO para pegar concatenação (N3); os buracos do `Date.UTC(…, 3)` e do `3 * 3600 * 1000` seguem declarados no script |
| F6 / N2 | **eram TRÊS pontos sem guarda, não um** (`repasse-dialog`, `coupon-editor`, `saoPauloMonthStartUtc`) | **fechados** — ver §9 |
| N1 | trava que AFIRMA o defeito no `equivalencia-com-contracts.test.ts` | **corrigida** — o teste aceita o conserto em vez de barrá-lo |
| N3 | a trava cai com concatenação de string | **fechado** — a mira passou a ser o ATO DE COLAR (`${}` ou `+`), não o texto |
| N5 | esta tabela de suítes estava desatualizada | **corrigida** nesta linha |
| F7 | `AGENTS.md` sem commit | **corrigido** |
| F8 | B354 reproduziu 1 em 2, não 1 em 4 | registrado no B354 |


---

## 8. ⚠️ O critério 9 foi REESCRITO, e isso enfraquece a prova de propósito

**Decisão do dono em 17/08/2026**, depois de ler a medição. O texto original
fica preservado na SPEC (`criterio_9_reescrito.texto_original`) para a
comparação ser possível.

| | |
|---|---|
| **Antes** | "`date-fns-tz` é a única fonte de conversão; nenhum arquivo reimplementa" |
| **Depois** | "o fuso do **DINHEIRO** tem fonte única", com o módulo da clínica fora do escopo e a equivalência **provada por teste** |

⚠️ **A regra 3 do AGENTS.md é explícita**: critério escrito DEPOIS da
implementação é prova mais fraca — descreve o que foi feito, não o que era
preciso. O `evaluator` deve tratá-lo como tal, e este parágrafo existe para que
ele não precise descobrir sozinho.

**O que justifica a reescrita**, e não é argumento — é medição: o critério
original foi escrito sem que `packages/core/src/time/sao-paulo.ts` fosse
conhecido (não está no `inventario_do_fuso`; foi a trava do critério 8 que o
achou). A letra proibia o que a D77 nunca quis proibir: a razão dela é não
carregar offset escrito à mão, e aquele módulo não tem nenhum.

**A dispensa é travada, não confiada**:
`packages/core/src/time/equivalencia-com-contracts.test.ts` compara as duas
implementações instante a instante — a varredura passa por **todos os dias de 6 anos** e a lista de divergências é **FECHADA em DUAS** — 15/10/2017 e 04/11/2018, os dias em que o horário de verão começou e a meia-noite não existiu. ⚠️ Eu publiquei "3780 comparações, 1 divergência": o total estava errado (a 2ª varredura foi contada com a grade da 1ª) e a segunda divergência era inalcançável, porque a amostragem de dias nunca a visitava. O módulo à mão devolve `null`; o novo inventa um instante — que nem cai no dia pedido.
☠️ **O código antigo é o mais cuidadoso dos dois.**

**O que a reescrita NÃO dispensa**: a migração segue desejável e aberta no
**B353**. E se o horário de verão voltar, a divergência deixa de ser teórica —
o lado do dinheiro passaria a aceitar em silêncio uma meia-noite inexistente.


---

## 9. ⚠️ N2 — eram TRÊS pontos sem guarda, e eu declarei UM

O `evaluator` mutou os sete pontos do `inventario_do_fuso`, um a um. Cinco
reprovavam. **Três reverteram com 1197 testes verdes**: `repasse-dialog`,
`coupon-editor` e `saoPauloMonthStartUtc`.

Eu havia escrito no §6 que era só o `repasse-dialog`. **Declarar uma lacuna pela
metade é pior que não declarar** — dá a impressão de que alguém contou.

| Ponto | Guarda que passou a existir | Mutação reprova? |
|---|---|---|
| `repasse-dialog` (`paidAt`) | `financeiro-gravacao-fuso.test.tsx`, entra pelo formulário | ✅ `'…T00:00:00.000Z' to be '…T03:00:00.000Z'` |
| `coupon-editor` (`redeemBy`) | `cupons-editor.test.tsx`, 2 casos | ✅ `'2026-12-31T23:59:59.000Z' to be '2027-01-01T02:59:59.000Z'` |
| `saoPauloMonthStartUtc` | `fuso-pontos-sem-guarda.test.ts` | ⚠️ **NÃO, e não dá** — §9.1 |

### 9.1 O ponto que não tem teste possível, e por que isso é honesto

Somar 3h à mão e perguntar ao banco de fusos dão **exatamente o mesmo instante**
para qualquer data de 2019 em diante — o Brasil aboliu o horário de verão naquele
ano. A migração do `saoPauloMonthStartUtc` foi um **no-op comportamental** para
toda data que o produto vai usar.

Só uma data pré-2019 distinguiria as duas, e o dono foi explícito: horário de
verão *"não é algo que está implementado mais no Brasil"*. Escrever um teste que
só falha em 2018 é inventar cobertura para um caso que não acontece.

O que o teste guarda, então, é a regressão **real**: alguém trocar por
`Date.UTC(y, m-1, 1)` **sem hora**, que joga a fronteira do mês três horas para
trás. Essa é pega. Quem garante a régua única no ponto indistinguível é a trava,
não o teste — e a distinção está escrita no arquivo em vez de subentendida.

### 9.2 A trava errou TRÊS vezes de calibragem, no mesmo sprint

1. offset em ms: `\d+ * 60 * 60 * 1000` → 24 falsos positivos (duração ≠ offset);
2. `Date.UTC` com hora → 4 falsos positivos (fixture ≠ ancoragem);
3. o padrão do B355 → primeiro só template (deixava concatenação passar), depois
   sufixo solto (reprovou o **nome de um teste** que cita o formato). A mira que
   ficou é o **ato de colar**: `${…}T…Z` ou `+ "T…Z"`.

A lição, escrita no próprio script: **eu miro a trava nas formas que já vi.** Ela
não substitui prova de comportamento — cobre a grafia, e a grafia é o que muda
primeiro.


---

## 10. ⚠️ O que a trava é, e o que ela NÃO é — com os furos medidos

Nas duas primeiras rodadas eu escrevi que a trava do critério 8 estava "fechada".
O `evaluator` da 3ª rodada mediu, e **seis formas de grudar hora fixa numa data
passam por ela**, todas produzindo o mesmo instante errado:

```
data.concat("T00:00:00.000Z")                 PASSA
[data, "T00:00:00.000Z"].join("")             PASSA
`${data}T00:00:00.000` + "Z"                  PASSA
data + SUFIXO   (const SUFIXO = "T00:…Z")     PASSA   ← o refactor mais natural
`${data}t00:00:00.000z`  (minúsculas)         PASSA
`${data}T${"00"}:00:00.000Z`                  PASSA
```

Mais os dois que o próprio script já declarava: `3 * 3600 * 1000` e o
`Date.UTC(..., 3)` casando qualquer argumento igual a 3.

**Isto não vira "fechado" nesta rodada, e a razão é a lição do sprint**: uma
trava por expressão regular cobre **grafia**, e grafia é o que muda primeiro. Ela
é uma rede para a forma óbvia — vale por isso e não mais que isso. Fingir que é
prova foi o que me fez declarar item fechado três vezes sem medir.

**O que de fato guarda** é prova de comportamento, e ela existe nos pontos que
importam: os três diálogos (`lançamento`, `saldo`, `repasse`), o cupom e o editor
de avisos têm teste que entra pelo formulário e reprova na mutação. O único ponto
onde a trava era a guarda ÚNICA é o `saoPauloMonthStartUtc` — e ele passou a ter
exceção registrada (**D80**) em vez de guarda imaginária.
