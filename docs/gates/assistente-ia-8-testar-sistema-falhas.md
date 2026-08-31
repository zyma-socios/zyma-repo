# Gate `testar-sistema:falhas` — sprint 8 da `SPEC-ASSISTENTE-IA`

> Rodado em 24/08/2026 · branch `feat/assistente-s8-modelo-pago` · banco de dev
> `ep-falling-mouse-ac8j4kxb`.
>
> A pergunta deste gate não é "funciona?" — é **"como quebra, e quem fica
> sabendo?"**. Neste sprint ela tem um agravante: o objeto é o freio do caixa, e
> freio que falha em silêncio é pior que freio ausente, porque ninguém procura o
> que acha que tem.

## Resumo

| # | cenário | veredito |
|---|---|---|
| F1 | provedor devolve 429 | 🟢 vira `rate_limited` — transitório de verdade |
| F2 | provedor devolve 400 de contexto estourado | 🟢 classe própria (`context_too_long`) |
| F3 | **provedor devolve 400 PERMANENTE (schema)** | 🟢 **CORRIGIDO pela D158** — vira `pedido_invalido`; era `unavailable` |
| F4 | 400 com nome de paciente no corpo | 🟢 não vaza na mensagem nem no `cause` |
| F5 | 401 (chave inválida) | 🟢 `unavailable`, sem citar a chave |
| F6 | banco fora do ar na leitura do gasto | 🟢 fail-OPEN **declarado**, e a rota segue |
| F7 | **o log desse fail-open** | 🟡 **não dizia nada (B422)** — corrigido |
| F8 | alerta da D130 falhando | 🟢 o teto **continua valendo** |
| F9 | falha de leitura envenenando o cache | 🟢 não fica em cache; a próxima tenta de novo |

Arquivos: `packages/core/src/adapters/anthropic-falhas-do-pago.test.ts` (F1–F5) e
`apps/web/test/assistant-teto-da-env.test.ts` (F6–F9).

---

## 🔴 F3 — o conserto da `P6` cobre uma FRASE, não uma CLASSE

⚠️ **CORREÇÃO — a primeira versão deste relatório dizia que a `P6` estava
aberta. Está ERRADO, e o erro é do tipo que faz a próxima sessão redecidir o que
já foi decidido.** A `P6` foi **RESOLVIDA pelo dono em 20/08/2026 e IMPLEMENTADA
no sprint 4**: `context_too_long` entrou na taxonomia, com o classificador
`ehContextoEstourado` e fiação nos dois adapters. O cenário F2 deste gate é a
prova dela funcionando.

☠️ **O que a B421 mostra é outra coisa, e mais estreita: o classificador casa
FRASE, não CONCEITO.** Os quatro padrões de `ehContextoEstourado` falam de
comprimento de contexto — `prompt is too long`, `input token count … exceeds`,
`context length|window`. Medido em 24/08/2026, executando a função:

    ehContextoEstourado("Schema is too complex.")                    → false
    ehContextoEstourado("prompt is too long: 250000 tokens > …")     → true
    ehContextoEstourado("The input token count (1048577) exceeds …") → true

*"Schema is too complex."* é tão **permanente** quanto o contexto estourado — o
payload não vai caber em tentativa nenhuma, com provedor nenhum, nunca — mas cai
no ramo genérico e sai do adapter como `unavailable`, com a mensagem
`Anthropic HTTP 400.`, indistinguível de um 500.

**O que custa hoje** (a D128 v1 não tem queda automática): a pessoa vê *"não
consegui falar com o assistente"*, tenta de novo, e falha idêntico — para sempre,
sem nada no produto dizendo que insistir não adianta.

⛔ **O que vai custar quando a queda automática existir**: a política lerá
`unavailable` e tentará o **segundo provedor com o mesmo payload impossível**.
Duas falhas pagas onde deveria haver um erro honesto e imediato — que é,
literalmente, o cenário que a `P6` escreveu quando ninguém tinha visto acontecer.

## ✅ F3 — RESOLVIDO no mesmo dia: a D158 inverteu o default do 400

O dono decidiu em 24/08/2026: **inverter**, em vez de acrescentar mais um código
por frase. `400` passa a ser permanente até prova em contrário.

- `pedido_invalido` entra em `AssistantFailure`, nos **dois** adapters (a D128 põe
  os dois na cadeia; um provedor que classificasse 400 como transitório faria a
  queda levar o payload impossível justamente para o outro).
