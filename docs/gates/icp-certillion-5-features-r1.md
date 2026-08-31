# 🟢 APROVA — Gate `testar-sistema:features` — sprint 5 da `SPEC-ICP-CERTILLION` (r1)

- **Data**: 30/08/2026
- **Alvo**: branch `feat/icp-s5-controle-de-custo`, **contra: `5a36caa`** (HEAD
  congelado, confirmado por `git rev-parse HEAD`), árvore limpa
- **Placar**: **16 🟢 · 0 🔴 · 0 🟡 · 1 ⏸️ = 17** (8 da 5.1 + 9 da 5.2;
  o ⏸️ é o `AC-5.2.9:manual`, 375px em navegador real)
- **Gate SÓ-LEITURA**: nenhuma linha fora deste arquivo, nenhum commit, nenhum
  teste novo escrito. `git status` ao fim: apenas este `.md`.

> **O que este 🟢 delimita — exatamente isto, nada mais:**
> 1. **AC-5.2.9** é ⏸️ manual-pendente: 375px em navegador real é passo humano
>    (🙋) e NINGUÉM o executou nesta rodada — não é teste que passou.
> 2. **Os `.db.test.ts` do admin não rodam no CI** (B470, declarado no próprio
>    arquivo): as metades de banco do AC-5.2.4/AC-5.2.7 provam em bancada
>    local, sem rede de PR — igual ao estado que o arquivo documenta.
> 3. **Nenhuma sabotagem por mutação nesta rodada** (o gate irmão
>    `testar-sistema:discriminacao` do sprint é quem mede discriminação por
>    mutação); o que este relatório atesta é execução + auditoria de asserção
>    (objeto certo, fixture independente), caso a caso.
> 4. **A 1ª execução concorrente (web ∥ admin no mesmo banco) deu vermelho
>    falso** — achado A1, abaixo. As execuções que sustentam o veredito são as
>    SOLO, ambas exit 0.

---

## 0. A linha de base neste HEAD — contagens COLETADAS e exit codes REAIS

⚠️ Método corrigido no meio da rodada: `echo "EXIT=$?"` depois de um pipe mede
o `tail`, não o vitest. Todos os exit codes abaixo foram remedidos sem pipe
(`VITEST_EXIT`/`PIPESTATUS[0]`).

| Suíte | Comando | Coletados | Resultado | Exit |
|---|---|---|---|---|
| `@repo/contracts` | `pnpm --filter @repo/contracts test` | 30 arq / **727** | 727 passam | **0** |
| `apps/web` INTEIRO | `RUN_DB_TESTS=1 npx vitest run` (DATABASE_URL do **`zyma_app`**, de `packages/db/.env` — nunca a DIRECT_URL, B443) | 141 arq / **2190** | **2189 passam, 1 skipped, 0 falham** | **0** |
| `apps/admin` INTEIRO | `RUN_DB_TESTS=1 npx vitest run` (`.env.local` do admin carregado pelo próprio arquivo db) | 90 arq / **1371** | 1371 passam, 0 skipped | **0** |

O **1 skipped** do web é o conhecido `paciente-e-acervo-responde.test.tsx`
(`it.skipIf` por desenho, de outra SPEC) — o MESMO da linha de base do sprint 4.
Nenhum caso do sprint 5 ficou skipped: `signature-quota.db.test.ts` coletou e
rodou **14/14** com a flag e o papel certos.

### Os quatro comandos do fechamento, NA ORDEM (test antes de build — B448)

| # | Comando | Evidência | Exit |
|---|---|---|---|
| 1 | `pnpm lint` | as 4 travas pré-turbo rodaram FRESCAS (`check-disabled-code` 883 arq · `check-fuso` 6 exceções · `check-provider-error-body` 20 adapters · `check-spec-tags`) + turbo 7/7 | **0** |
| 2 | `pnpm check-types` | 8/8 tasks | **0** |
| 3 | (testes — acima) | 3 suítes exit 0 | **0** |
| 4 | `pnpm build` | 4/4 tasks, **0 cached** (build fresco, 84 s); portas 3000–3002 conferidas LIVRES antes (nenhum dev server) | **0** |

