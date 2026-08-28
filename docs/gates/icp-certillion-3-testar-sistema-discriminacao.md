# Gate `testar-sistema:discriminacao` — sprint 3 da `SPEC-ICP-CERTILLION`

**Rodado em** 26/08/2026 · **branch** `dev` · **HEAD** `45a538a` · trabalho na
ÁRVORE DE TRABALHO, nada commitado.

Este gate **não** pergunta "os testes passam?" (passam: 40 casos no `apps/web` e
10 no `packages/db`, verdes). Ele pergunta **"os testes REPROVARIAM se o produto
estivesse errado?"**.

A pergunta canônica do `AGENTS.md`, aplicada a cada trava:

> *"Se eu APAGAR esta linha (não inverter), algum caso reprova?"*

**Veredito: 🔴 REPROVADO.** 56 mutações executadas, **36 mortas / 20
sobreviventes — taxa de morte 64,3 %**. Os sobreviventes não são resíduo de
cauda: entre eles está **todo o caminho de emissão** (`lib/actions/documents.ts`,
zero cobertura comportamental em 1.057 casos do `apps/web`), **a fonte de
entropia** do AC-3.1.4 e **o `true` do `set_config`** — cujo defeito eu
reproduzi por acidente e mediu-se sozinho, ver a seção do pooler.

---

## 1. A palavra do implementador: verificada, e o problema não é a contagem

O campo `medicoes_da_implementacao.sabotagens` da SPEC afirma **quatro rodadas,
todas mortas**. Refiz as quatro. **As quatro afirmações são verdadeiras, com os
números exatos:**

| # | sabotagem declarada | minha réplica | declarado | medido |
|---|---|---|---|---|
| 1 | renomear o guc em `withVerificationProtocol` | M38 | 5 de 10 reprovam | **5 reprovam, 5 passam** ✅ |
| 2 | apagar o `select` da rota pública | M23 | 2 reprovam | **2 reprovam** ✅ |
| 3 | `situacaoDaVerificacao` sempre `"valido"` | M17 | 3 reprovam | **3 reprovam** ✅ |
| 4 | a assinatura escrevendo em `doc.pdfKey` | M54 | 2 reprovam | **2 reprovam** ✅ |

**O achado não é uma contagem errada — é a AMOSTRA.** As quatro sabotagens foram
escolhidas dentro da região que morre: as três funções puras e o `select`, que
são exatamente onde as travas existem. Nenhuma das quatro tocou a gravação, a
fonte de entropia, o matcher do proxy ou o `true` do `set_config` — as quatro
regiões onde **nada** discrimina.

Quatro de quatro mortas lê-se como "a malha discrimina". Não segue. Ampliada a
amostra para 56, a mesma malha deixa passar 20.

---

## 2. A tabela das 56 mutações

Suíte alvo: `apps/web` → os 3 arquivos do sprint (40 casos) ·
`packages/db` → `verificacao-publica.rls.test.ts` (10 casos, `RUN_DB_TESTS=1`).
Cada mutação foi aplicada isolada, medida e o arquivo restaurado byte a byte.

### `apps/web/lib/pdf-medical.ts` — o protocolo, a URL e o rodapé

| id | o que mudei | veredito | qual caso matou |
|---|---|---|---|
| M01 | `randomBytes` → buffer constante | morta | `1.000 protocolos são todos distintos` (AC-3.1.4) |
| **M02** | **`randomBytes` → CONTADOR sequencial** | **SOBREVIVEU** | — |
| **M03** | **`randomBytes` → `Math.random`** | **SOBREVIVEU** | — |
| M04 | entropia 128 → 64 bits (só o gerador) | morta | `todos têm o MESMO comprimento` · `alfabeto sem ambíguos` |
| M05 | 128 → 64 bits COERENTE (gerador + constante) | morta | idem (o `26` cravado nas duas asserções) |
| M06 | comprimento variável (apara zeros à direita) | morta | idem |
| M07 | `NEXT_PUBLIC_APP_URL` → `NEXT_PUBLIC_SITE_URL` (D65) | morta | `QR codifica a URL da NOSSA rota` · `vem de NEXT_PUBLIC_APP_URL (D65)` |
| **M08** | **apaga a normalização de barra final da base** | **SOBREVIVEU** | — |
| M09 | QR aponta para a Certillion (regra R8) | morta | `QR codifica a URL da NOSSA rota` |
| M10 | QR codifica protocolo ≠ do impresso | morta | idem |
| M11 | apaga o texto legal ICP-Brasil do rodapé | morta | `os 3 tipos saem com rodapé, protocolo e QR` |
| **M12** | **apaga a linha `Protocolo: <valor>`** | **SOBREVIVEU** | — |
| M13 | apaga a linha da URL de verificação | morta | `os 3 tipos saem com rodapé…` |
| M14 | não embute nem desenha o QR | morta | `os 3 tipos…` · `QR codifica a URL…` |
| M15 | `derivePatientInitials` devolve o nome completo | morta | 4 casos das iniciais (D55) |
| M16 | QR gordo (correção `H`, margem 4, escala 60) | morta | `o pior caso real cabe no orçamento de 85 KB` (AC-3.2.2) |

### `packages/contracts/src/signature.ts` — a decisão da situação

| id | o que mudei | veredito | qual caso matou |
|---|---|---|---|
| M17 | devolve sempre `"valido"` | morta | 3 casos do AC-3.3.5 |
| M18 | apaga o ramo do nulo: `null` vira válido (D63) | morta | `adapter NULO também avisa` |
| M19 | inverte a comparação do adapter | morta | 3 casos do AC-3.3.5 |
| M20 | apaga o ramo `sem-assinatura` | morta | `não assinado diz isso, e não é erro` |
| **M21** | **`=== "certillion"` → `?.includes("certillion")`** | **SOBREVIVEU** | — |
| M22 | tira `MODO DE TESTE` da copy do aviso | morta | `exibe o aviso de SEM VALIDADE JURÍDICA` |

### `apps/web/app/(public)/verificar/…` — a rota pública

| id | o que mudei | veredito | qual caso matou |
|---|---|---|---|
| M23 | **apaga** o `select` inteiro | morta | `o select NÃO pede title nem pdfKey` · `o select é explícito e mínimo` |
| M24 | acrescenta `title` ao select | morta | idem |
| M25 | acrescenta `title` **e o renderiza** | morta | idem |
| M26 | acrescenta `patientId` ao select | morta | idem |
| M27 | `notFound()` → corpo "não encontrado" com 200 (D67) | morta | 2 casos do AC-3.3.4 |
| M28 | consulta com o client CRU, sem o guc | morta | 15 casos |
| **M29** | **`robots: index:false` → `index:true`** | **SOBREVIVEU** | — |
| **M30** | **apaga `export const dynamic = "force-dynamic"`** | **SOBREVIVEU** | — |
| M31 | renderiza o bloco Paciente mesmo sem iniciais | morta | `documento sem iniciais omite o bloco` |
| **M32** | **apaga o `select` mínimo da consulta do MÉDICO** | **SOBREVIVEU** | — |
| M52 | apaga `not-found.tsx` do segmento | morta | `NÃO tem loading.tsx` |
| M53 | reintroduz `loading.tsx` no segmento (D67) | morta | idem |

### `apps/web/proxy.ts` — a allowlist (AC-3.1.5)

| id | o que mudei | veredito | qual caso matou |
|---|---|---|---|
| M33 | remove `verificar/` do negative lookahead | morta | `verificar/ consta no matcher do proxy.ts` |
| **M34** | **escreve `/verificar/` (barra à ESQUERDA)** | **SOBREVIVEU** | — |
| **M35** | **escreve `verificar//` (barra dobrada)** | **SOBREVIVEU** | — |
| M36 | remove `p/` (derruba o portal do paciente) | morta | `p/ continua lá` |
| M37 | move `verificar/` para FORA do lookahead | morta | `verificar/ consta no matcher` |

### `packages/db/src/tenant.ts` — o helper do guc

| id | o que mudei | veredito | qual caso matou |
|---|---|---|---|
| M38 | renomeia o guc que a policy lê | morta | 5 casos (AC-3.1.2) |
| **M39** | **`set_config(…, true)` → `false`** | **SOBREVIVEU** | — (ver §4) |
| M40 | não AGUARDA o `set_config` antes da consulta | morta | 5 casos |
| M41 | seta `app.share_token` em vez do guc do protocolo | morta | 5 casos |

### `apps/web/lib/pdf.ts` — o gerador

| id | o que mudei | veredito | qual caso matou |
|---|---|---|---|
| M42 | não chama `drawVerificationFooter` | morta | 2 casos do AC-3.2.1 |
| M43 | passa ao rodapé/QR protocolo divergente do gravado | morta | 2 casos do AC-3.2.1 |
| **M44** | **apaga o piso de 132 (assinatura invade o bloco ICP)** | **SOBREVIVEU** | — |
| **M45** | **linha CFM volta para `y=64`, por cima do rodapé** | **SOBREVIVEU** | — |
| **M51** | **rodapé ICP vira OPCIONAL (`if (protocolo)`)** | **SOBREVIVEU** | — |

### `apps/web/lib/actions/documents.ts` — a emissão

| id | o que mudei | veredito | qual caso matou |
|---|---|---|---|
| **M46** | **NÃO grava `verificationProtocol` na linha** | **SOBREVIVEU** | — |
| **M47** | **um protocolo para o PDF e OUTRO para o banco** | **SOBREVIVEU** | — |
| **M48** | **grava o NOME COMPLETO em `patientInitials`** | **SOBREVIVEU** | — |
| **M49** | **NÃO grava `patientInitials`** | **SOBREVIVEU** | — |
| **M50** | **protocolo DERIVADO do `patientId`** | **SOBREVIVEU** | — |

### `apps/web/lib/actions/signature.ts` — a invariante 6 (AC-3.2.5)

| id | o que mudei | veredito | qual caso matou |
|---|---|---|---|
| M54 | `signDocument` sobrescreve a chave do PDF original | morta | 2 casos do AC-3.2.5 |
| M55 | o `update` reaponta `pdfKey` para o assinado | morta | `o update NÃO toca em pdfKey` |
| **M56** | **`signProntuario` sobrescreve o original** | **SOBREVIVEU** | — |

### Total

**56 mutações · 36 mortas · 20 sobreviventes · taxa de morte 64,3 %.**

Dois sobreviventes foram reconfirmados contra a **suíte inteira** do `apps/web`,
não só contra os 3 arquivos do sprint:

* **M46** → `Test Files 102 passed | 8 skipped · Tests 1057 passed`, exit 0.
* **M56** → `Test Files 102 passed | 8 skipped · Tests 1057 passed`, exit 0.

Ou seja: **mil e cinquenta e sete casos verdes com o produto quebrado.**

---

## 3. Os 20 sobreviventes — criterion afetado e onde a trava deveria estar

### 🔴 Faixa 1 — a EMISSÃO não tem trava nenhuma (M46, M47, M48, M49, M50, M51)

`lib/actions/documents.ts` é o **único lugar do sistema onde o valor que entra no
PDF e o valor que entra na linha se encontram**. Ele não é executado por teste
nenhum: as duas únicas menções a `@/lib/actions/documents` na suíte
(`assinatura-travas-de-decisao.test.tsx`, `assinatura-painel-conexao.test.tsx`)
são `vi.doMock` — o corpo real nunca roda.

