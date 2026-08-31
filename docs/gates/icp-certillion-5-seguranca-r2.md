# Gate `verificar-seguranca:full` — sprint 5 da `SPEC-ICP-CERTILLION` · RODADA 2

> Reteste do S1 da r1 (`icp-certillion-5-seguranca-r1.md`) após a rodada de
> correção, mais varredura de regressão do delta. Mesma composição: classe
> A+B, `dash` (NR-03) + `api` (NR-06), módulo `billing` (NR-06 + NR-07),
> `ISO-SEG` + `ISO-LGPD`.

| | |
|---|---|
| **Data** | 30/08/2026 (local, -03) |
| **Contra** | o **HEAD CONGELADO `5320b95`** de `feat/icp-s5-controle-de-custo` (`git rev-parse HEAD` = `5320b95a68f53c870fac59c939299c41b7db61b6`). Delta auditado: `649d8bf..5320b95` (6 commits, 10 arquivos, +701/−51) |
| **Modo** | SÓ-LEITURA — nenhuma edição de código; única escrita: este relatório |
| **Banco** | ⛔ Produção não tocada. Provas executadas em processo local e no banco de DEV (Neon dev, papéis `zyma_app`/owner de `packages/db/.env`), tenants sintéticos com limpeza própria da suíte |
| **Vazamento ativo?** | **Não.** Nada interrompeu a auditoria |

## Veredito

# 🟢 APROVA — S1 FECHADO, S3 fechado de quebra, zero 🔴, zero 🟡 em aberto

| # | r1 | r2 | Uma linha |
|---|---|---|---|
| **S1** | 🟡 | **✅ FECHADO** | A INV-1 virou garantia de SERVIDOR: `portaoDeCobranca` reavalia `podeAssinar(1)` no instante do ato cobrado, nas DUAS actions que cobram. Provado por execução: action chamada DIRETO com o teto tomado → recusa no servidor, **zero** chamadas ao passo cobrado, frase exata de `@repo/contracts` no cliente |
| **S2** | 🔵 | 🔵 **mantido** | Grant table-wide em `SignatureAttempt` — nenhum fato novo no delta; não reaberto, endurecimento continua registrado como opção |
| **S3** | 🔵 | **✅ FECHADO na régua da SPEC** | A janela caiu de "tamanho de um lote" (≤ 8) para "um ato em voo por corrida" — medida no A2 (estouro ≤ 1) e limitada por construção; a residual está declarada no docblock, honesta |

**Findings novos: nenhum.** Nenhuma regressão de segurança no delta.

---

## 1. S1 — fechado, com as quatro provas pedidas

### 1a. As duas actions que cobram passam pelo portão com a reavaliação

Únicos chamadores de produção de `assinarComRetomada` (grep no repo, fora de
teste): `apps/web/lib/actions/signature.ts:796` (`signDocument`) e `:1482`
(`signProntuario`). Ambos passam `antesDeCobrar: portaoDeCobranca(ctx)`
(`:806` e `:1492`); nenhum uso remanescente do portão antigo como
`antesDeCobrar`. O portão roda DENTRO de `tentarAssinar`
(`signature-attempt.ts:990`, agora com `await`), uma linha acima da chamada
que cobra (`requestSignature`) — a reavaliação é por ato (`podeAssinar(1)`),
serializada com a cobrança.

**Prova executável (rodada por mim, banco de dev):** `RUN_DB_TESTS=1
pnpm exec vitest run test/signature-quota.db.test.ts` → **18/18 verdes**
(68s), incluindo:
- **S1/AC-5.1.3**: `signDocument` — a action REAL, com `@repo/db`,
  `signature-quota`, `signature-attempt` e `rate-limit` reais, só o port
  dublado — chamada direto com o teto 5 tomado: `res.ok === false`,
  `cobrancas.assinar === 0` (o dublê de `requestSignature` LANÇA se rodar),
  soma direta do mês imóvel em 5.

### 1b. O erro de franquia não é engolido em nenhum catch do caminho

Caminho completo verificado linha a linha:
1. `portaoDeCobranca` lança `SignatureQuotaExceededError` (extends
   `DomainError`, code `signature.franquia_esgotada`) — `signature.ts:187`.
2. `tentarAssinar` faz `await input.antesDeCobrar()` — o throw atravessa (o
   `false` vira `SignatureRateLimitedError`; o throw, não).
3. O `catch` de `assinarComRetomada` (`signature-attempt.ts:865-934`) anota a
   linha (`registrarErro`, `.catch(() => undefined)` só na ESCRITA do
   registro, nunca no erro original) e **relança o erro original**
   (`throw error`, `:934`). `estado.cobrada` é falso → `manterAssinada`
   falso, `provaPerdida` falso → a trava do ato é liberada no `finally`.
