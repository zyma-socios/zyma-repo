# Proposta de sprint 8 — SPEC-ADMIN-OPERACAO · Controle sobre o cliente: suspender, restaurar e ter trilha

> **STATUS: PROPOSTA. NÃO EXECUTAR.** Este documento não é prompt de execução —
> é o desenho que precisa da resposta do dono às perguntas **P24–P30** antes de
> virar sprint. A `docs/specs/SPEC-ADMIN-OPERACAO.json` **não foi tocada**: ela
> é a fonte da verdade e só muda depois da aprovação. O bloco pronto para colar
> está na última seção.
>
> Pedido do dono, 10/08/2026: *"Percebi que não consigo editar as informações do
> cliente, apenas configurar exceções. É interessante eu ter controle quase que
> completo do cliente para caso haja alguma denúncia ou algo do tipo eu possa
> fazer isso sem precisar ficar abrindo o Neon ou fazer via SQL."*
>
> Autor: `product-manager` · Insumos: `AGENTS.md` (invariantes 4, 7, 8) ·
> `docs/DESIGN-ADMIN.md` §A2 e §4 · `SPEC-ADMIN-OPERACAO.json` (D51, D53, D54,
> D58, D59, DIV1, DIV4) · `packages/db/prisma/sql/grant-admin-write.sql` ·
> `apps/admin/lib/business-data-access.ts` · `apps/web/lib/app-context.ts` ·
> `docs/legal/politica-privacidade-termos-v1.0.md` §11.

---

## 1. A pergunta que o pedido não responde

O pedido tem duas metades e elas não são a mesma coisa:

1. **"não consigo editar as informações do cliente"** — um diagnóstico de
   ausência de tela.
2. **"para caso haja alguma denúncia … sem precisar abrir o Neon"** — o
   problema real, que é **não ter instrumento de reação**.

A segunda metade é a que dói. A primeira é o que se enxerga da janela. Antes de
desenhar qualquer campo editável, a pergunta é: **quais são os casos reais, e
qual é a AÇÃO que resolve cada um?**

Levantei oito. Nenhum deles é resolvido por editar o CNPJ.

| # | Caso | A ação que de fato resolve | Existe hoje? |
|---|---|---|---|
| 1 | **Denúncia** — uso indevido, conteúdo ilícito, suspeita de vazamento | **Cortar o acesso agora**, com motivo e trilha. E **preservar** o estado — editar o cadastro de uma clínica sob apuração é adulterar prova | ❌ nada. Só SQL |
| 2 | **Ordem de autoridade** — judicial, ANPD, conselho | Suspender + preservar + exportar sob demanda | ❌ nada. Só SQL |
| 3 | **Inadimplência** | Nada de novo: Stripe → webhook → `PAST_DUE` → `enforceSubscriptionGate` já bloqueia (`apps/web/lib/billing.ts:87-94`) | ✅ existe. Falta só o **ressincronizar com o Stripe** quando o webhook falha (§A2, bug B4) |
| 4 | **Pedido do próprio cliente** — mudou a razão social, quer trocar o nome | Autoatendimento **no `apps/web`** — e ele **não existe**: não há tela de "Dados da clínica" em `/ajustes` | ❌ e o buraco está no app errado |
| 5 | **Erro de cadastro no onboarding** | Corrigir a montante. Ver o achado do §2.2: o campo que mais se quer corrigir **nunca é pedido a ninguém** | ❌ e o conserto não é no admin |
| 6 | **Encerramento de contrato** | Stripe cancela; a retenção de 20 anos impede apagar (invariante 4); a portabilidade LGPD **já existe** (`apps/web/lib/clinical-export.ts`, acionada pela própria clínica) | ✅ existe |
| 7 | **Conta de teste / clínica duplicada** | Suspender e sumir da lista operacional. Apagar é proibido quando há dado vinculado | ❌ nada |
| 8 | **"Removeram meu acesso" / o dono saiu da clínica** | Ver **quem são as pessoas** e agir sobre acesso — é o §A2 onda 2, nunca construído | ❌ nada |

**A hipótese do dono se confirma, e com folga.** De oito casos:

- **quatro** (1, 2, 7, e o pior cenário do 8) se resolvem com **suspender o
  acesso e ter trilha**;
- **dois** (3, 6) **já estão resolvidos** e ninguém percebeu, porque a tela não
  conta essa história;
- **dois** (4, 5) precisam mesmo de edição de cadastro — **mas no `apps/web`,
  pela própria clínica**, não no painel.

Nenhum caso pede "editar o CNPJ pelo admin". O que o dono chamou de "controle
quase completo" é, no uso real, **um botão que ele não tem** — não um formulário
de dez campos.

---

## 2. Onde eu discordo do que foi pedido, e por quê

