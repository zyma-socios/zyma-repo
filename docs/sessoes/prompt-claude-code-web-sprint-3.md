# Prompt de execução — SPEC-WEB-SITE · Sprint 3

> Gerado pela skill `criar-specs` (Passo 7) a partir de
> `docs/specs/SPEC-WEB-SITE.json`. **Não cola conteúdo da SPEC** — quem
> executa lê a fonte canônica.
>
> Pré-requisito: sprint 2 · **`done`** (evaluator aprovou, mergeado em
> `dev`, `c49a11e`).
>
> ⚠️ **Leia a seção "Antes de colar" abaixo.** Este sprint tem um
> pré-requisito bloqueante (A-1) e uma decisão sua que trava parte do
> escopo (P10). O prompt já assume as duas resolvidas.

---

## Antes de colar — uma decisão que é sua

**P10 continua sem resposta, e agora impede metade da feature 3.1.**

`entitlements.ts:201` define `ai_imports_per_month: "unlimited"` em todo
plano. Sem assinatura é zero; com assinatura, ilimitado. Isso torna dois
itens da 3.1 inexequíveis: o acceptance criterion *"o custo em franquia é
mostrado antes da confirmação"* não tem o que mostrar, e o caso alternativo
*"e se 200 arquivos estourarem a franquia no meio"* nunca acontece.

O AGENTS.md fixa o orçamento em free tier mais crédito de IA. Este sprint é
literalmente "a clínica sobe 200 fotos". Ilimitado mais lote grande é o
cenário de queimar o crédito do mês na primeira migração de acervo.

Escolha uma antes de colar:

- **(a)** Definir `max_ai_imports` por plano — número, não `"unlimited"`.
  É a resposta certa a médio prazo e destrava a região de custo da 3.1.
- **(b)** Teto por env lido pela action de lote. Não resolve o produto, mas
  protege o crédito e mantém o sprint completo.
- **(c)** Rodar sem teto e sem a região de custo, registrando a lacuna.
  Legítimo, desde que consciente — o entregável sai incompleto de propósito.

Se escolher (c), remova o passo 4 do prompt abaixo e diga isso ao agente
explicitamente, senão ele vai tentar implementar algo que não tem base.

---

## Cole isto na sessão de código

```
Sprint 3 — Migração em lote · projeto Zyma (apps/web)

1. Rode a skill `contexto-projeto` (Passo 0 + briefing) antes de qualquer
   código. Modo desta sessão: PERGUNTE. Tipo: SaaS/produto próprio · 📱
   mobile · 🛒 pagamento · dado de saúde. Workflow: W2 feature.
   Auto-escalação já disparada: `verificar-seguranca` roda em FULL — a
   3.2 grava dado pessoal em massa (AGENTS.md, regra 2).

2. Leia, nesta ordem:
   - AGENTS.md — invariantes clínicas e legais, e a seção de restrições
     (o orçamento é free tier + crédito de IA, e isso governa o passo 4).
   - docs/specs/SPEC-WEB-SITE.json, sprint 3. Comece pelos blocos
     `pre_requisito_bloqueante`, `bloqueio_de_escopo` e
     `heranca_do_sprint_2` — só depois o resto do sprint, `api_spec`
     (bulkCreatePatients estendida), `data_models`,
     `invariantes_que_nao_podem_quebrar` e `convencao_de_avaliacao`.
   - O código que este sprint estende, que é o contrato real:
     apps/web/components/dashboard/patients/import-wizard.tsx,
     apps/web/lib/actions/patients.ts (bulkCreatePatients),
     packages/contracts/src/patient.ts (ImportRowSchema,
     BulkCreatePatientsSchema — hoje teto 2000, sem dedupe),
     apps/web/lib/actions/imported-records.ts e o worker do sprint 2.

3. PRIMEIRA TAREFA, antes de qualquer feature: resolver o A-1.
   ImportedRecord usa FK simples (schema.prisma:442) enquanto
   ConsultationSession (:267) e WhatsappConversation (:1373) usam composta
   `(tenantId, patientId)`. O sprint 1 não desviou porque a SPEC pedia a
   simples e o QA provou que não era alcançável pela action — mas este
   sprint vincula 200 arquivos a pacientes escolhidos numa lista, que é
   exatamente a superfície onde um patientId de outro tenant machucaria.
   Promova a FK para composta, com migration, e rode a suíte de RLS
   existente (packages/db/test/imported-record.rls.test.ts).

4. SEGUNDA TAREFA: o teto de ai_imports. [SUBSTITUA por (a) ou (b) da
   decisão P10 antes de colar. Se escolheu (c), REMOVA este passo e diga
   ao agente que a região de custo da 3.1 fica fora do escopo, com a
   lacuna registrada.]

5. Implemente como agente `fullstack-developer`. Respeite file_structure,
   api_spec e data_models. A 3.1 é frontend: siga a `ui_referencia` e o
   `page_structure` da feature, e o espelho declarado é o próprio
   import-wizard.tsx — LEIA antes de escrever. Reuse o Combobox de
   packages/ui (existe desde o B16) e o leitor gated `readImportedRecords`
   (criado no F4) — query direta reprova o lint.

6. Entregável: lote de 200 arquivos processado com progresso visível e
   retomada após fechar a aba; planilha de 10.000 linhas importada
   parcialmente, com relatório por linha e zero duplicata.

7. Antes de marcar review, os gates deste sprint precisam ter rodado e
   passado — cada um com seu dono (ver `convencao_de_avaliacao`):
   - `testar-sistema:features` → agente `qa-tester`
   - `verificar-seguranca:full` → agente `security-auditor`
   - `conserta-design-ruim` → na 3.1, com `design-review`
   - `acessibilidade` → na 3.1 (é fluxo multietapa com formulário)

8. Feche com o agente `evaluator` — ele EXECUTA os acceptance criteria com
   evidência e COBRA os gates, mas não roda os gates nem conserta. E com
   `boas-praticas-git-codigo`: branch `feat/web-s3-migracao-lote`, base
   `dev`, conventional commits, PR pelo template com briefing.

Gate vermelho → `corrigir-bugs` e o sprint volta a in_progress. Não marque
done com gate pendente.
```

