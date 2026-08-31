# Gate `testar-sistema:discriminacao` — sprint 5 da `SPEC-ICP-CERTILLION` (2ª rodada)

> ## 🟢 VEREDITO: APROVA — 30/30 mortas na bancada E na config do CI novo (100%), 0 sobreviventes, 0 equivalentes
>
> Os 5 sobreviventes da r1 (M10, M21, M23, M25, M27) morreram TODOS pelas
> sondas que a rodada de correção implantou como testes permanentes — cada
> kill NOMEADO abaixo, com o caso exato que reprovou. As 3 mutações NOVAS do
> portão do S1 (a INV-1 como garantia de servidor) também morreram, todas
> pelo mesmo par de casos da bancada de banco do web.
>
> **A lacuna de CI da r1 fechou MEDIDA**: com a B470 consertada (`079c5c0`),
> a suíte cheia do admin (1375 casos) roda com banco e a M22 — a
> sobrevivente-de-CI da r1 — morre com 4 vermelhos. Mortalidade como o CI
> roda: **30/30**, contra 19/27 (70,4%) da r1.
>
> Régua do sprint 4 (~92% com sobrevivente único equivalente): superada.

- **Contra**: `5320b95` (HEAD congelado da rodada de correção), worktree
  exclusiva `.claude/worktrees/agent-a610e75634dba57b9` (detached). Medido em
  30/08/2026.
- ⚠️ A worktree NASCEU de novo em `fe56ff5` (a mesma base errada da r1 —
  história antiga da SPEC-ASSISTENTE-IA). Checkout detached para `5320b95`
  antes de qualquer medição.
- **Isolamento provado por execução**: `SENTINELA-R2.txt` criado na worktree,
  ausente em `C:\Users\fabio\dev\medicine`, deletado. Worktree restaurada ao
  final (`git status --porcelain` vazio, HEAD `5320b95`); instrumentos
  (`rodada.sh`, `mut.pl`) e cópias de `.env` deletados.
- Árvore principal **não tocada**, salvo este arquivo. **`progress` não
  alterado.**

---

## 1. Papéis de banco — o que usei e o que recusei

| Superfície | Papel do PRODUTO na medição | Instrumento de fixture |
|---|---|---|
| `apps/web` (`podeAssinar` + actions) | **`zyma_app`** (`packages/db/.env`; a guarda do runner aborta sem ele) | `DIRECT_URL` (owner), só pelo cliente-instrumento das próprias bancadas |
| `apps/admin` (leituras) | `apps/admin/.env.local` (em dev o papel é owner/bypass — a bancada documenta que o que se prova é aritmética e janela; o BYPASSRLS de produção é conferido pelo arquivo de grants e, agora, pela âncora do CI) | idem |

Mesma decisão declarada da r1: os alvos só têm execução nas bancadas de banco,
que usam o owner como instrumento POR DESENHO. Nenhum `deleteMany({})` sem
`where`; nenhuma migration rodada; cópias de `.env` deletadas ao final.

⚠️ Registro de tropeço do instrumento (sem efeito no resultado): a primeira
rodada do subset do admin exportou a `DATABASE_URL` do `zyma_app` por engano —
7 casos vermelhos com TODOS os agregados em ZERO SEM ERRO. É a armadilha da
D113 medida ao vivo; o runner do admin passou a carregar o `.env.local` do
admin e a rodada foi remedida. (E duas mutações não casaram na 1ª tentativa
por CRLF — detectadas pelo `--numstat` vazio ANTES do teste, remedidas; a
rodada verde de mutação não-aplicada da M08 NÃO contou.)

## 2. Determinismo ANTES de medir (b1 = b2 = b_final, zero flaky)

| Suíte-alvo | b1 | b2 | pós-campanha |
|---|---|---|---|
| `@repo/contracts` subset (signature-quota + certillion-preco + entitlements) | 138/138 | 138/138 | 138/138 |
| `apps/web` subset (`signature-quota.db` + `assinatura-lote` + `assinatura-botao-individual`), `RUN_DB_TESTS=1` | 96/96 | 96/96 | 96/96 |
| `apps/admin` subset (`assinaturas-consumo.db` + 4 tsx), `RUN_DB_TESTS=1` | 39/39 | 39/39 | 39/39 |

