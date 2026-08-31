# Gate `verificar-seguranca:full` — sprint 4 da `SPEC-ICP-CERTILLION`

> **"Assinar de verdade, sem pagar duas vezes"** — prontuário, documento,
> upload e dinheiro no mesmo delta. Piso máximo pelo `gates_razao`.
> Composição do projeto: **classe A+B** (dado de saúde + dinheiro),
> superfícies `dash` (**NR-03**) e `api` (**NR-06**), módulo `billing`
> (**NR-06 + NR-07**), `ISO-SEG` + `ISO-LGPD`.

| | |
|---|---|
| **Data** | 29/08/2026, 12:20–12:50 (local, -03) |
| **Contra o quê medi** | o **HEAD `31181c2`** da branch `feat/icp-s4-assinar-de-verdade`. Delta `dev..31181c2` = 34 arquivos, 6.291 inserções, 335 remoções |
| **Banco** | Neon **dev** (`ep-falling-mouse-ac8j4kxb`). ⛔ Produção **não foi tocada** — o bloco `#Prod` do `packages/db/.env` seguiu comentado o tempo todo |
| **Papel** | `zyma_app` (`current_user` conferido na sonda, PROBE 6). ⛔ **Nunca** o `neondb_owner` da `DIRECT_URL` (B443) |
| **Migration** | `20260828120000_signature_attempt_e_trava_da_corrida` — aplicada em dev, aditiva |
| **⚠️ Integridade da medição** | a árvore de trabalho estava sendo **mutada por outro gate rodando em paralelo** durante a auditoria. Ver "Erro do instrumento", abaixo |

## Veredito

# 🔴 REPROVA — um 🔴, e ele derruba a promessa que dá nome ao sprint

O **S1** é uma **cobrança dobrada medida**, não deduzida: duas requisições
simultâneas por um mesmo `Document` produzem **duas assinaturas ICP-Brasil
reais e cobradas**, e a segunda **apaga o rastro da primeira**. A afirmação da
SPEC — *"o unique barra a segunda; ela lê a linha existente e retoma"* (caso
alternativo da 4.1) — **é falsa como implementada**: o unique garante **uma
LINHA**, nunca **uma cobrança**.

⚠️ **Nenhum achado deste gate expõe dado de paciente, e nenhum é explorável
por terceiro anônimo.** Todos exigem sessão autenticada. O 🔴 é 🔴 pelo eixo
**B** da composição — dinheiro irreversível, sem sandbox (R2), sobre PDF que
não se reescreve (invariante 6) nem se apaga (invariante 4).

| # | Sev | Uma linha | Terceiro? | Dado de paciente? |
|---|---|---|---|---|
| **S1** | 🔴 | **`signDocument` não tem trava de concorrência** — 2 requisições = 2 assinaturas cobradas, 1 linha, e o `transactionId` da primeira vira **órfão pago** | não (exige sessão) | não |
| **S2** | 🟡 | a trava do prontuário é **liberada sem checar dono**: quem estourou o teto apaga o carimbo de quem o roubou | não | não |
| **S3** | 🟡 | o teto de 20/5 min é **em memória** e a app é serverless — vale por instância, não por médico | não | não |
| **S4** | 🟡 | **`signDocument` não tem deadline nenhum**, e nenhuma chamada HTTP à Certillion tem timeout | não | não |
| **S5** | 🟡 | a suíte que PROVA a trava da corrida está **vermelha no HEAD** (5/24) por fixture com instante absoluto — e a âncora anti-vácuo é uma das vermelhas | — | — |
| **S6** | 🔵 | `errorDetail` grava o NOSSO envelope e não o "JSON bruto" que a 4.1 item 6 e a R13 pedem — decisão **certa**, registrada como `Q7`, anotada aqui para o `evaluator` ver a divergência | — | — |
| **S7** | 🔵 | higiene: `AppData/` não rastreado na raiz do repo | — | — |

---

## O que resistiu (as 10 áreas, na ordem)

### 1. Autorização / IDOR — 🟢

