# Gate `verificar-seguranca:piso` — Sprint 12, **rerodada** sobre a árvore da D70

- **Data**: 2026-08-14
- **Skill**: `verificar-seguranca`, modo auditar
- **Árvore**: branch `dev`, commit `dc6acbf4f98ac6bcaf52b7c70e04cff6142a9fe7`
- **Relatório anterior**: `docs/gates/12-verificar-seguranca.md` — **🔴 REPROVA**
  sobre `3d1e41c`, com um 🔴 (B240), dois 🟡 (B241, B242) e quatro 🔵
- **Por que esta rerodada existe**: o **B295**. Os quatro relatórios do sprint
  auditaram `3d1e41c`; a D70 inteira entrou DEPOIS deles — migration nova,
  campo novo vindo do cliente numa tabela que decide dinheiro, blocos novos de
  tela. A entrega não tinha gate sobre a árvore entregue
- **Escopo**: a superfície que nunca passou por gate — migration
  `20260814030000_company_cost_correcao` (coluna `corrigeId`, FK
  `ON DELETE RESTRICT`, `DROP INDEX` do único total, único PARCIAL), as três
  conferências novas de `salvarCustoAction`, o cálculo de `mesesAfetados` e os
  avisos da tela — mais os consertos B292/B294/B296/B298 e o
  `_components/historico-de-regras.tsx` criado nesta sessão
- **Veredito**: 🟢 **PASSA** — **zero 🔴**, dois 🟡 (B300, B301) e quatro 🔵
  herdados e ainda abertos (B243, B244, B245, B246)

---

## 0. Duas coisas que condicionam a leitura de tudo

### 0.1 ⚠️ EU DERRUBEI AS PAREDES DO BANCO DURANTE ESTA AUDITORIA

Registro isto primeiro porque é o fato mais grave desta rerodada, e porque foi
**meu erro**, não achado do código.

Rodei `pnpm --filter @repo/db db:grants` supondo, pelo nome, que fosse a
conferência dos grants. Não é: ele executava
`prisma db execute` sobre a migration `20260721000001_app_role_grants`, cujo
corpo é

```sql
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO zyma_app;
```

`ON ALL TABLES`, sem exceção — **desfazendo de uma vez os `REVOKE` de dez
migrations**, no banco de **dev**. Saída do comando: *"Script executed
successfully."*

**Medido, antes e depois.** Vinte minutos antes eu tinha lido `CompanyCostRule`
como `SELECT=false INSERT=false UPDATE=false DELETE=false` para o `zyma_app`,
com um `permission denied` real na tentativa de contagem. Depois do comando:
`zyma_app=arwd/neondb_owner` nas três tabelas dos sprints 12 e 13, e escrita
reaberta em todas as outras nove.

**O que NÃO aconteceu**: nenhuma linha de dado tocada, nenhuma DDL, nenhuma
migration marcada como aplicada, produção intocada (bloco `#Prod` do
`packages/db/.env` conferido comentado; alvo era `ep-falling-mouse-ac8j4kxb`).
E o `RAISE EXCEPTION` daquela migration passou, o que confirma de lado que
`zyma_app` continua sem `SUPERUSER` e sem `BYPASSRLS` — a RLS por tenant não
foi afetada em momento nenhum.

**Restaurado e conferido**, com autorização do dono:
`prisma/sql/restaurar-revokes-zyma-app.sql` (a soma dos `REVOKE` das dez
migrations, idempotente), e depois o próprio
`check-app-write-grants.mts` verde nas **12/12**. A conferência final é do
guard do projeto, não da minha sonda — de propósito.

**Consequência para este relatório**: as sondas de privilégio da §10 rodaram
DEPOIS da restauração e do guard verde. Nenhuma medição deste relatório vem da
janela em que a parede esteve aberta.

Isto virou o **B301**, porque a armadilha é do projeto e não minha: um script
chamado `db:grants` que reabre dez paredes vai morder outra pessoa.

