# 🟢 APROVA — Gate `testar-sistema:features` — sprint 5 da `SPEC-ICP-CERTILLION` (r2)

- **Data**: 30/08/2026 (madrugada de 31/08)
- **Alvo**: branch `feat/icp-s5-controle-de-custo`, **contra: `5320b95`** (HEAD
  congelado, confirmado por `git rev-parse HEAD`)
- **Delta auditado**: `5a36caa..5320b95` (r1 foi contra `5a36caa`) — rodada de
  correção S1/A2/A4/M10/M21/M23/M25/M27/B470 + os 4 commits de UI da worktree
  do design + os relatórios r1
- **Placar**: **16 🟢 · 0 🔴 · 0 🟡 · 1 ⏸️ = 17** (o ⏸️ segue sendo o
  `AC-5.2.9:manual`, 375px em navegador real — ninguém o executou)
- **Gate SÓ-LEITURA**: nenhuma linha fora deste arquivo. `git status` ao fim:
  este `.md` + o `icp-certillion-5-seguranca-r2.md` do gate irmão (não é meu).

> **O que este 🟢 delimita — exatamente isto, nada mais:**
> 1. r2 é DELTA + re-execução: os criteria cujo objeto o delta NÃO tocou
>    **herdam a auditoria de asserção da r1** e foram RE-EXECUTADOS (as 3
>    suítes inteiras, verdes); os 5 tocados foram re-auditados linha a linha.
> 2. **A bancada compartilhada produziu 2 execuções vermelhas ANTES da verde**
>    (runs 1 e 2 do admin) — causa MEDIDA e externa ao sprint: outra sessão de
>    gate rodando suítes no MESMO banco de dev (evidência em §3, achado A6).
>    O veredito se sustenta no run 3, com a bancada comprovadamente quieta.
> 3. **B470 está consertado no `ci.yml` mas tem ZERO runs** (nada foi empurrado
>    ao origin): a auditoria aqui é estática — a prova de execução do CI fica
>    pendente do primeiro push.
> 4. AC-5.2.9 continua ⏸️ manual-pendente, como na r1.

---

## 0. Linha de base contra `5320b95` — contagens COLETADAS e exit codes REAIS

Suítes SEQUENCIAIS (regra do achado A1 da r1). Exit codes sem pipe
(`> log 2>&1; echo $?`).

| Suíte | Resultado | Δ vs r1 | Exit |
|---|---|---|---|
| `@repo/contracts` | 30 arq / **730 passam** | +3 (sondas M10) | **0** |
| `apps/web` INTEIRO (`RUN_DB_TESTS=1`, `DATABASE_URL` do **`zyma_app`** de `packages/db/.env` — nunca a DIRECT_URL, B443) | 141 arq / **2193 passam, 1 skipped** | +4 (S1, corrida A2, delta-view A4, M21); `signature-quota.db` = **18/18** (era 14) | **0** |
| `apps/admin` INTEIRO (`RUN_DB_TESTS=1`) — **run 3, bancada quieta** | 91 arq / **1375 passam** | +4 (M23, M25, M27, bancada do gate de design) | **0** |

O 1 skipped do web é o MESMO `it.skipIf` conhecido de outra SPEC (r1 §0).
Nenhum caso do sprint 5 skipped.

**Os runs vermelhos do admin, medidos e explicados (não escondidos):**

| Run | Resultado | Exit | Diagnóstico |
|---|---|---|---|
| 1 | 2 failed / 1373 passed — `suspensao-reconciliacao` (timeout 5 s) e `ia-leitura.db` (3 orgs **apareceram entre duas leituras** do mesmo teste) | 1 | Nenhum dos dois é do sprint 5; nenhum foi tocado pelo delta. Os 2 arquivos isolados em seguida: **24/24, exit 0**. |
| 2 | 3 failed / 1372 passed — **M23, M25, M27 do próprio sprint 5**: as fixtures `bancada9999_%` sumiram NO MEIO do arquivo (casos 1–4 verdes, 5–7 sem dados) | 1 | Fixtures varridas por um `limpar()` CONCORRENTE — ver A6. |
| 3 | **1375/1375** com a bancada monitorada quieta por 2 min antes (poll de `pg_stat_activity`, zero atividade estrangeira) | **0** | O run que sustenta o veredito. |