| Ponto | Trava | Onde |
|---|---|---|
| `signDocument` | `doc.createdBy !== ctx.userId` → recusa | `apps/web/lib/actions/signature.ts:597` |
| `signProntuario` | `entry.approvedBy !== ctx.userId` → recusa | `apps/web/lib/actions/signature.ts:890` |
| `lerResumoDoLote` (action **nova**) | `requireAppContext` + `assertCanSign` + zod + `withTenant` + **`userId: ctx.userId`** | `apps/web/lib/actions/signature.ts:530-546` |

O `lerResumoDoLote` não vaza nada sobre colega nem sobre outra clínica: alvo de
terceiro cai em `naoTentados`, que é o mesmo que ele responderia para um id
inventado. O teto de **8 alvos** (`ResumoDoLoteSchema`) impede que a rota vire
varredura do tamanho que o cliente pedir.

### 2. RLS de `SignatureAttempt` — 🟢, medida nas quatro portas

`RUN_DB_TESTS=1 pnpm --filter @repo/db exec vitest run test/signature-attempt.rls.test.ts`
→ **10 passed** (rodado ISOLADO — ver "Erro do instrumento").

E as sondas que a suíte **não** faz, escritas por mim contra o mesmo banco, sob
`zyma_app`:

```
PROBE 1 UPDATE cross-tenant  -> count = 0 (BARRADO)
PROBE 2 DELETE cross-tenant  -> count = 0 (BARRADO)
PROBE 3 ÂNCORA — a linha de B sobreviveu: [{"status":"ASSINADA","transactionId":"TX-DE-B"}]
PROBE 4 UPDATE recarimbando tenantId para B -> BARRADO: 42501
PROBE 6 current_user = zyma_app ; grants = SELECT✓ INSERT✓ UPDATE✓ DELETE✓ TRUNCATE✗ REFERENCES✗
PROBE 7 policy tenant_isolation, polcmd = "*" (ALL)
        USING     ("tenantId" = current_setting('app.current_tenant', true))
        WITH CHECK ("tenantId" = current_setting('app.current_tenant', true))
```

✅ **A policy cobre INSERT/UPDATE/DELETE além de SELECT** — `polcmd = '*'` é
`FOR ALL`, e o `WITH CHECK` é idêntico ao `USING`. A pergunta do prompt está
respondida por medição, não por leitura do SQL.

⚠️ A PROBE 3 é a **âncora anti-vácuo**: sem ela, "count = 0" nas PROBEs 1 e 2
seria indistinguível de "não havia linha nenhuma para tocar".

### 3. A ausência de FK — 🟢, e ela **fecha** o vetor em vez de abrir

O prompt pedia para conferir se a ausência de FK abre leitura ou escrita
cross-tenant por outro caminho. **Não abre — ela é o que fecha.**

```
PROBE 5  A grava tentativa apontando para o targetId de B -> criada
PROBE 5b o que B enxerga naquele targetId: [{ tenant: "B" }]   ← só a dele
```

A linha nasce carimbada como **A**, fica dentro do tenant **A** e é invisível
para **B**. `tenantId` é coluna própria e a policy se basta. É exatamente o
oposto da armadilha do `AssistantProposal`: **checagem de integridade
referencial no Postgres não passa por RLS**, então uma FK simples deixaria a
clínica A gravar linha apontando para alvo de B — o furo passa pelo MEIO da
policy e da FK. Sem FK, não há meio.

✅ **E o delta não introduz FK nova em tabela nenhuma** (`git diff` do
`schema.prisma`): o único `@relation` que `ProntuarioEntry` tem é o
pré-existente para `ProntuarioDraft`.

### 4. `errorDetail` sobre TODO o domínio de erros — 🟢

O envelope é **construído, nunca copiado**:

```ts
export function envelopeDoErro(error: unknown): EnvelopeDeErro {
  if (error instanceof DomainError) {
    return { code: error.code, name: error.name, detail: null, http: null };
  }
  return { code: null, name: null, detail: null, http: null };
}
```

Conferido sobre o domínio, não sobre uma fixture:

- **todo `code` de `DomainError` é literal de string** — varri
  `packages/core/src/errors.ts` inteiro: `signature.auth_expired`,
  `signature.no_credits`, `signature.rejected`, `signature.timeout`,
  `signature.certificate_invalid`, `signature.document_rejected`,
  `signature.failed`, e os não-assinatura. Nenhum é derivado de conteúdo do
  fornecedor. O único código composto do repo é
  `` `assistant.${reason}` ``, e `reason` é união fechada, fora deste fluxo.