* **M46 — não gravar `verificationProtocol`**: todo documento emitido sai com um
  QR impresso apontando para um protocolo que não existe na linha. Pela **D56**
  não há backfill e pela **invariante 6** o PDF assinado não se reescreve: é um
  **404 permanente em 100 % do acervo emitido**, descoberto num balcão de
  farmácia. Nenhum criterion cobre a gravação — a SPEC 3.1 caso positivo 5 diz
  "gerar o protocolo"; nenhum AC diz "gravar o MESMO valor na linha".
* **M47 — protocolo do PDF ≠ do banco**: idem, e pior de diagnosticar. A trava
  que existe (M43, morta) mede a divergência *dentro* de `renderDocumentPdf` —
  onde ela nunca vai acontecer, porque ali só existe um valor.
* **M48 — nome completo em `patientInitials`**: fura a **D55/D66** na rota
  pública anônima. `derivePatientInitials` é travada isolada (M15 morreu com 4
  casos), mas **quem a chama não é**; e o AC-3.3.3 monta a página com um dublê
  que já traz `"M. S."` — ele prova que a página não vaza o que não recebeu, e
  nunca prova que a coluna foi preenchida com iniciais.
* **M50 — protocolo derivado do `patientId`**: o AC-3.1.4 diz literalmente "não
  derivado do id". A trava é a **aridade** (`generateVerificationProtocol.length
  === 0`), que continua valendo 0 quando o chamador simplesmente **ignora a
  função**. É a pergunta canônica em estado puro: apaguei a chamada e nada
  reprovou.
* **M51 — rodapé opcional**: `entradaValida()` sempre passa um protocolo, então
  o ramo "sem rodapé" nunca é exercitado.

**Onde a trava tem de ir:** um caso que roda `issueDocument` de verdade (com
storage e `withTenant` dublados, como o `verificacao-pdf-imutavel.test.ts` já faz
para `signDocument`) e afirma **o mesmo valor nos dois lados** — que o protocolo
gravado em `data` é exatamente o que o espião do `QRCode.toBuffer` capturou, e
que `patientInitials` gravado ≠ `patient.name`.

### 🔴 Faixa 2 — a ENTROPIA do AC-3.1.4 (M02, M03)

O AC-3.1.4 cobra **aleatório, não sequencial, não derivado do id**. Os cinco
casos escritos para ele medem *unicidade* e *forma* — propriedades que um
contador e um PRNG fraco satisfazem sem esforço.

**M02 (contador puro) passa nos cinco casos.** Os protocolos gerados são:

```
00000000000000000000000004
00000000000000000000000008
0000000000000000000000000C
0000000000000000000000000G
```

Vinte e quatro zeros à esquerda, e a suíte diz verde.

O caso escrito *para pegar contador* — `nenhum é o SUCESSOR de outro` — é
**estruturalmente incapaz de pegá-lo**. Medido: 128 bits = 25×5 + 3, logo o 26º
caractere carrega só 3 bits, deslocados 2 à esquerda. O índice do último
caractere no alfabeto é **sempre múltiplo de 4** (`0,4,8,12,16,20,24,28`). O
"vizinho +1" que o caso procura cai num índice que o gerador **nunca produz**:
`vizinhos +1 encontrados no conjunto: 0/1000`, com o contador e sem ele. Um passo
de contador anda **4** no alfabeto, não 1.

**M03 (`Math.random`) passa nos cinco casos.** Nada na malha afere a FONTE. O
`Math.random` do V8 é xorshift128+: o estado é recuperável a partir de poucas
saídas, e a partir dele todo protocolo futuro é previsível. A rota pública
declara não ter segunda linha de defesa ("é a entropia ou nada", `pdf-medical.ts`
linha 32), e a entropia é exatamente o que não está travado.

**Onde a trava tem de ir:** espionar `node:crypto.randomBytes` (o caso reprova se
ele não for chamado, ou se for chamado com menos de 16 bytes) e, para
sequencialidade, medir a **distância de Hamming média entre gerações
consecutivas** — que num CSPRNG fica em ~50 % dos bits e num contador fica em ~1
bit. Adicionalmente: exigir que o **prefixo** varie (o contador congela 24 dos 26
caracteres, e `new Set(amostra.map(p => p.slice(0, 12))).size` denuncia isso em
uma linha).

### 🔴 Faixa 3 — o matcher do proxy (M34, M35), AC-3.1.5

A trava é `expect(lookahead).toContain("verificar/")` — **substring sobre uma
regex**. Substring não distingue um token que isenta de um que não isenta.

Medido executando a própria regex do arquivo contra `/verificar/CBH0G41PAM…`:

| matcher | o matcher casa a rota? | consequência |
|---|---|---|
| `verificar/` (atual) | `false` | proxy pulado → rota **pública** ✅ |
| `/verificar/` (M34) | **`true`** | proxy roda → **307 para /login** |
| `verificar//` (M35) | **`true`** | proxy roda → **307 para /login** |

Nos dois casos o QR impresso vira um beco e o teste continua verde. O AC-3.1.5 se
declara "verificação por leitura do arquivo" — mas a leitura implementada é mais
fraca do que a leitura permite: **dava para executar a regex**, que é o que fiz
acima, no mesmo runner, sem servir nada.

**Onde a trava tem de ir:** construir `new RegExp("^" + matcher + "$")` a partir
da string lida e afirmar `re.test("/verificar/ABC") === false` e
`re.test("/dashboard") === true`. Custa três linhas e fecha o buraco por
comportamento em vez de por palavra.

### 🔴 Faixa 4 — o `true` do `set_config` (M39), AC-3.1.2/AC-3.1.3

O `true` **é a razão de existir do helper** (é o que o torna transaction-local e
seguro sob o pooler do Neon; o comentário do arquivo diz isso em três lugares).
Trocá-lo por `false` não reprova nada de forma determinística.

Três execuções da suíte COMPLETA de `packages/db` com M39 aplicada, contra um
baseline limpo de `252 passed`:

| rodada | resultado | caso que reprovou |
|---|---|---|
| 1 | 1 falha | `Épico 23 — export clínico > os documentos do outro tenant são invisíveis` |
| 2 | **0 falhas — verde** | — |
| 3 | 1 falha | `nem buscando pelo protocolo direto, sem o guc @spec:AC-3.1.3` |

Caso diferente a cada vez, e uma rodada inteiramente verde. **Isto não é uma
trava: é roleta de reuso de conexão.** E o modo de falha é o pior possível para
um gate — quando reprova, reprova em *outra* suíte e lê-se como flake, não como
defeito. A suíte própria do sprint (os 10 casos) nunca o pegou.

**Onde a trava tem de ir:** um caso determinístico que prova a
transaction-localidade sem depender do pooler — rodar `withVerificationProtocol`,
e **depois**, fora dela, ler `current_setting('app.verification_protocol', true)`
no mesmo cliente e exigir `NULL`. Ver §4: é exatamente isso que a contaminação
real demonstrou.

### 🟡 Faixa 5 — a rota pública, folgas menores (M21, M29, M30, M32)

* **M21** (`?.includes("certillion")`): a trava do AC-3.3.5 enumera três valores
  (`"certillion"`, `"mock"`, `null`). Um adapter `"certillion-sandbox"` passaria
  por válido. Falta o contra-caso do valor desconhecido.
* **M29** (apaga o `noindex`): **sem criterion e sem teste**. O comentário da
  própria página diz que um crawler colecionando URLs "transformaria a entropia
  de 128 bits em lista pública" — a consequência está escrita, a trava não
  existe.
* **M30** (apaga `force-dynamic`): sem criterion e sem teste.
* **M32** (apaga o `select` do médico): o AC-3.3.3 trava **um dos dois** `select`
  que a rota faz. O segundo (`prisma.user.findUnique`) está livre.

### 🔵 Faixa 6 — rodapé e layout (M08, M12, M44, M45)

* **M44 / M45**: a assinatura e a linha CFM voltam a se sobrepor ao bloco
  ICP-Brasil. O piso de 132 foi introduzido **de propósito** neste sprint (o
  comentário no `pdf.ts` explica a zona protegida) e nada o segura. Formalmente
  cai no AC-3.2.6 `:manual`, que é justamente o que ainda não rodou.
* **M12**: `expect(texto).toContain(protocolo)` é satisfeito pelo protocolo
  **dentro da URL**. A asserção não distingue "protocolo legível para o
  farmacêutico digitar à mão" de "protocolo só embutido na URL" — e digitar à mão
  é a razão declarada do alfabeto Crockford sem `I/L/O/U`.
* **M08**: `NEXT_PUBLIC_APP_URL` com barra final produz `…//verificar/…`. As
  fixtures usam sempre uma base sem barra.

---

## 4. ⚠️ O incidente do pooler — M39 provou a si mesma, e eu contaminei o banco de dev

**Declaro o efeito colateral, porque ele é parte do resultado.**

Ao rodar M39 (`set_config(…, false)`) contra a suíte completa de `packages/db`,
o valor do guc **ficou gravado em conexões do pooler do Neon e sobreviveu ao fim
do processo**. Horas depois, com a árvore JÁ RESTAURADA e o código correto no
lugar, a suíte do sprint reprovou 3 casos do AC-3.1.3 — o backstop fail-closed —
com o client base lendo um documento que ele nunca deveria ver:

```
FAIL  nem pelo id do documento @spec:AC-3.1.3
AssertionError: expected { …(18) } to be null
+ Received: { "title": "Receita de Maria Aparecida da Silva",
              "verificationProtocol": "AAAA1111BBBB2222CCCC3333DD", … }
```

Sondando o pooler em leque (consultas concorrentes, para forçar backends
distintos), encontrei **4 backends sujos**:

```
backends distintos visitados: 6 · SUJOS: 4
   pid 1790 verification_protocol="AAAA1111BBBB2222CCCC3333DD"
   pid 1782 verification_protocol="AAAA1111BBBB2222CCCC3333DD"
   pid 3021 verification_protocol="GATE3MOCK1111222233334444H"
   pid 2960 verification_protocol="ZZZZ9999YYYY8888XXXX7777WW"
```

**Isto é a prova de produção do que M39 significa.** Não é uma sutileza teórica:
o valor vazou entre processos, e um leitor sem contexto nenhum passou a enxergar
a linha de outro. Em produção, quem paga é o farmacêutico da requisição seguinte,
que reusa a conexão e recebe o documento de outra clínica.

**Notar** que `GATE3MOCK1111222233334444H` **não é meu** — não é valor de nenhuma
das minhas 56 mutações. Veio de outra sessão rodando em paralelo (ver §7).

**Remediação executada e verificada:** `RESET` dos quatro gucs de aplicação
(`app.verification_protocol`, `app.current_tenant`, `app.share_token`,
`app.feed_token`) em leque sobre o pool, até a sonda voltar `SUJOS: 0`. Depois
disso:

* `verificacao-publica.rls.test.ts` isolado: **10 passed**, três rodadas seguidas;
* suíte completa de `packages/db`: **252 passed**, duas rodadas seguidas.

⛔ **Nenhuma policy foi criada, alterada ou removida** em momento algum. O `RESET`
mexe só em variável de sessão, e o dado sintético que criei (uma organização e um
documento) foi apagado pelo próprio script.

---

## 5. As mutações de POLICY — declaradas, NÃO aplicadas

Conforme a instrução, não mutei o banco. As mutações abaixo são leituras do
arquivo `packages/db/prisma/migrations/20260826150000_document_verification_protocol/migration.sql`
com o caso que as pegaria (ou não).

