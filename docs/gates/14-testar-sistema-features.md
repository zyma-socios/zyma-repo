# Gate `testar-sistema:features` — Sprint 14 (Histórico de cobrança do cliente)

- **Data**: 2026-08-15
- **Skill**: `testar-sistema`
- **Árvore**: branch `dev`, `adce04c` + as travas que este gate exigiu (§3)
- **Escopo**: a superfície inteira do sprint — `chargeFactFromInvoice`,
  `chargeFactFromRefund`, `invoiceIdFromCharge`, `gravarCobranca` e os dois
  `return` cedo do webhook, `classificarCobrancas`, `traduzirRecusa`,
  `readTenantCharges`, `getTenantCharges`, `HistoricoDeCobrancaBloco`,
  `AvisoDeDuplicataNoTopo` e a composição da ficha
- **Método**: **mutação**. 27 quebras deliberadas; "sobreviveu" é o único
  resultado que interessa
- **Veredito**: 🟢 PASSA na emissão · ⚠️ **PARCIALMENTE DERRUBADO em 15/08** pelo
  `evaluator` — ver o adendo no fim. **27 mutações, 27 mortas**, mas **3
  sobreviveram na primeira passada** e só morreram depois de o gate exigir um arquivo de teste
  que não existia (§2). O achado é o produto deste gate, não o número final.

> ⚠️ **Quem rodou**: o mesmo agente que codou o sprint, a pedido do dono
> (15/08/2026). Isso é uma fraqueza declarada da prova: o método de mutação a
> reduz — a quebra é mecânica e o veredito é binário —, mas ele não substitui um
> par de olhos independente sobre o que ficou de FORA da lista de mutações. O
> `evaluator` deve tratar este relatório como prova forte de que as 27 estão
> travadas, e não como prova de que 27 era a lista certa.

---

## 0. Por que mutação, e não cobertura

A régua do projeto já foi paga três vezes: o sprint 9 entregou uma feature
inteira sem chamador e 884 travas não notaram; o sprint 10 teve a aba da linha do
tempo em branco com 972 verdes (B320); o sprint 12 entregou seis mutações verdes
sobre o caminho do dinheiro.

**Suíte verde não é critério, e cobrir as duas pontas não prova o fio.** Este
gate rodou 27 mutações e a lista foi montada para atacar os três lugares onde o
sprint 14 pode mentir em silêncio:

1. o **classificador**, que decide quando o painel manda um humano devolver
   dinheiro;
2. a **ingestão**, onde um evento perdido não deixa rastro;
3. a **tela**, onde a feature pode ser apagada sem nada ficar vermelho.

---

## 1. As 27 mutações

### 1.1 O classificador (`packages/contracts/src/tenant-charge.ts`)

| # | Mutação | O que ela produz | Resultado |
|---|---|---|---|
| M1 | `sucessos >= 2` → `>= 3` | a porta 1 nunca dispara: o cenário 2 do dono volta a escapar | ✅ morta (contracts + admin) |
| M2 | `<` → `<=` na sobreposição de período | **toda renovação** vira alerta de duplicata | ✅ morta (contracts) |
| M3 | `exigeEstorno: saldo >= 2` → `estornos === 0` | 3 cobranças com 1 estorno param de exigir devolução | ✅ morta (contracts) |
| M4 | `kind === "SUCESSO"` → `!== "FALHA"` | o estorno passa a contar como cobrança | ✅ morta (contracts + admin) |
| M5 | linha sem fatura cai num balaio comum | duas cobranças sem relação viram duplicata **inventada** | ✅ morta (contracts) |
| M6 | o estorno deixa de herdar o grupo pelo `stripeChargeId` | duplicata devolvida continua mandando estornar | ✅ morta (contracts) |
| M7 | a ordem DENTRO do grupo inverte | "tentou, falhou, pagou" se lê de trás para frente | ✅ morta (contracts) |
| M8 | os grupos vêm do mais antigo para o mais novo | a cobrança de hoje fica no fim da lista | ✅ morta (contracts + admin) |
| M9 | código sem tradução ganha "Falha no pagamento." | a frase inventada faz todo mundo ignorar | ✅ morta (contracts + admin) |
| M10 | o código cru some do retorno | o suporte perde o caminho de escalar ao Stripe | ✅ morta (contracts + admin) |
| M11 | `saldo = sucessos` (sem abater estorno) | a D74 morre inteira | ✅ morta (contracts + admin) |

**M2 é a mais barata de introduzir e a mais cara de operar.** Faturas
consecutivas compartilham o instante da virada — agosto termina exatamente quando
setembro começa. Com `<=`, toda renovação acenderia o alerta, e em duas semanas
ninguém leria mais a tela. É a lição da DIV9 aplicada a um `=` de um caractere.

