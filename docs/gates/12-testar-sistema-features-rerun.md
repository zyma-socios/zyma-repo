# Gate `testar-sistema:features` — Sprint 12, **rerodada** sobre a árvore da D70

- **Data**: 2026-08-14
- **Skill**: `testar-sistema`
- **Árvore**: branch `dev`, commit `dc6acbf` + as travas que este gate acrescentou
- **Relatório anterior**: `docs/gates/12-testar-sistema-features.md`, sobre `3d1e41c`
- **Por que esta rerodada existe**: o **B295** — a cadeia de correções da D70
  (`corrigeId`, resolução por `regraVigenteEm`, cálculo e exibição dos meses
  afetados) entrou depois do gate anterior e nunca foi exercida por um
  `testar-sistema`
- **Método**: **mutação**, não contagem. Treze mutações sobre o caminho do
  dinheiro da D70; sobreviveu significa trava ausente, e sobreviveu é o único
  resultado que interessa
- **Veredito**: 🟢 **PASSA** — **duas travas ausentes encontradas e fechadas**
  (a segunda delas era a obrigação central da D70), **um 🟡 novo** (B302) e
  **uma sobrevivência que é consequência do B300**

---

## 0. A régua desta rodada

O sprint 9 entregou feature sem chamador e 884 travas não notaram. O sprint 12
entregou seis mutações verdes sobre o caminho do dinheiro. A lição que este
projeto já pagou duas vezes: **suíte verde não é critério, e cobrir as duas
pontas não prova o fio.**

Por isso aqui não há contagem de cobertura. Há treze mutações em pontos onde
errar custa dinheiro, e a pergunta é sempre a mesma: *se eu quebrar isto, alguma
trava acende?*

⚠️ **Pré-condição atendida antes de qualquer medição**: o **B299** — uma trava
invertida que fazia a suíte alternar entre 916/917 e 917/917 sem mudança de
código — foi encontrado e fechado nesta sessão. Sem isso, "morta" e "sobreviveu"
seriam indistinguíveis de ruído. Determinismo confirmado em três rodadas cheias
antes da primeira mutação.

---

## 1. As treze mutações

Cada uma aplicada isoladamente, medida contra **as duas** suítes (admin +
contracts), e desfeita.

### 1.1 B290 — as três telas leem a MESMA fonte

| # | Mutação | Resultado |
|---|---|---|
| M1 | `custoDeConsultaNoPeriodo` volta a pegar `doMes[0]` em vez de percorrer a cadeia (o `take: 1` do B290) | ✅ **morta** (admin) |
| M2 | some o filtro `validFrom <= periodo` da consulta | ✅ **morta** (admin) |

O conserto do B290 está travado. Vale registrar *por que* M1 é a mutação certa:
o defeito original não era "ordenar errado", era **duplicar a resolução** — a
tela percorria a cadeia e o Início não. A trava que mata M1 é a que afirma que
as três telas devolvem o MESMO centavo, e não a que afirma que uma delas devolve
o certo.

### 1.2 B291 — as três conferências de servidor

| # | Mutação | Resultado |
|---|---|---|
| M3 | some `if (!alvo)` — corrigir regra inexistente passa | ✅ **morta** (admin) |
| M4 | some `if (alvo.validFrom !== d.validFrom)` — correção muda de mês | ✅ **morta** (admin) |
| M5 | some `if (daChave.some(r => r.corrigeId === alvo.id))` — corrigir a já corrigida | ✅ **morta** (admin) |

As três travadas. ⚠️ Mas a M5 merece leitura junto com o **B300** do gate de
segurança: a trava existe para a conferência da APLICAÇÃO, e a conferência da
aplicação não tem respaldo de banco. A mutação morre; a corrida não é testada
porque a suíte não modela concorrência.

### 1.3 B296 — o aviso que separa "substituir" de "preencher"

| # | Mutação | Resultado |
|---|---|---|
| M6 | `tinhaRegra` volta a depender de a regra ter uma faixa só | ✅ morta (contracts) |
| M7 | `antesCents` volta a citar `faixas[0]` sempre | ✅ morta (contracts) |
| M8 | **a TELA volta a classificar por `antesCents !== null`** | 🔴 **SOBREVIVEU** → fechada (§2) |
| M9 | idem para `preenchendo` | 🔴 **SOBREVIVEU** → fechada (§2) |

### 1.4 A aritmética da D70

| # | Mutação | Resultado |
|---|---|---|
| M10 | some a saída antecipada `if (novoValidFrom > mesCorrente) return []` | ⚪ **equivalente** — ver §3 |
| M11 | a regra corrigida volta a concorrer como vigente | ✅ morta (admin) |
| M12 | mês coberto por regra POSTERIOR passa a ser listado como afetado | ✅ morta (contracts) |
| M13 | o desempate deixa de ser determinístico (`sort by id` → `[0]`) | 🟡 **SOBREVIVEU** — ver §4 |

