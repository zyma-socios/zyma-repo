# Gate `testar-sistema:falhas` — sprint 1 da `SPEC-ICP-CERTILLION`

> Rodado em 24/08/2026 · branch `feat/icp-s1-adapter-certillion` · modo **full**.
>
> A pergunta deste gate não é "funciona?" — é **"como quebra, e quem paga?"**.
> Neste sprint o "quem paga" é literal: cada chamada ao passo 5 é dinheiro, e o
> modo de falha mais caro não é o erro — é a **retentativa** que refaz o passo
> já cobrado. Os cenários abaixo sabotam de verdade e olham o resultado; o port
> é injetado, e **nenhum caso chama a API real**.

## Resumo

| # | cenário | veredito |
|---|---|---|
| F1 | caminho feliz: 1 chamada por passo | 🟢 linha de base |
| F2 | **download falha depois de a assinatura ser cobrada** | 🟢 não re-assina sozinho |
| F2b | **retentar do zero cobra de novo** | 🟡 **dívida da 4.1, agora PROVADA** |
| F2c | o `transactionId` vai ao log antes do download | 🟢 recuperável à mão |
| F3 | **credencial no formato antigo depois do deploy** | 🔴 **crash → corrigido no gate** |
| F4 | provedor ecoa segredo/PHI no corpo do erro | 🟢 não vaza no log |
| F5 | corpo que não é JSON (HTML de gateway) | 🟡 **indistinguível → corrigido** |
| F6 | `200` com `status.code` de "em processamento" | 🟢 é erro |
| F7 | assinatura válida sem `transaction_id` | 🟢 erro explícito |
| F8 | credencial local vencida | 🟢 falha ANTES de chamar |
| F9 | arquivo acima de 100 KB | 🟢 falha ANTES de chamar |
| F10 | `certillion` ligado no sprint 1 (sem a coluna do PKCE) | 🟢 guarda recusa |

Arquivos: `apps/web/test/assinatura-sabotagem.test.ts` (7 casos) e
`packages/core/src/adapters/certillion-signature.test.ts` (os de protocolo).

**Sensor de discriminação** (`scripts/discriminacao.py`), rodado em três alvos:

| alvo | mutações | mortas | teto |
|---|---|---|---|
| `packages/core/src/adapters/certillion-signature.ts` | 37 | **37** | `--max 45`, nenhuma ficou fora |
| `apps/web/lib/signature.ts` | 8 | **8** | `--max 25` |
| `packages/core/src/adapters/mock-signature.ts` | 2 | **2** | `--max 20` |

⚠️ Nas duas primeiras rodadas havia **7 sobreviventes** (1 + 6). As três seções
marcadas abaixo nasceram delas — nenhuma foi encontrada por leitura.

---

## 🔴 F3 — credencial no formato antigo virava crash, não instrução

**O cenário não é hipotético.** A migration que invalida as sessões no formato
da BRy roda **manualmente em produção** neste projeto. Existe, portanto, uma
janela em que o código novo está no ar e o banco ainda tem linha `ATIVA` no
formato velho — e ela abre exatamente quando o médico clica em **assinar**.

O que acontecia: `SignatureCredentialSchema.parse()` nascia **fora do `try`** das
duas actions. O `ZodError` escapava como erro não tratado de server action, e o
médico via uma falha genérica, sem saber que bastava reconectar o certificado.

☠️ **E note de onde vem o defeito**: o `parse()` fora do `try` já estava lá antes
deste sprint, e era **inofensivo** — enquanto só existia um formato, nenhuma
credencial podia ser inválida. Foi a troca de formato que armou a bomba. Código
que não mudou passou a ter defeito porque o vizinho mudou.

**Conserto**: `lerCredencialDaSessao` (safeParse, devolve `null`), e quem chama
responde a frase certa. Vale para qualquer divergência **futura** de formato,
não só a da BRy — por isso devolve `null` em vez de checar o campo `uuidCert`.

Três casos guardam, e o terceiro é o que impede a volta:

1. o schema novo rejeita a forma antiga — cujo shape veio do
   `PscCredentialSchema` que existia até este sprint, não de lembrança;
2. a leitura devolve `null` nos três tipos de lixo **e NÃO rejeita o formato
   certo** — sem essa metade, a trava passaria por rejeitar tudo;
3. 🔒 trava de grafia: as actions não podem voltar a chamar
   `SignatureCredentialSchema.parse(`, e o substituto tem de aparecer no
   arquivo — senão a trava passaria por ausência.

**Sem ID no `BUGS.md`**: nasceu e morreu dentro do sprint (precedente já aplicado
a oito achados, registrado no `AGENTS.md`).

---

## 🟡 F2b — retentar cobra de novo, e agora isso está provado por execução

A `SPEC` declara que `assinarPdf` é provisório e que a idempotência ancorada no
SHA-256 (D52) é a feature 4.2, apoiada na tabela `SignatureAttempt` da 4.1. Até
este gate, isso era **prosa**.

