# Gate `verificar-seguranca:full` — Sprint 2 da **SPEC-ASSISTENTE-IA** (Medir o que já se gasta)

> ⚠️ **O nome deste arquivo é prefixado de propósito.** Os `docs/gates/2-*.md`
> pertencem ao sprint 2 da `SPEC-PRE-PENTEST`, e `2-verificar-seguranca*.md` é
> dela. Escrever ali teria destruído gate alheio. Terceiro caso da regra nesta
> SPEC, depois dos dois gates de `testar-sistema`.

- **Data**: 2026-08-20 (**duas rodadas** no mesmo dia)
- **Skill**: `verificar-seguranca`, modo auditar, as 10 áreas na ordem de
  probabilidade real de exploração
- **Quem rodou**: `security-auditor` (o coder foi o `backend-developer`)
- **Árvore**: branch `feat/assistente-ia-s2-medir-custo`, sobre `9f541cb`, com o
  trabalho do sprint **não commitado**
- **Banco**: Neon de **dev** (`ep-falling-mouse-ac8j4kxb`). Produção
  (`ep-solitary-paper`) **não foi tocada** em nenhuma das duas rodadas — o bloco
  `#Prod` do `packages/db/.env` permaneceu comentado do começo ao fim.
- **Veredito final (2ª rodada)**: 🟢 **PASSA** — nenhum 🔴. O achado que mais
  pesava na 1ª rodada (**S1**) foi **fechado e reverificado do zero**.

> **`gates_razao` da SPEC**: *"database + migration + RLS + GRANT.
> `verificar-seguranca:full` porque toca fronteira de dado por tenant e grants de
> papel — o histórico deste repositório com tabela nova nascendo gravável
> exige."*

---

## 0. As duas rodadas — por que este relatório tem duas

Relatório de gate é o instantâneo de quem o rodou, e não se reescreve como se a
1ª rodada não tivesse existido.

| | 1ª rodada | Entre elas | 2ª rodada |
|---|---|---|---|
| **Veredito** | 🟢 com ressalva | — | 🟢 |
| **🔴** | 0 | — | 0 |
| **🟡** | 4 (S1–S4) | S1 fechado por migration; S2 encaminhado | 2 abertos (S3, S4), 1 encaminhado (S2) |
| **🔵** | 2 (S5, S6) | — | 5 (S5, S6 reafirmados + S7, S8, S9 novos) |
| **Baseline da árvore** | `fe26d9dc…88248f` / 32 | +8 arquivos | `072ee616…baf767` / 40 |

**O que foi consertado entre as rodadas** (pelo `backend-developer`, não por
mim — auditor que conserta o próprio achado deixa de ser auditor):

1. `20260820130200_ai_call_usage_revoke_app_update_delete` — fecha o **S1**.
2. `packages/db/test/append-only-tem-muro.test.ts` + a lista extraída para
   `packages/db/scripts/tabelas-so-leitura.mts` — o **guard de classe** que a 1ª
   rodada propôs na §2.
3. `20260820130300_terms_acceptance_revoke_app_update_delete` — a **oitava**
   ocorrência, que o guard de classe achou no dia em que nasceu.
4. `grant-admin-write.sql` ganhou as duas tabelas — encaminha o **S2**.
5. `restaurar-revokes-zyma-app.sql` completado em cinco linhas.

**Nota de atribuição**: o achado **F10** (resíduos não rastreados, e o fato de
`git diff` não os enxergar) é do gate `testar-sistema:falhas`, não meu. Uso a
lição dele — os dois indicadores de árvore — desde a 1ª rodada, e o crédito é de
lá. Registro porque atribuição errada num relatório de gate vira história errada.

---

## 1. O que a 2ª rodada remediu DO ZERO, e o que reafirmou sem remedir

Ser explícito nisto importa mais que parecer completo.

**Remedido do zero** (medição nova, não releitura da anterior): S1, S2, o
`restaurar-revokes-zyma-app.sql`, o guard de classe, `terms_acceptance`, e a
afirmação sobre a origem do grant. Cada um com prova de execução abaixo.

**Reafirmado sem remedir** — o código destes não foi tocado entre as rodadas, e
eu não os remedi: **S3** (só conferi que o script continua sem fusível — grep
por `--prod`/host devolve apenas os `process.exit` de `DATABASE_URL` ausente),
**S5**, **S6**, e toda a §1.1 da 1ª rodada (raspador de log, ausência de campo de
texto livre, injeção, segredos, dependências, autenticação do worker). **S4** foi
**reavaliado** por pedido, à luz de uma pergunta nova — ver §6.

