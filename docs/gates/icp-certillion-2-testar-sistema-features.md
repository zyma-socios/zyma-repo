# Gate `testar-sistema:features` — sprint 2 da `SPEC-ICP-CERTILLION`

> Rodado em **25/08/2026** · branch `feat/icp-s2-sessao-do-certificado` · modo **full**
> · agente `qa-tester`.
>
> 🔴 **O veredito vale contra o COMMIT `32d05f7`**, não contra a árvore. Ler a
> seção "A árvore mudou embaixo de mim" antes de qualquer coisa: **outra sessão
> escreveu nesta mesma árvore durante o gate**, e por isso toda medição daqui
> foi feita em `git worktree` isolada, presa àquele commit.
>
> A pergunta deste gate é **"funciona?"**. Ela tem um teto duro neste sprint e
> ele fica no topo, não no rodapé: **não existe sandbox na Certillion**, não há
> credencial neste ambiente, e nenhuma chamada real foi feita. O que segue foi
> exercitado contra o código, com `fetch` e banco injetados.

## Veredito

🔴 **REPROVOU** — e o bloqueio é **de feature, não de teste**.

Os **12 acceptance criteria executáveis do sprint passam**, com caso taggeado em
cada um dos quatro arquivos declarados. O que reprova é o que está **em volta
deles**: um caso alternativo escrito na SPEC que **não foi implementado nem
registrado** (A1), e a contagem de "TRÊS superfícies" da feature 2.2 que **erra
por pelo menos duas** (A2, A3) — exatamente do mesmo jeito que a contagem de
"seis motivos" errava, e que este sprint corrigiu para os motivos e não para as
superfícies.

| # | achado | sev | onde |
|---|---|---|---|
| A1 | compartilhar com o paciente serve o PDF assinado por mock **sem aviso** — caso alternativo da 2.2, não implementado, não registrado | 🔴 | `lib/actions/share.ts:238` |
| A2 | a 4ª superfície de download (tela de revisão) não avisa | 🟡 | `components/scribe/documents-panel.tsx:92` |
| A3 | com `SIGNATURE_ADAPTER=mock`, o acervo ANTERIOR à migration não avisa em 2 das 3 superfícies | 🟡 | migration sem backfill |
| A4 | `AC-2.2.2` provado no objeto errado: **nada renderiza** a mensagem, e a suíte não vê | 🟡 | `app/(app)/encontros/page.tsx` |
| A5 | dois PSCs novos viram a **mesma** opção "seu provedor de certificado" no select | 🟡 | `lib/signature.ts` + `pscLabel` |
| A6 | a frase de 212/218 fica agramatical no caminho genérico — e o teste do `AC-2.3.3` passa sobre ela | 🟡 | `packages/contracts/src/signature.ts` |
| A7 | a suíte do sprint é **flaky**: 2 de 6 rodadas vermelhas, e o CI roda essa suíte | 🟡 | `test/assinatura-*.test.ts(x)` |
| A8 | a fiação do `AC-2.3.2` não é discriminada — a mensagem pode voltar a mandar para o suporte da Zyma | 🟡 | `lib/actions/signature.ts:113` |
| A9 | `modoTeste` e `adapterEmUso` sem trava nenhuma | 🟡 | `lib/actions/signature.ts:75,180` |
| A10 | `listarPscsDisponiveis` sem trava nenhuma | 🟡 | `lib/signature.ts:89,94` |
| A11 | a guarda anti-CSRF do callback pode ser **removida** com a suíte verde | 🟡 | `api/assinatura/callback/route.ts:39` |
| A12 | "Conectado até **08:00**" sem data — o plantão de 12 h atravessa a meia-noite | 🟡 | `signature-panel.tsx:196` |
| A13 | os SETE motivos podem carregar o **mesmo** texto | 🔵 | `SIGNATURE_CALLBACK_ERROR_MESSAGE` |
| A14 | `AvisoModoTeste contexto="download"` é ramo **morto** — o download tem copy própria | 🔵 | `aviso-modo-teste.tsx:41` |
| A15 | `?assinatura=conectada` é **inerte** na página de revisão, que é o `returnTo` do painel | 🔵 | `revisao/page.tsx` |
| A16 | `AC-2.1.1`: a migration não repete o `UPDATE` que o texto do criterion pede — desvio deliberado e **correto**, verificado | 🔵 | migration |
| A17 | processo: outra sessão escreveu na mesma árvore durante este gate | 🔵 | — |

**O que funciona e ficou provado** está na seção "O que passou", e não é pouco:
o par PKCE, a duração concedida, o uso único do `state` e do verifier, a
pré-seleção de 12 h, o aviso do painel, a marca vinda do banco e a lista de PSCs
nos quatro caminhos.

---

## A árvore mudou embaixo de mim (e por isso o veredito nomeia o commit)

`git status --porcelain` **no início do gate**: limpo, em `32d05f7`.

Vinte minutos depois, sem eu escrever nada na árvore principal, apareceram três
arquivos não rastreados — `apps/web/public/__bancada-icp-s2.html`,
`apps/web/test/icp-s2-bancada.gate.test.tsx`, `docs/gates/icp-s2-bancada.json` —
e mais tarde **quatro arquivos rastreados modificados**:

```
 M apps/web/components/assinatura/aviso-modo-teste.tsx
 M apps/web/components/documents/documents-list.tsx
 M apps/web/components/scribe/review-client.tsx
 M apps/web/components/scribe/signature-panel.tsx
?? apps/web/test/icp-s2-bancada.gate.test.tsx
?? docs/gates/icp-certillion-2-conserta-design-ruim.md
?? docs/gates/icp-certillion-2-verificar-seguranca-full.md
?? docs/gates/icp-s2-bancada.json
```

São os gates `conserta-design-ruim` e `acessibilidade` rodando **em paralelo,
na mesma árvore** — o cenário que o `AGENTS.md` descreve em "Gate que roda suíte
ou campanha de mutação trabalha em árvore isolada" com lastro nas **B212** e
**B213**. A regra ali é explícita: *"dois gates não escrevem código na mesma
árvore ao mesmo tempo — quem chega depois espera ou isola"*.

**Eu isolei.** Duas `git worktree` com `node_modules` ligado por junção do
Windows (`mklink /J`), removidas ao fim:

| worktree | commit | para quê |
|---|---|---|
| `.claude/worktrees/gate-features-s2` | `32d05f7` (HEAD do sprint) | tudo que segue |
| `.claude/worktrees/base-dev` | `01a93c3` (base `dev`) | a linha de base do A7 |

☠️ **E o isolamento pagou por si no mesmo dia, duas vezes**:

1. A primeira rodada cheia de `apps/web` na árvore principal deu **7 falhas em 5
   arquivos**, e uma delas era o `icp-s2-bancada.gate.test.tsx` da outra sessão —
   um arquivo que não é do sprint, que eu não sabia que existia e que eu teria
   contado como defeito da entrega.
2. O meu próprio harness de sabotagem reescreveu **fim de linha** (CRLF→LF) em
   seis arquivos ao restaurá-los. Aconteceu **dentro da worktree**, foi visto no
   `git diff --ignore-all-space` (vazio) e desfeito com `git checkout -- .`. Na
   árvore principal isso teria colidido de frente com a outra sessão.

`git status --porcelain` **no fim do gate**: as 4 modificações e os 4 arquivos
não rastreados **da outra sessão**, e nada meu. As duas worktrees foram
removidas (`git worktree list` volta a ter uma linha só).

⚠️ **Conferido antes de escrever este relatório**: nenhuma das edições da outra
sessão conserta qualquer achado daqui. A linha de expiração continua
`format(new Date(expiresAtISO), "HH:mm")` (A12), `share.ts` e `documents-panel.tsx`
seguem intocados (A1, A2). As mudanças delas são `min-w-0`, `flex-wrap`,
`whitespace-nowrap`, `size="md"` e `aria-describedby`.

---

## O que foi exercido

### E1 — as quatro suítes do sprint, isoladas

```
$ cd apps/web && npx vitest run test/assinatura-callback-pkce.test.ts \
    test/assinatura-start-auth-pkce.test.ts test/assinatura-painel-conexao.test.tsx
 Test Files  3 passed (3)
      Tests  38 passed (38)
```

```
$ cd packages/contracts && npx vitest run
 Test Files  28 passed (28)
      Tests  607 passed (607)
```

⚠️ **A suíte cheia do `apps/web` NÃO fecha verde nesta máquina**, nem em
`32d05f7` nem na base `dev` — ver A7. Os números por pacote que o coder mediu
não reproduziram aqui, e a causa não é o trabalho dele.

### E2 — cobertura por ARQUIVO (a B424 proíbe conferir por tag)

```
$ grep -c "@spec:AC-2\.<n>" <arquivo>
assinatura-callback-pkce.test.ts    2.1.2×2  2.1.3×3  2.1.4×2  2.1.5×1
assinatura-start-auth-pkce.test.ts  2.1.2×4  2.1.3×3
assinatura-painel-conexao.test.tsx  2.2.1×5  2.2.2×4  2.2.3×3  2.2.4×6  2.3.1×2  2.3.4×1
signature-copy-icp.test.ts          2.3.1×3  2.3.2×3  2.3.3×3  2.3.4×5
```

Os **12 criteria executáveis** têm caso taggeado. Os 4 restantes (`AC-2.1.1`,
`AC-2.2.5`, `AC-2.3.5`, `AC-2.3.6`) levam `:manual` na SPEC.

🔴 **E a colisão da B424 está VIVA e é visível**: outros **10 arquivos** do
repositório carregam tags `@spec:AC-2.*` que pertencem a outra SPEC
(`ai-usage-*`, `thinking-tokens`, `usage-sink`, `consumo-medido`,
`ai-usage.rls`…). Quem conferir por tag e não por arquivo lê "coberto" sobre
teste que prova outra coisa.

```
$ node scripts/check-spec-tags.mjs
✓ check-spec-tags: toda tag @spec: está no título de um caso de teste
```

### E3 — `spec_audit` e o schema

```
$ python .claude/spec_audit.py docs/specs/SPEC-ICP-CERTILLION.json --estrutura --root .
  [ERRO] feature(s) com acceptance criteria sem tag: 3.1, 3.2, 3.3, 4.1, 4.2, 4.3, 5.1, 5.2
  [ERRO] feature(s) frontend sem `page_structure`: 3.2, 4.3, 5.2
```

