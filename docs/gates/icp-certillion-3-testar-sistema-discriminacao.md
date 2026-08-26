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