4. O `catch` das actions (`signature.ts:852`, `:1642`) devolve
   `friendlySignatureError(error)` — e `DomainError` cai no `default` do
   switch (`:437-440`): mensagem **verbatim**.

A prova de que nada no meio remapeia: o teste S1 assere a frase **inteira**
chegando em `res.error`.

### 1c. A frase que chega ao cliente é a de contracts, sem detalhe interno

- Recusa de teto de PLANO → `mensagemDeTetoDoPlano`
  (`packages/contracts/src/signature-quota.ts:122`): "…Amplie o plano…" —
  asserida byte a byte no teste S1.
- Recusa de teto GLOBAL → `MENSAGEM_DE_TETO_GLOBAL_DE_ASSINATURAS` (`:98`):
  **não vende upgrade**, e a afirmação "a equipe já foi alertada" é verdade
  por ordem de código (o alerta de 80% dispara ANTES da decisão,
  `apps/web/lib/signature-quota.ts:180-194`).
- `ok: false` **sempre** carrega `mensagem` — união discriminada em
  contracts (`DecisaoDeFranquiaDeAssinatura`, `:147-149`), o compilador
  reprova recusa muda. O fallback `?? mensagemDeTetoDoPlano(1, 0)` no portão
  é inalcançável por construção (existe pelo tipo opcional da fronteira da
  server action).
- Nenhum env, host, stack ou id interno na frase; o não-`DomainError`
  continua caindo na genérica (conserto A4 do sprint 4, intacto).

### 1d. O rate limit continua funcionando — composição, não substituição

`portaoDeCobranca` = `rate()` **E** franquia (`signature.ts:221-236`):
`portaoDeAssinatura` (20/5 min) sobrevive como primeira metade; `false` dele
segue virando a frase de rate limit. A ordem (rate primeiro) é também a
defesa de custo — ver §3a.

### 1e. O desvio do coder (lançar em vez de devolver boolean) — VALIDADO

Meu esboço da r1 devolvia `rate() && (await podeAssinar(1)).ok` — e todo
`false` do portão vira `SignatureRateLimitedError` ("aguarde alguns minutos")
na orquestração. Para recusa de franquia isso seria (a) mentira de produto
(repetir não muda teto) e (b) frase da CLASSE errada — inclusive vendendo
"aguarde" onde a resposta certa é "amplie" (plano) ou "equipe alertada"
(global). Lançar `DomainError` com a frase de contracts preserva a classe da
recusa sem abrir vazamento (a mensagem é copy de produto, não detalhe
interno). **O desvio é melhor que o esboço** — aprovado.

---

## 2. S3 — fechado de quebra: garantido ou só medido?

**As duas coisas, e a distinção fica registrada:**
- **Por construção**: a reavaliação é por ato, dentro do `antesDeCobrar` — o
  estouro máximo é o nº de atos **em voo** na borda entre a contagem de cada
  um e a própria cobrança (era o tamanho de um lote, ≤ 8). Para um par em
  corrida: ≤ 1. O bound geral é "atos simultâneos − 1", limitado por médico
  pelo rate limit (20/5 min); não é serialização dura de banco (sem advisory
  lock) — e o docblock reescrito de `signature-quota.ts:94-110` declara
  exatamente isso, sem prometer mais do que entrega.
- **Por medição (A2, rodado por mim)**: duas `signDocument` simultâneas com 1
  vaga, **barreira no upload** (âncora anti-vácuo: o teste reprova se as
  execuções não chegaram a disputar) → cobradas ∈ [1, 2] (estouro ≤ 1), port
  e banco contam a MESMA cobrança, quem foi recusado levou a frase de
  FRANQUIA (nunca a do rate limit), e o TERCEIRO ato é recusado com zero
  chamadas ao passo cobrado.

Isso satisfaz a régua da SPEC ("estourar por 1 é aceitável, por 50 não") na
borda de par e mantém o pior caso teórico limitado e declarado. **S3
fechado**; se um dia o hard cap global precisar ser exato ao ato, aí é
serialização de banco — sprint próprio, não finding.

## 3. Regressão do delta — as quatro perguntas

### 3a. DoS barato pelo portão novo? Não

`podeAssinar(1)` (entitlements + 2 contagens em transação) só roda DEPOIS de
`rate()` passar — o custo extra de banco fica atrás do rate limit de 20/5 min
por médico autenticado. Sem amplificação anônima (a action exige sessão +
CRM + dono do documento antes do portão). O endpoint `podeAssinar` do painel
(pré-existente, "use server") não mudou nesta rodada. **Aceitável.**

Observação (não é finding): a recusa de franquia acontece DEPOIS do upload à
Certillion (que não cobra e não conta) — é o preço de o portão morar colado
ao ato cobrado, que é onde ele fecha a janela. Movê-lo para antes do upload
reabriria a corrida; o desenho está certo.

