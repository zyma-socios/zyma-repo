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

---
---

# RETESTE — 3ª rodada (25/08/2026)

> Rodado em **25/08/2026** · branch `feat/icp-s2-sessao-do-certificado` · modo
> **full** · agente `qa-tester`.
>
> 🔴 **Este veredito vale contra o COMMIT `e54f16d`.** A 1ª rodada vale contra
> `32d05f7` e a 2ª contra `7523b91`; **nenhuma das duas foi reescrita**.
>
> O teto das duas rodadas anteriores continua de pé e continua no topo: **não
> existe sandbox na Certillion**, não há credencial neste ambiente, e **nenhuma
> chamada real foi feita**. O que segue foi exercitado contra o código, com
> `fetch` e banco injetados — mais o Postgres de **dev** de verdade, atrás de
> `RUN_DB_TESTS=1`, para o predicado do saneamento e para a carga.
>
> ⚠️ **Leia a seção `R3-A0` antes de usar qualquer número desta rodada.** O meu
> harness mediu errado em seis mutações, eu quase reportei um achado falso com
> uma sonda que parecia decisiva, e a correção mudou quatro vereditos.

## Veredito da 3ª rodada

🔴 **REPROVOU** — e é justo dizer o que mudou antes de cobrar: **o bloqueador
da 2ª rodada caiu, e caiu bem.** Nove achados abertos fecharam, a campanha de
sabotagem subiu de **28/40** para **48/63**, e a suíte cheia ficou **12 de 12
verdes**. Este não é mais o mesmo sprint de duas rodadas atrás.

O que reprova são **duas coisas**, e nenhuma delas sozinha seria 🔴:

> ☠️ **1. O conserto do B4 guarda o ramo que NÃO dispara.** O caso alternativo
> da 2.2 — *"a sessão expira com o médico no meio de uma lista"* — produz a
> frase `"Conecte seu certificado digital antes de assinar."`, e o desvio novo
> procura por `sess[ãa]o do certificado expirou|conecte o certificado`. **Não
> casa.** Medido: `refresh=0×`, `3 documentos → 3 toasts`, painel ainda dizendo
> "Conectado até". **Número idêntico ao da 2ª rodada.** É o padrão do A6 outra
> vez: uma trava verde apontada para a metade que quase não roda.
>
> ☠️ **2. A trava do 🔴 B1 não está na malha.** O caso que prova o predicado
> vive em `packages/db` — e o job de testes do `ci.yml` se chama, na letra,
> *"Testes (admin, web, core, contracts)"*. `@repo/db` está **fora**. Pior: a
> outra metade do conserto, o **alcance**, não tem trava em lugar nenhum. A
> sabotagem `P1` (o callback deixa de passar `{ userId }`) sobrevive a **999
> casos verdes**, porque o espião que existe registra o **1º** argumento e
> ignora o 3º.

**Nenhuma das duas é dano de dado** — e é por isso que registro a régua que usei:
a 1ª rodada reprovou por um caso alternativo **não implementado** (A1) e a 2ª
por uma **regressão 🔴 provada contra o banco** (B1). Esta reprova porque um
caso alternativo da SPEC **continua não funcionando no caminho vivo** e porque a
rede de regressão do pior bug do sprint **não existe onde precisaria existir**.
Fechar as duas é, respectivamente, uma decisão de contrato de action e duas
linhas de espião.

| # | achado (rodadas 1 e 2) | era | agora | estado |
|---|---|---|---|---|
| A1 · A2 · A8 · A10 · A11 · A12 · A16 · A17 | — | — | — | ✅ fechados desde a 2ª rodada |
| A3 | contagem do acervo em produção | 🔵 | 🔵 | 🔄 **decisão do dono ACEITA, com ressalva de REGISTRO** (R3-A3) |
| A4 | `/encontros` sem caso de render | 🔵 | 🔵 | ❌ aberto (`M6`), mantido 🔵 |
| A5 | dois PSCs viram a mesma opção | 🔵 | — | ✅ **FECHADO** — `N9`, `N20` e `P14` mortas; o bloco conectado usa `pscOptionLabel` |
| A6 | frase agramatical no caminho genérico | 🟡 | — | ✅ **FECHADO, medido em 12 entradas** (R3-E5); `P8` e `P9` mortas |
| A7 | a suíte é flaky | 🟡 | — | ✅ **FECHADO** — **12 de 12 verdes** com `testTimeout: 30_000` (R3-E2) |
| A9 | `adapterEmUso` sem trava | 🟡 | — | ✅ **FECHADO** — `M5` morta |
| A13 | os sete motivos podem ter o mesmo texto | 🔵 | 🔵 | ❌ aberto (`M15` e `M7`), mantido 🔵 |
| A14 | copy de download em três cópias | 🟡 | 🔵 | 🔻 **BAIXADO** — constante única, e ela **tem** trava (`P10` e `P22` mortas). Sobra o ramo `contexto="download"`, que segue **morto** |
| A15 | `?assinatura=conectada` inerte na revisão | 🔵 | 🔵 | ❌ aberto, mantido 🔵 |
| **B1** | saneamento varre o colega | 🔴 | — | ✅ **PREDICADO FECHADO** (R3-E4, 6/6 na minha sonda; `P2` e `P3` mortas) · ❌ **ALCANCE SEM TRAVA** → **C2** |
| B2 | as duas telas do share sem trava | 🟡 | — | ✅ **FECHADO** — `N6` e `N7` mortas |
| B3 | o manifesto afirma "ASSINADO" do mock | 🟡 | 🟡 | 🔄 **METADE FEITA e SEM TRAVA**: `documents` funciona (R3-E10), `notes` não (**C4**), o contrato não declara o campo e `P12`/`P13` sobrevivem (**C3**) |
| B4 | sessão expira no meio da lista | 🟡 | 🟡 | ❌ **ABERTO — o conserto guarda o ramo errado** (**C1**) |
| B5 | a escolha de duração pode ser ignorada | 🟡 | — | ✅ **FECHADO** — `M1` morta |
| B6 | `getSignatureState` aceita sessão vencida | 🟡 | — | ✅ **FECHADO** — `N25` morta |
| B7 | o deadline de 4 s sem trava | 🔵 | 🔵 | 🔄 **coberto, mas por HANG de 30 s** e não por asserção (**C9**) |
| B8 | o aviso ignora o escopo do link | 🔵 | 🔵 | ❌ aberto (`N23`), mantido 🔵 |
| B9 | erro meu de aritmética | 🔵 | — | ✅ corrigido na 2ª rodada |

### Achados NOVOS da 3ª rodada

| # | achado | sev | onde |
|---|---|---|---|
| **C1** | **o conserto do B4 procura a frase errada** — o caminho literal do caso alternativo devolve `"Conecte seu certificado digital antes de assinar."`, que o desvio não casa. E essa frase é a MESMA de "você nunca conectou" | 🟡 | `signature-panel.tsx:158` + `lib/actions/signature.ts:371,498` |
| **C2** | **a trava do B1 não está na malha**: o caso do predicado não roda no CI (`@repo/db` fora do job) e o **alcance** não tem trava nenhuma — `P1` sobrevive a 999 casos | 🟡 | `.github/workflows/ci.yml:128` · `assinatura-callback-pkce.test.ts:121` |
| **C3** | o manifesto de portabilidade grava `signatureAdapter`, mas `ExportedDocumentSchema` **não declara o campo**, `schemaVersion` continua `/1`, e **nenhuma trava existe**: `P12` (o campo some) e `P13` (o campo afirma `"certillion"` sempre) sobrevivem | 🟡 | `packages/contracts/src/clinical-export.ts:91` · `lib/clinical-export.ts:275` |
| **C4** | a **outra metade do B3**: `notes` afirma `icpSignedAt` de prontuário assinado pelo mock, sem adapter — `ProntuarioEntry.signatureAdapter` é **gravado e nunca lido** | 🟡 | `lib/clinical-export.ts:216-231` · `signature.ts:599` |
| **C5** | `pscLabel` ficou **sem chamador de produção**, e com ela a frase *"seu provedor de certificado"* — que o `AC-2.3.3` nomeia na letra — **não alcança mais nenhuma tela**. É a SPEC que precisa mudar, não o código | 🔵 | `packages/contracts/src/signature.ts:67` · SPEC 2.3 |
| **C6** | o predicado do saneador virou lista **FECHADA** (`status = 'EXPIRADA'`); `EXPIRADA` com janela **futura** — estado alcançável — não tem caso, e `P6` sobrevive | 🔵 | `sanitizar-sessoes-de-assinatura.ts:87` |
| **C7** | `tratarFalhaDeAssinatura` pode **parar de emitir o toast** e a suíte fica verde (`P19`) — os casos novos só olham o `refresh` | 🔵 | `signature-panel.tsx:150` |
| **C8** | o cron pode virar **escopado** (`P7`) e a varredura global morrer sem sintoma | 🔵 | `purge-assistant/route.ts:143` |
| **C9** | o caso do deadline mata `N18` por **timeout de 30 s**, não por asserção — 60 s de CI, e um vermelho da mesma forma que o A7 tinha | 🔵 | `assinatura-travas-de-servidor.test.ts:190` |

---

## R3-A0 — o erro que eu quase reportei, e como ele passou pela minha própria régua

**Antes de cobrar qualquer coisa dele, o que eu errei.**

Eu ia entregar um achado a mais — que o caso do `AC-2.2.4` estava *"provado no
objeto errado"*, porque `pscOptionLabel` podia devolver uma **constante** e os 27
casos do painel continuavam verdes. Cheguei a rodar a sonda decisiva duas vezes e
a suíte cheia uma vez. Todas verdes. Era mentira.

**A causa**: as minhas worktrees ligam `node_modules` por **junção** para a
árvore principal. Dentro dela, o link de workspace do pnpm
(`node_modules/@repo/contracts`) aponta para o pacote da **árvore principal** —
não para o da worktree:

```
$ node -e "console.log(require.resolve('@repo/contracts/package.json'))"   # de dentro da worktree
C:\Users\fabio\dev\medicine\packages\contracts\package.json      ← a árvore PRINCIPAL
```

Ou seja: **toda mutação em `packages/**` medida contra o `apps/web` rodou contra
o código NÃO mutado.** O `apps/web` nunca viu a minha sabotagem, e "verde" queria
dizer "não apliquei", não "não pegaram".

**O conserto, e a validação dele**: aliás de `@repo/contracts` e `@repo/db` para
a worktree no `vitest.config.ts`, e — o passo que importa — **rodar a linha de
base sob o aliás antes de confiar nele**:

```
sem aliás:  Test Files 97 passed | 8 skipped   Tests 999 passed | 64 skipped
com aliás:  Test Files 97 passed | 8 skipped   Tests 999 passed | 64 skipped   ← idêntico
```

**O que a correção mudou** — quatro vereditos, e os quatro contra mim:

| # | eu havia medido | de verdade |
|---|---|---|
| `N9` | 🔴 sobreviveu | ✅ **MORTA** |
| `N20` | 🔴 sobreviveu | ✅ **MORTA** — e isso **confirma** o registro da 2ª rodada, que eu estava prestes a contradizer |
| `P22` | 🔴 sobreviveu | ✅ **MORTA** |
| `C11` (a sonda da constante) | 🔴 "achado" | ✅ **MORTA — o achado NÃO EXISTE** |

☠️ **A classe é a que o `AGENTS.md` já registra como a minha dominante**:
*"asserção sobre o objeto errado"* e *"meça em mais de uma configuração"*. Eu
medi numa configuração só, e a configuração mentiu. A sonda da constante era
decisiva — sobre o meu harness, não sobre a entrega.

**E teve uma segunda**, de outra natureza: na rodada de reverificação o `P12`
saiu **MORTA**, e refeito **sozinho, com a máquina livre**, ele **sobrevive**. O
vermelho veio de **contenção** — eu tinha três `vitest` na mesma máquina. Anotado
em R3-E2, porque muda uma frase sobre o A7.

📌 **Duas travas que o meu harness ganha a partir daqui**: (1) provar que a
mutação alcança o alvo — a linha de base sob a mesma configuração, e um
"canário" que DEVE morrer; (2) **nunca medir mutação com outra suíte rodando na
mesma máquina**, e guardar o nome do caso que falhou, não só o código de saída.

---

## R3-E1 — a árvore