### 0.2 A árvore NÃO foi mutada durante esta auditoria — e é a primeira vez

As três rodadas anteriores registraram mutação concorrente do checkout
compartilhado (B212, B213, e a terceira ocorrência na §0.2 do relatório
anterior). Aqui não houve: a sessão foi de um agente só, sem gate paralelo.
`git status --porcelain` estável do início ao fim; nenhum arquivo do escopo
mudou entre a leitura e a citação.

Isso NÃO fecha o B212/B213 — a correção proposta (`git worktree` isolado)
continua pendente, e a ausência de colisão aqui foi consequência de não haver
concorrência, não de haver isolamento.

⚠️ **As suítes são usadas como prova neste relatório**, ao contrário da rodada
anterior — e há um motivo novo para poder: o **B299** (trava invertida que
deixava a suíte alternar entre 916/917 e 917/917) foi encontrado e fechado
nesta sessão. Confirmado determinístico em três rodadas cheias antes de eu
citar qualquer número: **917 no admin · 441 no contracts · 535 no core · 412 no
web · 77 no ui**.

---

## 1. O que a rodada anterior reprovou — os três, conferidos um a um

| Achado anterior | Estado em `dc6acbf` |
|---|---|
| **B240** 🔴 — a tela servia a margem da empresa sem trilha nenhuma | ✅ **FECHADO.** `readRegrasDeCusto` (`business-data-access.ts:3427-3430`) chama `recordAdminAudit({ action: "finance.costs_viewed" })` e **só então** delega a leitura. Fail-closed: a trilha falha ⇒ a `Promise.all` rejeita ⇒ o `catch` devolve erro e nada é servido. A ação nova entrou no enum e no `CLASSE_DA_ACAO` |
| **B241** 🟡 — `getPainelDeCustos` sem validar o período na borda (reintrodução do B174) | ✅ **FECHADO.** `costs.ts:283-287` — `PeriodoSchema.safeParse(rawPeriodo)` antes de `intervaloDoPeriodo`, com o comentário que explica a classe ("quando uma função pura é chamada de dois lugares, a validação precisa estar nos DOIS") |
| **B242** 🟡 — o passado se reescrevia por INSERT retroativo, precisando de decisão do dono | ✅ **FECHADO pela D70**, e a decisão foi uma terceira via: retroagir é permitido, nunca em silêncio |

### 1.1 A D70, e por que ela é uma resposta de segurança e não só de produto

O B242 pedia escolher entre proibir retroatividade e documentá-la. A decisão
registrada fez as duas coisas ao mesmo tempo, separando os casos:

- **preencher mês vazio** é livre — nenhum relatório muda de valor, eles passam
  a ter valor onde não tinham;
- **substituir o que já valia** exige `corrigeId` apontando para a regra
  revogada, que **continua na tela**, marcada e riscada, com autor e data na
  trilha;
- e a tela é **obrigada a listar quais meses fechados mudam** antes de salvar
  (`mesesAfetados`), calculado **no servidor** sobre o estado que o banco tem
  no momento do salvamento — não confiado ao cliente.

O ponto de segurança: a garantia deixou de ser "o número não muda" (que era
falsa) e passou a ser "o número não muda sem deixar rastro" (que é verificável).
Uma garantia falsa é pior que uma garantia menor.

---

## 2. 🟡 A cadeia de correções BIFURCA sob concorrência (B300)

Este é o achado próprio desta rerodada.

### 2.1 A trava existe, e mora só na aplicação

`salvarCustoAction` (`costs.ts:113-152`) faz três conferências que o Zod não
poderia fazer, porque todas dependem do que está gravado:

1. a regra apontada **existe** (e é da mesma `key`, porque a busca é sobre
   `daChave`);
2. ela tem o **mesmo `validFrom`** — corrigir agosto não move agosto;
3. ela **ainda não foi corrigida** — corrigir a já corrigida bifurcaria a cadeia.