As duas listas são as conhecidas e deliberadas de `meta.auditoria` — e **o
sprint 2 saiu das duas**, que é o que se esperava dele.

```
$ cd packages/db && npx prisma validate
The schema at prisma\schema.prisma is valid 🚀
```

### E4 — `listarPscsDisponiveis` exercitada nos quatro caminhos (sonda do gate)

Nenhuma suíte do repositório toca esta função. Escrevi uma sonda temporária na
worktree (removida ao fim) e exercitei os quatro caminhos com `fetch` injetado:

```
S1-mock:   {"providers":[...8 itens...],"aoVivo":false}
S1-vivo:   {"providers":["VIDAAS","SERPROID","PSC_NOVO_XPTO"],"aoVivo":true}
S1-fora:   {"providers":[...8 itens...],"aoVivo":false}   (fetch lançando ECONNREFUSED)
S1-vazia:  {"providers":[...8 itens...],"aoVivo":false}   (/psc-info devolvendo [])
```

✅ **Funciona**: a lista viva entra, a indisponibilidade cai na emergência sem
lançar, a lista vazia também, e em nenhum caminho o select fica vazio.

⚠️ **E a sonda quase produziu um 🔴 falso**: na primeira versão eu escrevi a rota
do token como `/oauth/client-token` e o adapter chama `/oauth/client_token`
(underscore). O resultado foi `aoVivo:false` no caminho vivo — com cara de "a
lista viva nunca funciona". **A fixture concordava com a minha crença, não com o
código.** Só olhar o adapter separou as duas coisas.

### E5 — a frase que o médico REALMENTE lê num 212/218 (sonda do gate)

```
S2-BIRDID:  Seu certificado Bird ID (Soluti) está sem saldo para novas assinaturas. …
S2-VIDAAS:  Seu certificado VIDaaS (Valid) está sem saldo para novas assinaturas. …
S2-SERPROID:Seu certificado seu provedor de certificado está sem saldo para novas
            assinaturas. A recarga é feita na sua conta do seu provedor de certificado …
S2-null:    (idem)
```

→ A6.

### E6 — a linha "Conectado até", renderizada (sonda do gate, jsdom)

```
S3 mesmo dia (14:37 local):      "CertificadoBird ID (Soluti)Conectado até14:37FranquiaDo seu provedor"
S3 dia seguinte (08:00 local):   "CertificadoBird ID (Soluti)Conectado até08:00FranquiaDo seu provedor"
S3 daqui a 3 dias (09:15 local): "CertificadoBird ID (Soluti)Conectado até09:15FranquiaDo seu provedor"
```

→ A12.

### E7 — a campanha de sabotagem

Duas frentes, as duas na worktree, **sempre uma mutação por vez**, arquivo
restaurado ao fim de cada uma.

**(a) `discriminacao.py`** (a ferramenta da skill), comando focado nas suítes de
assinatura. ⚠️ Precisou de `--testTimeout=40000`: com o padrão de 5 s a
**linha de base já estava vermelha** e o script recusa auditar (ver A7).

| arquivo | mortas | sobreviventes | não auditadas |
|---|---|---|---|
| `api/assinatura/callback/route.ts` | 3 | 0 | 0 |
| `lib/signature.ts` | 8 | 2 | 0 |
| `lib/actions/signature.ts` | 2 | 8 | **34** (teto `--max 12`) |
| `components/scribe/signature-panel.tsx` | 0 | 10 | 2 (teto) |

**(b) 15 sabotagens escritas à mão**, dirigidas ao que eu suspeitava que a suíte
não visse — deliberadamente **outras** que as 37 do coder:

| # | sabotagem | veredito |
|---|---|---|
| M1 | `lifetimeSec: duracao` → constante `43200` no submit do painel | 🔴 **sobreviveu** |
| M2 | 12 h deixa de ser a pré-selecionada (vira 1 h) | ✅ morta |
| M3 | o painel para de renderizar o aviso de modo teste | ✅ morta |
| M4 | `getSignatureState().modoTeste` → `false` fixo | 🔴 **sobreviveu** |
| M5 | `adapterEmUso()` → `"certillion"` fixo | 🔴 **sobreviveu** |
| M6 | `/encontros` para de renderizar a mensagem de erro do callback | 🔴 **sobreviveu** |
| M7 | `/encontros` ignora o `motivo` e mostra sempre o mesmo texto | 🔴 **sobreviveu** |
| M8 | `listarPscsDisponiveis` nunca consulta o `/psc-info` | 🔴 **sobreviveu** |
| M9 | lista viva **vazia** passa direto (select sem opção nenhuma) | 🔴 **sobreviveu** |
| M10 | 212/218 volta a ser "Falha ao assinar. Fale com o suporte da Zyma." | 🔴 **sobreviveu** |
| M11 | 212/218 perde o provedor do médico | 🔴 **sobreviveu** |
| M12 | a guarda anti-CSRF `usuario_diferente` é **removida** | 🔴 **sobreviveu** |
| M13 | `deleteMany` das sessões PENDENTES anteriores | ✅ morta |
| M14 | a marca de teste passa a aparecer em documento NÃO assinado | ✅ morta |
| M15 | dois dos sete motivos passam a ter o **mesmo** texto | 🔴 **sobreviveu** |

**5 mortas, 10 sobreviventes.** ⚠️ E o padrão delas é um só, o mesmo que o
`AGENTS.md` chama de classe dominante desta base: **as travas estão todas no
CONSUMIDOR, e nenhuma no lado que DECIDE.** O painel é testado por prop; a lista
de documentos, por prop; a mensagem, pelo formatador. Quem calcula a prop
(`getSignatureState`, `adapterEmUso`, `listarPscsDisponiveis`,
`friendlySignatureError`) e quem **renderiza** o texto (`encontros/page.tsx`) não
têm um caso sequer — `grep` nos testes por esses quatro símbolos devolve **zero
arquivos**.

⚠️ **Uma nuance do M12 que a ferramenta automática esconde**: a mutação de
catálogo `!==`→`===` na linha 39 **morre** (o caminho feliz reprova), mas
**apagar a guarda inteira sobrevive**. A regressão realista — alguém simplifica o
callback num refactor — é justamente a que passa.

⚠️ **E um falso VERDE do meu lado, registrado para quem repetir a campanha**:
rodando o M4 contra a suíte cheia de `apps/web` o veredito saiu "MORTA" com 2
falhas. As duas eram o timeout do A7, não a minha sabotagem. **Sob suíte flaky,
"morta" não é prova.** Refiz tudo contra o conjunto focado das 5 suítes de
assinatura, onde a linha de base é estável.

---

## Os achados

### 🔴 A1 — compartilhar com o paciente serve o PDF do mock, e ninguém avisa

O caso alternativo está escrito na SPEC, palavra por palavra, na feature 2.2:

> *"E se o médico tentar compartilhar documento assinado por mock: **avisar
> antes, porque o share serve o assinado**."*

E o share serve mesmo o assinado:

```
apps/web/lib/actions/share.ts:238
  url: (await storage.getDownloadUrl(d.signedPdfKey ?? d.pdfKey, 600)).url,
```

`git diff dev...HEAD` **não toca `share.ts`**. Não há `Q*` em
`decisoes_pendentes_do_dono`, não há entrada em `gaps_conhecidos`, não há
comentário no código adiando isto. O caso alternativo **sumiu em silêncio**.

**Por que é 🔴 e não 🟡**: é a única superfície das quatro que **entrega o papel
para fora da clínica**. O `AvisoModoTeste` existe, segundo o próprio docblock
dele, porque *"a superfície que ficar para trás é a que entrega ao médico um
papel com aparência de válido"* — e a que ficou para trás é a que entrega ao
**paciente**. Que o PDF do mock leve a tarja "SEM VALIDADE" reduz o dano; não
apaga o defeito, porque o médico decide compartilhar **antes** de olhar o PDF.

⛔ **Não consertei** (não é o papel deste gate). Duas saídas possíveis, e a
escolha é do dono: implementar o aviso no `share-dialog.tsx`, ou registrar `Q*`
adiando com motivo.

### 🟡 A2 — a quarta superfície de download

A feature 2.2 conta **três** superfícies: painel, badge da lista e download. Mas
`getDocumentUrl` tem **dois** chamadores:

```
apps/web/components/documents/documents-list.tsx:119   ← avisa (toast, 10 s)
apps/web/components/scribe/documents-panel.tsx:93      ← NÃO avisa
```

O segundo mora no `review-client.tsx`, isto é: **na mesma tela do painel de
assinatura**, que é onde o médico está logo depois de assinar e o lugar mais
provável de ele baixar a receita. `git diff dev...HEAD` não toca esse arquivo.

Há ainda um terceiro servidor do PDF assinado, `lib/clinical-export.ts:235` — a
exportação/portabilidade. Esse **não** está na SPEC; fica registrado aqui para a
decisão do dono, não como cobrança.

⚠️ **A pergunta que fecha este achado é a mesma da B373**: *"quem MAIS produz
isto?"*, e ela é um `grep`. A lista de três da SPEC era **pista**, não
inventário.

### 🟡 A3 — em modo mock, o acervo antigo não avisa

O item 5 da 2.2 diz: *"Enquanto `SIGNATURE_ADAPTER=mock`, **TODA** superfície
avisa que é teste"*. O item 6 diz que documento assinado por mock continua
marcado depois da troca, **lendo a coluna**.

A implementação atende o item 6 inteiro e o item 5 **só para assinatura nova**:
badge e download olham `row.signatureAdapter === "mock"`, e a migration
`20260825120000_…` **não tem backfill** — nenhum `UPDATE`, conferido linha a
linha. Toda linha anterior fica `null`, e o próprio teste do sprint consagra
isso:

> `it("documento ANTERIOR à migration (adapter nulo) não ganha marca @spec:AC-2.2.3")`

O raciocínio escrito (`null` = "não sabemos", marcar por suposição inverteria o
erro) é bom **em tese** e **falso neste projeto**: o `AGENTS.md` registra a
assinatura ICP como **em mock**, e o `done` do sprint 1 é explícito em que o
passo que assina **nunca falou com a API real**. Ou seja: aqui, `null` não é
"não sabemos" — é "**foi o mock**", e dá para saber.