- Código próprio no SSE **e texto de produto próprio** — sem isso o erro cairia em
  `provider`, cujo texto convida a tentar de novo, e a pessoa tentaria para
  sempre. Era o defeito que a B421 teria causado.
- ⛔ **`401` continua `unavailable`, de propósito**, com caso guardando: chave
  ruim NESTE provedor é o caso em que cair para o segundo **é** o certo.
- ⚠️ `context_too_long` continua vindo ANTES: os dois são 400 permanentes, mas só
  ele tem conserto automático conhecido (encurtar, D107).

☠️ **O caso de caracterização virou TRAVA** — era exatamente o que o comentário
dele mandava fazer quando a decisão saísse. E a asserção **não depende da frase**:
qualquer 400 novo que um provedor invente cai nela sem ninguém precisar descobrir
a redação primeiro.

⚠️ **A exaustividade do texto de produto é do TIPO, não de teste**:
`TEXTO_DA_RECUSA` é `Record<AssistantStreamErrorCode, …>`, então acrescentar
código sem texto reprova no `tsc`. Foi o que aconteceu enquanto eu escrevia.

⚠️ **Quatro testes antigos afirmavam o default velho** (`400 → unavailable`) e
foram atualizados. A pergunta deles — *o corpo do provedor não vaza* — continua a
mesma; só a classe mudou.

## 🟡 F7 — o log do fail-open não dizia nada (B422)

O `tetoGlobalCruzado` faz **fail-OPEN declarado**: banco fora do ar devolve
`false` e loga. A escolha é defensável e está escrita — fechar por
indisponibilidade transformaria um problema de infraestrutura numa parada de
produto, e a franquia por clínica (D112) é a segunda rede.

☠️ **Mas o log era o único sinal, e ele não tinha informação nenhuma.** A
assinatura é `error(mensagem, erro, campos)` e a chamada passava o objeto de
**campos na posição do erro**:

| | antes | depois |
|---|---|---|
| `errorName` | `NaoErro` | `Error` |
| `message` | `[object Object]` | `Neon indisponível` |
| campo `periodo` | **ausente** | `periodo=[removido]` |

⚠️ **O vizinho dez linhas acima sempre esteve certo** — o alerta da D130 passa o
erro no slot do erro. Dois call-sites da mesma função, um certo e um errado, e
nada acende: nem ESLint, nem tipo (`unknown` aceita qualquer coisa).

Corrigido, com trava provada por mutação: restaurar a chamada antiga deixa o caso
vermelho.

⚠️ **O VALOR do período não aparece, e é desenho** — o `scrub` da observabilidade
redige valor de campo. O que a trava mede é que a **chave** existe; antes o slot
de campos ia vazio e nem a chave saía.

## 🟢 F8 — nada que exista para AVISAR decide se o freio vale

O alerta da D130 mora **dentro** de `tetoGlobalCruzado` e tem `try/catch`
próprio — achado do `evaluator` na 1ª rodada do sprint 7. Exercitado aqui com o
`aiSpendAlert.createMany` estourando de verdade: o teto **continua** sendo
aplicado e a rota devolve 503.

Sem esse `try/catch`, bastaria o aviso passar a lançar para o `catch` de baixo
devolver `false`, o teto deixar de valer, e o log culpar *"não consegui ler o
gasto do mês"* — sobre uma leitura que funcionou.

## 🟢 F4 — o corpo do provedor não vaza (invariante 5)

Exercitado com um nome de paciente e um CPF plantados na mensagem do 400. Nem a
mensagem nem o `cause` os carregam — e a asserção olha a **cadeia serializada**,
que é o que o Sentry envia, não só a mensagem de topo.

---

## O que este gate NÃO cobriu

- ⛔ **Concorrência real** — duas instâncias cruzando o teto no mesmo instante. A
  idempotência do alerta é do banco (`@@unique(period, threshold)`, D154) e foi
  provada no sprint 7; o teto em si não foi exercitado sob corrida aqui.
- ⛔ **Rede degradada** (latência alta, conexão caindo no meio do stream). O
  timeout do adapter tem caso próprio desde o sprint 1, mas não foi remedido
  contra o modelo pago.
- ⚠️ **A rodada paga teve 1 falha em 60 mensagens** (`s8-c03-m1`) que **não foi
  diagnosticada** — o script registra a falha e segue. Uma em sessenta é ruído
  compatível com um 429 transitório, mas isso é hipótese, não medição.
- ⛔ **Nada em produção.**