| id | mutação na policy | pegaria? | por quê |
|---|---|---|---|
| P1 | `USING (true)` | ✅ sim | `o guc destranca UMA linha, nunca a tabela` + os 3 fail-closed do AC-3.1.3 |
| P2 | **apagar o `nullif(…, '')`** | ❌ **NÃO** | ver abaixo |
| P3 | `FOR SELECT` → `FOR ALL` | ✅ sim | `o contexto do protocolo NÃO permite escrever` |
| P4 | comparar com `"id"` em vez de `"verificationProtocol"` | ✅ sim | `acha a linha daquele protocolo` |
| P5 | ler `app.share_token` na policy | ✅ sim | mesmos 5 casos do M38/M41 |
| P6 | `current_setting(…, true)` → `false` (missing_ok) | ✅ sim | os fail-closed passam a estourar em vez de devolver vazio |

### P2 — o caso do `nullif` é decorativo, e isto foi MEDIDO

O caso chama-se `🔴 protocolo VAZIO não destranca nada — o nullif da policy`.
Ele não pode reprovar, porque **o fixture não cria nenhuma linha com
`verificationProtocol = ''`**: são criados `PROTO_A`, `PROTO_B` e um `null`. Com
ou sem `nullif`, `withVerificationProtocol("")` devolve `0` — a asserção
`expect(todas.length).toBe(0)` vale nos dois mundos.

Sonda medida contra o banco de dev (dado sintético, criado e apagado, **sem tocar
a policy**):

```
criada a linha com protocolo VAZIO: cmtai1vh100009by08su34sep
withVerificationProtocol('') com a policy ATUAL (com nullif) devolve: 0 linha(s)
=> o nullif ESTA fazendo trabalho em producao: escondeu a linha ''
linhas com verificationProtocol = '' visiveis pelo tenant: 1
   (e exatamente o conjunto que a policy SEM nullif devolveria a um guc vazio)
```

Ou seja: **o `nullif` é real e trabalha; o TESTE que diz travá-lo é que não
trava.** Falta o dado, não a policy. Conserto: acrescentar ao `beforeAll` uma
terceira linha com `verificationProtocol: ""` — uma linha de fixture converte o
caso decorativo em caso discriminante.

---

## 6. Veredito de discriminação da malha — as três faixas

| faixa | área | dado que sustenta |
|---|---|---|
| 🟢 **confortável** | a decisão da situação (`situacaoDaVerificacao`) · o `select` da rota · o 404 · a invariante 6 em `signDocument` · o orçamento de 85 KB · o destino do QR | **20 de 20** mutações nessas áreas morreram (M09–M11, M13–M20, M22–M28, M31, M42–M43, M54–M55, M52–M53). O espião do `QRCode.toBuffer` e a asserção de chaves exatas do `select` são as duas travas mais fortes do sprint: pegam a decisão, não a consequência. |
| 🟡 **atenção** | o AC-3.1.5 (proxy) · o AC-3.3.5 fora dos 3 valores conhecidos · o rodapé/layout · o `select` do médico | 6 sobreviventes (M21, M29, M30, M32, M34, M35) + 4 de layout (M08, M12, M44, M45). Todos consertáveis com 1–3 linhas de asserção. O do proxy é o mais urgente: `toContain` sobre regex é uma trava que **parece** existir. |
| 🔴 **agir** | **a emissão** (`lib/actions/documents.ts`) · **a fonte de entropia** do AC-3.1.4 · **o `true` do `set_config`** · o 2º caminho do AC-3.2.5 (`signProntuario`) | 8 sobreviventes de consequência irreversível (M02, M03, M39, M46–M50, M56). Prova dura: `1057 passed` com o protocolo não gravado (M46) e `1057 passed` com o PDF original sobrescrito (M56). O AC-3.2.5 diz *"NENHUM caminho escreve no PDF depois de assinado"* e apenas **um dos dois** caminhos é executado. |

*(Este gate não mede carga nem gatilhos de escala — isso é escopo do
`testar-sistema:falhas`, que rodou separado.)*

---

## 7. Descobertas fora da SPEC — proposta de atualização

1. **AC novo na 3.1 — a gravação.** Nenhum criterion cobre "o protocolo gravado
   na linha é o MESMO que foi impresso no PDF". É o defeito mais caro possível
   deste sprint (404 permanente em todo o acervo, sem backfill pela D56) e não
   tem contrato. Proposta: `AC-3.1.6 — Teste: issueDocument grava em
   Document.verificationProtocol exatamente o valor que o QR codificou`.
2. **AC-3.1.4 precisa nomear a FONTE.** "Aleatório" não é verificável por forma.
   Proposta de redação: *"gerado por CSPRNG (`node:crypto`), com ≥16 bytes; teste
   que reprova se `randomBytes` não for chamado e se a distância de Hamming média
   entre gerações consecutivas cair abaixo de 40 % dos bits"*.
3. **AC-3.2.5 diz "nenhum caminho" e cobre um.** `signProntuario` é o segundo.
   Proposta: estender o AC ou abrir `AC-3.2.7` para o caminho do prontuário.
4. **A rota pública não pode ser indexável, e isso não é criterion.** O `noindex`
   é a segunda metade da defesa contra enumeração (a primeira é a entropia).
   Proposta: `AC-3.3.7 — a metadata da rota declara noindex/nofollow`.
5. **`patientInitials` precisa de invariante de conteúdo.** Hoje qualquer string
   entra na coluna. Proposta: caso que reprova se o valor gravado contiver o nome
   completo do paciente.
6. **B425 continua aberta e agora tem custo medido.** Os testes de `packages/db`
   não rodam no CI — e são justamente os que travam a policy que faz a rota
   existir. Com M39 mostrando que o erro se manifesta como flake em *outra*
   suíte, a ausência do CI deixa de ser dívida e vira risco ativo.
7. **Regra permanente candidata ao `AGENTS.md`**: *"trava de allowlist/matcher se
   prova EXECUTANDO a regex, nunca procurando a palavra na string"* — este é o
   quinto episódio da mesma família no `proxy.ts` (robots.txt, api/public,
   api/csp-report, api/health, agora `verificar/`), e o primeiro em que a trava
   escrita para evitá-lo é ela mesma uma busca por palavra.

---

## 8. Estado da árvore ao fim

**Todos os 9 arquivos mutados foram restaurados byte a byte** (`sha256sum -c`
contra os checksums tirados antes da campanha):

```
apps/web/lib/pdf-medical.ts: OK
packages/contracts/src/signature.ts: OK
apps/web/app/(public)/verificar/[protocolo]/page.tsx: OK
packages/db/src/tenant.ts: OK
apps/web/proxy.ts: OK
apps/web/lib/pdf.ts: OK
apps/web/lib/actions/documents.ts: OK
packages/db/src/index.ts: OK
apps/web/lib/actions/signature.ts: OK
```

`git diff --stat` fecha idêntico ao inicial: **9 arquivos, 285 inserções, 18
deleções**. O segmento da rota tem exatamente os 2 arquivos de origem
(`[protocolo]/page.tsx` e `not-found.tsx`) — o `loading.tsx` do M53 foi removido.
Suítes verdes na árvore restaurada: `apps/web` 3 arquivos / **40 passed** ·
`packages/db` **252 passed**.

### ⚠️ Arquivos que NÃO são meus e apareceram durante o gate

Os **6 novos** do enunciado estão todos lá, intactos. Além deles o `git status`
traz relatórios de gates paralelos, que **eu não toquei nem removi**:

| arquivo | origem | estado ao fim |
|---|---|---|
| `apps/web/test/zz-gate3-bancada.test.ts` | bancada temporária do gate `testar-sistema:features`, autodeclarada "APAGADO ao fim do gate" | apareceu às 16:32 e **a própria sessão dona a removeu** antes do fim deste gate |
| `docs/gates/icp-certillion-3-testar-sistema-falhas.md` | gate `testar-sistema:falhas` | presente |
| `docs/gates/icp-certillion-3-verificar-seguranca-full.md` | gate `verificar-seguranca:full` | presente |

Isso tem duas consequências que quem fechar o sprint precisa saber:

1. **Minhas 56 medições não foram afetadas**: cada rodada de mutação usou lista
   explícita dos 3 arquivos do sprint, e a bancada estranha nunca entrou. As duas
   rodadas de suíte completa (M46, M56) a incluíram — daí o `1057` em vez do
   `1049` que a SPEC registrou — e mesmo assim deram verde, o que só reforça os
   dois sobreviventes.
2. **Há sessões concorrentes escrevendo no MESMO banco de dev.** O
   `GATE3MOCK1111222233334444H` encontrado no pooler (§4) prova isso. Enquanto
   dois gates rodarem suíte de banco em paralelo contra o mesmo Neon, um pode
   contaminar a medição do outro.

---

## Comandos usados

```
pnpm --filter web test                      # 1057 passed | 64 skipped
RUN_DB_TESTS=1 pnpm --filter @repo/db test  # 252 passed
```

⚠️ Nenhum dos dois roda no CI (**B425**). Quem executou foi este gate, à mão.

---
---

# 2ª RODADA

**Rodada em** 26/08/2026 · **branch** `dev` · **HEAD** `f8e07bb`, árvore LIMPA
(nada commitado, nada pendente) · gate rodando **sozinho na árvore**, sem sessão
concorrente.

**Veredito: 🔴 REPROVADO — mas por outra razão que na 1ª.**

Na 1ª rodada o buraco era estrutural: uma região inteira do sistema (a emissão)
não era executada por teste nenhum. **Esse buraco foi fechado.** O que sobra
agora é de outra família, e é a família mais difícil de ver: **travas que medem a
FORMA do conserto em vez da PROPRIEDADE que ele deveria garantir**. Elas passam
a existir, dão a sensação de cobertura, e o mesmo defeito volta por um sinônimo,
por um chamador, por um segundo objeto ou por 40 bits em vez de 128.

Três das travas reescritas foram atacadas como produto e **duas caíram**.

---

## 9. Os números, e por que a comparação com 64,3 % precisa de cuidado

| população | executadas | mortas | sobreviveram | taxa |
|---|---|---|---|---|
| **A** — os 20 sobreviventes da 1ª rodada, refeitos | 19 (a M39 não foi reexecutada, ver §13) | **11** | 8 | 57,9 % |
| **B** — mutações NOVAS (código novo + ataque às travas reescritas) | 39 | **21** | 18 | 53,8 % |
| **total desta rodada** | **58** | **32** | **26** | **55,2 %** |

⚠️ **55,2 % não se compara com os 64,3 % da 1ª rodada, e dizer que "piorou"
seria mentira estatística.** As duas amostras são populações diferentes: a 1ª
varreu a superfície inteira do sprint; esta foi deliberadamente enviesada para
(i) o que já tinha sobrevivido e (ii) código que não existia antes. Amostra
escolhida onde dói baixa a taxa por construção — é exatamente o erro de leitura
que a §1 da 1ª rodada apontou nas quatro sabotagens declaradas, invertido.

**O número comparável é a união.** As 56 da 1ª rodada mais as 39 novas = **95
mutações distintas** já executadas contra esta malha:

| | 1ª rodada | hoje |
|---|---|---|
| mutações distintas | 56 | **95** |
| mortas | 36 | **68** |
| sobreviventes | 20 | **27** |
| **taxa de morte** | **64,3 %** | **71,6 %** |

**Spot-check de regressão** (as mortas da 1ª rodada continuam mortas?): refiz 5
delas contra a malha nova — M01 (buffer constante), M07 (`SITE_URL`, D65), M11
(apaga o texto legal), M14 (não desenha o QR), M17 (situação sempre `"valido"`).
**5 de 5 continuam mortas.** Nenhum conserto deste lote enfraqueceu trava antiga.