As três estão certas. A terceira **não tem respaldo no banco**, e as três leem
`regrasDeCustoParaCalculo()` **fora** da `$transaction` que escreve
(`business-data-access.ts:3466`). É TOCTOU de manual.

### 2.2 O catálogo real, conferido

```
CREATE UNIQUE INDEX "CompanyCostRule_key_validFrom_original_key"
  ON "CompanyCostRule" (key, "validFrom") WHERE ("corrigeId" IS NULL)
CREATE INDEX        "CompanyCostRule_corrigeId_idx" ON "CompanyCostRule" ("corrigeId")
FOREIGN KEY ("corrigeId") REFERENCES "CompanyCostRule"(id) ON UPDATE CASCADE ON DELETE RESTRICT
```

**Nenhum índice único sobre `corrigeId`.** O único que existe é parcial em
`(key, validFrom)` e, por construção, **ignora toda linha que carregue
`corrigeId`** — que são exatamente as correções.

### 2.3 Provado por execução

Sonda com o dublê modelando o único parcial como ele é no Postgres:

```
sequencial:  a.ok = true | b.ok = false (conflict)     ← a conferência da action pega
concorrente: a.ok = true | b.ok = true                 ← as duas passam
  linhas: r_1 (original, 85¢) · r_2 (corrigeId=r_1, 120¢) · r_3 (corrigeId=r_1, 999¢)
  correções apontando para r_1: 2
```

E o desfecho na leitura:

```
regraVigenteEm(cadeia bifurcada, "2026-08") → r_3 → 999¢
  (as duas pontas eram r_2 = 120¢ e r_3 = 999¢)
```

O desempate é `b.id.localeCompare(a.id)` — determinístico e **arbitrário em
relação à intenção**. O número que decide margem e repasse vira o vencedor
alfabético de dois valores que alguém quis como um só. E, sem `DELETE`, a linha
perdedora é irremovível: o histórico exibe as duas para sempre.

`mesesAfetados` sobre a mesma cadeia reporta `antesCents: 999` — o aviso ao
operador cita o valor arbitrário junto.

### 2.4 O que agrava: um docblock afirma que o banco impede isto

`packages/contracts/src/company-cost.ts:262-266`:

> *"Mais de uma ponta significa duas cadeias para o mesmo mês — **o índice
> único parcial impede isso no banco**."*

Não impede. O parcial impede duas ORIGINAIS do mesmo mês; ele não olha para
correções. É a **terceira ocorrência da mesma forma** neste sprint — depois do
B243 e do B291, os dois nascidos da frase *"a garantia é do GRANT"*. Um
comentário que promete garantia de banco é o que a próxima pessoa cita ao
decidir que não precisa conferir.

### 2.5 Alcance honesto

Exige sessão de `AdminUser` com 2FA — não há caminho externo. Exige
concorrência real: dois sócios salvando ao mesmo tempo, ou uma requisição
disparada duas vezes (o `if (isPending) return` do diálogo é do cliente, e a
action é endpoint HTTP; o teto permite 10 escritas por 5 min por admin, logo
10 concorrentes). É 🟡 e não 🔴 por isso — e não é 🔵 porque corrompe o número
que decide dinheiro, de forma silenciosa e irreversível.

### 2.6 Conserto

Um único PARCIAL sobre a outra metade, que é a trava que faltava:

```sql
CREATE UNIQUE INDEX "CompanyCostRule_corrigeId_key"
  ON "CompanyCostRule" ("corrigeId") WHERE "corrigeId" IS NOT NULL;
```

"Uma regra é corrigida no máximo uma vez." Com ele, a conferência da action
vira caminho rápido com mensagem boa, e a **garantia** passa a ser do banco —
que é o que o docblock já dizia. O `P2002` resultante precisa de tratamento
próprio, distinto do de "duas originais no mesmo mês" (a §2.2 do relatório
anterior já tinha registrado que o `catch` de `P2002` é largo demais para o que
promete; com um segundo índice único alcançável, isso deixa de ser observação e
vira requisito).