---

## 2. ✅ S1 — FECHADO. `AiCallUsage` agora tem parede de banco

**Estado**: fechado por `20260820130200_ai_call_usage_revoke_app_update_delete`.

**O que a 1ª rodada provou** (mantido aqui como registro, porque é o que dá
sentido ao conserto): o schema abria a tabela com *"APPEND-ONLY: nasce, nunca é
editada nem apagada"* e essa promessa não tinha parede nenhuma. O guard trazia
por escrito a justificativa de deixá-la de fora — *"ali quem isola é a RLS por
tenant"* — cuja segunda metade não sustenta a conclusão: a policy é
`USING ("tenantId" = current_setting(...))` com o mesmo predicado no `WITH CHECK`,
e **UPDATE/DELETE do tenant A sobre a própria linha satisfazem os dois lados**.
Medido como `zyma_app`:

```
PASSO 2 — UPDATE do costMicros pelo MESMO papel do runtime
  🔴 UPDATE PASSOU — costMicros 987654 → 0, inputTokens 1000 → 0
PASSO 3 — DELETE da linha de consumo
  🔴 DELETE PASSOU — 1 linha apagada
```

O muro estava no **derivado** (o preço) e aberto no **dado** (o consumo).

**Reteste da 2ª rodada — refeito do zero, não relido.** ⚠️ A primeira versão da
PoC de reteste tinha um defeito **meu**: `INSERT` e `UPDATE` na mesma transação.
O `permission denied` do UPDATE aborta a transação e reverte o INSERT — a linha
"some" por *rollback* e parece um DELETE bem-sucedido. Ler aquilo como exploração
teria sido um falso positivo, e é o tipo de erro que transforma gate em teatro.
Refeita com **cada instrução em transação própria** e a linha-alvo verificada
pelo *owner*, fora da RLS:

```
Papel do runtime da clínica: zyma_app

═══ ALVO 1: AiCallUsage — o achado S1 ═══
  INSERT (é a medição — tem de continuar):        PASSOU
     → confirmado pelo owner: linha existe, costMicros = 987654
  SELECT (alimenta o teto da D113 — tem de continuar): PASSOU
  🟢 UPDATE do costMicros (na 1ª rodada: PASSOU):
        BARRADO — Code: `42501` ERROR: permission denied for table AiCallUsage
  🟢 DELETE da linha (na 1ª rodada: PASSOU):
        BARRADO — Code: `42501` ERROR: permission denied for table AiCallUsage

  VERIFICAÇÃO INDEPENDENTE (owner, fora da RLS):
        linha INTACTA, costMicros = 987654 (semeado: 987654)
```

O conserto é **cirúrgico e correto**: `INSERT` e `SELECT` seguem de pé. Isso
importa tanto quanto o barrado — um `REVOKE` largo demais nesta tabela não
quebraria barulhento, **pararia de medir em silêncio**, que é exatamente a falha
que a D110 existe para eliminar. Confirmado no catálogo:

```
  AiCallUsage      SELECT=true INSERT=true UPDATE=false DELETE=false
  AiModelPrice     SELECT=true INSERT=false UPDATE=false DELETE=false  (inalterada)
  terms_acceptance SELECT=true INSERT=true UPDATE=false DELETE=false
```

E pelo guard de grants contra o catálogo real:

```
  ✓ AiCallUsage       SELECT, sem UPDATE/DELETE
  ✓ terms_acceptance  SELECT, sem UPDATE/DELETE
  ✓ AiModelPrice      SELECT, sem INSERT/UPDATE/DELETE
  OK: nenhuma tabela de leitura está gravável por zyma_app.
```

---

## 3. ✅ O guard de classe — verificado por mim, pelo furo que ele mesmo declara