### 2.1. Editar dado cadastral da clínica pelo painel é o instrumento errado

A clínica é **Controladora** dos dados dos pacientes dela e titular do próprio
cadastro; a Zyma é **Operadora** — está escrito nos próprios termos
(`docs/legal/politica-privacidade-termos-v1.0.md` §1.3). Alterar o cadastro dela
**sem pedido dela** é a Zyma agindo fora de instrução: cria exposição em vez de
proteção, e é a exposição que ninguém vê chegando, porque parece zelo.

O caminho certo para os casos 4 e 5 é **autoatendimento no `apps/web`**, com
trilha do lado da clínica (`AuditLog`, que já existe). O painel entra depois, se
entrar, como exceção assistida — nunca como caminho principal.

**Recomendação:** editar cadastro fica **Won't** nesta fase, com gatilho
registrado (§5).

### 2.2. 🔴 O CNPJ não é um campo com erro — é um campo que o produto nunca pede

Achado do inventário, e ele muda o problema: **`cnpj` não é coletado em lugar
nenhum do produto.** Ele é `additionalField` do plugin de organização do Better
Auth (`apps/web/lib/auth.ts:261`, `input: true, required: false`), e a busca
por `cnpj` em `apps/`/`packages/` devolve apenas: a leitura do painel
(`client-detail.tsx:153` → *"CNPJ não informado"*), o `select` do
`business-data-access.ts`, a `searchKey` da D58, testes e **seeds**. O
onboarding (`apps/web/app/(onboarding)/onboarding/page.tsx`) não tem o campo.

Consequência prática: **em produção toda clínica tem `cnpj = null`.** Construir
edição de CNPJ no admin não conserta dado errado — **transforma o painel no
único ponto de entrada de um dado cadastral da clínica**, digitado pela Zyma,
sem pedido registrado. É o pior dos dois mundos sob a LGPD.

Se o CNPJ importa (e importa: nota fiscal, contrato, a própria busca da D58), o
trabalho é **pedir no onboarding e deixar a clínica editar** — item de
`SPEC-WEB-SITE`, não deste sprint.

### 2.3. O fato do `slug` está errado — e a conclusão continua a mesma, por outro motivo

O briefing registra como fato que *"`slug` é identificador em URL; renomear
quebra links existentes"*. **Conferi e não é o caso.** O `slug` nasce em
`onboarding/page.tsx:109-110` como `slugify(nome)-<sufixo aleatório>` e aparece
em exatamente três lugares, **todos de exibição**: `clients-table.tsx:139`,
`client-detail.tsx:151` e `clinic-context.tsx:61`. Nenhuma rota do `apps/web`,
`apps/site` ou `apps/admin` roteia por slug — o app resolve o tenant pela
`session.activeOrganizationId` e o painel por `[tenantId]`.

Corrigir o fato **não muda a recomendação, muda o argumento**: renomear o slug
não quebra link nenhum — **também não serve para nada**, porque ele é invisível
para a clínica e carrega sufixo aleatório. É `@unique` (colisão é erro a
tratar) e alimenta a `searchKey`. Editar slug é trabalho sem beneficiário
identificado → **Won't**, por irrelevância, não por risco.

> Registro isto explicitamente porque a regra do projeto é reportar divergência
> doc↔código, nunca resolvê-la em silêncio. Se o Better Auth usar `slug` em
> algum fluxo que a varredura não pegou, o coder que encontrar deve reabrir.

### 2.4. "Controle quase completo" é o gatilho da DIV1 — mas não pela porta que se imagina

A DIV1 (RBAC) tem hoje dois ramos vivos: a primeira pessoa não-sócia com conta,
e a aba Financeiro (§A7). **Este pedido é um terceiro ramo, e mais afiado que os
outros dois**, porque suspender uma clínica não é ver um número: é **desligar o
acesso ao prontuário de pacientes reais** com um clique, e hoje qualquer
`AdminUser` autenticado faria isso.

**Minha posição:** o RBAC **não** deve ser antecipado para a v1 — pela mesma
régua da **D54**, que já resolveu esta discussão para cupons: com três sócios não
há "menor confiança" para separar, e o que protege nessa escala são as travas
compensatórias (dois passos, motivo obrigatório, auditoria com payload completo,
histórico visível na tela, reversibilidade). Suspensão é **reversível em um
clique** — diferente de cupom, que mexe em cobrança de forma permanente.

**Mas** a onda 2 (ver membros, disparar reset de senha) é outra conversa: ali o
painel passa a ver identidade de pessoa cross-tenant, e aí o gatilho da DIV1
dispara de verdade. Ver **P28**.

---

## 3. Por que suspensão é uma coisa nova, e não um atalho pelo que já existe

Três atalhos tentadores, os três errados:

**"Cancela no Stripe."** Conflaciona estado comercial com estado disciplinar.
Para a cobrança (que talvez você não queira parar durante uma apuração), aparece
para o cliente como cancelamento, é caro de reverter, e polui a única fonte de
verdade de faturamento. Além disso o painel **não escreve** em `Subscription` por
desenho — o webhook é o único caminho (§A2).

**"Desativa os assentos (`member.seatState`)."** O `seatState` é **comercial**,
não disciplinar: o comentário do schema é explícito (*"o motivo é comercial (a
clínica desceu de plano), não disciplinar"*). Usá-lo para suspender destrói a
semântica do downgrade e do `countMedicoSeats`. E o painel não tem `GRANT` de
escrita em `member` de qualquer forma.

**"Coluna `suspendedAt` em `organization`."** Exigiria `GRANT UPDATE ON
"organization"` — a tabela é hoje **`SELECT` puro** para o `zyma_admin`
(`grant-admin-write.sql:65`), e o `UPDATE` de tabela em Postgres é da linha
inteira salvo `GRANT` por coluna. Abrir escrita na tabela de identidade da
clínica para ganhar um booleano é pagar caro por pouco — e reintroduz a **DIV4**
(duas edições concorrentes, a segunda vence em silêncio).

**Suspensão é um EIXO PRÓPRIO**, e a forma certa dela é **evento**, não estado.

---

## 4. O desenho proposto

### 4.1. `TenantSuspension` — evento, não coluna

```prisma
/// Suspensão administrativa de uma clínica (sprint 8). É um LOG DE ATOS, não
/// um estado: cada linha é um ato irreversível ("suspendi", "restaurei") e o
/// estado corrente é a linha mais recente do tenant.
///
/// POR QUE EVENTO E NÃO COLUNA — três razões que se somam:
/// (1) `organization` continua SELECT puro para o zyma_admin. A tabela de
///     identidade da clínica não ganha escrita para caber um booleano.
/// (2) A DIV4 (lock otimista) NÃO se aplica: não há UPDATE a perder. Dois
///     admins agindo ao mesmo tempo produzem DUAS linhas, as duas visíveis,
///     e a última vale. O modo de falha silencioso da DIV4 deixa de existir
///     aqui em vez de ser herdado.
/// (3) O histórico É o produto: "esta clínica já foi suspensa três vezes" é
///     exatamente o que uma apuração pergunta primeiro. Coluna não guarda isso.
///
/// Mesmo espírito da restrição de modelo do §A7 (custo é fluxo de eventos, o
/// agregado é leitura) e da AdminAuditLog (append-only garantido pelo banco).
model TenantSuspension {
  id          String           @id @default(cuid())
  tenantId    String           // → organization.id
  act         SuspensionAct    // SUSPEND | RESTORE
  reasonCode  SuspensionReason
  /// Referência EXTERNA ao caso: id de SupportTicket, número de ofício, link
  /// do documento. NUNCA texto livre narrando o caso — ver §4.3.
  caseRef     String?
  /// AdminUser.id. Sem cascade: a autoria sobrevive à remoção da conta,
  /// mesmo padrão de AdminAuditLog e Announcement.
  adminUserId String
  createdAt   DateTime         @default(now())

  @@index([tenantId, createdAt])
}

enum SuspensionAct { SUSPEND RESTORE }

/// Espelha a cláusula 11.1 dos termos ("violação, uso ilícito, fraude,
/// inadimplência ou ordem de autoridade competente"). INADIMPLENCIA NÃO ENTRA
/// de propósito: quem bloqueia inadimplente é o Stripe pelo gate de assinatura,
/// e ter dois caminhos para o mesmo bloqueio produz clínica bloqueada duas
/// vezes e destravada uma só.
enum SuspensionReason {
  DENUNCIA_EM_APURACAO
  ORDEM_DE_AUTORIDADE
  SUSPEITA_DE_FRAUDE
  PEDIDO_DA_PROPRIA_CLINICA
  ENCERRAMENTO_DE_CONTRATO
  CONTA_DE_TESTE
}
```

### 4.2. 🔴 Os dois muros de banco que uma implementação ingênua erra

**(a) A tabela nasce GRAVÁVEL pelo `zyma_app`.** O `ALTER DEFAULT PRIVILEGES` da
migration `20260721000001` alcança toda tabela nova — é a **quinta vez** que essa
cláusula morde (depois de `PlanEntitlement`, `PlanPricing`, `Announcement` e a
view da D59). Aqui ela morderia pior que nas quatro anteriores: **a clínica
suspensa poderia apagar a própria suspensão pelo `zyma_app`.** Exige, na mesma
migration, `REVOKE INSERT, UPDATE, DELETE ON "TenantSuspension" FROM zyma_app` e
entrada em `TABELAS_SO_LEITURA` do `check-app-write-grants.mts`.

