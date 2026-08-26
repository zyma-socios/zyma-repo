# Gate `testar-sistema:features` — sprint 3 da `SPEC-ICP-CERTILLION`

> Rodado em **26/08/2026** · branch `dev` · modo **full** · agente `qa-tester`.
>
> 🔴 **CONTRA O QUÊ ESTE VEREDITO VALE.** Não existe commit: o sprint inteiro
> está na **árvore de trabalho** sobre o HEAD `45a538a`. O que eu medi foi um
> **snapshot com hash** dos 17 arquivos do sprint, tirado no primeiro minuto do
> gate e conferido no último — os dois manifestos batem, `sha1sum` a `sha1sum`.
> Toda mutação rodou numa `git worktree` isolada carregada com **exatamente**
> esses 17 arquivos.
>
> ⚠️ E o isolamento não foi zelo: **outra sessão escreveu nesta árvore durante o
> gate**, e eu peguei `apps/web/lib/actions/documents.ts` **mutado ao vivo** —
> detalhe na seção "A árvore mexeu de novo".
>
> A pergunta deste gate é **"funciona?"**. Ela tem um teto declarado no topo:
> **quatro criteria são `:manual`** (AC-3.2.3, AC-3.2.6, AC-3.3.2, AC-3.3.6) e
> nenhum agente os fecha. O que dá para provar sem o humano está na seção
> "Os quatro `:manual`", com o que fica pendurado em cada um.

## Veredito

# 🔴 **REPROVOU**

Dos 17 criteria, **dez estão cumpridos com prova de execução** — e três deles
com prova melhor do que a que a entrega apresentou (o payload RSC medido
SERVINDO, o rollback executado contra o Postgres, o 404 medido no cabeçalho).
A rota pública funciona: o farmacêutico abre sem conta, vê o que a D55 permite,
e o nome completo do paciente **não sai** — eu tentei fazer sair e não consegui.

O que reprova são quatro coisas, e a primeira sozinha já barra o merge:

| # | achado | sev | onde |
|---|---|---|---|
| A1 | **`pnpm --filter web check-types` está VERMELHO** por um erro de tipo no arquivo de teste do próprio sprint. A base `45a538a` é verde. O job de CI "Guards de fronteira, lint e check-types" reprova | 🔴 | `test/verificacao-protocolo-e-pdf.test.ts:231` |
| A2 | **A metade "QR" do AC-3.2.1 é decorativa**: apagar o `drawImage` deixa a página **sem QR nenhum** e os 40 casos seguem VERDES — medido, `Resources /XObject` vazio | 🔴 | `lib/pdf-medical.ts:155` + `test/verificacao-protocolo-e-pdf.test.ts:206` |
| A3 | **Receita LEGAL (≤4000 chars, o teto do próprio Zod) imprime o corpo POR CIMA do rodapé ICP, do protocolo e DENTRO do quadrado do QR** — e perde ~15 linhas fora da página. Sem teste, sem `D*`, e assinado vira imutável | 🔴 | `lib/pdf.ts:97` (o `write` não pagina) |
| A4 | **O caminho de EMISSÃO não tem cobertura nenhuma**: gravar na coluna um protocolo DIFERENTE do impresso no PDF, ou não gravar nada, passa verde nos 40 casos. Os dois viram 404 permanente em todo QR impresso | 🔴 | `lib/actions/documents.ts:108,137` |
| A5 | `AC-3.1.4` não discrimina a ENTROPIA: trocar o CSPRNG por `Math.random` mantém os 5 casos verdes — e a entropia é, pela própria SPEC, a **única** defesa da rota | 🟡 | `lib/pdf-medical.ts:53` |
| A6 | o `robots: noindex` da rota pode ser **apagado** com a suíte verde — e a URL **é** o segredo | 🟡 | `verificar/[protocolo]/page.tsx:51` |
| A7 | `AC-3.1.2` e `AC-3.1.3` — a prova de RLS da rota mais exposta da SPEC — rodam **só fora do CI** (B425) | 🟡 | `.github/workflows/ci.yml` |
| A8 | `export const dynamic = "force-dynamic"` também é apagável com a suíte verde | 🟡 | `verificar/[protocolo]/page.tsx:54` |
| A9 | a rota **não valida o formato** do protocolo antes de abrir transação, e **não tem rate limit nenhum** — nem o em memória que o espelho `/p/[token]` usa. O caso alternativo da 3.3 pedia registrar a decisão; ela só existe em comentário | 🟡 | `verificar/[protocolo]/page.tsx:80` |
| A10 | qualquer caractere fora do WinAnsi no corpo (`→`, emoji, cirílico) **estoura** o gerador, e a mensagem crua da biblioteca vai para a tela do médico | 🟡 | `lib/pdf.ts:65` · `actions/documents.ts:159` |
| A11 | os números de `medicoes_da_implementacao` estão errados: **50** casos novos (não 46) e **1065** passando (não 1049) | 🔵 | SPEC |
| A12 | `AC-3.2.6` ("375px verificado") não tem sujeito: a 3.2 é o GERADOR do PDF, não é tela — a própria `page_structure` diz isso | 🔵 | SPEC |
| A13 | a trava do `nullif` da policy **não discrimina**: não existe linha com protocolo `''` em lugar nenhum do banco (0 de 346) | 🔵 | `verificacao-publica.rls.test.ts:154` |
| A14 | o teto de 85 KB tem **24× de folga**: nenhuma regressão realista do QR o dispara (ecc `H` + scale 10 + margem 4 sobrevive) | 🔵 | `verificacao-protocolo-e-pdf.test.ts:270` |
| A15 | `/verificar` e `/verificar/` (sem protocolo) caem em **307 → /login** — o beco que o comentário do proxy diz querer evitar, para o caminho nu | 🔵 | `proxy.ts:58` |
| A16 | `neondb_owner` tem **BYPASSRLS**: um teste de RLS que usasse `DIRECT_URL` seria verde por vacuidade. O entregue usa o pooled `zyma_app` — está certo, e fica registrado | 🔵 | `packages/db/.env` |
| A17 | o `select` do médico (`prisma.user.findUnique`) não tem trava nenhuma, e `user` **não tem RLS** (`relrowsecurity=false`) | 🔵 | `verificar/[protocolo]/page.tsx:105` |
| A18 | processo: DOIS outros gates escreveram nesta árvore durante este; peguei `documents.ts` mutado ao vivo | 🔵 | — |