`git status --porcelain` **no início**: limpo, em `e54f16d`.
`git status --porcelain` **no fim**: `M docs/gates/icp-certillion-2-verificar-seguranca-full.md` — do
`security-auditor`, escrevendo o relatório dele. **Nada meu.** Pelo terceiro gate
seguido a regra do `AGENTS.md` funcionou dos dois lados.

Duas `git worktree`, removidas ao fim:

| worktree | commit | para quê |
|---|---|---|
| `.claude/worktrees/gate-feat-s2-r3` | `e54f16d` | linha de base e campanha de mutação |
| `.claude/worktrees/gate-feat-s2-r3-db` | `e54f16d` | sondas de banco e de painel, e as remedições do R3-A0 |

⚠️ **A segunda worktree é lição desta rodada.** Eu ia rodar a sonda de carga
enquanto a campanha aplicava a `P6` — que muda exatamente o arquivo que a sonda
importa. A medição sairia sobre código mutado e eu teria reportado o número
errado com toda a confiança. **Sonda e campanha não dividem árvore**, pelo mesmo
motivo que dois gates não dividem árvore.

⚠️ **E as minhas sondas saíram da árvore ANTES da campanha.** A `R3-E4e` afirma o
comportamento de hoje do predicado; deixá-la no lugar faria a `P3` morrer **pela
minha sonda** em vez de pela entrega — um falso "MORTA" com a minha própria
assinatura.

⚠️ **Nota de ferramenta, para quem repetir**: `mklink /J` **não funciona** pelo
git-bash — o MSYS converte `/J` em caminho e o `cmd` responde *"Opção
inválida"*, com código de saída que parece sucesso em alguns encadeamentos. Use
`powershell New-Item -ItemType Junction`.

---

## R3-E2 — a linha de base, e a resposta sobre o `testTimeout`

A suíte **cheia** do `apps/web`, em `e54f16d`, **12 rodadas**:

```
R1..R12  exit=0   Test Files  97 passed | 8 skipped (105)
                       Tests  999 passed | 64 skipped (1063)
```

**12 de 12 verdes. Zero `Test timed out`.** Contra 12 de 13 na 2ª rodada, com
duas falhas por timeout. Relógio: ~117 s a frio, ~67 s quente.

### A pergunta do coder: isso muda o meu veredito sobre a campanha de mutação?

**Muda, e para melhor — mas não pelo motivo que parece.**

1. **A régua que escrevi na 2ª rodada caiu**, e é a melhor notícia técnica do
   commit. Eu tinha registrado: *"enquanto não houver `testTimeout` declarado,
   toda campanha de mutação precisa subi-lo na linha de comando, e o relatório
   precisa dizer que subiu"*. **Não subi nada nesta rodada e não precisei** — o
   teto agora é do repositório, não do meu comando, e **a próxima campanha
   herda a trava**.
2. **Mas "morta" continua não sendo prova por si**, e o teto de 30 s não elimina
   a categoria do falso vermelho — só a estreita. Por isso o harness desta
   rodada **classifica** o vermelho: `MORTA` (asserção) × `MORTA?-TIMEOUT`
   (vermelho só por `Test timed out`, sem nenhuma `AssertionError`).
3. ☠️ **E a classificação pagou por si na primeira aplicação.** A `N18` saiu
   **`MORTA?-TIMEOUT`**: o caso do deadline usa fake timers e `await` numa
   promessa que, sem o deadline, **nunca resolve** — o vermelho é um pendura de
   30 s, não uma asserção. É kill de verdade, e é o tipo mais frágil que existe
   (achado **C9**).
4. ☠️ **E apareceu um falso vermelho de OUTRA natureza, que o `testTimeout` não
   cobre**: sob **contenção** (três `vitest` na mesma máquina) a suíte foi a
   vermelho uma vez e pontuou a `P12` como MORTA. Refeita com a máquina livre,
   `P12` **sobrevive**. **12/12 verdes vale para a suíte com a máquina para
   ela**; não vale para "três gates ao mesmo tempo", que foi exatamente o cenário
   da 1ª rodada.

**Resumo honesto**: o `testTimeout` transformou a suíte de instável em estável e
tornou a campanha repetível sem cerimônia. Ele **não** substitui classificar o
vermelho, e **não** cobre contenção. As duas provas apareceram no mesmo dia.

---

## R3-E3 — a campanha de sabotagem: **48 mortas de 63**

Uma mutação por vez, arquivo restaurado ao fim de cada uma, **todo sobrevivente
reconferido contra a suíte CHEIA** (1 063 casos) — sobreviver é a afirmação
forte, então é ela que leva a verificação forte.

### As 15 da 1ª rodada, refeitas pela terceira vez

| # | sabotagem | 1ª | 2ª | agora |
|---|---|---|---|---|
| M1 | `lifetimeSec: duracao` → `43200` fixo | 🔴 | 🔴 | ✅ **MORTA** → B5 fechado |
| M2 | 12 h deixa de ser pré-selecionada | ✅ | ✅ | ✅ morta |
| M3 | o painel para de renderizar o aviso | ✅ | ✅ | ✅ morta |
| M4 | `getSignatureState().modoTeste` → `false` | 🔴 | ✅ | ✅ morta |
| M5 | `adapterEmUso()` → `"certillion"` fixo | 🔴 | 🔴 | ✅ **MORTA** → A9 fechado |
| M6 | `/encontros` para de renderizar o aviso | 🔴 | 🔴 | 🔴 sobrevive → A4, 🔵 |
| M7 | todos os motivos com a MESMA frase | ✅ | ✅ | 🔴 sobrevive → A13 (⚠️ ver nota) |
| M8 | `listarPscsDisponiveis` nunca consulta `/psc-info` | 🔴 | ✅ | ✅ morta |
| M9 | lista viva vazia passa direto | 🔴 | ✅ | ✅ morta |
| M10 | 212/218 volta ao suporte da Zyma | 🔴 | ✅ | ✅ morta |
| M11 | 212/218 perde o provedor | 🔴 | ✅ | ✅ morta |
| M12 | guarda anti-CSRF **apagada** | 🔴 | ✅ | ✅ morta |
| M13 | some o `deleteMany` das PENDENTES | "✅" | 🔴 | 🔴 sobrevive |
| M14 | marca de teste em documento não assinado | "✅" | 🔴 | 🔴 sobrevive |
| M15 | dois dos sete motivos com o mesmo texto | 🔴 | 🔴 | 🔴 sobrevive → A13, 🔵 |

**10 mortas de 15**, contra 9 e 4.

⚠️ **Nota sobre o `M7`, e ela é contra mim**: a minha formulação desta rodada
**não é a da 2ª**. Aqui eu colapso os sete textos num só **mantendo** a guarda de
motivo desconhecido; a da 2ª rodada derrubava a guarda junto, e é a guarda que
`N11`/`N12` matam. **Não houve regressão** — são mutações diferentes com o mesmo
número, e a minha desta rodada é só outra formulação do `M15`/A13. Registro
porque o contrário — deixar parecer regressão — é exatamente o erro que cobrei de
mim no `R-A0` da 2ª rodada.

### As 25 da 2ª rodada, refeitas

| # | sabotagem | 2ª | agora |
|---|---|---|---|
| N1 · N2 · N3 · N5 | as quatro contra a DECISÃO do share | ✅ | ✅ mortas |
| N4 | `semValidade` ignora `signedPdfKey` | ✅ | 🔴 **sobrevive** (⚠️ ver nota) |
| N6 · N7 | as duas TELAS do share (médico e paciente) | 🔴 | ✅ **MORTAS** → **B2 fechado** |
| N8 | o `documents-panel` para de avisar | ✅ | ✅ morta |
| N9 · N20 | `pscOptionLabel` regride / o select volta a `pscLabel` | 🔴 / ✅ | ✅ **MORTAS** → A5 fechado |
| N10 · N11 · N12 | frase genérica · eco do `?motivo=` · sucesso genérico | ✅ | ✅ mortas |
| N13 · N24 | saneador apaga sessão viva · perde o "tem o que apagar" | ✅ | ✅ mortas |
| N14 · N15 · N16 | callback · cron · caminho de erro chamam o saneamento | ✅ | ✅ mortas |
| N17 | some o filtro `PscProviderSchema` | ✅ | ✅ morta |
| N18 | some o deadline de 4 s | 🔴 | ⚠️ **MORTA?-TIMEOUT** → **C9** |
| N19 | expiração volta a só `HH:mm` | ✅ | ✅ morta |
| N21 · N22 | `grantedSec` do pedido · verifier não anulado | ✅ | ✅ mortas |
| N23 | o aviso ignora o escopo do link | 🔴 | 🔴 sobrevive → B8, 🔵 |
| N25 | `getSignatureState` aceita sessão vencida | 🔴 | ✅ **MORTA** → **B6 fechado** |

**23 mortas de 25** (22 por asserção + a `N18` por hang), contra 19.

⚠️ **Nota sobre o `N4`, e ela também é contra mim**: sobrevive hoje, medido
contra a suíte cheia. A 2ª rodada registrou "morta" e **eu não consigo reproduzir
aquele resultado**. A fixture explica: os três casos do
`assinatura-share-sem-validade.test.ts` semeiam `signedPdfKey: "assinado.pdf"` e
só variam o adapter — **nenhum semeia `signedPdfKey: null` com adapter `mock`**,
que é o que mataria. Como no `M13`/`M14`, **o registro anterior é que estava
errado**, não a entrega. O estado, aliás, é **inalcançável**: `signatureAdapter`
só é gravado no mesmo `update` que grava `signedPdfKey`, e o caminho de erro
grava `signatureStatus: "ERRO"` **sem** adapter — provado pelo caso novo do
sprint. Por isso 🔵 junto com o `M14`, não achado novo.

### As 23 novas, dirigidas ao que mudou em `e54f16d`

| # | sabotagem | veredito |
|---|---|---|
| P1 | o **callback** deixa de passar `{ userId }` ao saneamento | 🔴 **sobreviveu** → **C2** |
| P2 | o helper **ignora** o `userId` recebido | ✅ morta |
| P3 | **o próprio B1**: predicado volta a `status != 'ATIVA'` | ✅ **morta** |
| P4 | some o ramo `{ expiresAt: null }` | ✅ morta |
| P5 | some o ramo `expiresAt < agora` | ✅ morta |
| P6 | some o ramo `{ status: "EXPIRADA" }` | 🔴 **sobreviveu** → **C6** |
| P7 | o **cron** passa a rodar escopado | 🔴 **sobreviveu** → **C8** |
| P8 | **A6 regride**: volta a decidir por "veio string" | ✅ morta |
| P9 | `mensagemSemCreditoNoPsc` nunca nomeia o provedor | ✅ morta |
| P10 | o toast do `documents-list` volta a ter texto próprio | ✅ morta |
| P11 | o ramo `contexto="download"` volta a ter copy própria | 🔴 sobreviveu (**ramo morto**, A14) |
| P12 | **B3 regride**: o manifesto deixa de dizer o adapter | 🔴 **sobreviveu** → **C3** |
| P13 | o manifesto **afirma** `"certillion"` para todo assinado | 🔴 **sobreviveu** → **C3** |
| P14 | **A5 regride** no bloco conectado | ✅ morta |
| P15 | **B4 regride**: falha de sessão nunca recarrega | ✅ morta |
| P16 | o painel recarrega em TODA falha (contraprova do B4) | ✅ morta |
| P17 | `adapterEmUso` lê a **env crua** (o "equivalente") | 🔴 sobreviveu → **R3-P17: equivalente, concedido** |
| P18 | o log de produção mal configurada volta a "Error" | ✅ morta |
| P19 | `tratarFalhaDeAssinatura` para de emitir o toast | 🔴 **sobreviveu** → **C7** |
| P20 | o deadline de 4 s vira 4 ms | ✅ morta |
| P21 | o share avisa o paciente mas não o médico | ✅ morta |
| P22 | a constante perde o "não entregue ao paciente nem à farmácia" | ✅ morta |
| P23 | o callback saneia **antes** do update | ✅ morta |

**15 mortas de 23.**

### Placar

| | mutações | mortas | sobreviventes |
|---|---|---|---|
| as 15 refeitas | 15 | **10** | 5 |
| as 25 da 2ª rodada | 25 | **23** (22 + 1 por hang) | 2 |
| as 23 novas | 23 | **15** | 8 |
| **total** | **63** | **48** | **15** |