A causa dos runs 1–2 não é palpite: `pg_stat_activity` no meio da rodada
mostrou conexões `zyma_app` de OUTRA sessão executando exatamente as queries da
suíte web (`signature_monthly_consumption`, `PlanEntitlement`, deletes de
`organization`) **depois de o meu run web ter terminado** — e ao fim da rodada
apareceu o `icp-certillion-5-seguranca-r2.md` de um gate irmão rodando em
paralelo. Vermelho falso por colisão entre SESSÕES, a classe A1 ampliada (A6).

### Os quatro comandos do fechamento, NA ORDEM (test antes de build — B448)

| # | Comando | Evidência | Exit |
|---|---|---|---|
| 1 | `pnpm lint` | 4 travas pré-turbo frescas (inclui `check-spec-tags` verde) + turbo **7/7** (o `admin:lint` do AC-5.2.8 dentro) | **0** |
| 2 | `pnpm check-types` | 8/8 | **0** |
| 3 | (testes — acima) | 3 suítes exit 0 | **0** |
| 4 | `pnpm build` | 1ª passada 4/4 exit 0 (3 cached); repetido com `--force`: **4/4, 0 cached**, exit 0. Portas 3000–3002 conferidas LIVRES antes | **0** |

### Re-mapa de tags POR ARQUIVO (pergunta 1 da rodada)

**Nenhum criterion perdeu teste; nenhuma tag pousou em arquivo errado.** Os 9
arquivos da r1 mantêm as tags; o delta ACRESCENTOU:

| Arquivo | Tags novas |
|---|---|
| `apps/web/test/signature-quota.db.test.ts` (14→18 casos) | 5.1.3 +2 (action direta S1; corrida na borda A2) · 5.1.7 +1 (delta-zero da view, conserto do A4) · M21 **sem tag, correto** (sonda além da SPEC) |
| `packages/contracts/src/signature-quota.test.ts` (+3) | sondas M10 **sem tag, correto** |
| `apps/admin/test/assinaturas-consumo.db.test.ts` (4→7) | 5.2.4 +1 (M23) · 5.2.7 +1 (M25) · M27 sem tag (sonda de ordem) |
| `apps/admin/test/assinaturas-bancada.gate.test.tsx` (novo, 1 caso) | **zero tags — correto**: é instrumento do gate de design, não reivindica criterion |

`check-spec-tags` verde no lint confirma que toda tag está em título de caso.

---

## 1. Os criteria — herdados vs re-medidos

**Herdados da r1 (11)** — objeto não tocado pelo delta, testes re-executados
verdes nas suítes acima: AC-5.1.1, AC-5.1.2, AC-5.1.4, AC-5.1.6, AC-5.1.8,
AC-5.2.1, AC-5.2.2, AC-5.2.3, AC-5.2.5, AC-5.2.6, AC-5.2.8 — todos 🟢
(auditoria de asserção na r1 §1, que este relatório referencia sem repetir).

**Re-medidos (5)** — o delta tocou o objeto ou o teste:

| # | Veredito | O que mudou e o que auditei na asserção nova |
|---|---|---|
| **AC-5.1.3** | 🟢 **reforçado** | O criterion ganhou a garantia de SERVIDOR (S1/INV-1): `portaoDeCobranca` reavalia `podeAssinar(1)` DENTRO do `antesDeCobrar`, uma linha acima da chamada que cobra, e a recusa de franquia LANÇA `DomainError` com a frase de `@repo/contracts` (nunca a do rate limit). O teste novo chama a **ACTION de verdade** (`signDocument`) com módulos reais (banco, entitlements, quota, orquestração, rate-limit; dublado só o que não existe num runner: sessão, storage, observabilidade — e o PORT, a fronteira paga). Asserções sobre o objeto certo: `res.error` = a frase INTEIRA cravada como literal; contador no `requestSignature` do dublê (o passo que COBRA) `= 0`; e soma direta pelo dono antes/depois `= 5` (fonte independente). O dublê é honesto: `requestSignature` LANÇA se tocado. E a corrida do A2 entrou no mesmo criterion — ver A2 em §3. |
| **AC-5.1.5** | 🟢 **re-validado** | Testes inalterados (3 no banco + 2 em contracts, re-executados verdes). O objeto mudou: o docblock de `signature-quota.ts` que proibia o segundo ponto de contato foi reescrito (a decisão do dono de 30/08 o autorizou) e o portão do S1 agora também fecha a janela do disjuntor GLOBAL para o tamanho de UM ato. Nada no delta enfraquece as duas camadas separadas nem o alerta de 80% — `decidirFranquiaDeAssinatura` intocada. |
| **AC-5.1.7** | 🟢 **reforçado** | O A4 da r1 foi consertado do jeito proposto: caso novo com tenant DEDICADO (`T_VIEW`) e período isolado (9999-08/9999-09) — a linha-fronteira `9999-09-01T01:30Z` (= 31/08 22:30 SP) tem de aparecer em `9999-08` **e o delta de `9999-09` tem de ser ZERO**. Uma view em UTC cru inverteria os DOIS números — agora a asserção discrimina de verdade (na r1, `>= 2` num agregado com ~74 linhas não discriminava). Bônus M21 (sem tag): retentativa com `updatedAt` no mês seguinte NÃO devolve franquia — a janela é por `createdAt` (Q6), inserida por SQL cru porque o `@updatedAt` do client não deixaria. |
| **AC-5.2.4** | 🟢 **reforçado** | A sonda M23 virou permanente e com a régua certa: o cabeçalho da bancada foi CORRIGIDO para admitir que as linhas A4/A5 se cancelavam nos agregados (o que a r1 e o próprio arquivo afirmavam errado), e a discriminação agora vem da linha de borda DESEMPARELHADA (S3, `9999-03-01T01:00Z` = 28/02 22:00 SP) asserida POR PERÍODO nos dois lados: fevereiro `= 1`, março `= 0` — sob janela UTC os números invertem. Fixture num bimestre vazio, sem par para se cancelar. |
| **AC-5.2.7** | 🟢 **reforçado** | A sonda M25 virou permanente com a fixture que faltava: tenant com **plano (CLINICA, catálogo 700) E exceção (3) JUNTOS** — sob a mutação de precedência o painel mostraria 700 com selo "por exceção". Asserção com âncora dupla: `plano = "CLINICA"` (o plano EXISTE e diz 700) e `teto = 3` + `porExcecao = true`. Período isolado (`9999-04`) para não contaminar os literais. De quebra, M27: a ordem "maior consumidor primeiro" deixou de ser comentário e virou asserção de não-crescimento com dois valores distintos garantidos pela fixture. |

**AC-5.2.9** | ⏸️ | `:manual` — 375px em navegador real segue sem execução
humana. Não invento veredito.

---

## 2. Auditoria do resto do delta (o que não é criterion)

- **`7febbb7` (produção)**: o `antesDeCobrar` virou `boolean | Promise<boolean>`
  com `await` no único ponto de gasto; recusa de franquia sobe ANTES de
  `estado.cobrada` — a linha vira `ERRO` sem `transactionId`, que a INV-4 não
  conta. Coerente com os testes que o provam.
- **Bancadas de orquestração (`5320b95`)**: `assinatura-trava-da-corrida` e
  `pdf-assinado-carrega-o-prontuario` aprenderam o portão HONESTAMENTE — o
  dublê responde a contagem real do mundo do teste (linhas com `transactionId`)
  e a view devolve 0, longe de qualquer teto: o portão RODA e não barra
  bancadas que medem outra coisa. Não é dublê que afirma a conclusão — quem
  prova o portão é o `.db.test.ts` com módulos reais.
- **`079c5c0` (B470, ci.yml)**: auditoria ESTÁTICA aprovada — (a) o papel
  `zyma_admin` nasce ANTES do `migrate:deploy` (os grants condicionais em
  `IF EXISTS (pg_roles…)` das migrations não são mais pulados em silêncio);
  (b) o allowlist vem do MESMO `grant-admin-write.sql` de produção (ponteiro,
  não cópia); (c) âncora invertida: conecta, `BYPASSRLS = t`, `SUPERUSER = f`;
  (d) `RUN_DB_TESTS: "1"` e `DIRECT_URL` estão no env do JOB (linhas 163–177)
  — o passo do admin só sobrepõe a `DATABASE_URL`, a flag é herdada (conferido:
  o nome do passo diz "com RUN_DB_TESTS=1" e o env do job sustenta).
  **Zero runs** — ver A5 em §3.

---

## 3. Status dos achados A1–A5 e o achado novo