### 2.7 Os outros três degenerados são INALCANÇÁVEIS — e por bons motivos

Exercitei a cadeia com os quatro estados patológicos:

```
cadeia BIFURCADA (duas correções do mesmo alvo)  → r_3 → 999¢   ← ALCANÇÁVEL (§2.3)
corrigeId apontando para regra INEXISTENTE       → r_9 → 500¢   ← barrado pela FK
CICLO de dois (r_1↔r_2)                          → null         ← exige UPDATE, que não existe
AUTO-referência (r_1 corrige r_1)                → null         ← id nasce na transação
```

Vale registrar que os dois últimos **degradam com segurança**: a busca devolve
`null` e o custo cai no fallback da env, em vez de escolher um número. E a FK
`ON DELETE RESTRICT` — que o comentário da migration justifica como defesa para
um `DELETE` que hoje não existe — é o que fecha o segundo caso. Ela está
ganhando o aluguel.

---

## 3. 🟡 `db:grants` derrubava dez paredes, e nada acusava (B301)

Descrito na §0.1. Como achado do projeto, tem três partes:

1. **O nome mente sobre o efeito.** `db:grants` soa a conferência e é escrita.
   O irmão `db:rls` tem a mesma forma (executa a migration de RLS).
2. **A queda é silenciosa.** Nenhum guard, teste, lint ou hook detecta que as
   paredes caíram. O `check-app-write-grants.mts` foi escrito exatamente para
   isso, está correto, e **não era chamado por nada** — nem `lint`, nem `test`,
   nem CI. Guard que ninguém roda é documentação.
3. **O `ALTER DEFAULT PRIVILEGES` mordeu nove vezes** e o histórico do próprio
   script registra as três primeiras. A décima mordida não foi tabela nova
   nascendo gravável — foi tabela antiga voltando a ser.

**Fechado nesta sessão**, com autorização do dono:

- `db:grants` agora aponta para `scripts/reabrir-grants-do-app.mts`, que
  **recusa sem `--sim-eu-quero-reabrir`** e imprime as dez paredes que vai
  derrubar, o comando de conferência que a pessoa provavelmente queria, e o
  passo de restauração obrigatório depois.
- `db:check-grants` novo, com o nome que descreve o que faz.
- O guard entrou no **`lint` do `@repo/db`**, com `--pular-sem-banco`: sem
  `DIRECT_URL` ele pula dizendo que pulou (para máquina sem `.env` e CI sem
  segredo não ficarem vermelhos), e **com banco o veredito é o mesmo de
  sempre**. A flag nunca silencia parede aberta. Invocação explícita sem banco
  continua abortando.
- `prisma/sql/restaurar-revokes-zyma-app.sql` fica no repositório: é a soma dos
  `REVOKE` das dez migrations, e o passo obrigatório depois de qualquer reabertura.

---

## 4. Payload hostil na superfície nova — executado

Bateria contra o `SalvarCustoSchema` real (`zod@4`), não lida:

```
── corrigeId ──
ACEITO   | ausente (regra original) · string normal · "__proto__" · 10k chars
ACEITO   | "' OR 1=1 --" · id de OUTRA key
RECUSADO | vazio      → Too small: expected string to have >=1 characters
RECUSADO | null · número · array · objeto

── mass-assignment ──
ACEITO   | id + createdByAdminId + createdAt + corrigidaPor juntos
   chaves que sobreviveram: key,validFrom,faixas
   Object.prototype poluído? NÃO

── note (texto livre renderizado na tela) ──
ACEITO   | <script>alert(1)</script> · 280 chars
RECUSADO | 281 chars  → Too big: expected string to have <=280 characters
```

### 4.1 ✅ O que o schema aceita é inofensivo, e o motivo está no lugar certo

