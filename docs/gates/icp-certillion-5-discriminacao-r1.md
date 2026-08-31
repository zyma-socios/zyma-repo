# Gate `testar-sistema:discriminacao` — sprint 5 da `SPEC-ICP-CERTILLION` (1ª rodada)

> ## 🔴 VEREDITO: REPROVA — 5 sobreviventes, e QUATRO são lacunas reais provadas por sonda
>
> **Mortalidade na bancada local (config com banco): 22/27 — 81,5%.**
> **Como o CI roda (admin sem banco, B470): 19/27 — 70,4%.**
> A régua do sprint 4 fechou em ~92% com sobrevivente ÚNICO e equivalente;
> aqui nenhum sobrevivente é equivalente: os quatro principais foram provados
> distinguíveis POR EXECUÇÃO (sonda verde no pristino, vermelha sob a mutação),
> e um deles (`M23`) desmente uma afirmação escrita no docblock da própria
> bancada — a classe do `papel-nao-pode-afirmar-assinatura`, de novo.
>
> ⚠️ **O código de produção medido está CERTO em todos os 27 pontos** — nenhum
> mutante é o código real. É reprovação de MALHA: faltam 5 testes (4 sondas já
> prontas nos Anexos), não conserto de `lib/`.

- **Contra**: `5a36caa` (HEAD congelado do sprint), worktree exclusiva
  `.claude/worktrees/agent-a59423b0766960b92` (detached). Medido em 30/08/2026.
- Árvore principal **não tocada**, salvo este arquivo. **`progress` não alterado.**
- **Isolamento provado por execução**: arquivo sentinela criado na worktree,
  ausente em `C:\Users\fabio\dev\medicine`, deletado. Worktree restaurada ao
  final (`git status --porcelain` vazio, HEAD `5a36caa`).
- ⚠️ A worktree NASCEU em `fe56ff5` (base errada — história antiga da
  SPEC-ASSISTENTE-IA, `5a36caa` nem era ancestral). Checkout detached para
  `5a36caa` antes de qualquer medição.

---

## 1. Papéis de banco — o que usei e o que recusei

| Superfície | Papel do PRODUTO na medição | Instrumento de fixture |
|---|---|---|
| `apps/web` (`podeAssinar`) | **`zyma_app`** — guarda no runner aborta se a `DATABASE_URL` não contiver `zyma_app` | `DIRECT_URL` (owner), usado SÓ pelo cliente-instrumento que a própria bancada cria (overrides, soma direta de referência, limpeza com `WHERE`) |
| `apps/admin` (leituras) | **`zyma_admin`** via `apps/admin/.env.local` (a bancada documenta: em dev o papel é owner/bypass — o que se prova é aritmética e janela) | idem |

**Decisão declarada**: as r4–r6 recusaram exportar `DIRECT_URL`; aqui os alvos
do sprint têm execução SOMENTE nas bancadas de banco (`signature-quota.db`,
`assinaturas-consumo.db`), que usam o owner como instrumento interno POR
DESENHO — recusar seria medir a fiação com malha zero. `DIRECT_URL` nunca foi
`DATABASE_URL` de produto; as cópias de `.env` foram deletadas da worktree ao
final. Nenhum `deleteMany({})` sem `where`; nenhuma migration rodada.

## 2. Determinismo ANTES de medir (b1 = b2, zero flaky)

| Suíte-alvo | b1 | b2 |
|---|---|---|
| `@repo/contracts` subset (signature-quota + certillion-preco + entitlements) | 135/135 | 135/135 |
| `apps/web` subset (`signature-quota.db` + `assinatura-lote` + `assinatura-botao-individual`), `RUN_DB_TESTS=1` | 92/92 | 92/92 |
| `apps/admin` subset (`assinaturas-consumo.db` + 4 tsx), `RUN_DB_TESTS=1` | 36/36 | 36/36 |

⚠️ Pré-existente, FORA do escopo: na suíte INTEIRA do `@repo/contracts` (727
casos), `fuso.test.ts` › B352 estoura timeout sob carga paralela (10,9 s;
sozinho passa em 2,6 s) — idêntico nas duas rodadas cheias, nada do sprint 5.
O escopo foi restringido ao subset determinístico; kills em subset transferem
para toda suíte que o contenha. `tsc --noEmit` do contracts: exit 0 no pristino
(B423).

## 3. A campanha — 27 mutações de defeito