| # | Status | Detalhe |
|---|---|---|
| **A1** (🟡 r1) | **Confirmado e AMPLIADO → A6** | A regra "sequencial na MINHA orquestração" não basta: esta rodada rodou tudo sequencial e ainda assim colheu 2 runs vermelhos por colisão com OUTRA SESSÃO de gate no mesmo banco. Vira regra no fechamento (não é meu) — mas com o escopo ampliado do A6. |
| **A2** (🔵 r1) | **✅ Endereçado e verde** | O caso alternativo da corrida virou teste com **barreira real** (as duas execuções se esperam no upload — `chegaram = 2` é asserido, a âncora anti-vácuo contra corrida em série por acidente), régua da SPEC (cobradas ∈ [1,2] com teto 1 — estouro ≤ 1), reconciliação port ⟷ banco (`cobradasPeloPort.length = cobradas` — nenhuma cobrança evapora) e o TERCEIRO ato recusado com zero chamadas ao passo cobrado. Executado: verde em 5,5 s. |
| **A3** (🔵 r1) | **Aberto** | Teto de plano/override = 0 segue sem caso nomeado em contracts (as sondas M10 usam teto 5). Risco baixo, mesmo raciocínio da r1. |
| **A4** (🔵 r1) | **✅ Endereçado e verde** | O conserto é exatamente o delta-zero proposto (§1, AC-5.1.7). A ressalva da r1 morre. |
| **A5** (🔵 r1) | **Consertado no yml, execução pendente** | B470 fechada por decisão do dono; auditoria estática em §2. Nenhum run do workflow existe (dev está ~local, nada empurrado): o primeiro push ao origin é quem prova o job de verdade — até lá as metades de banco do admin têm prova de bancada + auditoria estática do CI. |
| **A6** | 🟡 **NOVO** | **A bancada compartilhada não suporta duas sessões de gate simultâneas — e as fixtures do sprint agravam.** Medido: run 2 do admin perdeu as fixtures `bancada9999_%` NO MEIO do arquivo (casos 1–4 verdes, 5–7 sem dados) porque o `limpar()` de `assinaturas-consumo.db.test.ts` deleta por **LIKE global** (`targetId LIKE 'bancada9999_%'`, `slug LIKE 'bancada-9999-%'`), não por id de run — dois executores do mesmo arquivo se aniquilam. `pg_stat_activity` flagrou a outra sessão (queries da suíte web sob `zyma_app` depois do meu run web terminar) e o relatório `icp-certillion-5-seguranca-r2.md` dela materializou no fim. Idem run 1: `ia-leitura.db` viu 3 orgs nascerem ENTRE duas leituras do mesmo caso, e `readOrganizations` lista o banco INTEIRO. **Dois consertos possíveis, um basta**: (a) procedimento — um gate com banco por vez na bancada (a regra A1 ampliada: vale entre sessões, não só dentro de uma); (b) técnica — namespace único por run nas fixtures (prefixo com `randomUUID()` no LIKE) e asserções de listagem por conjunto conhecido, não por snapshot do banco. O (a) é regra de fechamento; o (b) é proposta ao coder dono dos testes. |

---

## 4. Veredito de arquitetura — 3 faixas, com o dado

**Confortável** — inalterado da r1, com os números novos:

- **Suíte**: contracts 5,3 s (730) · web 171 s (2194; o custo segue sendo RTT
  do Neon, os 2 casos novos de action custam 2,7 s e 5,5 s — a corrida com
  barreira é o caso mais caro e ainda assim < 6 s) · admin 62–79 s (1375).
  Total sequencial ~4,1 min — folga sob o teto de 10 min.
- **Flakiness**: ZERO flake intrínseco medido — todo vermelho da rodada tem
  causa externa identificada e reproduzida por evidência (A6), e o run com
  bancada quieta foi 100% verde na primeira tentativa. A suíte do sprint 5 em
  si passou 3× no web (dentro do run) e 2× no admin (runs 1 e 3).
- **Banco/volumetria**: nada mudou desde a r1 — o portão do S1 acrescenta 1
  reavaliação de franquia (3 leituras paralelas) POR ATO COBRADO, teto de
  produto 200/mês na credencial: dezenas de chamadas/mês, nenhum gatilho de
  escala sequer visível. Carga dedicada seguiria sendo teatro.

Nada pede decisão `A*`.

---

## 5. Reprodução

```bash
git rev-parse HEAD                     # 5320b95..., feat/icp-s5-controle-de-custo

pnpm --filter @repo/contracts test     # 30 arq · 730 passed          exit 0

cd apps/web
export DATABASE_URL=$(grep '^DATABASE_URL=' ../../packages/db/.env | sed 's/^DATABASE_URL=//; s/"//g')  # zyma_app, nunca DIRECT_URL (B443)
RUN_DB_TESTS=1 npx vitest run          # 141 arq · 2193 passed | 1 skipped   exit 0
cd ../admin
RUN_DB_TESTS=1 npx vitest run          # 91 arq · 1375 passed          exit 0  (bancada QUIETA — ver A6)
cd ../..

pnpm lint                              # 4 guards + turbo 7/7          exit 0
pnpm check-types                       # 8/8                           exit 0
pnpm build --force                     # 4/4, 0 cached                 exit 0
# ⚠️ suítes com banco: sequenciais E com a bancada exclusiva (A6) — antes de
#   culpar o código, conferir pg_stat_activity por outra sessão de gate.
# ⚠️ exit code sem pipe: `npx vitest run > log 2>&1; echo $?`.
```