### 1.2 A ingestão (`apps/web/.../webhooks/stripe/route.ts`)

| # | Mutação | O que ela produz | Resultado |
|---|---|---|---|
| M12 | `occurredAt: event.criadoEm` → `new Date()` | o fato de ontem aparece hoje | ✅ morta (web) |
| M13 | `failureCode`/`failureMessage` gravados como `null` | a recusa fica sem motivo | ✅ morta (web) |
| M14 | `periodStart`/`periodEnd` gravados como `null` | some a âncora da porta 2 | ✅ morta (web) |

E as três da entrega, reconferidas neste gate (já registradas no commit
`8b538af`): `gravarCobranca` movido para depois da guarda do B117 (1
reprovação), `!event.subscription` de volta ao `return` cedo (2), e `externalRef`
virando a fatura (3).

### 1.3 A leitura (`apps/admin/lib/business-data-access.ts`)

| # | Mutação | O que ela produz | Resultado |
|---|---|---|---|
| M18 | `orderBy` por `createdAt` | a lista ordena pela gravação, não pelo fato | ✅ morta (admin) |
| M19 | `truncado: false` fixo | o teto passa a cortar em silêncio | ✅ morta (admin) |
| M20 | `chargeRegistryStart()` → `null` | a data de início do registro some | ✅ morta (admin) |
| M21 | `take: COBRANCAS_TETO` → `take: 3` | o teto encolhe sem ninguém saber | ✅ morta (admin) |

### 1.4 A tela (`_components/cobrancas.tsx` e a ficha)

| # | Mutação | O que ela produz | Resultado |
|---|---|---|---|
| M22 | some a frase de resumo do grupo | o agrupamento passa a existir **só visualmente** | ✅ morta (admin) |
| M23 | "Recusada" ganha `variant="danger"` | as duas leituras colapsam no mesmo vermelho | ✅ morta (admin) |
| M24 | some o `<DesdeQuando>` | a lista vazia volta a calar | ✅ morta (admin) |
| M25 | some o alerta de duplicata do bloco | a duplicata deixa de saltar | ✅ morta (admin) |
| M26 | o aviso do topo para de filtrar por `exigeEstorno` | duplicata já estornada volta a pedir estorno | ✅ morta (admin) |
| M27 | some o aviso de corte do teto | teto silencioso (DIV9) | ✅ morta (admin) |

E as duas da entrega: remover a seção de cobrança da aba (5 reprovações) e
remover o aviso do topo (1). A primeira é a classe do **B320/B329**.

---

## 2. ⚠️ O ACHADO — três mutações sobreviveram na primeira passada

**As três, no mesmo lugar**: `chargeFactFromInvoice` e `chargeFactFromRefund`,
em `packages/core/src/adapters/stripe-payment.ts`. **Não havia um único teste
sobre elas.**

| # | Mutação | O que ela produz em produção |
|---|---|---|
| M15 | `amountCents` sempre de `amount_paid` | tentativa recusada gravada com **R$ 0,00** |
| M16 | `decline_code` trocado por `code` | "o cartão foi recusado" no lugar de "sem limite" |
| M17 | estorno usa `amount_refunded` (cumulativo) | o segundo estorno parcial **conta o primeiro de novo** |

**Por que o resto da suíte não pegava**: `webhook-cobranca.test.ts` injeta o fato
JÁ NORMALIZADO — ele mede o que o handler faz com o fato, não de onde o fato
veio. `stripe-payment.test.ts` cobre o snapshot da assinatura e nunca olhou a
cobrança. Era o ponto cego exato **entre** as duas camadas, e é o formato mais
comum de buraco neste repositório: as duas pontas escritas, testadas e corretas,
e a costura sem dono.

**Por que as três são graves apesar de não quebrarem nada.** Nenhuma delas
derruba o webhook, corrompe linha ou reprova build. As três **mentem um número**
na única tela que responde uma disputa de dinheiro:

- **M15** faz a tela dizer *"R$ 0,00 — recusada"* a quem está olhando uma
  autorização de R$ 249 pendente no cartão. A resposta do suporte passa a ser
  "não cobramos nada", que é falso do ponto de vista de quem tem o extrato na
  mão.
- **M16** troca a frase que decide a conversa: *"o banco recusou"* manda o
  cliente ligar para o banco; *"saldo ou limite insuficiente"* manda ele trocar
  de cartão. Guardar o genérico quando o específico existe joga fora exatamente o
  que o sprint 15 vai usar.
- **M17** é a pior das três porque erra **para o lado errado**: ela infla a
  devolução registrada, e o saldo da duplicata passa a dizer "já devolvemos" com
  dinheiro do cliente ainda parado. É o inverso do que a D74 existe para impedir.

---

## 3. O que o gate exigiu, e que já está na árvore