---

## O que vai dar errado se ninguém avisar

**Reprocesso em lote queima crédito.** O `reprocessImportedRecord` do
sprint 2 não tem cap por registro — ficou como follow-up. O débito é
idempotente por `importedRecordId`, então reprocessar **nunca re-debita**,
mas cada reprocesso gasta chamada de IA de verdade. A 3.1 tem "reprocessar
só os que falharam" como acceptance criterion, sobre até 200 registros. O
scribe já resolveu esse problema com `registerAiRetry` (um retry por
draft). Espelhar isso **antes** de expor reprocesso em lote, senão a
feature nova é o vetor de custo que o gate do sprint 2 previu.

**Dedupe é a parte difícil, e não é a de arquivo.** A 3.2 precisa detectar
duplicata contra a planilha **e** contra a base, por CPF quando houver e
por nome+nascimento quando não. Hoje não existe nenhum dos dois, e
`createMany` roda sem `skipDuplicates`. Reimportar a mesma planilha duplica
a clínica inteira.

**CPF só é validado no cliente.** O wizard checa dígito verificador; o
servidor aceita `string().nullable()`. Quem postar direto na action passa.

**Tudo-ou-nada acima de 2000 linhas.** Hoje a importação inteira falha. A
3.2 troca por parcial com relatório por linha — e o AC exige o **número da
linha** no relatório, não só a contagem.

**375px com lista longa.** O design-review do sprint 2 já flagou scroll
aninhado no painel de arquivo (🟡 A3). A 3.1 tem lista de até 200 itens num
fluxo multietapa. Mesmo risco, mais itens.

## O que é testável de verdade neste sprint

O P14 foi decidido no sprint 2 como **manual**: sem runner em `apps/web`,
critério de componente vira verificação manual e o testável vai para o
domínio.

Isso vale para a 3.1. **Mas a 3.2 é `api_endpoint`** — dedupe, validação de
CPF e importação parcial são lógica de domínio e **devem ter teste de
verdade** em `packages/contracts`. Se os ACs da 3.2 saírem como "verificar
manualmente", o sprint está fugindo do que dá para automatizar.

## Fora do sprint

O commit de documentação continua pendente. `AGENTS.md`, `CLAUDE.md`, as
SPECs e estes prompts seguem untracked — e agora o evaluator já gravou
`progress: done` de dois sprints em arquivo fora do git. Já sumiram uma vez
num checkout.

## Próximo prompt

Sprint 4 (canal de suporte) **não depende do 3** — `pre_requisito: null`.
Pode rodar em paralelo, e é o que destrava o sprint 3 do admin.

O **sprint 1 de `SPEC-ADMIN-OPERACAO`** (`packages/ui/src/table.tsx`)
também segue livre, e bloqueia o sprint 6 do web.