Consequência hoje, com `SIGNATURE_ADAPTER=mock`: o painel avisa; o acervo do
beta aparece com o badge **"Assinado ICP"** e **nenhuma** marca de teste, e baixa
sem aviso.

⛔ **Não é conserto de código, é decisão de DADO** (backfill `signatureAdapter =
'mock'` onde `signedPdfKey IS NOT NULL`), e por isso é do dono.

### 🟡 A4 — o `AC-2.2.2` está provado no objeto errado

O criterion: *"Os SETE motivos de falha do callback **aparecem para o
usuário**"*. O que a suíte prova é que a **tabela de tradução** cobre os
`fail("…")` do arquivo da rota, nos dois sentidos — o que é um teste bom e pega
motivo novo sem texto.

O que ela **não** prova é a metade que o criterion nomeia: que alguém
**renderiza** aquilo. Medido:

- **M6** — `{erroDeAssinatura && (…)}` desligado no `encontros/page.tsx`:
  **58 casos verdes**. O médico volta do PSC para uma lista que não diz nada,
  que é exatamente o sintoma que o comentário daquele arquivo descreve como
  motivo de existir.
- **M7** — a página ignora o `motivo` e mostra sempre o mesmo texto:
  **58 casos verdes**.

Nenhuma suíte do repositório renderiza `app/(app)/encontros/page.tsx`.

⚠️ Não é 🔴 porque **o produto está certo** — o código renderiza. É 🟡 porque a
prova não é do que se diz que é, e essa é a forma que o `AGENTS.md` registra
quatro vezes como "algo que PARECE prova e não é".

### 🟡 A5 — dois PSCs novos viram a mesma opção no select

Medido em E4, com a lista viva `["VIDAAS","SERPROID","PSC_NOVO_XPTO"]`:

```
rótulos no select: ["VIDaaS (Valid)", "seu provedor de certificado", "seu provedor de certificado"]
```

A feature 2.2 item 1 existe para que a lista **cresça sem alteração de código** —
e o `/psc-info` do fornecedor promete exatamente isso. Mas `pscLabel(code)` cai
em `"seu provedor de certificado"` para código desconhecido, o que é a frase
**certa numa mensagem de erro** e **errada num seletor**: duas opções idênticas,
nenhuma delas nomeando provedor nenhum, e o médico sem como escolher a dele.

O `pscLabel(code, fallbackFromApi?)` já tem o segundo parâmetro para isto, mas
não há o que passar: o `/psc-info` devolve **só códigos** (conferido no
`certillion-openapi.yaml:998-1006`, `items: PSCIdentifier`, exemplo
`["VIDAAS","SAFEID",…]`) e `listarPscs(): Promise<string[]>`.

⛔ **Não consertei.** O caminho óbvio (mostrar o código cru quando não há rótulo)
é decisão de copy, e a copy desta feature tem dono.

### 🟡 A6 — "Seu certificado seu provedor de certificado está sem saldo"

Medido em E5. O molde é `Seu certificado ${nome} está sem saldo…`, e no caminho
genérico `${nome}` vira a frase inteira `"seu provedor de certificado"`:

> *"**Seu certificado seu provedor de certificado** está sem saldo para novas
> assinaturas. A recarga é feita na sua conta do seu provedor de certificado — é
> ele quem controla esse saldo, não a Zyma."*

O caso alternativo da 2.3 pede *"usar 'seu provedor de certificado' em vez de
inventar nome"* — e a implementação obedece. O `AC-2.3.3` cobra
`toContain("seu provedor de certificado")`, e **passa sobre a frase quebrada**.

☠️ **É a mesma família do "título de teste que promete o que o corpo não
prova"**: a asserção é sobre a presença do pedaço, não sobre a frase. E o
caminho não é hipotético — ele é **o mesmo do A5**, ou seja, dispara em todo PSC
que a Certillion adicionar.

### 🟡 A7 — a suíte é flaky, e o CI roda essa suíte

Seis rodadas seguidas das três suítes do sprint, na worktree isolada:

```
rodada 1: 38 passed (38)
rodada 2: 38 passed (38)
rodada 3: 38 passed (38)
rodada 4: 38 passed (38)
rodada 5:  3 failed | 35 passed (38)
rodada 6:  2 failed | 36 passed (38)
```

**2 de 6 vermelhas.** Sempre `Error: Test timed out in 5000ms`, sempre nos
mesmos dois casos, os dois abrindo com `await import(…)` de um módulo pesado:

- `assinatura-start-auth-pkce.test.ts` › `🔴 o desafio enviado é o SHA-256 do
  verifier gravado @spec:AC-2.1.2`
- `assinatura-painel-conexao.test.tsx` › `com modoTeste, o painel avisa
  @spec:AC-2.2.1`

O tempo **isolado** do primeiro, 5 rodadas do arquivo sozinho: `2417 · 2363 ·
2275 · 2372 · 2365 ms`. Sob a suíte cheia ele vai a `3051` e estoura em `5009`.
`apps/web/vitest.config.ts` **não declara `testTimeout`** — o padrão é 5 s, e a
margem é de ~2×.

☠️ **E o timeout CONTAMINA o caso seguinte do mesmo arquivo.** Observado: com o
primeiro estourando, o seguinte (`sem modoTeste, o painel NÃO avisa`) reprova com

```
expected <strong class="font-semibold"></strong> to be null
```

— DOM da montagem anterior que não foi limpo. **Uma falha de infraestrutura vira
duas, e a segunda tem cara de defeito de produto.** Quem estiver de plantão vai
investigar o aviso de modo teste.

⚠️ **A metade que impede de culpar este sprint** — e ela é a lição da **B423**,
medir a base antes de culpar o trabalho. Suíte cheia de `apps/web` na worktree
da base `dev` (`01a93c3`), 3 rodadas:

```
base dev, rodada 1:  1 failed | 914 passed  → × @spec:AC-1.3.4 … 5017ms
base dev, rodada 2:  1 failed | 914 passed  → × @spec:AC-1.3.4 … 5014ms
base dev, rodada 3:  1 failed | 914 passed  → × @spec:AC-1.3.4 … 5119ms
```

**3 de 3 vermelhas na base**, mesmo mecanismo, num caso do **sprint 1**. Ou
seja: o mecanismo é a **B418**, é anterior a este sprint, e o sprint 2 **não o
criou** — ele acrescentou dois casos com o mesmo perfil, o que faz a moeda cair
com mais frequência.

⚠️ **Duas consequências práticas, e a segunda é a que dói**:
1. `.github/workflows/ci.yml:159` roda `pnpm --filter web test` em PR. Um PR
   vermelho em ~1/3 das vezes ensina o time a reapertar "re-run" — e é assim que
   uma falha de verdade passa despercebida.
2. **Sob esta suíte, campanha de mutação não conclui**: o `discriminacao.py`
   recusou rodar por linha de base vermelha, e o meu M4 produziu um "morta"
   falso. Quem rodar mutação aqui **precisa** subir o `testTimeout` primeiro.

⛔ **Não consertei** — `testTimeout` é configuração de suíte e a decisão (subir o
teto × pré-carregar o módulo × `vi.mock` mais raso) é de quem mantém o runner.

### 🟡 A8 — a fiação do `AC-2.3.2` não é discriminada

O criterion diz, com todas as letras, *"Teste do **FORMATADOR** de mensagem (não
do fluxo de assinatura, que só existe na 4.2)"* — então a suíte **cumpre o que
foi pedido**, e isto não reprova o criterion.

O que ele deixa de fora é o único consumidor de produção:

```
apps/web/lib/actions/signature.ts:113
  case "signature.no_credits":
    return mensagemSemCreditoNoPsc(provider);
```

- **M10** — trocar essa linha por `"Falha ao assinar. Fale com o suporte da
  Zyma."`: **58 casos verdes**, e também **verde na suíte cheia** de `apps/web`.
- **M11** — trocar `provider` por `null` (a mensagem perde o nome do provedor do
  médico): **58 casos verdes**.

Ou seja: a mensagem que existe para **evitar o chamado** pode voltar a **criar o
chamado** com a suíte inteira verde. Uma linha.

📌 **Proposta de atualização da SPEC**: o `AC-2.3.2` ganha uma segunda metade —
*"e um caso prova que `friendlySignatureError` entrega essa mensagem para
`signature.no_credits`, com o provedor da sessão"*. É teste de mesa, não precisa
do fluxo da 4.2.

### 🟡 A9 — `modoTeste` e `adapterEmUso` sem trava

Os dois decidem o que a tela mostra e o que a **coluna do banco** guarda, e
nenhum tem um caso:

- **M4** — `modoTeste: !signatureProviders.certillion` → `false`: **58 verdes**.
  Efeito real: as três superfícies de aviso desligam de uma vez, porque o
  `modoTeste` é a chave delas.
- **M5** — `adapterEmUso()` → `"certillion"` fixo: **58 verdes**. Efeito real: o
  mock passa a **carimbar "certillion" na linha** — e como a linha é durável e o
  `AC-2.3.3`/L3 dependem dela, isso é uma mentira que **não sai mais**.

⚠️ O M5 é o mais caro dos dez porque o defeito **não tem sintoma**: nada quebra,
nada loga, e a descoberta é o farmacêutico.

📌 **Proposta**: as travas de `AC-2.2.1` e `AC-2.2.3` migram do consumidor para
quem decide — `getSignatureState()` e `adapterEmUso()` —, mantendo as de
componente como adição. É a regra "a trava mora no PACOTE onde o comportamento
mora", aplicada a camada em vez de pacote.

### 🟡 A10 — `listarPscsDisponiveis` sem trava

Ela **funciona** (E4 exercitou os quatro caminhos) e **não é guardada**:

- **M8** — nunca consultar o `/psc-info`: **58 verdes**. A lista viva do
  `AC-2.2.4` vira decoração e o médico vê "Lista offline" para sempre.
- **M9** — deixar a lista vazia passar (`aoVivo: true`, zero opções): **58
  verdes**. É a tela que não deixa conectar o certificado, com o aviso desligado.
- `discriminacao.py` chegou nas mesmas duas linhas por outro caminho:
  `lib/signature.ts:89` (`aoVivo: false` → `true`) e `:94` (a guarda
  `providers.length > 0`), as **únicas duas sobreviventes** de 10 no arquivo.