**(b) A tabela NÃO nasce legível pelo `zyma_admin`.** Não há `ALTER DEFAULT
PRIVILEGES` para o papel do painel — allowlist a dedo, por decisão
(`grant-admin-write.sql`, cabeçalho). Falta a linha e o painel fica cego **só em
produção**, porque dev conecta como `neondb_owner`. A linha é:

```sql
-- TenantSuspension: SELECT para ler o estado e o histórico, INSERT para
-- registrar o ato. SEM UPDATE e SEM DELETE — ato de suspensão não se edita
-- nem se apaga; restaurar é uma linha NOVA. Mesma filosofia da SupportMessage
-- e da AdminAuditLog: a imutabilidade é garantida pelo BANCO.
GRANT SELECT, INSERT ON "TenantSuspension" TO zyma_admin;
```

E `TenantSuspension` entra na allowlist de `check-admin-access.mjs`, senão o
lint reprova (invariante 7).

### 4.3. Auditoria: motivo obrigatório — em CÓDIGO, não em prosa

Duas ações novas no union de `apps/admin/lib/admin-audit.ts`:

| Ação | Quando | `targetTenantId` | `metadata` |
|---|---|---|---|
| `tenant.suspended` | ato de suspender | o tenant | `{ suspensionId, reasonCode, caseRef }` |
| `tenant.restored` | ato de restaurar | o tenant | `{ suspensionId, reasonCode, caseRef, suspensoDesde }` |

Nenhuma ação de leitura nova: o histórico chega junto do `client.viewed` que já
existe. Segue a régua do projeto (rotina × ato) — ler a ficha é rotina, suspender
é ato.

**O motivo é obrigatório e é um enum. Não há campo de texto livre.** A razão é a
mesma que já está escrita no `admin-audit.ts` sobre assunto e corpo de chamado:
`AdminAuditLog` é append-only e vive para sempre. Um campo "motivo" livre numa
suspensão por denúncia é **o texto de maior risco do painel inteiro** — ele
convida a escrever o nome de um paciente, ou uma acusação não apurada contra
pessoas identificadas, numa linha que ninguém consegue apagar depois. O `caseRef`
resolve a rastreabilidade sem carregar a narrativa: o caso mora onde o caso é
tratado (chamado, ofício, documento), e a trilha aponta para lá. **Ver P29** — se
o dono quiser prosa, quero que seja decisão consciente e não default.

### 4.4. O que a clínica vê — e o que acontece com a consulta em andamento

**A porta.** Um ponto só, `apps/web/lib/app-context.ts`, e ele já tem a forma
certa. A leitura entra no `Promise.all` que já busca `member` e `organization`
(linhas 147-152) — **latência adicional zero**, uma consulta em paralelo:

- `requireAppContext` → suspensa e sem escape → `redirect("/clinica-suspensa")`.
  **Antes** do gate de assento e **antes** do `enforceSubscriptionGate`: mandar
  uma clínica suspensa para `/ajustes/cobranca` diria a coisa errada.
- `getApiContext` → `403 { error: "clinica_suspensa" }`. É a porta paralela das
  rotas de API, e o comentário das linhas 96-108 explica por que esquecê-la é
  como o furo nasce de novo.

**As três saídas, lista fechada e fiscalizada por teste** — mesmo padrão do
`allowInactiveSeat` (D45):

1. **Abrir e acompanhar chamado de suporte.** Quem não pode reclamar da
   suspensão fica sem canal para contestar. Precedente literal já no código.
2. **Exportar o acervo clínico.** 🔴 Inegociável. O prontuário é do paciente e a
   clínica é a custodiante; reter o acervo por suspensão comercial transformaria
   um bloqueio de contrato em **retenção de registro médico** — e a portabilidade
   já existe e funciona (`clinical-export.ts`). **Ver P26.**
3. **Ver a cobrança e cancelar.** Suspenso não pode virar assinatura presa.

**A tela `/clinica-suspensa`** diz três coisas e **não** diz uma quarta: que o
acesso está suspenso, desde quando, e por onde falar com a gente. **Não** repete a
acusação — a apuração pode não ter terminado, e o texto de um painel interno
vira prova contra a Zyma se estiver errado. Copy neutra, sem jargão, com as três
saídas acima visíveis. Herda a estrutura de `/acesso-suspenso`, que já existe.

**A consulta em andamento — a pergunta mais afiada, e a resposta é boa.**
Rastreei o caminho inteiro:

| Momento | O que acontece com a suspensão no meio | Perde trabalho? |
|---|---|---|
| WS do Deepgram já aberto | Continua. O token tem TTL de 60s mas *"a conexão WS, uma vez aberta, persiste além da expiração"* (`api/deepgram/token/route.ts`) | Não |
| Pipeline ASR + LLM | Roda no worker QStash (`api/worker/scribe`), autenticado por assinatura do QStash — **não passa pelo gate de usuário**. Termina e grava | Não |
| `ProntuarioDraft` | Persiste no banco, **sem TTL** (`schema.prisma:315`) | Não |
| Aprovar o rascunho | **Bloqueado** — `approveDraft` passa por `requireAppContext` | **Congela, não perde** |

Ou seja: **a suspensão congela o trabalho clínico em voo, não o destrói.** Ao
restaurar, o rascunho está lá e a aprovação funciona (a trava dos 30 minutos é
*pós*-aprovação, `actions/prontuario.ts:182` — não impede aprovar tarde). Isso
precisa de **teste**, não de confiança: é o caso alternativo mais importante do
sprint.

Decisão embutida, e ela é deliberada: **o worker NÃO é bloqueado.** Bloqueá-lo
destruiria a gravação já feita (o áudio é efêmero, apagado pós-ASR) para
economizar centavos de crédito de IA de uma consulta que já aconteceu.

### 4.5. O painel

Na ficha do cliente (`clientes/[tenantId]`), que já tem abas
(`client-tabs.tsx`):