B423 não se aplicou: o build saiu verde, nenhuma medição de base foi necessária.

### Cobertura de tag — POR ARQUIVO, COM slug (B424)

O grep global de `AC-5.*` casa 19 arquivos; **11 são da SPEC-ASSISTENTE-IA, sem
slug, e NÃO contam** (`apps/web/lib/assistant/**`, `packages/db/test/assistant-*`,
etc. — a colisão que a `notas.colisao_de_tags_B424` resolveu por namespace).
Os 8 arquivos do sprint 5 do ICP, todos com `@spec:icp-certillion:`:

| Arquivo (casos coletados) | Tags (ocorrências) |
|---|---|
| `packages/contracts/src/entitlements.test.ts` (23) | 5.1.1×3 · 5.1.2×1 |
| `packages/contracts/src/signature-quota.test.ts` (**93**) | 5.1.4×79 (a grade 7×11 + 2 pontos cravados) · 5.1.5×2 |
| `packages/contracts/src/certillion-preco.test.ts` (19) | 5.2.5×11 (a tabela + 9 bordas + distância) |
| `apps/web/test/signature-quota.db.test.ts` (14) | 5.1.1×1 · 5.1.3×2 · 5.1.4×2 · 5.1.5×3 · 5.1.6×2 · 5.1.7×3 · 5.1.8×1 |
| `apps/admin/test/planos-editor-teto-de-assinaturas.test.tsx` (3) | 5.1.1×2 · 5.1.8×1 |
| `apps/admin/test/assinaturas-pagina.test.tsx` (6) | 5.2.1×2 · 5.2.2×2 · 5.2.3×2 |
| `apps/admin/test/assinaturas-kpis.test.tsx` (13) | 5.2.3×3 · 5.2.4×1 · 5.2.5×2 · 5.2.6×1 |
| `apps/admin/test/assinaturas-detalhe-tenant.test.tsx` (10) | 5.2.3×2 · 5.2.4×1 · 5.2.7×4 |
| `apps/admin/test/assinaturas-consumo.db.test.ts` (4) | 5.2.4×3 · 5.2.7×1 |