- **`name` é `new.target.name`** (`errors.ts:8`) — nome de classe.
- **erro que não é nosso não contribui nem com `message`** — o ramo `else`
  devolve as quatro chaves nulas. É a porta que a PoC do achado A4 do gate do
  sprint 2 mediu chegando ao navegador.
- a suíte cobre o domínio de verdade: `signature-idempotencia.test.ts:519-592`
  varre `Object.values(CERTILLION_STATUS)` (≥17 códigos), com **âncora**
  (`CODIGOS.length >= 17`) e **contador de exercitados**
  (`expect(exercitados).toBe(CODIGOS.length)`).

### 5. `signingStartedAt` na projeção `CLINICAL_ACCESS_METADATA_ONLY` — 🟢

`node scripts/check-clinical-access.mjs` contra o **HEAD pristino** → exit 0,
*"nenhuma leitura fora de lib/clinical-access.ts"*.

E o campo é **metadado**, não conteúdo: um carimbo de tempo de PROCESSO, que
não diz nada sobre a saúde do paciente — mesma régua de `signedAt`,
`icpSignedAt` e `contentHash`, que já viviam ali. A invariante 3 continua de
pé.

### 6. Os precedentes que o prompt mandou checar — 🟢, nenhum voltou

| ID | O que era | Estado no delta |
|---|---|---|
| **B441** | conserto abriu canal de **nome de paciente** para o Sentry | **não reabriu.** O único caminho novo ao Sentry é `alertarDonoSemCredito`, e ele (a) só dispara com `instanceof SignatureNoCreditsError`, cuja `message` é copy fixa; (b) passa por `safeErrorForTransport`, que reduz a cadeia de `cause`; (c) manda `{ userId, tenantId, provider }`, **os três na `SAFE_CONTEXT_KEYS`** (`scrub.ts:46,47,125`) |
| **B430/B447** | token da rota pública atravessando o scrubbing | **não reabriu** — o delta não toca `/verificar`, `/p/[token]`, protocolo nem `shareToken`. `git diff dev..HEAD` só cita "protocolo" dentro de comentários e de nomes de script Python |
| **B373/B441** | corpo de erro do provedor vazando **por dentro** (`cause`) | **não reabriu** — `node scripts/check-provider-error-body.mjs` contra o HEAD pristino → exit 0, *"20 adapter(s) sem o padrão da B373"*. E `envelopeDoErro` não tem por onde: o adapter não entrega o corpo a quem chama |

Ganho colateral do delta: os dois `console.error("[signature] …", error)` viraram
`log.assinatura.error(…, error, { documentId })` / `{ entryId }` — os dois ids
estão na allowlist, e o `console.error` cru não passava por `scrubError`
nenhum. **É melhora, não regressão.**

### 7. O painel de lote como superfície de amplificação — 🟢 no servidor

Nenhuma action nova de assinatura: o lote chama `signProntuario`/`signDocument`,
que **re-checam tudo no servidor** (item 5 do caso positivo da 4.3). Autorização
não é delegada ao cliente em ponto nenhum. O laço é **sequencial**
(`for…of` com `await`), com trava de segundo acionamento no `ref`
(`loteRodando`, `signature-panel.tsx:219`) e não no estado — a forma certa, e o
docblock dela explica por quê.

⚠️ **Mas a mesma trava não foi aplicada aos botões individuais**
(`onSignDocument`/`onSignProntuario` usam `busy`, que é **estado**). Isso não é
achado próprio — é o caminho de alcance do **S1**.

### 8. Injeção, XSS, segredos, dependências — 🟢

- `git diff dev..HEAD` não tem **um** `$queryRawUnsafe`, `$executeRaw`,
  `dangerouslySetInnerHTML`, `eval(` ou `child_process`.
- Nenhum segredo: os dois únicos casamentos são `clientSecret: "segredo"` (uma
  fixture de teste) e uma asserção **negativa** (`not.toContain("CERTILLION_CLIENT_SECRET")`).