**76% contra 70% na 2ª rodada** — e nas **40 mutações repetidas**, **33 mortas
contra 28**. Nenhuma trava foi perdida entre `7523b91` e `e54f16d`.

**E o padrão dos 15 sobreviventes mudou de novo.** Ele não é mais "a trava mora
em quem decide" (1ª rodada) nem o espelho disso (2ª). Agora ele é **"a trava
mora no MECANISMO, não na FIAÇÃO"**: `P1` (o argumento que o callback passa),
`P7` (o argumento que o cron não passa), `P12`/`P13` (o campo que o manifesto
escreve), `P19` (o toast que a função emite). Em todos, a peça central está
guardada e **o parafuso que a prende, não**.

---

## R3-E4 — o B1, refeito com semeadura MINHA

⛔ Banco de **dev**, tenant descartável, apagado no fim. **Não reusei a fixture
da entrega** — a fixture da entrega é exatamente onde a cegueira anterior morava.

```
[R3-E4]  cenário EXATO do B1: Dr.A conclui, Dr.B no app do PSC
         saneadas=0 · Dr.B verifier="vrf-2eb9c7"                    ✅ SOBREVIVE
[R3-E4b] o CRON (sem userId) sobre quem está em voo                 ✅ SOBREVIVE
[R3-E4c] a PENDENTE ABANDONADA continua saneada — pelo relógio      ✅ SANEADA
[R3-E4d] escopo: a EXPIRADA do colega × saneamento do Dr.A          ✅ SOBREVIVE
[R3-E4e] status "REVOGADA" com janela ABERTA                        ⚠️ NÃO saneado
[R3-E4f] a PENDENTE em voo do PRÓPRIO médico                        ✅ SOBREVIVE
                                                        Tests  6 passed (6)
```

☠️ **O B1 está morto no predicado, e a prova é minha, não a dele.** As duas
metades que a 2ª rodada apontou foram para o lugar certo. `P3` — devolver o
`status != 'ATIVA'` — **morre**. `P2` — o helper ignorar o `userId` recebido —
**morre**.

### A fixture ainda tem cegueira? **Tem, e são duas.**

Foi a pergunta direta do coder, e a resposta é medida, não lida.

**1. `EXPIRADA` com janela no FUTURO não existe na fixture — e o estado é
alcançável.** A sabotagem `P6` (apagar o ramo `{ status: "EXPIRADA" }` inteiro)
**sobrevive**, porque toda linha `EXPIRADA` semeada tem `expiresAt` no passado:
o ramo do relógio a alcança de qualquer jeito, e o ramo do status **nunca é o que
decide**.

E o estado existe no produto: `signDocument` marca `status: "EXPIRADA"` quando o
PSC devolve 401 (`lib/actions/signature.ts:432-438`) **sem tocar em
`expiresAt`** — uma linha `EXPIRADA` com janela ainda aberta, guardando access
token e CPF. É exatamente a linha que o ramo do status existe para alcançar, e
nenhum caso a semeia. 📌 Uma linha na fixture (`semear(EXPIRADA_COM_JANELA,
"EXPIRADA", 60, true)`) fecha o `P6`.

**2. O predicado virou lista FECHADA, e ninguém testa o que está fora dela.**
`SignatureSession.status` é `String` livre no schema (não enum), documentado como
`PENDENTE | ATIVA | EXPIRADA`. O predicado antigo (`!= 'ATIVA'`) era aberto; o
novo nomeia um valor. Medido em `[R3-E4e]`: uma linha `'REVOGADA'` com janela
aberta **guarda token e CPF para sempre** — nem o cron nem o callback a alcançam.
Hoje ninguém escreve `'REVOGADA'`; a questão é que **o dia em que alguém
escrever, nada avisa**. É o **C6**, e é 🔵 porque o estado não existe ainda.

**O que a fixture ACERTOU, e é o que importa mais**: `PENDENTE_EM_VOO` e
`EM_VOO_DE_OUTRO` com `expiresAt` no futuro fecham o buraco que produziu o B1, e
o caso do escopo tem **contraprova** (*"sem `userId` ela É alcançada"*) — sem
ela, "não tocou" passaria num código que não toca em nada. É o padrão certo, e é
o que faz `P2` e `P3` morrerem.

---

## R3-E5 — a frase que o médico REALMENTE lê (o A6, refeito)

O desvio agora pergunta *"eu sei o NOME dele?"* (`Object.hasOwn(PSC_LABELS, …)`)
em vez de *"veio string?"*. Medido em **12 entradas**, incluindo as três chaves
de protótipo:

```
[R3-E5] "VIDAAS"        => Seu certificado VIDaaS (Valid) está sem saldo…        ✅ nomeia
[R3-E5] "BIRDID"        => Seu certificado Bird ID (Soluti) está sem saldo…      ✅ nomeia
[R3-E5] "SERPROID"      => Seu certificado digital está sem saldo…               ✅ genérica
[R3-E5] "PSC_NOVO_XPTO" => Seu certificado digital está sem saldo…               ✅ genérica
[R3-E5] "vidaas"        => Seu certificado digital está sem saldo…               ✅ genérica
[R3-E5] " VIDAAS "      => Seu certificado digital está sem saldo…               ✅ genérica
[R3-E5] "__proto__" · "toString" · "constructor" => Seu certificado digital…     ✅ genérica
[R3-E5] "" · null · undefined                    => Seu certificado digital…     ✅ genérica
```

☠️ **O A6 está FECHADO, e desta vez no caminho que dispara.** Zero ocorrências de
*"Seu certificado seu provedor de certificado"*. `P8` (devolver o desvio antigo)
**morre**; `P9` (nunca nomear) **morre** — as duas direções travadas.

### ⚠️ E isto abre uma pergunta de CONTRATO, não de código (**C5**)

```
[R3-E4'] pscOptionLabel: ["VIDaaS (Valid)","SERPROID","PSC_NOVO_XPTO",…]
[R3-E4'] pscLabel      : ["VIDaaS (Valid)","seu provedor de certificado", …]
```

`grep` por `pscLabel` fora de teste e de comentário: **uma linha, a própria
definição**. Os dois últimos chamadores de produção saíram **neste commit** — o
bloco conectado do painel (virou `pscOptionLabel`, o resto do A5) e a
`mensagemSemCreditoNoPsc` (virou `Object.hasOwn`).

Consequência: a frase *"seu provedor de certificado"* **não alcança mais nenhuma
tela** — e o `AC-2.3.3` a nomeia na letra:

> *"código sem rótulo de provedor conhecido cai em **'seu provedor de
> certificado'**"*

O produto hoje faz algo **melhor** do que o criterion pede (uma frase inteira e
gramatical em vez de um encaixe genérico), e o caso novo assere justamente o
contrário do texto do criterion (`not.toMatch(/certificado seu provedor/i)`).
📌 **Não é defeito de código — é a SPEC que ficou para trás.** Proponho reescrever
o `AC-2.3.3` e o caso alternativo da 2.3 para descreverem a frase genérica, e
rebaixar `pscLabel` a interno (ou removê-la): hoje é função **exportada,
documentada e testada** que nenhum caminho de usuário alcança.

---

## R3-[b4] — o B4, e por que eu NÃO considero fechado

Montei o painel e disparei **cada frase que as duas actions de assinatura
realmente devolvem**, uma por vez:

```
[b4] refresh=0× | toast=1× | "Conecte seu certificado digital antes de assinar."
[b4] refresh=1× | toast=1× | "A sessão do certificado expirou. Conecte o certificado novamente."
[b4] refresh=1× | toast=1× | "A sessão do certificado expirou — conecte novamente."
[b4] refresh=0× | toast=1× | "O serviço de assinatura recusou este documento. Gere o documento novamente."
```

E o cenário da SPEC, com três documentos:

```
[b4b] documentos=3 · toasts=3 · refresh=0×
[b4b] o painel ainda diz "Conectado até"?  true
[b4b] ainda oferece reconectar?            true
```

☠️ **É o mesmo número da 2ª rodada. O caminho vivo não mudou.**

A razão está a três arquivos de distância:

```ts
// lib/actions/signature.ts:358  — a busca da sessão
where: { userId: ctx.userId, status: "ATIVA", expiresAt: { gt: new Date() } }
// :371 — e quando ela volta NULA porque a janela fechou:
return { ok: false, error: "Conecte seu certificado digital antes de assinar." };
```

```ts
// signature-panel.tsx:158  — o desvio novo
if (/sess[ãa]o do certificado expirou|conecte o certificado/i.test(erro)) {
```

A frase da linha 371 **não casa** com nenhuma das duas alternativas. A que casa
(`friendlySignatureError` → `signature.auth_expired`, linha 117) é o caminho em
que **o PSC** devolve 401 com a nossa janela ainda aberta — mais raro e, no modo
mock, **inexistente**. O caso novo do sprint usa exatamente essa frase.

⚠️ **E há uma segunda metade, que é de produto e não de fiação**: a frase da
linha 371 é a MESMA para *"você nunca conectou"* e para *"a sua sessão acabou de
morrer"*. O médico que estava assinando há 30 segundos lê "Conecte seu
certificado digital antes de assinar" — que descreve o outro caso. A SPEC pede
*"mensagem única **com caminho de reconectar**"*; recarregar é metade do pedido, a
mensagem é a outra.

⛔ **Não consertei.** Casar por string é o que quebrou; a saída provavelmente é a
action devolver um **código** junto do texto
(`{ ok:false, code:"sessao_morta", error }`), e isso é decisão de contrato de
action, não conserto de regex. 📌 E o caso que prova o conserto tem de usar **a
frase que o produto devolve no cenário da SPEC**, não a que deixa o teste verde.

---

## R3-E10 — o manifesto de portabilidade, executado

O conserto do B3 escreve o campo através de um **cast**
(`d as { signatureAdapter?: string | null }`). Cast é afirmação sem prova: se o
`select` não trouxesse a coluna, o campo sairia `null` para todo documento e o
conserto seria **inerte**, com o compilador calado. Medi:

```
[R3-E10] documento doc_mock  : signatureStatus="ASSINADO" · signatureAdapter="mock"
[R3-E10] documento doc_legado: signatureStatus="ASSINADO" · signatureAdapter=null
[R3-E10] NOTA ent_1: icpSignedAt="2026-08-01T09:05:00.000Z" · signatureAdapter=undefined
         chaves=["resourceType","id","signedAt","icpSignedAt","practitionerId",
                 "practitionerName","contentHash","content","addenda"]
```

✅ **A metade dos documentos funciona de verdade** — o `findMany` sem `select`
traz a coluna, o cast não esconde nada, e `null` do acervo antigo continua
`null`.

❌ **Mas ela não tem trava nenhuma** (**C3**). `P12` (o campo some) e `P13` (o
campo vira `"certillion"` fixo para todo documento assinado) **sobrevivem** à
suíte cheia. O segundo é o pior dos dois: transformaria o aviso em **afirmação
falsa** sobre o acervo inteiro do beta, num arquivo que o paciente leva embora.

❌ **A metade das NOTAS não foi feita** (**C4**). O mesmo `registro.json`, vinte
linhas acima, afirma `icpSignedAt` de um prontuário — e `signProntuario` grava
`signatureAdapter: adapterEmUso()` em `ProntuarioEntry` (`signature.ts:599`),
coluna que **existe no schema e não é lida por ninguém**. O argumento do B3 vale
aqui palavra por palavra: afirmação legível por máquina, mesmo arquivo, mesmo
consumidor do Épico 27.

❌ **E o contrato não acompanhou** (**C3**). `ExportedDocumentSchema`
(`packages/contracts/src/clinical-export.ts:91`) **não declara**
`signatureAdapter`, e `CLINICAL_EXPORT_SCHEMA_VERSION` continua
`"zyma-clinical-export/1"`. Hoje não quebra porque **`ClinicalExportSchema` nunca
é usado para `parse`** — só como fonte de tipo (`grep` no repositório inteiro:
duas ocorrências, a definição e o `z.infer`). Mas o campo entrou justamente para
um **consumidor automático**, e o primeiro que validar o pacote contra o schema
publicado **descarta o campo** (`z.object` remove chave não declarada no
`parse`). Um aviso que só existe fora do contrato não é aviso — é sorte.

---

## R3-E9 — CARGA, e o veredito de arquitetura em 3 faixas