O teste do `AC-2.2.4` exercita o fallback **por prop** (`aoVivo: false`), o que
prova a tela e não a decisão.

### 🟡 A11 — a guarda anti-CSRF pode ser apagada com a suíte verde

```
apps/web/app/api/assinatura/callback/route.ts:39
  if (session.userId !== auth.user.id) return fail("usuario_diferente");
```

- inverter o comparador (`!==`→`===`): **morta**, o caminho feliz reprova;
- **apagar a guarda** (`if (false)`): **58 casos verdes** (M12).

`usuario_diferente` é **um dos SETE motivos** que o `AC-2.2.2` conta, e é o único
dos sete sem nenhum caso que o produza. A guarda está **correta hoje**; o que não
existe é a rede.

🔐 **Reportado ao `security-auditor`** — o gate `verificar-seguranca:full` deste
sprint é quem decide a severidade real do vetor (o relatório dele já existe na
árvore, escrito pela sessão paralela; eu não o li para não contaminar este).

### 🟡 A12 — "Conectado até 08:00", e o plantão atravessa a meia-noite

Medido em E6: a linha renderiza `HH:mm` e **só**. Expiração hoje às 8h, amanhã às
8h e daqui a três dias às 9h15 produzem textos indistinguíveis.

A conta que importa: o modo se chama **"modo plantão"** no próprio código, a
duração padrão é **12 h** e o sprint 1 **removeu de propósito** o teto de 8 h.
Médico que conecta às 20h vê **"Conectado até 08:00"** — que se lê como um
horário **já passado**.

⚠️ **Não é o problema de fuso da B9**: `components/**` está deliberadamente fora
da regra do ESLint (`apps/web/eslint.config.js:31`, com o porquê escrito — no
cliente o fuso do navegador serve). O defeito é a **ausência da data**, não o
fuso.

🔵 **Uma coisa que eu NÃO verifiquei e não vou afirmar**: este é um componente
`"use client"`, e o Next renderiza client component no servidor também. Se o
primeiro HTML sair com o relógio da Vercel (UTC), há divergência de hidratação
naquele texto. **Não medi** — exigiria o dev server e a página autenticada, que
não renderiza neste ambiente. Fica para o gate de UI conferir no navegador.

### 🔵 A13 — os sete motivos podem ter o mesmo texto

**M15**: `state_ausente` recebe o texto **idêntico** ao de `verifier_ausente`.
Os quatro casos do `AC-2.2.2` seguem verdes (`4 passed | 17 skipped`).

Os testes cobrem *"todo motivo tem texto"*, *"todo texto tem motivo"*, *"nenhum
jargão"* e *"nada acima de 200 caracteres"* — e nenhum deles cobre *"cada motivo
tem o SEU texto"*. Com os sete iguais, o médico recebe uma mensagem e não a
**certa**, que é o que a feature promete.

### 🔵 A14 — `contexto="download"` é ramo morto

`AvisoModoTeste` declara quatro contextos. Três são usados. `"download"` **não é
usado em lugar nenhum** — o `grep` no `apps/web` inteiro devolve só a definição.
A superfície do download tem **copy própria**, escrita à mão no
`documents-list.tsx:135-139`.

⚠️ O docblock do componente diz que ele existe porque *"três cópias divergem"*.
Hoje já existem **duas** cópias do texto de download: a do ramo morto e a do
toast. É a divergência que ele foi criado para impedir, nascendo por dentro.

### 🔵 A15 — `?assinatura=conectada` é inerte no `returnTo` do painel

O painel manda `from: /encontros/${sessionId}/revisao`, o callback redireciona o
**sucesso** para `session.returnTo` com `?assinatura=conectada` — e
`revisao/page.tsx` **não declara `searchParams`**. A confirmação verde só existe
em `/encontros`, que é o destino de **erro** e o `returnTo` padrão.

Na prática o médico vê o painel já conectado, que é confirmação suficiente. Fica
registrado porque o banner de sucesso foi escrito e, no caminho mais comum,
**não aparece**.

### 🔵 A16 — o `AC-2.1.1` não faz o que o texto dele diz, e está certo assim

O item 1 da 2.1 pede que *"a mesma migration apaga sessões ATIVAS com credencial
no formato antigo (1.3 item 5)"*. A migration `20260825120000_…` **não faz isso**,
e o cabeçalho dela explica: o sprint 1 já fez.

**Conferido, não acreditado** —
`20260824160000_signature_credencial_formato_certillion/migration.sql`:

```sql
UPDATE "SignatureSession" SET "status"='EXPIRADA', "credential"=NULL, "state"=NULL, …
WHERE "status"='ATIVA' AND "credential" IS NOT NULL AND "credential" ? 'uuidCert';
```

✅ Desvio deliberado, documentado e correto. Registrado para o `evaluator` não
tratar como criterion não cumprido.

### 🔵 A17 — o processo (já detalhado no topo)

---

## O que passou

Vale dizer o que a suíte **realmente** guarda, porque é bastante:

| o quê | prova |
|---|---|
| o par PKCE é **um só** — desafio = `SHA-256(verifier)` recomputado com `node:crypto` | 38 casos verdes; e é o único caso do sprint que reprova a troca de par |
| o verifier é **persistido** e **apagado** junto com o `state` | M13/M14 mortas + 3 mutações mortas no `route.ts` |
| `expiresAt` vem do `expires_in` **concedido**, não das 12 h pedidas | fixture separa 43200 de 900, e 900 sai do OpenAPI do fornecedor |
| segundo callback com o mesmo `state` é recusado, **sem** chamar o provedor | quem recusa é a busca, não o dublê |
| PSC que devolve janela vencida grava **0**, nunca negativo | caso próprio |
| 12 h é a **pré-selecionada** | M2 morta |
| o painel avisa em modo teste, e **não** avisa fora dele | M3 morta, com contraprova |
| a marca de teste vem do **banco**, e a troca de adapter não a apaga | M14 morta |
| a lista de PSCs sobrevive a mock, queda e lista vazia | E4, quatro caminhos exercitados |
| `AC-2.3.4` vale **além** dos três arquivos que o teste olha | `grep -rnE "AD[-_]?R[BTA]\|PAdES\|CAdES"` em todo `.tsx` de `apps/web/{components,app}` e `packages/ui/src`: **zero** |
| a tag `@spec:` está no `it(`, nunca no `describe(` | `check-spec-tags` ✓ |

---

## O que NÃO foi possível exercitar, e por quê

| # | o que | por quê |
|---|---|---|
| N1 | **a conexão real de um certificado** pela UI, com sessão `ATIVA` e duração **concedida** | ⛔ Não existe sandbox: toda assinatura é ICP-Brasil real e cobrada, e **não há credencial neste ambiente**. Pela **D60** quem executa é um **médico** com e-CPF em nuvem. Cobrado na seção **A6** do `CHECKLIST-LANCAMENTO.md`, junto com o passo do sprint 1 — **os dois na mesma sessão** |
| N2 | **o QR do PSC em celular real** (gap **G4**) | jsdom não escaneia QR e não abre deep link. É passo humano do sprint |
| N3 | **`AC-2.1.1` — a migration aplicada e revertida** | 🔴 Eu **não medi** e **não repito o número de ninguém**. Não toquei nenhum dos dois bancos: o `AGENTS.md` trata toda operação de schema como arriscada e o dano de 06/08 é lastro suficiente. O que eu **fiz** foi estático: as 5 colunas do `.sql` batem com as 5 do `schema.prisma`, **todas anuláveis**, sem `DEFAULT`, sem constraint, sem índice — então o rollback é o `DROP COLUMN` simétrico. `npx prisma validate` ✓. A execução contra o banco de dev é do coder e está no relatório dele |
| N4 | **375px e acessibilidade** (`AC-2.2.5`, `AC-2.3.6`) | Não é deste gate — são o `conserta-design-ruim` e o `acessibilidade`, e o jsdom não decide geometria nem foco. Estavam rodando **em paralelo** durante este gate |
| N5 | **`AC-2.3.5` — copy revisada pela `copywriting-persuasivo`** | É processo, não runner. ⚠️ **E há uma pendência de produto por baixo**: o prompt do sprint manda deixar a copy da 2.3 por último porque *"se o Rodrigo confirmar que o custo do PSC é repassado para NÓS, a D58 é reescrita e a copy muda inteira"*. Não achei registro da resposta na SPEC nem no `AGENTS.md` — a copy foi escrita **sem** ela |
| N6 | **carga** | Fora do escopo deste gate e sem sentido aqui: o teto real é a franquia de **200 assinaturas/mês** num balde único, e o freio por plano é o **sprint 5**. Gerar carga contra a Certillion seria **gastar dinheiro real** |
| N7 | **34 + 2 mutações** dos arquivos `lib/actions/signature.ts` e `signature-panel.tsx` | Teto do `--max 12` do `discriminacao.py`. O próprio script avisa: **não foram auditadas**. Não afirmo nada sobre elas |
| N8 | **`lint` (7/7), `check-types` (8/8) e `build` (4/4)** | Não re-rodei — são do fechamento, e a régua deste repositório é que **número não medido agora não entra**. O que eu rodei do conjunto de travas está em E2/E3 |

---

## Para o `evaluator`

1. **Os 12 criteria executáveis passam**, e a cobertura foi conferida **por
   arquivo** (B424), não por tag — a lista está em E2.
2. **O bloqueio é A1**, e ele não é um criterion: é um **caso alternativo** da
   feature 2.2 que não foi implementado nem registrado. Pela régua do
   `AGENTS.md` (*"escopo fora da SPEC = perguntar antes"*, e caso alternativo é
   **dentro** da SPEC), isso volta para decisão do dono: implementar ou registrar
   `Q*` com motivo.
3. **A2 e A3 são a mesma família de A1**: a contagem de superfícies da 2.2 está
   errada, do mesmo jeito que a de motivos estava. O sprint corrigiu uma e
   herdou a outra.
4. **Não abri ID no `BUGS.md`** para nenhum destes. Pelo precedente já aplicado a
   oito achados, ID é para o defeito que **sobrevive ao sprint** — o que nascer e
   morrer aqui tem a evidência neste relatório. Se A1 for adiado em vez de
   implementado, aí sim vira ID ou `Q*`.

---
---

# RETESTE — 2ª rodada (25/08/2026)

