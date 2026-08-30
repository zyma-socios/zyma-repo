# 🟢 APROVA — gate `verificar-seguranca:full`, sprint 4 da `SPEC-ICP-CERTILLION` (rodada FINAL, r3)

> Delta auditado: **`437b3d6..a4e8b1e`** (~3.800 linhas de produção que o meu
> verde da r2 não cobria). Nenhum 🔴. Os dois 🟡 que permanecem (S3, S4) são os
> MESMOS da r2, com mecanismo intocado no delta — nenhum deles bloqueia pelo
> critério das duas colunas. Um 🔵 novo, fail-closed.

| | |
|---|---|
| **Data** | 30/08/2026, 00:15–00:25 (local, −03) |
| **Contra o quê medi** | HEAD **`a4e8b1e`** de `feat/icp-s4-assinar-de-verdade`, árvore limpa antes e depois (`git status --porcelain` vazio) |
| **Banco** | Neon **dev**, papel **`zyma_app`** — conferido na URL exportada (`zyma_app` presente, `neondb_owner` **0** ocorrências). ⛔ Produção não tocada |
| **Escrita** | ⛔ Nada fora de `docs/gates/`. Bancada inteira no scratchpad da sessão (`sonda-r3/`), mesma decisão e mesmo motivo da r2 — gates paralelos leem esta árvore |
| **Rodadas anteriores** | r1 reprovou (S1, cobrança dobrada); r2 aprovou contra `437b3d6` com N1 🟡 + S3/S4 🟡 + N2/N3/N4 🔵 |

---

## A régua

| # | Sev | Uma linha | Explorável por terceiro? | Expõe dado de paciente? |
|---|---|---|---|---|
| **N1 (r2)** | ✅ **fechado** | as 4 chaves entraram na allowlist e **passam com valor**, medido com âncora — o fio de reconciliação da F4 existe | — | — |
| **S3** | 🟡 mantido | rate limit em memória × serverless — `rate-limit.ts` **fora do delta**, mecanismo idêntico à r2 | não (exige sessão) | não |
| **S4** | 🟡 mantido | `signDocument` sem deadline; adapter Certillion sem `AbortSignal` — **fora do delta**. O `aoEstourar` novo melhora a TRAVA no estouro, não é timeout HTTP | não | não |
| **R1** | 🔵 **novo** | o furo do `scrubText` é MAIOR que o declarado: `transactionId` numérico de **10–11 dígitos** sai `[digitos-pessoais]` (o declarado era só Crockford-26) — e o exemplo do OpenAPI do fornecedor tem 9 dígitos. Fail-closed: perde o fio, não vaza nada | não | não |
| **N3 (r2)** | 🔵 mantido, raio alargado | a trava agora segura TAMBÉM a edição por até 600 s (era 120 s) — custo declarado no docblock, decisão do dono de 29/08 | não (exige sessão do dono) | não |
| **N2-doc (r2)** | 🔵 mantido | a recusa por trava ainda grava `signatureStatus: "ERRO"` no `Document` (`signature.ts:829-834`, intocado) | não | não |

**Nenhum achado é explorável por terceiro anônimo e nenhum expõe dado de
paciente.** As duas colunas ficam vazias na tabela inteira — é o que sustenta o
🟢.

---

## As seis perguntas do prompt, respondidas com medição

### 1. A trilha do órfão vaza algo? — **Não, medido por três instrumentos**

O metadata de `prontuario.signature_orphaned` carrega: `entryId`, `motivo`
(enum de 2 palavras), `provider`, `textoAtestado`/`textoAgora` (SHA-256 do
JSON do prontuário), `pdfKey`/`signedPdfKey` (chaves internas), `sourceSha256`,
`signatureId` (o `transactionId`), `tentativaId`, `statusDaTentativa`.
**Nenhum campo carrega conteúdo clínico nem nome de pessoa** — hashes são
one-way, ids são opacos.

- **minha sonda**: `clinicalFieldsPresent(réplica do metadata)` → `[]`, com
  âncora anti-vácuo (plantei `queixaPrincipal` e o detector acusou);
- **a suíte do sprint** (50/50): afirma a propriedade certa do B474 — o
  `textoAtestado` é o hash da versão **PAGA** (não o de agora), os dois lados
  saem **necessariamente diferentes**, e linha sem divergência **não se
  escreve**;