`corrigeId` no Zod é só `z.string().min(1).optional()` — aceita SQL, `__proto__`
e id de outra chave. **Nenhum desses chega ao banco**: a busca da §2.1 é um
`.find()` sobre as regras da chave, então id inventado, id de outra `key` e
string de 10k caem todos no primeiro `if` com `code: "validation"`. Sem SQL
cru; tudo parametrizado pelo Prisma. Os 10k caracteres varrem uma lista em
memória de dezenas de itens — sem DoS.

O desenho está certo e o docblock agora o descreve: **o schema não é o guarda
deste campo; a action é**, porque a pergunta ("este id existe, é do mesmo mês, e
ainda não foi corrigido?") só o banco responde.

### 4.2 ✅ Mass-assignment fechado, e mais apertado do que a rodada anterior mediu

Enviei `id`, `createdByAdminId`, `createdAt` e `corrigidaPor` no mesmo corpo:
sobraram `key`, `validFrom`, `faixas`. O `createdByAdminId` é carimbado de
`ctx.adminUserId` dentro de `salvarRegraDeCusto` — **o autor de uma regra e o
autor de uma correção não são forjáveis pelo cliente**. `Object.prototype`
intacto.

### 4.3 ✅ XSS no componente novo — provado inerte

`_components/historico-de-regras.tsx` renderiza `note`, que é texto livre do
admin. Cinco payloads renderizados de verdade:

```
<script> no DOM renderizado?  0
<img> no DOM renderizado?     0
<svg> no DOM renderizado?     0
window.__x definido?          não
o texto sai escapado:         "<script>window.__x=1</script>"
```

Zero `dangerouslySetInnerHTML`, `innerHTML`, `eval` ou `new Function` em todo o
diff `3d1e41c..dc6acbf`.

---

## 5. Reintrodução — a tabela

| Garantia fechada antes | Estado em `dc6acbf` |
|---|---|
| **B143** — teto antes do parse | ✅ nas duas actions (`costs.ts:81` antes de `:85`; `:268` antes de `:283`) |
| **B174 / B241** — período validado na borda | ✅ **fechado**, com o comentário que explica a classe |
| **B161** — reentrância por `if (isPending) return` | ✅ `custo-dialog.tsx` |
| **B173 / G3** — trilha atômica com a mutação | ✅ `recordAdminAudit(…, tx)` dentro da `$transaction`, com `corrigeId` e `mesesAfetados` no metadata |
| **Invariante 8** — leitura auditada | ✅ **fechado** (B240) |
| **B222/B182** — dublê que testa a si mesmo | ✅ as cinco ocorrências fechadas; a réplica do histórico (B292) saiu nesta sessão |
| **B124** — texto que descreve o mundo errado | ✅ os quatro docblocks da D70 (B298) e a mensagem do 409 (B294). ⚠️ **MAS** — ver §2.4: nasceu um quinto, afirmando garantia de banco que não existe |
| **Mass-assignment fechado** | ✅ §4.2 |
| **Muros de escrita do `zyma_app`** | ✅ **12/12**, pelo guard do projeto — depois do episódio da §0.1 |
| **G1 — `@repo/db` só no helper** | ✅ `check-admin-access.mjs` verde |
| **`ALTER DEFAULT PRIVILEGES`** | ✅ a migration da D70 não cria tabela, só coluna — não dispara. Conferido: o diff de `grant-admin-write.sql` no intervalo é do sprint 13, não da D70 |

---

## 6. As 10 áreas

| # | Área | Veredito |
|---|---|---|
| 1 | Autorização / IDOR | ✅ Sem controle de acesso novo; `requireAdminContext()` + 2FA, **fora** do try/catch nas duas actions (conferido nas linhas 80 e 267). Catálogo global, sem `tenantId` a escopar. A parede cross-app provada pelo guard, 12/12 |
| 2 | Secrets | ✅ Varredura do diff `3d1e41c..dc6acbf` por `sk_live`/`rk_live`/`sk_test`/`npg_`/`SECRET`/`API_KEY`/`PASSWORD`/chave privada: só `"rk_test_falsa"`, literal de dublê de teste. Nada em `NEXT_PUBLIC_`, nenhum `.env` tocado |
| 3 | Validação / injeção | 🟡 A bateria da §4 é recusada com a mensagem certa e o mass-assignment está fechado — **mas** a conferência de "já corrigida" não tem respaldo de banco (**B300**). Sem SQL cru; tudo parametrizado |
| 4 | Auth / sessão | ➖ Herdada, sem mudança |
| 5 | XSS | ✅ §4.3, provado por render |
| 6 | Dependências | ➖ `package.json` e `pnpm-lock.yaml` intocados no intervalo. ⚠️ O `package.json` do `@repo/db` mudou nesta sessão, mas só em `scripts` (§3) |
| 7 | Rate limiting | ✅ Os dois tetos antes do parse, namespace próprio (`custos:`), coerentes com a régua do painel. E o motivo do teto de leitura **voltou a valer** com o B240 fechado: cada abertura grava agora numa tabela append-only |
| 8 | Headers / CSP | ➖ Nenhum `middleware.ts` nem `next.config.*` tocado |
| 9 | Upload / SSRF | ✅ Sem upload, sem saída de rede nova |
| 10 | LGPD / exposição | ✅ Sem PHI e sem dado pessoal. `RegraNoHistorico`, o tipo do componente novo, leva `id, validFrom, corrigeId, note, faixas` — **sem `createdByAdminId`**: quem gravou fica no servidor e na trilha, não no payload. A trilha leva `key`, `validFrom`, contagem, preços, `corrigeId` e os meses afetados — margem da empresa, nenhum id de clínica |

---

## 7. Achados

| ID | Sev | Onde | O quê | Estado |
|---|---|---|---|---|
| **B300** | 🟡 | `costs.ts:113-152` · `company-cost.ts:262-266` · migration `20260814030000` | A cadeia de correções **bifurca sob concorrência**: a conferência de "já foi corrigida" lê fora da transação e o banco não tem trava — nenhum índice único toca `corrigeId`. Provado por execução: duas chamadas concorrentes gravam duas correções do mesmo alvo, e `regraVigenteEm` escolhe entre 120¢ e 999¢ por `id.localeCompare`. Agravante: um docblock afirma que "o índice único parcial impede isso no banco", terceira ocorrência da forma do B243/B291 | **aberto** — conserto na §2.6 (migration + tratamento próprio do `P2002`) |
| **B301** | 🟡 | `packages/db/package.json` · `scripts/check-app-write-grants.mts` | `db:grants` executava `GRANT … ON ALL TABLES` e derrubava os `REVOKE` de dez migrations, em silêncio. O guard que detectaria existia, estava correto e não era chamado por nada | **fechado nesta sessão** (§3) |
| **B243** | 🔵 | `grant-admin-write.sql:283-284` | O GRANT protege a linha da regra, não o significado: `INSERT` em `CompanyCostTier` é livre por `ruleId`. Sem caminho de código | **aberto** (herdado) |
| **B244** | 🔵 | `clients.ts:329` · `business-data-access.ts:1289-1290` | O `daEnv` continua descartado nos dois call-sites, e o docblock que o criou diz que exibir sem ele é proibido. A pergunta que originou o sprint segue sem resposta nas duas telas onde o dono a fez | **aberto** (herdado) |
| **B245** | 🔵 | `business-data-access.ts` | `readRegrasDeCusto` sem `take`, sobre tabela append-only sem `DELETE` | **aberto** (herdado) |
| **B246** | 🔵 | `costs.ts:88` | Erros de TIPO do Zod chegam crus e em inglês. Reconfirmado na §4: *"Too small: expected string to have >=1 characters"*, *"Invalid input: expected string, received null"* | **aberto** (herdado) |

---

## 8. Definition of done deste gate

- [x] 10 áreas percorridas sobre a superfície da D70 e os consertos desta sessão
- [x] Os três achados que reprovaram a rodada anterior conferidos um a um — **os três fechados**
- [x] Migration da D70 lida linha a linha; índices e constraints conferidos no catálogo real
- [x] Os quatro estados degenerados da cadeia exercitados; três provados inalcançáveis, um alcançável e reportado
- [x] Payload hostil executado contra o schema real; mass-assignment e `__proto__` conferidos
- [x] XSS do componente novo provado por render, não por leitura
- [x] Reintrodução checada contra onze garantias anteriores — **nenhuma reaberta**
- [x] Sondas temporárias apagadas (três arquivos `zz-*`); harness do projeto tocado **de propósito** e só na §3
- [x] Banco: uma escrita de privilégios **não intencional**, declarada na §0.1, restaurada e conferida pelo guard do projeto
- [x] Suítes usadas como prova, com o B299 fechado antes e determinismo confirmado em três rodadas
- [ ] **Ação do dono pendente** — §9

---

## 9. O que precisa de ação do dono

1. **B300 não bloqueia o `done`** (é 🟡), mas **deveria entrar antes de
   produção**. Em dev a janela é teórica: um sócio só. Em produção, com dois
   sócios olhando o mesmo número no fim do mês, "os dois clicaram quase junto"
   deixa de ser hipótese. São um `CREATE UNIQUE INDEX` e um ramo de `catch`.
2. **A migration `20260814030000_company_cost_correcao` NÃO está em produção**,
   como as outras quatro do intervalo. Caminho manual
   (`pnpm --filter @repo/db migrate:prod <host>`), e o `grant-admin-write.sql`
   reaplicado junto — agora com a linha do `CompanyCashBalance` do sprint 13.
3. **Depois de qualquer `migrate:prod`, rodar `db:check-grants`.** É a lição
   barata do B301: o único jeito de saber que as paredes estão de pé é medir.
4. **B212/B213 continuam abertos.** Esta rodada não colidiu porque não houve
   concorrência, não porque exista isolamento. `git worktree` segue sendo a
   correção registrada.

---

## 10. Resumo executivo (para o dono)

1. **Os três problemas que reprovaram a auditoria anterior estão resolvidos.** A
   tela de custos agora registra quem olhou, o endereço da tela não aceita mais
   mês inventado, e a pergunta que ficou pendurada — "pode mudar um mês já
   fechado?" — virou a D70, que respondeu melhor do que as duas opções que eu
   tinha oferecido: pode, desde que fique escrito o quê, por quem e quando.
2. **Achei um jeito de o número do custo sair errado, e é estreito.** Se duas
   pessoas corrigirem a MESMA regra no mesmo instante, as duas correções entram
   e o sistema passa a escolher entre elas por um critério que não tem nada a
   ver com a intenção de ninguém. Precisa de duas pessoas ao mesmo tempo, e de
   ninguém de fora — mas o número que sai é o que decide o rateio. O conserto é
   uma linha de banco, e vale fazer antes de produção.
3. **⚠️ Eu errei durante a auditoria, e preciso que você saiba.** Rodei um
   comando achando que ele CONFERIA as permissões do banco; ele as REESCREVIA.
   Por alguns minutos, o sistema das clínicas voltou a poder escrever nas
   tabelas que guardam quanto a Zyma paga e quanto tem em caixa. Nenhum dado foi
   alterado, produção não foi tocada, e as permissões já foram restauradas e
   conferidas uma a uma. O que ficou disso é útil: aquele comando agora recusa
   rodar sem confirmação explícita, e a conferência das paredes passou a rodar
   no `lint` — antes ela existia e ninguém a chamava.
4. **Tentei quebrar a parte nova por fora.** Id de correção inventado, id de
   outro custo, id de 10 mil letras, SQL, tentativa de se passar por outro
   admin: todos recusados. E o texto livre do campo "por que mudou" não executa
   nada na tela, mesmo com código dentro — testei renderizando de verdade.
5. **Nada de paciente foi tocado**, e todo o resto exige sessão de admin com
   2FA. Sobraram quatro apontamentos menores, os mesmos da rodada anterior,
   entre robustez e acabamento.
