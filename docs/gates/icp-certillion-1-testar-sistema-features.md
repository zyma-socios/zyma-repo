# Gate `testar-sistema:features` — sprint 1 da `SPEC-ICP-CERTILLION`

> Rodado em 24/08/2026 · branch `feat/icp-s1-adapter-certillion` · modo **full**.
>
> A pergunta deste gate é **"funciona?"**. Neste sprint ela tem um limite duro
> que precisa aparecer no topo, não no rodapé: **não existe sandbox na
> Certillion**. Toda assinatura é ICP-Brasil real, sai de um balde único de
> 200/mês e é cobrada. Então "funciona" foi respondido de duas formas
> diferentes, e só uma delas é execução contra o fornecedor — **essa não foi
> feita**, e o gate diz onde isso deixa cada critério.

## Resumo

| # | o que | veredito |
|---|---|---|
| A1 | os 6 passos da API, um a um, com `fetch` injetado | 🟢 27 casos |
| A2 | PKCE S256 — par conferido contra `node:crypto` independente | 🟢 |
| A3 | cache do token de sistema, com a validade CONCEDIDA | 🟢 corrigido no gate |
| A4 | `200` com `status.code ≠ 140` tratado como erro | 🟢 |
| A5 | os 14 `status.code` → erro de domínio | 🟢 |
| A6 | `711/712/713` como classe própria e distinguível | 🟢 |
| A7 | limite rígido de 100 KB antes da chamada | 🟢 |
| A8 | servidor `cloud-ws` para `CERTILLION_SIGNER` | 🟢 |
| A9 | o mock nos três passos, com a tarja no download | 🟢 |
| A10 | `buildSignature` — a escolha do adapter | 🟡 **não tinha trava; ganhou 10 casos** |
| A13 | `pscLabel` (AC-1.3.6) | 🟡 **não tinha teste NENHUM; ganhou 16 casos** |
| A14 | a tag `@spec:` colide entre SPECs | 🟡 **B424** — o gate podia dizer 'coberto' sobre o não executado |
| A11 | assinatura real ponta a ponta + validador externo | ⛔ **NÃO EXECUTADO** |
| A12 | `SIGNATURE_TIMEOUT_MS` medido | ⛔ **NÃO MEDIDO** |

**Suítes**: `@repo/core` 914 · `@repo/contracts` 591 · `web` 915 (64 skipped).
`pnpm lint` 7/7 com os 4 guards pré-turbo · `check-types` 8/8 · `build` 4/4.

Arquivos deste gate — e é **por esta lista** que o `evaluator` deve conferir a
cobertura, não pela tag solta (ver A14):

| arquivo | casos |
|---|---|
| `packages/core/src/adapters/certillion-signature.test.ts` | 27 |
| `packages/core/src/adapters/signature.test.ts` | 5 |
| `packages/contracts/src/signature.test.ts` | 16 |
| `apps/web/test/assinatura-escolha-do-adapter.test.ts` | 13 |
| `apps/web/test/assinatura-sabotagem.test.ts` | 7 (gate de falhas) |

---

## 🟡 A10 — o `AC-1.3.4` estava marcado como provado, e não tinha um caso sequer