- **o caminho do dado**: a linha vai para `AuditLog` via `withTenant` (RLS de
  tenant) — tabela, não log. As DUAS únicas chamadas de log novas do delta
  (`log.assinatura.error`) passam `{entryId, motivo}` pelo `scrubContext`:
  `entryId` sai com valor, `motivo` sai `[removido]` (fora da allowlist —
  fail-closed; o enum completo está na linha do AuditLog, então nada se perde
  de verdade).

E a reconstrução do atestado (`reconstruirOAtestado`) lê o `contentHash` pelo
leitor de `clinical-access` com `CLINICAL_ACCESS_METADATA_ONLY` — não abre
segunda porta ao conteúdo (`check-clinical-access.mjs` exit 0).

### 2. A allowlist alargada — **as 4 chaves são opacas; o furo declarado NÃO mudou de risco, mas é maior do que o declarado (R1)**

Medido com âncora (sonda 6/6 + suíte do core 30/30):

```
transactionId "147169519" (exemplo do OpenAPI)  -> passa com valor
tentativaId   cuid                              -> passa com valor
targetKind    "PRONTUARIO"                      -> passa com valor
targetId      cuid                              -> passa com valor
ÂNCORA: contentHash / sourceSha256 /
        queixaPrincipal / patientName / motivo  -> [removido]  (fail-closed vivo)
```

`targetId` — o que na r2 deixei para decisão de quem mantém a lista — entrou
com a justificativa correta: ele É `entryId` ou `documentId`, que já estavam na
lista com o mesmo valor sob outro nome. Barrá-lo não protegeria nada.

**O furo declarado, medido nas duas formas:**

```
Crockford-26 (o declarado)     -> [protocolo]          fail-closed ✓
numérico 10 dígitos            -> [digitos-pessoais]   ← NÃO declarado (R1)
numérico 11 dígitos            -> [digitos-pessoais]   ← NÃO declarado (R1)
numérico  9 dígitos (o exemplo)-> passa                 a borda é exatamente 10
```

🔵 **R1**: o docblock declara só a forma Crockford-26, mas a forma **mais
provável** de engolir o fio é a numérica — o exemplo do fornecedor tem 9
dígitos e está a um dígito da borda. A direção é a segura (redige, nunca vaza),
e o caminho primário (gravação do `transactionId` no banco) não passa por ali —
só a linha de log do ramo `provaPerdida`. Correção descrita, não aplicada:
declarar a forma numérica no docblock e, se o fornecedor confirmar ids
numéricos longos, isentar as chaves enumeradas de id opaco dos DOIS padrões de
forma (`[protocolo]`/`[digitos-pessoais]`) mantendo os de credencial/PII — ou
logar com prefixo colado (`tx147...` não casa `\b\d{10,11}\b`). Decisão de quem
mantém a lista.

### 3. `transactionId` no nome do objeto S3 — **não expõe nem habilita enumeração**

O contraste que decide: a regra da casa (docblock do W1 em `documents.ts:195`)
proíbe o `verificationProtocol` em chave porque o protocolo é **capability** —
posse = acesso à rota pública. `transactionId` e `hashDoTexto` **não são
capability de nada**: não existe rota, pública ou privada, onde a posse deles
conceda acesso. A única porta ao objeto continua sendo a URL presignada
(600–900 s), emitida por action autenticada depois da checagem de dono — e isso
o delta não tocou.

- **quem lista o bucket** (credencial AWS de ops) já via `tenantId` + `entryId`
  e já podia abrir o CONTEÚDO — o nome novo acrescenta um id opaco do
  fornecedor e um hash one-way que já está impresso no rodapé do próprio PDF;
- **enumeração**: montar uma chave exige `entryId` (cuid) + SHA-256 + o id do
  fornecedor; e chave montada não serve sem presign;
- **injeção na chave**: `encodeURIComponent` é bijetivo (dois ids distintos
  nunca colidem — era o defeito do N8) e escapa `/`, então o id do fornecedor
  não cria segmento de caminho;
- **chaves antigas** continuam servidas pela coluna — nenhuma rota de leitura
  interpreta formato para AUTORIZAR (o parse de `hashDoTextoNaChaveDoPdf` só
  alimenta a trilha, e formato desconhecido → `null`, honesto).

### 4. O CAS do `icpSignedAt` — **não há vetor externo para forçar a divergência**