> Rodado em **25/08/2026** · branch `feat/icp-s2-sessao-do-certificado` · modo
> **full** · agente `qa-tester`.
>
> 🔴 **Este veredito vale contra o COMMIT `7523b91`.** A 1ª rodada acima vale
> contra `32d05f7` e **não foi reescrita** — o que mudou está aqui.
>
> O teto da 1ª rodada continua de pé e continua no topo: **não existe sandbox na
> Certillion**, não há credencial neste ambiente, e **nenhuma chamada real foi
> feita**. O que segue foi exercitado contra o código, com `fetch` e banco
> injetados — mais o banco de **dev** de verdade, atrás de `RUN_DB_TESTS=1`,
> para o predicado do saneamento.

## Veredito da 2ª rodada

🔴 **REPROVOU DE NOVO** — mas por outro motivo, e o motivo é **novo**.

**O bloqueio da 1ª rodada caiu.** O A1 foi implementado nas duas pontas e é
hoje o pedaço **mais bem guardado** do sprint: cinco sabotagens contra a
decisão do share (`N1`–`N5`) morreram todas. A campanha inteira virou de lado —
de **4 mortas em 15** para **28 mortas em 40**.

O que reprova é um defeito que **este commit introduziu**, na superfície nova
que eu não tinha exercitado:

> ☠️ **`sanitizarSessoesDeAssinatura` apaga o `codeVerifier` de sessões
> `PENDENTE` EM VOO — de OUTROS médicos da mesma clínica.** O `updateMany` não
> tem filtro de `userId`, enquanto o comentário logo acima dele afirma que
> saneia *"as sessões ANTERIORES **deste médico**"*. Provado contra o Postgres
> de dev (**R-E4**).

Consequência exata: o Dr. A conclui o callback dele; o Dr. B, que clicou em
"conectar" há um minuto e **está na página do PSC neste instante**, perde o
verifier. O `state` dele **sobrevive** — então quando ele volta, o callback não
cai em `state_invalido` ("comece de novo"), cai em `verifier_ausente`, cuja
frase é:

> *"Não foi possível concluir a conexão deste lado. Tente novamente; se
> repetir, **fale com o suporte da Zyma**."*

O sprint 2 existe, na letra da 2.3, para **evitar o chamado de suporte**. Este
caminho **fabrica** um, com a nossa própria mão, no cenário que o produto chama
de **modo plantão** — dois médicos conectando o certificado na virada do turno,
que é o uso normal e não o caso de canto.

| # | achado (1ª rodada) | era | agora | estado |
|---|---|---|---|---|
| A1 | share serve o mock sem aviso | 🔴 | — | ✅ **FECHADO** (as duas pontas; `N1`–`N5` mortas) |
| A2 | 4ª superfície de download não avisa | 🟡 | — | ✅ **FECHADO** (`N8` morta; as duas páginas passam a coluna) |
| A3 | acervo `null` não avisa | 🟡 | 🔵 | 🔄 **MUDOU DE SEVERIDADE — e eu mudei de posição** (R-A3) |
| A4 | `AC-2.2.2` provado no objeto errado | 🟡 | 🔵 | 🔄 **quase fechado**; sobra a fiação da página (`M6`) |
| A5 | dois PSCs viram a mesma opção | 🟡 | 🔵 | 🔄 **fechado no select**; sobra o bloco conectado (R-A5) |
| A6 | frase agramatical no caminho genérico | 🟡 | 🟡 | ❌ **ABERTO — consertaram a metade que não dispara** (R-A6) |
| A7 | a suíte é flaky | 🟡 | 🟡 | ❌ **ABERTO**, e eu respondo se bloqueia o `done` (R-A7) |
| A8 | fiação do `AC-2.3.2` não discriminada | 🟡 | — | ✅ **FECHADO** (`M10`/`M11` mortas) |
| A9 | `modoTeste`/`adapterEmUso` sem trava | 🟡 | 🟡 | ❌ **METADE ABERTA**: `adapterEmUso` segue sem caso (`M5`) |
| A10 | `listarPscsDisponiveis` sem trava | 🟡 | — | ✅ **FECHADO** (`M8`/`M9`/`N17` mortas) |
| A11 | anti-CSRF apagável | 🟡 | — | ✅ **FECHADO** (`M12` morta) |
| A12 | hora sem data | 🟡 | — | ✅ **FECHADO** (`N19` morta) |
| A13 | os sete motivos podem ter o mesmo texto | 🔵 | 🔵 | ❌ aberto (`M15`), mantido 🔵 |
| A14 | `contexto="download"` é ramo morto | 🔵 | 🟡 | 🔺 **SUBIU** — o sprint criou a **terceira** cópia (R-A14) |
| A15 | `?assinatura=conectada` inerte na revisão | 🔵 | 🔵 | ❌ aberto, mantido 🔵 |
| A16 | desvio deliberado do `AC-2.1.1` | 🔵 | — | ✅ confirmado |
| A17 | colisão de árvore | 🔵 | — | ✅ **não se repetiu** (R-E1) |

### Achados NOVOS da 2ª rodada

| # | achado | sev | onde |
|---|---|---|---|
| **B1** | 🔴 **o saneamento apaga o verifier EM VOO de outro médico da mesma clínica** — sem filtro de `userId`, contra o que o próprio comentário afirma | 🔴 | `packages/db/src/sanitizar-sessoes-de-assinatura.ts` + `api/assinatura/callback/route.ts:119` |
| **B2** | as duas superfícies que **renderizam** o aviso do share não têm trava — o padrão da 1ª rodada, invertido | 🟡 | `share-dialog.tsx`, `share-access.tsx` |
| **B3** | a exportação clínica declara `signatureStatus: "ASSINADO"` para documento do mock, em manifesto **legível por máquina** | 🟡 | `lib/clinical-export.ts:235,257` |
| **B4** | sessão que expira no meio da lista: **um erro por documento** e o painel segue anunciando "Conectado até" | 🟡 | `signature-panel.tsx:141-148` |
| **B5** | a escolha de duração do médico pode ser ignorada pelo painel com a suíte verde | 🟡 | `signature-panel.tsx:120` (`M1`) |
| **B6** | `getSignatureState` pode passar a considerar conectada uma sessão **vencida**, sem trava | 🟡 | `lib/actions/signature.ts` (`N25`) |
| **B7** | o deadline de 4 s do `/psc-info` (conserto de segurança) não tem trava | 🔵 | `lib/signature.ts` (`N18`) |
| **B8** | o aviso ao médico conta o acervo do paciente **ignorando o escopo** do link | 🔵 | `lib/actions/share.ts:145-155` (`N23`) |
| **B9** | 📌 **erro meu na 1ª rodada**: a prosa dizia "5 mortas, 10 sobreviventes"; a própria tabela dela lista **4 e 11** | 🔵 | R-A0 |

---

## R-E1 — a árvore, desta vez

`git status --porcelain` **no início**: limpo, em `7523b91`.
`git status --porcelain` **no fim**: `M docs/gates/icp-certillion-2-verificar-seguranca-full.md` — do
`security-auditor`, que **isolou** (worktree própria, `wt-a6r1`, branch
`fix/icp-s2-a6r1`). **Nada meu.** A colisão da 1ª rodada não se repetiu, e a
regra do `AGENTS.md` funcionou dos dois lados.

Tudo o que segue foi medido em `git worktree` própria, `node_modules` por junção
(`mklink /J`), removida ao fim:

| worktree | commit | para quê |
|---|---|---|
| `.claude/worktrees/gate-features-s2-r2` | `7523b91` | tudo que segue |
| `.claude/worktrees/s2-base-32d05f7` | `32d05f7` | só o R-A0 (o `M13`/`M14`) |

⚠️ **O harness de sabotagem quase mentiu de novo, e por outro motivo.** As
primeiras rodadas do `M13` e do `M15` saíram **NÃO-APLICOU**: o repositório é
**CRLF** e as mutações multilinha vinham com `\n`, casando **0×**. Um
"não-aplicou" lido com pressa vira "sobreviveu". O harness passou a converter
`\n`→`\r\n` quando o arquivo é CRLF, e a contagem de ocorrências é **exigida
igual a 1** — nem 0 nem 2.

---

## R-A0 — corrigindo a MINHA 1ª rodada antes de cobrar a dele

Duas coisas erradas no relatório de cima, e as duas são minhas:

1. **A aritmética.** A prosa diz *"5 mortas, 10 sobreviventes"*. A tabela ao
   lado dela lista **4 mortas** (`M2`, `M3`, `M13`, `M14`) e **11
   sobreviventes**. A prosa está errada.
2. **O `M13` e o `M14` não estavam mortos.** Rodei os dois **contra o próprio
   `32d05f7`**, com a formulação que uso agora:

```
$ node mutar.mjs (worktree em 32d05f7)
M13  SOBREVIVEU  Tests 68 passed (68)  | some o deleteMany das sessões PENDENTES anteriores
M14  SOBREVIVEU  Tests 68 passed (68)  | a marca de teste aparece em documento NÃO assinado
```

☠️ **Isto importa para o coder**: os dois sobrevivem **hoje também**, e a
leitura óbvia ("o sprint regrediu duas travas") é **falsa**. Nenhuma trava foi
perdida — o registro da 1ª rodada é que estava errado. Fui conferir antes de
acusar, e é o mínimo que eu devia depois de ter cobrado o mesmo dele.

---

## R-E2 — a linha de base, e por que ela é confiável desta vez

As **9 suítes** de assinatura + a da purga, isoladas, `--testTimeout=40000`:

```
rodada 1..6:  Tests  87 passed (87)     ← 6 de 6 verdes
```

A suíte **cheia** do `apps/web`, no mesmo commit:

```
13 rodadas:  985 passed | 64 skipped (1049)   ← 12 verdes, 1 vermelha (ver R-A7)
```

**Toda mutação abaixo foi julgada contra base verde**, e **todo sobrevivente foi
reconferido contra a suíte CHEIA** (1049 casos) antes de ser chamado de
sobrevivente — sobreviver é a afirmação forte, então é ela que leva a
verificação forte.

---

## R-E3 — a campanha de sabotagem: **28 mortas de 40**

Uma mutação por vez, arquivo restaurado ao fim de cada uma.

### As 15 da 1ª rodada, refeitas