**O que passou e ficou provado** está em "O que eu consegui provar", e não é
pouco: a policy, o helper, o fail-closed, o 404 no CABEÇALHO, o payload RSC
limpo medido contra um documento semeado de propósito com nome completo e
`pdfKey` dentro, o aviso de "sem validade" nos três estados, e o rollback da
migration executado de verdade contra o Postgres.

---

## Contra o quê eu medi (e como sei que não mediu outra coisa)

`git status --porcelain -uall` no início: 9 modificados + 6 novos. Manifesto
`sha1sum` dos 17 arquivos gravado no primeiro minuto. **No fim do gate o
manifesto é idêntico** — `diff` vazio.

Três bancadas, e cada medição diz de qual veio:

| bancada | o que rodou lá |
|---|---|
| árvore principal (`C:\Users\fabio\dev\medicine`) | suítes, `curl` contra o dev server na 3000, `check-types`, provas de banco |
| `git worktree` em `45a538a` + os 17 arquivos do snapshot | **toda a campanha de mutação**, eslint, `next build`, dev server na 3005 |
| banco de dev Neon (`ep-falling-mouse`) | RLS, rollback da migration, sondas de papel |

A worktree recebeu junções (`mklink /J`) para os `node_modules` reais. ⚠️ E isso
tem uma pegadinha que **quase estragou a campanha**: `node_modules/@repo/*`
aponta para os pacotes da árvore PRINCIPAL, então mutação escrita em
`packages/contracts/src/signature.ts` **dentro da worktree não tem efeito
nenhum**. A primeira rodada deu "M4 sobreviveu" (o `situacaoDaVerificacao`
devolvendo sempre `"valido"`) — e era mentira da bancada, não defeito do código.
Corrigido com um `vitest.gate3.config.ts` que resolve `@repo/contracts` e
`@repo/db` para a worktree; a segunda rodada matou M4 e M5. **Os números abaixo
são os da segunda rodada.**

⛔ Ao desmontar, as junções foram removidas com `rmdir` ANTES do
`git worktree remove --force` — remover a worktree com as junções de pé apagaria
os `node_modules` de verdade. Conferido depois: raiz, `apps/web` e `packages/db`
intactos, `git worktree list` com uma linha só.

---

## A árvore mexeu de novo (e desta vez eu peguei em flagrante)

O relatório do sprint 2 registrou isto como A17. Aconteceu de novo, e pior.

Duas vezes durante o gate apareceram arquivos que não são meus e não estavam no
`status` inicial: `apps/web/test/zzq-falhas-confirma.test.ts`,
`packages/db/scripts/tmp-seg-policy.mts`, `packages/db/scripts/tmp-seg-seed.mts`
— e, no fim, `docs/gates/icp-certillion-3-testar-sistema-falhas.md`,
`docs/gates/icp-certillion-3-verificar-seguranca-full.md` e
`docs/gates/icp-certillion-3-testar-sistema-discriminacao.md`. São **TRÊS** dos
seis gates do sprint rodando **em paralelo, na mesma árvore**, ao mesmo tempo
que este.

☠️ E eu peguei o arquivo mutado. Ao conferir o manifesto no meio do gate,
`apps/web/lib/actions/documents.ts` tinha hash diferente **duas vezes seguidas**
(`381cc7d1…` e depois `e2531e98…`), e o conteúdo era:

```diff
-          verificationProtocol,
+          verificationProtocol: generateVerificationProtocol(),
```

Ou seja: a mutação que faz a coluna guardar um protocolo **diferente** do
impresso no PDF. Não era minha. Minutos depois o arquivo voltou sozinho ao
hash original.

**Consequência prática, e ela não é pequena**: se eu tivesse rodado a suíte
naquele instante e ela ficasse verde, eu reportaria "a emissão não tem trava"
com a evidência certa pelo motivo errado. Foi por isso que a campanha inteira
migrou para a worktree — e é por isso que o A4 abaixo está medido lá, não aqui.

A regra do `AGENTS.md` é a mesma de sempre: *"dois gates não escrevem código na
mesma árvore ao mesmo tempo — quem chega depois espera ou isola"*. Eu isolei.
⚠️ Não li os relatórios dos outros três gates e **não me apoio em nada deles** —
constam aqui só como fato de processo. ⛔ **E o inverso vale para eles**: se
algum reportar achado medido entre ~16h20 e ~16h50 na árvore principal, o
achado precisa ser reconferido, porque nesse intervalo pelo menos um arquivo de
produção esteve mutado por terceiro.

---

## Os 17 criteria, um a um

Legenda: ✅ provado por execução · ⚠️ passa mas a trava não discrimina o que o
texto do criterion promete · 🙋 `:manual`, aberto.

### Feature 3.1 — a fiação

| criterion | veredito | prova |
|---|---|---|
| **AC-3.1.1** `migrate` exit 0, rollback limpo | ✅ | seção "O rollback, executado" |
| **AC-3.1.2** helper acha a linha, protocolo de outro tenant não | ✅ | 6 casos verdes contra Postgres; mutação do GUC mata 5/10 |
| **AC-3.1.3** sem GUC e sem `withTenant` devolve vazio | ✅ | 3 casos verdes, e conferi que o papel é `zyma_app` (sem BYPASSRLS) |
| **AC-3.1.4** 1.000 protocolos únicos, nenhum prefixo/sucessor | ⚠️ | passa; **não discrimina entropia** — ver A5 |
| **AC-3.1.5** `verificar` na allowlist do proxy | ✅ | 2 casos; mutação mata; e o `curl` do AC-3.3.1 fecha de ponta a ponta |