- Nenhum `NEXT_PUBLIC_` novo.
- **Nenhuma dependência nova** — `package.json` e `pnpm-lock.yaml` não estão no
  delta.
- As ferramentas Python do `.claude/` usam `subprocess.run` com **lista de
  argumentos** e sem `shell=True`. Sem injeção de comando.

### 9. Upload e SSRF — 🟢

`fetchObjectBytes` busca uma **URL pré-assinada gerada pelo nosso próprio
storage** a partir de uma chave que vem do nosso banco
(`signature.ts:245-250`). Nada de URL do usuário. O que sobe ao fornecedor são
os bytes do PDF que nós geramos.

### 10. Os 5 guards da raiz — 🟢, contra o HEAD **pristino**

```
[check-disabled-code]        exit=0  ✓ 857 arquivos
[check-fuso]                 exit=0  ✓ 6 exceções nomeadas
[check-provider-error-body]  exit=0  ✓ 20 adapters
[check-spec-tags]            exit=0  ✓ toda tag @spec: no título de um `it(`
[check-clinical-access]      exit=0  ✓ invariante 3
```

---

## 🔴 S1 — `signDocument` não tem trava de concorrência

**Onde**: `apps/web/lib/actions/signature.ts:585-650` (a ação inteira, pela
**ausência**) · `apps/web/lib/signature-attempt.ts:400-470` (`assinarComRetomada`).

### A prova (medida, não deduzida)

Duas `assinarComRetomada` **simultâneas** pelo mesmo alvo e o **mesmo**
`sourceSha256`, contra o Postgres de dev real, com o port dublê contando
chamadas ao passo que cobra:

```
RESULTADOS: fulfilled,fulfilled
UPLOADS: 2
COBRANCAS (requestSignature): 2      ← duas assinaturas ICP reais e cobradas
LINHAS: [{"status":"BAIXADA","transactionId":"TX-2"}]   ← UMA linha, e só o TX-2
```

A asserção `expect(cobrancas).toBe(1)` — que é literalmente o que a SPEC promete
— **reprovou**: `expected 2 to be 1`.

### Por que o unique não segura

O unique `(tenantId, targetKind, targetId, sourceSha256)` faz o que diz: impede
a **segunda linha**. `LINHAS` tem tamanho 1. Mas as duas requisições fazem
`abrir()` e **as duas leem `transactionId = null`** — porque nenhuma assinou
ainda. Daí em diante nada as separa: as duas sobem, as duas chamam
`requestSignature`, as duas cobram.

> O unique é a idempotência da **retentativa SEQUENCIAL** (falhei, tento de
> novo, retomo). Ele nunca foi — e não pode ser — a trava da **corrida
> SIMULTÂNEA**. São dois problemas, e o sprint resolveu um.

### O agravante: o `TX-1` some

A linha final guarda `TX-2`. O `TX-1` é uma assinatura **ICP-Brasil válida,
paga, existente no PSC** e **sem nenhum registro no nosso lado**. Consequências
em cadeia:

1. o médico paga 2 e o `AuditLog` grava 2 eventos `document.signed` com
   `signatureId` diferentes, mas `Document.signatureId` guarda só o último;
2. `SignatureAttempt` é declarada no `schema.prisma` como *"a fonte de verdade
   do CONSUMO do sprint 5 — não criar tabela de contagem separada"*. O controle
   de custo da 5.1 vai **subcontar sistematicamente**;
3. o `signedKey` é determinístico (`signed/{tenant}/{patient}/{doc}.pdf`), então
   a segunda gravação **sobrescreve o PDF assinado da primeira** no S3.

### A assimetria que fecha o diagnóstico

`signProntuario` **é protegido** — `tomarTravaDaAssinatura` é um `updateMany`
condicional atômico (`signature.ts:795-820`), e o caso
*"uma SEGUNDA assinatura concorrente é recusada, e com raio de ARTEFATO
@spec:AC-4.2.2"* **passa** na suíte do HEAD. `signDocument` **não tem nada
equivalente**: `grep signingStartedAt` não devolve uma linha sequer ligada a
`Document`.

### Como se alcança sem atacante nenhum

- **duas abas** — cenário que a própria SPEC nomeia no caso alternativo da 4.3
  (*"E se o prontuário estiver com `signingStartedAt` preenchido por outra
  aba"*). Eles previram a aba dupla e blindaram **um** dos dois tipos;
- **duplo clique no botão individual** — `onSignDocument` trava por `busy`, que
  é **estado**. O docblock do `loteRodando` explica, no mesmo arquivo, por que
  estado não segura: *"`setLoteEmCurso(true)` só vale no próximo render: dois
  cliques dentro do mesmo tick leem `false` os dois"*. A trava do `Button` não
  cobre `type="submit"` (B446, 13 botões medidos assim);
- **retentativa numa rede ruim**, com a primeira ainda em voo.

### Correção proposta

⛔ **Não** repetir a forma do prontuário no consumidor: uma trava em
`signDocument` deixaria `signProntuario` livre para chamar outra coisa, e é a
regra permanente (*a trava vai onde a decisão é tomada*). O lugar é **dentro de
`assinarComRetomada`**, que é por onde os dois passam — e aí a correção é de
**classe**, com o teste de que é: `signProntuario` passa a ter **duas** camadas
sem ninguém tocar nele.

A forma: **reivindicação atômica da linha antes do passo cobrado**, com a mesma
lógica de expiração que a `travaDaAssinatura` já tem (carimbo velho é tentativa
abandonada, não travada — predicado por negação, nunca lista de estados
mortos). Uma coluna `claimedAt DateTime?` em `SignatureAttempt` e um
`updateMany` condicional (`where: { id, OR: [{claimedAt: null}, {claimedAt: {lte: limite}}] }`)
imediatamente antes de `input.antesDeCobrar` — quem receber `count: 0` recusa
com raio de **artefato** (`item_recusado`), que é o que o lote já sabe tratar.

⚠️ E a trava que provar isso **afirma sobre o domínio**: os dois `targetKind`,
não só `DOCUMENT`. A propriedade é *"o passo cobrado é chamado no máximo uma vez
por (alvo × conteúdo), mesmo sob N chamadas simultâneas"* — verificável pela
**contagem de chamadas ao port**, sem olhar o fonte.

---

## 🟡 S2 — a trava do prontuário é liberada sem checar dono

**Onde**: `apps/web/lib/actions/signature.ts:830-838`.

```ts
tx.prontuarioEntry.updateMany({
  where: { id: entryId },                 // ← nenhum predicado sobre o carimbo
  data: { signingStartedAt: null },
})
```

O `finally` limpa o carimbo **seja de quem for**. Combinado com o predicado de
tomada (`OR: [{ signingStartedAt: null }, { signingStartedAt: { lte: limite } }]`),
a sequência é:

1. **A** toma a trava em `t0` e o provedor pendura;
2. em `t0+120s` o `comDeadline` de **A** rejeita, e **B** — legitimamente —
   rouba a trava vencida, carimbando `t1`;
3. o `catch` de **A** roda (log, `captureIssue`, possível `update` da sessão) e
   então o `finally` **apaga o carimbo de B**;
4. **C** encontra a entry livre, toma a trava e assina **em paralelo com B** —
   o S1, agora no prontuário.

**O que medi e o que não medi.** A ausência do predicado é fato de código,
citável e conferível por qualquer um. **A janela de corrida eu NÃO medi** —
exige >120 s de relógio e um escalonador cooperando. É por isso que está em 🟡 e
não em 🔴: não vou registrar como medido o que não medi.

**Correção**: condicionar a liberação ao carimbo que foi tomado —
`where: { id: entryId, signingStartedAt: agora }` (o `agora` já existe na
action, linha 918). Quem perdeu a trava não a devolve.

---

## 🟡 S3 — o teto de 20/5 min é em memória, e a app é serverless

**Onde**: `apps/web/lib/rate-limit.ts:6` (`const hits = new Map(...)`, escopo de
módulo) · `apps/web/lib/actions/signature.ts:180` (`TETO_DE_ASSINATURAS`).

**A pergunta do prompt era: isso invalida a defesa aqui?** Resposta medida:
**invalida metade dela, e a metade que sobra tem valor real.**

**O que o teto AINDA segura** — laço acidental e script ingênuo. Requisições
**sequenciais** (cada uma esperando a anterior) caem na mesma instância quente:
é o modo de falha da família **B67** (efeito na renderização vira laço infinito
de server action), e contra ele o `Map` funciona.

**O que ele NÃO segura** — sessão roubada disparando em **paralelo**. A Vercel
espalha requisições concorrentes entre instâncias, cada uma com o seu `Map`
zerado: o teto efetivo vira `20 × (nº de instâncias)`, que o atacante controla
pela concorrência. É dívida já registrada no `AGENTS.md`.

**O que limita o estrago, e isso é medição do código, não consolo**: a sessão
roubada só assina o que **aquele médico** criou ou aprovou (`doc.createdBy`,
`entry.approvedBy`) e que **ainda não está assinado** (`signatureStatus`,
`signedPdfKey`); e a retomada não recobra o mesmo conteúdo. O dano é limitado ao
número de artefatos pendentes daquele médico — não é "queima de crédito
ilimitada".

**Correção**: a troca já prevista (Upstash Redis, free tier). Manter a chave
`signature:sign:${userId}` para a troca ser de uma linha.

---

## 🟡 S4 — `signDocument` não tem deadline, e a Certillion não tem timeout

**Onde**: `packages/core/src/adapters/certillion-signature.ts:72` ·
`apps/web/lib/actions/signature.ts:850-858`.

Duas medições:

1. `SIGNATURE_TIMEOUT_MS = 120_000` é **declarado** no adapter e **nunca
   consumido dentro dele**. `grep` por `AbortSignal|timeout|signal:` em todo
   arquivo `*certillion*` de `packages/core/src/adapters/` → **zero
   ocorrências**. Nenhuma chamada HTTP ao fornecedor tem prazo próprio;
2. `comDeadline` é aplicado **só** em `signProntuario` (linha 1032).
   `signDocument` chama `assinarComRetomada` **cru**.

**Consequência**: provedor pendurado prende a server action até a plataforma
matar a função. O médico lê "sem resposta", retenta — e a retomada só o protege
se `registrarAssinatura` **chegou a gravar**. Se a função morreu entre
`requestSignature` voltar e a gravação, o `transactionId` se perde e a
retentativa **recobra**.

**Correção**: `comDeadline` também em `signDocument` (simetria), e —
preferencialmente — `AbortSignal.timeout(SIGNATURE_TIMEOUT_MS)` no `fetchFn` do
adapter, que é onde a decisão mora.

---

## 🟡 S5 — a suíte que prova a trava da corrida está vermelha no HEAD

**Medição** (`git show HEAD:apps/web/test/assinatura-trava-da-corrida.test.ts`,
rodada **isolada**): **19 passed · 5 failed**, e os 5 com a mesma mensagem:

```
A janela de edição encerrou. A correção entra como adendo.: expected false to be true
```

**Causa**: a fixture usa instante **absoluto** —
`signedAt: new Date("2026-08-29T11:50:00.000Z")` (linha 139) — contra a janela de
**30 min** do `prontuarioLock`. Passadas as 30 min daquele carimbo de parede, os
casos que dependem de "a edição na janela é aceita" viram vermelhos. É bomba de
relógio, e ela já explodiu.

**Por que isto é do gate de segurança e não só do CI**: uma das 5 vermelhas é a
**âncora anti-vácuo** — *"ÂNCORA: com o prontuário PARADO, a correção na janela é
aceita"*. Com a âncora vermelha, a verde ao lado
(*"com a assinatura EM VOO, a edição é recusada @spec:AC-4.2.2"*) **deixa de
distinguir** "recusada pela trava L1" de "recusada porque a janela de 30 min
fechou". O AC-4.2.2 passa **pelo motivo errado** — é a família *trava verde por
vácuo* do `AGENTS.md`.

⚠️ **Consequência para o `evaluator`**: contra o HEAD, **AC-4.2.2 e AC-4.2.3 não
podem ir para "provado"** hoje.

**Correção**: instante relativo (`new Date(Date.now() - 60_000)`) — que é
exatamente o que alguém já aplicou na árvore de trabalho durante esta
auditoria, sem estar commitado.

---

## 🔵 S6 — `errorDetail` grava o envelope, não o "JSON bruto"

A 4.1, item 6 do caso positivo, e a R13 do kit pedem *"o JSON bruto em
`errorDetail`"*. O código grava **o nosso envelope de 4 chaves**. Isso é a
decisão **certa** — trazer o corpo do fornecedor até aqui reabriria a B373/B441
por dentro — e está declarada como `Q7` no próprio arquivo.

Fica em 🔵 e não some do relatório porque **divergência entre SPEC e código não
pode morar só num comentário**: o `evaluator` precisa ver que o AC-4.1.6 foi
cumprido e o item 6 do caso positivo foi **conscientemente não cumprido**.

## 🔵 S7 — higiene da árvore

`AppData/` apareceu **não rastreado na raiz do repositório** durante a sessão
(diretório vazio, sem arquivos). Junto com `apps/web/test-results/` e duas
bancadas descartáveis de outros gates. Nada disso está no `.gitignore` — um
`git add -A` distraído leva tudo.

---

## ☠️ Erro do instrumento — e ele quase virou 🔴 falso

Registro porque é a classe dominante deste repositório.

**A árvore de trabalho estava sendo mutada por outro gate em paralelo** (o
`testar-sistema:discriminacao`), que injeta `throw new Error("ANCORA-A<n>")` em
arquivos de **produção**, um de cada vez. Peguei o rastro:

```
M packages/core/src/assinatura/falha.ts     → loteSegueApos: throw new Error("ANCORA-A3")
M packages/core/src/assinatura/trava.ts     → throw new Error("ANCORA-A4")
M apps/web/lib/signature-quota.ts
M apps/web/components/scribe/signature-panel.tsx
M apps/web/lib/signature-attempt.ts
```

**O que ele estragou na minha medição**:

1. `pnpm lint` reprovou com
   *"`codigo` is defined but never used — falha.ts:86"*. Sobre o HEAD isso é
   **falso**: `loteSegueApos` usa o parâmetro. O erro era da mutação;
2. a primeira execução de `RUN_DB_TESTS=1 pnpm --filter @repo/db test` (suíte
   inteira) devolveu 21 arquivos vermelhos com
   *"Can't reach database server"*. **Também não era o código**: DNS resolve
   (54.232.181.76) e o TCP 5432 conecta. É **saturação de conexão do Neon** por
   vitest paralelo — a família **B379**. Rodado o arquivo sozinho: **10/10
   verde**.

**Como isolei**: `git archive 31181c2 | tar -x` num diretório fora do repo, e os
5 guards da raiz rodados **lá**, contra o HEAD pristino — todos exit 0.

⚠️ **O que isto significa para quem ler este relatório**: as medições de **banco**
(RLS, sondas, PoC do S1) e de **guards** são contra o HEAD e estão limpas. A
medição do **`pnpm lint` completo** e da **suíte de `apps/web` inteira** eu
**não consegui fazer** numa janela limpa — a árvore não ficou limpa por tempo
suficiente em 60 tentativas. **Não estou afirmando que o `lint` da raiz passa no
HEAD**; estou afirmando que os 5 guards passam e que a única reprovação que vi
tinha causa medida na mutação alheia.

---

## O que o dono precisa saber, em 5 linhas

1. **O sprint promete "sem pagar duas vezes" e ainda paga duas vezes** — em
   documento (receita, atestado, pedido de exame), não em prontuário.
2. Basta o médico ter **duas abas abertas** ou dar um **duplo clique**: são
   duas assinaturas ICP reais, cobradas, e **não existe estorno** (não há
   sandbox no fornecedor).
3. **Nenhum dado de paciente está exposto** e **ninguém de fora consegue
   explorar isto** — é preciso estar logado como o próprio médico.
4. O prejuízo é limitado (cada documento pendente pode ser cobrado em dobro uma
   vez), mas o **controle de custo do próximo sprint vai contar errado**, porque
   a segunda cobrança apaga o registro da primeira.
5. **O conserto é pequeno e conhecido**: repetir, no lugar certo, a mesma trava
   que já foi construída para o prontuário — e ela passa a valer para os dois
   por construção.