Uma por vez; restauração conferida por `git diff --numstat`/`--porcelain` após
cada rodada (duas mutações não aplicaram na 1ª tentativa por CRLF/duplicata —
detectado pelo `--numstat`, remedidas; nenhuma rodada verde de mutação
não-aplicada contou como sobrevivente).

### `packages/contracts/src/signature-quota.ts` — a decisão (16 mutações, 15 mortas)

| # | Mutação | Resultado | Quem matou |
|---|---|---|---|
| M01 | borda do teto: `lote <= restante` → `<` | 🟢 morta | 8 (grade {vagas}×{lote}) |
| M02 | afrouxa uma vaga: `restante + 1` | 🟢 morta | 10 (grade) |
| M03 | lote PARCIAL: libera se `restante > 0` | 🟢 morta | 42 (grade + INV-3) |
| M04 | desliga a camada global no `restante` | 🟢 morta | 2 (duas-camadas) |
| M05 | precedência plano↔global invertida no `motivo` | 🟢 morta | 1 ("quando as DUAS barram") |
| M06 | borda do alerta: `>=` → `>` em 80% | 🟢 morta | 1 (160/200 cravado) |
| M07 | alerta REMOVIDO (`return false`) | 🟢 morta | 2 |
| M08 | env inválida vira "sem teto" (fail-open) | 🟢 morta | 1 (B381) |
| M09 | guarda de lote inválido removida | 🟢 morta | 4 (entrada hostil) |
| **M10** | **clamp do `restante` removido** (`Math.max(0,…)` fora) | 🔴 **SOBREVIVE** (contracts E web db) | — |
| M11 | base 1000 em vez de 1024 (as duas constantes) | 🟢 morta | 1 |
| M12 | `floor` em vez de `ceil` no excedente | 🟢 morta | 2 |
| M13 | franquia da faixa SOMADA ao custo | 🟢 morta | 2 |
| M14 | borda da faixa: `<=` → `<` | 🟢 morta | 4 (grade de bordas) |
| M15 | `faltam` errado por 1 | 🟢 morta | 1 |
| M16 | franquia de transmissão sem multiplicar pelas assinaturas | 🟢 morta | 3 |

### `apps/web/lib/signature-quota.ts` — a fiação (5 mutações, 4 mortas)

| # | Mutação | Resultado | Quem matou |
|---|---|---|---|
| M17 | contagem por STATUS em vez de `transactionId` (INV-4) | 🟢 morta | 2 (fixture B453/M15: ERRO pagou) |
| M18 | borda do mês em UTC cru (meia-noite UTC, não SP) | 🟢 morta | 1 (AC-5.1.7, 31/08 22:30 SP) |
| M19 | global pela TABELA em vez da view (RLS-cega, armadilha D113) | 🟢 morta | 2 (disjuntor enxergou o zero calado) |
| M20 | alerta só AO BATER, não aos 80% | 🟢 morta | 1 ("antes de bater") |
| **M21** | **janela por `updatedAt` em vez de `createdAt`** | 🔴 **SOBREVIVE** (92/92 verdes) | — |

### `apps/admin/lib/business-data-access.ts` — as duas leituras (6 mutações, 3 mortas)

| # | Mutação | Resultado | Quem matou |
|---|---|---|---|
| M22 | `whereAtoCobrado` por STATUS (INV-4) | 🟢 morta NA BANCADA | 3 — ⛔ **sobrevive na config do CI** (§5) |
| **M23** | **janela do período em UTC cru** | 🔴 **SOBREVIVE** (36/36 verdes) | — |
| M24 | `OR` → `AND` na medição incompleta | 🟢 morta | 1 (B1 parcial) |
| **M25** | **precedência: o PLANO vence a exceção** | 🔴 **SOBREVIVE** | — |
| M26 | fail-closed → fail-open (teto desconhecido = ilimitado) | 🟢 morta | 1 (B teto 0) |
| **M27** | **ordenação invertida (menor consumidor primeiro)** | 🔴 **SOBREVIVE** | — |

### Âncoras anti-vácuo — 4/4 mortas (nenhuma superfície nova é vazia)

`throw` no corpo: `decidirFranquiaDeAssinatura` (88) · `faixaDoVolume` (14) ·
`readKpisDeAssinaturas` (4) · `podeAssinar` (11).

### Sondas de refatoração — 3/3 sobrevivem (aqui, morrer seria a má notícia)

`Math.min` comutado · `lote <= restante` → `!(lote > restante)` · laço de
`faixaDoVolume` → `find()`. A malha prende propriedade, não texto.

---

## 4. Os sobreviventes — TODOS provados, nenhum ⚪ equivalente