⚠️ **A volumetria é da SPEC, não inventada.** ~87 consultas/médico/mês e 2
assinaturas por consulta (Q2 da `SPEC-ICP-CERTILLION`). Mas a `SignatureSession`
**não é por assinatura** — é por **conexão**: ~2/dia por médico. Uma clínica do
plano CLINICA (4 médicos) gera ~8/dia ≈ **2 900/ano**. **Pico realista ×3 ≈ 8 700
linhas num tenant** — semeei **9 000**, no banco de dev, tenant descartável,
apagado ao fim.

```
[R3-E9]  semeadas 9000 linhas em 2154 ms
[R3-E9a] CRON (varredura do tenant):        8100 linhas saneadas em 276 ms
[R3-E9a] 2ª passada (idempotência):            0 linhas em 118 ms
[R3-E9b] CALLBACK escopado por médico, 30×:  p50=120 ms · p95=155 ms · max=189 ms
[R3-E9c] getSignatureState (consulta quente), 50×: p50=48 ms · p95=79 ms · max=93 ms
[R3-E9d] EXPLAIN ANALYZE do UPDATE do saneamento:
         Index Scan using "SignatureSession_tenantId_userId_idx"
           Index Cond: ("tenantId" = …)
           Filter: ((credential IS NOT NULL OR "codeVerifier" IS NOT NULL)
                    AND (status = 'EXPIRADA' OR "expiresAt" < now() OR "expiresAt" IS NULL))
           Rows Removed by Filter: 9000
         Execution Time: 2.778 ms
```

**Leitura dos números, e ela tem uma nuance que muda a conclusão**: o custo do
saneamento **não é o banco**. O `EXPLAIN` mede **2,8 ms** de execução sobre 9 000
linhas; os 120–155 ms do `[R3-E9b]` são **round-trip do Neon**. O que o
saneamento custa ao médico é **uma ida e volta a mais dentro da transação do
callback**, não uma varredura cara.

| faixa | o que o dado diz | gatilho para mudar de faixa |
|---|---|---|
| 🟢 **CONFORTÁVEL — é onde estamos** | Cron: 8 100 linhas em **276 ms** (2,8 ms de execução) a **3× o pico de 1 ano** da maior clínica. Consulta quente do painel: **p95 = 79 ms**, coberta pelo índice `(tenantId, userId)`. Idempotência sob volume: 2ª passada **0 linhas em 118 ms** | — |
| 🟡 **ATENÇÃO** | `Rows Removed by Filter: 9000` diz que a varredura **lê todas as linhas do tenant** e filtra em memória — barato hoje, **linear no acervo**. E o saneamento do callback está no **caminho crítico do médico** sem precisar estar: o cron diário cobre o mesmo | **(a)** um tenant passar de **~100 000** linhas; **(b)** o p95 do callback passar de **300 ms**. Ação barata: tirar o saneamento de dentro da transação do callback (é otimização de latência de faxina, não invariante), ou índice parcial em `(tenantId)` `WHERE credential IS NOT NULL OR "codeVerifier" IS NOT NULL` |
| 🔴 **AGIR** | ☠️ **Não existe política de retenção nenhuma.** O helper **SANEIA, não apaga** — decisão deliberada e correta para auditoria — então a tabela **só cresce, para sempre**. Ninguém definiu por quanto tempo a pergunta *"por que o certificado do Dr. Fulano desconectou no dia 12?"* precisa ser respondível | A tabela cruzar **~5 M linhas**, ou o custo de storage aparecer no relatório. Ação: janela de retenção (`DELETE` acima de 12–24 meses) decidida **pelo dono** — é política de auditoria, não de performance, e hoje **não existe nem como pergunta** |

⛔ **Carga contra a Certillion continua fora**, pelo motivo das duas rodadas
anteriores: seria gastar dinheiro real num balde único de 200 assinaturas/mês.

---

## R3-A3 — a decisão do dono sobre a contagem em produção

> *"O dono decidiu que a contagem em PRODUÇÃO vira passo humano no relatório
> final, sem backfill agora. Diga se isso te satisfaz ou se você mantém
> ressalva."*

**Satisfaz no mérito. Mantenho ressalva no REGISTRO — e ela é pequena.**

No mérito, a decisão **é** a minha recomendação da 2ª rodada, palavra por palavra
(*"rodar a contagem acima em produção antes do go-live"*). Não tenho argumento
novo e não vou inventar um para não parecer que cedi: em dev são **0 de 303**
linhas assinadas, o backfill casaria nada, e `null` = "não sabemos" é leitura
defensável. **Concordo.**

A ressalva é de mecânica: **"passo humano no relatório final" não é um lugar que
bloqueia.** Este relatório passa de 2 000 linhas e ninguém o relê no dia do
go-live — é para isso que existem `docs/CHECKLIST-LANCAMENTO.md` (que já carrega
o bloqueio A6 do sprint 1, pela D60) e `docs/BUGS.md`. `grep` por
`backfill|contagem em produção` nesses arquivos hoje: **zero**.

📌 **O que peço é uma linha, não uma discussão**: a consulta somente-leitura da
`R-A3` registrada na seção A6 do `CHECKLIST-LANCAMENTO.md`, com o critério
explícito — **se der 0, o A3 morre sem backfill; se der > 0, é backfill antes do
go-live**. O precedente desta casa é exatamente esse: o **B352** e o **B48**
registraram *"backfill conferido e dispensado"* com a sonda junto, no `BUGS.md`,
e é por isso que hoje dá para conferir que foi conferido.

---

## R3-P17 — o "mutante equivalente": **concedo, e corrijo o motivo**

> *"Trocar `adapterEmUso` para ler `process.env.SIGNATURE_ADAPTER` cru não é
> morto por teste nenhum, e eu afirmo que é porque `buildSignature()` roda ANTES
> e lança sem credencial. Se houver caminho alcançável, é achado meu."*

**Rodei a `P17`. Sobrevive — e a afirmação está CERTA.** Não achei caminho
alcançável e não vou fabricar um.

A verificação que fiz, porque "roda antes" é premissa e premissa se mede:

1. **Os dois únicos chamadores** de `adapterEmUso()` são as linhas 418 e 599, e
   nos dois o `buildSignature()` roda antes (395 e 581). Não há um terceiro —
   `grep` conferido.
2. **O predicado real**: `signatureProviders.certillion` é
   `env === "certillion" && !!CLIENT_ID && !!CLIENT_SECRET`. O mutante é
   `env === "certillion"`. Eles **só divergem** em
   `env === "certillion" ∧ ¬(id ∧ secret)` — exatamente o estado em que
   `buildSignature()` **lança** (`lib/signature.ts:34-39`), antes de qualquer um
   dos dois chamadores. Nos outros três quadrantes as duas leituras coincidem.