---

## 10. População A — os 20 sobreviventes, refeitos um a um

Cada um refeito do zero, aplicado isolado, medido, e o arquivo restaurado por
`sha256` contra a cópia pristina. **Não aceitei a palavra de ninguém sobre o
conserto.**

| id | o que mudei | 1ª | 2ª | qual caso matou |
|---|---|---|---|---|
| M02 | `randomBytes` → contador sequencial | SOBREVIVEU | **morta** | `TODA posição de faixa cheia varre o alfabeto` + `a FONTE é o CSPRNG` |
| M03 | `randomBytes` → `Math.random` | SOBREVIVEU | **morta** | `a FONTE é o CSPRNG, nunca Math.random` |
| M34 | matcher vira `/verificar/` | SOBREVIVEU | **morta** | `verificar/ consta no matcher` (agora EXECUTA a regex) |
| M35 | matcher vira `verificar//` | SOBREVIVEU | **morta** | idem |
| M46 | não grava `verificationProtocol` | SOBREVIVEU | **morta** | 4 casos do AC-3.1.6 |
| M47 | protocolo do PDF ≠ do banco | SOBREVIVEU | **morta** | 2 casos do AC-3.1.6 |
| M48 | nome completo em `patientInitials` | SOBREVIVEU | **morta** | `as iniciais gravadas são as do paciente` |
| M49 | não grava `patientInitials` | SOBREVIVEU | **morta** | idem |
| M50 | protocolo derivado do `patientId` | SOBREVIVEU | **morta** | 2 casos do AC-3.1.6 |
| M51 | rodapé ICP vira opcional | SOBREVIVEU | **morta** | 5 casos (AC-3.1.6 + AC-3.2.1) |
| M56 | `signProntuario` sobrescreve o original | SOBREVIVEU | **morta** | `o PRONTUÁRIO também não é sobrescrito` |
| **M08** | apaga a normalização de barra final | SOBREVIVEU | **SOBREVIVEU** | — |
| **M12** | apaga a linha `Protocolo: <valor>` do rodapé | SOBREVIVEU | **SOBREVIVEU** | — |
| **M21** | `=== "certillion"` → `?.includes(…)` | SOBREVIVEU | **SOBREVIVEU** | — |
| **M29** | `robots: index:false` → `true` | SOBREVIVEU | **SOBREVIVEU** | — |
| **M30** | apaga `export const dynamic` | SOBREVIVEU | **SOBREVIVEU** | — |
| **M32** | apaga o `select` mínimo do MÉDICO | SOBREVIVEU | **SOBREVIVEU** | — |
| **M44** | apaga o piso de 132 da assinatura | SOBREVIVEU | **SOBREVIVEU** | — |
| **M45** | linha CFM volta para `y=64` | SOBREVIVEU | **SOBREVIVEU** | — |
| M39 | `set_config(…, true)` → `false` | SOBREVIVEU | **não reexecutada** | ver §13 |

**11 de 19 convertidas.** Os seis da emissão morreram juntos — `AC-3.1.6` e o
`verificacao-emissao.test.ts` fecharam a maior lacuna da 1ª rodada, e o fazem
pela igualdade impresso × gravado, que era exatamente a trava que faltava. Os
dois do proxy morreram porque a trava passou a **executar** a regex. Os dois da
entropia morreram pela distribuição por posição e pela trava estrutural — mas
ver o **N01** abaixo, que passa por cima dela.

**O `nullif` (P2) deixou de ser decorativo, e eu MEDI isso** em vez de aceitar a
linha de fixture como prova. Sonda read-only contra o banco de dev, dado
sintético criado e apagado, **sem tocar a policy**:

```
SONDA linhas com protocolo '' visiveis pelo tenant: 1
SONDA withVerificationProtocol('') devolve: 0
```

A linha `''` de fato nasce, e é a policy que a esconde do guc vazio. Os dois
números agora diferem, e é o `nullif` que os separa. Caso convertido.

---

## 11. População B — as 39 mutações novas

Suíte alvo: os 4 arquivos do sprint em `apps/web` (**61 casos**) ·
`packages/core/src/observability` (**26 casos**). Sobreviventes de consequência
foram reconfirmados contra a **suíte inteira** do `apps/web`.

### `quebrarParaLargura` — a função única que decide como texto vira linha

| id | o que mudei | veredito | qual caso matou |
|---|---|---|---|
| N04 | apaga o laço de corte DENTRO da palavra | morta | G1/R1 · T2 · T3/T4 · T1 |
| N09 | apaga a quebra por ESPAÇO (`empurrar()`) | morta | T2 |
| n06 | neutraliza o `split("\n")` (tudo vira um parágrafo) | morta | `corpo longo pagina em vez de perder conteúdo` |
| N07 | não chama o saneador | morta | T4 · T1 |
| **N08** | **retorno `[""]` → `[]`** | **SOBREVIVEU** | — |
| **n32** | **`let corte = 1` → `let corte = 0`** | **SOBREVIVEU** | — |

### `prepararTextoParaPdf`

| id | o que mudei | veredito | qual caso matou |
|---|---|---|---|
| n12 | apaga o `throw` do não-imprimível | morta | `caractere impossível gera erro NOSSO` |
| n13 | esvazia o mapa `EQUIVALENTES` | morta | 4 casos |
| n14 | tira os zero-width do mapa | morta | T5 |
| n15 | tira `μ` (U+03BC) do mapa | morta | 3 casos |
| **n10** | **apaga a normalização de CRLF** | **SOBREVIVEU** | — |
| **n11** | **apaga a normalização de espaço Unicode** | **SOBREVIVEU** | — |
| n10b | apaga **as duas** normalizações | morta | G2 · T4 · T1 |

### Paginação, rodapé e a linha do médico

| id | o que mudei | veredito | qual caso matou |
|---|---|---|---|
| n16 | `LIMITE_DO_CORPO` 180 → 0 (sem piso) | morta | F1 |
| n18 | `Página X de Y` alinhado à direita, dentro do QR | morta | F1 |
| n19 | cabeçalho de continuação volta a `drawText` cru | morta | T3/T4 |
| n20 | `write` do prontuário volta à cópia antiga do laço | morta | T1 |
| n34 | linha do médico com `larguraMax = width` (era `width/2`) | morta | T2 |
| n36 | QR desenhado no canto ESQUERDO, por cima do texto | morta | F1 |
| n23 | rodapé do prontuário volta a AFIRMAR conformidade (D69) | morta | `o rodapé do prontuário não afirma conformidade` |
| **n03** | **linha CFM de `y=104` para `y=39`** | **SOBREVIVEU** | — |
| **n17** | **`Protocolo:` das páginas de continuação vira `Pagina`** | **SOBREVIVEU** | — |
| **n21** | **o `quebrar()` DUPLICADO do rodapé ICP sem quebrar** | **SOBREVIVEU** | — |
| **n33** | **linha do médico MEDIDA em regular, DESENHADA em bold** | **SOBREVIVEU** | — |
| **n39** | **`Página N de 1` — o total mente** | **SOBREVIVEU** | — |

### O QR e as travas geométricas reescritas

| id | o que mudei | veredito | qual caso matou |
|---|---|---|---|
| n28 | `QR_LADO` 64 → 49 (abaixo do piso de 50) | morta | `os 3 tipos saem com rodapé, protocolo e QR` |
| n29 | QR desenhado em `y = −500` | morta | idem |
| **n30** | **`scale` do PNG 3 → 1** | **SOBREVIVEU** | — |
| **n38** | **decoy `Do` de 64pt + QR REAL de 5pt** | **SOBREVIVEU** | — |

### D68 — o texto do rodapé

| id | o que mudei | veredito |
|---|---|---|
| **n22** | **`TEXTO_ICP` volta a AFIRMAR, por SINÔNIMO** | **SOBREVIVEU** |

### `packages/core` — o scrub do protocolo (D70/B430)

| id | o que mudei | veredito | qual caso matou |
|---|---|---|---|
| n24 | apaga o padrão do protocolo do `PATTERNS` | morta | os 3 casos 🔴 |
| n25 | apaga a varredura de `event.transaction` | morta | `os 8 campos do EVENTO` |
| n26 | padrão `{26}` → `{32}` | morta | os 3 casos 🔴 |
| **n27** | **apaga o `(?![0-9A-Z])`** | **SOBREVIVEU** | — |
| **n37** | **o padrão deixa de ser o PRIMEIRO do `PATTERNS`** | **SOBREVIVEU** | — |

### A entropia, o chamador e a superfície pública

| id | o que mudei | veredito |
|---|---|---|
| **N01** | **40 bits reais esticados por REPETIÇÃO, sem hash nenhum** | **SOBREVIVEU** |
| **N02** | **o CHAMADOR ignora o CSPRNG e deriva de `patientId` + relógio** | **SOBREVIVEU** |
| **n41** | **`email: true` acrescentado ao `select` do médico** | **SOBREVIVEU** |
| **n40** | **o `error.tsx` público passa a exibir `error.message`** | **SOBREVIVEU** |

---

## 12. Os 26 sobreviventes — criterion afetado e onde a trava está errada

### 🔴 Faixa 1 — a trava do AC-3.1.4 blinda UMA implementação, não a propriedade (N01, N02)

A trava nova é boa contra o que foi medido e cega contra o resto. Ela lê o
fonte e exige `randomBytes(BYTES_DE_ENTROPIA)`, `BYTES_DE_ENTROPIA = 16` e a
**ausência de `createHash`** — porque o gate `falhas` matou `randomBytes(5)` +
sha256. Ela pegou aquele conserto, não a propriedade.

**N01 — 40 bits, sem hash nenhum.** Três linhas dentro do próprio gerador:

```ts
const bytes = randomBytes(BYTES_DE_ENTROPIA);   // a trava vê isto e aprova
for (let i = 5; i < bytes.length; i += 1) bytes[i] = bytes[i % 5]!;
```

Entropia real: **2^40 ≈ 1,1 × 10¹²**, contra os 2^128 que a SPEC cobra. Nenhum
`createHash`, nenhum `Math.random`, a constante `16` intacta, distribuição por
posição perfeita, 1.000 distintos, nenhum sucessor. **`1074 passed` na suíte
inteira.** É o mesmo defeito que o gate `falhas` matou, entrando pela porta que
o conserto dele deixou aberta — esticar 40 bits por repetição em vez de por
hash.

**N02 — o chamador simplesmente não usa o gerador.** A trava de "não derivado
do id" é a ARIDADE (`generateVerificationProtocol.length === 0`), medida sobre a
FUNÇÃO. Trocar em `documents.ts` a chamada por uma derivação de
`patientId` + `Date.now()` codificada no alfabeto Crockford passa em tudo: o
`AC-3.1.6` afere formato, igualdade impresso × gravado e distinção entre duas
emissões — e uma derivação com relógio cumpre os três. **`1074 passed`.**
Quem conhece o `patientId` (ele circula em URL interna e em log) e a janela de
emissão enumera o protocolo.

**Onde a trava tem de ir:** medir a propriedade, não o texto. Espionar
`randomBytes` (`vi.spyOn(crypto, "randomBytes")`) durante `issueDocument` e
exigir (i) que foi chamado, (ii) com ≥ 16, e (iii) que **os bytes devolvidos
aparecem no protocolo** — isto é, que a saída é função INJETIVA da entrada do
CSPRNG. `new Set(amostra.map(p => p.slice(0, 8))).size` sobre 1.000 protocolos
gerados com o CSPRNG dublado por um contador de 5 bytes reprova N01 na hora.