| # | sabotagem | 1ª rodada | agora |
|---|---|---|---|
| M1 | `lifetimeSec: duracao` → constante `43200` | 🔴 sobreviveu | 🔴 **sobrevive** → **B5** |
| M2 | 12 h deixa de ser pré-selecionada | ✅ morta | ✅ morta |
| M3 | o painel para de renderizar o aviso | ✅ morta | ✅ morta |
| M4 | `getSignatureState().modoTeste` → `false` | 🔴 sobreviveu | ✅ **MORTA** |
| M5 | `adapterEmUso()` → `"certillion"` fixo | 🔴 sobreviveu | 🔴 **sobrevive** → **A9 meio-aberto** |
| M6 | `/encontros` para de renderizar o aviso | 🔴 sobreviveu | 🔴 **sobrevive** → **A4 resíduo** |
| M7 | ignora o `motivo`, mostra sempre o mesmo | 🔴 sobreviveu | ✅ **MORTA** |
| M8 | `listarPscsDisponiveis` nunca consulta `/psc-info` | 🔴 sobreviveu | ✅ **MORTA** |
| M9 | lista viva vazia passa direto | 🔴 sobreviveu | ✅ **MORTA** |
| M10 | 212/218 volta ao suporte da Zyma | 🔴 sobreviveu | ✅ **MORTA** |
| M11 | 212/218 perde o provedor | 🔴 sobreviveu | ✅ **MORTA** |
| M12 | guarda anti-CSRF **apagada** | 🔴 sobreviveu | ✅ **MORTA** |
| M13 | some o `deleteMany` das PENDENTES | ✅ "morta" | 🔴 **sobrevive — e sobrevivia em `32d05f7`** (R-A0) |
| M14 | marca de teste em documento não assinado | ✅ "morta" | 🔴 **sobrevive — idem** (R-A0) |
| M15 | dois dos sete motivos com o mesmo texto | 🔴 sobreviveu | 🔴 **sobrevive** → A13, mantido 🔵 |

**9 mortas de 15**, contra 4 de 15. As **oito** que viraram (`M4`, `M7`, `M8`,
`M9`, `M10`, `M11`, `M12` + `M2`/`M3` que já estavam) são exatamente as que o
diagnóstico *"a trava mora em quem DECIDE"* previa.

### As 25 novas, dirigidas ao que MUDOU

| # | sabotagem | veredito |
|---|---|---|
| N1 | `createShareLink` nunca avisa (`n > 0` → `false`) | ✅ morta |
| N2 | `createShareLink` avisa **sempre** (falso positivo) | ✅ morta |
| N3 | `validateShareAccess` nunca marca — o **paciente** deixa de ver | ✅ morta |
| N4 | `semValidade` ignora `signedPdfKey` (marca não assinado) | ✅ morta |
| N5 | `semValidade` lê a **env** em vez da **coluna** | ✅ morta |
| N6 | o `share-dialog` para de renderizar o aviso ao **médico** | 🔴 **sobreviveu** → **B2** |
| N7 | `/p/[token]` para de renderizar a pílula ao **paciente** | 🔴 **sobreviveu** → **B2** |
| N8 | o `documents-panel` (4ª superfície) para de avisar | ✅ morta |
| N9 | `pscOptionLabel` regride para o genérico | 🔴 **sobreviveu** (mas `N20` mata pela tela) |
| N10 | `mensagemSemCreditoNoPsc` perde a frase genérica | ✅ morta |
| N11 | `AvisoRetornoDoPsc` **ecoa o `?motivo=` cru** | ✅ morta |
| N12 | mostra **sucesso** para qualquer `?assinatura=` | ✅ morta |
| N13 | o saneador perde o `status != ATIVA` (**apaga sessão viva**) | ✅ morta |
| N14 | o callback para de chamar o saneamento | ✅ morta |
| N15 | o cron diário para de chamar o saneamento | ✅ morta |
| N16 | o caminho de **erro** para de apagar o verifier | ✅ morta |
| N17 | some o filtro `PscProviderSchema` da lista viva | ✅ morta |
| N18 | some o **deadline de 4 s** do `/psc-info` | 🔴 **sobreviveu** → **B7** |
| N19 | a expiração volta a só `HH:mm` (regressão do A12) | ✅ morta |
| N20 | o select volta a `pscLabel` (regressão do A5) | ✅ morta |
| N21 | `grantedSec` do lifetime **pedido**, não do concedido | ✅ morta |
| N22 | o verifier **não** é anulado no sucesso (uso único morre) | ✅ morta |
| N23 | o aviso conta o acervo **ignorando o escopo** do link | 🔴 **sobreviveu** → **B8** |
| N24 | o saneador perde o "ainda tem o que apagar" | ✅ morta |
| N25 | `getSignatureState` aceita sessão **vencida** como conectada | 🔴 **sobreviveu** → **B6** |

**19 mortas de 25.**

### Placar

| | mutações | mortas | sobreviventes |
|---|---|---|---|
| as 15 refeitas | 15 | **9** | 6 |
| as 25 novas | 25 | **19** | 6 |
| **total** | **40** | **28** | **12** |

⚠️ **E o padrão dos 12 sobreviventes NÃO é mais o da 1ª rodada.** Ele agora é
outro, e é o **espelho** do anterior: `N6` e `N7` são as duas superfícies que
**renderizam** o aviso do share, enquanto as cinco que **decidem** (`N1`–`N5`)
estão todas guardadas. A trava mudou de lado, e não ficou dos dois. É o achado
**B2**.

---

## Os achados novos, com a evidência

### 🔴 B1 — o saneamento derruba a conexão do médico do lado

O helper roda em três lugares (callback, caminho de erro, cron diário) e o
`updateMany` casa **por tenant**, não por usuário:

```ts
// packages/db/src/sanitizar-sessoes-de-assinatura.ts
where: {
  OR: [{ status: { not: "ATIVA" } }, { expiresAt: { lt: agora } }],
  AND: [{ OR: [{ credential: { not: Prisma.DbNull } }, { codeVerifier: { not: null } }] }],
}
```

`status: { not: "ATIVA" }` casa **toda** sessão `PENDENTE` — inclusive a que
nasceu há um minuto e cujo médico está **na página do PSC agora**. E o
comentário na chamada do callback afirma o contrário:

```ts
// apps/web/app/api/assinatura/callback/route.ts:110
/* Saneia as sessões ANTERIORES deste médico no mesmo passo […] */
await sanitizarSessoesDeAssinatura(tx);   // ← sem userId
```

**R-E4 — provado contra o Postgres de dev**, tenant descartável, duas sessões,
dois usuários:

```
[SONDA] linhas saneadas = 1
[SONDA] Dr.B EM VOO  -> codeVerifier=null  state="st-195251"
[SONDA] Dr.A ATIVA   -> codeVerifier="vrf-a53641"
→ AssertionError: o verifier em voo do Dr. B DEVERIA sobreviver
```

☠️ **O `state` sobrevive e o verifier não** — e é isso que escolhe a frase
errada. Com o `state` nulo o médico leria *"Esta conexão não é mais válida.
Comece de novo"*, que é acionável. Como ele sobrevive, o callback chega em
`verifier_ausente`: *"…se repetir, **fale com o suporte da Zyma**."* A feature
2.3 inteira existe para **não** produzir esse chamado.

⚠️ **Por que a suíte não viu, e a fixture explica**: o caso do banco semeia a
`PENDENTE` com `expiraEmMin = -30` e a chama `PENDENTE_ABANDONADA`. **O nome é
a crença, e a fixture concorda com ela.** O predicado não distingue abandonada
de em voo — nenhum caso semeia uma `PENDENTE` com `expiresAt` no **futuro**.

⛔ **Não consertei.** O conserto aparente é uma linha (`userId` no `where` da
chamada do callback), mas **o cron não pode levar a mesma linha** — lá o
saneamento é global de propósito. São dois predicados diferentes para o mesmo
helper, e isso é decisão de quem desenhou o helper.

### 🟡 B2 — a trava trocou de lado, e não ficou dos dois

`N6` (o `share-dialog` para de renderizar o aviso ao médico) e `N7` (a página
`/p/[token]` para de renderizar a pílula ao paciente) **sobrevivem à suíte cheia
de 1049 casos**. As cinco mutações contra a **decisão** morreram todas.

O `AC-2.2.1` novo (`assinatura-share-sem-validade.test.ts`, 5 casos) prova a
**action** nas duas pontas. Nenhum caso **monta** o diálogo nem a página do
paciente. É o mesmo defeito da 1ª rodada com os papéis trocados — e a página do
paciente é a que a própria SPEC chama de *"a pessoa com menos condição de saber
que aquele PDF é de teste"*.

📌 **Proposta**: os dois componentes ganham um caso de render, como o
`aviso-retorno-do-psc.tsx` ganhou. O molde já existe no
`assinatura-travas-de-decisao.test.tsx`.

### 🟡 B3 — a quinta superfície, e ela **afirma** em vez de omitir

O coder me pediu para reavaliar `lib/clinical-export.ts:235`. **Reavaliei, e ela
deveria entrar** — por um motivo que eu não tinha visto na 1ª rodada:

```ts
// lib/clinical-export.ts:257
signatureStatus: d.signatureStatus,     // "ASSINADO"
signedAt: d.signedAt?.toISOString() ?? null,
```

As outras superfícies **omitiam** um aviso. Esta **afirma**, num manifesto
`registro.json` **legível por máquina**, que o documento está assinado — sem
nada que diga que foi o mock. E o consumidor previsto não é uma pessoa: o
próprio arquivo registra que o Épico 27 leva esse caminho para o **FHIR**, *"onde
um consumidor automático tentaria resolvê-lo de verdade"*.

O item 5 da 2.2 diz **"TODA superfície"**. A lista de três era pista, não
inventário — foi a lição do A2. `d.signatureAdapter` já está no objeto, três
linhas acima.

⛔ **Decisão do dono, e ela é de contrato**: acrescentar campo a um manifesto de
portabilidade não é o mesmo que acrescentar um toast.

### 🟡 B4 — a sessão expira no meio da lista

Caso alternativo da 2.2, palavra por palavra: *"mensagem única com caminho de
reconectar, **não um erro por documento**"*. Montei o painel com 3 documentos
assináveis e a action devolvendo o erro de sessão expirada:

```
[b4] toasts de erro emitidos: 3
[b4] router.refresh() chamado: 0x
[b4] o painel ainda diz "Conectado até"? true
[b4] ainda oferece "Conectar certificado"? true
```