- **Faixa de estado** no topo quando suspensa: motivo, desde quando, por quem.
- **Botão único que alterna** Suspender / Restaurar, com **diálogo de duas
  etapas** — etapa 1 escolhe `reasonCode` (rádio **sem preseleção**, como a D60
  fixou para `primeiraCompraApenas`: silêncio não pode virar valor) e `caseRef`;
  etapa 2 mostra **em português** o que vai acontecer (*"N pessoas perdem acesso
  ao workspace agora; a clínica continua podendo abrir chamado e exportar o
  acervo"*), e só então confirma.
- **Histórico** das suspensões da clínica, com quem e quando. É o `@@index`
  `[tenantId, createdAt]` servindo à tela.
- **Selo na lista** `/clientes` e filtro por "suspensas" — resolve o caso 7
  (conta de teste some da operação sem ser apagada).

---

## 5. Escopo recomendado, em ondas

| MoSCoW | Item | Onde |
|---|---|---|
| **Must** | `TenantSuspension` + GRANTs + REVOKE do `zyma_app` + allowlist | 8.1 |
| **Must** | `suspendTenant` / `restoreTenant` + auditoria com motivo obrigatório | 8.2 |
| **Must** | Gate no `apps/web` (as duas portas + as três saídas + tela) | 8.3 |
| **Must** | Ficha do cliente: faixa, diálogo de duas etapas, histórico, selo na lista | 8.4 |
| **Should** | Ver membros da clínica (nome, e-mail, papel, verificado, último acesso) — §A2 onda 2 | **bloqueado por P28** (contradiz a D59) |
| **Should** | Reenviar verificação · disparar reset de senha · ver convites pendentes | sprint 9, depende do mesmo P28 |
| **Should** | Ressincronizar assinatura com o Stripe (destrava o B4) | sprint 9 — barato, sem dependência |
| **Could** | Tela de leitura da `AdminAuditLog` (DIV7) — hoje a trilha só sai por SQL | sprint 9. Sobe para Should no dia em que a suspensão existir: registrar quem suspendeu e não ter onde ler é meia trilha |
| **Won't (v1)** | Editar nome / CNPJ / slug pelo painel | §2.1, §2.2, §2.3 |
| **Won't (v1)** | Excluir cliente | Invariante 4 + termos §11.2 |
| **Won't (v1)** | Impersonar usuário | §A2, 27/07 — e continua valendo |
| **Won't (v1)** | Escrever em `Subscription` à mão | §A2 — inventa estado divergente do que o Stripe cobra |

**Gatilho que reabre "editar cadastro":** existir a tela de **Dados da clínica**
no `apps/web` (autoatendimento) **e** aparecer o primeiro caso real em que a
clínica não consegue se corrigir sozinha. Nessa ordem — o painel entra como
exceção assistida de um caminho que existe, nunca como o único caminho.

**Gatilho de "excluir cliente":** nenhum. Não existe. O que existe é suspender +
o filtro na lista. Se um dia houver clínica **sem nenhum dado clínico
vinculado** (onboarding abandonado), aí é a mesma regra do paciente da
invariante 4 — hard delete só quando nada está vinculado — e vira sprint próprio,
com contagem antes de apagar.

---

## 6. Perguntas abertas — precisam do dono antes de virar sprint

> **RESPOSTAS DO DONO — 10/08/2026.** P25, P27 e P28 estão decididas (ver §6.1
> abaixo, que registra a consequência de cada uma). **P24, P26, P29 e P30
> continuam ABERTAS** — a recomendação da tabela é só recomendação, e nenhuma
> delas foi aprovada por silêncio.

| ID | Pergunta | Impacto | Minha recomendação |
|---|---|---|---|
| **P24** | Quem pode suspender? Qualquer `AdminUser`, ou isto antecipa o RBAC (DIV1)? | alto | **Qualquer admin**, pela régua da D54 — mas com as travas compensatórias do §4.5 e uma a mais: **avisar os outros admins** por e-mail quando alguém suspender. Suspensão é reversível em um clique; cupom não era |
| **P25** | A clínica recebe e-mail avisando que foi suspensa? Em todos os motivos? | médio | **Sim, sempre**, com texto neutro e sem repetir a acusação. Cortar o acesso em silêncio é o comportamento que gera o chamado furioso — e o chamado ela ainda consegue abrir |
| **P26** | Clínica suspensa continua podendo **exportar o acervo clínico**? | alto | **Sim, obrigatoriamente.** Ver §4.4. Se a resposta for "não", eu quero registrar a divergência: reter registro médico por bloqueio comercial é risco jurídico maior que o problema que a suspensão resolve |
| **P27** | Suspender **pausa a cobrança** no Stripe? | alto | **Não na v1** — o painel não escreve em `Subscription` por desenho. Consequência aceita e que precisa ser dita em voz alta: **clínica suspensa continua sendo cobrada** até alguém agir no Stripe. Se isso for inaceitável, o sprint cresce e a decisão muda |
| **P28** | O painel passa a ver **os membros** da clínica (nome, e-mail, papel, último acesso)? | alto | Isto **contradiz a D59**, que recusou `GRANT SELECT ON "user"` justamente para o painel não enxergar a identidade de todo médico de todas as clínicas. Um objeto estreito (view + leitura auditada com motivo) é possível, mas a parede vira **procedimento**, não banco. **Decisão sua, e é a mais cara do documento** — sem ela, a onda 2 não sai |
| **P29** | Motivo é **código fechado** (sem texto livre)? | médio | **Sim.** Ver §4.3. Se quiser prosa, ela precisa ir para um campo que se possa **apagar** — o que a `AdminAuditLog` não permite por construção |
| **P30** | Existe **suspensão parcial** (ex.: só o scribe/IA, mantendo agenda e prontuário em leitura)? | médio | **Não na v1.** Tudo ou nada. Suspensão parcial multiplica os estados a testar em cada porta e nenhum dos oito casos do §1 pede |

### 6.1 As três respondidas, e o que cada uma muda

#### P27 — RESPONDIDA: "inaceitável". Suspender PAUSA a cobrança.

A recomendação era não pausar na v1. O dono recusou, e a razão é evidente: clínica
com acesso cortado continuar sendo cobrada gera estorno, reclamação e, no caso de
denúncia, a acusação de que a Zyma lucrou com o período em que bloqueou o serviço.

**O que isso muda no desenho, e é mais do que "um campo a mais":**

- O painel passa a ter um efeito no **Stripe**, que até aqui ele só tinha para
  cupom (D51) e preço. A forma segura é a MESMA daquelas duas: **escrever no
  Stripe, nunca em `Subscription`**. A nossa cópia continua sendo atualizada só
  pelo webhook, que é a invariante que mantém banco e Stripe de acordo.
  Concretamente, `pause_collection` na subscription — não `cancel`, que é
  irreversível e destrói o histórico de cobrança.
- **Suspender vira operação de DOIS lados** (nosso evento + chamada externa), e
  os dois podem divergir: suspensão gravada e Stripe fora do ar. A regra
  fail-closed do painel manda o oposto do intuitivo aqui — **grave a suspensão
  primeiro** (o corte de acesso é o que protege) e trate a pausa da cobrança como
  passo que pode ficar PENDENTE e visível, no molde da reconciliação de órfãos do
  sprint 4. Suspensão que não corta acesso porque o Stripe caiu é o pior desfecho.
- **Reativar precisa desfazer os dois lados**, e a ordem inverte: retoma a
  cobrança e só então devolve o acesso.
- ⚠️ **Isto reabre a P26 com mais força.** Se a cobrança para, some o argumento
  comercial para reter o acervo — e a resposta "sim, exporta" fica ainda mais
  difícil de contestar.

#### P28 — RESPONDIDA: "faça consoante a LGPD".

Isso é um **princípio, não um sim ou não**, e a diferença importa: a LGPD não
proíbe o painel de ver membro, ela condiciona. Traduzindo os três artigos que
mordem aqui (art. 6º — finalidade, adequação e **necessidade**) para desenho:

1. **Não existe listagem livre de membros.** Ver a equipe de uma clínica não é
   uma tela que se navega; é uma leitura **vinculada a um caso aberto** (chamado
   ou suspensão), com motivo, e que expira com ele.
2. **Campos mínimos.** Nome, e-mail, papel e último acesso resolvem "não consigo
   entrar" (§A2). Telefone, CPF e qualquer outro dado da pessoa NÃO entram.
3. **Objeto estreito no banco, não `GRANT SELECT ON "user"`.** É exatamente o que
   a **D59** já decidiu para outro caso: uma view com as colunas permitidas, não
   a tabela. Assim a decisão do dono e a D59 param de se contradizer — o que a
   D59 recusou foi o painel enxergar a identidade de todo médico de todas as
   clínicas, e uma view escopada por caso não é isso.
4. **Leitura auditada**, como toda leitura do painel, com o `caseRef` junto.

> ⚠️ **Onde eu ainda preciso de você:** o item 1 é a parte cara. "Vinculada a um
> caso" significa que o operador precisa ter um chamado ou uma suspensão em mãos
> ANTES de ver a equipe — e isso cobre o cenário de suporte, mas não cobre
> "quero conferir a equipe desta clínica por curiosidade legítima". Se você
> quiser o segundo, a parede vira só a auditoria, e aí é decisão sua assumir
> isso por escrito.

#### P25 — RESPONDIDA: e-mail com os motivos do admin.

A recomendação era texto neutro **sem** repetir a acusação; o dono decidiu que o
motivo vai no e-mail. Fica registrado, com a ressalva dita uma vez: mandar
"suspenso por suspeita de fraude" para uma clínica que depois se prove inocente é
o parágrafo que aparece numa ação judicial. **A mitigação é a P29 sendo "sim"**:
como o motivo é **enum fechado**, o e-mail carrega um rótulo padronizado e
revisável, não a prosa que um admin escreveu com raiva às 23h. Se a P29 virar
"texto livre", esta decisão fica perigosa de verdade.

---

## 7. Dependências, riscos e o que os gates precisam cobrir

**Cruza a fronteira do `apps/web`, e isso é consciente.** A SPEC-ADMIN-OPERACAO
declara `nao_escopo: apps/web e apps/site`. Aqui o gate **precisa** morar lá — e
o precedente é do próprio dono (07/08/2026), quando `support-reply.ts` virou
módulo compartilhado em `packages/db`. **Um sprint que entregue só a metade do
painel é pior que não entregar**: o operador clica em "suspender", a trilha grava
o ato, e a clínica continua trabalhando. O sprint é `release: true` e as duas
metades saem juntas, com referência cruzada na `SPEC-WEB-SITE.json`.

**Base contratual: existe, e está em rascunho.** A cláusula §11.1 dos termos já
autoriza suspender por *"violação deste instrumento, uso ilícito, fraude,
inadimplência ou ordem de autoridade competente"* — o enum do §4.1 foi desenhado
para espelhá-la. Mas o documento inteiro é **rascunho não publicado**
(`NEXT_PUBLIC_TERMS_DRAFT=1`, bloqueio de go-live). **Construir pode; usar em
produção contra uma clínica real antes da revisão jurídica, não.** Isso vale
como pré-requisito operacional, não como bloqueio de sprint.

**Gates propostos:**

- `testar-sistema:features` — as duas portas, as três saídas, o histórico.
- `testar-sistema:falhas` — **suspender no meio de uma consulta gravando** é o
  cenário-âncora: provar que o rascunho sobrevive e é aprovável após restaurar.
  Mais: suspender e restaurar em concorrência (duas linhas, as duas visíveis, a
  última vale — a prova de que a DIV4 não se aplica).
- `verificar-seguranca:full` — não é opcional. A feature **fecha e abre a porta
  do prontuário**; a regra 2 do AGENTS.md manda full para o que toca paciente e
  prontuário. Alvos: o `REVOKE` do `zyma_app` (a clínica não apaga a própria
  suspensão), a ausência de `UPDATE`/`DELETE` para o `zyma_admin`, e a lista
  fechada de saídas (que ela seja fechada mesmo, com teste).
- `conserta-design-ruim` + `acessibilidade` — duas telas novas, uma delas vista
  por cliente irritado em celular.
- `sincronizar-docs` — **decisão minha, e ela fecha o `gaps_conhecidos[6]`**, que
  registra que este gate falta em todos os sprints e que a decisão é do
  `product-manager`: o sprint muda `data_models`, `api_spec`, o SQL de grants,
  o `AGENTS.md` (a porta do `apps/web` ganha um terceiro gate) e a `SPEC-WEB-SITE`.
  Contrato mudando em cinco lugares é exatamente o caso que produziu as onze
  divergências do sprint 4.

**Dívida nova a registrar (DIV10):** a suspensão grava `tenant.suspended` na
`AdminAuditLog`, que **não tem tela de leitura** (DIV7) nem índice em `action`
(DIV9). Não bloqueia este sprint — o histórico da própria `TenantSuspension` dá a
leitura que a tela precisa —, mas ter uma ação dessa gravidade só legível por SQL
é a DIV7 subindo de prioridade.

---

## 8. Se aprovado, é assim que entra na SPEC

Só depois de **P24–P30** respondidas. As `acceptance_criteria` abaixo estão
propositalmente incompletas nos pontos que dependem das respostas.

```jsonc
{
  "id": 8,
  "nome": "Controle sobre o cliente: suspender, restaurar e ter trilha",
  "descricao": "O painel ganha o instrumento que faltava para reagir a denúncia, ordem de autoridade e conta de teste: suspender o acesso de uma clínica, com motivo obrigatório, trilha e restauração em um clique. NÃO inclui editar cadastro — ver a proposta em docs/prompt-claude-code-admin-sprint-8.md §2.",
  "input": [
    "docs/prompt-claude-code-admin-sprint-8.md — o documento que originou este sprint",
    "docs/DESIGN-ADMIN.md §A2 (o que NÃO fazer: impersonar) e §4",
    "packages/db/prisma/sql/grant-admin-write.sql — allowlist explícito, sem ALTER DEFAULT PRIVILEGES",
    "packages/db/prisma/migrations/20260721000001 — o ALTER DEFAULT PRIVILEGES que morde toda tabela nova",
    "apps/web/lib/app-context.ts — as DUAS portas e o padrão allowInactiveSeat (D45)",
    "docs/legal/politica-privacidade-termos-v1.0.md §11.1 — a base contratual do enum",
    "decisões D53/D54 (RBAC), D59 (a tabela user NÃO é do painel), D60 (rádio sem preseleção)"
  ],
  "coder_agent_id": "fullstack-developer",
  "evaluator": { "agente": "evaluator", "como": "suspender uma clínica de teste e provar, do lado do apps/web, que a página redireciona, a rota de API devolve 403 e as TRÊS saídas continuam abertas; suspender com uma gravação em andamento e provar que o rascunho fica PRONTO e é aprovável depois de restaurar; provar pelo banco que o zyma_app não consegue INSERT/UPDATE/DELETE em TenantSuspension e que o zyma_admin não consegue UPDATE/DELETE" },
  "gates": ["testar-sistema:features", "testar-sistema:falhas", "verificar-seguranca:full", "conserta-design-ruim", "acessibilidade", "sincronizar-docs"],
  "gates_razao": "database + api_endpoint + frontend, e a feature fecha a porta do prontuário — a regra 2 do AGENTS.md injeta o full. As duas skills de UI entram porque há duas telas novas, uma delas vista por cliente irritado no celular. sincronizar-docs entra por decisão do product-manager (fecha gaps_conhecidos[6]): o contrato muda em cinco lugares.",
  "release": true,
  "progress": "pending",
  "entregavel": "Numa denúncia, o dono suspende a clínica pelo painel em dois cliques, com motivo registrado e trilha — sem abrir o Neon. A clínica vê uma tela que explica, continua podendo abrir chamado e exportar o acervo, e volta ao normal em um clique quando o caso fecha.",
  "risco": "alto",
  "risco_razao": "desliga acesso a prontuário de pacientes reais, cruza a fronteira do apps/web, e a metade sem a outra é pior que nada",
  "pre_requisito": null,
  "features": [
    { "id": "8.1", "categoria": "database", "descricao": "Model TenantSuspension (evento, não coluna), enums, GRANT para zyma_admin (SELECT+INSERT, sem UPDATE/DELETE), REVOKE de escrita do zyma_app + TABELAS_SO_LEITURA, allowlist do check-admin-access.mjs." },
    { "id": "8.2", "categoria": "api_endpoint", "descricao": "suspendTenant/restoreTenant em lib/actions/clients.ts com motivo obrigatório (enum, sem default) e auditoria tenant.suspended/tenant.restored na MESMA transação." },
    { "id": "8.3", "categoria": "api_endpoint", "descricao": "Gate no apps/web: requireAppContext e getApiContext, antes do gate de assento e do de assinatura; lista FECHADA de saídas (suporte, export clínico, cobrança) fiscalizada por teste; tela /clinica-suspensa." },
    { "id": "8.4", "categoria": "frontend", "tipo_ui": "detalhe", "descricao": "Ficha do cliente: faixa de estado, diálogo de duas etapas com rádio sem preseleção, histórico de suspensões; selo e filtro na lista /clientes." }
  ]
}
```

**Decisões a registrar como `D61+` no dia da aprovação** (uma por resposta de
P24–P30, mais estas duas, que são de desenho e não de escopo):

- *Suspensão é evento, não coluna* — e por isso a DIV4 não se aplica a ela (§4.1).
- *Motivo é enum + `caseRef`; não existe texto livre na trilha* (§4.3).