Agora é um caso: duas tentativas depois de o download falhar produzem **duas
chamadas de assinatura** — duas cobranças. O caso passa, e passar é o ponto: ele
documenta o defeito para que ninguém o descubra na fatura.

⛔ **Quando a 4.1 entrar, este caso TEM de ficar vermelho.** É o sinal de que a
dívida morreu; inverta a asserção então, não antes.

⚠️ **Não é regressão deste sprint.** O `signPdf` removido tinha exatamente o
mesmo comportamento numa chamada só — retentar re-assinava igual. O que mudou é
que agora a dívida tem nome, lugar e data para morrer.

**A mitigação que existe hoje** (F2c): o `transactionId` vai ao log **antes** do
download. Com ele, um humano baixa o PDF sem re-assinar. Sem ele, o dinheiro
gasto some sem rastro — e é por isso que o log tem caso próprio guardando a
ordem das duas operações.

E o que o F2 confirma do lado bom: quando o download falha, o adapter **não
tenta se consertar sozinho** re-assinando. O erro sobe. Um adapter "esperto" que
refizesse o passo 5 aqui seria a cobrança dobrada invisível — é exatamente o que
a regra R2 do fornecedor existe para impedir, e é por isso que os três passos
são métodos independentes.

---

## 🟡 F5 — dois diagnósticos diferentes saíam idênticos

Terceira sobrevivente do sensor, e de um tipo que a leitura não pega: o campo
`__nao_era_json` era **gravado e nunca lido**. Trocá-lo por `false` não movia
nada. **Campo que ninguém consome não é diagnóstico — é lixo que parece
diagnóstico.**

O conserto foi dar consumidor a ele, não apagá-lo, porque a distinção é real na
hora do plantão:

- **corpo que não é JSON** → HTML de gateway: servidor ou URL errados. E esta
  API tem **dois** servidores, com `404` para quem troca (regra R16);
- **JSON sem envelope de status** → contrato divergindo.

Sem o campo, os dois saíam `code: null, name: null, detail: null`. O log ganhou
`corpoNaoEraJson` e `rota` (qual dos seis passos), com caso guardando os dois.

⚠️ O caso do F4 (log limpo) assere o objeto **inteiro** — então campo novo sem
atualizar o esperado seria falso negativo. Foi atualizado junto.

---

## 🟢 F4 — o provedor ecoa, o log não

O caso planta uma resposta de erro com `access_token` e um campo de documento no
corpo, e assere que **nenhum dos dois** aparece no que foi logado: sai só o
envelope `{http, code, name, detail, corpoNaoEraJson, rota}`.

É a disciplina da **B373** aplicada antes de o defeito existir — e vale lembrar
que a B373 nasceu justamente de um adapter de assinatura (`bry-signature.ts`)
que jogava 500 chars do corpo do provedor no `cause`, por indireção que a trava
não pegava. Aquele arquivo saiu neste sprint.

---

## 🟢 F8/F9/F10 — as três falhas que custam zero por falharem cedo

As três economizam uma chamada paga ou uma autorização queimada:

- **F8**: credencial local vencida → `SignatureAuthExpiredError` **antes** do
  `fetch`. O caso assere que o `fetch` espião **não foi chamado**.
- **F9**: PDF acima de 100 KB → erro antes do upload. O limite é rígido; a
  chamada seria recusada de qualquer forma, e falhar aqui dá mensagem melhor.
- **F10**: com `SIGNATURE_ADAPTER=certillion`, a `startSignatureAuth` **recusa**
  antes de mandar o médico ao PSC, porque o `code_verifier` ainda não tem onde
  ser persistido (a coluna é da feature 2.1). Deixar seguir queimaria uma
  autorização real num fluxo que o `/token` recusaria com `invalid_grant`
  **depois** de o médico já ter autenticado no celular.
  ⚠️ **Este é o único dos dez verificado por LEITURA do código, não por
  execução** — a `startSignatureAuth` exige mocks de contexto, banco e sessão
  que não foram montados neste gate. Está declarado como tal; quem quiser
  fechá-lo por execução, o lugar é o gate do sprint 2, quando a coluna existir e
  o fluxo puder ser exercitado inteiro.

## Veredito

🟢 **PASSA**, com **três achados corrigidos dentro do gate** (F3 🔴, F5 🟡 e o
`AC-1.3.4` sem trava, reportado no gate de features) e **uma dívida declarada e
provada** (F2b), que só morre na feature 4.1.

⚠️ O que este gate **não** cobriu, e ninguém deve ler como coberto: qualquer
comportamento do fornecedor real. Todo cenário aqui é contra um dublê, e dublê
confirma a forma que **eu** escrevi. A forma que a Certillion entrega só é
conhecida depois da primeira chamada paga — que é o `AC-1.2.1`, e continua
aberto.
