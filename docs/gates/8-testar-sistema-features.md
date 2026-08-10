# Sprint 8 · `testar-sistema:features`

| | |
|---|---|
| **Data** | 2026-08-10 |
| **Dono do gate** | `qa-tester` (Claude Code) |
| **Veredito** | 🔴 **reprova** — 1 acceptance criterion do 8.2 falha na prática (**B85**, achado e reproduzido aqui). Tudo o mais que este gate exerceu passou |
| **Escopo** | Sprint 8, features 8.1 a 8.4 — suspensão e reativação de clínica (D61–D66) |

## ⚠️ Os números são POR PACOTE, não por turbo

O `pnpm` está quebrado nesta máquina (`Permission denied` no binário), então
`turbo test` não roda. Cada suíte foi executada pelo bin local do próprio pacote
(`./node_modules/.bin/vitest run`), e o `tsc` por
`node ../../node_modules/typescript/bin/tsc --noEmit`. O total é soma manual;
não há relatório agregado do turbo para conferir contra.

⚠️ **A árvore se moveu durante o gate.** Os gates `testar-sistema:falhas`,
`acessibilidade` e `conserta-design-ruim` do mesmo sprint rodaram em paralelo e
escreveram no mesmo working tree — `test/suspensao-sabotagem.test.ts` apareceu e
cresceu, e `suspension-dialog.tsx` ganhou o conserto de foco entre etapas. Os
números abaixo são do último snapshot (19h26).

## O que este gate ACRESCENTOU à malha

⚠️ **Registrado com todas as letras, porque era o buraco mais caro do sprint:**
quando este gate começou, **não existia um único teste sobre
`apps/admin/lib/actions/suspension.ts` nem sobre as funções novas de
`business-data-access.ts`.** O que havia cobria as duas pontas — o guard do
`apps/web` e o schema em `@repo/contracts` — e deixava o miolo (a ordem entre os
dois sistemas, a idempotência, o conteúdo da trilha, os dois e-mails) sem nada.
A ordem é **uma linha de código em cada sentido**, o instinto empurra para o
lado errado, e inverter produz o desfecho que a D61 existe para impedir.

| Arquivo novo | Testes | O que ele prova |
|---|---|---|
| `apps/admin/test/suspensao-acoes.test.ts` | **40** | A orquestração. SDK do `stripe` dublado na fronteira do PACOTE (como `cupons-acoes.test.ts`), então `lib/stripe-admin.ts` roda de verdade. Log ÚNICO (`h.ordem`) onde Stripe e banco escrevem na sequência real |
| `apps/admin/test/suspensao-banco.test.ts` | **28** | O lado do banco com o módulo REAL e o Prisma dublado — conteúdo da trilha, o CAS, as leituras das duas listagens, e o **GRANT por coluna** |
| `apps/web/test/suspensao-porta-do-export.regressao.test.ts` | 5 (**1 vermelho**) | A reprodução do B85. Nasce vermelho de propósito |

### As três provas que mais valem, e a contraprova de cada uma

Teste que nunca reprovou não prova nada. Cada uma abaixo foi verificada por
**mutação**: o código foi quebrado de propósito, o teste reprovou, o código foi
restaurado (`git checkout`, árvore conferida limpa depois).

| Prova | Mutação aplicada | Resultado |
|---|---|---|
| `behavior: "void"` na pausa | trocado por `keep_as_draft` | 🔴 reprovou — *"suspender PAUSA com behavior void"* |
| `pause_collection: ""` na retomada | trocado por `null` | 🔴 reprovou — `null` é "não mexa neste campo" no `Emptyable<T>`, e passaria sem erro e **sem efeito** |
| Ordem da reativação (banco → Stripe) | Stripe movido para antes do banco | 🔴 reprovaram **3** testes |
| **UPDATE por coluna na reativação** | acrescentado `stripeSubId: null` ao `data` | 🔴 reprovaram 2 — ver abaixo |

O último merece destaque: em produção o `zyma_admin` tem
`GRANT UPDATE ("reactivatedAt", "reactivatedByAdminId")` e mais nada, mas **em
dev o painel roda como `neondb_owner` e o papel `zyma_admin` nem existe** (a
sonda confirmou). Um campo a mais naquele `data` passa em dev, passa no CI,
passa na revisão — e explode em PRODUÇÃO com `permission denied for column` na
hora de devolver o acesso a uma clínica que está sem ele. É a mesma família do
`42704` que já derrubou a primeira versão desta migration. Este teste é o único
lugar do repositório onde aquele GRANT tem consequência antes de produção.

## O que foi exercido