`packages/core/src/adapters/stripe-cobranca.test.ts` — **19 testes** sobre a
extração do fato de cobrança. Não é código de produção novo: **o código estava
certo**; o que faltava era a trava. As três mutações foram reaplicadas contra o
arquivo novo e **as três morreram**.

O arquivo cobre, além das três: fatura sem período de serviço, período sem fim,
sucesso que nunca carrega motivo de recusa, `charge.refunded` sem
`subscription` (para o relógio do B117 não avançar à toa), a resolução
`payment_intent → invoicePayments.list` (porque `charge.invoice` **não existe**
na versão de API deste SDK), a forma legada, e o estorno que não chega a fatura
nenhuma.

---

## 4. Suítes, depois do gate

| Pacote | Antes | Depois |
|---|---|---|
| `@repo/core` | 535 | **554** |
| `@repo/contracts` | 473 | 473 |
| `admin` | 1065 | 1065 |
| `web` | 431 (+6 skipped) | 431 (+6 skipped) |

Lint e tipos limpos, pacote a pacote.

---

## 5. O que este gate NÃO cobriu

- **Carga e arquitetura** (passos 3 e 4 da skill). A superfície do sprint é uma
  escrita a mais dentro de uma transação que já roda e uma leitura com teto
  declarado de 100 linhas por cliente — não há pico realista a medir enquanto a
  base de produção está vazia de clínicas. Fica registrado como **não medido**,
  não como aprovado.
- **A tela em navegador**: exige sessão autenticada com 2FA TOTP. É o critério 14
  do sprint, e ele é dos gates `conserta-design-ruim` e `acessibilidade`.
- **Entrega real do Stripe**: as mutações provam o que o código faz com o evento;
  nenhuma prova que o Stripe entrega dois `invoice.payment_succeeded` quando a
  mesma fatura é paga duas vezes. Ver o limite conhecido em
  `entrega_do_coder.limite_conhecido_da_ingestao`, na SPEC.


---

# ⚠️ ADENDO — 15/08/2026: o `evaluator` derrubou parte deste relatório

Este gate declarou 🟢 e a declaração era **verdadeira sobre as mutações e falsa
sobre o que elas provavam**. O `evaluator`, avaliando o sprint no mesmo dia,
achou um 🔴 dentro justamente do trecho que o §2 e o §3 celebram como fechado.

## O que caiu

**A mutação M16 e os testes que a mataram estavam medindo o campo errado.**

O §3 registra que `stripe-cobranca.test.ts` fechou o buraco de
`chargeFactFromInvoice`, e a tabela do §1.2 dá M16 (*"`decline_code` trocado pelo
`code` genérico"*) como morta. As duas coisas continuam factualmente certas — e
irrelevantes, porque **`invoice.last_finalization_error` não é onde o Stripe põe
a recusa de cartão**. O SDK instalado documenta esse campo como o erro da
tentativa de FINALIZAR a fatura, limpo quando a finalização dá certo; numa fatura
de assinatura ela dá certo e só então a cobrança é tentada. O motivo mora em
`PaymentIntent.last_payment_error`.

Em produção, os acceptance criteria 1 e 13 exibiriam sempre *"o Stripe não
informou o motivo da recusa"*. Verdes aqui, mudos lá.

## ⚠️ Por que ESTE gate não podia pegar, e o que isso ensina

**Porque eu escrevi a fixture e o código com a mesma crença.** A mutação testa se
o código faz o que a fixture prevê; quando os dois nascem da mesma suposição
errada, matar a mutação prova coerência interna, não correção.

Mutação é forte contra **omissão** (o teste que não existe) e cega contra
**premissa** (o dado que não é assim). O §2 deste relatório celebra ter achado
três omissões — e passou reto por uma premissa. Só um par que não escreveu
nenhum dos dois arquivos abriria o SDK para conferir.

É a régua que o `evaluator` justifica: ele não é redundância de processo, é a
única passada que pode discordar da premissa.

## O que mudou na árvore

`motivoDaRecusa()` lê o `last_payment_error` do PaymentIntent (só em
`invoice.payment_failed`), com `last_finalization_error` de retaguarda, e a
fixture passou a ter a **forma do payload real**. Reaplicar o defeito original
reprova **4 testes**.

Os dois 🔵 do `evaluator` (A3: `resumoDoGrupo` com só um dos cinco ramos travado;
A4: `chargeIdFromInvoice` podendo devolver `null` sempre) também foram fechados —
10 travas novas, e as mutações dele reprovam 1 e 3 testes.

**Contagem atualizada**: 32 mutações conhecidas sobre esta superfície (28 minhas
+ 4 do `evaluator`), todas mortas. Suítes: admin 1086 · web 443 (+6) ·
contracts 473 · core 563.
