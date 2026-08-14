# Gate `testar-sistema:features` — Sprint 13 (Capital de giro)

- **Data**: 2026-08-14
- **Skill**: `testar-sistema`
- **Árvore**: branch `dev`, `230ad2f` + as travas de acessibilidade deste lote
- **Escopo**: a superfície inteira do sprint — `readSaldoMaisRecente`,
  `custoMensalDeCaixa`, `informarSaldo`, `informarSaldoAction`,
  `montarCapitalDeGiro`, `CapitalDeGiroCard` e `SaldoDialog`
- **Método**: **mutação**. 20 quebras deliberadas no caminho do dinheiro;
  "sobreviveu" é o único resultado que interessa
- **Veredito**: 🟢 **PASSA** — **20 mutações, 20 mortas**, e uma trava ausente
  encontrada em código ALHEIO no caminho (§4)

---

## 0. Por que mutação, e não cobertura

Este projeto já pagou a conta duas vezes. O sprint 9 entregou uma feature
inteira sem chamador e 884 travas não notaram. O sprint 12 entregou seis
mutações verdes sobre o caminho do dinheiro, e a obrigação central da D70 — os
avisos da tela — não tinha um único teste.

A régua que ficou: **suíte verde não é critério, e cobrir as duas pontas não
prova o fio.** Por isso `montarCapitalDeGiro` nasceu como função pura em
`@repo/contracts` em vez de virar montagem dentro da action: o fio é a parte que
só é exercível se alguém a puser onde dá para exercer.

---

## 1. As 20 mutações

### 1.1 O divisor — as três decisões que erram para o lado que faz conferir

| # | Mutação | Resultado |
|---|---|---|
| N1 | a média usa `competenceDate` em vez de `cashDate` | ✅ morta (admin) |
| N2 | some `voidedAt: null` — estornado passa a contar | ✅ morta (admin) |
| N3 | o mês CORRENTE entra na média | ✅ morta (admin) |
| P4 | mês zerado volta a entrar na média | ✅ morta (contracts+admin) |

As três decisões e o motivo de cada uma:

1. **Caixa, não competência.** O que esvazia a conta bancária é dinheiro saindo.
   Competência responde "quanto custou o mês"; caixa responde "quanto o mês
   tirou do banco", e é esta a pergunta que "quantos meses aguento" faz.
2. **O mês corrente fica de fora** — está pela metade. Incluí-lo diria "aguento
   9 meses" no dia 3, porque só houve três dias de despesa.
3. **Mês zerado sai da média** (confirmado pelo dono): mês sem custo quase
   sempre significa "ainda não lançaram".

As três erram na mesma direção — a que faz conferir, nunca a que autoriza tirar
dinheiro. Uma folga inflada é o erro caro, e ele aparece dois meses depois.

### 1.2 A leitura do saldo

| # | Mutação | Resultado |
|---|---|---|
| N4 | some o desempate por `createdAt` | ✅ morta (admin) |
| N5 | a observação mais ANTIGA passa a ganhar | ✅ morta (admin) |

⚠️ O N4 é a mutação que mais importa aqui. Duas observações do MESMO dia
significam que alguém corrigiu a primeira; sem o segundo nível de ordenação, o
desempate fica com o que o Postgres devolver — **o buraco exato do B290, e aqui
ele escolheria entre dois saldos.**

### 1.3 A escrita

| # | Mutação | Resultado |
|---|---|---|
| N6 | a trilha do saldo vira `finance.entry_created` | ✅ morta (admin) |
| N7 | a trilha carimba a digitação em vez do extrato | ✅ morta (admin) |
| N10 | o autor passa a poder vir do corpo da requisição | ✅ morta (admin) |
| N8 | a action aceita data no futuro | ✅ morta (admin) |
| N9 | saldo e custo trocam de posição no `Promise.all` | ✅ morta (admin) |

O **N8** guarda a recusa que o Zod não podia fazer: o schema não sabe que dia é
hoje sem carimbar "agora" dentro de um contrato que o cliente também usa — e o
estrago de aceitar é irreversível pela tela. Sem `DELETE` no GRANT, um extrato
datado de 2027 vira "o mais recente" e nenhuma observação real o substitui até
2027 chegar.

### 1.4 O card

| # | Mutação | Resultado |
|---|---|---|
| P1 | saldo ausente vira R$ 0,00 | ✅ morta (admin) |
| P2 | o aviso de saldo velho some | ✅ morta (admin) |
| P3 | a folga passa a dividir por zero | ✅ morta (contracts+admin) |
| P5 | "faltam" e "sobram" trocam de palavra | ✅ morta (admin) |
| P6 | a data da observação some do card | ✅ morta (admin) |

O **P1** e o **P3** são as duas leituras que este card existe para não emitir:
`R$ 0,00` diz que a empresa quebrou, e `Infinity meses de folga` autoriza tirar
tudo. Nenhuma das duas é o que aconteceu quando o que houve foi ninguém ter
digitado o saldo.

O **P5** é a lição do B273 aplicada: o valor absoluto é o MESMO nos dois casos, e
só a palavra distingue "preciso guardar mais 10 mil" de "posso tirar 10 mil".

### 1.5 O diálogo

| # | Mutação | Resultado |
|---|---|---|
| Q1 | a ajuda dos campos volta a ser muda para leitor de tela | ✅ morta (admin) |
| Q2 | a tela deixa passar data no futuro | ✅ morta (admin) |
| Q3 | some o `max` nativo do campo de data | ✅ morta (admin) |
| Q4 | envia o instante da digitação em vez do dia do extrato | ✅ morta (admin) |