**É o achado mais importante deste gate, e ele é sobre o relatório anterior, não
sobre o código.** Antes de rodar o gate, a SPEC registrava o `AC-1.3.4`
(*"`NODE_ENV=production` sem `SIGNATURE_ADAPTER` lança erro no boot, não cai em
mock"*) como ✅ **provado**. Ele foi verificado por **leitura**.

O sensor de discriminação derrubou isso em segundos: **6 mutações sobreviveram**
em `apps/web/lib/signature.ts`, entre elas negar a guarda da linha 48 — que *é*
o critério. Código certo, suíte verde, **zero** travas.

☠️ **A classe do erro é a que o `AGENTS.md` chama de dominante nesta base**: a
suíte de sabotagem cobria `assinarPdf` e a leitura da credencial, e eu li isso
como "assinatura coberta". `buildSignature` nunca esteve sob medição.

O conserto foram **10 casos**, cobrindo os dois lados de cada guarda:

- produção sem `SIGNATURE_ADAPTER` **lança**;
- produção com valor **desconhecido** também lança — e este é o caso real, não
  hipotético: `SIGNATURE_ADAPTER=bry` pode ter sobrado numa env da Vercel
  depois da D50;
- produção com `mock` **explícito passa** — sem ele, "lança em produção" podia
  ser implementado lançando sempre, e a guarda passaria por excesso;
- fora de produção, o default é o mock;
- `certillion` sem credencial, e com **metade** dela, lançam;
- `CERTILLION_ENV=test` continua devolvendo o adapter **real**.

### Duas armadilhas de bancada que valem para o próximo teste deste tipo

1. **`isProd` é lido na CARGA do módulo**, não dentro da função. Mudar
   `process.env.NODE_ENV` depois do `import` não move nada — o teste daria
   verde sem medir o que diz medir. Cada caso faz `vi.resetModules()` e
   reimporta.
2. **`resetModules` cria uma cópia nova do grafo**, e a classe importada no topo
   do arquivo deixa de ser a mesma **identidade** da instância construída
   dentro. O sintoma é a mensagem absurda *"expected MockSignatureAdapter to be
   an instance of MockSignatureAdapter"*. A saída foi pegar a classe do **mesmo
   registro** — não comparar `constructor.name`, que esconderia o problema em
   vez de resolvê-lo.

---

## 🟢 A3 — o cache do token, e a fixture que concordava com o defeito

Outra sobrevivente do sensor, e da família que o `AGENTS.md` já registra com
lastro de três IDs: **fixture escrita a partir da crença do código**.

Todos os casos usavam `expires_in: 300` — **o mesmo valor do fallback**. Trocar
`typeof json.expires_in === "number"` por `!==` (ou seja: ignorar o que o
provedor concedeu e usar sempre 300) produzia saída **idêntica**. A asserção
passava por construção.

Consertado com relógio falso e um número em que o certo e o errado **divergem**:
concedido 3600 s, e a checagem em +1000 s. Mais o outro lado — sem `expires_in`
no corpo, o fallback de 300 s vale e o token é pedido de novo. Sem esse segundo
caso, "usar o concedido" poderia ter sido implementado explodindo quando o campo
falta, e **o provedor não promete mandá-lo**.

Na vida real a diferença é uma chamada de token por operação em vez de uma por
hora; no outro sentido, token vencido indo ao upload e voltando `401`.

---

## 🟢 A4/A5/A6 — o que separa "assinado" de "cobrado e não assinado"

`HTTP 200` **não** significa assinatura válida. A resposta traz
`signatures[n].status.code`, e só `140` é assinatura. O caso planta o código
`110` (`TRANSACTION_IN_PROGRESS`) — um 200 legítimo, com assinatura inexistente
— e exige erro.

Os 14 códigos do mapa são exercitados um a um. E há um caso que assere a
**não-captura**: `SignatureNoCreditsError` não pode ser `instanceof`
`SignatureDocumentRejectedError`. É a distinção que a feature 4.3 consome para
decidir *"falha daquele documento, segue o lote"* × *"aborta tudo"*, e um
refactor que colapsasse as classes passaria despercebido sem ela.

---

## ⛔ A11 e A12 — o que este gate NÃO pode dizer

Está aqui em vez de escondido, porque é o que separa este relatório de uma
afirmação falsa:

- **`AC-1.2.1` e `AC-1.2.2` não foram executados.** Nenhuma chamada saiu para a
  Certillion. Não há credencial neste ambiente (`grep CERTILLION` no
  `.env.local` devolve zero) e, mesmo se houvesse, a suíte automatizada não
  pode chamá-la: cada rodada consumiria assinaturas reais do balde de 200/mês
  que a operação vai dividir.
- **`AC-1.2.7` não foi medido.** `SIGNATURE_TIMEOUT_MS` existe, é exportada e
  tem um caso — mas o caso prova **existência**, e o comentário da constante diz
  com todas as letras que 120 s é teto de segurança, não p95 observado. ⚠️ Suíte
  verde aqui **não é o critério atendido**, e essa distinção é o motivo de o
  caso carregar o aviso no corpo.

**Consequência para o `evaluator`**: os três criteria continuam abertos e o
sprint **não fecha** sem uma assinatura real com o print do validador externo.
O gate cobra a evidência; ele não a produz.

### ⏸️ ADIADOS por decisão do dono em 24/08/2026 (D60)

O dono decidiu adiar os três, e a razão é estrutural, não de prazo: **a Zyma não
tem certificado ICP e não tem como ter.** O que a Certillion mandou foi
`CLIENT_ID`/`SECRET`, que autentica o nosso *servidor*; certificado identifica a
*pessoa* que assina e é emitido por um PSC. A versão de empresa (e-CNPJ) não
serve — receita médica assinada por CNPJ não é receita.

⛔ **Isto não muda o veredito deste gate, e não pode mudar**: adiado ≠ atendido.
O `/oauth/signature` continua nunca tendo falado com a API real, que é a mesma
dívida que a D50 aponta na BRy. O que muda é que a lacuna passou a ter **dono,
prazo e lugar**: `docs/CHECKLIST-LANCAMENTO.md`, seção **A6**, como bloqueio de
go-live, a ser executado por um médico do beta.

✅ **E parte do risco caiu enquanto isso**: o modo `--ate-upload` do harness
exercita `client_token`, `psc-info` e o multipart do upload — os três aceitam o
token do sistema, e o multipart é o que esta SPEC chama de *"a divergência mais
provável"*. Não gasta assinatura. Rodar isso antes é o que evita descobrir
divergência de payload com o médico esperando na frente.

---

## Passos 3 e 4 — carga e arquitetura

**Não se aplicam neste sprint, e a razão não é preguiça.** Não há endpoint novo,
não há tela, e o único caminho de rede é uma integração cujo teto real é
**contratual** (200 assinaturas/mês), não técnico. Medir p95 contra um
fornecedor que cobra por chamada gastaria o orçamento do produto para produzir
um número que o contrato já limita antes.

O gatilho de escala que importa aqui é de **custo**, não de latência, e ele tem
sprint próprio: a feature 5.2 (monitorar consumo desde a primeira assinatura) e
o `SIGNATURE_MONTHLY_HARD_CAP`. Veredito de arquitetura: **confortável** para o
volume desenhado — ~174 assinaturas/mês por médico contra o teto de 200 da
credencial de integração — com a ressalva de que esse "confortável" **vira
'agir' no dia em que a operação começar sem o contrato de produção** (D57/G3),
porque desenvolvimento e produção passam a dividir o mesmo balde.

---

## 🟡 A13 — o `AC-1.3.6` também não tinha teste, e ele foi escrito por MIM

**Segunda ocorrência da mesma família neste sprint, e a pior das duas.** O
`AC-1.3.4` ao menos era um critério herdado da SPEC; o **`AC-1.3.6` eu escrevi**
— acrescentei-o justamente porque o modo de falha era sutil (`pscLabel`
devolvendo `undefined` na mensagem que o médico lê) — e marquei como ✅ provado
**sem um caso sequer**. Quem derrubou foi o `spec_audit`, cruzando criteria
contra tags de teste.

⚠️ **A lição não é "escreva mais testes"**: é que *"eu li o código e está
certo"* não é prova, e eu registrei isso duas vezes no mesmo sprint como se
fosse. Está escrito no cabeçalho do arquivo novo, para a próxima sessão.

Vieram 16 casos em `packages/contracts/src/signature.test.ts` — e três deles
nasceram de a **própria trava do `AC-1.3.5` reprovar**:

1. ela casava o arquivo INTEIRO e reprovava por **comentário**. O critério fala
   de *símbolo*: os docblocks explicam o fluxo do fornecedor porque é o assunto
   do módulo, e `CERTILLION_SIGNER` é identificador que a **API define**. Uma
   trava que obrigasse a apagar as duas coisas pioraria o código para se
   satisfazer. Agora ela filtra comentários e literais antes de casar.
2. ☠️ a regex era `/bry/i` e **não casava `BrySignatureOptions`** — o
   símbolo exato que a D50 mandou remover. `` exige fronteira de palavra, e
   depois de `Bry` vem `S`. **A trava não via o que foi escrita para ver**:
   quarta ocorrência da família B37 → B375 → B390, e a única barata, porque
   morreu no minuto em que nasceu. Quem a pegou foi o caso meta, que planta o
   símbolo de propósito — e que agora usa as **mesmas** regexes da trava, não
   uma cópia.
3. a tag `@spec:` estava no `describe(`, onde **conta zero**. O
   `check-spec-tags` do `pnpm lint` pegou. É a regra que o `AGENTS.md` registra
   com quatro ocorrências na mesma sessão — e a quinta seria esta.

## 🟡 A14 — a tag `@spec:` não tem namespace, e duas SPECs já colidem (B424)

`@spec:AC-1.1.1` da `SPEC-ICP-CERTILLION` e da `SPEC-ASSISTENTE-IA` são a
**mesma string**: as duas têm sprint 1 com features 1.1/1.2/1.3, e os testes das
duas vivem no mesmo `packages/core`. O `TAG_RE` do `spec_audit.py:43` é
puramente numérico.

☠️ **Por que isto é do gate e não de estilo**: rodar o `spec_audit` desta SPEC
contra a árvore reporta `AC-1.1.1`, `AC-1.2.1` e `AC-1.2.2` como **cobertos** —
por testes que provam ferramentas do assistente. E `AC-1.2.1`/`AC-1.2.2` são
exatamente **os dois passos humanos** que exigem credencial real e print do
validador. O gate diria "coberto" sobre o que ninguém executou.

**Medido**: a árvore tem 17 tags `AC-1.x.y` distintas; os quatro arquivos do ICP
carregam **6** (`AC-1.2.3`–`1.2.6`, `1.3.3`, `1.3.4`). As outras 11 são da outra
SPEC.

⛔ **Não corrigido aqui de propósito** — mudar a convenção no meio do sprint,
mexendo numa trava que duas SPECs usam, é escopo que ninguém pediu. **Mitigação
aplicada**: `meta.convencao_de_tag` lista com nome os quatro arquivos de teste
desta SPEC, e os três criteria de passo humano ganharam o sufixo **`:manual`**,
que o `spec_audit` já entende como *"prova na avaliação, não no runner"*.
⚠️ A mitigação **não fecha** o problema: ela depende de quem roda o gate ler o
`meta.convencao_de_tag` antes de confiar no número.

## Veredito

🟢 **PASSA** no que pode ser medido sem gastar assinatura real — com QUATRO
achados corrigidos dentro do próprio gate (A10, A13, A3 e a trava do A13), e **três criteria
declarados abertos** (A11, A12 e o `AC-1.3.3` no app de pé), que dependem de
passo humano com credencial.
