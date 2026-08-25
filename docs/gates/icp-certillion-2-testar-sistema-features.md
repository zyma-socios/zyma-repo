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