| Pacote | Arquivos | Testes | Resultado |
|---|---|---|---|
| `apps/admin` | 29 | **634** | 🟢 todos passam |
| `apps/web` | 33 (+1 pulado) | **363** (+6 pulados) | 🔴 **1 falha** — a reprodução do B85 |
| `packages/contracts` | 16 | **316** | 🟢 |
| `packages/ui` | 8 | **77** | 🟢 |
| `packages/db` | 2 (+14 pulados) | **26** (+104 pulados) | 🟢 no que roda |

Os 104 pulados do `packages/db` estão atrás de `RUN_DB_TESTS=1` e **escrevem** no
banco. Não foram rodados: a régua desta sessão é sonda somente-leitura.

### Verificações além da suíte

| O quê | Comando | Resultado |
|---|---|---|
| Compilação de produção (admin) | `next build` | 🟢 11 rotas |
| Compilação de produção (web) | `next build` | 🟢 — **`/clinica-suspensa` compila** |
| Tipos | `tsc --noEmit` em `admin`, `web`, `contracts`, `db` | 🟢 zero erros nos quatro |
| Lint | `eslint . --max-warnings 0` no `apps/admin` | 🟢 limpo (exit 0 conferido, não do `tail`) |
| Guard de dado clínico | `node scripts/check-admin-access.mjs` | 🟢 |
| Muros de escrita do `zyma_app` | `check-app-write-grants.mts` (catálogo real, dev) | 🟢 6 tabelas, `TenantSuspension` inclusa |

### Sonda de banco (DEV, somente leitura)

`_prisma_migrations`, `pg_catalog`, `information_schema` — nenhuma escrita.

- **Migration**: `20260810000000_tenant_suspension` aplicada
  (`finished_at = 2026-08-10T20:50:06Z`). ⚠️ **Há uma segunda linha, com
  `rolled_back_at = 20:49:56`** — é a tentativa que falhou com `42704` e está
  documentada na própria migration. Inofensiva em dev; ver "não cobriu".
- **Tabela**: 9 colunas, conforme o modelo.
- **Enum** `SuspensionReason`: **6 valores**, na ordem da §11.1 dos Termos.
- **Índice PARCIAL**: `CREATE UNIQUE INDEX "TenantSuspension_tenant_aberta_unica"
  ON ... ("tenantId") WHERE ("reactivatedAt" IS NULL)` — **existe no banco**.
- **RLS**: `relrowsecurity = true`, `relforcerowsecurity = true`.
- **Policies**: exatamente **1** (`tenant_isolation`, `ALL`), com `USING` e
  `WITH CHECK` sobre `current_setting('app.current_tenant', true)`.
- **Grants**: `zyma_app` tem `SELECT` e nada mais. `zyma_admin` **não existe
  neste banco** — como o AGENTS.md registra.
- **Volumetria**: 22 clínicas, 0 linhas em `TenantSuspension`.

## Critério a critério

Legenda: 🟢 passou · 🟡 passou com ressalva ou pendente de sessão · 🔴 reprovou.

### 8.1 — o estado como evento

| Acceptance criterion | | Evidência |
|---|---|---|
| Migration + sonda: tabela, enum 6, índice PARCIAL, RLS enabled+forced, 1 policy | 🟢 | Sonda acima, item a item |
| `zyma_app` tem SELECT e MAIS NADA | 🟢 | `check-app-write-grants.mts` verde no catálogo real |
| `grant-admin-write.sql` concede UPDATE POR COLUNA | 🟡 | O arquivo traz as duas linhas certas (`:198-199`), mas **não é executável em dev** — o papel não existe. Conferido por leitura + pelo teste de comportamento novo (mutação acima) |
| Guard de dado clínico verde com o model no allowlist | 🟢 | `check-admin-access.mjs` |

### 8.2 — o gate no `apps/web`

| Acceptance criterion | | Evidência |
|---|---|---|
| Clínica suspensa é barrada em /agenda, /pacientes e demais | 🟡 | `app-context-suspensao.test.ts` prova o guard das PÁGINAS. ⚠️ A porta paralela `getApiContext` **não** lê a suspensão — é o **B79**, aberto pelo gate de segurança, e ele cai dentro deste critério |
| **Clínica suspensa EXPORTA o acervo (D65)** | 🔴 | **B85.** As três actions têm a exceção; a única página que renderiza o `ClinicExportCard` **não tem** — laço de redirect. Reproduzido |
| Clínica suspensa ABRE CHAMADO | 🟢 | `/suporte` não faz guard próprio: herda o do layout, que tem a opção. Provado por contraste no teste do B85 |
| Suspensão vence assento inativo na ordem das mensagens | 🟢 | `app-context-suspensao.test.ts` — e o caso inverso também |
| A opção aparece em exatamente cinco arquivos | 🟢 | Teste de alcance verde. ⚠️ Passará a esperar **seis** quando o B85 for corrigido — conferido aplicando o fix e revertendo |

### 8.3 — a ação