Cada sonda foi escrita, rodada VERDE no pristino e VERMELHA sob a mutação, e
removida com a restauração (texto integral nos Anexos — prontas para virar
teste permanente).

### 🔴 M10 — `restante` negativo quando o consumo passa do teto

Estado alcançável: teto REDUZIDO depois do consumo (downgrade/override
apertado) ou o overshoot de corrida que a própria SPEC admite. Sob a mutação,
`restante` sai **-3** (a tela exibiria folga negativa) e — pior — **lote 0
passa a ser RECUSADO** (`0 <= -3` é falso), invertendo o caso "trivialmente
ok". Sonda `[S1]`: `expected -3 to be +0`. Nenhum caso da grade exercita
`usado > teto`.

### 🔴 M21 — franquia LIBERADA além do teto quando a retentativa cruza a virada

`updatedAt` se move a cada retentativa/baixa (o docblock do produto declara o
porquê do `createdAt` — Q6 — mas nenhum teste o prende). Ato cobrado nascido
no mês corrente cuja linha é tocada após a virada: sob a mutação o consumo do
mês lê 0 e `podeAssinar(1)` **libera com o teto tomado** — dinheiro (INV-1).
As fixtures atuais não separam os dois campos porque inserem tudo "hoje".
Sonda `[S2]` (linha com `createdAt` = agora, `updatedAt` = mês seguinte via
SQL do instrumento): `expected true to be false`.

### 🔴 M23 — a janela UTC do painel sobrevive, e o docblock da bancada AFIRMA o contrário

O cabeçalho de `assinaturas-consumo.db.test.ts` diz: *"A FIXTURE DE FUSO
REPROVARIA EM UTC"*. **Falso — provado por execução**: as duas linhas de borda
se CANCELAM (A4 sai da janela UTC, A5 entra) em TODOS os agregados afirmados —
contagem 4→4, por-tenant 3→3, bytes 250k→250k, sem-medição 3→3. A bancada
mede a janela com resultante zero de discriminação. Sonda `[S3]`, assimétrica
de propósito (UMA linha de borda, dois períodos): `expected +0 to be 1`.
Mesma doença do `papel-nao-pode-afirmar-assinatura`: todos conferiram se o
número batia, ninguém se ele DISCRIMINAVA.

### 🔴 M25 — precedência exceção>plano nunca é exercitada nas leituras do admin

Nenhuma fixture tem PLANO e EXCEÇÃO no mesmo tenant (T_A tem override sem
Subscription — o fallback do mutante devolve o mesmo número). Em produção o
cenário é comum (o próprio T_TETO5 da bancada web: CLINICA + override 5). Sob
a mutação, o painel mostraria **700** com selo "por exceção" num tenant cuja
exceção diz **3**. Sonda `[S4]`: `expected 700 to be 3`.

### 🔴 M27 (menor) — ordem da tabela invertida, invisível para a malha

"Maior consumidor primeiro — é quem a credencial sente" é intenção declarada
em comentário e observável na tela, mas não é criterion da SPEC nem asserção
de teste (o tsx recebe linhas prontas por prop). Distinguível trivialmente;
sem sonda. Conserto de uma linha: asserção de ordem na bancada — ou decisão
explícita de que a ordem é livre (aí vira ⚪ e o comentário sai).

---

## 5. ⛔ A configuração do CI — medida, não argumentada

Rodado o subset do admin SEM `RUN_DB_TESTS` (como o CI roda, B470) com a M22
aplicada: **32 verdes, 4 skipped — a mutação da INV-4 no admin SOBREVIVE no
CI**. Toda a fiação nova de `business-data-access.ts` (M22–M27) tem rede SÓ na
bancada local. O sprint aceitou isso ao herdar a B470; este gate transforma o
aceite em número: **mortalidade como o CI roda: 19/27 (70,4%)** contra 22/27
(81,5%) da bancada. Já no web, o CI RODA com banco (D83) — os kills de
M17–M20 valem lá.

## 6. Saúde da suíte e veredito de arquitetura (3 faixas)

