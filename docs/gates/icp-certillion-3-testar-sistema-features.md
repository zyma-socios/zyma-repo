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

---
---

# 2ª rodada — RETESTE

> Rodado em **26/08/2026, 20h45–21h15** · branch `dev` · âncora **`5a82e51`**
> (árvore de trabalho **limpa** no primeiro minuto: `git status --porcelain`
> vazio, `git rev-parse HEAD` = `5a82e51d…`) · agente `qa-tester`.
>
> Diferença de fundo para a 1ª rodada: lá **não existia commit** e eu medi um
> snapshot da árvore de trabalho. Aqui existe commit, a árvore nasceu limpa, e
> **toda** medição abaixo diz de qual bancada foi tirada.
>
> ⚠️ A 1ª rodada reprovou com quatro 🔴. Refiz os quatro por **mutação**, não por
> leitura — e refiz também as contagens, porque **uma das minhas estava errada**
> (ver "O que eu errei na 1ª rodada").

## Veredito

# 🟢 **APROVOU**

Os **quatro 🔴 da 1ª rodada estão fechados, e fechados com trava que
discrimina** — cada um morreu de mutação, não de inspeção. O 🟡 A5 (entropia)
também fechou. Os **18** criteria (17 + `AC-3.1.6`) estão exercitados, com os
quatro `:manual` declarados abertos como sempre estiveram.

Sobram **seis 🟡 e dois 🔵**, e todos são da mesma natureza: **o produto está
certo e a trava é que não cobre**. Nenhum é "isto quebra hoje" — eu tentei
quebrar e não consegui. Por isso não barram o merge; entram como criterion novo
e `D*`.

⛔ **UMA RESSALVA DE PROCESSO QUE NÃO É SOBRE O SPRINT E PRECISA SER LIDA ANTES
DE FECHAR**: enquanto eu media, os outros dois gates deixaram arquivos soltos na
árvore principal que deixaram **`pnpm --filter web test` E `pnpm lint`
VERMELHOS**. Medido, com hora. Quem fechar o sprint precisa remedir os dois numa
árvore limpa, senão vai atribuir ao sprint um vermelho que não é dele. Detalhe
em "A árvore mexeu de novo, e desta vez derrubou dois comandos".

| # | achado | sev | onde |
|---|---|---|---|
| **B1** | a **geometria** do QR não é guardada por nada: desenhá-lo com **0,01pt de lado**, **fora da página** (`y=−500`) ou **por cima do cabeçalho** (`x=0,y=700`) passa **50/50 verde**. A correção do 🔴 #2 provou que o QR é *desenhado*, nunca *onde* nem *de que tamanho* | 🟡 | `lib/pdf-medical.ts:181` |
| **B2** | a lista branca da faixa ICP na trava geométrica nomeia **strings que o produto não imprime mais** (`"Documento assinado"`, `"Original disponível"` — apagadas pela B432); e a faixa guardada `[55,90]` hoje contém **ZERO linha**, porque o rodapé desceu para `y=50/39/28` | 🟡 | `verificacao-protocolo-e-pdf.test.ts:537` |
| **B3** | **o papel ainda AFIRMA conformidade sem condição, 54 pontos ACIMA da linha que a B432 acabou de tornar condicional**: `"…conforme Resolução CFM nº 2.381/2024."` em `y=104`. Mesma família da B432; a decisão é do dono | 🟡 | `lib/pdf.ts:169` |
| **B4** | o **protocolo em texto** — o caminho de quem não consegue escanear, e a razão de o alfabeto ser Crockford — pode sumir com a suíte verde: o `AC-3.2.1` se satisfaz com a **URL**, que também contém o protocolo | 🟡 | `verificacao-protocolo-e-pdf.test.ts:361` |
| **B5** | **URL base longa empurra o rodapé para dentro do QR**: com uma URL de preview da Vercel (76 chars) a linha termina em `x=461,9` — **13,4pt** do QR. E a URL, por decisão explícita, **não quebra** | 🟡 | `lib/pdf-medical.ts:213` |
| **B6** | `robots: noindex` (A6) e `export const dynamic` (A8) **continuam apagáveis com a suíte verde** — inalterados desde a 1ª rodada | 🟡 | `verificar/[protocolo]/page.tsx:51,55` |
| **B7** | `medicoes_da_implementacao` **descreve o estado ANTERIOR aos consertos**: não cita `verificacao-emissao.test.ts`, mantém "46 casos" (a própria lista soma 50), "1049 passam" (medi 1063) e "NENHUM dos 6 gates rodou" | 🔵 | SPEC |
| **B8** | o protocolo das **páginas de continuação** também some com a suíte verde — e é o que liga uma folha solta às irmãs | 🔵 | `lib/pdf.ts:183` |