**Árvore ao fim**: `5320b95`; `git status` com este `.md` e o
`icp-certillion-5-seguranca-r2.md` do gate irmão. `progress` da SPEC intocado.

---

## Entreguei

- Re-mapa de tags por arquivo contra `5320b95`: nenhum criterion perdeu teste,
  nenhuma tag em arquivo errado, sondas corretamente SEM tag (§0).
- Auditoria de asserção dos 5 criteria tocados pelo delta (5.1.3, 5.1.5, 5.1.7,
  5.2.4, 5.2.7) + do conserto de produção S1 + das bancadas que aprenderam o
  portão + do B470 no ci.yml (§1–§2).
- As 3 suítes sequenciais com exit codes reais: contracts 730 exit 0 · web
  2193/2194 exit 0 · admin 1375 exit 0 no run 3, com os 2 runs vermelhos
  DIAGNOSTICADOS por evidência de banco, não descartados (§0).
- Os 4 comandos do fechamento na ordem, todos exit 0, build repetido com
  `--force` para sair 0-cached (§0).
- Status dos 5 achados da r1 (A2 e A4 endereçados e verdes; A3 aberto; A5
  consertado-sem-run; A1 ampliado) e o achado novo A6 com dois consertos
  propostos (§3).
- Veredito de arquitetura nas 3 faixas com número (§4) e reprodução (§5).

## Decisões que tomei sozinho

- **Sustentei o veredito no run 3 do admin e classifiquei os runs 1–2 como
  colisão entre sessões (A6), não como flake do sprint** — palpite apoiado em
  evidência positiva (pg_stat_activity com queries estrangeiras + o relatório
  do gate irmão materializando + o mecanismo do LIKE global explicando o
  padrão exato "casos 1–4 verdes, 5–7 sem dados"). Se estiver errado e houver
  flake real nos casos M23/M25/M27, ele reaparece em runs com bancada
  exclusiva — o run 3 e o run 1 (onde os 7 casos do arquivo passaram) já são
  duas execuções verdes deles.
- **Aceitei o web com UMA execução verde** (a r1 rodou 2×): a interferência
  detectada produziria vermelho falso, não verde falso — as asserções novas
  são de presença com fonte independente, e o run saiu verde na primeira.
- **Herdei a auditoria de asserção da r1 para os 11 criteria não tocados** em
  vez de re-auditar linha a linha — é a definição da rodada delta; se o delta
  tivesse efeito colateral neles, as re-execuções (100% verdes) e o
  `check-spec-tags` o acusariam primeiro.
- **Rodei a suíte admin 3× e consultas de diagnóstico no banco de dev**
  (contagens por LIKE e `pg_stat_activity` via papel dono) — só leitura, zero
  DDL, zero escrita fora dos fixtures das próprias suítes.
- **Não escrevi teste nem conserto nenhum** (teto 0 do A3, namespace por run do
  A6): gate é medição; ficam nomeados para o coder dono.

## Preciso que você faça

1. **AC-5.2.9 (⏸️)**: abrir `/financeiro/assinaturas` a 375px em navegador real
   — segue sendo o único criterion que exige mãos, pendente desde a r1.
2. **Decidir o conserto do A6**: (a) regra de procedimento "um gate com banco
   por vez na bancada compartilhada" (entra no AGENTS.md via docs-writer no
   fechamento, junto com o A1), e/ou (b) mandar o coder dar namespace único por
   run às fixtures `bancada9999_%`/`t9%` e trocar asserções de listagem-do-
   banco-inteiro por conjunto conhecido. O (b) elimina a classe; o (a) é
   grátis hoje.
3. **A5/B470**: o primeiro push ao origin é quem prova o job novo do CI de
   verdade (o conserto tem zero runs). Quando o push for autorizado, conferir o
   run do workflow antes de confiar na rede de PR do admin.
4. **A3 (teto 0 em contracts)**: segue aberto — decidir se vira `it` nomeado
   (dois centavos) ou risco aceito.