O `updateMany({ where: { id, contentHash: hashDoTexto } })` roda sob
`withTenant` (RLS `FOR ALL` + `WITH CHECK` + FORCE, medido na r2 e reconferido:
suíte RLS **10/10**). Quem consegue mudar `contentHash`:

- **outro tenant**: barrado pelo RLS (escrita cross-tenant = 0, r2);
- **mesmo tenant, outro usuário**: `editEntryWithinWindow` exige
  `can(memberRole, "prontuario", "approve")` **E** `denyIfNotAuthor` — só o
  autor;
- **o próprio autor, durante o voo**: a trava da edição recusa, e agora com o
  MESMO teto da trava da cobrança (`TRAVA_DA_EDICAO_MS =
  TRAVA_DO_ATO_COBRADO_MS`, alias e não cópia) — a janela de 8 minutos em que
  as duas travas discordavam **fechou** (suíte dos tetos verde; 50/50 na
  trava-da-corrida, incluindo "DEPOIS de a cobrança voltar, a edição continua
  recusada para TODA classe de erro");
- **o próprio autor, depois do teto** (processo morto + >10 min): consegue —
  e o CAS então **recusa o pouso**, escreve a trilha do órfão nomeando a
  assinatura paga, e o custo cai **nele mesmo** (a franquia dele, D58). Isso é
  o comportamento desenhado: correção do registro vale mais que o pouso, e a
  D75 manda declarar o órfão em vez de fingir.

Negar o pouso de assinatura **alheia** exigiria editar entry de outro médico —
barrado pelas duas primeiras linhas. Sem finding.

### 5. A fronteira achatada do `content` — **a projeção continua entregando `content: null`, medido em 4 casos**

A pergunta LGPD central do delta, e a sonda é independente da suíte do sprint
(dublê próprio que registra o `select` recebido):

```
METADATA_ONLY                       -> content === null, e o select NEM PEDE a coluna
                                       (âncora: contentHash veio — não foi o vazio passando)
com permissão                       -> content é o prontuário PLANO (.content.content undefined)
com permissão, coluna NULL          -> content === {} — null fica reservado a "não pode ler"
DISCRIMINAÇÃO: banco que DESOBEDECE
o select (linha legada/regressão)   -> content === null MESMO ASSIM, e
                                       clinicalFieldsPresent(entry) === []
```

O quarto caso é o que importa: mesmo que a primeira camada (o `select`
condicional) regrida, `splitClinical` — que o `?? {}` do `splitEntry` **não**
contorna, porque a decisão é `access.canReadContent ? content : null` — derruba
o conteúdo sozinho. E o único `as` restante mora em `splitEntry`, onde o
docblock o prende; `signProntuario` agora recusa `content: null`
**explicitamente antes do carimbo** ("Seu papel não permite ler o prontuário
para assiná-lo"), em vez de estourar no renderizador. Fiação conferida pela
suíte (`clinical-access-fiacao` + `pdf-assinado-carrega-o-prontuario`, 29/29
no lote) e `check-clinical-access.mjs` exit 0.

### 6. Os 🟡 anteriores e os precedentes — **nenhum voltou; nenhum piorou**

| ID | Estado no delta `437b3d6..a4e8b1e` |
|---|---|
| **S3** (rate limit em memória) | `apps/web/lib/rate-limit.ts` **fora do delta** (diff vazio). Mantido 🟡 pela mesma conta da r2 — o teto do estrago segue limitado pela trava do banco |
| **S4** (sem timeout HTTP) | `certillion-signature.ts` **fora do delta**; `comDeadline` continua só em `signProntuario` (linha 1420, única ocorrência); zero `AbortSignal`. ⚠️ O `aoEstourar` novo NÃO é timeout — é o aviso correto de que a espera acabou e a operação não, e ele **melhora** o lado dinheiro (a entry não destrava com assinatura em voo). O número (120 s) segue chutado — D78/A6 |
| **B441** (nome de paciente → Sentry) | não reabriu: o delta adiciona exatamente **2** chamadas de log, ambas `{entryId, motivo}`, sem PHI; Session Replay segue desligado |
| **B430/B447** (protocolo/token atravessando) | não reabriu: o delta não toca `/verificar`, `/p/[token]` nem a geração de protocolo — e a regra W1 que proíbe capability em chave S3 foi o meu contraste da pergunta 3 |
| **B373** (corpo de erro do provedor) | `check-provider-error-body.mjs` → exit 0 |

Do 🔵 N4 da r2 (travas automáticas que faltavam): o CI agora tem job de
`@repo/db` com Postgres 17 do runner e `RUN_DB_TESTS=1`, o `setup.ts` **falha
alto** quando `RUN_DB_TESTS=1` vem sem `DATABASE_URL` (eu mesmo tropecei nele
nesta rodada — o instrumento se recusando a fingir verde, funcionando), e o job
confere por sonda que o papel `zyma_app` **não** ignora RLS. As credenciais do
workflow são do Postgres efêmero do runner (`localhost`, morrem com o job) —
nenhum segredo real no YAML.

---

## O que medi, e com o quê

**Sondas independentes** (scratchpad `sonda-r3/`, config próprio com
`root = apps/web`, fora do repo — mesma mecânica da r2): **10/10** —
`s1-scrub-das-4-chaves` (6) e `s2-fronteira-do-content` (4).

**Suítes do sprint, rodadas por mim contra o HEAD:**

```
assinatura-trava-da-corrida.test.ts          50/50  (órfão, N4, N4-residual, CAS)
pdf-assinado-carrega-o-prontuario + fiacao
  + tetos-das-travas + rotulo-de-artefato    29/29
scrub.test.ts (@repo/core)                   30/30
assinatura-trava-da-corrida.db.test.ts        7/7   (Postgres real, isolado)
assinatura-resumo-do-lote.db.test.ts          9/9   (Postgres real, isolado)
signature-attempt.rls.test.ts (@repo/db)     10/10  (regressão RLS)
```

**Guards da raiz**: `check-clinical-access` · `check-disabled-code` ·
`check-fuso` · `check-provider-error-body` · `check-spec-tags` → **exit 0**
cada. Árvore limpa antes e depois. (Schema/migrations: **fora do delta** — a
medição de RLS/grants da r2 continua válida por construção, e a suíte de
regressão confirmou.)

---

## O que o verde NÃO afirma

1. **As duas abas de verdade contra a Certillion de verdade.** Sem sandbox no
   fornecedor, toda prova real custa uma assinatura ICP paga — segue sendo o
   único teste que exige mão e autorização do dono (item 5 da r2, inalterado).
2. **A forma real do `transactionId` do fornecedor.** Toda a análise do R1 e da
   pergunta 3 usa o exemplo do OpenAPI (`"147169519"`) e o contrato
   `type: string` livre. Se a forma real for outra, o R1 muda de tamanho (não
   de direção — a direção é sempre redigir).
3. **Produção.** As migrations do sprint continuam só em dev; subir código sem
   elas devolve o estado que a r1 reprovou. E o teto de 600 s agora vale também
   para a edição — o dono aceitou esse custo em 29/08, está no docblock.
4. **S4 continua com número chutado** (120 s, D78 em voo) e **S3 continua não
   valendo em serverless** — os dois 🟡 são dívida datada, não surpresa.
5. **Plataforma matando invocação abortada** (o único caminho de "abandono
   provocado" do N3): continua não medido, como declarado na r2.

## O que o dono precisa saber, em 5 linhas

1. As ~3.800 linhas novas **fecharam buracos de dinheiro, não abriram**: a
   assinatura só pousa sobre o texto que ela atesta, a paga que não pousa vira
   registro nomeado (não silêncio), e duas assinaturas do mesmo texto não se
   sobrescrevem mais.
2. **Nada disso é alcançável por gente de fora** e nenhum dado de paciente
   aparece em log, trilha ou nome de arquivo — hashes e códigos opacos, medido.
3. O fio de reconciliação contra a fatura da Certillion **agora existe** (era o
   meu 🟡 da r2) — com uma ressalva pequena e já anotada: se o código da
   transação vier como número de 10–11 dígitos, nosso filtro de privacidade o
   apaga do log por excesso de zelo. Duas linhas de conserto, sem pressa.
4. Um processo morto no meio de uma assinatura agora prende o prontuário
   (assinar E corrigir) por até 10 minutos — antes eram 2 para corrigir. Foi
   troca deliberada sua: paciência contra assinatura real duplicada.
5. Antes do go-live continuam os mesmos três da r2: migrations em produção,
   timeout real na chamada à Certillion (A6/D78) e rate limit que valha em
   serverless.