**Segue de pé da 1ª rodada, sem mudança**: A7 (B425 — a prova de RLS fora do CI),
A9 (sem validação de forma e sem rate limit; virou **B431**), A10 (WinAnsi
estoura — é do gate `falhas` nesta rodada), A12 (`AC-3.2.6` sem sujeito), A13,
A14, A15, A16 e A17.

---

## Os quatro 🔴, refeitos por mutação

Bancada: `git worktree` **destacada em `5a82e51`**, `node_modules` por junção,
`.env` copiado. Validada antes de medir: **50/50 verde** na worktree, igual à
árvore principal. Cada mutação é aplicada, os 4 arquivos do sprint rodam, e o
arquivo é **revertido no `finally`** — `git status` da worktree conferido vazio
ao fim.

| # | mutação | 1ª rodada | 2ª rodada | casos que reprovam |
|---|---|---|---|---|
| **MR1** | apagar o `page.drawImage(qr, …)` | 🟢 sobreviveu → 🔴 #2 | ☠️ **MORTA** | 1 · `AC-3.2.1` |
| **MR2** | `verificationProtocol: generateVerificationProtocol()` no `create` (coluna ≠ papel) | 🟢 sobreviveu → 🔴 #4 | ☠️ **MORTA** | 2 · `AC-3.1.6` |
| **MR3** | apagar `verificationProtocol` e `patientInitials` do `create` | 🟢 sobreviveu → 🔴 #4 | ☠️ **MORTA** | 5 · `AC-3.1.6` |
| **MR4** | `if (false)` no lugar do piso do corpo (desliga a paginação) | o defeito era este → 🔴 #3 | ☠️ **MORTA** | 2 · `AC-3.2.1` |
| **MR5** | voltar o rodapé que AFIRMA assinatura (B432) | não existia | ☠️ **MORTA** | 1 · `AC-3.2.1` |
| **MR6** | `Math.random` no lugar do CSPRNG | 🟢 sobreviveu → 🟡 A5 | ☠️ **MORTA** | 1 · `AC-3.1.4` |
| **MR9** | piso do corpo de 180 → 20 (regressão PARCIAL) | não existia | ☠️ **MORTA** | 1 |
| **MR11** | apagar a numeração "Página N de M" | não existia | ☠️ **MORTA** | 1 |
| **MR17** | QR codificando uma URL FIXA e errada | não existia | ☠️ **MORTA** | 1 |
| **MR7** | apagar `robots: noindex` | 🟢 sobreviveu | 🟢 **sobreviveu** | — → B6 |
| **MR8** | apagar `export const dynamic` | 🟢 sobreviveu | 🟢 **sobreviveu** | — → B6 |
| **MR10** | QR desenhado com **0,01pt** de lado | não existia | 🟢 **sobreviveu** | — → **B1** |
| **MR14** | QR desenhado **fora da página** (`y=−500`) | não existia | 🟢 **sobreviveu** | — → **B1** |
| **MR15** | QR desenhado **sobre o cabeçalho** (`x=0,y=700`) | não existia | 🟢 **sobreviveu** | — → **B1** |
| **MR12** | apagar o protocolo das páginas de continuação | não existia | 🟢 **sobreviveu** | — → B8 |
| **MR13** | apagar `Protocolo: …` do rodapé (só sobra o QR) | não existia | 🟢 **sobreviveu** | — → **B4** |

**13 mortas de 16** (81%), contra 9 de 15 (60%) na 1ª rodada.

⚠️ **MR16 eu RETIREI, e o motivo interessa mais que o resultado**: mutei
`scale: 3 → 1` supondo que encolheria o QR abaixo do legível. Sobreviveu — e fui
medir antes de reportar. `scale` controla a **resolução do PNG**, não o tamanho
impresso: o PDF estica a imagem para 64pt de lado nos dois casos, e cada módulo
continua com **0,68mm**. A mutação era inócua, e o "achado" seria erro meu, não
defeito da trava. É a minha classe de erro dominante (*asserção sobre o objeto
errado*), e desta vez foi pega antes de virar linha de relatório.

### 🔴 #1 — `check-types`: **fechado**

```
$ pnpm --filter web check-types
$ next typegen && tsc --noEmit
Generating route types...
✓ Types generated successfully
CHECKTYPES_EXIT=0
```

⚠️ Medido com o **código de saída real**. A minha primeira tentativa foi
`npx tsc --noEmit 2>&1 | tail -20; echo $?` — que devolve o exit do `tail`, não
o do `tsc`, e teria dito "verde" para qualquer coisa. Refeito redirecionando
para arquivo.

O conserto está em `verificacao-protocolo-e-pdf.test.ts:384`: o `original` é
convertido para a forma de 2 argumentos que de fato se usa, com o comentário
explicando a sobrecarga com callback que o `tsc` escolhia.

### 🔴 #2 — o QR: **fechado**, e a asserção agora é o operador

Passou de `toString("latin1")).toContain("/Image")` — que `pdf.embedPng` sozinho
já satisfaz — para:

```ts
const ops = operadoresDoPdf(bytes);
expect(ops).toMatch(/\/Image[^\s]*\s+Do/);
```

lido do content stream **inflado**. **MR1 morre.** ✅

⚠️ **Mas prova existência, não geometria** — é o B1 abaixo.

### 🔴 #3 — o corpo longo: **fechado**, medido no MEU pior caso

O gerador pagina (piso `LIMITE_DO_CORPO = 180`, cabeçalho de continuação,
"Página N de M" a `margin+320`, bloco ICP e QR só na última). **Não aceitei a
palavra do código**: extraí as posições `1 0 0 1 x y Tm` do content stream, com o
`size` lido do `Tf` real, e medi a largura com o mesmo `widthOfTextAtSize` que o
gerador usa.

| corpo | páginas | KB | linhas | menor `y` | **invade o QR** | **fora da página** |
|---|---|---|---|---|---|---|
| 200 chars | 1 | 2,4 | 14 | 28 | **0** | **0** |
| 1.000 chars | 1 | 2,7 | 22 | 28 | **0** | **0** |
| **4.000 chars — teto do Zod, PROSA** | 2 | 3,9 | 59 | 28 | **0** | **0** |
| **4.000 chars — teto do Zod, ITENS** | 2 | 4,2 | 74 | 28 | **0** | **0** |
| **8.000 chars — ALÉM do teto** | 3 | 5,3 | 106 | 28 | **0** | **0** |

No mesmo eixo, a 1ª rodada media **22 linhas na zona ICP e 15 fora da página** a
4.000 chars. Agora zero e zero, e o menor `y` nunca desce de 28 — que é o piso do
próprio rodapé. Documentos de 3 páginas incluídos, como pedido. ✅

E **MR9** mostra que a trava não é binária: baixar o piso de 180 para 20
(regressão parcial, não remoção) também reprova.

### 🔴 #4 — a emissão: **fechado**, e o teste roda a action de verdade

`apps/web/test/verificacao-emissao.test.ts`, 5 casos, `AC-3.1.6`. Confirmei que
**o objeto sob teste é real**: `issueDocument` é importada e executada; os dublês
são só as bordas (`@repo/db`, `@/lib/app-context`, `buildStorage`,
`next/cache`). O `putObject` captura **os bytes que realmente iriam ao storage** e
o `document.create` captura **os dados que realmente iriam à linha** — e o caso
central compara os dois:

```ts
expect(texto, "o protocolo gravado não está impresso no PDF").toContain(gravado);
expect(texto).toContain(`/verificar/${gravado}`);
```

É a IGUALDADE, não os dois lados em separado — que é exatamente o que MR2 e MR3
precisavam para morrer. **MR2 mata 2 casos, MR3 mata 5.** ✅

---

## Os seis 🟡 novos, com o dado que sustenta cada um

### B1 — a geometria do QR não é guardada por nada

Três mutações, todas com o QR ainda "desenhado" (operador `Do` presente), e todas
**50/50 verdes**:

| mutação | o que sai no papel | casos que reprovam |
|---|---|---|
| MR10 · `width: 0.01, height: 0.01` | QR de **0,0035mm** — invisível a olho nu | **0** |
| MR14 · `y: -500` | QR **inteiramente fora da folha** | **0** |
| MR15 · `x: 0, y: 700` | QR **sobre o cabeçalho**, e o canto ICP vazio | **0** |

☠️ E o detalhe que fecha o argumento: a trava geométrica do F1 mede as posições
do **TEXTO** contra um retângulo do QR que ela **declara como constante**:

```ts
const QR = { x0: 475.28, x1: 539.28, y0: 28, y1: 92 };
```

Ela nunca lê onde o QR **foi de fato desenhado**. Ou seja: o teste garante que o
texto não colide com um retângulo que o código é livre para mover para outro
lugar. É a mesma família do 🔴 #2 da 1ª rodada, um degrau abaixo — a asserção
subiu de "existe um objeto de imagem no arquivo" para "existe um operador de
desenho", e o criterion promete *"os 3 tipos saem com … QR"*, o que só é verdade
se ele sair **no lugar e no tamanho**.

⚠️ **Por que 🟡 e não 🔴**: o produto está **correto** — todas as sondas mostram o
QR em `x=475,28 · y=28`, lado 64pt. E a regressão mais provável (o `drawImage`
sumir num refactor) **agora é pega**. O que sobra é a classe "a coordenada
mudou", que é real porque este sprint mexeu nessa geometria **duas vezes** (a
paginação e o conserto da B432).

**A trava que falta**: ler a matriz `cm` do bloco `q … /Image… Do … Q` no content
stream e afirmar o retângulo — do mesmo jeito honesto que `posicoesDeTexto` já
faz para o texto.

### B2 — a lista branca da faixa ICP nomeia texto que não existe mais