| Acceptance criterion | | Evidência |
|---|---|---|
| Stripe fora no meio ⇒ clínica ATIVA, banco intocado | 🟢 | 3 casos novos; a asserção que vale é `h.suspendTenantArgs.toHaveLength(0)`, não o código de erro |
| Banco falhando após o Stripe ⇒ Sentry + `tenant.suspension_partial` com os dois ids + tela com o estado real | 🟢 | 5 casos, incluindo *"NÃO reusa a literal `tenant.suspended`"* e *"nenhum aviso sai"* |
| Reativar desfaz os dois lados, na ordem inversa | 🟢 | Ordem observada, não presumida; contraprova por mutação |
| Suspender duas vezes não cria segunda pausa nem segunda linha | 🟡 | Provado nos dois níveis: chave idêntica no Stripe, e P2002 → `TenantAlreadySuspendedError` → **409, nunca 500**. ⚠️ Ressalva **B78**: a chave nasce de carimbo do CLIENTE, e o replay dela pode fazer o Stripe devolver 200 sem pausar |
| Motivo é código: não existe caminho que grave prosa na `AdminAuditLog` | 🟡 | Prosa no motivo morre na validação **antes** de Stripe, banco e trilha; os 6 códigos fazem round-trip; varredura que reprova qualquer string com espaço em qualquer metadata. ⚠️ Ressalva **B81**: o `caseRef` é texto livre e vai para a trilha |
| E-mail da clínica NEUTRO; admins com quem/quem/por quê; `CONTA_DE_TESTE` não avisa a clínica | 🟢 | 8 casos, incluindo *"o rótulo interno NÃO sai no e-mail da clínica"* e *"quem suspendeu não recebe o próprio aviso"* |
| **`stripeSubId` nulo não impede a suspensão** (caso alternativo) | 🟢 | 4 casos: sem assinatura, sem linha de `Subscription`, e 404 do Stripe (`resource_missing`) — todos suspendem, com `cobrancaPausada: false` e `stripeSubId` gravado `null` |

### 8.4 — a tela

| Acceptance criterion | | Evidência |
|---|---|---|
| Etapa 2 nomeia os três efeitos, e diz quando a clínica NÃO será avisada | 🟢 | Cobrança, aviso (com o ramo de `CONTA_DE_TESTE`) e export preservado, os três no `<ul>` da etapa 2 |
| Estado de suspensão visível na lista e no detalhe, 375px e desktop | 🟡 | O caminho de dados está provado ponta a ponta pelos testes novos de `readActiveSuspension`/`readActiveSuspensionsFor`, e o selo existe nos dois componentes. **A conferência visual exige sessão 2FA e não foi feita** |
| Dark mode íntegro | ⏸ | Fora deste gate — `conserta-design-ruim` |
| Gate: `conserta-design-ruim` e `acessibilidade` verdes | ⏸ | Rodando em paralelo. ⚠️ O de acessibilidade já achou e consertou um defeito que **reforça este critério**: as duas etapas reusam o mesmo nó DOM do botão, e o foco ficava nele — Enter repetido confirmava a suspensão sem a etapa 2 ser lida, colapsando a mitigação inteira da tela |

## 🔴 O bug achado por este gate — proposta para `docs/BUGS.md`

Reproduzido com teste ANTES de qualquer conserto, como manda a régua. **Nenhum
código de produção foi alterado por este gate** — o fix foi aplicado só para
medir o alcance e revertido em seguida (`git status` conferido limpo).

> \| B85 \| 2026-08-10 \| 🔴 \| web/export · a porta da D65 é inalcançável \| SPEC-ADMIN-OPERACAO sprint 8 (8.2) · D65 \| As três actions de exportação passam `allowSuspendedTenant: true` (`apps/web/lib/actions/clinical-export.ts:98,315,352`) e o teste de alcance confirma. **Mas ninguém chega a chamá-las.** A única página que renderiza o `ClinicExportCard` é `apps/web/app/(app)/ajustes/cobranca/page.tsx`, e ela chama `requireAppContext({ skipBillingGate: true })` **sem** a opção (`:77`). O layout do grupo `(app)` deixa passar, a PÁGINA redireciona para `/clinica-suspensa` — que por sua vez oferece *"Ir para a exportação →"* apontando para `/ajustes/cobranca` (`app/clinica-suspensa/page.tsx:104`). **Laço entre o aviso e o destino que ele indica.** A exportação existe no servidor e não existe para a clínica, que é o desfecho que a D65 chama de risco jurídico maior que a suspensão inteira: prontuário retido por bloqueio comercial, com dever de guarda de 20 anos (CFM 1.821/2007). O teste de alcance não pegou porque ele conta quem TEM a chave e não pergunta se o corredor até a porta está aberto — a mesma cegueira que o B79 registra do outro lado \| Acrescentar `allowSuspendedTenant: true` em `cobranca/page.tsx:77` **e** incluir o arquivo em `PERMITIDOS` no `app-context-suspensao.test.ts` (o alcance passa de cinco para seis). Verificado: com o fix, `suspensao-porta-do-export.regressao.test.ts` fica verde e o teste de alcance reprova por esperar cinco \| **aberto** — dono: `fullstack-developer`. Reprodução em `apps/web/test/suspensao-porta-do-export.regressao.test.ts` (nasce VERMELHO) \|