### 🔴 Faixa 2 — a trava da D68 é uma lista de quatro strings (n22)

O caso 🔴 do B432 proíbe quatro frases exatas: `"assinado digitalmente"`,
`"Documento assinado"`, `"foi assinado"`, `"está assinado"`. Troquei o
`TEXTO_ICP` por:

> *"Documento com validade jurídica garantida por assinatura digital ICP-Brasil
> (MP 2.200-2/2001). Confira em:"*

Nenhuma das quatro strings aparece. **`1074 passed`.** E o papel volta a
afirmar, no instante da emissão, exatamente a coisa que a B432 existe para
impedir — sobre um documento que nasce `NAO_ASSINADO`, num PDF que a invariante
6 torna imutável e que a D56 não deixa regerar.

A trava mede a REDAÇÃO do conserto. A propriedade é outra: *o rodapé não pode
enunciar a assinatura no indicativo*. **Onde ela tem de ir:** proibir a família,
não as instâncias — `/\b(assinad[oa]|validade\s+jurídica\s+garantid|autenticid)/i`
sem uma palavra de condição (`depende`, `somente se`, `sujeit`) na mesma frase; e
melhor ainda, um caso que gere o PDF com `signatureStatus: "NAO_ASSINADO"` e
exija que o rodapé contenha o verbo condicional. Enquanto for lista de strings,
o próximo sinônimo passa.

### 🔴 Faixa 3 — `retanguloDoQr` mede o PRIMEIRO `Do`, não o QR (n38)

Esta é a trava que a 1ª rodada pediu e que foi escrita bem: ela LÊ a cadeia de
matrizes `cm` em vez de declarar o retângulo. Mas ela localiza o objeto por
`ops.indexOf(" Do")` — **a primeira imagem do content stream**, com a premissa
de que só existe uma.

```ts
const decoy = await pdf.embedPng(qrPng);
page.drawImage(decoy, { x: qrX, y: 28, width: 64, height: 64, opacity: 0 }); // invisível
page.drawImage(qr,    { x: qrX, y: 28, width: 5,  height: 5 });              // o QR de verdade
```

O papel sai com um ponto de 5pt onde deveria estar o QR. A trava mede o decoy,
reporta 64pt e **os 61 casos ficam verdes** — inclusive
`expect(lado).toBeGreaterThanOrEqual(50)`, que é a asserção escrita
especificamente para o achado B1. O defeito B1 voltou pela lacuna do próprio
conserto dele.

**Onde a trava tem de ir:** o QR é o ÚNICO XObject de imagem do documento (o
gerador não embute fonte nem logo). Afirmar isso — `expect(ops.match(/\/Image[^\s]*\s+Do/g)).toHaveLength(1)`
— fecha o buraco em uma linha e ainda vira regressão do dia em que alguém
acrescentar um logo.

### 🔴 Faixa 4 — a linha CFM pode ser impressa POR CIMA da URL de verificação (n03)

`y: 104` → `y: 39`. Medido no content stream do PDF gerado:

```
y=39.0 x= 56.0.. 375.0 sz=8   :: Documento emitido eletronicamente pela Zyma, conforme R…
y=39.0 x= 56.0.. 284.9 sz=7.5 :: http://localhost:3000/verificar/GRWYMKQF4MP3D1DK6AJJ5HY…
```

Duas linhas na MESMA ordenada, sobrepostas em 228,9 pontos de largura. **`1074
passed`.** O que fica ilegível é a URL que o farmacêutico digita à mão quando a
câmera não colabora — a segunda via de conferência, e a única que sobra quando o
QR falha.

A regra geral que substituiu as três travas específicas — *"nenhum glifo passa da
borda do papel"* — é boa e não envelhece, mas ela responde **"a tinta caiu dentro
da folha?"** e não **"a tinta caiu em cima de outra tinta?"**. Os mesmos M44/M45
da 1ª rodada continuam vivos pela mesma razão. **Onde a trava tem de ir:** uma
regra igualmente geral e igualmente barata — nenhum par de trechos desenhados
pode ter retângulos que se cruzam. Os retângulos já são calculados por
`posicoesDeTexto` + `widthOfTextAtSize`; falta o `for` duplo.

### 🟡 Faixa 5 — a trava do T6 existe, e não alcança a linha que a motivou (n33)

`posicoesDeTexto` foi reescrita para ler o nome da fonte do `Tf` — bem feito, e
mata n34. Mas a única asserção que usa essa fonte é a da borda do papel, e a
linha do médico começa em `x=176,8` numa coluna de 241,6pt: para alcançar 595,28
ela precisaria de 418 pontos de estouro. **Ela nunca chega lá.**

Medido, com a linha MEDIDA em regular e DESENHADA em bold:

```
base : y=146.0 x=176.8..415.9   (dentro da linha de assinatura, que acaba em 418,4)
n33  : y=146.0 x=176.8..477.1   (58,7pt PARA FORA — e dentro da faixa x do QR)
```

**`1074 passed`.** A identificação legal do prescritor sai do bloco da
assinatura e invade a coluna do QR. O T6 foi consertado no aferidor e não no
contrato: **falta um caso que exija que a linha do médico caiba entre ¼ e ¾ da
largura**, que é a régua real dela.

### 🟡 Faixa 6 — o protocolo LEGÍVEL não é distinguido do protocolo NA URL (M12, n17)

Continua exatamente como na 1ª rodada, e agora com um segundo caso.
`expect(texto).toContain(protocolo)` é satisfeito pelo protocolo **dentro da
URL** — então apagar a linha `Protocolo: <valor>` (M12) ou substituir o
protocolo das páginas de continuação pela palavra `Pagina` (n17) passa nos
1.074 casos.

O alfabeto Crockford sem `I/L/O/U` existe **por causa** dessa linha: ela é o que
o farmacêutico dita por telefone e digita à mão. E o protocolo nas páginas de
continuação é a única coisa que liga uma folha solta às irmãs — que é o cenário
que a paginação do F1 criou. **Onde a trava tem de ir:** afirmar sobre a
POSIÇÃO, não sobre o arquivo — `posicoesDeTexto` já devolve cada trecho; exigir
um trecho que comece com `Protocolo: ` e um por página não-final.

### 🟡 Faixa 7 — a normalização de espaço protege TAB e espaço fino, e nada mede isso (n11, n10)

As duas normalizações de `prepararTextoParaPdf` são **individualmente
redundantes e conjuntamente necessárias**: apagar qualquer uma passa, apagar as
duas (n10b) mata três casos. Medido em bancada isolada:

| entrada | com a normalização | sem ela |
|---|---|---|
| TAB (`U+0009`) | ok | **estoura** `nao imprimivel U+9` |
| NBSP (`U+00A0`) | ok | ok (é imprimível em WinAnsi) |
| espaço fino (`U+2009`) | ok | **estoura** `nao imprimivel U+2009` |

Ou seja: o espaço de entrada dos casos de saneamento cobre só o NBSP, que é
justamente o único separador que **não precisa** da normalização. Um corpo com
TAB — colar de planilha, que é gesto de consultório — derruba a emissão com a
mensagem do erro nosso, e nenhum caso reprova. (E o `.replace(/\r\n?/g,"\n")`
não é o que conserta o CRLF: quem o conserta é `[^\S\n]`, que transforma o `\r`
em espaço. O comentário atribui o conserto à linha errada.)

### 🔵 Faixa 8 — resíduo, com a razão de cada um

* **n27** (`(?![0-9A-Z])` apagado) e **n37** (o padrão deixa de ser o 1º do
  `PATTERNS`): os dois são invariantes ENUNCIADOS em comentário e não travados.
  Medindo o efeito real: nenhum dado do produto tem a forma que os exercita (os
  hashes são hex minúsculo), então hoje são equivalentes. O contra-caso escrito
  para pinar o `(?!…)` usa um sha-1 **minúsculo**, que o padrão não casa de
  qualquer jeito — ele não pode reprovar.
* **n30** (`scale` do QR 3 → 1): o retângulo desenhado continua 64pt, então a
  trava geométrica não vê. Se o QR de 33 módulos a 1px/módulo ainda lê num
  celular é o **AC-3.2.3 `:manual`**, que continua sem ter rodado. As opções de
  codificação do QR não têm trava nenhuma.
* **n32** (`corte = 1` → `corte = 0`): hoje inalcançável — nenhum chamador passa
  coluna estreita o bastante para um glifo sozinho estourar. ⚠️ Mas a falha não
  seria uma exceção e sim **laço infinito**: `slice(0,0)` empurra `""` e não
  consome nada. Num serverless isso é a função pendurada até o timeout da
  plataforma, não um erro no toast.
* **n21** (o `quebrar()` duplicado do rodapé ICP): **ramo morto hoje**. Medido, o
  `TEXTO_ICP` ocupa `x=56,0..455,8` numa coluna de 407,3pt disponíveis — cabe em
  UMA linha e o laço nunca quebra. Vale notar a folga: o QR começa em `x=475,28`,
  ou seja **19,5 pontos**. É um `quebrar()` que é cópia do `quebrarParaLargura`
  (a terceira, depois das duas que o commit `f8e07bb` unificou) e que ninguém
  exercita.
* **n08** (`[""]` → `[]`): fallback decorativo, nenhum chamador depende dele.
* **n39** (`Página N de 1`): o único caso de paginação afirma `toContain("Página
  1 de")` e para aí. Numa receita de 3 folhas, ninguém sabe que faltam duas — e
  a paginação nasceu neste sprint justamente para não perder conteúdo clínico.
* **M08, M21, M29, M30, M32/n41, M44, M45**: sem mudança desde a 1ª rodada;
  diagnóstico inalterado (§3, faixas 5 e 6). **n41** é instância nova da mesma
  família do M32: acrescentar `email: true` ao `select` do médico na rota pública
  ANÔNIMA passa nos 61 casos — o AC-3.3.3 trava o `select` do documento e deixa o
  do `user` livre.
* **n40** (o `error.tsx` público exibe `error.message`): **zero arquivos de teste
  mencionam `(public)/error.tsx`**. O comentário do próprio arquivo diz que
  `error.message` "pode carregar detalhe de banco ou de infraestrutura, e esta é
  a superfície mais exposta do produto" — e é a superfície que renderiza quando a
  rota do protocolo estoura, ou seja, com o protocolo no escopo. É a irmã da
  B430 sem nenhuma trava.

---

## 13. A M39 — deliberadamente NÃO reexecutada, e por quê

⛔ Não a repeti. Na 1ª rodada ela vazou para o pooler do Neon, contaminou
`packages/db` por horas e sujou a medição de dois gates paralelos (§4). O
custo de reproduzi-la é alto e o ganho de informação seria zero: eu já sei o que
ela faz, e **o que mudou desde então é nada**.

Verificado estaticamente, não por palavra:

```
git diff --stat c47214a..f8e07bb -- packages/db/     → (vazio)
grep current_setting|transaction-local  verificacao-publica.rls.test.ts → só comentário
```

`packages/db/` está idêntico ao commit de entrega do sprint, e nenhum caso afere
transaction-localidade. **A M39 permanece sobrevivente, por inspeção.**

**Em troca, medi a trava que a mataria — e ela funciona.** Sonda read-only, sem
escrever guc, sem tocar policy, sem criar dado:

```
SONDA dentro da transacao:              "SONDA00000000000000000000A"
SONDA fora da transacao (mesmo client): ""
```