Os +3/+4/+3 sobre a r1 (135/92/36) são exatamente as sondas implantadas: S1
(3 casos no contracts), M21+S1-action+A2+A4-view (4 no web), S3+S4+ordem (3 no
admin). ⚠️ A suíte INTEIRA do contracts (730 casos) rodou verde uma vez em
7,5 s — o timeout do `fuso.test.ts` › B352 da r1 **não reproduziu** nesta
rodada única; segue pré-existente e sem alegação de conserto. A suíte INTEIRA
do admin: 1375/1375 no pristino (o baseline da medição de CI, §5).

## 3. A campanha — as MESMAS 27 mutações da r1 + 3 novas do portão do S1

Uma por vez; aplicação conferida por `git diff --numstat` ANTES de cada rodada
e restauração por `git checkout --` conferida depois. Kill = subset vermelho;
sobreviver exigiria o subset INTEIRO verde (nenhuma mutação chegou lá).

### `packages/contracts/src/signature-quota.ts` — a decisão (10/10 mortas)

| # | Mutação | r1 | r2 | Quem matou |
|---|---|---|---|---|
| M01 | borda do teto: `lote <= restante` → `<` | 🟢 | 🟢 morta | 9 |
| M02 | afrouxa uma vaga: `restante + 1` | 🟢 | 🟢 morta | 12 |
| M03 | lote PARCIAL: libera se `restante > 0` | 🟢 | 🟢 morta | 44 |
| M04 | desliga a camada global no `restante` | 🟢 | 🟢 morta | 2 |
| M05 | precedência plano↔global invertida no `motivo` | 🟢 | 🟢 morta | 1 |
| M06 | borda do alerta: `>=` → `>` em 80% | 🟢 | 🟢 morta | 1 |
| M07 | alerta REMOVIDO (`return false`) | 🟢 | 🟢 morta | 2 |
| M08 | env inválida vira "sem teto" (fail-open) | 🟢 | 🟢 morta | 1 |
| M09 | guarda de lote inválido removida | 🟢 | 🟢 morta | 4 |
| **M10** | **clamp do `restante` removido** | 🔴 sobrevivia | 🟢 **MORTA** | **3 — o describe "consumo ACIMA do teto (sonda M10)"**, implantado em `e56fc71`: restante −3 barrado, lote 0 segue ok, overshoot global clampado |

### `packages/contracts/src/certillion-preco.ts` — o preço (6/6 mortas)

| # | Mutação | r1 | r2 | Quem matou |
|---|---|---|---|---|
| M11 | base 1000 em vez de 1024 (as duas constantes) | 🟢 | 🟢 morta | 1 |
| M12 | `floor` em vez de `ceil` no excedente | 🟢 | 🟢 morta | 2 |
| M13 | franquia da faixa SOMADA ao custo | 🟢 | 🟢 morta | 2 |
| M14 | borda da faixa: `<=` → `<` | 🟢 | 🟢 morta | 4 |
| M15 | `faltam` errado por 1 | 🟢 | 🟢 morta | 1 |
| M16 | franquia de transmissão sem multiplicar | 🟢 | 🟢 morta | 3 |

### `apps/web/lib/signature-quota.ts` — a fiação (5/5 mortas)

| # | Mutação | r1 | r2 | Quem matou |
|---|---|---|---|---|
| M17 | contagem por STATUS (INV-4) | 🟢 | 🟢 morta | 3 |
| M18 | borda do mês em UTC cru | 🟢 | 🟢 morta | 2 |
| M19 | global pela TABELA RLS-cega em vez da view (D113) | 🟢 | 🟢 morta | 2 |
| M20 | alerta só AO BATER, não aos 80% | 🟢 | 🟢 morta | 1 |
| **M21** | **janela por `updatedAt`** | 🔴 sobrevivia | 🟢 **MORTA** | **1 — "retentativa que cruza a virada NÃO devolve franquia (sonda M21)"** (`f12cd3f`): linha com `createdAt` agora e `updatedAt` no mês seguinte via SQL do instrumento |