✅ `apps/web/test/signature-quota.test.ts` (os 10 casos que AFIRMAVAM o stub
`{ok:true,restante:null}`, tag 4.3.10) **foi substituído** pelo `.db.test.ts` —
exatamente o que o ⚠️ do AC-5.1.4 mandava ("reescrevê-los para o contrato real
é o conserto, não afrouxamento"). O arquivo não existe mais neste HEAD.

---

## 1. Os 17 criteria, um a um, contra `5a36caa`

Para cada um conferi que a asserção olha o OBJETO que o criterion nomeia (a
classe de erro dominante do projeto) e que o esperado vem de fonte
INDEPENDENTE do código (literal à mão, SPEC, SQL cru) — anotado onde relevante.

### Feature 5.1 — teto de assinaturas (8)

| # | Veredito | Evidência |
|---|---|---|
| **AC-5.1.1** | 🟢 | As TRÊS camadas do "MESMO número" executadas: **contracts** — chave em `ENTITLEMENT_KEYS`/catálogo/seed/ZERO; `200/700/1500` cravados como literais da Q2 (fonte: SPEC, não o código); nenhum `unlimited` varrendo os 3 planos; `ZERO_ENTITLEMENTS=0` (tenant sem assinatura ativa). **Banco** — sem override, CLINICA resolve **700 com `source:'plan'`** (a âncora que separa "o seed está no banco" de "caímos no catálogo", impossível na fuga de dev). **Admin** — a chave aparece E é selecionável nos DOIS editores (plano e exceção), com 700 chegando ao editor. |
| **AC-5.1.2** | 🟢 | `pnpm --filter @repo/contracts test` **exit 0** (727/727), incluindo o teste NOMEADO pelo criterion ("o seed cobre TODA chave do catálogo, em todo plano"), verde e com a tag com slug. |
| **AC-5.1.3** | 🟢 | Contra o Postgres: consumo 5/5 confirmado por **soma direta pelo papel dono** (fonte independente) ANTES de chamar o produto; recusa com a **frase inteira** cravada como literal ("Amplie o plano… tentar de novo não muda o teto"); e o port da Certillion é um dublê **que LANÇA se tocado** + `expect(fabricaDoPort).not.toHaveBeenCalled()` — zero chamadas é contrato, não acidente. A fixture DISCRIMINA a INV-4: 5 cobradas (2 com `status: ERRO`) + 1 `ASSINADA` sem `transactionId` — contar por status daria 4 e liberaria. |
| **AC-5.1.4** | 🟢 | A grade da B442 no pacote DONO: **{usado 0..6} × {11 lotes}** = 77 casos com o esperado escrito pela DEFINIÇÃO (`usado + lote <= teto`, soma — não a subtração do produto); o ponto (4,2) da SPEC cravado com a frase inteira; franquia zerada manda ampliar, nunca repetir. No banco: lote que cabe devolve `restante: 6` (≠ teto 10 — âncora que EXIGE leitura do consumo) e o ponto (4,2) repetido contra o Postgres. O arquivo do stub foi substituído (ver §0). Entrada hostil coberta de graça: `-1`, `2.5`, `NaN`, `Infinity` recusados como `lote_invalido`. |
| **AC-5.1.5** | 🟢 | **As duas camadas provadas SEPARADAS**, em mesa E no banco: (a) global recusa com plano folgado — no banco, com o cap posicionado abaixo do **baseline fresco lido pelo dono** (folga monotônica: concorrência só reforça a recusa) e a frase `MENSAGEM_DE_TETO_GLOBAL_DE_ASSINATURAS`, que **não vende upgrade** (`not.toMatch(/amplie|plano|upgrade/i)` — upgrade não move teto de credencial); (b) plano recusa com global folgado (`restante: 97` = folga do PLANO); (c) **o alerta dispara ao cruzar 80% ANTES de bater** — cap = baseline+10, `ok: true` E `alerta` chamado 1× com "80%" e `{hardCap}` no payload; longe do limiar, silêncio. Bônus além do criterion: `tetoDoTenant: null` (DEV_UNLIMITED) NÃO desliga o disjuntor. |
| **AC-5.1.6** | 🟢 | As duas direções da independência: (a) 4 atos cobrados manuais contam — com a **asserção de ausência** (`count(*) de AiUsageEvent = 0` no tenant) casada à de conteúdo (restante 6); (b) esgotar `ai_consults` (200/200 via `UsageCounter`) não move a franquia de assinaturas. |
| **AC-5.1.7** | 🟢 | Relógio CONTROLADO (`vi.useFakeTimers`, nunca data absoluta confrontada com parede — B456/B472a) e os DOIS casos que REPROVARIAM em UTC (lição B402): `2026-09-01T01:00Z` = 31/08 22:00 SP → o ato de agosto ainda conta e o teto 1 recusa (UTC leria setembro, contaria 0 e liberaria); e a direção oposta — em setembro da clínica a franquia volta, com o ato de 01:30Z classificado em agosto. ⚠️ Ressalva anotada como **A4** (§3): no 3º caso, quem discrimina o fuso é o SQL escrito pelo TESTE; a asserção sobre a view (`>= 2` num agregado global que já tem ~74 linhas de agosto das fixtures) não reprovaria uma view que classificasse a linha-fronteira no mês errado. A cláusula do CRITERION está integralmente provada pelos dois primeiros casos; a fraqueza é do caso extra. Conferido no código: `usagePeriod` = `mesNoFusoDoNegocio` (SP) — a chave do runtime e o `AT TIME ZONE 'America/Sao_Paulo'` da view falam o mesmo fuso. |
| **AC-5.1.8** | 🟢 | Runtime: `resolver(T_TETO5)` devolve `planId CLINICA`, **`value 5` (o override) com `source:'override'`** — o plano diz 700 e perde, como a D46 manda. Admin: a chave listada e selecionável no editor de exceção do cliente. |

### Feature 5.2 — o painel de consumo (9)

| # | Veredito | Evidência |
|---|---|---|
| **AC-5.2.1** | 🟢 | O server component REAL renderizado; a ordem provada por `compareDocumentPosition` (estrutura, não posição de pixel): filtro → `section "Indicadores"` → `section "Consumo por cliente"`, e os DOIS números da pergunta ("Assinaturas no período", "Custo estimado", "Faixa de preço") DENTRO da região de indicadores. |
| **AC-5.2.2** | 🟢 | O `?periodo=` chega IGUAL às duas leituras (actions dubladas que REGISTRAM o parâmetro — dublê de gravação, não função pura do que se quer provar); e a URL torta (`banana`) normaliza para o mês corrente **PARA OS DOIS** — nenhum widget congela noutro período. A metade "o dado daquele período volta certo" é do AC-5.2.4 (banco). Conferi no código: a normalização é allowlist contra a janela do seletor (período bem-formado fora da janela cai no corrente igualmente) e as ACTIONS revalidam com `PeriodoSchema` — o cliente hostil não escolhe janela. |
| **AC-5.2.3** | 🟢 | 7 casos, todos por widget: vazio com texto próprio E **`queryByText(/R\$/) → null`** (a asserção de ausência que proíbe o zero inventado em dinheiro); "sem consumo, sem faixa"; detalhe vazio SEM tabela de zeros; erro fica no widget com retry e sem número; e a independência nas duas direções (KPIs caídos/detalhe de pé; detalhe caído/KPIs de pé) contra a página real. |
| **AC-5.2.4** | 🟢 | A régua do dublê-função-pura cumprida: a referência tem **DUAS fontes independentes** — o literal do desenho da fixture (4) e um `count(*)` por SQL cru com as bordas UTC **escritas à mão** (`9999-07-01T03:00Z`→`9999-08-01T03:00Z`), nunca `saoPauloMonthStartUtc`. A fixture reprovaria em UTC nas duas direções (linha de 01:00Z conta em julho; a de 00:30Z não). ERRO cobrada conta, INICIADA não (INV-4; a linha ERRO-com-transactionId é a órfã cobrada da D84 em essência). **O instante da exibição** tem caso próprio: ato cobrado novo aparece na leitura seguinte (INV-2). E a soma dos recortes por tenant = total dos KPIs (dois caminhos, um número). Nota de qualidade: o comentário do próprio teste registra que a primeira versão do literal (2) foi REPROVADA PELO PRODUTO (3) — fixture independente funcionando. UI: a contagem apresentada como "soma direta do banco no instante da exibição". |
| **AC-5.2.5** | 🟢 | Contracts: a tabela das 4 faixas **igual à proposta, copiada da SPEC** (fonte independente); a grade das 9 BORDAS (os dois lados de cada fronteira + extrapolação acima do topo); distância = o que falta até o piso; na última faixa a função devolve `null` em vez de inventar. UI: "Flex · R$ 0,33" + "Faltam 880 para a Essencial" (1.000−120 à mão) e "Última faixa da tabela da proposta". |
| **AC-5.2.6** | 🟢 | "R$ 39,60" (120 × R$0,33, à mão da proposta) com o rótulo **"Estimativa (proposta de agosto/2026)"** na MESMA frase do número, mais "A fatura real pode divergir"; e no widget de erro/vazio, `queryByText(/R\$/) → null` — número de custo sem rótulo não existe na tela. `DATA_DA_PROPOSTA_CERTILLION` não-vazia provada em contracts. |
| **AC-5.2.7** | 🟢 | O alerta POR TENANT, com o limiar à mão (80% de 200 = 160): selo em 160/200, silêncio em 159 (alerta permanente deixa de alertar), escala para "no teto" em 200/200, e **AUSÊNCIA em período passado** (o teto exibido é a configuração de hoje — dito na tela). A distinção do global do AC-5.1.5 é asserida por AUSÊNCIA do texto da credencial na tabela. No banco: o detalhe agrupa a MESMA janela e resolve o teto (exceção 10 com `porExcecao: true`; tenant sem plano nem exceção → **fail-closed 0**, com selo próprio "sem teto resolvido" na UI). |
| **AC-5.2.8** | 🟢 | `pnpm --filter admin lint` **exit 0** e `"signatureAttempt"` presente em `MODELS_PERMITIDOS` (`apps/admin/scripts/admin-access-rules.mjs:198`, bloco com a justificativa de não-PHI). |
| **AC-5.2.9** | ⏸️ | `:manual` — 375px em navegador real é passo humano (🙋). **Não executado nesta rodada; não invento veredito.** O que a dispensa do AC-4.3.13 deixou sem medição (leitor de tela, toque real) segue sem medição, como o próprio criterion registra. |

---

## 2. Além dos criteria — as sondas de domínio que a tarefa pediu

| Sonda | O que encontrei |
|---|---|
| **Teto 0** | Hard cap global `"0"` é aceito como interruptor ("nenhuma assinatura sai") — testado em contracts. Teto de PLANO/override 0 não tem caso nomeado (ver A3), mas o braço aritmético é o mesmo de "franquia zerada" (testado), e o admin exibe teto 0 fail-closed com selo próprio (testado). |
| **Período inválido no filtro** | `banana` → mês corrente para os dois widgets (testado). Período BEM-FORMADO fora da janela (`2020-01`) cai no mesmo braço (allowlist `disponiveis.includes`). E as actions revalidam com `PeriodoSchema` + auth + rate limit — o parâmetro hostil direto na server action não escolhe janela nem derruba nada. |
| **Tenant sem assinatura** | Três camadas cobertas: `ZERO_ENTITLEMENTS.max_signatures_per_month = 0` com `fitsWithin(..., 0) = false` (contracts, caso alternativo da SPEC); no painel admin, tenant sem plano nem exceção resolve **teto 0 fail-closed** contra o banco; e a fuga de dev não contamina os testes (a âncora de `source` é impossível na fuga). |
| **Entrada hostil na `podeAssinar(n)`** | `-1`, `2.5`, `NaN`, `Infinity` → `lote_invalido`, nunca liberado; `lote 0` trivialmente ok (contracts). Hard cap por env malformado (`1e9`, `"200 assinaturas"`, `" 200"`) cai no default 200 E nomeia o problema — nunca vira "sem teto" (regex fechada da B381). |
| **Concorrência na borda do teto** | Ver A2 — o único caso alternativo da SPEC sem teste. |

---

## 3. Achados novos (🔴/🟡/🔵) — registro, sem conserto

| # | Sev | Achado |
|---|---|---|
| **A1** | 🟡 | **As suítes web e admin colidem quando rodam em PARALELO contra o mesmo banco de dev.** Medido nesta rodada: com as duas em voo, o admin fechou `1 failed | 1370 passed` (unique constraint `(provider,model,effectiveFrom)` — fixtures de `AiModelCost`/preço de modelo disputadas) e o web fechou `2 arq failed | 1 test failed | 15 skipped` (waitFor timeout). **Solo, ambas exit 0** (web 2189/2190, admin 1371/1371) — reproduzido 2× cada. Não é defeito do sprint 5: é a bancada compartilhada. Risco real: rodada paralela de gates produz vermelho falso (ou verde falso por re-run reflexo). Vale regra de procedimento: suítes com banco rodam SEQUENCIAIS na bancada local (no CI cada job tem Postgres próprio). |
| **A2** | 🔵 | **O caso alternativo "duas assinaturas simultâneas na borda do teto" não tem teste** (nenhum AC o cobre — a SPEC o deixou em `casos_alternativos`). O código DECLARA a janela de leitura-antecipada (estouro máximo ≤ tamanho do lote, limitado pelo rate limit 20/5min da 4.2) no docblock de `podeAssinar`, e a SPEC aceita ("estourar por 1 é aceitável, por 50 não") — mas ninguém corre duas `podeAssinar` em paralelo na borda para MEDIR o estouro. Proposta à SPEC: ou vira criterion com número (estouro ≤ lote), ou a aceitação vira nota de risco registrada. |
| **A3** | 🔵 | **Teto de plano/override = 0 não tem caso nomeado** na grade de contracts (TETO fixo em 6, usado 0..6 — o par teto=0 nunca aparece). O braço aritmético é o mesmo de "franquia zerada" (usado=teto, testado) e o hard cap 0 é testado como interruptor — risco baixo; um `it` com teto 0 fecharia o buraco por dois centavos. |
| **A4** | 🔵 | **A asserção sobre a VIEW no 3º caso do AC-5.1.7 não discrimina**: `assinaturas >= 2` no agregado global de `2026-08`, que já tem ~74 linhas das próprias fixtures — se a view classificasse a linha-fronteira (01:30Z) em setembro, o caso continuaria verde. Quem discrimina o fuso ali é o SQL escrito pelo teste (reimplementação independente — válida como juiz do RUNTIME, não da view). Conserto barato: asserir o delta da view em `2026-09` antes/depois de inserir a linha-fronteira (tem de ser ZERO). Os dois primeiros casos do criterion discriminam de verdade; por isso o criterion segue 🟢. |
| **A5** | 🔵 | **Registro (declarado no código, não descoberta minha)**: os `.db.test.ts` do admin ficam fora do CI (B470 — o job do admin roda sem banco; exigiria provisionar o `zyma_admin`), e em dev quem lê é o papel OWNER — o BYPASSRLS do papel de produção é conferido só pelo arquivo de grants. As metades de banco do AC-5.2.4/5.2.7 têm prova de bancada, sem rede de PR. |

---

## 4. Veredito de arquitetura — 3 faixas, com o dado

**Confortável** — nenhum gatilho de escala acima de 50%:

- **Suíte**: web inteira com banco = **170 s** de parede (2190 casos; o custo é
  RTT do Neon `sa-east-1`, não CPU — `signature-quota.db` sozinho leva 31 s
  para 14 casos, ~2 s/caso de latência); admin = 108 s (1371); contracts = 6 s
  (727). Total sequencial ~4,7 min — abaixo do teto de 10 min da regra 5 do
  papel. **Zero flakes em execução solo** (2× web, 2× admin); o único vermelho
  da rodada foi a colisão A1, identificada e reproduzível por construção.
- **Banco**: a contagem do gate lê `SignatureAttempt` pelos índices que o
  sprint 4 criou (`(tenantId, createdAt)` + `transactionId`); a leitura global
  vai pela view `signature_monthly_consumption` (1 linha por mês) — nenhum
  full-scan novo em rota quente. `podeAssinar` faz 3 leituras paralelas
  (`entitlements` + 2 counts) por chamada de lote, não por assinatura.
- **Volumetria**: o teto de produto é o próprio objeto do sprint — hard cap 200
  assinaturas/mês na credencial (D57) e 20/5min por médico. Não existe carga
  que se aproxime de gatilho com esses números; teste de carga dedicado seria
  teatro (regra do passo 3: pico realista do PRD, e o pico realista aqui é
  duas dezenas de chamadas por mês de painel admin de UM dono).

Nada aqui pede decisão `A*`.

---

## 5. Reprodução

```bash
git rev-parse HEAD                                # 5a36caa..., feat/icp-s5-controle-de-custo

pnpm --filter @repo/contracts test                # 30 arq · 727 passed        exit 0

cd apps/web
export DATABASE_URL=$(grep '^DATABASE_URL=' ../../packages/db/.env | sed 's/^DATABASE_URL=//; s/"//g')   # papel zyma_app — NUNCA a DIRECT_URL (B443)
RUN_DB_TESTS=1 npx vitest run                     # 141 arq · 2189 passed | 1 skipped   exit 0
cd ../admin
RUN_DB_TESTS=1 npx vitest run                     # 90 arq · 1371 passed       exit 0
pnpm lint                                         # AC-5.2.8                   exit 0
cd ../..

pnpm lint                                         # 4 guards + turbo 7/7       exit 0
pnpm check-types                                  # 8/8                        exit 0
pnpm build                                        # 4/4, 0 cached              exit 0
# ⚠️ web e admin SEQUENCIAIS: em paralelo colidem no banco compartilhado (A1).
# ⚠️ exit code sem pipe: `npx vitest run > log 2>&1; echo $?` — nunca `| tail`.
```

**Árvore ao fim**: `5a36caa`, `git status` com apenas este `.md`. `progress` da
SPEC intocado.

---

## Entreguei

- Os 17 criteria do sprint 5 mapeados por tag COM slug, arquivo por arquivo
  (§0), e executados um a um contra `5a36caa` (§1) — 16 🟢, 1 ⏸️ manual.
- As 3 suítes com saída fresca, papel e flag certos, exit codes reais: contracts
  727 exit 0 · web 2189/2190 exit 0 (`zyma_app`, 1 skipped conhecido de outra
  SPEC) · admin 1371 exit 0 (§0).
- Os 4 comandos do fechamento na ordem, todos exit 0, portas livres antes do
  build (§0).
- Auditoria de asserção por criterion (objeto certo, fixture independente) —
  incluída a conferência de que o arquivo do stub da 4.3 foi substituído e de
  que `usagePeriod` e a view falam o mesmo fuso (§1).
- 5 sondas além da SPEC (teto 0, período hostil, tenant sem assinatura, entrada
  hostil, concorrência) — §2 — e 5 achados registrados sem conserto (§3).
- Veredito de arquitetura nas 3 faixas com o dado (§4) e receita de reprodução
  (§5).

## Decisões que tomei sozinho

- **Sustentei o veredito nas execuções SOLO e classifiquei o vermelho da rodada
  concorrente como A1 (bancada), não como defeito do sprint** — palpite: a
  colisão é por fixtures disputadas no banco compartilhado (a unique
  `(provider,model,effectiveFrom)` não é tabela do sprint 5). Se estiver
  errado e houver flake real, ele reaparece em execução solo — rodei web 2× e
  admin 2× solo, zero falhas.
- **Marquei AC-5.1.7 como 🟢 apesar da asserção fraca sobre a view (A4)**,
  lendo o criterion pelo que ele exige (virada no fuso da clínica, relógio
  controlado, caso que reprovaria em UTC — tudo executado e discriminante) e
  não pelo caso extra. Se o evaluator ler "os dois números não brigam" como
  cláusula do criterion, ele vira 🟡 e o conserto é o delta-zero proposto em A4.
- **Não escrevi teste nenhum** (teto 0, corrida na borda, delta da view):
  gate é medição; escrever as travas que eu mesmo auditaria contaminaria o
  veredito. Ficam nomeadas nos achados para o coder dono.
- **Rodei a suíte web duas vezes e a admin três** (a 1ª concorrente por erro
  meu de orquestração, as demais para medir exit code real e isolar A1) contra
  o banco de dev compartilhado — só leitura/fixtures próprias das suítes,
  nenhum DDL. Se o palpite de inocuidade estivesse errado, apareceria como
  lixo de fixture; as limpezas de `afterAll` rodaram (verificado pelo verde
  das reexecuções).

## Preciso que você faça

1. **AC-5.2.9 (⏸️)**: abrir `/financeiro/assinaturas` do admin a 375px em
   navegador real e dizer se passa — é o único criterion que exige mãos. (O
   gate `conserta-design-ruim` do fechamento também tem a pendência do atalho
   na fileira do `/financeiro` — `notas.ponto_de_entrada_da_5_2`.)
2. **Decidir o destino do A2** (corrida na borda do teto): criterion com número
   (estouro ≤ lote) para o coder escrever o teste, ou risco aceito registrado
   na SPEC. É o único caso alternativo do sprint sem execução.
3. **A1 (suítes em paralelo colidem)**: se aprovar, viro a regra "suítes com
   banco rodam sequenciais na bancada" em nota do AGENTS.md via docs-writer no
   fechamento — hoje ela só existe neste relatório.