### Feature 3.2 — o PDF

| criterion | veredito | prova |
|---|---|---|
| **AC-3.2.1** os 3 tipos com rodapé, protocolo e QR | ⚠️ | rodapé/protocolo/URL: provados e discriminantes. **QR: NÃO provado** — A2 |
| **AC-3.2.2** teste FALHA acima de 85 KB | ✅⚠️ | verde; medi 2,3 KB simples e **3,5 KB no teto real do produto**. Ressalva em A14 |
| **AC-3.2.3** QR escaneado em celular real | 🙋 | ver "Os quatro `:manual`" |
| **AC-3.2.4** médico sem `crmUf` não quebra | ✅ | 3 casos, lendo o texto inflado de dentro do PDF |
| **AC-3.2.5** nada escreve no PDF depois de assinado | ✅ | 4 casos por COMPORTAMENTO; `issueDocument` é o único criador de `Document` |
| **AC-3.2.6** 375px verificado | 🙋🔵 | criterion sem sujeito — A12 |

### Feature 3.3 — a rota pública

| criterion | veredito | prova |
|---|---|---|
| baseline `detalhe` | ✅ | carregando omitido de propósito (D67) — **e eu confirmei a medição**, ver abaixo |
| **AC-3.3.1** `curl` sem cookie devolve 200 | ✅ | `200`; controle `/pacientes` e `/encontros` = `307 → /login` |
| **AC-3.3.2** janela anônima | 🙋 | ver "Os quatro `:manual`" |
| **AC-3.3.3** payload RSC sem nome, sem clínico, sem PDF | ✅ | **a prova mais forte do gate** — seção própria |
| **AC-3.3.4** protocolo inexistente devolve 404 genérico | ✅ | `404` no CABEÇALHO, medido servindo; corpo idêntico nos três casos |
| **AC-3.3.5** documento por mock exibe o aviso | ✅ | os três estados medidos servindo; mutações matam |
| **AC-3.3.6** 375px + acessibilidade | 🙋 | ver "Os quatro `:manual`" |

---

## O que eu consegui provar

### E1 — as quatro suítes, na árvore principal e na worktree

```
$ cd apps/web && npx vitest run test/verificacao-protocolo-e-pdf.test.ts \
    test/verificacao-rota-publica.test.tsx test/verificacao-pdf-imutavel.test.ts
 Test Files  3 passed (3)
      Tests  40 passed (40)

$ cd packages/db && RUN_DB_TESTS=1 npx vitest run test/verificacao-publica.rls.test.ts
 Test Files  1 passed (1)
      Tests  10 passed (10)

$ cd apps/web && npx vitest run          # suíte inteira do app
 Test Files  102 passed | 8 skipped (110)
      Tests  1065 passed | 64 skipped (1129)      EXIT 0, 50 s de relógio
```

São **50 casos novos**, não 46 (A11): 20 + 16 + 10 + 4. A própria frase da SPEC
lista os quatro arquivos e a soma dá 50 — o total é que está errado. E a suíte
cheia dá **1065**, não 1049; a diferença de 16 é exatamente
`verificacao-rota-publica.test.tsx`, que parece ter ficado de fora da contagem.

Tempo da suíte: **50 s**. Bem abaixo do teto de 10 min. Zero flake em 4 rodadas.

### E2 — AC-3.3.3: o payload, medido SERVINDO, contra uma isca

O teste do sprint renderiza o componente e olha o HTML. Eu fui além, porque o
criterion diz "inspecionar o payload RSC": semeei no banco de dev um documento
**desenhado para vazar**, servi a rota pelo dev server, e li **as duas coisas** —
o HTML e a resposta com header `RSC: 1` (o flight payload de verdade).

A isca:

```
title            = "Receita de Perpetua Wanderleia Nogueira"
pdfKey           = "documents/3fa85f64-…/gate3-segredo.pdf"
patientId        = "gate3-pac-1"
patientInitials  = "P. N."
```

Resultado — contagem de ocorrências, `grep -c -F`:

| termo | `verificar/<proto>` (HTML, 37.049 B) | mesma URL com `RSC: 1` (24.364 B) |
|---|---|---|
| `Perpetua` / `Wanderleia` / `Nogueira` | **0 / 0 / 0** | **0 / 0 / 0** |
| `Receita de` | **0** | **0** |
| `gate3-segredo` · `.pdf` · `documents/` | **0 / 0 / 0** | **0 / 0 / 0** |
| `gate3-pac-1` (patientId) · `3fa85f64` (tenantId) | **0 / 0** | **0 / 0** |

E o que a D55 **manda** aparecer, apareceu:

```
Tipo de documento  Receita
Paciente           P. N.
Profissional       Dra. Ana Souza Gate · CRM 123456/SP
Emitido em         26/08/2026
```

`<title>Verificação de documento | Zyma</title>` — sem o nome do paciente na aba,
que seria o vazamento clássico se alguém tivesse usado `generateMetadata`.
`<meta name="robots" content="noindex, nofollow, noarchive, nocache">` presente.

**Eu tentei fazer o `title` sair.** Minúsculas, `%00`, zero-width, aspas e
comentário SQL, sub-caminho, barra final, `HEAD`, protocolo de 10 KB: todos
`404` ou `308` para a URL canônica, nenhum com corpo diferente. Protocolo de
100 KB morre no `431` do próprio Node, antes do Next. Não achei caminho.

### E3 — AC-3.3.4 e a D67: o 404 está no CABEÇALHO, e eu reproduzi a medição

```
$ curl -o /dev/null -w "%{http_code}"  /verificar/<protocolo válido>      → 200
$ curl -o /dev/null -w "%{http_code}"  /verificar/NAOEXISTE0000000000000  → 404
$ curl -o /dev/null -w "%{http_code}"  /pacientes                         → 307 → /login
```

E a D67 não é folclore. Num dev server da **worktree** (porta 3005), criei o
`loading.tsx` que a decisão proíbe e medi:

| segmento | protocolo válido | protocolo inexistente |
|---|---|---|
| como entregue (sem `loading.tsx`) | `200` | **`404`** |
| com `loading.tsx` | `200` | **`200`** — e o corpo dizendo "Documento não encontrado" |

Confirmado: o esqueleto começa a transmitir antes da consulta e o status vai
para a rede antes do `notFound()`. A trava de estrutura que guarda a ausência do
arquivo **discrimina** (é `existsSync(...) === false`; criar o arquivo reprova).
Arquivo removido depois do teste.

### E4 — O rollback, executado (AC-3.1.1)

`prisma migrate status` → *"Database schema is up to date!"*, 60 migrations, a
`20260826150000_document_verification_protocol` com `finished_at` e
`rolled_back_at = null`.

Estado real do banco, lido de `information_schema` / `pg_policies` / `pg_indexes`:
3 colunas nullable, índice único, policy `public_verification_lookup` **FOR
SELECT PERMISSIVE** com o predicado exato (`NULLIF(current_setting(…, true), '')`),
`Document` com `relrowsecurity` **e** `relforcerowsecurity`, grants de `zyma_app`
inalterados.

O rollback documentado no cabeçalho da migration eu **executei**, dentro de uma
transação que termina em `ROLLBACK` (DDL no Postgres é transacional):

```
antes             → colunas 3 · policy 1 · índice 1
depois do rollback→ colunas 0 · policy 0 · índice 0
reaplicando os 5 comandos da migration → colunas 3 · policy 1 · índice 1
predicado da policy reaplicada: idêntico
estado real do banco depois de tudo: colunas 3 · policy 1 · índice 1
```

Bate com o que a entrega afirma. ✅

### E5 — o helper e a policy, contra Postgres de verdade

Os 10 casos verdes cobrem o que importa: a linha certa, a linha de outro tenant
invisível, `findMany` de dentro do contexto devolvendo **1** (é o que denuncia
policy larga), protocolo inexistente vazio, documento sem protocolo invisível
(D56), e `updateMany` de dentro do contexto afetando **0** linhas (a policy é
`FOR SELECT`).

E o teste **não é vacuoso**: conferi os papéis.

```
zyma_app      rolsuper=false  rolbypassrls=false     ← é o papel do DATABASE_URL
neondb_owner  rolsuper=false  rolbypassrls=TRUE      ← é o papel do DIRECT_URL
```

`SELECT count(*) FROM "Document"` pelo `zyma_app` sem contexto nenhum → **0**.
Pelo `neondb_owner` → **346**. ⚠️ Ou seja: **qualquer prova de RLS feita sobre
`DIRECT_URL` é verde por vacuidade** — inclusive uma sonda que alguém escreva
depois achando que está medindo a policy. Foi o que aconteceu com a minha
primeira tentativa de sondar o `nullif`, e por isso ela virou o A13, medido de
outro jeito. O teste entregue usa o cliente certo.

### E6 — a campanha de mutação (worktree, resolução corrigida)

15 mutações, **9 mortas, 6 sobreviveram**. A pergunta foi sempre a mesma: *se eu
APAGAR esta linha, algum caso reprova?*

| # | mutação | resultado | casos que reprovam |
|---|---|---|---|
| M3 | apagar o `select` inteiro da consulta pública | ☠️ morta | 2 · AC-3.3.3 |
| M4 | `situacaoDaVerificacao` devolve sempre `"valido"` | ☠️ morta | 3 · AC-3.3.5 |
| M5 | apagar **só** a linha do status | ☠️ morta | 1 · AC-3.3.5 |
| M6 | `buildVerificationUrl` volta para `SITE_URL` (D65) | ☠️ morta | 2 · AC-3.2.1 |
| M8 | apagar `verificar/` do matcher | ☠️ morta | 1 · AC-3.1.5 |
| M11 | não chamar `drawVerificationFooter` | ☠️ morta | 2 · AC-3.2.1 |
| M12 | `derivePatientInitials` devolve o nome COMPLETO | ☠️ morta | 4 |
| M13 | apagar o `if (!documento) notFound()` | ☠️ morta | 2 · AC-3.3.4 |
| D1 | renomear o GUC em `withVerificationProtocol` | ☠️ morta | 5 de 10 (RLS) |
| **M7** | **apagar o `drawImage` do QR** | 🟢 **sobreviveu** | — → **A2** |
| **M9** | **coluna com protocolo ≠ o impresso no PDF** | 🟢 **sobreviveu** | — → **A4** |
| **M10** | **não gravar protocolo nem iniciais na coluna** | 🟢 **sobreviveu** | — → **A4** |
| **M14** | **`Math.random` no lugar do CSPRNG** | 🟢 **sobreviveu** | — → **A5** |
| **M1** | **apagar `robots: noindex`** | 🟢 **sobreviveu** | — → **A6** |
| **M2** | **apagar `export const dynamic`** | 🟢 **sobreviveu** | — → **A8** |

