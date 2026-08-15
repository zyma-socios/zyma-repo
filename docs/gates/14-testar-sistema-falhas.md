# Gate `testar-sistema:falhas` — Sprint 14 (Histórico de cobrança do cliente)

- **Data**: 2026-08-15
- **Skill**: `testar-sistema`, passo 2 (cenários de falha)
- **Árvore**: branch `dev`, `adce04c` + o conserto que este gate exigiu (§2)
- **Método**: sabotagem de verdade — dependência derrubada, payload sujo,
  reentrega e entregas SIMULTÂNEAS. Cada cenário virou teste.
- **Veredito**: 🟡 **PASSA COM ACHADO CORRIGIDO** — 22 cenários exercitados, 21
  já falhavam bem. **1 falhava mal e foi consertado neste gate** (§2).

> ⚠️ **Quem rodou**: o mesmo agente que codou o sprint, a pedido do dono. O
> achado do §2 é a evidência de que a passada não foi decorativa — mas continua
> valendo o alerta do gate irmão: um par independente veria cenários que não
> estão nesta lista.

---

## 0. O que "falhar bem" significa AQUI

A tela responde uma disputa de dinheiro. Os estragos possíveis, nomeados e
ordenados antes de sabotar qualquer coisa:

| # | Estrago | Por que é dessa gravidade |
|---|---|---|
| 1 | **Linha de cobrança duplicada** | o painel acusa duplicata onde houve UMA cobrança, e o suporte devolve dinheiro que não saiu — a D73 chama isso de pior que não alertar |
| 2 | **Evento perdido em silêncio** | um 200 sobre falha faz o Stripe parar de reentregar, e a linha some **para sempre**: `invoices.list` devolve o estado ATUAL da fatura, então não há varredura que a reconstrua |
| 3 | **Meia gravação** | `StripeEvent` gravado e cobrança não: o evento fica marcado como processado |
| 4 | **Lista vazia por erro** | vazio é lido como "nunca foi cobrado", e o suporte repete isso ao cliente |

---

## 1. Os cenários exercitados

### 1.1 Ingestão — `apps/web/test/webhook-cobranca-falhas.test.ts` (12)

| Sabotagem | Esperado | Observado |
|---|---|---|
| banco cai na escrita da cobrança | 500, **nada** gravado, `StripeEvent` revertido junto | ✅ |
| idem, no caminho do ESTORNO | 500, nada gravado | ✅ |
| a escrita da ASSINATURA falha | a cobrança cai **junto** — senão a reentrega cria a 2ª linha | ✅ |
| Stripe fora do ar na normalização | status ≥ 400 (o Stripe reentrega), nada gravado, Sentry | ✅ |
| reentrega do mesmo evento | 200 `duplicate`, **uma** linha | ✅ |
| **duas entregas SIMULTÂNEAS do mesmo evento** | **uma** linha, 200 nos dois | ✅ |
| duas entregas simultâneas de eventos **diferentes** da mesma fatura | **duas** linhas | ✅ |
| cobrança sem fatura e sem período | grava assim mesmo, 200 | ✅ |
| valor zero | grava **zero**, sem substituir | ✅ |
| evento sem assinatura e sem cobrança | ignora sem gravar nem o `StripeEvent` | ✅ |
| evento sem tenant | não grava — não há sob qual RLS escrever | ✅ |
| erro técnico na resposta | não vaza host nem porta | ✅ |

**O par de corrida é o que mais valia medir**, e é o par: uma trava por ENTREGA
tem de segurar o mesmo evento duas vezes **e** deixar passar dois eventos
diferentes da mesma fatura. Uma trava por FATURA passaria no primeiro e
reprovaria no segundo — e é a mutação que o gate irmão já mata.

> ⚠️ **Nota de método, e ela é um quase-erro meu.** A primeira versão do dublê de
> transação fazia rollback por SNAPSHOT (copiar o estado e restaurar). Sob
> concorrência isso mede errado de um jeito traiçoeiro: a transação que falha
> **apaga** as linhas que a outra commitou, o que o Postgres não faz. Os dois
> testes de corrida devolveram zero linhas e pareciam defeito do código de
> produção. O dublê virou **fila de operações pendentes** (o modelo que
> `webhook-memoria-sabotagem.test.ts` já usa), com reserva imediata do único.
> Vermelho pelo motivo errado é uma prova falsa, e se parece muito com a
> verdadeira.