---

## 2. A trava que faltava, e ela era a obrigação central da D70

**M8 e M9 sobreviveram às 917 travas do admin.** E o buraco era maior que as
duas mutações: **não existia teste nenhum** para os dois avisos do diálogo.
Varredura confirmando: nenhuma asserção sobre `mudam de valor` nem sobre
`sem regra passam a ter uma` em todo `apps/admin/test/`.

Isso é exatamente o que a D70 exige por escrito — *"a tela é obrigada a CALCULAR
e MOSTRAR quais meses mudam de valor"*. A aritmética tinha trava em
`packages/contracts`; a tela, que é onde a obrigação vive, não tinha nenhuma.
As duas pontas cobertas, o fio não.

**O que o defeito produzia**, e é pior do que o B296 sozinho: classificar por
`antesCents` fazia um mês coberto por regra MULTIFAIXA — que não tem "um preço"
a citar — cair no texto tranquilo *"Nenhum relatório muda de valor"*. Um mês que
MUDA anunciado como mês vazio. Trocar mentira de centavo por mentira de
consequência, na tela que decide rateio.

**Fechado**: três travas novas em `custos-editor.test.tsx`, seção "os avisos da
D70 na tela" —

1. mês sem regra anterior → texto tranquilo, e **nenhum** alerta de mudança;
2. mês com regra anterior de faixa única → alerta **com** o preço entre
   parênteses;
3. mês com regra anterior **multifaixa** → alerta anunciando a mudança **e**
   sem prometer preço nenhum. É a combinação que o defeito quebrava, e por isso
   as duas metades estão no mesmo teste.

M8 e M9 remedidas depois: **mortas pelo admin**. Admin passou de 917 para 920.

⚠️ Nota de método, para quem mexer nessas travas: elas usam
`fireEvent.change` com o mês inteiro, e não `clear` + `type`. Não é atalho — um
`<input type="month">` real não emite `"2"`, `"20"`, `"202"` enquanto a pessoa
digita; ele emite o mês completo ou string vazia. Digitar caractere a caractere
simularia um campo que não existe.

---

## 3. M10 é mutante EQUIVALENTE, e registro por quê

Apagar `if (novoValidFrom > mesCorrente) return []` não muda comportamento
nenhum: o laço logo abaixo é `for (cursor = novoValidFrom; cursor <= mesCorrente; …)`,
e com `novoValidFrom > mesCorrente` a condição já falha na primeira volta,
devolvendo a mesma lista vazia.

Registro em vez de omitir porque mutante sobrevivente sem explicação vira, na
próxima leitura, "trava ausente que ninguém fechou". Este é clareza de leitura,
não guarda — e a trava que existe (`"regra que só vale do mês que vem não afeta
nada"`) continua certa, só não distingue os dois caminhos.

---

## 4. 🟡 M13 sobrevive, e é o **B300** aparecendo por outro lado

O desempate de `regraVigenteEm` é `b.id.localeCompare(a.id)`, com o comentário
prometendo que a leitura é DETERMINÍSTICA — *"número que muda entre duas
aberturas da tela é pior que número errado"*. Trocar por `ponta[0]` não acende
nada.

**Não é descuido de quem escreveu a trava — é consequência de uma premissa
falsa.** O comentário duas linhas acima afirma que *"o índice único parcial
impede isso no banco"*, então ninguém modelou a cadeia bifurcada em teste: ela
seria impossível. O gate de segurança desta mesma sessão provou que **é
possível** (B300, §2.3 daquele relatório): duas correções concorrentes do mesmo
alvo entram, e aí `ponta` tem dois elementos.

Por isso **não escrevi trava para o desempate**, e a decisão é deliberada:
travar o desempate consagraria a bifurcação como estado esperado. O conserto
certo é o do B300 — `CREATE UNIQUE INDEX … ON ("corrigeId") WHERE "corrigeId"
IS NOT NULL` —, que torna `ponta.length > 1` inalcançável e o desempate uma
defesa em profundidade legítima. Travar antes de decidir isso seria fixar o
mundo errado, que é a regra do B124.

---

## 5. 🟡 O campo de mês derruba o diálogo quando esvaziado (B302)

Achado **enquanto** eu escrevia as travas da §2: `user.clear()` no campo de mês
fez o diálogo lançar `RangeError: Invalid time value`.

Caracterizado por sonda:

```
nomeDoMes("")        → THROW RangeError: Invalid time value
nomeDoMes("2")       → THROW        nomeDoMes("2026")    → THROW
nomeDoMes("abc")     → THROW
nomeDoMes("2026-")   → "Dezembro de 2025"      <<< silenciosamente ERRADO
nomeDoMes("2026-0")  → "Dezembro de 2025"      <<< idem
nomeDoMes("2026-13") → "Janeiro de 2027"       <<< transborda
nomeDoMes("0000-01") → "Janeiro de 1900"       <<< o remap de ano do B174, agora na exibição

mesesAfetados(…, "")      → 2 meses    <<< lista sem sentido
mesesAfetados(…, "2026")  → 1 mês
mesesAfetados(…, "abc")   → 0 meses
```

**Dois caminhos de alcance, os dois reais:**

1. **Chrome**: o `<input type="month">` pode ser esvaziado. `validFrom` vira
   `""`, o render chama `nomeDoMes("")` e o diálogo cai. O operador perde o
   formulário preenchido.
2. **Firefox e Safari iOS**: não têm o widget de `type="month"` — o campo
   degrada para **texto livre**. Isso já está registrado como **B278(b)**, e é o
   que transforma este achado de "esvaziar" em "digitar". Ali, `"2026-"` produz
   um aviso afirmando que **dezembro de 2025** muda de valor.

O segundo é o pior dos dois: não quebra, mente. A tela que existe para dizer
"quais meses fechados mudam" passa a nomear um mês que não está em jogo.

O `SalvarCustoSchema` protege o DADO — nada disso é gravável. O que não está
protegido é a EXIBIÇÃO, e a exibição é a obrigação que a D70 criou.

**Conserto proposto** (não aplicado — gate reporta, não conserta): `nomeDoMes`
devolve o próprio período cru quando não parseia, como o
`formatPeriodLabel` de `lib/period.ts` já faz há dois sprints (`if (!year ||
!month) return period`); e o diálogo só calcula os avisos com
`PeriodoSchema.safeParse(validFrom).success`. Trava: as sete entradas da tabela
acima, mais uma que renderize o diálogo com o campo vazio e afirme que ele
continua de pé.

---

## 6. Definition of done deste gate

- [x] A cadeia de correções da D70 exercida ponta a ponta — resolução, cálculo dos meses afetados e exibição
- [x] 13 mutações sobre o caminho do dinheiro, medidas contra as DUAS suítes
- [x] Determinismo da suíte estabelecido ANTES de medir (B299 fechado)
- [x] Toda sobrevivência classificada: 2 fechadas, 1 equivalente e explicada, 1 deliberadamente não travada com o motivo
- [x] Cenário de falha: entrada parcial e inválida no campo que a D70 tornou obrigatório → **B302**
- [x] Sondas temporárias apagadas
- [x] Suítes finais: **admin 920 · contracts 441 · core 535 · web 412 (+6 skipped) · ui 77**; `pnpm lint` verde nos 7 pacotes
- [ ] **Ação do dono pendente** — §7

---

## 7. O que precisa de ação do dono

1. **B302 não bloqueia o `done`** (🟡), mas o caminho do Firefox/Safari iOS
   merece atenção junto com o **B278(b)**, que é a causa comum: sem widget
   nativo, aquele campo aceita qualquer coisa. Consertar o B278(b) (campo de mês
   com fallback) resolve os dois de uma vez, e é a ordem certa.
2. **B300 vem do gate de segurança e volta aqui pelo M13.** Enquanto ele não
   fechar, existe um estado de banco que a suíte deliberadamente não modela.
3. **Nada aqui exige rerodada de outro gate**: as travas acrescentadas são
   testes, e o único código de produção tocado nesta sessão já está coberto pelo
   `verificar-seguranca` rerodado sobre a mesma árvore.

---

## 8. Resumo executivo (para o dono)

1. **A correção de custo funciona igual nas três telas, e agora está provado do
   jeito difícil**: quebrei o código de propósito em treze pontos e vi quais
   quebras alguma trava pegava. Onze pegaram.
2. **Faltava justamente a trava da coisa que a D70 criou.** A decisão diz que a
   tela é OBRIGADA a listar quais meses fechados mudam antes de salvar — e não
   havia um único teste sobre esses avisos. Achei porque quebrei a
   classificação e nada acendeu. Escrevi três, e a mais importante cobre o caso
   da assinatura digital, onde o preço depende do volume: ali a tela precisa
   avisar que o mês muda **sem** inventar um valor.
3. **Achei um jeito de derrubar o diálogo: apagar o conteúdo do campo de mês.**
   Em Chrome ele quebra; em Firefox e no iPhone, que não têm o seletor de mês,
   é pior — digitar "2026-" faz a tela avisar que **dezembro de 2025** vai
   mudar de valor. Nenhum dado errado é gravado; o problema é o aviso mentir,
   que é justamente o que ele existe para não fazer.
4. **Nada quebrado no caminho**: 920 travas no painel, 441 nos contratos, e tudo
   verde nos cinco pacotes.