Dois `$queryRaw` no mesmo client: dentro de `withVerificationProtocol` o guc vale
o protocolo; na consulta seguinte, fora dela, não vale mais. Com
`set_config(…, false)` o segundo valor seria o protocolo, e a asserção reprovaria
**deterministicamente, dentro do próprio arquivo de 10 casos do sprint, sem
depender de qual backend do pooler atendeu**.

⚠️ **Correção à minha proposta da 1ª rodada**: eu escrevi "exigir `NULL`". Medido,
o valor de fora é **`''`**, não `NULL` — o Postgres restaura o valor anterior da
sessão, que já tinha sido setado antes. Uma trava escrita como
`expect(fora).toBeNull()` daria vermelho falso. A forma correta é
`expect(fora === null || fora === "").toBe(true)`, ou comparar com o protocolo:
`expect(fora).not.toBe(PROTO)`.

---

## 14. Veredito de discriminação — as três faixas

| faixa | área | dado que sustenta |
|---|---|---|
| 🟢 **confortável** | a emissão (`documents.ts`) · o saneamento e a quebra de texto · a paginação · o destino e a geometria grossa do QR · o scrub do protocolo · a decisão da situação · a invariante 6 nos DOIS caminhos · a policy (com o `nullif`) | **32 mortas nesta rodada**, incluindo **11 conversões** de sobreviventes da 1ª. O `verificacao-emissao.test.ts` é o melhor teste do sprint: trava a IGUALDADE entre o impresso e o gravado, que é a única coisa que nenhum dos dois lados prova sozinho. `quebrarParaLargura` mata 6 de 6 mutações de comportamento. |
| 🟡 **atenção** | a colisão VERTICAL entre blocos (n03, M44, M45) · a linha do médico contra a régua dela (n33) · o protocolo LEGÍVEL e o das folhas de continuação (M12, n17) · TAB no corpo (n11) · a numeração de páginas (n39) · o `select` do médico (M32/n41) · `noindex` e `force-dynamic` (M29, M30) · o adapter desconhecido (M21) | 13 sobreviventes, todos com asserção de 1 a 3 linhas de conserto e todos com o dado medido acima. O padrão comum: **a regra geral que substituiu as regras específicas responde a pergunta certa num eixo só**. |
| 🔴 **agir** | **a entropia do AC-3.1.4 (N01, N02)** · **o texto do rodapé D68 (n22)** · **o retângulo do QR (n38)** · **o `true` do `set_config` (M39)** · **o `error.tsx` público (n40)** | 6 sobreviventes de consequência irreversível ou de segurança. Prova dura: **`1074 passed` com o protocolo em 40 bits**, **`1074 passed` com o protocolo derivado do `patientId`**, **`1074 passed` com o papel afirmando assinatura que não existe**, **61 casos verdes com o QR de 5pt**. Os quatro primeiros são exatamente as travas que esta rodada foi mandada atacar — três delas foram escritas em resposta a achados anteriores e **medem o conserto, não a propriedade**. |

---

## 15. Descobertas fora da SPEC — proposta de atualização (2ª rodada)

As 7 da 1ª rodada continuam valendo, exceto a #1 (**resolvida** pelo `AC-3.1.6`),
a #3 (**resolvida** pelo caso do `signProntuario`) e a #6 (a B425 segue aberta e
o custo dela cresceu: agora há uma trava determinística disponível para o `true`
do `set_config`, e ela também não rodaria no CI). Novas:

1. **`AC-3.1.4` precisa cobrar BITS, não a assinatura da chamada.** Redação
   proposta: *"o protocolo é função injetiva de ≥ 16 bytes vindos de
   `crypto.randomBytes`; teste que dubla `randomBytes` por uma fonte de 5 bytes e
   exige colisão/queda de variedade de prefixo"*. Fecha N01. E **o criterion tem
   de valer para o CHAMADOR**, não só para a função — fecha N02.
2. **`AC-3.2.1` precisa de uma regra de NÃO-SOBREPOSIÇÃO.** A regra de borda
   cobre um eixo. Proposta: *"nenhum par de trechos desenhados tem retângulos que
   se cruzam"* — mesma família da regra de borda, mesmo helper, e mata n03, M44 e
   M45 de uma vez.
3. **A proibição da D68 tem de ser sobre a FAMÍLIA de afirmação, não sobre quatro
   strings.** Proposta: um caso que reprove qualquer enunciado da assinatura no
   indicativo sem palavra de condição na mesma frase.
4. **O QR é o único XObject de imagem — declarar isso como invariante.** Uma
   linha (`toHaveLength(1)`) fecha n38 e vira regressão do dia em que entrar um
   logo no papel.
5. **A linha do médico tem régua própria e ela não é a borda do papel.** Proposta:
   `AC-3.2.4` passa a exigir que o bloco de autoria caiba entre ¼ e ¾ da largura
   útil. Fecha n33.
6. **`AC-3.3.3` trava um `select` e a rota faz dois.** Estender ao
   `prisma.user.findUnique` — a rota é anônima e o segundo `select` está livre
   (M32, n41).
7. **A fronteira de erro da rota pública não tem criterion.** Proposta:
   *AC-3.3.8 — o error boundary do segmento `(public)` não renderiza
   `error.message`; só o `digest`*. Hoje `(public)/error.tsx` não é mencionado
   por nenhum arquivo de teste, e é a tela que aparece quando a rota do
   protocolo estoura — com o protocolo no escopo.
8. **Regra permanente candidata ao `AGENTS.md`**, e esta rodada é a evidência:
   *"trava escrita em resposta a um achado prova a PROPRIEDADE, nunca a forma do
   conserto — se o texto da asserção cita a implementação que falhou (o nome da
   função, a frase, o número), ela morre no próximo sinônimo"*. Quatro episódios
   medidos neste único lote: `createHash` (N01), as quatro frases do B432 (n22),
   o primeiro `Do` (n38), o `randomBytes` no fonte enquanto o chamador o ignora
   (N02).
9. **O `quebrar()` de `drawVerificationFooter` é a TERCEIRA cópia do laço de
   quebra**, e o commit `f8e07bb` unificou as outras duas. Ela está a 19,5 pontos
   do QR e ninguém a exercita. Proposta: usar `quebrarParaLargura` ali também, ou
   registrar por que não pode.

---

## 16. Estado da árvore ao fim

**Todos os 11 arquivos mutados restaurados byte a byte** (`sha256` contra a cópia
pristina tirada antes da campanha, conferido após CADA mutação e novamente ao
fim):

```
apps/web/lib/pdf-medical.ts                        OK 3f538a3e21979026
apps/web/lib/pdf.ts                                OK 017ba2bdb53b00c2
apps/web/lib/actions/documents.ts                  OK 3046e234bfd778a2
apps/web/lib/actions/signature.ts                  OK 7aa1256cfbe8d2c9
apps/web/proxy.ts                                  OK 3ee95b216f876228
apps/web/app/(public)/verificar/[protocolo]/page.tsx  OK 0b299f2cfa6c24bc
apps/web/app/(public)/error.tsx                    OK b3c83176e244577b
packages/contracts/src/signature.ts                OK 8db6a7e2a4d0c100
packages/core/src/observability/scrub.ts           OK fcecd84a0eda6e57
packages/core/src/observability/sentry-options.ts  OK 7d9faede1da95bda
packages/db/src/tenant.ts                          OK e378dbc233f90ad5
```

`git status --porcelain` **vazio** antes deste relatório. As duas bancadas
temporárias (`apps/web/test/zz-sonda-gate3r2.test.ts` e
`packages/db/test/zz-sonda-nullif.test.ts` / `zz-sonda-guc.test.ts`) foram
criadas, usadas e **apagadas** — nenhuma linha de sonda ficou para trás, e
nenhuma delas rodou junto com uma medição de mutação.

⛔ **Nenhuma policy criada, alterada ou removida.** ⛔ Nenhum `migrate reset`,
`db push` ou `--shadow-database-url`. O único dado escrito no banco foram duas
organizações sintéticas e dois documentos, criados e apagados pelos próprios
`finally` das sondas. **Nenhum guc foi setado fora de transação** — a M39 não
rodou, e por isso não houve contaminação de pooler nesta rodada.

Suítes verdes na árvore restaurada:

```
apps/web       Test Files 102 passed |  8 skipped · Tests 1074 passed | 64 skipped
packages/core  Test Files  72 passed            · Tests  949 passed
packages/db    Test Files  27 passed            · Tests  252 passed   (RUN_DB_TESTS=1)
```

⚠️ Sobre a leitura anômala de `244 + 8 skipped` que o enunciado pede para
vigiar: **não a reproduzi.** `packages/db` deu **252 passed** nas duas execuções
completas desta rodada (baseline e fechamento), e o arquivo do sprint deu 10/10
isolado. Sem achado neste eixo.

## Comandos usados

```
pnpm --filter web test                      # 1074 passed | 64 skipped
pnpm --filter @repo/core test               #  949 passed
RUN_DB_TESTS=1 pnpm --filter @repo/db test  #  252 passed
```

⚠️ Nenhum dos três roda no CI (**B425**).

---

# 3ª RODADA

> ⚠️ **Bloco colado pelo orquestrador da sessão.** O agente produziu o relatório
> integralmente; o harness dele proíbe gravar `.md` de relatório.

**Rodada em** 27/08/2026 · **branch** `fix/icp-s3-n03-e-residuo` · **HEAD** `f19417c`, árvore LIMPA · gate sozinho na árvore.

**Veredito: 🔴 REPROVADO — mas a Faixa 4 (n03), que era o que bloqueava o sprint, está FECHADA.**

A resposta que o `evaluator` espera: **a Faixa 4 fechou para o defeito que ela nomeia.** A
trava existe, mede a propriedade, matou as quatro mutações da família e — o que vale mais —
**reprovou o HEAD sem mutação nenhuma e produziu a B439**. O que sobra dela está na §19: a
propriedade está travada em **um** dos três geradores.

O 🔴 desta rodada não é mais "falta trava". É: **quatro das travas novas medem um PONTO onde
a SPEC cobra uma PROPRIEDADE** — uma semente, uma mensagem de fixture, um gerador, um `kind`.

## 17. Os números

| população | executadas | mortas | sobreviveram | taxa |
|---|---|---|---|---|
| **A** — refazer os sobreviventes da 2ª contra as travas novas | 14 | **14** | 0 | **100 %** |
| **B** — mutações NOVAS (ataque às travas desta leva) | 21 | 12 | 9 | 57,1 % |
| **total desta rodada** | **35** | **26** | **9** | **74,3 %** |

Dos 9 sobreviventes, **4 são EQUIVALENTES e isso foi MEDIDO** (Q02, Q37, Q39, Q40).
Descontando-os: **26/31 = 83,9 %**.

**A união das três rodadas:**

| | 1ª | 2ª | **3ª** |
|---|---|---|---|
| mutações distintas | 56 | 95 | **116** |
| mortas | 36 | 68 | **93** |
| **taxa de morte** | 64,3 % | 71,6 % | **80,2 %** |

⚠️ **A população A foi 100 % convertida — 14 de 14.** As sete travas prescritas na §15 e
escritas em `2625e7c` funcionam, e as três reescritas em `63f75ce` também.

⚠️ **Duas mutações descartadas por erro do próprio gate**: Q21 e Q22 saíram como
`27 failed | 23 passed (50)` — número que parece morte espetacular e é **falha de transform**
(escape de `\n` quebrou o TypeScript). `50` coletados em vez de `117` era o sinal.
**Contagem de casos COLETADOS é parte da leitura; só o número de falhas mente.**

## 18. População A — as 14 refeitas