### 1.2 Leitura no painel — `apps/admin/test/cobrancas-falhas.test.ts` (10)

| Sabotagem | Esperado | Observado |
|---|---|---|
| banco fora na consulta | `internal`, **nunca** `ok:true` com lista vazia | ✅ |
| a contagem falha | falha honesta, não um total inventado | ✅ |
| mensagem de erro ao operador | sem host, sem porta | ✅ |
| **`chargeRegistryStart()` falha** | degradar para `null` | ❌ **derrubava tudo** → §2 |
| linhas sem fatura, sem charge e sem período | classifica sem estourar, **e sem duplicata inventada** | ✅ |
| período com início e sem fim | não vira duplicata inventada | ✅ |
| valor zero no banco | lido como zero, não como ausência | ✅ |

---

## 2. ⚠️ O ACHADO — e ele já está consertado na árvore

**Uma consulta ao CATÁLOGO do banco derrubava a tela de dinheiro inteira.**

`chargeRegistryStart()` lê `_prisma_migrations` para responder *"desde quando
esta base registra cobrança"* — uma frase de rodapé. Ela vivia dentro do mesmo
`Promise.all` das duas leituras que importam, então qualquer falha nela
(`permission denied for table _prisma_migrations`, a tabela ausente numa base
restaurada, um timeout) rejeitava a leitura inteira. A action devolvia
`internal`, e a tela dizia *"não foi possível carregar o histórico de
cobrança"* — com as cobranças **existindo e legíveis** no banco.

**Por que isso é grave e não cosmético:** inverte a hierarquia. A frase é a parte
dispensável; as cobranças são o produto. E o modo de falha é o pior possível
para uma denúncia: o suporte abre a ficha durante uma reclamação de cobrança
duplicada, vê "não foi possível carregar", e vai ao Stripe — por causa de uma
consulta de catálogo.

**Por que nenhum teste pegava:** os quatro testes que exercitam `registroDesde`
armavam o valor de retorno (data ou `null`). Nenhum armava a **rejeição**. É a
diferença entre testar o valor e testar a dependência.

**O conserto** (`business-data-access.ts`, `readTenantCharges`): um `.catch` que
degrada para `null` **e registra em observabilidade**. O grau de degradação certo
já existia e faltava chegar até ele — `cobrancas.tsx` sabe tratar `null` e diz,
com todas as letras, que não conseguiu determinar desde quando a base registra,
mandando conferir no Stripe antes de responder ao cliente.

A degradação **não** é silenciosa: sem o `capturarFalha`, a base inteira passaria
a dizer "não sei desde quando" e ninguém descobriria por quê.

**As duas mutações que travam o conserto**, aplicadas e revertidas:

| # | Mutação | Resultado |
|---|---|---|
| M20 | a data some (o `Promise` vira `null` direto) | ✅ morta |
| M28 | o `.catch` some — a falha volta a derrubar o histórico | ✅ morta |

---

## 3. O que este gate NÃO cobriu

- **Carga** (passo 3 da skill) e **stress de arquitetura** (passo 4). A
  superfície é uma escrita a mais dentro de uma transação que já roda e uma
  leitura com teto de 100 linhas por cliente. Sem clínica em produção não há pico
  realista a medir — registrado como **não medido**, não como aprovado.
- **Falha do Stripe em produção** (webhook não configurado, segredo errado no
  deploy): é a mesma superfície do sprint 2 e já tem tratamento; nada novo do 14
  a exercer ali.
- **Corrida REAL no Postgres** (dois workers, duas conexões). O que foi medido é
  a corrida no dublê, com reserva imediata do único imitando o banco. O único de
  verdade está na migration e foi conferido pela sonda de RLS
  (`14-verificar-seguranca-full.md`).

---

## 4. Suítes, depois do gate

| Pacote | Antes | Depois |
|---|---|---|
| `web` | 431 (+6 skipped) | **443** (+6 skipped) |
| `admin` | 1065 | **1075** |
| `@repo/core` | 554 | 554 |
| `@repo/contracts` | 473 | 473 |
