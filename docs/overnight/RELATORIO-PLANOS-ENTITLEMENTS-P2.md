# Relatório — Épico 21, parte 2: entitlements e a franquia de IA

Branch: `feat/planos-entitlements-p2` (base `dev` em `2f80f4f`).

> ⚠️ **Entregue a fatia 1 e 2 do `21b`** (camada de entitlements + os furos de
> aplicação da franquia). **A fatia 3 — downgrade, assentos e cancelamento —
> NÃO entrou**, nem o Épico 22. Seguindo a instrução do próprio prompt: isto é
> código de cobrança e de acesso de médico, e uma fatia inteira e correta vale
> mais que sete começadas. A seção final diz exatamente onde parei.

---

## Skills disponíveis (conferido no início)

| Skill | Disponível | Usada |
|---|---|---|
| `conserta-design-ruim` | sim | não — esta fatia não tem tela nova |
| `design:ux-copy` (plugin) | sim | não — sem microcopy nova |

Nenhuma skill faltou. Elas entram na fatia 3, que é onde a UI de troca de
plano e de cancelamento vive.

---

## 1. Camada de entitlements (Bloco 2) — completa

### A separação pedida, aplicada

| Onde | O quê |
|---|---|
| **Código** (`packages/contracts/src/entitlements.ts`) | Quais capacidades existem e o tipo de cada uma. Criado na parte 1, reaproveitado. |
| **Banco** (`PlanEntitlement`) | Quanto cada plano concede. 15 linhas, seed = os valores de hoje. |
| **Banco** (`TenantEntitlementOverride`) | Exceção por clínica, com `reason` obrigatório na prática. |

Duas migrations novas, versionadas e aplicadas no Neon:
`20260721184213_entitlements` e `20260721184636_ai_usage_ledger`. Nenhuma
migration existente foi tocada.

### A porta única

`apps/web/lib/entitlements.ts` → `entitlements(tenantId)`, com `cache()` por
request. `getPlanLimits` **deixou de existir**; os gates leem daqui.

### Fail-closed: os três caminhos que vazavam

O `getPlanLimits` antigo tinha dois caminhos que devolviam **ilimitado por
omissão**. Agora:

1. **Assinatura não ativa → capacidade ZERO.** Mata o achado A do mapeamento:
   uma assinatura `CANCELED` que ainda guardava `plan: "PRO"` devolvia limites
   de Pro. O gate de página redirecionava, mas o worker não checa assinatura —
   ou seja, dava para processar com IA de graça depois de cancelar.
2. **`plan: null` → ZERO, com log gritado.** Rede para o caso de o webhook não
   resolver o `lookup_key` — situação em que "ilimitado" seria a pior resposta.
   Decisão registrada aqui em vez de ficar implícita, como o Bloco 2.3 pede.

   > ⚠️ **Correção (Épico 22):** este relatório afirmava que "zero assinaturas
   > existem hoje, conferido". **Estava errado.** Eu consultei `Subscription`
   > com o cliente Prisma cru, sem `app.current_tenant` setado — e essa tabela
   > tem RLS, então a resposta veio vazia por *fail-closed*, não por ausência
   > de dados. Refeito com `withTenant`, existe uma assinatura **ACTIVE do
   > plano CLINICA**. A decisão de fail-closed continua correta; o que estava
   > errado era a evidência que eu dei para ela.
3. **Linha ausente ou corrompida → o valor do PLANO em código**, nunca
   ilimitado.

A única fuga é dev sem Stripe, que o épico declara aceitável e que em produção
já é erro.

### A trava de escrita é do BANCO, não do código

O épico diz que nenhuma server action pode alterar entitlement. Deixar isso
como convenção seria frágil, então a trava é `REVOKE`:

```
grants do zyma_app:
  PlanEntitlement: SELECT
  TenantEntitlementOverride: SELECT
```

**Provado, não presumido** — o teste tenta escrever conectado como `zyma_app` e
recebe `permission denied for table PlanEntitlement`. Um furo de IDOR numa
action não vira upgrade grátis, porque o papel não tem o privilégio.

`TenantEntitlementOverride` tem RLS (`ENABLE` + `FORCE`) com policy **só de
SELECT**: a clínica lê a própria exceção, e não existe policy de escrita
porque não existe escrita pelo app. `PlanEntitlement` não tem RLS de propósito
— é catálogo comercial global.