Q01 (n03, `y: 39`) · Q04 (n33) · Q05 (M12) · Q06 (n17) · Q07 (n39) · Q08 (n11) ·
Q09 (M32/n41) · Q10 (M21) · Q11 (N01) · Q12 (N02) · Q13 (n22) · Q14 (n38) · Q15 (n40) ·
Q38 (M46) — **todas mortas**, todas SOBREVIVENTES na 2ª rodada.

⚠️ **Q10 sobreviveu na suíte de `apps/web` e morreu em `@repo/contracts`.** A trava do M21
foi movida para onde a decisão é tomada — e por isso **a suíte-alvo do sprint não é mais
suficiente para medir o sprint**. Quem rodar só `apps/web` reporta sobrevivente falso.

## 19. Os 5 sobreviventes de consequência

### 🔴 Q32 — o protocolo cai para **64 bits** e a trava da bijeção aprova

☠️ **O achado da rodada, e é a régua do projeto se repetindo um nível acima.**

A trava do N01 dubla `randomBytes` por uma **semente fixa** e decodifica o protocolo de
volta. Isso prova **bijeção num ponto**. O `AC-3.1.4` cobra **injetividade** — 2^128 valores.

A semente é `00 11 22 33 44 55 66 77 88 99 aa bb cc dd ee ff`, e ela tem uma propriedade que
ninguém notou: **`semente[i+8] === semente[i] ^ 0x88` para todo `i` de 0 a 7**. Então esta
linha é **identidade sobre ela**:

```ts
const bytes = randomBytes(BYTES_DE_ENTROPIA);
for (let i = 8; i < 16; i += 1) bytes[i] = bytes[i - 8]! ^ 0x88;   // 128 bits -> 64
```

```
semente : 00112233445566778899aabbccddeeff
mutada  : 00112233445566778899aabbccddeeff
IDENTIDADE na semente da trava: true
```

**Medido: `apps/web` 1130 passed · `@repo/core` 958 passed — zero falha.** As outras travas
da entropia não ajudam: a distribuição por posição continua perfeita (os 8 primeiros bytes
são CSPRNG de verdade), os 1.000 protocolos continuam distintos (2^64 é muito), não há
`createHash`, não há `Math.random`, a constante `16` está intacta.

🔴 **O que se perde**: o `AC-3.1.4` existe porque a rota é **anônima e sem rate limiting** —
o protocolo É a credencial. A 64 bits o espaço deixa de ser inviável por margem confortável.
E o estrago é permanente: o protocolo entra no PDF de origem, a invariante 6 o torna imutável
e a D56 não deixa regerar.

**Onde a trava tem de ir**: dublar `randomBytes` por um **contador** e exigir que 1.000
sementes distintas produzam 1.000 protocolos distintos — qualquer redução de entropia colide,
e nenhuma escolha infeliz de fixture salva o código.

### 🔴 Q03 — a pilha do **prontuário** revertida, sem uma trava que perceba

A régua de sobreposição importa **só `renderDocumentPdf`**. Os outros dois geradores têm a
mesma pilha e **nenhuma régua**. Revertendo as quatro ordenadas do prontuário para as fixas:

```
PRONT nome=70  -> 42,5x5,0pt  entre "26/08/2026" e "Integridade (sha-256): aaaa..."
PRONT nome=120 -> 259,0x5,0pt
PRONT nome=160 -> 319,6x5,0pt
```

**Medido na suíte COMPLETA: `apps/web` 1133 passed, zero falha.**

🔴 **O que fica ilegível é o hash sha-256 de integridade** — a única coisa no papel que
permite conferir que o prontuário não foi alterado. Sobreposto a partir de **70 caracteres de
nome**, dentro do teto de 120 do `UpdateMyNameSchema`. E é o gerador **mais permanente dos
três**: `signature.ts` grava este PDF e comita o `pdfKey` ANTES de assinar. CFM 1.821/2007
manda guardar 20 anos.

### 🔴 Q35 — a pilha quebrada **só para `ATESTADO`** passa

A lista `CASOS` é uma **cruz, não uma grade**: tem `atestado` e `pedido de exame` com corpo e
nome curtos, e tem `corpo denso` e `nome comprido` herdando `kind: RECEITA`. O par que quebra
— corpo denso **×** nome comprido — só existe no caso de regressão da B439, que é `RECEITA`.

```
DOC ATESTADO linhas=32 nome=45  -> 75,0x2,9pt
DOC ATESTADO linhas=32 nome=70  -> 198,2x2,9pt
DOC ATESTADO linhas=32 nome=120 -> 198,2x2,9pt
```

**117 casos verdes.** É a B439 inteira, viva, em outro `kind`. ⚠️ É a lição do T6 pela
**terceira** vez no mesmo sprint — *"a regra era geral, o espaço de entrada não era"* — e
agora dentro do arquivo escrito citando essa lição.

### 🔴 Q23 e Q24 — a tela de erro pública ainda mostra a mensagem

O caso mede **quatro strings de uma fixture**: `not.toContain("database")`, `"neon.tech"`,
`"5432"`, e `toContain(digest)`.

* **Q23** — `{error.message.slice(0, 11)}`: **117 passed.** O prefixo da fixture é
  `"Can't reach "`, que não casa nenhuma das quatro. Num erro real do Prisma o mesmo prefixo
  é `` "Invalid `pri" `` — entrega o ORM e o começo do nome do model, na superfície anônima.
* **Q24** — `{error.digest ? null : <p>{error.message}</p>}`: **117 passed.** O único caso sem
  `digest` usa `new Error("x")`. `digest` é preenchido para exceção do **servidor**; para
  exceção que estoura no **cliente** ele não vem — e aí a mensagem inteira vai para a tela.

☠️ **É o n22 de novo, no arquivo criado para fechar o n40.** **Onde a trava tem de ir**: a
propriedade é **`error.message` não é subcadeia do HTML**, mais um caso com prefixos e um caso
**sem `digest`** com mensagem distintiva.

### 🔴 A M39 — de novo NÃO reexecutada

```
git diff --stat f8e07bb..f19417c -- packages/db/   -> (vazio)
```

`packages/db/` está **byte a byte idêntico**. **A M39 permanece sobrevivente, por inspeção.**
A trava determinística medida na §13 continua disponível e continua não escrita. Zero
contaminação de pooler nesta rodada.

## 20. Os 4 sobreviventes EQUIVALENTES — medidos, não presumidos

* **Q02** (`LIMITE_DO_CORPO` fixo) — **0 colisões** em 7×4. Quem segura a pilha é o
  `pisoDaAssinatura`.
* **Q37** (piso do **recibo** → `0`) — **0 colisões**, 0 fora da folha. ⚠️ O buraco do Q03
  vale igual aqui, sem dano demonstrável hoje.
* **Q39** (`topoDaTinta` ignora a altura do glifo) — **0 colisões**. Consome a folga (6pt →
  ~0,2pt) sem cruzar.
* **Q40** (`FOLGA_ENTRE_BLOCOS = 0`) — **0 colisões**, corretamente: a régua não acusa quem
  **encosta**, só quem **cruza**.

## 21. O ataque às travas novas — o que aguentou

* **A fronteira do Sentry (B441/V2)** — a mais nova, e a mais sólida. **Q25** (stack inteiro,
  cujo cabeçalho É a mensagem) → morta. **Q26** (`cause` como objeto) → morta.
* **Os três ganchos do D70 (V1)** — **Q27/Q28/Q29** todas mortas. **Q30**, que ataca o
  **quarto** canal (`beforeBreadcrumb`) → morta também.
* **A régua por `code` do `documents.ts` (V3)** — **Q31** → morta, 4 casos.
* ☠️ **O parser da régua de sobreposição tem um buraco REAL, defendido por acidente feliz.**
  `tintasDoPdf` casa `… Tf … Tm <hex> Tj`, e `page.drawText` com `\n` embutido emite **um `Tm`
  e depois `T*`**. Ou seja: **a régua enxerga só a primeira linha de qualquer bloco multilinha**
  — a estrutura exata do n38. Ataquei por **Q21** e **Q22**, e as duas morreram porque a régua
  ¼–¾ exige `autoria.length >= 2`. **A âncora salvou, mas por um caso adjacente, não pelo parser.**
* **Q34** (QR codifica URL divergente da impressa) → morta. **Q33** (some a linha `Protocolo:`)
  → morta. **Q36** (autoria à esquerda de ¼) → morta.

## 22. Veredito — as três faixas

| faixa | dado que sustenta |
|---|---|
| 🟢 **confortável** | **26 mortas em 35**, e **14 de 14 na população A**. Q25–Q31 mortas: as travas de `f19417c`, as mais novas do lote, **aguentaram**. A régua de sobreposição não só matou o que foi escrita para matar como **achou um defeito vivo no HEAD (B439)**. |
| 🟡 **atenção** | o parser cego a `drawText` multilinha (defendido só pela âncora) · a pilha do **recibo** sem régua · a folga consumida a 0,2pt (Q39). Nenhum bloqueia; todos a uma refatoração de virar 🔴. |
| 🔴 **agir** | **Q32 (64 bits com 2.088 casos verdes)** · **Q03 (pilha do prontuário)** · **Q35 (espaço de entrada em cruz)** · **Q23/Q24 (`error.tsx`)** · **M39 (por inspeção)**. O padrão comum, o mesmo da 2ª rodada subido um degrau: **a trava mede um PONTO — uma semente, uma fixture, um gerador, um `kind` — onde a SPEC cobra uma PROPRIEDADE.** |

### A Faixa 4 (n03) está fechada?

**Sim para o defeito, não para o critério.**

* **Fechada** — `n03`, `M44` e `M45` morrem. A trava não cita coordenada nenhuma, tem três
  âncoras anti-vácuo, e **encontrou a B439 no HEAD antes de qualquer mutação**. O item pelo
  qual o `evaluator` devolveu o sprint — *"a Faixa 4 não tinha trava nenhuma"* — **não existe
  mais**.
* **Não fechada como `AC-3.2.1`** — a propriedade está travada em **1 de 3 geradores** (Q03) e
  num espaço de entrada que **não cruza corpo denso com nome comprido fora de `RECEITA`** (Q35).

⚠️ **Nota de numeração**: o enunciado fala em "cinco faixas 🔴" e em "Faixa 4 (n03)", e as duas
coisas vêm de lugares diferentes do relatório da 2ª rodada — a §12 numera 4 faixas 🔴 (sendo a
4 o n03) e a §14 lista 5 itens em "agir" (com n03 classificado 🟡 lá). **A inconsistência é do
gate, da 2ª rodada.**

**Estado dos 5 itens 🔴 da §14 da 2ª rodada:**

| item | estado após a 3ª |
|---|---|
| entropia do `AC-3.1.4` (N01, N02) | **continua 🔴** — N01/N02 mortas, mas **Q32 passa com 64 bits** |
| texto do rodapé D68 (n22) | **🟢 FECHADO** |
| retângulo do QR (n38) | **🟢 FECHADO** — Q34 mata a URL divergente |
| `true` do `set_config` (M39) | **continua 🔴** — `packages/db` intocado |
| `error.tsx` público (n40) | **continua 🔴** — n40 morta, mas **Q23/Q24 passam** |

## 23. Propostas de atualização (3ª rodada)

As propostas 2, 3, 4, 5, 6 e 9 da §15 foram **cumpridas**; a 1 e a 7 em parte, e reabrem.