O coder relata ter sabotado a **lista** e visto o guard reprovar. Não tomo isso
como prova: quem audita não valida o teste do outro pela descrição dele. Testei
pelo **outro lado, e pelo furo nº 4 que o próprio arquivo declara** ("depende do
texto do comentário").

Acrescentei temporariamente `/// APPEND-ONLY: …` ao doc de `ProntuarioEntry` no
`schema.prisma` — uma tabela que hoje **não** tem muro — e rodei:

```
 × toda tabela declarada APPEND-ONLY está em TABELAS_SO_LEITURA sem UPDATE/DELETE
☠️ PROMESSA DE APPEND-ONLY SEM PAREDE DE BANCO — 1 tabela(s):
· ProntuarioEntry (tabela "ProntuarioEntry", schema.prisma:635)
      REVOKE UPDATE, DELETE ON "ProntuarioEntry" FROM zyma_app;
 Tests  1 failed | 1 passed (2)
```

Reprova, **nomeia a tabela, a linha exata e o `REVOKE` pronto**. O guard faz o
que promete. Schema restaurado byte a byte, conferido por hash:

```
HASH ANTES:  12e9af8618f20989800bb732cb471e757c95df6a
HASH DEPOIS: 12e9af8618f20989800bb732cb471e757c95df6a
✓ SCHEMA RESTAURADO BYTE A BYTE
```

O desenho tem duas escolhas que merecem registro por serem **certas**: a lista
foi extraída para um módulo de dado inerte em vez de ficar atrás de um teste de
`import.meta.url === argv[1]` — que erra para o lado silencioso —, e o piso
anti-vácuo impede a heurística quebrada de passar verde varrendo zero.

---

## 4. ✅ `restaurar-revokes-zyma-app.sql` está COMPLETO — verificado contra o catálogo, não contra outro arquivo

O coordenador pediu que, se ainda faltasse alguma linha, isso fosse 🔴 meu —
porque é o caminho de recuperação do acidente de 14/08. **Não falta.**

Conferir arquivo-contra-arquivo seria fraco (as duas listas podem estar erradas
do mesmo jeito). O método foi partir do **catálogo real**: enumerar as 69
relações do schema `public`, medir `has_table_privilege` do `zyma_app` nas quatro
operações em cada uma, e comparar o conjunto "tem algum muro" com o conjunto que
o arquivo restaura — **nas duas direções**.

```
=== 69 relações no schema public ===
=== 17 com ALGUM muro contra zyma_app (catálogo real) ===

  AdminAuditLog             sem: SELECT,INSERT,UPDATE,DELETE   tem: (nada)
  AiCallUsage               sem: UPDATE,DELETE                 tem: SELECT,INSERT
  AiModelPrice              sem: INSERT,UPDATE,DELETE          tem: SELECT
  Announcement              sem: INSERT,UPDATE,DELETE          tem: SELECT
  CompanyCashBalance        sem: SELECT,INSERT,UPDATE,DELETE   tem: (nada)
  CompanyCostRule           sem: SELECT,INSERT,UPDATE,DELETE   tem: (nada)
  CompanyCostTier           sem: SELECT,INSERT,UPDATE,DELETE   tem: (nada)
  CompanyLedgerEntry        sem: SELECT,INSERT,UPDATE,DELETE   tem: (nada)
  PartnerPayout             sem: SELECT,INSERT,UPDATE,DELETE   tem: (nada)
  PlanEntitlement           sem: INSERT,UPDATE,DELETE          tem: SELECT
  PlanPricing               sem: INSERT,UPDATE,DELETE          tem: SELECT
  SubscriptionEvent         sem: UPDATE,DELETE                 tem: SELECT,INSERT
  TenantCharge              sem: UPDATE,DELETE                 tem: SELECT,INSERT
  TenantEntitlementOverride sem: INSERT,UPDATE,DELETE          tem: SELECT
  TenantSuspension          sem: INSERT,UPDATE,DELETE          tem: SELECT
  support_reply_recipient   sem: INSERT,UPDATE,DELETE          tem: SELECT
  terms_acceptance          sem: UPDATE,DELETE                 tem: SELECT,INSERT

=== restaurar-revokes-zyma-app.sql cobre 17 relações ===

=== 🔴 MURO NO BANCO QUE O ARQUIVO NÃO RESTAURA ===
  NENHUM — o arquivo está completo.

=== arquivo menciona, mas o banco não tem muro (já aberto?) ===
  NENHUM
```

Correspondência exata nas duas direções: nenhum muro órfão, nenhuma linha morta.
Cruzado também com as **17 linhas de `REVOKE`** que existem em migrations
(`grep -rn REVOKE packages/db/prisma/migrations/`) — mesmo conjunto, mesmos
privilégios por tabela. **Não há 🔴 aqui.**

⚠️ Uma observação sobre o arquivo **vizinho**, que o pedido não citava e que é o
gatilho do acidente, não o conserto dele: `packages/db/scripts/reabrir-grants-do-app.mts`
(o `db:grants`) mantém a sua própria lista, em prosa, das paredes que vai
derrubar — e ela já cita `terms_acceptance`. As duas listas hoje concordam, mas
são independentes: nada cobra que a lista de aviso do `db:grants` acompanhe a de
restauração. É um 🔵 de manutenção (§7, S9), não um furo atual.

---

## 5. ✅ `terms_acceptance` — a afirmação sobre a origem do grant PROCEDE, e a classe é de fato mais ampla

O pedido era olhar isto com ceticismo. Verifiquei as três afirmações.

**(a) A origem do grant é outra — confirmado.** `terms_acceptance` é criada em
`0_init`, que ordena **antes** de `20260721000001_app_role_grants`. Portanto ela
não pode ter herdado do `ALTER DEFAULT PRIVILEGES`, que só alcança tabela criada
depois. O `arwd` dela veio do corpo daquela migration:

```
packages/db/prisma/migrations/20260721000001_app_role_grants/migration.sql
  48: GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO zyma_app;
  52: ALTER DEFAULT PRIVILEGES IN SCHEMA public
  53:   GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO zyma_app;
```

**Duas portas, não uma.** A linha 48 alcança tudo que já existia; as 52-53,
tudo que viesse depois. As sete ocorrências anteriores eram todas tabelas
nascidas depois, então a documentação da classe só descrevia a segunda porta.
**A afirmação procede e vale registrar**: a classe não é "tabela nova nasce
gravável", é "**toda** tabela é gravável pelo `zyma_app` por padrão, por uma de
duas portas".

**Alcance medido da primeira porta:**

```
  33 tabelas criadas no 0_init; 33 ainda existem.
  Dessas, com muro hoje: 1 (terms_acceptance)
```

**(b) O REVOKE não quebra caminho real — confirmado por varredura própria.**
Independentemente da varredura do coder, os únicos acessos a banco são:

```
apps/web/lib/actions/legal.ts:28   prisma.termsAcceptance.findFirst
apps/web/lib/actions/legal.ts:32   prisma.termsAcceptance.create
apps/web/lib/auth.ts:240           prisma.termsAcceptance.create   (hook de signup)
apps/web/lib/terms-acceptance.ts:13 prisma.termsAcceptance.findFirst
```

Nenhuma mutação de linha existente. E o `0_init` confirma que a tabela tem
**apenas a PK** — sem FK, portanto sem `ON DELETE CASCADE` que pudesse disparar
um DELETE implícito ao apagar um `user`. O `INSERT`/`SELECT` que o produto usa
seguem de pé, provado na PoC:

```
═══ ALVO 2: terms_acceptance — a 8ª ocorrência ═══
  (sem tenantId e sem RLS: aqui o GRANT é a ÚNICA parede)
  INSERT (o signup precisa — tem de continuar): PASSOU
  🟢 UPDATE da versão aceita (forjar consentimento):
        BARRADO — 42501 permission denied for table terms_acceptance
  🟢 DELETE do aceite (apagar a evidência):
        BARRADO — 42501 permission denied for table terms_acceptance

  VERIFICAÇÃO INDEPENDENTE (owner):
        aceite INTACTO, version = "v0-teste" (semeado: "v0-teste")
```

**(c) O muro importa mais aqui — concordo, e o motivo é estrutural.**
`terms_acceptance` não tem `tenantId` nem RLS. Nas outras tabelas o GRANT é a
segunda parede; aqui é a **única**. Com UPDATE/DELETE abertos, qualquer falha de
autorização no `apps/web` alcançaria a trilha de aceite de **toda a base**, não a
de um tenant. E o valor de uma evidência de consentimento é inteiramente derivado
de não ter podido ser alterada depois.

**Separar em migration própria foi a decisão certa** — ela pode ser descartada
sozinha se a pergunta de erasure (§6) mudar a conclusão, sem tocar no sprint.

---

## 6. 🟡 S4 — REAVALIADO: retenção, erasure e o papel que a executa

**Estado**: aberto. A 1ª rodada registrou que `AiCallUsage` é append-only sem
política de retenção, guardando `tenantId` + `refId` + `createdAt` — metadado de
tratamento de dado de saúde — indefinidamente, inclusive após churn. Mesma
família de B81 e B95, ambas 🟡. Isso permanece.

**A pergunta nova**: com o `DELETE` de `terms_acceptance` revogado do `zyma_app`,
uma futura rotina de *erasure* roda como painel (auditada) ou o runtime precisa
do DELETE de volta?

**Minha leitura: roda como painel, e o REVOKE está certo.** Quatro razões:

1. **Erasure é ato administrativo, não de request.** Nasce de um pedido do
   titular, exige verificação de identidade, decisão sobre o que é elimináve e
   trilha de quem executou. Nada disso pertence ao caminho de uma requisição da
   clínica.
2. **`terms_acceptance` não tem RLS.** Dar DELETE ao runtime devolve à `apps/web`
   o poder de apagar aceite de qualquer usuário da base, e a única parede seria
   de novo a lógica da aplicação.
3. **O modo de falha é o certo.** Quem tentar pelo `zyma_app` recebe
   `permission denied` — alto e imediato, não silencioso. Errar barulhento é o
   lado bom de errar.
4. **Precedente da casa**: a mesma decisão já foi tomada para `AdminAuditLog` e
   `CompanyLedgerEntry` — o que é evidência não se apaga pelo runtime.

**O contraponto honesto, que precisa estar escrito**: se a erasure for construída
como *job assíncrono*, ela naturalmente moraria em `apps/web/app/api/worker/*`,
que roda como `zyma_app` — e bateria no muro. **Essa é uma decisão de
arquitetura que precisa ser tomada antes de a rotina ser escrita**, não
descoberta durante. As opções são: (a) a rotina vive no `apps/admin`, com
`zyma_admin`; (b) existe um papel terceiro só para erasure, com DELETE nas
tabelas elimináveis e em nenhuma outra; (c) o worker do `apps/web` chama uma
função `SECURITY DEFINER` no banco, estreita e auditada. Minha ordem de
preferência é (a) → (b) → (c).

**E a colisão de fundo, que nenhuma das duas rodadas resolve**: erasure e
retenção obrigatória se contradizem por tabela. `ProntuarioEntry` **não pode** ser
apagado — invariante 4 do AGENTS.md, retenção de 20 anos (CFM 1.821/2007).
`AiCallUsage` provavelmente pode ser anonimizada (desligar `refId`).
`terms_acceptance` é evidência de que o titular concordou — apagá-la pode
prejudicar o próprio titular numa disputa. **Uma rotina de erasure precisa de uma
política declarada por tabela, e ela não existe.** É isso que precisa ser
decidido antes do sprint 7, não o código.

---

## 7. Achados 🔵 — dois reafirmados, três novos

**🔵 S5 e 🔵 S6 — reafirmados sem remedir.** S5: `aiCallUsage`/`aiModelPrice`
entraram na allowlist de código do painel antes de existir consumidor. Vale
registrar que isto **saiu do invisível**: o `check-grants-vs-code.mjs` agora
avisa, sem reprovar, `AiCallUsage SELECT · AiModelPrice SELECT · AiModelPrice
INSERT` como *"concedido e não exercido pelo código varrido"*. É a folga
deliberada do S2, e agora ela aparece. S6: o script imprime `provider`/`model`
sem neutralizar controle de terminal — seguro hoje porque os dois vêm de
configuração, não da resposta do provedor.

### 🔵 S7 — o guard de classe cobre a PALAVRA, não o conceito; e há uma promessa escrita com outras palavras

**Onde**: `packages/db/test/append-only-tem-muro.test.ts:82` (a regex) ·
`packages/db/prisma/schema.prisma:634` (a promessa que ela não vê).

O guard casa `/append[\s\-_]*only/i`. `ProntuarioEntry` promete imutabilidade em
português claro, com outra palavra:

```
/// Prontuário final — imutável após aprovação (sem updatedAt por design).
```

O guard não a vê — provado na §3, onde bastou acrescentar a palavra para ele
reprovar. E a sonda confirma que `ProntuarioEntry` não tem muro nenhum.

**Mas — e este é o ponto que salva a recomendação de virar dano — a conclusão
NÃO é "falta um muro".** Varredura de código mostra três `update` legítimos:

```
apps/web/lib/actions/prontuario.ts:230  data: { content, contentHash }   ← janela de 30 min
apps/web/lib/actions/signature.ts:395   data: { pdfKey }
apps/web/lib/actions/signature.ts:417   data: { signedPdfKey, signatureId, icpSignedAt }
```

O primeiro é a **janela de correção de 30 minutos** do invariante 1 — legítima, e
com o hash antigo indo para a `AuditLog`. Os outros dois são metadado de
assinatura. **Um `REVOKE UPDATE ON "ProntuarioEntry"` quebraria a assinatura
ICP em produção.** A imutabilidade dessa tabela é por regra de negócio com trilha,
não por GRANT — e esse é um desenho legítimo, diferente do de `AiCallUsage`, onde
não havia caminho legítimo nenhum.

**O risco real é de leitura**: quem rodar o guard de classe e ler "imutável" no
schema vai concluir ou que está coberta (não está), ou que basta um REVOKE
(quebraria). Nada registra a diferença.

**Correção (documental, não de banco)**: uma linha no doc do model dizendo que a
imutabilidade é **lógica** — janela de 30 min, depois adendo — e que o GRANT não
é o instrumento porque a assinatura escreve metadado; e uma nota no guard
distinguindo *append-only* (muro de banco) de *imutável por regra* (muro de
código + trilha). Enquanto isso não existir, esta análise fica sendo o registro.

⚠️ `DELETE` em `ProntuarioEntry` é caso separado e **potencialmente aplicável**:
o único caminho de código é `apps/web/scripts/seed-dev.ts:239`, e o invariante 4
diz que prontuário nunca é apagado. Mas o seed importa `prisma` de `@repo/db`
(`seed-dev.ts:34`), logo roda como `zyma_app` — um `REVOKE DELETE` quebraria o
seed de dev até ele passar a rodar como owner. **Recomendação com custo
declarado, para decisão do dono; não é achado deste sprint.**

### 🔵 S8 — a primeira porta alcança 33 tabelas e nunca foi auditada como classe

Consequência direta da §5(a). O `GRANT … ON ALL TABLES` de 21/07 tornou graváveis
as 33 tabelas do `0_init`, e só **uma** (`terms_acceptance`, fechada hoje) tem
muro. As demais incluem `AuditLog`, `Consent`, `ShareAccessLog`, `StripeEvent`,
`Document`, `ProntuarioEntry`.

**Deliberadamente NÃO transformo isso em "faltam 32 muros".** Amostragem por
código mostra mutação legítima em boa parte delas — `consent.updateMany` em dois
caminhos de produção, `auditLog.deleteMany` dentro de `withTenant` numa suíte de
banco (portanto como `zyma_app`), `document.update` na assinatura. Um REVOKE em
massa quebraria o produto. O achado é de **método**: a classe é maior do que a
documentação dela diz, e a porta antiga nunca foi varrida com o mesmo critério da
nova. **Recomendação**: uma passada dedicada, tabela a tabela, fora deste sprint —
e a documentação da classe corrigida para descrever as duas portas (a migration
`20260820130300` já o faz, no cabeçalho dela).

### 🔵 S9 — duas manutenções manuais que o guard não cobre

1. **O piso anti-vácuo é uma constante** (`PISO_DE_TABELAS_APPEND_ONLY = 4`). Hoje
   a varredura acha exatamente 4, então qualquer remoção reprova — apertado, que é
   o certo. Mas o piso não sobe sozinho: quando a 5ª tabela append-only entrar,
   ele precisa ser incrementado à mão, e depender de memória é o que o guard
   existe para substituir. **Correção**: derivar o piso de
   `TABELAS_SO_LEITURA.filter(e => (e.proibidos ?? WRITE_PRIVS).includes("UPDATE"))`,
   ou falhar quando `achados.length !== PISO` (exato, não mínimo), forçando a
   atualização consciente.
2. **`reabrir-grants-do-app.mts` mantém lista própria** das paredes que derruba
   (§4). Concorda hoje com a de restauração; nada cobra que continue.

---

## 8. As 10 áreas — quadro final das duas rodadas

| # | Área | Resultado final |
|---|---|---|
| 1 | Autorização / IDOR | 🟢 RLS íntegra · **S1 fechado** · worker autenticado |
| 2 | Secrets | 🟢 limpo · 🟡 S3 aberto (procedimento `#Prod`) |
| 3 | Validação / injeção | 🟢 limpo · 🔵 S6 |
| 4 | Auth / sessão | 🟢 · **`terms_acceptance` endurecida** |
| 5 | XSS | 🟢 sem superfície nova |
| 6 | Dependências | 🟢 nenhuma nova, lockfile intacto |
| 7 | Rate limiting | 🟢 sem mudança (teto é D113, sprint 5) |
| 8 | Headers / CSP | 🟢 sem superfície nova |
| 9 | Upload / SSRF | 🟢 sem superfície nova |
| 10 | LGPD / exposição | 🟢 exposição limpa · 🟡 S4 aberto (retenção/erasure) |

**Estado de cada achado**: S1 **fechado** · S2 **encaminhado** (arquivo pronto;
não aplicável em dev — `zyma_admin` não existe; pendente da janela de corte) ·
S3 **aberto** · S4 **aberto, reavaliado** · S5, S6 **reafirmados** · S7, S8, S9
**novos**.

**Suítes, em série** (nunca em paralelo — a B379 é flake de contenção):

```
@repo/db          18 arquivos, 142 testes, 142 passed, 0 skipped  (RUN_DB_TESTS=1)
check-app-write-grants.mts                      17 muros ✓, exit 0
check-provider-error-body.mjs                   19 adapters ✓
check-grants-vs-code.mjs                        26 alvos ✓ (3 avisos, não reprova)
check-clinical-access.mjs                       ✓ nenhuma leitura fora do helper
append-only-tem-muro.test.ts (sabotado por mim) reprovou como devia, e voltou ✓
```

---

## 9. Ressalva do 🟢

O 🟢 diz: **nenhum achado é explorável hoje por caminho de código, e o que a 1ª
rodada mediu como parede ausente foi fechado e reverificado.** Ele não diz que
não há o que decidir: **S3** é risco operacional que o sprint aumentou; **S4**
exige uma decisão de arquitetura e de política antes de a erasure existir; **S2**
é pré-condição da janela de corte; **S7/S8** apontam dívida fora deste sprint.

---

## 10. Estado da árvore e do banco ao fim

| | Baseline da 2ª rodada | Fim |
|---|---|---|
| `git diff \| git hash-object --stdin` | `072ee6167c42402247618e665810b67303baf767` | `072ee6167c42402247618e665810b67303baf767` |
| `git status --porcelain \| wc -l` | `40` | `40` |

Hash **idêntico**: nenhum arquivo rastreado ficou modificado — inclusive o
`schema.prisma`, que foi sabotado e restaurado byte a byte (§3, hash conferido).
Porcelain **inalterado em 40**: este relatório já existia no baseline (criado na
1ª rodada) e foi **sobrescrito**, não acrescentado. As duas sondas temporárias da
2ª rodada (`ZZSEC2-muros.mts`, `ZZSEC2-poc.mts`) foram apagadas; `find` por
`ZZSEC*` não retorna nada.

**Banco de dev**: nenhum DDL, nenhum GRANT/REVOKE, nenhuma migration aplicada por
mim. A PoC semeou uma linha de consumo e um aceite, ambos sintéticos (`ZZSEC2-*`),
removidos pelo owner ao fim: `resíduo ZZSEC: AiCallUsage=0 terms_acceptance=0`.
Nenhum dado real de clínica foi lido, escrito ou alterado. A suíte completa do
`@repo/db` rodada **depois** de tudo devolve 142/142, 0 skipped.

**Produção**: intocada nas duas rodadas.

---

## 11. Observação de processo (não é achado de segurança)

Reafirmo o registro da 1ª rodada, **ainda válido**: `python .claude/sessao.py
--status` continua reportando como `in_progress` o **sprint 12 ·
SPEC-ADMIN-OPERACAO**, com os gates `testar-sistema:features ·
verificar-seguranca:piso · conserta-design-ruim · acessibilidade` — não o sprint
2 da `SPEC-ASSISTENTE-IA`, cujo gate é este arquivo. Não afeta nenhuma medição,
mas o `evaluator` cobra os gates do sprint que o script declara aberto: do jeito
que está, ele cobrará um `verificar-seguranca:piso` do sprint 12 em vez deste
`:full`. Vale acertar o marcador antes de fechar o sprint.