| Faixa | Sinal medido | Leitura |
|---|---|---|
| 🟢 **Confortável** | Subsets: contracts 135 em 1,6 s · web jsdom 78 em 15 s · admin jsdom 32 em 5 s · bancadas db na casa de dezenas de segundos. Zero flaky em ~40 rodadas (b1=b2 exatos). | Muito abaixo dos 10 min; medível e determinístico. |
| 🟡 **Atenção** | `fuso.test.ts` › B352 estoura timeout SÓ na suíte cheia sob carga (10,9 s vs 2,6 s sozinho) — pré-existente, 2/2 rodadas cheias. | Vai virar vermelho intermitente de CI um dia; subir o timeout do caso ou isolá-lo. |
| 🟡 **Atenção** | B470: `.db.test.ts` do admin fora do CI — agora com o preço MEDIDO (§5: INV-4 do painel sem rede de PR). | Decisão do dono: provisionar banco no job do admin, ou aceitar que a INV-4 do painel só tem prova local. |
| 🟡 **Atenção** | O cancelamento da fixture da M23 (§4) é um padrão: fixture simétrica anula a própria discriminação. | Regra candidata para a SPEC/AGENTS: caso de borda de janela entra DESEMPARELHADO ou com asserção por período. |

⛔ Carga, p95 e conexões não são deste gate (`testar-sistema:carga`).

## 7. O que este 🔴 não afirma

- **Nada aqui diz que o produto calcula errado** — os 27 pontos medidos estão
  certos no código real; as lacunas são de MALHA (testes que faltam).
- Não certifica contra toda mutação possível — o catálogo é o planejado (27 +
  4 âncoras + 3 sondas de refatoração), todas executadas, nenhum teto cortou.
- Não mede o job real do CI — a "config do CI" do §5 foi reproduzida
  localmente (sem `RUN_DB_TESTS` no admin).
- Vermelhos das kills conferidos por contagem e amostragem de `AssertionError`
  (sondas e casos citados); não auditei explosão-vs-asserção um a um nos 22.

## O caminho do 🟢 (a próxima rodada)

Implantar as 4 sondas dos Anexos como testes permanentes (S1 no contracts;
S2 no `signature-quota.db`; S3/S4 no `assinaturas-consumo.db` — S3 pede UMA
linha de borda desemparelhada na fixture; S4 pede Subscription no T_A ou um
tenant novo) + decidir a M27 (asserção de ordem OU declarar ordem livre).
Com os cinco, a projeção é 27/27 na bancada — e sobra a decisão da B470.

---

## Anexo A — `[S1]` (contracts, sonda da M10)

```ts
it("[S1] restante nunca e negativo, e lote 0 segue trivialmente ok", () => {
  const d = decidirFranquiaDeAssinatura({
    lote: 1, usadoNoTenant: 8, tetoDoTenant: 5, usadoGlobal: 0, hardCap: 1000,
  });
  expect(d.ok).toBe(false);
  expect(d.restante).toBe(0); // M10: -3
  const zero = decidirFranquiaDeAssinatura({
    lote: 0, usadoNoTenant: 8, tetoDoTenant: 5, usadoGlobal: 0, hardCap: 1000,
  });
  expect(zero).toEqual({ ok: true, restante: 0 }); // M10: recusa o lote vazio
});
```

## Anexo B — `[S2]` (web db, sonda da M21)

Tenant novo com override `max_signatures_per_month = 1`; UMA linha cobrada
inserida pelo INSTRUMENTO (owner) com `createdAt = agora` e
`updatedAt = dia 1 do mês seguinte 12:00Z` (SQL cru — o `@updatedAt` do client
não participa); `podeAssinar(1)` com cap global folgado:

```ts
const r = await podeAssinar(1);
expect(r.ok).toBe(false);   // M21 le 0 pelo updatedAt e LIBERA
expect(r.restante).toBe(0);
```

## Anexo C — `[S3]`/`[S4]` (admin db, sondas da M23 e da M25)

```ts
// [S3] — UMA linha de borda, sem par para cancelar:
// 9999-06-01T01:00Z = 31/05 22:00 SP -> MAIO da clinica, junho do UTC.
const maio  = await readKpisDeAssinaturas({ adminUserId: "adm", periodo: "9999-05" });
const junho = await readKpisDeAssinaturas({ adminUserId: "adm", periodo: "9999-06" });
expect(maio.assinaturas).toBe(1);  // M23: 0
expect(junho.assinaturas).toBe(0); // M23: 1

// [S4] — tenant com Subscription plan CLINICA (catalogo 700) E excecao "3":
const s4 = linhas.find((l) => l.tenantId === T_S4);
expect(s4?.teto).toBe(3);          // M25: 700
expect(s4?.porExcecao).toBe(true);
```

## 🔴 VEREDITO: REPROVA — 22/27 na bancada (81,5%), 19/27 como o CI roda (70,4%); 4 lacunas reais provadas por sonda + 1 menor; 0 equivalentes