```ts
const RODAPE_ICP = { y0: 55, y1: 90 };
…
texto.startsWith("Documento assinado") ||
  texto.startsWith("Original disponível") ||
  texto.startsWith("Protocolo:"),
```

Varredura em `apps/` e `packages/`: **`"Documento assinado"` e
`"Original disponível"` só existem neste teste e num comentário.** A B432 os
apagou do produto.

E medido no PDF gerado, últimas linhas da última página:

```
y=104 x=56  size=8    "Documento emitido eletronicamente pela Zyma, conforme Resolução CFM nº…"
y=50  x=56  size=7.5  "A validade jurídica deste documento depende de assinatura digital ICP-…"
y=39  x=56  size=7.5  "http://localhost:3000/verificar/H4A7XBW1BW1GHEE73D3HN1DFAW"
y=28  x=56  size=7.5  "Protocolo: H4A7XBW1BW1GHEE73D3HN1DFAW"
>>> linhas na faixa ICP [55,90]: 0
```

O rodapé desceu — são **3** linhas, não 4, porque o `TEXTO_ICP` cabe em uma só.
**A faixa guardada está vazia, e a faixa onde o rodapé realmente mora (28..57)
não é guardada.** Consequência prática: uma linha CURTA de corpo em `y=45`
ficaria em cima do texto legal e da URL sem disparar nada — a trava do QR não
pega porque a linha não alcança `x=475,28`, e a da faixa não pega porque
`45 < 55`.

⚠️ Registro com honestidade que **MR9 morreu**: com o corpo do teste (itens
longos, largura cheia) a trava do QR pega. O buraco é para corpo de linhas
curtas. Por isso 🟡, não 🔴.

### B3 — o papel ainda afirma conformidade sem condição

Esta é a resposta à pergunta *"procure outras afirmações do mesmo tipo"*.

Na **mesma página**, 54 pontos separando as duas:

| onde | o que diz | forma |
|---|---|---|
| `y=104` · `pdf.ts:169` | "Documento emitido eletronicamente pela Zyma, **conforme Resolução CFM nº 2.381/2024**." | **afirmação, sem condição** |
| `y=50` · `pdf-medical.ts:155` | "A validade jurídica deste documento **depende de** assinatura digital ICP-Brasil…" | condição (o conserto da B432) |

A CFM 2.381/2024 é a norma sob a qual documento médico eletrônico **sem
assinatura digital não é dispensável** — e quem escreveu isso não fui eu: é o
gate `conserta-design-ruim` desta mesma sessão (linha 217 do relatório dele),
argumentando por que ⚪ e 🔴 significam a mesma coisa no balcão. Então o papel
carrega, junto, uma **condição** sobre validade e uma **afirmação** de
conformidade com a norma que impõe essa condição.

⛔ **NÃO estou declarando a frase falsa, e não é modéstia — é competência.** É
leitura jurídica, e a mesma decisão de redação já foi devolvida ao dono duas
vezes hoje (a copy do ⚪ e a B426). O que eu afirmo, e é objetivo:

1. as duas linhas do mesmo rodapé **discordam em postura**;
2. o raciocínio que produziu a **D68** se aplica a ela **palavra por palavra**;
3. **nada na suíte guarda essa string** — a trava da B432 confere só o
   `TEXTO_ICP` e a ausência de "assinado digitalmente" no PDF, e a frase da CFM
   não contém nenhuma das formas verbais vigiadas;
4. e ela é **igualmente permanente**: entra no PDF de origem, imutável depois de
   assinado (invariante 6), sem backfill (D56).