⚠️ **A metade que é discutível**: o médico clica documento a documento, então
"3 cliques → 3 toasts" pode ser lido como uma mensagem por **ação**, não por
documento. A SPEC parece supor um lote, e lote não existe.

☠️ **A metade que não é discutível**: `onSignDocument` só chama
`router.refresh()` **no sucesso** (`signature-panel.tsx:145`). Depois da falha o
painel continua anunciando **"Conectado até HH:mm"** para uma sessão morta. O
caminho de reconectar está na tela — e ao lado dele o painel afirma que não é
preciso.

### 🟡 B5 — a escolha de duração pode ser ignorada, com a suíte verde

`M1` sobrevive à suíte cheia. O painel manda `lifetimeSec: duracao`; trocar por
`43200` fixo deixa 1049 casos verdes.

A action **é** guardada (`"o que o médico escolhe é o que vai ao PSC e o que
fica gravado @spec:AC-2.1.3"`) — mas ela guarda o que **recebe**. Quem escolhe é
a tela, e a tela não tem caso. O `M2` prova que 12 h é a **pré-selecionada**;
nada prova que **a outra escolha viaja**.

A SPEC nomeia isto: *"a escolha FICA porque quem atende meio período não deve
carregar uma sessão de 12 h à toa"*. Com o `M1` vivo, quem escolhe 1 h leva 12 h
— e uma credencial de assinatura viva 12× mais tempo do que a pessoa pediu.

### 🟡 B6 — `getSignatureState` pode aceitar sessão vencida

`N25` (remover `expiresAt: { gt: new Date() }` do `findFirst`) sobrevive à suíte
cheia. O código está **certo hoje**; a rede é que não existe. Vizinho direto do
B4: os dois terminam no painel afirmando conexão que não há.

### 🔵 B7 — o deadline de 4 s não tem trava

`N18` sobrevive. O deadline entrou neste commit para fechar um achado do gate de
segurança (a Certillion **lenta** pendurando o render). Removê-lo deixa tudo
verde. 🔐 **Reportado ao `security-auditor`**: conserto de segurança sem trava
volta no próximo refactor.

### 🔵 B8 — o aviso ao médico ignora o escopo do link

`N23` sobrevive. O aviso conta com `scope === "PRONTUARIO" && entryId`; o que o
paciente **vê** é filtrado por `link.entryId` **em qualquer escopo**, com
`take: 20`. As duas consultas divergem.

⚠️ **A divergência só produz aviso a MAIS, nunca a menos** — conferi os dois
sentidos. Por isso é 🔵 e não 🟡: o modo de falha é o médico ser avisado sobre
documento que o paciente não vai receber. Chato, não perigoso.

---

## Os achados da 1ª rodada, um a um

### ✅ A1 — FECHADO, e virou o pedaço mais guardado do sprint

`createShareLink` devolve `temDocumentoSemValidade`; `validateShareAccess` marca
`semValidade` por documento. `N1`–`N5` (nunca avisar, avisar sempre, o paciente
não ver, marcar não assinado, ler a env em vez da coluna) **morreram todas**.

Sobra o **B2** — e é resíduo de teste, não de produto.

### ✅ A2 — FECHADO, com a quinta superfície virando B3

`N8` morta. E conferi o que a 1ª rodada mandou conferir — *"quem MAIS produz
isto?"* é um `grep`:

```
$ grep -rn "signedPdfKey" apps/web --include=*.ts{,x} | grep -v test
documentos/page.tsx:138        signatureAdapter: … ?? null      ← passa ✅
pacientes/[id]/page.tsx:309    signatureAdapter: … ?? null      ← passa ✅
lib/actions/documents.ts:152   getDownloadUrl(signedPdfKey ?? pdfKey)
lib/clinical-export.ts:235     signedPdfKey ?? pdfKey           ← B3
```

### 🔄 A3 — MUDEI DE POSIÇÃO, e a medição é que me virou

O coder manteve `null` = *"não sabemos"* e pediu que eu discordasse se
discordasse. **Discordo menos do que discordava**, e por um dado que eu não
tinha na 1ª rodada. Contagem **somente leitura** no banco de **dev**:

```
Document        : total 303 · assinados 0 · assinados sem marca 0 · marcados mock 0
ProntuarioEntry : total 303 · assinados 0 · assinados sem marca 0
SignatureSession: total 0
```

**Zero linhas assinadas.** O backfill que eu cobrei seria, em dev, um `UPDATE`
que casa **nada**.

O meu argumento lógico continua de pé (neste projeto nada além do mock jamais
assinou, então `null` não é ignorância, é um valor que ninguém escreveu). O que
muda é o **peso**: não é um defeito a consertar, é **uma pergunta a responder
com uma consulta**, e a consulta é a de cima apontada para **produção** — que eu
**não medi e não vou medir** (⛔ o `AGENTS.md` trata operação de schema/prod como
arriscada, a migração de prod é manual neste projeto, e o dano de 06/08 é lastro
suficiente).

📌 **Recomendação, e ela é mais barata do que a discussão**: rodar a contagem
acima em produção antes do go-live. **Se der 0**, o A3 morre sem backfill e o
raciocínio do `null` fica registrado como correto. **Se der > 0**, aí é backfill,
porque cada uma daquelas linhas é um documento com badge "Assinado ICP" e
**nenhuma** marca de teste — hoje inclusive na página do **paciente**. Baixado
de 🟡 para 🔵 até o número existir.

### 🔄 A4 — quase fechado; sobra a fiação

`AvisoRetornoDoPsc` existe, os testes o **renderizam**, e `M7`, `N11` e `N12`
morrem — inclusive a trava de segurança contra ecoar o `?motivo=` cru.

Sobra o `M6`: apagar `{(assinatura || motivo) && <AvisoRetornoDoPsc …/>}` da
página deixa 1049 casos verdes. **Baixado para 🔵**: é uma linha em Server
Component que nenhuma suíte monta, o custo de montar é alto, e a decisão saiu
de lá — que era o achado.

### 🔄 A5 — fechado no select; sobra o bloco conectado

```
[E4'] pscOptionLabel: ["VIDaaS (Valid)","SERPROID","PSC_NOVO_XPTO"]   ← distingue ✅
[E4'] pscLabel      : ["VIDaaS (Valid)","seu provedor de certificado","seu provedor de certificado"]
```

`N20` morta. **Mas o bloco CONECTADO não mudou** —
`signature-panel.tsx:193` segue `pscLabel(provider ?? "")`, então o médico
conectado num PSC novo lê `Certificado · seu provedor de certificado`. Não é
agramatical e não impede escolher; é o rótulo apagado no lugar onde ele já
escolheu. 🔵.

⚠️ `N9` (`pscOptionLabel` regride para o genérico) **sobrevive** ao `contracts`
inteiro: a função não tem caso próprio. Quem a mata é `N20`, **pela tela**.
Trava emprestada é trava.

### ❌ A6 — ABERTO. Consertaram a metade que não dispara

Esta é a que eu peço para olhar com mais atenção, porque ela **parece** fechada.

```
[E5'] provider="VIDAAS"        => Seu certificado VIDaaS (Valid) está sem saldo…       ✅
[E5'] provider="SERPROID"      => Seu certificado seu provedor de certificado está…    ❌
[E5'] provider="PSC_NOVO_XPTO" => Seu certificado seu provedor de certificado está…    ❌
[E5'] provider=null            => Seu certificado digital está sem saldo…              ✅
[E5'] provider=""              => Seu certificado digital está sem saldo…              ✅
```

A frase nova cobre `provider` **nulo ou vazio**. Mas o desvio para ela é:

```ts
const nome = provider && provider.trim().length > 0 ? pscLabel(provider) : null;
```

Com um PSC **desconhecido**, `provider` não é vazio — e `pscLabel` devolve a
frase `"seu provedor de certificado"`, que **não é `null`**. O código cai no ramo
nomeado e remonta a frase quebrada.

☠️ **E o ramo consertado é praticamente inalcançável em produção**:
`friendlySignatureError(error, session?.provider)` e `session.provider` vem de
`parsed.data.pscName`, que é **obrigatório** no `StartSignatureAuthSchema`. O
caminho vivo é o de cima; o consertado é o que quase não roda.

⚠️ É **o mesmo caminho do A5** — todo PSC que a Certillion adicionar. E o `N10`
(remover a frase genérica) **morre**, o que dá a impressão de cobertura: a trava
existe, mas só para o ramo que não dispara.

📌 O conserto é o desvio olhar `PSC_LABELS`, não o resultado do `pscLabel`.

### ❌ A7 — ABERTO. E respondo: **não bloqueia o `done`** — mas bloqueia uma frase

Foi a pergunta direta do coder, e ela merece a resposta separada da medição.

**A medição, 13 rodadas da suíte cheia em `7523b91`**: 12 verdes, **1 vermelha**
(2 falhas, as duas `Test timed out in 5000ms`):

```
× assinatura-start-auth-pkce.test.ts › …SHA-256 do verifier gravado @spec:AC-2.1.2   5043ms
× assinatura-escolha-do-adapter.test.ts › …NODE_ENV=production… @spec:AC-1.3.4        5398ms
```

O mesmo arquivo, **sozinho**, 4 rodadas: `5049 · 1615 · 1649 · 1593 ms`. A
primeira estoura; as seguintes têm **3× de folga**.

⚠️ **Duas hipóteses minhas que a medição DERRUBOU**, e registro para quem
repetir não perder o tempo que eu perdi:
- *"é cache frio do vite"* — **falso**: 3 rodadas apagando `node_modules/.vite`
  antes de cada uma deram **0 falhas**.
- *"é runner pequeno"* — **falso**: 3 rodadas com `--maxWorkers=2` (proxy de
  runner de 2 vCPU) deram **0 falhas**.

O que sobra, e não afirmo mais do que medi: o caso custa ~1,6 s com folga de
3×, e **alguma** contenção da máquina o leva a 5 s. Na 1ª rodada havia **três
gates** rodando em paralelo e a taxa foi 2/6; agora há **um** e a taxa foi 1/13.
`apps/web/vitest.config.ts` **continua sem `testTimeout`**.

**A resposta: não bloqueia o `done`, e a razão é a direção da falha.**