### `apps/web/lib/actions/signature.ts` — o portão do S1 (3/3 mortas, ALVO NOVO)

| # | Mutação | r2 | Quem matou |
|---|---|---|---|
| N1 | reavaliação `podeAssinar(1)` REMOVIDA do portão | 🟢 morta | 2 — "a ACTION chamada DIRETO com o teto tomado é recusada no servidor (S1/INV-1)" + o 3º ato do caso A2 |
| N2 | recusa de franquia ENGOLIDA (o throw vira `return true`) | 🟢 morta | 2 — os mesmos |
| N3 | os DOIS call-sites voltam a `portaoDeAssinatura` (só rate limit) | 🟢 morta | 2 — os mesmos |

Os três mutantes morrem pelo par S1-action/A2 de `signature-quota.db.test.ts`:
o dublê do port LANÇA se `requestSignature` rodar, e a soma direta pelo dono
confirma que nada foi cobrado. É a INV-1 presa NO SERVIDOR, não no painel.

### `apps/admin/lib/business-data-access.ts` — as duas leituras (6/6 mortas)

| # | Mutação | r1 | r2 | Quem matou |
|---|---|---|---|---|
| M22 | `whereAtoCobrado` por STATUS (INV-4) | 🟢 bancada / ⛔ CI | 🟢 morta NAS DUAS configs | 4 (bancada) · **4 na suíte cheia como o CI novo roda** (§5) |
| **M23** | **janela do período em UTC cru** | 🔴 sobrevivia | 🟢 **MORTA** | **1 — "a linha de borda DESEMPARELHADA... (sonda M23)"** (`fa157df`): `expected +0 to be 1` em fevereiro |
| M24 | `OR` → `AND` na medição incompleta | 🟢 | 🟢 morta | 1 |
| **M25** | **precedência: o PLANO vence a exceção** | 🔴 sobrevivia | 🟢 **MORTA** | **1 — "plano E exceção no MESMO tenant: a exceção 3 vence o catálogo 700 (sonda M25)"**: T_S4 com Subscription CLINICA E override "3" |
| M26 | fail-closed → fail-open (teto desconhecido = ilimitado) | 🟢 | 🟢 morta | 1 |
| **M27** | **ordenação invertida** | 🔴 sobrevivia | 🟢 **MORTA** | **1 — "a tabela vem com o MAIOR consumidor primeiro (M27)"**: coluna não-crescente + T_A antes de T_B |

### Âncoras anti-vácuo — 5/5 mortas (nenhuma superfície é vazia)

`throw` no corpo: `decidirFranquiaDeAssinatura` (91) · `faixaDoVolume` (14) ·
`readKpisDeAssinaturas` (5) · `podeAssinar` (14) · **`portaoDeCobranca`
(thunk) (2)** — a âncora nova prova que a bancada EXECUTA o portão de verdade
(o conserto `5320b95` manteve o portão rodando nas bancadas de orquestração,
e este throw confirma que ele não foi dublado para longe).

### Sondas de refatoração — 3/3 sobrevivem (aqui, morrer seria a má notícia)

`Math.min` comutado · `lote <= restante` → `!(lote > restante)` · laço de
`faixaDoVolume` → `find()` — 138/138 verdes com as três aplicadas juntas. A
malha continua prendendo propriedade, não texto.

---

## 4. ⚖️ O desvio da M23 — VALIDADO

O Anexo C da r1 mandava o par **maio/junho** de 9999; o coder usou
**fev/mar**. A razão dele confere contra a fixture: a linha A5
(`9999-07-01T00:30Z` = 30/06 21:30 SP) mora em **junho de SP** — com o par do
anexo, "junho = 0" seria FALSO já no pristino (a A5 contaria), e a sonda
nasceria vermelha no código certo. O bimestre fev/mar de 9999 é vazio fora da
linha S3 (`9999-03-01T01:00Z` = 28/02 22:00 SP → fevereiro da clínica, março
do UTC; 9999 não é bissexto, 28/02 é o último dia).