1. **`AC-3.1.4` — bijeção num ponto não é injetividade.** Dublar `randomBytes` por um
   **CONTADOR** e exigir 1.000 protocolos distintos de 1.000 sementes distintas. ⚠️ A semente
   atual tem de sair: `s[i+8] === s[i] ^ 0x88` para todo `i`.
2. **`AC-3.2.1` vale para os TRÊS geradores.** Duas chamadas do helper que já existe.
3. **O espaço de entrada da régua é PRODUTO, não união.** `CASOS` = `kind × (corpo, nome)`.
4. **`AC-3.3.8` reaberto — a propriedade é `error.message` NÃO ser subcadeia do HTML.**
5. **O parser tem de exigir leitura COMPLETA**: contar os `Tj` do stream e exigir igualdade
   com o número de tintas de texto — mesma família do `contarImagens === 1` do n38.
6. **A suíte-alvo do sprint deixou de ser `apps/web`.** Registrar os **três** comandos.
7. **A B425 continua aberta e o custo sobe**: agora há oito travas prescritas que não rodariam
   em PR nenhum.
8. **A regra permanente do `AGENTS.md` precisa de uma segunda metade**: *"a trava tem de provar
   a propriedade em TODO o domínio dela — toda instância da classe, todo gerador, todo `kind`,
   toda entrada — e não num ponto escolhido. Fixture única prova o ponto; a SPEC cobra a
   função."* Quatro episódios num lote: a semente (Q32), o gerador (Q03), o `kind` (Q35), a
   mensagem (Q23/Q24).

## 24. Estado da árvore ao fim

**Todos os 13 alvos restaurados byte a byte**, conferidos por `sha256` após cada mutação e ao
fim. `git status --porcelain` vazio. Bancada temporária criada, usada e apagada.

⛔ Nenhuma escrita no banco de dev. Sem contaminação de pooler. Nada consertado, nada
commitado, `progress` intocado.

```
apps/web           1130 passed |  64 skipped
packages/core       958 passed
packages/contracts  611 passed
```

⚠️ Nenhum dos três roda no CI (**B425**).

---

# 4ª RODADA — contra `39dbbf8`

> ⚠️ **Bloco colado pelo orquestrador.** O gate produziu o relatório integralmente; o
> harness dele proíbe gravar `.md`.

## ☠️ A resposta direta: **o 🔴 da 3ª rodada está FECHADO**

**Os cinco itens 🔴 que bloqueavam o sprint morreram, todos por execução, nenhum por
inspeção.** O `5f9fc1e` converteu 6 de 6 mutações da população A. **A M39 — sobrevivente
por três rodadas, duas delas sem sequer ser executada — foi rodada contra o Postgres de
verdade e morreu.**

**Veredito da rodada: 🔴, por UM achado NOVO e estreito** — `S2`, a fixture do eco do
Prisma. ⚠️ É um 🔴 diferente do que devolveu o sprint, e o conserto é **um caractere numa
fixture**.

## 25. Os números

| população | executadas | mortas | sobreviveram | taxa |
|---|---|---|---|---|
| **A** — os 5 itens 🔴 da 3ª rodada, refeitos | 6 | **6** | 0 | **100 %** |
| **B** — mutações NOVAS (`5f9fc1e`, `747014e`, `39dbbf8`) | 12 | 10 | 2 | 83,3 % |
| **total** | **18** | **16** | **2** | **88,9 %** |

**União das quatro rodadas:** 128 mutações distintas · 109 mortas · **85,2 %**
(era 64,3 % → 71,6 % → 80,2 %).

**Linha de base (verde nas duas pontas):** web 1154 · core 958 · contracts 611 · db 83
(`RUN_DB_TESTS=1` no host direto: **11** no arquivo da RLS).

⚠️ **Teto declarado**: 18 mutações. **Não** reexecutei o resíduo 🟡/🔵 das rodadas 1–3 —
arquivos intocados desde a 3ª. Verde parcial não é verde.

## 26. População A — os 5 itens 🔴

| item | mutação | resultado | quem matou |
|---|---|---|---|
| **Q32** entropia 128→64 bits | `bytes[i] = bytes[i-8] ^ 0x88` | 🟢 **MORTA** | 3 casos — acusa `o byte 8 do CSPRNG não chega ao protocolo` |
| **Q03** pilha do prontuário | ordenadas de volta a 46/58/70/84 | 🟢 **MORTA** | `319.6×5.0pt … "Integridade (sha-256)"` — a régua nomeia o hash |
| **Q35** espaço em cruz | pilha quebrada só para `ATESTADO` | 🟢 **MORTA** | 7 sobreposições, os **mesmos 198,2×2,9pt** da 3ª rodada |
| **Q23/Q24** `error.tsx` | `slice(0,11)` · mensagem no ramo sem digest | 🟢 **MORTAS** | régua de prefixos 8..40, com o eixo `SEM digest` nomeado |
| **M39** `set_config` | `true → false` | 🟢 **MORTA** | **contra o Postgres**, âncora do `pg_backend_pid()` satisfeita |

⚠️ **Sobre a M39**: rodada com `DATABASE_URL` no host **direto** do Neon mantendo o papel
`zyma_app` (⛔ nunca o `neondb_owner` da `DIRECT_URL` — B443), `connection_limit=1`. Zero
contaminação de pooler; conferido depois: 0 orgs de teste, 0 documents, guc `null`.
⚠️ **Erro de instrumento medido**: com `connection_limit=1` **e** `RUN_DB_TESTS=1`, o
`support-last-message-race.test.ts` falha 2 casos por *"Unable to start a transaction"* — é
o `connection_limit`, não defeito.

**As 8 propostas da §23**: 1, 2, 3, 4, 5, 6 e 8 **CUMPRIDAS**. A **7 (B425) continua
aberta** — `packages/db` fora do CI, e agora a trava mais cara do sprint mora lá.

## 27. População B — 10 mortas de 12

`N1` limpeza reintroduzida FORA da função → varredura do bucket, 4 pontos ·
`N2` limpeza DENTRO → **`tsc`**: `TS2339 Property 'deleteObject' does not exist on type
'Pick<StoragePort, "putObject">'` · `N3` `randomUUID` → `verificationProtocol` → **a
asserção D70/B430**, não a de unicidade · `N4` sem `randomUUID` → relógio congelado ·
`R41` gerador truncado no CHAMADOR → 5 casos · `R42` colapso de 2 bytes → **só a
decodificação** · `P1` `router.refresh()` condicional → `o painel não recarregou a lista` ·
`S1` `exception.value` perde o corte → **só na suíte `web`** · `X1` passo solto depois da
fronteira → 3 casos · `X2` passo posterior falha calado → 2 casos.

## 28. Os dois sobreviventes

### 🔴 S2 — a fixture do eco do Prisma não tem a forma que o Prisma produz

Uma edição de um caractere no `ECO_DE_CONSULTA`: acrescentar `^` ao regex. **Sobreviveu com
`apps/web` 1154 E `@repo/core` 958 — zero falha.**

Medido contra o `@prisma/client` **instalado**:
```
CLASSE           : PrismaClientValidationError
começa com \n    : true
índice de Invalid: 1
```

| | regex de HOJE | regex ANCORADA |
|---|---|---|
| **fixture da trava** | nome não sobrevive | nome **não sobrevive** ← a trava não distingue |
| **mensagem REAL** | nome não sobrevive | **nome SOBREVIVE** ← o vazamento |

☠️ **O produto está CERTO hoje.** O que não existe é a trava: a fixture monta a mensagem
com `Invalid` na **posição 0**, e o Prisma põe um `\n` antes. 🔴 O que se perde: nome de
paciente para um **terceiro**, por `onRequestError`, em toda exceção de Prisma não
capturada. É a B430/B441 reabertas pela porta da correção delas.
⚠️ Terceira aparição da classe dominante do repositório, e a memória já a nomeia:
*"mutação não pega premissa — confira a forma do payload no `.d.ts` instalado"*.

### 🟡 P2 — a trava declara a FRASE e afere o par `canal:frase`

Trocar o texto do aviso por `Documento gerado (receita).` **sobreviveu com 1154 passed**. O
docblock declara *"duas situações diferentes não podem produzir a MESMA frase"*, mas a
asserção compara `canal:texto` — e `success:` vs `warning:` já são distintos. **O canal é
uma cor; a frase é o que o médico lê.** 🟡 Some a única informação acionável: onde achar o
documento.

### 🟢-b A trinca da entropia **não é redundante**

*Existe outra redução que a varredura por posição não pega?* **Existe**: qualquer colapso
injetivo por coordenada (`bytes[0] ^= bytes[1]; bytes[1] = bytes[0]`).
```
16 posições × 256 valores  ->  ✓ PASSOU
1.000 sementes / contador  ->  ✓ PASSOU
decodificar 256 sementes   ->  × 256 de 256 infiéis
```
**Apagar o caso da decodificação custa uma família inteira de reduções.**

## 29. 🟡 O R5/COMMIT — **NÃO foi consertado**

Sonda com o `withTenant` modelando transação interativa (comita, e só então lança), com
controle positivo verde:
```
linhas COMITADAS : 1
protocolo        : já responde na rota pública anônima
objetos no bucket: 1        <- ✅ a D75 preserva o PDF (esta metade FOI consertada)
o médico lê      : "Não foi possível gerar o documento agora. Tente de novo…"
```
⚠️ **Erro de instrumento**: a 1ª sonda derrubava **toda** transação, o `create` nem rodava,
e "0 linhas comitadas" era **vácuo puro**. Pegou pela âncora das chamadas.

**Conclusão em duas partes**: o produto — a metade "PDF destruído" fechou (D75), a metade
"linha comitada + frase de falha" continua 🟡 aberta; **a trava** — a varredura por índice
não alcança esse ponto, e o docblock **declara o furo errado**.

## 30. A inversão da D75 — 🟢, com a divisão medida

| pergunta | resposta |
|---|---|
| a trava morre se reintroduzirem a limpeza **fora**? | ✅ N1 morta, 4 pontos |
| o tipo `Pick<…,"putObject">` cobre o call-site **de fora**? | ❌ **Não** — N1 passa no `tsc` exit 0 |
| o `randomUUID()` está travado? | ✅ N4 e N3 mortas, N3 **pela D70/B430** |

☠️ **A defesa da D75 é um teste e um tipo, cada um cobrindo metade.** A trava de compilador
**não é** a rede de segurança que o docblock sugere ser sozinha.

## 31. Veredito — três faixas

🟢 **confortável**: 16/18, 6/6 na população A, a M39 morta contra o Postgres, as travas de
`747014e`/`39dbbf8` aguentando 10 de 12. 🟡 **atenção**: P2 · o R5/COMMIT · B425. 🔴
**agir**: **S2**.

## 32. Propostas (4ª rodada)

1. A fixture do eco nasce de erro **real** do Prisma e varre as formas que ele emite.
   ⚠️ **Não** basta prefixar `\n`: troca um ponto por outro ponto.
2. A trava do painel afirma sobre o **TEXTO**, sem o prefixo do canal.
3. O docblock da varredura declara o furo **CERTO**: modo de falha de borda dublada.
4. A janela do COMMIT em dúvida precisa de `D*` do dono.
5. **B425 subiu de custo**: nove travas prescritas fora do CI.
6. **Nenhum pacote sozinho mede este sprint** — o `S1` morre só no `web` sendo mutação de
   arquivo do `core`.

## 33. Árvore

7 alvos `PRISTINO` por `git hash-object`. `git status --porcelain` **vazio**. ⛔ Nada
consertado, nada commitado, `progress` intocado. Banco conferido: 0 resíduo, guc `null`.