Q2 e Q3 são camadas diferentes da **mesma** garantia, e as duas têm trava
própria de propósito: o `max` nativo não vale em Firefox nem Safari iOS (onde o
campo degrada para texto livre — mesma causa do B278b), e a checagem no envio
não vale se alguém montar a requisição fora da tela. A terceira camada é o
servidor (N8).

---

## 2. Cenários de falha exercidos

| Cenário | O que acontece |
|---|---|
| Trilha de auditoria indisponível na escrita | ✅ **nada é gravado** — a `$transaction` do dublê publica só no fim, e a linha não sai do buffer. Invariante 8 |
| Nenhuma observação de saldo | ✅ `null`, e o card diz "informe o saldo" — nunca R$ 0,00 |
| Nenhum mês fechado com custo | ✅ folga `null` com a frase que diz que falta o divisor |
| Nenhum dos dois | ✅ traço nas três leituras, com causa distinta declarada em cada |
| Saldo de 60 dias atrás | ✅ selo `desatualizado` + `role="alert"`, e o número CONTINUA visível |
| Duas observações no mesmo dia | ✅ a última digitada ganha, e a primeira fica no banco |
| Payload com `createdByAdminId` forjado | ✅ descartado; o autor vem da sessão |
| Data do extrato no futuro | ✅ recusada em três camadas |
| Meta fora de 1–36 | ✅ recusada na tela e no schema, com a faixa na mensagem |

---

## 3. O que este gate NÃO prova

- **A tela no navegador.** Nenhum agente autentica no painel (2FA), então
  layout real, contraste medido no DOM e comportamento em 375px ficam para a
  conferência do dono. O que se prova aqui é estrutura e comportamento em jsdom.
- **O banco.** Nenhum teste toca banco real (regra do projeto). Que o `REVOKE
  ALL` da migration funcionou está provado pelo guard `check-app-write-grants`,
  que desde este lote roda no `lint` do `@repo/db` — 12/12.
- **A migration em produção.** `20260814040000_company_cash_balance` **não está
  em produção**, como as outras cinco do intervalo.

---

## 4. ⚠️ A trava ausente que apareceu no caminho — e era de código alheio

Ao ligar `custoMensalDeCaixa` ao painel, o `financeiro-acoes.test.ts` começou a
falhar. A causa não era a feature nova.

O dublê de `companyLedgerEntry.findMany` daquele arquivo entendia **só** o `OR`
de duas datas (o painel do mês) e tinha:

```js
if (!where?.OR) return true;   // devolve a tabela INTEIRA
```

Qualquer consulta com outra forma de `where` recebia **todas** as linhas. A
média do sprint 13 teria somado receita e lançamento estornado, e **nenhuma
trava daquele arquivo reprovaria** — o dublê estaria aplicando uma garantia que
o código não tem, que é a definição do problema.

É a **quinta ocorrência** da forma do B222 neste projeto (B182, B222, B292,
B293, e esta). Corrigido no mesmo lote: cada filtro só age se o `where` o
trouxe, e chave desconhecida **lança** em vez de ser ignorada.

**A lição que fica**, e ela é sobre método: o dublê não falhou quando foi
escrito — ele falhou quando o código ao redor cresceu. Dublê permissivo é uma
dívida que vence na primeira consulta nova, e quem paga é o sprint seguinte.

---

## 5. Definition of done

- [x] A superfície inteira do sprint exercida — dados, action, aritmética e tela
- [x] 20 mutações no caminho do dinheiro, medidas contra as DUAS suítes
- [x] Toda sobrevivência classificada — **não houve nenhuma**
- [x] Cenários de falha: nove, incluindo os três de ausência que definem a tela
- [x] Sondas temporárias apagadas
- [x] Suítes: **admin 957 · contracts 448**; `pnpm lint` verde nos 7 pacotes
- [ ] **Conferência do dono no navegador** — pendente, e só ele executa

---

## 6. Resumo executivo (para o dono)

1. **Quebrei o código de propósito em vinte pontos e vi quais quebras alguma
   trava pegava. Todas as vinte.** Inclusive as que mais importam: o saldo
   ausente virando "R$ 0,00", a folga virando um número infinito quando não há
   custo lançado, e a média trocando o regime de caixa pelo de competência.
2. **A conta erra para o lado seguro em três lugares**, e isso é decisão, não
   acaso: mês pela metade não entra, mês sem custo lançado não entra, e o que
   conta é dinheiro saindo do banco. Se a folga estiver errada, ela estará
   pessimista — nunca otimista. Otimista é a que autoriza um repasse que não
   devia acontecer.
3. **A data do extrato viaja separada da data em que você digita**, e testei que
   não se misturam. Conferir o extrato de sexta na segunda registra um saldo de
   sexta, e a tela diz "observado em 02/08" em vez de fingir que é de hoje.
4. **Data no futuro é barrada em três camadas.** Não é excesso de zelo: sem
   poder apagar, um extrato datado de 2027 ficaria sendo "o mais recente" até
   2027 chegar, e nenhuma correção pela tela resolveria.
5. **Achei um problema antigo no caminho**, num teste do Financeiro que já
   existia: ele fingia filtrar e devolvia tudo. Não causava erro visível ainda,
   e causaria no primeiro relatório novo. Consertado.