✅ A afirmação da entrega sobre a sabotagem do GUC (*"5 de 10 casos de RLS
reprovam"*) **confere**, medida por mim. A afirmação sobre o
`situacaoDaVerificacao` (*"3 casos"*) também — depois que a bancada foi
consertada.

### E7 — lint, guards e build

Os 5 guards de raiz, rodados **um a um** (porque `pnpm lint` os encadeia com
`&&` e o primeiro vermelho esconde os outros — a lição do "lint da raiz ≠ turbo
lint"):

```
check-disabled-code      ✓ 822 arquivos          exit 0
check-fuso               ✓ 6 exceções nomeadas   exit 0
check-provider-error-body✓ 20 adapters          exit 0
check-spec-tags          ✓ toda tag @spec: no título de um it()   exit 0
check-clinical-access    ✓ nenhuma leitura fora de clinical-access.ts  exit 0
```

`eslint . --max-warnings 0` em `apps/web`, `packages/contracts` e `packages/db`:
**exit 0** nos três.

`next build` do `apps/web` na worktree: **exit 0**, e a rota aparece como
dinâmica na saída — `└ ƒ /verificar/[protocolo]`.

⛔ **Não consegui reproduzir `pnpm lint` e `pnpm build` inteiros na worktree**: o
`pnpm` recusa rodar script contra `node_modules` junção
(`ERR_PNPM_ABORTED_REMOVE_MODULES_DIR_NO_TTY`) e a saída para isso — deixá-lo
purgar os módulos — apagaria os `node_modules` de verdade. Por isso a medição
acima é por peça. O que **não** está coberto por nenhuma dessas peças é o
`check-types`, que no CI é um job separado do lint — e é exatamente onde está o
A1.

---

## Os quatro achados 🔴

### A1 — `check-types` vermelho, por um arquivo do próprio sprint

```
$ cd apps/web && npx tsc --noEmit
test/verificacao-protocolo-e-pdf.test.ts(231,23): error TS2554: Expected 4 arguments, but got 3.
exit=2
```

A linha:

```ts
return original.call(qrcode.default, texto, opts as never);
```

`QRCode.toBuffer` é declarado com callback; `.call` com 3 argumentos não fecha a
assinatura. Reproduzido **nas duas bancadas** (árvore principal e worktree).

**A base é verde**: tirando os 5 arquivos novos do sprint da worktree,
`npx tsc --noEmit` volta `exit 0`. O erro é da entrega, não herdado — o teste do
B423 ("meça se já era vermelho na base") foi feito e deu negativo.

🔴 **Por que isto barra o merge e não é detalhe**: o `.github/workflows/ci.yml`
tem um job chamado *"Guards de fronteira, lint e check-types"* que roda
`pnpm --filter web check-types` como passo próprio. Ele reprova. E a entrega
declara *"`pnpm lint` 7/7 verde"* — que é verdade e é irrelevante: **`lint` e
`check-types` são tarefas diferentes**, e `medicoes_da_implementacao` não
menciona `check-types` em lugar nenhum.

### A2 — o QR pode sumir da página com os 40 casos verdes

O único ponto do AC-3.2.1 que fala do QR é este:

```ts
expect(Buffer.from(bytes).toString("latin1")).toContain("/Image");
```

Apaguei `page.drawImage(qr, …)` de `drawVerificationFooter` e medi o PDF
resultante:

| | com `drawImage` (entregue) | sem `drawImage` (M7) |
|---|---|---|
| bytes contêm `/Image` | **true** | **true** ← a asserção passa igual |
| `Resources` da página tem `/XObject` | true | true |
| conteúdo do `/XObject` | `<< /Image-1848524175 8 0 R >>` | **`<< >>`** |
| os 40 casos | verdes | **verdes** |

☠️ `pdf.embedPng()` sozinho já cria o objeto de imagem no documento — com
`/Subtype /Image` nos bytes. Quem decide se o QR **está na página** é o
`drawImage`, e é justamente o que a asserção não olha. É a família de erro que
o `AGENTS.md` chama de asserção sobre o objeto errado: o teste prova que o PDF
*contém um objeto de imagem*, e o criterion promete que *o documento sai com QR*.

A mutação total (M11, não desenhar rodapé nenhum) **morre**. Só a do QR
sozinho sobrevive — e é exatamente a forma de uma regressão de layout: o QR
desenhado fora da página, atrás de outra coisa, ou com `width: 0`. Que é,
literalmente, o A3 abaixo.

**A trava que falta**: ler `Resources /XObject` da página (não os bytes crus), e
conferir as coordenadas do `drawImage` contra o retângulo da página.

### A3 — receita legal imprime o corpo por cima do QR e perde texto fora da página

`renderDocumentPdf` cria **uma** página (`pdf.addPage`, uma vez) e o `write` não
pagina: quando o `y` acaba, ele continua desenhando em coordenada negativa. O
sprint 3 não criou esse comportamento — mas moveu a linha CFM de `y=64` para
`y=104` e acrescentou um bloco em `y=28..92` com **o QR, a URL e o protocolo**.
A zona que o corpo atropela deixou de ser uma frase de rodapé e passou a ser
**a entrega inteira do sprint**.

Medi extraindo as coordenadas `Tm` de cada `drawText` do content stream inflado,
com corpos de tamanho crescente **dentro do teto que a própria action aceita**
(`body: z.string().trim().min(3).max(4000)`):

| corpo | linhas | menor `y` | linhas em `y<104` (zona ICP) | linhas fora da página (`y<0`) | tamanho |
|---|---|---|---|---|---|
| 200 chars | 3 | 617 | 0 | 0 | 2,3 KB |
| 1.000 chars | 15 | 437 | 0 | 0 | 2,6 KB |
| 2.500 chars | 37 | 107 | 0 | 0 | 3,0 KB |
| **3.000 chars** | 45 | **−13** | **8** | **1** | 3,2 KB |
| **4.000 chars** (teto do Zod) | 59 | **−223** | **22** | **15** | 3,5 KB |

E com corpo em PROSA — que quebra na largura cheia, ao contrário de itens curtos
— o corpo **entra no quadrado do QR** (`x0 = 475`):

```
y=92 x=56 largura=441 -> x_final=497   <<< INVADE O QR
y=77 x=56 largura=434 -> x_final=490   <<< INVADE O QR
y=62 x=56 largura=441 -> x_final=497   <<< INVADE O QR
y=47 x=56 largura=434 -> x_final=490   <<< INVADE O QR
y=32 x=56 largura=441 -> x_final=497   <<< INVADE O QR
```

Cinco linhas de posologia atravessando o QR, mais o texto por cima de
`Original disponível em: …` (y=73) e de `Protocolo: …` (y=61) — que é o
fallback para quando a câmera do farmacêutico não colabora, e a razão de o
alfabeto ser Crockford sem `I/L/O/U`.

🔴 **Por que isto é 🔴 e não 🟡**:

1. **É alcançável pelo produto.** 4.000 caracteres é o que a action ACEITA. Não
   inventei um caso de estresse: usei o teto do Zod.
2. **É silencioso.** O PDF é gerado, tem o tamanho certo, passa nos 40 casos, e
   nada avisa que 15 linhas de prescrição não estão na folha.
3. **É permanente.** O rodapé entra no PDF de ORIGEM, o PDF assinado é imutável
   (invariante 6) e a D56 proíbe backfill. Um QR atropelado fica atropelado.
4. **O "pior caso real" do AC-3.2.2 é justamente um desses documentos.** A
   receita de 40 itens do teste tem ~4.600 caracteres — acima do que a action
   aceita — e, renderizada, perde 18 linhas fora da página. O caso que prova o
   orçamento é um documento quebrado.

⚠️ **Separando o que é herdado do que é deste sprint**, porque a distinção
importa para quem vai consertar: a perda de texto fora da página é **anterior**
(o `write` e o `y` inicial estão idênticos no `git diff`); o atropelamento do
**QR, do protocolo e da URL** é **novo**, porque antes não havia nada ali além
da linha CFM em `y=64`. O comentário do `sigY` reconhece metade do problema
("corpo muito longo passa por cima da assinatura") e o classifica como o caso
alternativo *"documento com muitas páginas"* — mas o caso alternativo da SPEC
diz **"medir o pior caso e registrar"**, e o que foi medido e registrado foi só
o TAMANHO em KB. O que ninguém mediu foi se o QR sobrevive.

Reprodução (bancada temporária, já removida):

```ts
// inflar os streams do PDF, casar /1 0 0 1 (x) (y) Tm([\s\S]*?)ET/g,
// decodificar os blocos <hex> e comparar com o retângulo do QR:
const QR = { x0: 595.28 - 56 - 64, x1: 595.28 - 56, y0: 28, y1: 92 };
```

### A4 — a emissão não tem trava nenhuma

`apps/web/lib/actions/documents.ts` é o **único** criador de `Document` no
servidor (conferido por varredura). Ele faz as duas metades que precisam casar:

```ts
const verificationProtocol = generateVerificationProtocol();   // vai para o PDF
…
data: { …, verificationProtocol, patientInitials }             // vai para a coluna
```

E o comentário ao lado diz, com todas as letras: *"O mesmo valor vai para dentro
do PDF e para a coluna — se divergirem, o QR impresso aponta para um 404
permanente."*

Duas mutações, as duas **sobreviveram**:

| mutação | efeito no produto | casos que reprovam |
|---|---|---|
| M9: `verificationProtocol: generateVerificationProtocol()` no `create` | a coluna guarda um protocolo, o PDF imprime OUTRO | **0** |
| M10: apagar `verificationProtocol` e `patientInitials` do `create` | a coluna nasce nula em TODO documento novo | **0** |

Nos dois casos o produto continua emitindo, o PDF continua saindo com QR, o
médico continua entregando o papel — e **todo QR impresso dá 404 para sempre**,
sem backfill possível (D56) e sem reescrita possível (invariante 6). É
exatamente o modo de falha que a D65 descreve como o erro mais caro do sprint,
só que pela outra ponta: lá a URL estava errada, aqui o protocolo é que não
existe.

Nenhum dos 50 casos exercita `issueDocument`. As iniciais têm 5 casos
(`derivePatientInitials`), o protocolo tem 5 (`generateVerificationProtocol`), o
PDF tem 8 — e **a costura entre eles, zero**.

⚠️ E note a coincidência que fecha o argumento: a mutação M9 é literalmente a
que eu peguei escrita na árvore por outra sessão, no meio deste gate. Alguém já
tentou este exato ataque hoje.

---

## Os quatro `:manual`

O que dá para provar sem o passo humano, e o que fica pendurado nele.

### AC-3.2.3 — QR escaneado por celular real

**Provado sem o humano:**
- a string que o QR CODIFICA, espionando `QRCode.toBuffer`:
  `https://dashboard.zymaclinic.com.br/verificar/<protocolo>`, comparada por
  **origem** (`new URL(x).origin`), não por trecho — e a mutação para
  `SITE_URL` (D65) mata 2 casos;
- que essa URL, servida, devolve **200** (AC-3.3.1);
- o PNG gerado: 968 B com `localhost:3000`, 1.280 B com o domínio de produção,
  1.506 B com uma URL de preview da Vercel de 107 caracteres. Nenhum ameaça o
  orçamento.

**Fica pendurado no humano** — e agora com um motivo concreto para desconfiar:
que o QR **impresso** seja legível. Pelo A3, numa receita de 4.000 caracteres há
cinco linhas de texto atravessando o quadrado do QR. ⛔ **Peça ao humano que o
teste inclua uma receita longa, não só a de uma linha** — senão a rodada manual
confirma o caso que já está provado e não toca no que quebra.

### AC-3.3.2 — protocolo válido abre a página SEM sessão (janela anônima)

**Provado sem o humano:** `curl` sem cookie nenhum devolve **200** com o corpo
completo, enquanto `/pacientes` e `/encontros` devolvem **307 → /login** na
mesma rodada. A página é 100% servidor (nenhuma busca no cliente), então não há
segunda requisição que possa exigir sessão. Cabeçalhos conferidos:
`Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: DENY`,
`meta robots noindex`.

**Fica pendurado no humano:** um navegador de verdade em janela anônima —
service worker, extensão, cache de `_rsc`. É pouco, mas não é zero.

### AC-3.2.6 — "375px verificado"

🔵 **Este criterion não tem sujeito.** A `page_structure` da própria feature 3.2
abre com *"NÃO é tela — é o GERADOR do PDF"*. Não existe nada em 375px para
verificar aqui: o artefato é um A4 de 595,28 × 841,89 pontos. O criterion parece
ter sido copiado do baseline de UI ao numerar o sprint.

**Sugestão para a SPEC**: aposentar o AC-3.2.6, ou trocá-lo por algo que a 3.2
de fato produza — por exemplo *"o rodapé ICP não é atropelado pelo corpo no
documento mais longo que a action aceita"*, que é o A3 e hoje não é criterion de
ninguém.

### AC-3.3.6 — 375px + passada de acessibilidade

**Provado sem o humano:** a rota renderiza íntegra a 375×812 (texto conferido
com o viewport emulado; todos os quatro blocos presentes, nada cortado). A
marcação tem `<main>`, `<h1>`, duas `<section aria-labelledby>` com `<h2 class="sr-only">`
e `<dl>/<dt>/<dd>` — estrutura semântica, não `<div>` solta.

**Fica pendurado:** contraste medido, foco e leitor de tela — que são os gates
`conserta-design-ruim` e `acessibilidade`, não este. jsdom não decide geometria.

---

## Os 🟡, com o dado que sustenta cada um

### A5 — a entropia não é medida por criterion nenhum

O AC-3.1.4 tem 5 casos: 1.000 distintos, mesmo comprimento, nenhum sucessor,
aridade zero, alfabeto sem ambíguos. Troquei `randomBytes(16)` por
`Math.random()` e **os 5 continuam verdes**.

E o caso do "sucessor" é pior que só não-discriminante: ele **não consegue
falhar** para este gerador. 128 bits em 26 caracteres de 5 bits deixam 3 bits no
último caractere, que por isso só assume 8 dos 32 valores (índices múltiplos de
4: `0 4 8 C G M R W`). O vizinho de qualquer protocolo válido cai num índice que
o gerador nunca produz — então `conjunto.has(vizinho)` é `false` por construção,
não por aleatoriedade.

⚠️ Isto não é defeito do gerador: ele **está** correto e entrega 128 bits reais.
É defeito da trava. E a SPEC diz, em três lugares, que a entropia é a **única**
defesa da rota — não há rate limit, e a policy só protege contra ver a linha
errada, não contra adivinhar a certa.

**A trava que falta**: um caso que amarre a FONTE (`randomBytes`/`webcrypto`,
não `Math.random`) e o número de bits — do jeito que a D63 amarrou o manifesto
ao objeto emitido, e não ao schema.

### A6 e A8 — duas linhas da página apagáveis com a suíte verde

`robots: { index: false, follow: false, noarchive: true, nocache: true }` e
`export const dynamic = "force-dynamic"`. Nenhum teste em toda a árvore
menciona `robots`, `noindex` ou `force-dynamic` para esta rota (varrido).

O `robots` é o mais grave dos dois. A URL **é** o segredo: 128 bits que só valem
enquanto ninguém os coleciona. Farmacêutico e paciente vão colar essa URL em
WhatsApp, e-mail e planilha; basta um crawler indexar para a entropia virar
lista pública. O comentário no código explica isso muito bem — e é só comentário.

### A7 — a prova de RLS mora fora do CI

`.github/workflows/ci.yml` roda `pnpm --filter web test`, `admin`, `@repo/core`
e `@repo/contracts`. **Não roda `@repo/db`**, e não seta `RUN_DB_TESTS=1`. Logo
o `verificacao-publica.rls.test.ts` inteiro — os 10 casos que sustentam
`AC-3.1.2` e `AC-3.1.3` — só roda à mão.

A **B425** já está aberta e o próprio arquivo de teste a declara no cabeçalho.
O que este gate acrescenta é o peso: **dois dos 17 criteria deste sprint têm sua
única prova automática fora da rede**, e são os dois que guardam a rota anônima
sobre tabela com RLS. Enquanto a B425 estiver aberta, quem alterar a policy ou o
helper não recebe sinal nenhum do CI.

### A9 — sem validação de formato e sem rate limit, e a decisão não foi registrada

A rota entrega o parâmetro direto ao banco:

```ts
const documento = await withVerificationProtocol(protocolo, (tx) => …)
```

Qualquer string — `%00`, 10 KB de `A`, aspas — abre uma transação, chama
`set_config` e faz um `SELECT`. Medido: protocolo de 10 KB devolve 404 em 0,61 s,
**com ida ao banco**. Um `if (!/^[0-9A-HJ-NP-TV-Z]{26}$/.test(protocolo)) notFound()`
cortaria isso de graça, na borda.

E rate limit não existe: `apps/web/lib/rate-limit.ts` **existe** e é usado pelo
espelho que a SPEC mandou copiar (`/p/[token]`), mas a rota nova não o chama.

O caso alternativo da 3.3 é explícito sobre a saída: *"se houver Upstash
disponível, usar; se não, registrar a decisão de depender da entropia, com o
número de bits declarado"*. Conferido: o repositório tem `@upstash/qstash`
(fila), **não** tem `@upstash/ratelimit` nem `@upstash/redis` — então a segunda
metade é que vale. E a decisão está registrada… em comentário de código, em três
arquivos. **Não virou `D*`** e não entrou em `decisoes`. Comentário não é
registro: some no primeiro refactor e não aparece para quem lê a SPEC.

### A10 — o gerador estoura com caractere fora do WinAnsi

`StandardFonts.Helvetica` não embute fonte (é o que dá o PDF de 2,3 KB), mas
codifica só WinAnsi. Medido, com o corpo indo direto para `write`:

| corpo | resultado |
|---|---|
| `Dipirona 500mg — 1 comprimido de 6/6h` | OK, 2,3 KB |
| `Dose → 500mg` | **estoura** — `WinAnsi cannot encode "→" (0x2192)` |
| `Tomar 1 comprimido 💊 de 8/8h` | **estoura** — `(0x1f48a)` |
| `Дипирона 500mg` | **estoura** — `(0x0414)` |

O `catch` do `issueDocument` devolve `e.message` cru, então o médico vê
literalmente `WinAnsi cannot encode "→" (0x2192)` na tela.

⚠️ **Herdado, não deste sprint** — o `write` está idêntico no `git diff`. Entra
aqui porque o gate pergunta "o que a SPEC esqueceu?", e uma seta num texto gerado
por IA ou colado de outro sistema é plausível demais para o caminho que agora é
o único que produz documento verificável.

---

## Os 🔵, curtos

- **A11** — `medicoes_da_implementacao.testes` diz "46 casos novos" e lista
  20+16+10+4, que soma **50**; e "1049 passam" contra os **1065** que eu medi
  (a diferença é o arquivo de 16 casos). ✅ Já as outras afirmações **conferem**:
  a sabotagem do GUC (5 de 10), o orçamento (2,3 KB simples), o rollback
  (3/3 → 0/3 → 3/3), o build com a rota dinâmica listada, os 7/7 do lint.
- **A12** — `AC-3.2.6` sem sujeito (ver "Os quatro `:manual`").
- **A13** — o `nullif` da policy é o único desvio deliberado do molde, e a trava
  que o guarda **não discrimina**: o predicado mutante (`col = ''`) casa zero
  linhas porque **não existe nenhuma linha com `verificationProtocol = ''`** —
  conferido no banco inteiro: 0 de 346, e das 346 só 3 têm protocolo (as minhas,
  semeadas e removidas). Apagar o `nullif` não muda nada observável hoje. O
  `nullif` está **certo** e é defesa em profundidade; o que não existe é prova.
  Para discriminar, o fixture precisa semear uma linha com protocolo `''`.
- **A14** — o teste de 85 KB tem 24× de folga (3,5 KB no teto do Zod). Subir o
  QR para `errorCorrectionLevel: "H"`, `margin: 4`, `scale: 10` **passa**. Como
  guarda de orçamento está certo; como detector de regressão do QR, não serve.
- **A15** — `/verificar` → `307 → /login`; `/verificar/` → `308 → /verificar` →
  `307 → /login`. O lookahead do proxy isenta `verificar/` (com barra), não o
  caminho nu. Sem impacto no QR, que sempre traz protocolo; é o farmacêutico que
  digitou só o começo do endereço que cai no beco.
- **A16** — `neondb_owner` tem `rolbypassrls = true`. Registrado porque isso
  torna vacuosa **qualquer** sonda de RLS escrita sobre `DIRECT_URL` — foi o que
  aconteceu com a minha primeira tentativa no A13.
- **A17** — `prisma.user.findUnique({ select: { name, crm, crmUf } })` na rota
  anônima não tem trava sobre o `select` (o de `Document` tem, e mata M3). E
  `user` **não tem RLS** (`relrowsecurity = false`), então não há segunda linha
  de defesa: um `select` que crescesse para `email` sairia no payload sem
  nenhum caso reprovar.
- **A18** — processo, na seção "A árvore mexeu de novo".

---

## Saúde da suíte

| medida | valor |
|---|---|
| casos novos do sprint | **50** (40 em `apps/web` + 10 em `packages/db`) |
| suíte inteira do `apps/web` | 1065 passam · 64 pulados · 0 falham · **exit 0** |
| relógio da suíte | **50 s** (teto de referência: 10 min) |
| flake | **zero** em 4 rodadas (2 na árvore principal, 2 na worktree) |
| criteria com caso no runner | 11 de 17 |
| criteria `:manual` | 4 |
| criteria provados por medição, sem caso | 2 (`AC-3.1.1`, `AC-3.3.1`) |
| mutações mortas | **9 de 15** (60%) |
| cobertura de CI | ⚠️ 40 dos 50 casos; os 10 de RLS ficam fora (B425) |

`check-spec-tags` verde: toda tag `@spec:` está no título de um `it(`. E a
correção da B424 que a entrega fez — conferir por ARQUIVO em vez de varrer a
árvore — está certa: os quatro arquivos carregam exatamente as tags que a SPEC
declara.

---

## O que eu proponho que a SPEC absorva

1. **`D*` nova — a rota depende da entropia, e não há rate limit.** Hoje isso é
   comentário em três arquivos. Deve ser decisão registrada, com os 128 bits
   escritos, a ausência de Upstash Redis medida, e o gatilho de reabertura
   (se aparecer Redis, ou se o volume subir).
2. **Criterion novo na 3.2** — *"o rodapé ICP, o protocolo e o QR não são
   atropelados pelo corpo no documento mais longo que a action aceita
   (4.000 chars)"*. Hoje o A3 não é criterion de ninguém, e o AC-3.2.6 está
   vago o suficiente para ser trocado por ele.
3. **Reescrever a metade do QR do AC-3.2.1** para exigir o QR **na página**
   (`Resources /XObject` + coordenadas dentro do retângulo), não um `/Image` nos
   bytes.
4. **Criterion de emissão** — a 3.1 e a 3.2 se encontram em `issueDocument` e
   ninguém testa o encontro. O texto pode ser: *"o protocolo gravado na coluna é
   o MESMO impresso no PDF e codificado no QR"*.
5. **Corrigir os números** de `medicoes_da_implementacao` (50 e 1065).
6. **Registrar `check-types` como medição obrigatória** de fechamento, ao lado
   de `lint` e `build` — são três tarefas e três jobs, e o A1 passou exatamente
   pela fresta entre eles.

---

## Estado da árvore ao fim do gate

`git status --porcelain -uall` fecha com os **mesmos 15 arquivos do sprint** mais
os relatórios dos outros três gates e este (21 linhas ao todo). Manifesto
`sha1sum` dos 17 arquivos: **idêntico** ao do primeiro minuto.

Removidos por mim: a bancada temporária (`apps/web/test/zz-gate3-bancada.test.ts`),
o `loading.tsx` do teste da D67, a worktree `.claude/worktrees/gate3-features`
(junções desfeitas com `rmdir` **antes** do `git worktree remove`; `node_modules`
reais conferidos intactos depois) e as 3 linhas semeadas no banco de dev
(organização, usuário e documentos do prefixo `gate3-`).

O banco de dev sai como entrou: colunas 3, policy 1, índice 1, predicado com
`NULLIF`, e nenhuma linha com prefixo `gate3-`.