---

## 2. O furo mais caro (Blocos 1.1 e 1.2) — fechado

### O que estava errado

O mapeamento mostrou pior do que o prompt descrevia: **só 2 de ~8 pontos
consumiam, os dois no início**, e todo o custo real estava desprotegido.

### A correção: débito no PONTO DE CONSUMO

Quem debita agora é o **worker**, imediatamente antes de chamar ASR/LLM
(`app/api/worker/scribe/route.ts`). As portas anteriores (`chooseCapture`,
`claimPairing`, e `finalizeRecording`, que não tinha nada) seguem checando —
mas **só por antecipação**, para falhar cedo. Fechar o ponto de consumo fecha
todos os caminhos de uma vez, inclusive os que ainda não existem.

Job recusado: sessão vai para `FALHOU`, o áudio é descartado, entra
`scribe.blocked_by_quota` no AuditLog, e a resposta é 200 — para o QStash não
reentregar uma recusa que é definitiva até virar o mês.

### A condição vive no BANCO (Bloco 1.2)

Um `INSERT ... ON CONFLICT DO UPDATE ... WHERE count < limite`, atômico. Não
existe janela entre ler e escrever porque não há leitura separada.

**Um bug que só apareceu no teste:** o `WHERE` de um `ON CONFLICT DO UPDATE` só
é avaliado no ramo do UPDATE. Com teto 0 e a linha do mês ainda inexistente,
não há conflito — o INSERT passava e gravava `count = 1`, **estourando um teto
de zero**. Corrigido com `INSERT ... SELECT ... WHERE ${limit} > 0`, que cobre
os dois ramos. O guarda em JavaScript continua lá, mas a correção ficou do
lado certo.

### Idempotência

`AiUsageEvent` com unique `(tenantId, kind, refId)`, `refId = draftId`. O
QStash reentrega job; sem isso, retry de rede consumiria franquia do cliente.
Evento e incremento na **mesma transação**: se o incremento é recusado, o
evento some junto e uma retentativa futura consegue tentar.

### Regra do reprocessamento — decisão registrada

`retryProcessing` chamava o LLM inline, ilimitado e de graça (loop de retry =
LLM grátis). A regra escolhida: **falha do sistema não consome franquia do
cliente, mas o reprocessamento é limitado a um por rascunho.** Cobrar de novo
por falha nossa é errado; permitir infinitas é conta aberta. O limite é o
próprio unique do ledger, com `kind: "ai_retry"` — entra na atribuição de
custo do admin sem mexer no contador da franquia.

---

## 3. Bugs de assento (Blocos 1.4 e 1.5)

**1.5 — bug contra o cliente, corrigido.** `countMedicoSeats` tinha
`Math.max(1, medicos)` embutido porque o Stripe recusa `quantity: 0`. Só que
ela também alimentava a checagem de limite: numa Solo cujo fundador é ADMIN
sem ser médico, a conta virava `max(1,0)=1` e `1+1 > 1` bloqueava o convite do
**primeiro** médico. O cliente pagava e não conseguia montar a clínica.
Separado em `countMedicoSeats` (real) e `stripeSeatQuantity` (com piso) — uma
preocupação de cobrança tinha vazado para dentro de uma regra de produto.

**1.4 — rastro acionável.** A falha do `syncSeatQuantity` virava só
`console.error`: se o Stripe caísse, o médico extra existia, atendia e nunca
era cobrado, sem ninguém saber. Best-effort continua certo (não derrubar o
convite), mas agora grava `subscription.quantity_sync_failed` no AuditLog com
a quantidade pretendida. Log de console não é rastro.

---

## 4. `freeSecretaries` aplicado (Bloco 3)

Era número decorativo: estava na definição dos planos, aparecia na tabela e
**nunca era aplicado** — `inviteMember` só olhava MEDICO. Agora há
`assertSecretaryWithinPlan`, lendo da porta de entitlements.

Uma decisão de contagem que vale registrar: **quem é MEDICO e também
SECRETARIA não consome assento de recepção.** Já é contado como profissional,
e cobrar duas vezes pela mesma pessoa seria o oposto do que o plano promete.

Nenhum gate de **funcionalidade** por plano foi criado, como o Bloco 3 manda.

---

## Testes (contra o banco de verdade)

`packages/db/test/entitlements.quota.test.ts` — 7 testes,
`RUN_DB_TESTS=1 pnpm --filter @repo/db test`:

```
✓ N requisições PARALELAS param exatamente no teto  (20 paralelas, teto 5 → 5 aceitas, 15 recusadas, contador = 5)
✓ ilimitado não barra nada
✓ teto zero recusa na primeira tentativa (fail-closed)
✓ o mesmo rascunho só debita uma vez, por mais que o worker rode
✓ o papel do app NÃO consegue escrever entitlement  (permission denied)
✓ a exceção por tenant é legível pelo dono e invisível para os outros
✓ o seed do banco reproduz os limites conhecidos dos planos
```

Estão em `@repo/db` e não em `apps/web` porque o que precisa de prova é
comportamento de Postgres: travamento de linha sob concorrência e GRANT. Mock
não prova nenhum dos dois.

Mais os 15 testes de catálogo da parte 1. Total do turbo: **166 testes**.

---

## Verificação

- [x] Skills listadas
- [x] Entitlement resolve considerando status; `CANCELED` não devolve limite de
      plano pago
- [x] Nenhuma server action altera entitlement — provado por `permission denied`
- [x] Concorrência não estoura o limite — provado com 20 paralelas
- [x] Débito no ponto de consumo: `finalizeRecording` direto e o worker ficam
      cobertos
- [x] Solo com gestor não-médico convida o primeiro médico (piso separado)
- [x] `freeSecretaries` aplicado; nenhum gate de funcionalidade por plano
- [x] Falha do `syncSeatQuantity` deixa rastro acionável
- [x] `pnpm lint`, `check-types`, `test`, `build` verdes pelo turbo

---

## ⛔ O que NÃO entrou

**Fatia 3 inteira — downgrade, assentos e cancelamento (Bloco 1.3).** Nada
disso existe: sem estado de assento no `member`, sem UI de troca de plano, sem
etapa "quem permanece" com pendência clínica, sem agendamento de downgrade,
sem cancelamento na UI, sem reconciliação. O webhook continua gravando `plan`
sem validar contra a contagem de médicos.

**Configuração do portal no código (3.1 e 3.2).** O `stripe-setup.mjs` não foi
estendido, e o `createPortalSession` não recebe id de configuração.
⚠️ Isso significa que **a restrição do portal continua vivendo só no painel**,
onde o próprio prompt diz que é frágil. O test já está configurado pelo Fabio;
**o live continua pendente** e é item de checklist de lançamento.

**Bloco 1.6 — consentimento de cobrança ao comprar assento.** Continua como
está: convidar o 4º médico numa Clínica dispara `syncSeatQuantity` e gera
R$ 129/mês **sem nenhuma confirmação**. Este é o item que eu faria primeiro na
retomada — é o único furo remanescente que cobra do cliente sem avisar.

**Bloco 5 — preparo do admin.** Parcialmente: o `AiUsageEvent` já nasceu
extensível por `kind` (hoje `ai_consults` e `ai_retry`; `asr_minutes` e
`llm_tokens` entram sem mudar o modelo) e guarda natureza, quantidade e tenant
sem valor em dinheiro cravado — que é exatamente o que o Bloco 5 pede. **Falta
a lista do que o admin vai precisar e ainda não existe.**

**`/security-review` não rodado nesta fatia.** Deve rodar sobre o diff
completo do 21b, e a fatia 3 é a que mexe em acesso de médico.

**Épico 22 não iniciado.**

### Achado C, do mapeamento — registrado como o prompt pede

A rota `api/deepgram/token` não é chamada por ninguém. **Não apaguei e não
implementei o streaming.** Ela continua sendo o ponto que checa quota, e agora
está alinhada com o resto (lê de `getAiQuota`, que lê de entitlements). É a
metade pronta do **P2b do plano original**, que tem dono (JV) e segue pendente.

### Ausência de exportação de registro clínico

Registrada como o prompt manda, sem construir: o financeiro tem CSV e XLSX,
**prontuários e documentos não têm nada**. É direito de portabilidade sob a
LGPD (art. 18) e fica gritante na tela de cancelamento — que é da fatia 3. Para
existir precisaria de: seleção de escopo (paciente ou clínica), geração
assíncrona (é volume), empacotamento com os PDFs já emitidos, link expirável
com segundo fator (o `PatientShareLink` já tem o padrão), e entrada no
AuditLog. Vira épico próprio.