Prova por execução, nas duas direções:
- **Verde no pristino**: 39/39 em b1, b2 e b_final.
- **Vermelha sob a mutação UTC**: `expected +0 to be 1` — fevereiro leu 0
  (a linha migrou para o março do UTC), exatamente a previsão escrita no
  próprio caso (`// M23: 0` / `// M23: 1`, asserção POR PERÍODO nos dois
  lados da fronteira).

E o cabeçalho da bancada foi CORRIGIDO: a afirmação falsa da r1 ("a fixture
reprovaria em UTC") virou o registro do cancelamento A4/A5 com a lição, e as
duas linhas ficaram porque prendem os literais das somas. Desvio aprovado.

## 5. ✅ A configuração do CI — medida de novo, e o delta

O yml novo (`079c5c0`) cria o `zyma_admin` ANTES do `migrate:deploy`, aplica o
allowlist do MESMO `grant-admin-write.sql` de produção, ancora a forma do
papel (conecta · BYPASSRLS sim · SUPERUSER não) e roda o admin com
`RUN_DB_TESTS=1` + `DATABASE_URL` do `zyma_admin`.

Reprodução local da config (suíte CHEIA do admin, com banco): pristino
**1375/1375**; com a M22 aplicada, **4 vermelhos** — a mutação da INV-4 no
painel, que sobrevivia como o CI da r1 rodava, morre como o CI novo roda.
Web (D83) e contracts seguem com banco no CI como antes — os kills de
M17–M21/N1–N3 e M01–M16 valem lá.

**Mortalidade nas duas configs: 30/30 (100%). Delta contra a r1: a config-CI
saiu de 19/27 (70,4%) para paridade total com a bancada.**

⚠️ Honestidade sobre o alcance: o yml tem ZERO execuções reais (nada foi
empurrado — o próprio commit declara). O que este gate mediu foi a config
REPRODUZIDA localmente (mesma flag, suíte cheia, banco presente); a prova do
provisionamento do papel no contêiner fica para o primeiro push.

## 6. Saúde da suíte e veredito de arquitetura (3 faixas)

| Faixa | Sinal medido | Leitura |
|---|---|---|
| 🟢 **Confortável** | Subsets: contracts 138 em ~1,4 s · web db 96 em ~64 s · admin subset 39 em ~10 s · admin cheia 1375 verde. Zero flaky em ~45 rodadas (b1=b2=b_final exatos). Mortalidade 100% nas duas configs. | A malha do sprint 5 discrimina; muito abaixo dos 10 min. |
| 🟢 **Resolvido da r1** | B470: o admin TEM banco no yml, e o preço medido da r1 (INV-4 sem rede de PR) sumiu — M22 morre na config do CI. | A decisão do dono virou paridade bancada↔CI. |
| 🟡 **Atenção** | O yml da B470 nunca rodou de verdade (nada no origin). | O primeiro push é a prova real do provisionamento; até lá o verde de CI é projeção. |
| 🟡 **Atenção** | `fuso.test.ts` › B352 (timeout sob carga da suíte cheia, r1) não reproduziu em 1 rodada — amostra pequena demais para declarar morto. | Manter o olho; se voltar, subir o timeout do caso ou isolá-lo. |

⛔ Carga, p95 e conexões não são deste gate (`testar-sistema:carga`).

## 7. O que este 🟢 não afirma

- Não certifica contra toda mutação possível — o catálogo é o da r1 (27) + 3
  do portão do S1, com 5 âncoras e 3 sondas de refatoração, todas executadas.
- Não mede o job REAL do CI (zero runs no origin) — mede a config dele
  reproduzida localmente, com a suíte cheia do admin.
- Kills conferidos por contagem de vermelhos e amostragem nomeada de
  `AssertionError` (todas as 5 sondas dos ex-sobreviventes + M23 em detalhe);
  não auditei explosão-vs-asserção um a um nos 30.
- Em dev o papel do admin é owner, não `zyma_admin` — a forma do papel de
  produção está ancorada no yml e no arquivo de grants, não nesta bancada.

## 🟢 VEREDITO: APROVA — 30/30 na bancada (100%) e 30/30 como o CI novo roda; os 5 sobreviventes da r1 mortos por sonda nomeada; desvio da M23 validado por execução; 0 equivalentes