📌 **Onde eu corrijo o docblock**: o motivo escrito nele (*"o `buildSignature()`
roda ANTES"*) é verdadeiro mas **incompleto** — sozinho ele explicaria só o
quadrante do throw. O que fecha a equivalência é o par: as duas expressões leem
**as mesmas três envs**, e o único quadrante em que discordam é o único de que
`buildSignature()` não deixa sair.

⚠️ **Uma nuance que registro sem transformar em achado**: `signatureProviders` é
constante de **módulo** (avaliada no import) e `buildSignature()` lê
`process.env` **na chamada**. Num processo em que a env mude entre o import e a
chamada, as duas leituras divergem — e aí é o **original** que erra (carimbaria
`"certillion"` num PDF que o mock assinou, ou o contrário). Isso **não é
alcançável no deploy** (env fixa no boot do Next, import depois) e é justamente o
que a suíte faz de propósito com `resetModules()` + `stubEnv`. Registro porque é
a única forma de as duas diferirem, e porque a escolha do coder — *"ler
`signatureProviders` carrega a garantia junto"* — continua certa por outra razão:
é a leitura que **não** depende da ordem das linhas.

**Placar da discussão: 1 a 0 para o coder.** Ele mediu antes de afirmar, e a
afirmação se sustenta.

---

## R3-E6 — os `caso_positivo` e `casos_alternativos`, reexercitados

| feature | item | como ficou |
|---|---|---|
| 2.1 | callback sem verifier → `verifier_ausente` antes da API | ✅ `M9`/`N21`/`N22` mortas · ✅ **e o B1 não fabrica mais este estado** (R3-E4) |
| 2.1 | PSC concede menos → grava o concedido | ✅ `N21` morta |
| 2.1 | dois callbacks, mesmo `state` → 2º recusado | ✅ `AC-2.1.5`, 3 casos · `M12` morta |
| 2.1 | migration falha → aditiva, rollback | ⛔ manual (inalterado) |
| 2.2 | sem CRM → bloqueio + atalho `/ajustes/perfil` | ✅ caso próprio no start-auth |
| 2.2 | `/psc-info` fora do ar → emergência, sem travar | ✅ `M8`/`M9`/`N17` mortas · ✅ **e agora a Certillion LENTA também** (`P20` morta; `N18` só por hang → **C9**) |
| 2.2 | QR em celular real (G4) | ⛔ passo humano |
| 2.2 | **sessão expira no meio da lista** | ❌ **C1 — ABERTO no caminho vivo, e o conserto prova o outro ramo** |
| 2.2 | compartilhar assinado por mock → avisar antes | ✅ **A1 e B2 fechados** — a decisão (`N1`–`N5`) e as duas telas (`N6`/`N7`) |
| 2.3 | provedor não identificável → frase genérica | ✅ **A6 FECHADO** (R3-E5) · ⚠️ **a SPEC é que precisa mudar** (**C5**) |
| 2.3 | certificado do CFM: copy sem prometer número | ✅ `grep` por número de franquia na copy: zero |
| 2.3 | D58 reescrita se o custo for repassado | ✅ confirmada pelo dono em 25/08/2026 |
| 2.3 | texto que assusta → reescrever, não remover | ⛔ julgamento de copy, não runner |

---

## R3-E7 — as travas estáticas, a cobertura por ARQUIVO, e onde ela NÃO roda

```
$ node scripts/check-spec-tags.mjs
✓ check-spec-tags: toda tag @spec: está no título de um caso de teste

$ cd packages/db && npx prisma validate
The schema at prisma\schema.prisma is valid 🚀
```

Cobertura **por ARQUIVO** (a **B424** proíbe conferir por tag) — os **12 criteria
executáveis** seguem com caso taggeado, agora em **8** arquivos:

```
assinatura-callback-pkce.test.ts       2.1.2×2 2.1.3×3 2.1.4×4 2.1.5×3
assinatura-start-auth-pkce.test.ts     2.1.2×5 2.1.3×3
assinatura-mensagem-sem-saldo.test.ts  2.3.2×2
assinatura-share-sem-validade.test.ts  2.2.1×5
assinatura-travas-de-servidor.test.ts  2.1.3×1 2.2.1×3 2.2.3×3 2.2.4×8   ← +2.2.3 (A9)
assinatura-painel-conexao.test.tsx     2.2.1×5 2.2.2×4 2.2.3×3 2.2.4×12 2.3.1×2 2.3.4×1
assinatura-travas-de-decisao.test.tsx  2.2.1×6 2.2.2×4                    ← +B2
signature-copy-icp.test.ts             2.3.1×3 2.3.2×3 2.3.3×4 2.3.4×5
```

### ☠️ E é aqui que mora o **C2**: onde essa cobertura NÃO roda

```
$ grep -n "name:\|run:" .github/workflows/ci.yml
128:    name: Testes (admin, web, core, contracts)
157:      run: pnpm --filter admin test
160:      run: pnpm --filter web test
172:      run: pnpm --filter @repo/core test
175:      run: pnpm --filter @repo/contracts test
```

`@repo/db` **não está no job** — e a exclusão é deliberada e bem argumentada no
próprio arquivo (*"a suíte dele exige `RUN_DB_TESTS=1` e um Neon acessível […]
skip verde é pior que ausência"*). **Concordo com o raciocínio.** O problema é a
consequência: o **único** caso executável que prova o conserto do 🔴 **B1** vive
lá dentro. Hoje ele só roda se alguém lembrar de rodar.

E a outra metade é pior, porque não depende de CI nenhum:

```ts
// apps/web/test/assinatura-callback-pkce.test.ts:121 — o espião do saneamento
sanitizarSessoesDeAssinatura: async (recebido: unknown) => {
  chamadas.saneamentos += 1;
  chamadas.saneouComOTx = recebido === tx;   // ← o 1º argumento
  return 0;                                   // ← o 3º, { userId }, ninguém olha
},
```

`P1` — o callback chamar `sanitizarSessoesDeAssinatura(tx)` sem o `{ userId }` —
**sobrevive a 999 casos verdes**. O docblock do espião explica, com razão, por que
ele NÃO imita o predicado (*"seria escrever a fixture a partir da minha crença"*).
Esse argumento **não se aplica ao argumento recebido**: registrar o 3º parâmetro
é exatamente o que um espião faz bem.

📌 **Duas linhas fecham o C2**: o espião guardar as `opcoes` recebidas e um
`expect(opcoes?.userId).toBe(USUARIO)`. E o dia em que houver banco de CI,
`@repo/db` entra no job **com a flag ligada, nunca sem ela**, como o próprio
`ci.yml` já promete.

⚠️ **Nota de passagem**: o comentário do `ci.yml:152-155` diz que *"o único teste
que fala com banco de verdade é `apps/web/test/plan-change-aplicacao.db.test.ts`"*.
Hoje o `apps/web` tem **8 arquivos** `.db.test.ts` (64 casos skipados). O
comentário está defasado — não muda execução, mas é a frase que alguém vai usar
amanhã para decidir se precisa de banco no CI.

---

## R3-E8 — o que continua sem ser possível exercitar

Os itens **N1** (conexão real), **N2** (QR em celular), **N3** (migration
aplicada/revertida), **N4** (375px e acessibilidade) e **N7** (mutações não
auditadas) das rodadas anteriores seguem **inalterados**, pelas mesmas razões.
**N5** fechou na 2ª rodada. **N6** (carga contra a Certillion) segue fora — mas a
carga que **dá** para medir foi medida, em **R3-E9**.

| # | o que | por quê |
|---|---|---|
| N9 | **a contagem do acervo em PRODUÇÃO** | ⛔ Não toquei prod. Decidido pelo dono como passo humano — ver **R3-A3**; a ressalva é só de onde registrar |
| N10 | **o `?assinatura=conectada` no `returnTo` real** (A15) | Exige dev server e página autenticada. Não afirmo nada sobre ele |
| N11 | **divergência de hidratação** da linha "Conectado até" | Mesma razão. O 🔵 que deixei na 1ª rodada continua aberto e continua meu |

---

## Para o `evaluator` — 3ª rodada

1. **O bloqueio da 2ª rodada (B1) caiu**, e a prova é independente: sonda própria
   contra o Postgres, semeadura própria, 6/6 (**R3-E4**). `P2` e `P3` morrem.
2. **A6 e A9 — os dois que "pareciam fechados" na 2ª rodada — fecharam de
   verdade**, e cada um com as duas direções travadas (`P8`/`P9`, `M5`).
3. **O bloqueio agora é o C1**, e ele é da mesma família do A6 da 2ª rodada: o
   conserto do B4 tem caso verde sobre a frase que **quase não roda**, e o caminho
   literal do caso alternativo da 2.2 mede **exatamente o mesmo** que media antes
   do conserto. Se o gate for lido pela lista de casos novos, ele passa.
4. **O C2 é o outro bloqueio, e é de MALHA, não de feature**: a trava do pior bug
   do sprint não roda no CI, e a metade do alcance não tem trava em lugar nenhum.
   Pelo meu próprio *definition of done* (*"suíte verde **e no CI**"*), isto não
   fecha.
5. **C3 e C4 são o B3 pela metade** — e o `P13`, que afirma `"certillion"` para
   todo documento assinado com a suíte verde, é o sobrevivente mais caro desta
   rodada: transformaria um aviso ausente em **afirmação falsa** num arquivo que o
   paciente leva embora.
6. **C5 é pedido de atualização da SPEC, não defeito** — o `AC-2.3.3` descreve
   uma frase que o produto (corretamente) deixou de usar.
7. **Não abri ID no `BUGS.md`.** Mesmo precedente das duas rodadas: ID é para o
   defeito que **sobrevive ao sprint**. Se o **C1** ou o **C2** forem adiados em
   vez de corrigidos, aí sim viram ID — são os dois que eu não deixaria sair do
   sprint sem uma das duas coisas.
8. ⚠️ **Leia o `R3-A0`.** Seis das minhas medições estavam erradas por
   configuração de árvore, e uma delas era um achado que eu ia reportar contra a
   entrega. Os números desta rodada valem **depois** da correção, não antes.

---
---

# RETESTE — 4ª rodada (25/08/2026)

> Rodado em **25/08/2026** · branch `feat/icp-s2-sessao-do-certificado` · modo
> **full** · agente `qa-tester`.
>
> 🔴 **Este veredito vale contra o COMMIT `698848e`.** As rodadas 1, 2 e 3 valem
> contra `32d05f7`, `7523b91` e `e54f16d`, e **nenhuma das três foi reescrita**.
>
> ⚠️ **Eu comecei esta rodada contra `38b49bc` e abandonei a campanha no meio**,
> porque a árvore mudou por causa de um relatório parcial meu. O que a corrida
> abandonada mediu está em `R4-A0`, e um número dela é prova útil: `P1`
> **sobrevivia** em `38b49bc`, o que dá ao conserto do C2 um antes e um depois.
>
> O teto das três rodadas anteriores continua de pé: **não existe sandbox na
> Certillion**, não há credencial neste ambiente, e **nenhuma chamada real foi
> feita**. O que segue foi exercitado contra o código, com `fetch` e banco
> injetados — mais o Postgres de **dev**, atrás de `RUN_DB_TESTS=1`, para o
> predicado, a retenção e a carga.
>
> ☠️ **Leia `R4-A0` antes de usar qualquer número.** Eu errei a configuração da
> campanha outra vez, de um jeito novo, e ia reportar duas regressões que não
> existem.

## Veredito da 4ª rodada

🟢 **PASSOU**, com **três ressalvas de registro** que não são de código e uma
lista de 🔵 que fica para o backlog.

É a primeira vez que este gate aprova, e vale dizer o que mudou de verdade,
porque não foi pouco: **os dois bloqueadores da 3ª rodada caíram, e os dois com
prova independente.**

> ✅ **O C1 caiu no caminho que dispara.** O número que era idêntico em duas
> rodadas seguidas finalmente se moveu: o caminho **literal** do caso
> alternativo da 2.2 agora mede `refresh = 1×`, contra `refresh = 0×` nas
> rodadas 2 e 3 (`R4-[b4]`). E tem trava dos dois lados — `Q17` (o painel volta
> a decidir pela FRASE) **morre**, `Q1`/`Q2` (a action para de emitir o código)
> **morrem**.
>
> ✅ **O C2 caiu inteiro, e a metade que eu mais duvidava é a mais forte.** O
> espião registra o 3º argumento e `P1` **morre** — contra `SOBREVIVE` medido em
> `38b49bc` pela corrida abandonada. E o alcance ganhou uma guarda que teste
> nenhum dá: **o `tsc` recusa as quatro formas degradadas**, incluindo a antiga
> `{ userId }` opcional (`R4-E11`, com controle que prova que o arquivo foi
> mesmo checado).

**O que segura o `done` não é este gate — é registro**, e está listado em
`R4-P1`: três linhas de SPEC defasadas, um ID de `BUGS.md` que precisa nascer, e
uma linha no `CHECKLIST-LANCAMENTO.md`. Nenhuma é código, todas são do
`sincronizar-docs`, e todas precisam existir **antes** do `evaluator`.

| # | achado | era | agora | estado |
|---|---|---|---|---|
| A1 · A2 · A8 · A10 · A11 · A12 · A16 · A17 | — | — | — | ✅ fechados desde a 2ª rodada |
| A5 · A6 · A7 · A9 · B1(predicado) · B2 · B5 · B6 | — | — | — | ✅ fechados desde a 3ª rodada |
| A3 | contagem do acervo em produção | 🔵 | 🔵 | 🔄 **decisão aceita; a linha do checklist AINDA NÃO EXISTE** (`R4-P1`) |
| A4 | `/encontros` sem caso de render | 🔵 | 🔵 | ❌ aberto (`M6`), mantido 🔵 |
| **A13** | os motivos podem ter o mesmo texto | 🔵 | 🔵 | ❌ aberto e **maior**: `M7`, `M15` e agora `Q10` (o `janela_vencida`) |
| **A14** | ramo `contexto="download"` morto | 🔵 | — | ✅ **FECHADO POR REMOÇÃO** — o ramo saiu e o membro do union também |
| **A15 (meu)** | `?assinatura=` inerte no `returnTo` | 🔵 | — | ✅ **FECHADO** — `R9` e `R10` morrem · ⚠️ mas `R8` sobrevive (`R4-C3'`) |
| **B4 / C1** | sessão morre no meio da lista | 🟡 | — | ✅ **FECHADO, medido** (`R4-[b4]`) · sobra a 3ª frase (`R4-D1`) |
| **C2** | a trava do B1 fora da malha | 🟡 | — | ✅ **espião FECHADO** (`P1` morre) · ❌ **CI segue fora** → vira ID |
| C3 | o contrato e o manifesto | 🟡 | 🟡 | 🔄 **meio fechado**: `P12` morre, **`P13` sobrevive** (`R4-C1'`) |
| C4 | a metade `notes` do B3 | 🟡 | 🟡 | ❌ aberta — não feita; se fica para o Épico 27, é decisão do dono |
| C5 | `AC-2.3.3` descreve frase abandonada | 🔵 | 🔵 | 🔄 **confirmado: é a SPEC que muda** — e são **TRÊS** linhas, não uma |
| C6 | predicado como lista fechada | 🔵 | — | ✅ **FECHADO** — `P6`, `Q20`, `Q21` morrem contra o Postgres |
| C7 | o toast do painel sem trava | 🔵 | 🔵 | ❌ aberto (`P19`) |
| C8 | o cron pode virar escopado | 🔵 | 🔵 | ❌ aberto (`P7`) |
| C9 | o deadline morto por hang | 🔵 | 🔵 | 🔄 `N18` segue **MORTA?-TIMEOUT** |
| B8 | o aviso ignora o escopo do link | 🔵 | 🔵 | ❌ aberto (`N23`) — e agora com **causa medida** (`R4-C2'`) |

### Achados NOVOS da 4ª rodada

| # | achado | sev | onde |
|---|---|---|---|
| **C1'** | o manifesto pode **AFIRMAR** `"certillion"` para todo assinado com a suíte verde: a trava lê o FONTE por `grep` e `/signatureAdapter:/` casa a mentira igual à verdade (`P13`) | 🟡 | `assinatura-travas-de-servidor.test.ts` |
| **C2'** | o aviso do MÉDICO no share é provado contra um dublê que **descarta o `where`** — `N1`, `N2` e `N23` sobrevivem pelo mesmo motivo | 🟡 | `assinatura-share-sem-validade.test.ts:50` |
| **C3'** | a trava do A15 é `grep` no fonte: pega "parou de declarar" (`R9`) e **não** pega "a condição foi desligada" (`R8`) | 🔵 | `assinatura-travas-de-decisao.test.tsx` |
| **D1** | a **terceira** frase de "a sessão não serve" (credencial ilegível) não carrega código: `refresh = 0×`, e `getSignatureState` segue dizendo conectado | 🔵 | `signature.ts:403` · `:205` |
| **D2** | o 401 do PSC **perde o código** e nada acende (`Q3`); e TODA falha pode alegar `sessao_morta` (`Q4`) | 🔵 | `signature.ts:486,690` |
| **D3** | a trava do A19 assere `not.toBeUndefined()` — a asserção mais fraca possível para uma família de sentinelas parecidos; `R2` morre **pelo dublê**, não por discriminar | 🔵 | `assinatura-travas-de-servidor.test.ts` |
| **D4** | o docblock da retenção diz *"só na passada SEGUINTE (o dia seguinte)"* e **medi que sai na MESMA passada** — 3ª divergência comentário×código do sprint | 🔵 | `sanitizar-sessoes-de-assinatura.ts` |
| **D5** | a guarda "ainda tem segredo" da purga tem as duas metades testadas **juntas**: `R12` e `R13` sobrevivem individualmente | 🔵 | `sanitizar-sessoes-de-assinatura.ts` |
| **D6** | `Prisma.JsonNull` é a **4ª** variante do sentinela, compila calada, e a linha que ela produz **escapa da purga** (medido) | 🔵 | `R4-[S2]` |
| **P1'** | três linhas da SPEC estão defasadas contra o código deste sprint, e as três são contagens/frases que o `evaluator` lê ao pé da letra | 🟡 registro | SPEC 2.2 e 2.3 |

---

## R4-A0 — o erro que eu ia reportar, e como ele passou pela minha régua

**Antes de cobrar qualquer coisa, o que eu errei — e é a segunda vez neste
sprint que o meu HARNESS mentiu, não a entrega.**

A 1ª passada da campanha rodou **toda** mutação contra a suíte do `apps/web`. O
aliás da worktree faz o `apps/web` **importar** o pacote mutado — isso funciona,
e o canário morre provando que funciona. Só que o `include` do vitest do
`apps/web` é ancorado em `apps/web`: ele **nunca coleta os ~600 casos do próprio
`packages/contracts`**.

Para todo alvo em `packages/contracts` eu medi *"o `apps/web` percebe?"* e ia ler
como *"a malha percebe?"*. São perguntas diferentes, e a segunda é a que importa:
o CI roda `pnpm --filter @repo/contracts test` como job separado.

**O que a 2ª passada mudou** — dois vereditos, os dois contra mim:

| # | eu havia medido | de verdade |
|---|---|---|
| `N10` | 🔴 sobreviveu | ✅ **MORTA** — `signature-copy-icp.test.ts:132` |
| `P8` | 🔴 sobreviveu | ✅ **MORTA** — e eu ia reportar o **A6 como REGREDIDO**, que seria falso |

☠️ **O `P8` é o achado que não existiu.** Eu ia escrever que a trava do A6 tinha
sido perdida entre `e54f16d` e `698848e` — uma acusação de regressão, a mais cara
que um gate faz. A causa era a minha configuração.

📌 **Regra que o harness ganha**: mutação em `packages/**` é pontuada pela UNIÃO
das suítes que o CI roda sobre aquele pacote, nunca por uma só. O placar abaixo
usa essa regra: **MORTA se qualquer suíte matar**.

⚠️ **E uma segunda, de outra natureza**: a `R2` saiu MORTA e **não vale como
kill**. Refeita isolada, a mensagem é `expected undefined not to be undefined` —
o dublê de `@repo/db` define `Prisma.DbNull` e **não** define `JsonNull`, então
a 4ª variante vira `undefined` por acidente do dublê. Registrada como
`MORTA?-DUBLÊ`, não como MORTA. É o achado **D3**.

---

## R4-E1 — a árvore, e a corrida que eu abandonei

`git status --porcelain` no início: `M docs/gates/icp-certillion-2-verificar-seguranca-full.md` —
do `security-auditor`. **Nada meu.** No fim: idêntico. Pelo quarto gate seguido a
regra do `AGENTS.md` funcionou dos dois lados.

Uma `git worktree` em `.claude/worktrees/gate-feat-s2-r4`, `node_modules` por
junção (`New-Item -ItemType Junction`, nunca `mklink /J` pelo git-bash), com
aliás de `@repo/contracts` e `@repo/db` no `vitest.config.ts` da worktree.

☠️ **A corrida abandonada.** Comecei contra `38b49bc` e cheguei a 50 de 78
mutações quando a árvore virou `698848e` — **por causa de um relatório parcial
meu**. Matei a campanha, restaurei o arquivo que estava mutado no instante do
kill (`purge-assistant/route.ts`), movi a worktree e **refiz tudo do zero**.

Guardo dela um número, porque ele é a metade "antes" de um par:

```
38b49bc:  P1  SOBREVIVE   o CALLBACK deixa de escopar por medico
698848e:  P1  MORTA       (o espiao registra o 3o argumento)
```

⚠️ **E guardo a lição de processo**: relatório parcial de gate **muda o código
que o gate está medindo**. Não é ruim — os consertos são bons, e o coder me
corrigiu numa afirmação falsa dele. Mas o custo é que nenhuma medição anterior ao
conserto vale, e quem lê precisa saber contra qual commit cada número foi tirado.

---

## R4-E2 — a linha de base

Suíte **cheia** do `apps/web` em `698848e`, **5 rodadas**:

```
rodada 1..5  exit=0   Tests  1007 passed | 64 skipped (1071)
```

**5 de 5 verdes, zero `Test timed out`.** O `testTimeout: 30_000` do B418
continua segurando — a campanha inteira rodou sem eu subir nada na linha de
comando, que era a régua que caiu na 3ª rodada.

```
packages/db (RUN_DB_TESTS=1)   Tests  12 passed (12)
```

**O canário, antes de confiar no aliás** — `janela_vencida` → `janela_vencida_CANARIO`
em `packages/contracts`:

```
Tests  2 failed | 25 passed (27)
  AssertionError: o motivo "janela_vencida" é emitido pela rota mas não tem tradução
```

✅ A mutação em `packages/**` alcança o `apps/web`. **E mesmo assim eu errei** —
ver `R4-A0`: alcançar não é a mesma coisa que ser pontuado pela suíte certa.

---

## R4-E3 — a campanha: **70 mortas de 97**

Uma mutação por vez, arquivo restaurado ao fim de **cada** uma, alvo em
`packages/**` pontuado pela **união** das suítes do CI.

| grupo | mutações | mortas | sobreviventes | |
|---|---|---|---|---|
| repetidas das rodadas 1–3 (`M`/`N`/`P`) | 54 | **40** | 14 | 74% |
| novas da 4ª rodada (`Q`) | 29 | **20** | 9 | 69% |
| novas de `698848e` (`R`) | 14 | **10** | 4 | 71% |
| **total** | **97** | **70** | **27** | **72%** |

⚠️ **72% contra 76% na 3ª rodada, e a queda NÃO é piora.** O catálogo cresceu de
63 para 97, e as 34 novas são dirigidas ao código novo e deliberadamente mais
duras (contrato, retenção, encerramento da sessão superada). Nas **repetidas**, a
comparação honesta é 40/54 = **74%**, e **nenhuma trava foi perdida** entre
`e54f16d` e `698848e` — os dois vereditos que pareciam perda eram erro meu
(`R4-A0`).

**As que provam os consertos desta rodada** (todas MORTAS):

| # | sabotagem | fecha |
|---|---|---|
| `P1` | o callback deixa de escopar por médico | **C2** |
| `Q17` | o painel volta a decidir pela FRASE | **C1** |
| `Q1`·`Q2` | a action para de emitir `sessao_morta` | **C1** |
| `R1` | volta ao `undefined` que não apaga | **A19** |
| `R3`·`R4`·`R5`·`R7` | as quatro contra o encerramento da sessão superada | **A13** |
| `R9`·`R10` | a revisão para de declarar o param · o `returnTo` aponta para outra página | **A15** |
| `R11` | a âncora da retenção volta a `updatedAt` | **âncora** |
| `P6`·`Q20`·`Q21` | as três contra a forma do predicado | **C6** |
| `Q26`–`Q29` | as quatro contra a retenção | **A20** |
| `Q14`·`Q15`·`Q16` | ordem do cron · `?ensaio=1` apaga · o relatório mente | **retenção** |

**Os 27 sobreviventes, agrupados pelo que significam:**

- **já eram 🔵 conhecidos e seguem 🔵**: `M6` (A4), `M7`·`M15`·`Q10` (A13),
  `N23` (B8), `P7` (C8), `P19` (C7), `M13`, `M14`, `N4`.
- **equivalentes, concedidos**: `P17` (o `adapterEmUso`, concedido na 3ª rodada),
  `P23` (o meu proxy de ordem não muda comportamento observável), `Q22`
  (`gt`→`gte` numa borda de milissegundo).
- **achados novos desta rodada**: `P13` (**C1'**), `N1`·`N2` (**C2'**), `R8`
  (**C3'**), `Q3`·`Q4` (**D2**), `Q5`, `Q11`·`Q12`·`Q13`, `Q19`, `R6`,
  `R12`·`R13` (**D5**).

---

## R4-[b4] — o B4/C1, refeito contra as formas REAIS da action

Montei o painel e disparei **cada forma de falha que a action realmente
devolve** — lidas do fonte, com a linha ao lado, não de memória.

```
[b4] refresh=1x | toast=1x | code="sessao_morta" | L394 sem sessao ATIVA  <- o caminho LITERAL da SPEC
[b4] refresh=0x | toast=1x | code=null           | L403 credencial ILEGIVEL
[b4] refresh=1x | toast=1x | code="sessao_morta" | L486 401 do PSC
[b4] refresh=0x | toast=1x | code=null           | L486 212/218 sem saldo
[b4] refresh=0x | toast=1x | code=null           | L486 documento recusado (711/712/713)
[b4] refresh=0x | toast=1x | code=null           | L390 documento ja assinado
[b4] refresh=0x | toast=1x | code=null           | L385 documento nao encontrado
```

☠️ **`refresh = 1×` no caminho literal.** Nas rodadas 2 e 3 esse número era
`0×`, duas vezes seguidas, e foi ele que reprovou as duas. **O C1 está fechado, e
está fechado no ramo que dispara** — não no ramo raro que deixava o teste verde.

E a discriminação está certa nos dois sentidos: as quatro falhas que **não**
matam a sessão (sem saldo, documento recusado, já assinado, não encontrado)
medem `refresh = 0×`. Um refresh ali só piscaria a tela.

### ⚠️ O que este número NÃO prova, dito antes que alguém o use demais

```
[b4b] documentos=3 | toasts=3 | refresh=3x | ainda diz "Conectado até"? true
```

O cenário da SPEC pede *"mensagem única com caminho de reconectar, **não um erro
por documento**"*. Eu medi **3 toasts para 3 documentos** — mas o `router.refresh()`
é **no-op em jsdom**: o estado do servidor não muda, o painel não re-renderiza, e
os botões dos documentos 2 e 3 continuam lá. Em produção o refresh re-renderiza o
painel como desconectado e o médico não chega a clicar nos outros dois.

**Não consigo distinguir as duas coisas com o que existe no repositório**, e não
vou afirmar nenhuma. O que dá para dizer: a metade "recarregar" está provada; a
metade "mensagem única" depende de um re-render de Server Component que **teste
nenhum daqui exercita**, e a minha sonda também não. Fica 🔵 honesto, não achado.

---

## R4-E4 — o banco: os dois consertos, verificados de forma independente

⛔ Postgres de **dev**, tenant descartável, apagado no fim. Sonda minha,
semeadura minha — **não reusei a fixture da entrega**.

```
[S1]  o 401 com Prisma.DbNull:  credential = null | forma: SQL NULL   >>> O SEGREDO SAIU? SIM
[S1b] contraprova, o `undefined` de 38b49bc:      AINDA TEM TOKEN | forma: objeto
[S2]  Prisma.JsonNull grava .................... JSON 'null'  (nao SQL NULL)
      saneamento posterior alcanca ............. 2 linha(s) -> vira SQL NULL
      linha VELHA com JSON 'null' e purgada? ... false
[S3]  updatedAt muda no saneamento? ............ true   (por isso a ancora virou createdAt)
[S4]  a linha de 400 dias sai na MESMA passada?  SIM    (o docblock diz "passada SEGUINTE")
[S5]  superada: status=EXPIRADA, credential=null · a NOVA intacta, status=ATIVA
```

✅ **O A19 está fechado, e o `[S1b]` é o que dá régua ao número**: o `undefined`
de `38b49bc` deixa o objeto inteiro na linha — access token do PSC e CPF do
médico. Sem a contraprova, "saiu" não teria com o que ser comparado.

✅ **O A13 está fechado** (`[S5]`): a sessão superada morre e é saneada no mesmo
passo, e a que acabou de nascer não é tocada.

📌 **`[S4]` é o achado D4**: o docblock afirma *"só na passada SEGUINTE (o dia
seguinte) vira candidata"*, e o cron saneia **antes** de purgar, então a linha
sai na **mesma** passada. O invariante que importa — nunca apagar linha que ainda
guarda segredo — está de pé e tem trava (`Q28` morre). O que está errado é a
prosa, e é a **terceira** divergência comentário×código deste sprint, depois do
`undefined` que "jurava que apagava" e do `"passada seguinte"` que a âncora
antiga transformava em um ano.

📌 **`[S2]` é o achado D6**: a família do sentinela tem **quatro** membros, não
três. `Prisma.JsonNull` compila, grava JSON `'null'`, e a linha resultante
**escapa da purga** (`{ equals: DbNull }` não casa JSON null). É autocurável — o
saneamento a converte na passada seguinte — e por isso 🔵.

---

## R4-E11 — o `tsc` como trava, MEDIDO (a metade forte do C2)

Eu escrevi na 3ª rodada que duas linhas de espião fechariam o C2. O espião
chegou e `P1` morre. Mas a guarda que **mais** vale aqui não é o teste — é o
tipo, e eu não podia afirmar isso lendo.

Sonda de tipo com as quatro formas degradadas, cada uma sob `@ts-expect-error`:

```
1. { userId: "u1" }                          <- a forma ANTIGA, que falhava ABERTA
2. { escopo: "medico" }                      <- sem userId
3. (tx, new Date())                          <- sem opcoes (o cron antigo)
4. { escopo: "medico", userId: undefined }   <- userId falsy explicito

$ npx tsc --noEmit -p tsconfig.json
EXIT=0     <- as QUATRO sao erro de tipo (nenhum @ts-expect-error ficou sem uso)
```

⚠️ **E o controle, porque `EXIT=0` num arquivo não checado também dá 0**:

```
export const controle: number = "isto nao e um number";
$ npx tsc --noEmit -p tsconfig.json
src/zz-sonda-tipo.ts(18,14): error TS2322: Type 'string' is not assignable to type 'number'.
```

✅ O arquivo **é** checado, logo o `EXIT=0` anterior é prova. A união
discriminada recusa as quatro degradações — inclusive a exata que produziu a
regressão A6-R1. **É uma guarda mais forte que o teste que eu pedi**, porque pega
o refactor distraído; o teste pega a mudança deliberada. Ter os dois é o certo, e
agora há os dois.

---

## R4-E9 — CARGA, e o veredito de arquitetura em 3 faixas

⚠️ **A pergunta MUDOU desde a 3ª rodada**: o cron faz **duas** passadas por
clínica agora, e a segunda é um `deleteMany` que não existia quando a faixa 🔴
foi escrita. Volumetria da SPEC (Q2), mesmos 9 000 do reteste anterior para o
número ser comparável — 8 100 já saneadas e velhas.

```
[R4-E9]  semeadas 9000 linhas em 1803 ms
[R4-E9a] CRON passo 1 (saneamento):   900 linhas em 161 ms
[R4-E9a] CRON passo 2 (purga 12m):   8100 linhas em  76 ms
[R4-E9a] custo TOTAL do cron por clinica:        237 ms
[R4-E9a] 2a passada (idempotencia): saneadas=0 apagadas=0 em 134 ms
[R4-E9b] CALLBACK escopado, 30x: p50=100 ms · p95=100 ms · max=132 ms
[R4-E9d] linhas restantes no tenant: 900 de 9000
```

`EXPLAIN ANALYZE` do `DELETE` **com o predicado real** (`createdAt`, não o
`updatedAt` que eu tinha escrito na primeira sonda — refiz para não inferir):

```
Delete on "SignatureSession"  (actual time=5.847..5.849 rows=0 loops=1)
  ->  Bitmap Heap Scan on "SignatureSession"  (actual time=0.175..2.944 rows=8100)
        Recheck Cond: ("tenantId" = ...)
        Filter: ((credential IS NULL) AND ("codeVerifier" IS NULL)
                 AND ("createdAt" < '2025-08-26 ...'))
        Rows Removed by Filter: 900
        ->  Bitmap Index Scan on "SignatureSession_tenantId_userId_idx" (rows=9000)
Execution Time: 5.972 ms
```

| faixa | o que o dado diz | gatilho para mudar de faixa |
|---|---|---|
| 🟢 **CONFORTÁVEL — é onde estamos** | Cron inteiro, **as duas passadas**, em **237 ms** por clínica a 3× o pico de 1 ano da maior clínica. A purga sozinha apaga **8 100 linhas em 76 ms** (5,9 ms de execução no banco). Callback escopado **p95 = 100 ms**. Idempotência sob volume: 2ª passada **0/0**. | — |
| 🟡 **ATENÇÃO** | `Rows Removed by Filter: 900` — as **duas** varreduras leem todas as linhas do tenant e filtram em memória, e nem `createdAt` nem `updatedAt` têm índice. Barato hoje, **linear no acervo**. E o saneamento do callback segue no caminho crítico do médico sem precisar estar. | **(a)** um tenant passar de **~100 000** linhas; **(b)** o p95 do callback passar de **300 ms**. Ação barata: índice parcial em `(tenantId, createdAt)` `WHERE credential IS NULL AND "codeVerifier" IS NULL`, ou tirar o saneamento de dentro da transação do callback |
| 🔴 **AGIR** | ☠️ **A faixa 🔴 da 3ª rodada FOI EMBORA, e é a melhor notícia de arquitetura do sprint.** Ela dizia *"não existe política de retenção nenhuma — a tabela só cresce, para sempre"*. Agora existe, está decidida (12 meses), roda no cron e **está medida**: 9 000 → 900 linhas numa passada. Nada nesta faixa. | A tabela cruzar **~5 M linhas** com a retenção ligada — o que exigiria ~50× a volumetria do PRD —, ou a purga passar de **5 s** por clínica |

⛔ **Carga contra a Certillion continua fora**, pelo mesmo motivo das três
rodadas anteriores: seria gastar dinheiro real num balde único de 200
assinaturas/mês.

---

## R4-P1 — as três ressalvas de REGISTRO (o que segura o `done`)

Nenhuma é código. Todas são do `sincronizar-docs`, e todas precisam existir
**antes** do `evaluator` — não depois.

### 1. Três linhas da SPEC estão defasadas contra o código deste sprint

E as três são exatamente do tipo que o `evaluator` lê ao pé da letra:

| linha da SPEC | diz | o código faz |
|---|---|---|
| `AC-2.2.1` e item 5 da 2.2 | *"as **3 superfícies** avisam"* | são **cinco ou mais**: painel, badge, download, share do médico, share do paciente — e o manifesto |
| `AC-2.2.2` e item 4 da 2.2 | *"os **SETE** motivos"* | são **oito**; `janela_vencida` **não aparece em lugar nenhum da SPEC** |
| `AC-2.3.3` | *"cai em **'seu provedor de certificado'**"* | a frase foi (corretamente) abandonada, e o caso novo assere `not.toMatch(/certificado seu provedor/i)` — **o contrário do texto do criterion** |

⚠️ **É a QUARTA revisão da mesma linha de contagem** neste sprint (5 → 6 → 7 →
8), e a terceira vez que ela fica para trás. Concordo que é trabalho do
`sincronizar-docs`, com a marcação de *"critério alterado após a implementação"*
que a regra 3 do `AGENTS.md` exige — **não** de um commit de conserto.

**Mas bloqueia o `done`, não este gate**: enquanto as três não forem reescritas,
o `evaluator` lê três criteria que contradizem o código e não tem como separar
"linha velha" de "entrega faltando".

### 2. O teste de banco fora do CI — resposta direta

**Sozinho, NÃO bloqueia.** O raciocínio do `ci.yml` está certo (skip verde é pior
que ausência), um banco de CI não é deste sprint, e a suíte roda: eu a rodei,
12/12, e a campanha de mutação contra ela matou **16 de 19**.

⛔ **Bloqueia se ficar sem registro.** Pela minha própria régua da 3ª rodada —
*"ID é para o defeito que sobrevive ao sprint"* — isto sobrevive, então vira
**ID no `BUGS.md`** (o próximo livre é **B425**), com: o que não roda, por que não
roda, e a condição de fechamento (*"o dia em que houver banco de CI, `@repo/db`
entra no job com `RUN_DB_TESTS=1` ligado, nunca sem ela"*, que o próprio
`ci.yml` já promete). Com o ID, aceito. Sem ele, o `AGENTS.md` é explícito sobre
o que acontece com o que não está escrito.

📌 **E uma nota de passagem que continua verdadeira**: o comentário do
`ci.yml:152-155` diz que o único teste que fala com banco é
`plan-change-aplicacao.db.test.ts`. Hoje o `apps/web` tem **8** arquivos
`.db.test.ts`. Não muda execução; é a frase que alguém vai usar amanhã para
decidir se precisa de banco no CI.

### 3. A3 → linha no `CHECKLIST-LANCAMENTO.md`

**Sim, resolve — e ainda não existe.** Medido agora:

```
$ grep -in "backfill\|contagem em produção" docs/CHECKLIST-LANCAMENTO.md
(zero)
```

Com a linha escrita, e com o critério explícito que o dono definiu (**0 → o A3
morre sem backfill; > 0 → backfill antes do go-live**), a minha ressalva da 3ª
rodada **fecha**. O precedente da casa é esse — B352 e B48 registraram "backfill
conferido e dispensado" com a sonda junto.

---

## Os achados novos, com a evidência

### 🟡 C1' — o manifesto pode MENTIR com a suíte verde

A trava do C3 lê o **fonte** e assere `toMatch(/signatureAdapter:/)`. Medido:

- `P12` — o campo **some** do manifesto: ✅ **MORTA** (o `grep` não acha).
- `P13` — o campo vira `signatureAdapter: "certillion"` **fixo para todo
  documento assinado**: 🔴 **SOBREVIVE**, porque `/signatureAdapter:/` casa a
  mentira exatamente como casa a verdade.

☠️ **É a pior das duas metades que fica aberta.** Omitir o campo tira um aviso;
afirmar `"certillion"` transforma o aviso em **afirmação falsa** sobre o acervo
inteiro do beta, num arquivo legível por máquina que o paciente leva embora e que
o Épico 27 vai ler para resolver assinatura de verdade.

📌 Fechar é trocar `grep` no fonte por asserção no **objeto emitido**: montar um
documento de mock e um de acervo antigo e conferir `signatureAdapter === "mock"`
e `=== null`. A `R3-E10` já mediu que o emissor funciona — o que falta é a trava.

### 🟡 C2' — o aviso do médico é provado contra um dublê que descarta o `where`

```
apps/web/test/assinatura-share-sem-validade.test.ts:50
  document: { count: async () => docsDeMock },
```

O `count` **ignora o `where` inteiro**. Consequência medida — três sabotagens do
predicado, todas com a suíte verde:

| # | sabotagem | efeito real |
|---|---|---|
| `N1` | some o filtro `signatureAdapter: "mock"` | avisa "há documento de teste" em todo share, inclusive os 100% reais |
| `N2` | some o filtro `signedPdfKey: { not: null }` | conta documento **não assinado** |
| `N23` | some `...(scope === "PRONTUARIO" && entryId ? { entryId } : {})` | avisa sobre documento **fora do escopo do link** — é o **B8** |

⚠️ **A direção perigosa está coberta**: `N3` (inverter) e `N5` (devolver sempre
`false`) **morrem**, então o caso "não avisa quando devia" tem trava. O que não
tem trava é o **predicado**, em nenhuma direção — e é o mesmo argumento que o
próprio docblock de `sanitizar-sessoes-de-assinatura.db.test.ts` faz contra
dublês de `where`: *"a fixture escrita a partir da minha crença"*. Aqui o `where`
nem é imitado — é jogado fora.

### 🔵 C3' — a trava do A15 pega a declaração, não a renderização

`R9` (a página para de declarar `assinatura?: string`) **morre**. `R10` (o painel
aponta o `returnTo` para uma terceira página) **morre** — e essa é a asserção que
fecha o laço, foi bem pensada. Mas `R8` — trocar `{(assinatura || motivo) && (`
por `{false && (` — **sobrevive**: o texto `<AvisoRetornoDoPsc` continua no
arquivo, e o `grep` só olha se ele está lá.

Mesma família do C1': trava por `grep` no fonte pega remoção e não pega
desligamento. 🔵 porque as duas páginas são Server Components que ninguém monta,
e o custo de montá-las é real — mas fica registrado que a trava é de presença de
texto, não de comportamento.

### 🔵 D1 — a terceira frase de "a sessão não serve" não carrega código

Medido em `R4-[b4]`: credencial ilegível → `refresh = 0×`, `code = null`.

```
signature.ts:403 (e :555)
  return { ok: false, error: "Reconecte seu certificado digital para assinar." };
```

O docblock ao lado diz que isto acontece *"na janela entre o deploy e a
migration, que aqui é manual"* — ou seja, **é alcançável, e no go-live**.

⚠️ **E o refresh não resolveria sozinho**: `getSignatureState` (`:205`) filtra por
`status: "ATIVA"` e `expiresAt > now` e **não tenta ler a credencial**. Uma linha
com credencial ilegível continua respondendo `connected: true` — o painel segue
dizendo "Conectado até HH:mm" depois do refresh. O médico **tem** saída (o botão
de reconectar continua na tela), e é por isso que é 🔵 e não 🟡.

### 🔵 D2 — o 401 perde o código, e toda falha pode alegar sessão morta

- `Q3` — apagar o `...(error instanceof SignatureAuthExpiredError ? { code } : {})`
  das **duas** actions: 🔴 **SOBREVIVE**. O caso do A19 prova o que foi *gravado*
  no banco; nenhum prova o que foi *devolvido* ao painel nesse ramo.
- `Q4` — **toda** falha passa a alegar `sessao_morta`: 🔴 **SOBREVIVE**. O painel
  recarregaria em documento recusado, sem saldo, já assinado.

⚠️ O lado do **painel** está guardado (`P16`, "recarrega em toda falha", morre). O
lado da **action** não. É o mesmo padrão que este gate vem repetindo desde a 1ª
rodada, agora invertido: a trava está no consumidor, e quem decide é o produtor.

### 🔵 D5 — a guarda "ainda tem segredo" é testada só com as duas metades juntas

`Q28` (apagar a guarda inteira) **morre**. Mas `R12` (parar de exigir
`credential` nula) e `R13` (parar de exigir `codeVerifier` nulo) **sobrevivem**
as duas: a fixture semeia linha com **os dois** segredos, então cada metade é
protegida pela outra. Uma linha com só `codeVerifier` — o que uma `PENDENTE` é —
seria apagada com o verifier dentro.

📌 Uma linha na fixture (uma velha com credencial nula e verifier presente) fecha
as duas.

---

## R4-E5 — `caso_positivo` e `casos_alternativos`, reexercitados

| feature | item | como ficou |
|---|---|---|
| 2.1 | callback sem verifier → `verifier_ausente` antes da API | ✅ `M9`/`N21`/`N22` mortas |
| 2.1 | PSC concede menos → grava o concedido | ✅ `N21` morta |
| 2.1 | dois callbacks, mesmo `state` → 2º recusado | ✅ `M12` morta |
| 2.1 | migration falha → aditiva, rollback | ⛔ manual (inalterado) |
| 2.2 | sem CRM → bloqueio + atalho | ✅ caso próprio |
| 2.2 | `/psc-info` fora do ar → emergência sem travar | ✅ `M8`/`M9`/`N17` mortas · lenta: `P20` morta, `N18` só por hang (**C9**) |
| 2.2 | QR em celular real (G4) | ⛔ passo humano |
| 2.2 | **sessão expira no meio da lista** | ✅ **FECHADO no refresh** (`refresh=1×`) · 🔵 a metade "mensagem única" não é observável aqui |
| 2.2 | compartilhar assinado por mock → avisar antes | ✅ a decisão e as duas telas · ⚠️ o **predicado** sem trava (**C2'**) |
| 2.3 | provedor não identificável → frase genérica | ✅ `P8`/`P9`/`N10` mortas · ⚠️ **a SPEC é que precisa mudar** (**C5**) |
| 2.3 | certificado do CFM: copy sem prometer número | ✅ `grep` por número de franquia: zero |
| 2.3 | D58 reescrita se o custo for repassado | ✅ confirmada pelo dono |
| 2.3 | texto que assusta → reescrever | ⛔ julgamento de copy |

## R4-E6 — travas estáticas e cobertura por ARQUIVO

```
$ node scripts/check-spec-tags.mjs
✓ check-spec-tags: toda tag @spec: está no título de um caso de teste
$ cd packages/db && npx prisma validate
The schema at prisma\schema.prisma is valid 🚀
```

Os **12 criteria executáveis** seguem com caso taggeado, agora em **8** arquivos
(a **B424** proíbe conferir por tag; conferido por arquivo):

```
assinatura-callback-pkce.test.ts       2.1.2x2 2.1.3x3 2.1.4x5 2.1.5x3   <- +A13
assinatura-start-auth-pkce.test.ts     2.1.2x5 2.1.3x3
assinatura-mensagem-sem-saldo.test.ts  2.3.2x2
assinatura-share-sem-validade.test.ts  2.2.1x6
assinatura-travas-de-servidor.test.ts  2.1.3x1 2.1.4x1 2.2.1x3 2.2.3x4 2.2.4x9  <- +A19
assinatura-painel-conexao.test.tsx     2.2.1x5 2.2.2x4 2.2.3x3 2.2.4x12 2.3.1x2 2.3.4x1
assinatura-travas-de-decisao.test.tsx  2.2.1x6 2.2.2x4                    <- +A15
signature-copy-icp.test.ts             2.3.1x3 2.3.2x3 2.3.3x4 2.3.4x5
```

⚠️ **A B424 segue viva**: **12** arquivos fora deste sprint carregam tags
`@spec:AC-2.*` de outra SPEC. Quem conferir por tag lê "coberto" sobre teste que
prova outra coisa.

⚠️ **Nota sobre o `spec_audit`**: rodado com a minha worktree no lugar, ele
reporta ~1 956 *avisos* de "arquivo fora do file_structure" que são só a cópia
dentro de `.claude/worktrees/`. Os **dois erros** são os conhecidos e deliberados
(features 3.x–5.x), e **o sprint 2 continua fora dos dois**.

## R4-E7 — o que continua sem ser possível exercitar

| # | o que | por quê |
|---|---|---|
| N1 | conexão real com a Certillion | ⛔ sem sandbox, sem credencial, assinatura real e cobrada |
| N2 | QR em celular real (G4) | ⛔ passo humano, aparelho real |
| N3 | migration aplicada/revertida em produção | ⛔ janela manual |
| N9 | a contagem do acervo em **produção** (A3) | ⛔ não toquei prod — vira linha do checklist |
| N10 | o re-render do Server Component depois do `router.refresh()` | jsdom não o executa; é o limite declarado do `[b4b]` |
| N11 | divergência de hidratação da linha "Conectado até" | mesma razão; o 🔵 da 1ª rodada continua meu |

---

## Para o `evaluator` — 4ª rodada

1. **Este gate PASSA** contra `698848e`. Os dois bloqueadores da 3ª rodada
   caíram, cada um com prova independente: `refresh 0× → 1×` no caminho literal
   da SPEC (C1) e `P1 SOBREVIVE → MORTA` mais quatro degradações recusadas pelo
   `tsc` (C2).
2. **O `done` ainda depende de três registros**, e nenhum é código — as três
   linhas de SPEC defasadas, o **B425** para o `@repo/db` fora do CI, e a linha
   do `CHECKLIST-LANCAMENTO.md` para o A3. **Elas precisam existir antes de você
   avaliar**, ou você lerá três criteria que contradizem o código.
3. ⚠️ **`AC-2.2.1`, `AC-2.2.2` e `AC-2.3.3` não podem ser marcados pass pela
   letra atual.** O produto faz mais (5+ superfícies), faz mais (8 motivos) e faz
   melhor (frase gramatical em vez do encaixe genérico) do que os três dizem.
4. **C1' é o achado que eu não deixaria sair do sprint sem decisão**: `P13`
   sobrevive, e é o único caso em que o produto **afirma** algo falso a um
   consumidor automático. Ou ganha trava sobre o objeto emitido, ou vira ID.
5. **Os 🔵 abertos** (A4, A13, B8, C7, C8, C9, C3', D1–D6) são backlog honesto.
   Nenhum é dano de dado; todos são trava que falta ou prosa que mente.
6. ⚠️ **Leia o `R4-A0` antes de usar o placar.** Eu ia reportar o A6 como
   regredido — uma acusação de regressão — e a causa era a minha configuração de
   suíte, não a entrega. Os números valem depois da 2ª passada, não antes.
7. **Não abri ID no `BUGS.md`** — mantenho o precedente das três rodadas. O
   **B425** do item 2 é a exceção que eu mesmo pedi: é defeito que sobrevive ao
   sprint por decisão, não por esquecimento.

---

## R4-ADENDO — a árvore andou de novo: `698848e` → `041da43`

⚠️ **Enquanto eu escrevia a seção acima, três commits entraram.** O veredito 🟢
foi tirado contra `698848e`; este adendo **remede o que mudou** e diz o que
continua valendo. Nada acima foi reescrito.

```
041da43 test(icp): o duble do `count` DESCARTAVA o where -- pior que imitar
4141ed4 docs(bugs): rollup dos abertos apos o sprint 2 -- 34 com voce, 2 bloqueadas
a20d1ca docs(sync): o sprint 2 vai para `review` -- com tres criterios marcados como alterados DEPOIS
```

### As três ressalvas de registro do `R4-P1`: **as três FECHADAS**

Conferidas por execução, não pela mensagem do commit:

| ressalva | estado | prova |
|---|---|---|
| as três linhas de SPEC defasadas | ✅ **fechada** | os três criteria reescritos com a marca *"CRITÉRIO ALTERADO"*; `AC-2.2.1` diz **CINCO** superfícies, `AC-2.2.2` diz **OITO** e — melhor do que eu pedi — manda **não congelar o número**, apontando a trava que lê os `fail("…")` da rota; `AC-2.3.3` descreve a frase genérica real |
| `@repo/db` fora do CI | ✅ **fechada por registro** | **B425** existe no `BUGS.md` (2026-08-25, 🟡) |
| A3 → `CHECKLIST-LANCAMENTO.md` | ✅ **fechada** | linha 67, com o critério que o dono definiu: soma **> 0 → backfill antes do go-live**; e um ⛔ contra fazer backfill "por precaução" sem contar |

`sprints[1].progress` agora é **`review`**.

### Os dois consertos de código, remedidos

| # | sabotagem | em `698848e` | em `041da43` |
|---|---|---|---|
| `N1` | a contagem do médico deixa de olhar o adapter | 🔴 sobrevivia | ✅ **MORTA** |
| `N2` | a contagem deixa de exigir assinado | 🔴 sobrevivia | ✅ **MORTA** |
| `N23` | a contagem ignora o `entryId` — **o B8** | 🔴 sobrevivia | ✅ **MORTA** |
| `R2` | `Prisma.JsonNull` no lugar de `DbNull` | ⚠️ MORTA?-DUBLÊ | ✅ **MORTA de verdade** |
| `P12` | o manifesto deixa de dizer o adapter | ✅ morta | ✅ morta |
| `P13` | o manifesto **AFIRMA** `"certillion"` | 🔴 sobrevive | 🔴 **SOBREVIVE** |

✅ **O C2' fechou, e o B8 fechou junto** — o dublê passou a registrar o `where` e
o caso assere os quatro filtros (`patientId`, `signedPdfKey: { not: null }`,
`signatureAdapter: "mock"`, `entryId`). O `entryId` era o B8, aberto desde a 2ª
rodada; ele não foi tratado como item próprio, saiu de carona no conserto certo.

✅ **O D3 fechou.** O dublê de `@repo/db` passou a definir os **três** sentinelas
(`DbNull`, `JsonNull`, `AnyNull`) e a asserção virou `toBe(Prisma.DbNull)`. Agora
a `R2` morre por **discriminar**, não por o símbolo faltar no dublê — que era
exatamente a ressalva do `R4-A0`.

### 🟡 C1' continua ABERTO, e é o único 🟡 que sobra

`P13` sobrevive em `041da43` como sobrevivia em `698848e`: a trava do manifesto
lê o fonte e `/signatureAdapter:/` casa `signatureAdapter: "certillion"` tão bem
quanto casa a expressão certa. `P12` morre, `P13` não — a trava pega **remoção** e
não pega **falsificação**, e falsificação é a metade cara.

📌 O conserto é o mesmo que o `041da43` acabou de aplicar no share: **parar de
olhar o fonte e olhar o objeto emitido** — um documento de mock e um de acervo
antigo, conferindo `signatureAdapter === "mock"` e `=== null`.

### O veredito, revisado

🟢 **PASSOU** — e agora **sem as três ressalvas de registro**, que fecharam.

Fica aberto o **C1'** (🟡) e os 🔵 de backlog (A4, A13, C7, C8, C9, C3', D1, D2,
D4, D5, D6). O **B8 saiu da lista** — fechado pelo `041da43`.

⚠️ **O que este adendo NÃO remediu**: as outras 91 mutações. O `041da43` toca
dois arquivos de teste e sete de documentação — nenhum código de produção —, então
o placar de `R4-E3` continua valendo, com os quatro vereditos acima corrigidos:
**73 mortas de 97** (de 70), **75%**.