### 3b. O `DomainError` novo muda contrato de erro público? Não

O que atravessa a fronteira da action continua `{ ok: false, error: string }`
— o `code` novo (`signature.franquia_esgotada`) não é serializado ao cliente
(e `motivo` também não atravessa `podeAssinar`, de propósito — D158). A única
mudança visível é a frase nova de recusa, que é o próprio objetivo. O
`errorCode`/`errorDetail` da linha `SignatureAttempt` ganham o código novo —
dado interno, sem PHI.

### 3c. `ci.yml` (`079c5c0`): secrets e âncora do `zyma_admin` — 🟢

- **Zero secrets**: as únicas "senhas" (`postgres`, `zyma_ci`) são do
  Postgres **efêmero do job** (service container descartado ao fim); nenhum
  `secrets.*` novo, nenhuma credencial real.
- **Âncora certa e completa**: o passo "Conferir o papel do admin" CONECTA
  como `zyma_admin` e assere `rolbypassrls = t` (sem ele a leitura
  cross-tenant devolveria zero SEM erro — a armadilha do RLS) e
  `rolsuper = f` (senão o allowlist de GRANTs deixa de ser parede). Espelho
  invertido da âncora do `zyma_app`, que permanece (`PERIGO = f`).
- **Ordem certa**: o papel nasce ANTES do `migrate:deploy` — os grants
  condicionais (`IF EXISTS pg_roles`) das migrations não são pulados em
  silêncio. O allowlist vem do MESMO `grant-admin-write.sql` de produção
  (ponteiro, não cópia).
- ⚠️ Declarado pelo próprio commit: o yml tem **zero runs** (nada empurrado);
  sintaxe validada localmente, prova real no primeiro push. Registrado, não
  bloqueia — o gate mede código, e o risco de um yml quebrado é CI vermelho,
  não vulnerabilidade.

### 3d. As bancadas que "aprenderam o portão" (`5320b95`) afrouxaram algo? Não

As duas bancadas de orquestração (`assinatura-trava-da-corrida`,
`pdf-assinado-carrega-o-prontuario`) **não desligaram o portão**: deram aos
dublês de `@repo/db` o `signatureAttempt.count` (consumo = linhas com
`transactionId` do próprio mundo do teste — o ato cobrado de verdade) e a
view global vazia. O portão RODA em todos os 41 casos e passa por estar longe
do teto — nenhum `podeAssinar` mockado para `ok: true`, nenhuma asserção
removida. E as sondas do admin (`fa157df`) só APERTARAM: M23 (borda
desemparelhada por período — o cabeçalho que afirmava discriminação falsa foi
corrigido), M25 (exceção vence catálogo com plano presente), M27 (ordem da
tabela virou asserção).

---

## Reteste — executado por mim (não confiei no relato do coder)

| Prova | Resultado |
|---|---|
| `pnpm --filter @repo/contracts test` | **730 passed** (r1: 727 — +3 sondas M10 do clamp, incluindo overshoot global) |
| `vitest run` nas 3 bancadas de orquestração (web, dublês) | **79 passed** — o portão novo roda nelas sem barrar |
| `RUN_DB_TESTS=1 vitest run test/signature-quota.db.test.ts` (banco de dev, tenants sintéticos, limpeza da própria suíte) | **18 passed** — inclui S1 (action direta, frase exata, zero cobranças), A2 (corrida com barreira, estouro ≤ 1), M21 (`createdAt`, não `updatedAt`) e A4 (fronteira não vaza na view) |

Não rodei a mutação de discriminação (reaplicar o portão antigo) porque
exigiria editar código num gate só-leitura — mas o teste S1 assere
`cobrancas.assinar === 0` com um dublê que LANÇA ao cobrar e a frase exata da
recusa: sob o portão antigo o caso fica estruturalmente vermelho, e o commit
`f12cd3f` declara a discriminação medida por execução.

## Resumo executivo (para o founder)

O buraco da rodada passada está **fechado e provado**: agora é o servidor —
não a tela — quem confere o teto no exato instante em que a assinatura seria
cobrada. Forcei o caminho que um médico malicioso usaria (chamar a cobrança
por fora da tela, com o teto estourado) e o sistema recusou sem gastar um
centavo da credencial, com a mensagem certa ("amplie o plano" — nunca "tente
de novo"). Duas assinaturas disparadas no mesmo milissegundo na última vaga
estouram no máximo por 1 — o limite que a SPEC aceitou. Nenhum dado de
paciente em risco, nenhum acesso externo novo, e o CI passou a testar o
painel do admin com o mesmo papel de banco da produção. **Pode fechar o
sprint.**