### Reprodução manual

1. Suspender uma clínica pelo painel.
2. Entrar no app como membro dela → cai em `/clinica-suspensa`.
3. Clicar em **"Ir para a exportação →"**.
4. Volta para `/clinica-suspensa`. Repetir indefinidamente.

## Descobertas fora da SPEC — propostas de atualização

Nenhuma altera decisão; todas são texto que a SPEC não previu e que o código já
resolveu de um jeito específico.

1. **Reativar não avisa ninguém.** A D62 manda avisar ao suspender e a D64
   avisa os demais admins do mesmo ato; nenhuma das duas fala da reativação. A
   clínica descobre que voltou tentando entrar. É defensável, mas hoje é
   silêncio por omissão, não por decisão — **fixei o comportamento atual num
   teste** para que mudá-lo seja deliberado. Sugiro uma linha no `8.3`
   dizendo qual dos dois é.
2. **A reativação lê o `stripeSubId` da `Subscription`, não o da linha de
   suspensão.** Se a assinatura mudou durante a suspensão, retoma-se a atual e
   não a que foi pausada. Provavelmente é o que se quer — mas a SPEC não diz, e
   a `TenantSuspension` guarda o id justamente para saber o que foi pausado.
3. **O critério de alcance do 8.2 fixa o NÚMERO cinco.** Número em acceptance
   criterion envelhece: o fix do B85 o torna seis, e a leitura literal do
   critério passa a reprovar um código correto. Sugiro trocar por "aparece
   exatamente na lista nomeada", que é o que o teste de fato faz.

## O que este gate NÃO cobriu

- **Interação real no painel e no app.** Nenhuma tela foi aberta em navegador:
  o painel exige sessão com 2FA TOTP e não há self-signup. Tudo em 8.4 que
  depende de olho humano — selo em 375px, dark mode, o diálogo de duas etapas
  na prática — fica **pendente**, nunca aprovado. O B85 foi achado LENDO o
  caminho, não navegando; a navegação provavelmente acharia mais.
- **O banco sob o papel `zyma_admin`.** Ele não existe em dev. O `GRANT UPDATE`
  por coluna, o `SELECT, INSERT` sem `DELETE` e o comportamento da RLS sob um
  papel `NOBYPASSRLS` **só serão exercidos em produção**. É a maior lacuna
  estrutural deste sprint, e ela não é consertável por teste nesta máquina.
- **A RLS da `TenantSuspension` contra o banco real.** Existe
  `packages/db/test/support.rls.test.ts` para o suporte; **não existe o
  equivalente para esta tabela**, e os testes de banco escrevem (atrás de
  `RUN_DB_TESTS=1`), o que esta sessão proíbe. A sonda prova que a policy
  ESTÁ LÁ; nada prova que ela BARRA. Recomendo um
  `packages/db/test/tenant-suspension.rls.test.ts` no molde do de suporte.
- **A migration em PRODUÇÃO.** Aplicada só em dev. O passo manual do AGENTS.md
  continua pendente, e junto dele o `grant-admin-write.sql` — que **não é
  migration** e precisa ser aplicado à mão no mesmo corte. Sem ele, o painel em
  produção não consegue nem inserir a suspensão nem reativá-la.
- **Chamada real ao Stripe.** Nenhuma. O SDK é dublado; nenhum recurso foi
  criado ou alterado em conta nenhuma. Em particular, **o B78 (replay da chave
  de idempotência) não foi reproduzido contra o Stripe de verdade** — a
  conclusão daquele bug vem da documentação da API, não de medição.
- **Carga.** Irrelevante aqui: 22 clínicas, e a suspensão acrescenta **uma**
  query ao guard — na MESMA rodada `Promise.all` das outras duas, então o custo
  é o `max` e não a soma. A lista de clientes ganhou uma query por PÁGINA
  (`readActiveSuspensionsFor`), não por linha. Veredito de arquitetura:
  **confortável**, nenhum gatilho de escala a 50%.
- **Duplicação entre gates.** `suspensao-acoes.test.ts` (este gate) e
  `suspensao-sabotagem.test.ts` (gate `:falhas`) foram escritos em paralelo e
  se sobrepõem em ordem, idempotência e falha parcial. Os dois passam e nenhum
  é redundante inteiro — mas **antes do PR isso merece uma passada de
  reconciliação**, senão o sprint entrega ~30 testes duplicados.