1. **O mecanismo é anterior ao sprint** — a 1ª rodada mediu a base `dev` 3/3
   vermelha (B418), e a segunda falha de hoje é um caso do **sprint 1**.
2. **Para a SUÍTE, o flake é fail-CLOSED**: timeout é **vermelho**. Ele nunca
   diz "passou" sobre código quebrado. Não existe caminho pelo qual ele deixe
   um defeito de feature atravessar o gate.
3. **Para a CAMPANHA DE MUTAÇÃO, é fail-OPEN** — e é aqui que o
   `security-auditor` tem razão pela metade. O harness lê "suíte vermelha =
   mutação morta": um timeout pontua como **morta** uma mutação que ninguém
   pegou. Foi exatamente o falso "MORTA" do `M4` na 1ª rodada.

☠️ **Então a instabilidade não derruba a trava do PKCE — derruba a capacidade de
MEDIR a trava.** A distinção é a que importa para o veredito. Com
`--testTimeout=40000` a base ficou **6/6 verde** e o `AC-2.1.2` foi medido: `M9`,
`N21` e `N22` **morrem todas**. A amarração PKCE **está guardada**, e isso é
resultado, não suposição.

⛔ **Não consertei** — `testTimeout` é configuração de runner e a escolha (subir
o teto × pré-carregar o módulo × `vi.mock` mais raso) é de quem mantém o runner.
📌 **Mas fica a régua**: enquanto não houver `testTimeout` declarado, **toda
campanha de mutação neste repositório precisa subi-lo na linha de comando**, e o
relatório precisa dizer que subiu. Sem isso, "morta" não é prova.

### ✅ A8 · A10 · A11 · A12 — FECHADOS

- **A8**: `M10` (voltar ao suporte da Zyma) e `M11` (perder o provedor) morrem,
  pela **action**, em `assinatura-mensagem-sem-saldo.test.ts`.
- **A10**: `M8`, `M9` e `N17` morrem. `assinatura-travas-de-servidor.test.ts`
  cobre os quatro caminhos, o valor torto do fornecedor e a lista vazia.
- **A11**: `M12` — **apagar** a guarda anti-CSRF — agora **morre**. Era a nuance
  que a ferramenta automática escondia (inverter morria, apagar sobrevivia).
- **A12**: `N19` morre. O painel mostra `d/MM 'às' HH:mm` fora do dia.
  ⚠️ **O 🔵 que eu deixei aberto na 1ª rodada continua aberto e continua meu**:
  não medi divergência de hidratação do `"use client"` renderizado no servidor.
  Exige dev server e página autenticada. **Não afirmo nada sobre ele.**

### ❌ A9 — METADE ABERTA, e é a metade cara

O arquivo novo abre nomeando o achado:

```ts
// apps/web/test/assinatura-travas-de-servidor.test.ts:11
 *   A9   `adapterEmUso` sem trava: o mock carimbava "certillion" na coluna
 *        DURÁVEL, sem sintoma nenhum.
```

E o bloco inteiro testa **`modoTeste`** (3 casos, `@spec:AC-2.2.1`). **Nenhum
caso chama `adapterEmUso`.** `grep` por `adapterEmUso` em `apps/web/test/`:
zero. `M4` morreu; **`M5` sobrevive à suíte cheia**.

☠️ É a família *"o docblock promete o que o corpo não prova"* — a mesma que o
`AGENTS.md` registra, e desta vez o docblock **cita o achado pelo nome**.

Reafirmo o que a 1ª rodada disse: **o `M5` é o mais caro dos sobreviventes**,
porque o defeito **não tem sintoma**. Nada quebra, nada loga; o mock carimba
`"certillion"` numa coluna **durável**, e quem descobre é o farmacêutico.

📌 Um caso de mesa resolve: `adapterEmUso()` é `"mock"` sem
`signatureProviders.certillion`, e `"certillion"` com ele. O molde já está no
mesmo arquivo, três blocos acima.

### 🔺 A14 — SUBIU de 🔵 para 🟡

`AvisoModoTeste contexto="download"` continua sem uso. E o sprint, ao consertar
o A2, escreveu a copy do download **à mão pela terceira vez**:

```
1. aviso-modo-teste.tsx:50-59   ramo MORTO ("Assinado em modo de teste: sem validade jurídica…")
2. documents-list.tsx:136-141   toast (texto A)
3. documents-panel.tsx:107-113  toast (texto A, idêntico — conferido)
```

O docblock do componente diz que ele existe porque *"três cópias divergem"*.
Agora são **três cópias**, uma delas morta. A divergência que ele foi criado
para impedir nasceu por dentro dele, e o conserto do A2 a alimentou.

### 🔵 A13 · A15 — abertos, mantidos 🔵

`M15` sobrevive (sete motivos podem carregar o mesmo texto).
`revisao/page.tsx` continua sem declarar `searchParams` — `?assinatura=conectada`
segue inerte no `returnTo` do painel. **Não mudei de ideia sobre nenhum dos
dois**, e os dois seguem sendo decisão barata de adiar.

---

## R-E5 — os `caso_positivo` e `casos_alternativos`, reexercitados

| feature | item | como ficou |
|---|---|---|
| 2.1 | callback sem verifier → `verifier_ausente` antes da API | ✅ `M9`/`N21`/`N22` mortas · ⚠️ **e o B1 fabrica este estado** |
| 2.1 | PSC concede menos → grava o concedido | ✅ `N21` morta |
| 2.1 | dois callbacks, mesmo `state` → 2º recusado | ✅ `AC-2.1.5`, 3 casos |
| 2.1 | migration falha → aditiva, rollback | ⛔ manual (N3 da 1ª rodada, inalterado) |
| 2.2 | sem CRM → bloqueio + atalho `/ajustes/perfil` | ✅ caso próprio no start-auth |
| 2.2 | `/psc-info` fora do ar → emergência, sem travar | ✅ `M8` morta + `N17`/`N18` |
| 2.2 | QR em celular real (G4) | ⛔ passo humano |
| 2.2 | sessão expira no meio da lista | ❌ **B4** |
| 2.2 | compartilhar assinado por mock → avisar antes | ✅ **A1 fechado** (resíduo B2) |
| 2.3 | provedor não identificável → frase genérica | ❌ **A6, no caminho vivo** |
| 2.3 | certificado do CFM: copy sem prometer número | ✅ `grep` por número de franquia na copy: zero |
| 2.3 | D58 reescrita se o custo for repassado | ✅ o código registra *"confirmada pelo dono em 25/08/2026"* — a pendência N5 da 1ª rodada **fechou** |
| 2.3 | texto que assusta → reescrever, não remover | ⛔ é julgamento de copy, não runner |

---

## R-E6 — as travas estáticas

```
$ node scripts/check-spec-tags.mjs
✓ check-spec-tags: toda tag @spec: está no título de um caso de teste

$ python .claude/spec_audit.py … --estrutura
  [ERRO] criteria sem tag: 3.1, 3.2, 3.3, 4.1, 4.2, 4.3, 5.1, 5.2
  [ERRO] frontend sem page_structure: 3.2, 4.3, 5.2
      → as duas listas conhecidas e deliberadas de meta.auditoria; o sprint 2 segue FORA das duas

$ cd packages/db && npx prisma validate
The schema at prisma\schema.prisma is valid 🚀
```

Cobertura **por ARQUIVO** (a B424 proíbe conferir por tag), com os arquivos
novos do commit:

```
assinatura-callback-pkce.test.ts       2.1.2×2 2.1.3×3 2.1.4×4 2.1.5×3
assinatura-start-auth-pkce.test.ts     2.1.2×5 2.1.3×3
assinatura-painel-conexao.test.tsx     2.2.1×5 2.2.2×4 2.2.3×3 2.2.4×9 2.3.1×2 2.3.4×1
assinatura-travas-de-decisao.test.tsx  2.2.1×2 2.2.2×4        ← NOVO
assinatura-travas-de-servidor.test.ts  2.2.1×3 2.2.4×5        ← NOVO
assinatura-share-sem-validade.test.ts  2.2.1×5               ← NOVO
assinatura-mensagem-sem-saldo.test.ts  2.3.2×2               ← NOVO
signature-copy-icp.test.ts             2.3.1×3 2.3.2×3 2.3.3×4 2.3.4×5
```

Os **12 criteria executáveis** seguem com caso taggeado, agora em **8** arquivos.

---

## R-E7 — o que continua sem ser possível exercitar

Os itens **N1** (conexão real), **N2** (QR em celular), **N3** (migration
aplicada/revertida), **N4** (375px e acessibilidade), **N6** (carga) e **N7**
(mutações não auditadas) da 1ª rodada seguem **inalterados** — mesmas razões,
sem novidade. **N5 fechou** (a D58 foi confirmada pelo dono em 25/08).

Acrescento um:

| # | o que | por quê |
|---|---|---|
| N9 | **a contagem do acervo em PRODUÇÃO** (o dado que decide o A3) | ⛔ Não toquei prod. A migração de prod é manual neste projeto e o `AGENTS.md` trata operação de schema como arriscada. A consulta é somente-leitura e está escrita em R-A3 — quem tem a credencial roda em um minuto |

---

## Para o `evaluator` — 2ª rodada

1. **O bloqueio da 1ª rodada (A1) caiu**, e caiu bem: cinco sabotagens contra a
   decisão do share morreram.
2. **O bloqueio agora é o B1**, e ele é **novo, deste commit, e provado contra o
   Postgres** — não é interpretação de SPEC. Um médico derruba a conexão do
   outro, e a frase que o segundo lê manda **abrir chamado**.
3. **A6 e A9 estão abertos e os dois PARECEM fechados** — cada um tem uma trava
   verde apontada para a metade que não dispara. Se o gate for lido pela lista
   de arquivos novos, os dois passam.
4. **A7 não bloqueia o `done`** (fail-closed para a suíte), **mas bloqueia a
   frase "a suíte é verde no CI"**, e obriga toda campanha de mutação a subir o
   `testTimeout` — senão "morta" não é prova.
5. **Não abri ID no `BUGS.md`.** Mesmo precedente da 1ª rodada: ID é para o
   defeito que **sobrevive ao sprint**. Se o **B1** for adiado em vez de
   corrigido, aí sim vira ID — ele é o único da lista que eu **não** deixaria
   sair do sprint sem uma das duas coisas.