**Para o dono decidir**: se a resposta da B432 vale aqui, a frase vira condição
("emitido eletronicamente … nos termos da Resolução CFM nº 2.381/2024, cuja
validade jurídica depende da assinatura digital") e ganha caso de teste. Se não
vale, registre a razão como `D*` — senão o próximo gate reabre isto.

⚠️ Também olhei o resto do que o produto imprime e exporta. `renderReceiptPdf`
traz **negação**, não afirmação ("NÃO substitui a NFS-e") — está certo.
`renderProntuarioPdf` e `export-package.ts` imprimem `Integridade (sha-256): …`,
que é a **declaração de um valor**, não a alegação de que alguém conferiu (varri:
o `contentHash` é calculado e guardado, nunca comparado). É mais fraco que a B432
e está fora deste sprint — fica registrado, não reportado.

### B4 — o protocolo em texto, que é o plano B do farmacêutico, some sem reprovar

**MR13** (apagar `Protocolo: ${protocolo}` do rodapé, deixando só o QR) sobrevive
50/50. A razão é fina: o `AC-3.2.1` afirma

```ts
expect(texto).toContain(protocolo);
```

e a **linha da URL** (`…/verificar/H4A7XBW…`) contém o protocolo. A asserção se
satisfaz com a URL e nunca olha o rótulo.

O alfabeto Crockford sem `I/L/O/U` existe, segundo o comentário do próprio
código, para o protocolo ser *"ditável por telefone e digitável à mão quando a
câmera do farmacêutico não colaborar"*. Some o rótulo, some o plano B — e some em
silêncio.

### B5 — URL base longa entra debaixo do QR

`larguraTexto = qrX − margin − 12 = 407,28pt`. O `TEXTO_ICP` quebra por essa
largura; **a URL não** ("A URL não se quebra: partida ao meio ela deixa de ser
digitável"). Medido:

| base | chars | largura da linha | `x` final | folga até o QR (475,28) |
|---|---|---|---|---|
| `http://localhost:3000` | 21 | 222,8 | 278,8 | 196,5 |
| `https://dashboard.zymaclinic.com.br` | 35 | 284,2 | 340,2 | 135,1 |
| **preview da Vercel** | **76** | **405,9** | **461,9** | **13,4** |

A decisão de não quebrar está certa; o que falta é a consequência dela ser
medida. Produção tem folga. **Preview não** — e é exatamente onde o `:manual`
AC-3.2.3 tende a ser feito.

### B6 — `robots` e `dynamic`, inalterados

MR7 e MR8 sobrevivem, como na 1ª rodada. Nenhum teste na árvore menciona
`robots`, `noindex` ou `force-dynamic` para esta rota. O `robots` segue sendo o
mais grave dos dois: **a URL é o segredo**.

---

## O que eu errei na 1ª rodada (e o gate seguinte precisa saber)

☠️ **O meu A11 estava medido sobre uma árvore contaminada.** Eu reportei *"a
suíte cheia dá **1065**, não 1049"*. Hoje, em árvore limpa, ela dá **1063** — e os
arquivos do sprint **cresceram** de 40 para 50 casos no `apps/web`. A conta não
fecha por 12.

A explicação está no meu próprio relatório da 1ª rodada: eu registrei que
apareceu `apps/web/test/zzq-falhas-confirma.test.ts`, de outro gate. O `include`
do vitest é `["**/*.test.{ts,tsx}"]` — **aquele arquivo foi coletado junto e
inflou a minha contagem.** Eu tratei o número como meu, e ele não era.

Base da suíte (tudo menos o sprint) = 1063 − 50 = **1013**, constante: nenhum
arquivo de teste foi apagado entre `45a538a` e `5a82e51`
(`git diff --name-status | grep ^D` vazio).

**O número que vale é 1063, medido às 20:51:59 em árvore limpa.** Descarte o
1065. ✅ O resto do A11 continua valendo, e piorou: ver B7.

---

## A árvore mexeu de novo, e desta vez derrubou dois comandos

Não é repetição de queixa — desta vez eu medi o estrago.

`git status --porcelain` no primeiro minuto: **vazio**. Depois, arquivos que não
são meus, com hora:

```
20:55:15  apps/web/test/zzz-gate-falhas-r2-sonda.test.ts
20:56:42  apps/web/test/zzz-gate-falhas-r2-sonda2.test.ts
20:58:21  apps/web/test/zzz-gate-falhas-r2-sonda3.test.ts
20:58:59  apps/web/scripts/tmp-seg-r2-pdf.mts
21:02     packages/db/scripts/tmp-seg-r2-{semear,contar,limpar}.mts
          apps/web/test/zzz-gate-falhas-r2-sonda{4,5}.test.ts
21:0x     apps/web/scripts/tmp-seg-r2-afirma.mts
```

**O estrago, medido:**

| comando | árvore limpa (20:51) | com o lixo de terceiros (21:00–21:04) |
|---|---|---|
| `pnpm --filter web test` | 110 arquivos · **1063 passam** · **exit 0** | 113 arquivos · **1 FALHA** · 1078 passam · **VERMELHO** |
| `pnpm lint` | (por peça, ver abaixo — verde) | **VERMELHO** — `packages/db/scripts/tmp-seg-r2-limpar.mts`: `'like' is assigned a value but never used` · `ESLint found too many warnings (maximum: 0)` |

O caso que falhava era de `zzz-gate-falhas-r2-sonda*.test.ts` (sondas de WinAnsi
do gate `falhas`), **não do sprint**. Os arquivos sumiram sozinhos minutos
depois.

⛔ **Consequência prática, e ela é séria**: durante ~10 minutos, qualquer agente
que rodasse `pnpm --filter web test` ou `pnpm lint` na árvore principal veria
VERMELHO e teria atribuído ao sprint 3. É a **segunda rodada seguida** em que
isto corrompe uma medição minha — na 1ª foi a contagem (o A11 acima), nesta seria
o veredito inteiro.

✅ **Por que os meus números estão a salvo**: `git diff --stat HEAD` ficou
**vazio o gate inteiro** — nenhum arquivo de produção rastreado foi mutado por
terceiro desta vez (ao contrário da 1ª rodada, quando peguei `documents.ts`
mutado ao vivo). E todas as minhas medições de árvore principal são **anteriores
a 20:55**; as de mutação são todas na worktree.

⚠️ E há um segundo `git worktree` ativo que **não é meu** —
`…/scratchpad/wt2`, em `52205f5`. Não toquei nele.

---

## Todas as medições da 2ª rodada

| medição | bancada | resultado |
|---|---|---|
| `pnpm --filter web check-types` | principal | **exit 0** |
| `pnpm --filter web test` | principal, **limpa**, 20:51:59 | 102 arq. + 8 pulados · **1063 passam · 0 falham · exit 0 · 75,5 s** |
| os 4 arquivos do sprint | principal | **50/50** · 5,8 s |
| os 4 arquivos do sprint | worktree `5a82e51` | **50/50** · 4,7 s (bancada validada) |
| `RUN_DB_TESTS=1 pnpm --filter @repo/db test` | principal + Neon dev | 27 arq. · **252 passam · exit 0** · 21,0 s |
| 5 travas de raiz, **uma a uma** | worktree limpa | `check-disabled-code` (823 arq.) · `check-fuso` · `check-provider-error-body` (20 adapters) · `check-spec-tags` · `check-clinical-access` — **exit 0 nas cinco** |
| `eslint . --max-warnings 0` | worktree limpa | **exit 0** em `apps/web`, `packages/contracts`, `packages/db`, `packages/ui` |
| `next build` | worktree limpa | **exit 0**, e `└ ƒ /verificar/[protocolo]` (dinâmica) |
| campanha de mutação | worktree | **13 mortas de 16** (81%) |

⚠️ **`pnpm lint` e `pnpm build` inteiros não foram medidos por mim como um único
comando**, e digo por quê em vez de omitir: (a) na árvore principal o `pnpm lint`
está vermelho por arquivo de terceiro; (b) numa worktree em `Temp` o Turbopack
recusa a junção (*"Symlink … points out of the filesystem root"*) — por isso mudei
a worktree para `.claude/worktrees/`, dentro do repositório, onde o `next build`
passou. As peças acima cobrem todas as etapas dos dois comandos.

### A rota, medida SERVINDO

`AC-3.3.1` e `AC-3.3.3`, contra o dev server, com um documento **semeado para
vazar** (nome completo em `title`, `pdfKey` real):

```
GET /verificar/G3R2AAAABBBBCCCCDDDDEEEEFF     -> 200  (40.503 B)
GET  idem, com header RSC: 1                   -> 200  (26.558 B)
```

| termo | HTML | payload RSC |
|---|---|---|
| `Perpetua` · `Wanderleia` · `Nogueira` | **0 / 0 / 0** | **0 / 0 / 0** |
| `Receita de` (o `title` da linha) | **0** | **0** |
| `g3r2-segredo` · `.pdf` · `documents/` | **0 / 0 / 0** | **0 / 0 / 0** |
| `g3r2-pac-1` (patientId) · `3fa85f64` (tenantId) | **0 / 0** | **0 / 0** |

`<title>Verificação de documento | Zyma</title>` — sem nome na aba.
`<meta name="robots" content="noindex, nofollow, noarchive, nocache">` presente.
E o que a D55 **manda** aparecer apareceu: `Receita` · `P. N.` ·
`Ana Souza Gate` · `CRM 123456/SP` · **`Sem assinatura digital`** (o ⚪, que é o
caso padrão — coerente com a B432).

⚠️ Remedido de propósito: a página foi **reescrita** desde a 1ª rodada (`Badge`
virou `Alert`, `h1` menor, copy do ⚪ nova). A prova antiga não valeria para o
código novo.

`AC-3.3.4` e os controles, sem cookie nenhum:

```
/verificar/NAOEXISTE0000000000000000   -> 404
/verificar/ZZZZZZZZZZZZZZZZZZZZZZZZZZ  -> 404
/pacientes                             -> 307 -> /login
/encontros                             -> 307 -> /login
/verificar                             -> 307 -> /login      (A15, de pé)
/verificar/                            -> 308 -> /verificar   (A15, de pé)
```

⚠️ **O dev server na 3000 não é meu** — já estava de pé quando cheguei (PID
27980, de outro gate). Reusei em vez de subir um concorrente. Conferi
`git diff --stat HEAD` **vazio imediatamente antes** de medir, então o código
servido é o de `5a82e51`.

---

## Os 18 criteria, um a um

Legenda: ✅ provado por execução · ⚠️ passa, mas a trava não cobre tudo que o
texto promete · 🙋 `:manual`.

### Feature 3.1

| criterion | 1ª rodada | 2ª rodada | prova |
|---|---|---|---|
| **AC-3.1.1** migrate/rollback | ✅ | ✅ | rollback executado contra o Postgres na 1ª rodada; migration intacta |
| **AC-3.1.2** helper acha a linha, outro tenant não | ✅ | ✅ | 10 casos verdes contra o Neon (`RUN_DB_TESTS=1`) |
| **AC-3.1.3** sem GUC devolve vazio | ✅ | ✅ | idem; papel `zyma_app`, sem BYPASSRLS |
| **AC-3.1.4** 1.000 únicos, sem prefixo/sucessor | ⚠️ A5 | ✅ | **MR6 morre** — trava nova amarra `randomBytes` e proíbe `Math.random` |
| **AC-3.1.5** `verificar` na allowlist do proxy | ✅ | ✅ | 2 casos; e o `curl` fecha ponta a ponta |
| **AC-3.1.6** protocolo impresso = gravado | não existia | ✅ | 5 casos rodando `issueDocument` de verdade; **MR2 mata 2, MR3 mata 5** |

### Feature 3.2

| criterion | 1ª rodada | 2ª rodada | prova |
|---|---|---|---|
| **AC-3.2.1** os 3 tipos com rodapé, protocolo e QR | ⚠️ 🔴 #2 e #3 | ⚠️ | rodapé/protocolo/URL/paginação provados e discriminantes (MR1/MR4/MR5/MR9/MR11/MR17 morrem). **Falta a geometria do QR (B1) e o rótulo do protocolo (B4)** |
| **AC-3.2.2** falha acima de 85 KB | ✅⚠️ | ✅⚠️ | verde; medi 2,4 KB simples e **4,2 KB no teto do Zod**. Folga de ~20× (A14 de pé) |
| **AC-3.2.3** QR em celular real | 🙋 | 🙋 | ver abaixo — **e o roteiro mudou** |
| **AC-3.2.4** médico sem `crmUf` | ✅ | ✅ | 3 casos, lendo o texto de dentro do PDF |
| **AC-3.2.5** nada escreve depois de assinado | ✅ | ✅ | 5 casos, por comportamento |
| **AC-3.2.6** "375px verificado" | 🙋🔵 | 🙋🔵 | criterion sem sujeito — A12 de pé |

### Feature 3.3

| criterion | 1ª rodada | 2ª rodada | prova |
|---|---|---|---|
| baseline `detalhe` | ✅ | ✅ | D67 (sem `loading.tsx`); `(public)/error.tsx` novo |
| **AC-3.3.1** `curl` sem cookie devolve 200 | ✅ | ✅ | **200** medido hoje; controles 307 |
| **AC-3.3.2** janela anônima | 🙋 | 🙋 | ver abaixo |
| **AC-3.3.3** payload sem nome/clínico/PDF | ✅ | ✅ | remedido **servindo**, com isca, na página REESCRITA |
| **AC-3.3.4** 404 genérico | ✅ | ✅ | **404** no cabeçalho, dois protocolos diferentes |
| **AC-3.3.5** aviso de sem validade | ✅ | ✅ | 4 casos; e o ⚪ medido servindo |
| **AC-3.3.6** 375px + acessibilidade | 🙋 | 🙋 | gates próprios (`acessibilidade`, `conserta-design-ruim`) |

---

## Os quatro `:manual` — o que mudou no roteiro do humano

### AC-3.2.3 — QR escaneado por celular real ⛔ **O ROTEIRO MUDOU DESDE A 1ª RODADA**

Provado sem o humano: a string codificada é
`https://dashboard.zymaclinic.com.br/verificar/<protocolo>`, comparada por
**origem** (MR17 e a mutação da D65 morrem); essa URL, servida, devolve **200**; e
o QR é desenhado em `x=475,28 · y=28`, lado 64pt.

**Medido para quem for fazer o teste** — a densidade no papel:

| base da URL | módulos | lado impresso | **por módulo** | correção de erro |
|---|---|---|---|---|
| `dashboard.zymaclinic.com.br` | 33×33 | 22,6 mm | **0,68 mm** | **"L" (7%)** |

⛔ **Três coisas que o teste manual precisa incluir, e duas são novas:**

1. **Papel impresso, não tela.** 0,68mm por módulo passa, mas não sobra; com
   correção "L" uma dobra ou um borrão têm pouca tolerância.
2. **NOVO — uma receita de 2 e de 3 páginas.** Com a paginação, o QR fica **só na
   última página**. As folhas de continuação levam apenas `Protocolo: <texto>`.
   Se o paciente entregar a folha 1 de 3, não há QR nenhum.
3. **NOVO — se o teste for num deploy de PREVIEW**, confira o rodapé: pelo B5 a
   URL de preview chega a 13,4pt do QR.

### AC-3.3.2 — protocolo válido abre sem sessão

Provado sem o humano, hoje: `curl` sem cookie → **200** com corpo completo,
enquanto `/pacientes` e `/encontros` → **307 → /login** na mesma rodada. Página
100% servidor. Fica pendurado: navegador real (service worker, extensão, cache de
`_rsc`).

### AC-3.2.6 — "375px verificado"

🔵 Segue **sem sujeito**: a 3.2 é o gerador do PDF, e o artefato é um A4 de
595,28 × 841,89 pontos. A12 de pé — e a sugestão da 1ª rodada ficou melhor ainda:
trocar por *"o QR sai no retângulo e no tamanho certos"*, que é o B1.

### AC-3.3.6 — 375px + acessibilidade

Não é deste gate: `conserta-design-ruim` e `acessibilidade` rodaram e têm
relatório próprio (B426–B429 saíram de lá). Não me apoio em nenhum deles.

---

## Saúde da suíte

| medida | 1ª rodada | 2ª rodada |
|---|---|---|
| casos novos do sprint | 50 | **60** (50 em `apps/web` + 10 em `packages/db`) |
| suíte do `apps/web`, árvore limpa | 1065 ⚠️ (contaminada) | **1063 · 0 falham · exit 0** |
| relógio da suíte | 50 s | **75,5 s** (teto de referência: 10 min) |
| suíte do `packages/db` | 10 casos medidos | **252 passam · exit 0 · 21 s** |
| flake | zero em 4 rodadas | **zero em 6 rodadas** (3 principais, 3 worktree) |
| mutações mortas | 9/15 (60%) | **13/16 (81%)** |
| criteria com caso no runner | 11 de 17 | **13 de 18** |
| criteria `:manual` | 4 | 4 |
| cobertura de CI | 40 de 50 casos | ⚠️ **50 de 60** — os 10 de RLS seguem fora (B425) |

---

## O que eu proponho que a SPEC absorva

Das seis propostas da 1ª rodada, **quatro foram absorvidas** (o `AC-3.1.6`, a
reescrita do QR, o criterion do corpo longo e a entropia). Ficam, e somam-se:

1. **`D*` — a rota depende da entropia e não há rate limit.** Continua só em
   comentário. A **B431** já registra o sintoma; falta a decisão com os 128 bits
   escritos e o gatilho de reabertura.
2. **Criterion novo na 3.2 — a GEOMETRIA do QR** (B1): retângulo lido do content
   stream, dentro da página e com o lado esperado. Substitui bem o `AC-3.2.6`,
   que não tem sujeito (A12).
3. **Criterion novo na 3.2 — o protocolo em TEXTO** (B4): asserção sobre o rótulo
   `Protocolo: …`, separada da URL. Vale para a última página e para as de
   continuação (B8).
4. **Consertar a faixa da trava geométrica** (B2): mover de `[55,90]` para
   `[28,58]`, onde o rodapé de fato mora, e trocar a lista branca pelas strings
   que o produto imprime hoje.
5. **Decisão do dono sobre a frase da CFM 2.381/2024** (B3) — vira condição, como
   a D68 fez com a irmã, ou vira `D*` explicando por que não precisa.
6. **Atualizar `medicoes_da_implementacao`** (B7): hoje descreve o estado
   anterior aos consertos.
7. **`check-types` como medição obrigatória** de fechamento, ao lado de `lint` e
   `build`. O 🔴 #1 passou pela fresta entre os três, e o bloco da SPEC continua
   sem citá-lo.
8. **Regra de processo**: gate que semeia arquivo na árvore principal usa
   `.claude/worktrees/` (já ignorado pelo `.git/info/exclude`) ou um prefixo fora
   do `include` do vitest. Duas rodadas seguidas foram corrompidas por isso.

---

## Estado da árvore ao fim do gate

- **Meu**: nada. Bancadas em `git worktree` destacadas, **ambas removidas**
  (junções desfeitas com `rmdir` **antes** do `git worktree remove`;
  `node_modules` conferidos intactos depois — raiz 3, `apps/web` 34,
  `packages/db` 8, `packages/contracts` 8, idênticos ao início). Scripts e sondas
  viveram dentro delas e foram embora junto.
- **Banco de dev**: semeei **1** documento (prefixo `G3R2…`), contei **1** dentro
  do contexto de tenant, medi, apaguei, contei **0** — mais org e usuário
  removidos e conferidos em 0. O controle **exige conteúdo**: rodado uma segunda
  vez ele **FALHA** de propósito (*"contei 0 ANTES de apagar … NÃO posso declarar
  limpo"*), que é a trava contra o falso "limpo" que a RLS produz.
- **Varredura final do banco** (leitura pelo papel com BYPASSRLS, sem escrita):
  **357 documentos, 0 com protocolo** — nenhum resíduo de bancada de verificação,
  minha ou de rodada anterior.
- **Não meu, e deixado onde está**: os arquivos `tmp-seg-r2-*` e
  `zzz-gate-falhas-r2-*` dos outros dois gates, o `git worktree` em
  `…/scratchpad/wt2` (`52205f5`) e o dev server na porta 3000.
