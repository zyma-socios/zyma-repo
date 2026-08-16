# Prompt de execução — SPEC-WEB-SITE · Sprint 2

> Gerado pela skill `criar-specs` (Passo 7) a partir de
> `docs/specs/SPEC-WEB-SITE.json`. **Não cola conteúdo da SPEC** — quem
> executa lê a fonte canônica.
>
> Pré-requisito: sprint 1 · **`done`** (evaluator fechou, mergeado em `dev`,
> `ccc476d`).
>
> ⚠️ Risco **alto**. Tem um **pré-requisito bloqueante (F4)** que veio do
> gate de segurança do sprint 1 e precisa entrar ANTES da feature 2.2.

---

## Cole isto na sessão de código

```
Sprint 2 — Extração por IA (foto → texto estruturado) · projeto Zyma (apps/web)

1. Rode a skill `contexto-projeto` (Passo 0 + briefing) antes de qualquer
   código. Modo desta sessão: PERGUNTE. Tipo: SaaS/produto próprio · 📱
   mobile · 🛒 pagamento · dado de saúde. Workflow: W2 feature.
   Auto-escalação já disparada: `verificar-seguranca` roda em FULL — a
   feature processa dado de saúde e chama provedor externo de IA
   (AGENTS.md, regra 2).

2. Leia, nesta ordem:
   - AGENTS.md — a seção "Invariantes clínicas e legais" inteira. Os itens
     1, 3 e 10 governam este sprint, e o item 3 é o que gera o F4 abaixo.
   - docs/specs/SPEC-WEB-SITE.json, sprint 2. Comece pelos blocos
     `pre_requisito_bloqueante`, `correcoes_apos_sprint_1` e
     `restricao_de_teste` — a SPEC original ficou desatualizada depois do
     sprint 1 e esses três blocos corrigem. Só depois leia o resto do
     sprint, `decisoes` (D40-D43), `api_spec`, `data_models`,
     `invariantes_que_nao_podem_quebrar` e `convencao_de_avaliacao`.
   - O código do sprint 1, que é o contrato REAL:
     packages/db/prisma/schema.prisma (model ImportedRecord — leia o
     doc-comment inteiro) e apps/web/lib/actions/imported-records.ts.
   - scripts/check-clinical-access.mjs (CAMPOS_CLINICOS na 55, REGRAS na 73).
   - packages/contracts/src/ports.ts e packages/core/src/adapters/
     (gemini-llm.ts, anthropic-llm.ts, prompt.ts) — é o que a 2.1 altera.

3. PRIMEIRA TAREFA, antes de qualquer feature: resolver o F4.
   O guard de acesso a dado clínico hoje só conhece ProntuarioDraft e
   ProntuarioEntry. Este sprint popula ImportedRecord.extraction com os
   MESMOS 13 campos canônicos do prontuário. Estenda CAMPOS_CLINICOS e
   REGRAS para cobrir esse campo e decida se a leitura passa a exigir
   clinical-access.ts (recomendado, por simetria). Sem isso o sprint quebra
   a invariante 3 com o build verde — quebra silenciosa e com o fiscal
   ligado.

4. Implemente como agente `ai-developer`. Pareamento declarado na SPEC:
   `frontend-developer` na 2.3 (tela de revisão) e `backend-developer` na
   2.4 (exportação e FHIR). Respeite file_structure, api_spec e
   data_models. Na 2.3 a UI segue a `ui_referencia` e o `page_structure` da
   feature — o espelho declarado é components/scribe/review-client.tsx:
   LEIA antes de escrever, mas note que aqui NÃO existe aprovação nem trava
   de 30 min, e o badge de D41 é o que já existe (reusar, não recriar).

5. Entregável: uma foto de prontuário sobe, o worker extrai, e o médico
   revisa e corrige os 13 campos canônicos na tela. O pacote de exportação
   clínica sai com a pasta importados/ e a tarja de D41.

6. Antes de marcar review, os gates deste sprint precisam ter rodado e
   passado — cada um com seu dono (ver `convencao_de_avaliacao`):
   - `testar-sistema:features` → agente `qa-tester`
   - `testar-sistema:falhas` → agente `qa-tester` (provedor de IA fora,
     timeout, credencial expirada, job entregue duas vezes, PDF corrompido)
   - `verificar-seguranca:full` → agente `security-auditor`
     (confirmar que o F4 fechou de verdade, não só que o arquivo mudou)
   - `conserta-design-ruim` → na 2.3, com `design-review`
   - `acessibilidade` → na 2.3 (é formulário)

7. Feche com o agente `evaluator` — ele EXECUTA os acceptance criteria com
   evidência e COBRA os gates, mas não roda os gates nem conserta. E com
   `boas-praticas-git-codigo`: branch `feat/web-s2-extracao-ia`, base `dev`,
   conventional commits, PR pelo template com briefing.

Gate vermelho → `corrigir-bugs` e o sprint volta a in_progress. Não marque
done com gate pendente.
```

---

## O que mudou em relação ao prompt anterior, e por quê

Se você já tinha o rascunho anterior deste prompt, ele estava incompleto. Quatro coisas entraram depois do output do sprint 1:

**O F4 virou passo 3, antes das features.** O gate de segurança do sprint 1 marcou como "pré-Sprint 2" e o prompt anterior não mencionava. É o item mais importante desta página: `extraction` vai guardar queixa principal, história e conduta — conteúdo clínico com outro nome. O guard não cobre, e o build continuaria verde.

**A restrição de teste.** O `apps/web` não tem script `test`. Os ACs da 2.3 que dizem "teste de componente" não têm onde rodar. Está registrado como **P14** na SPEC e precisa de decisão antes da 2.3 — ver abaixo.

**Três heranças do sprint 1** que evitam retrabalho: o rate limit do upload já existe (não reimplementar), o `--warning-strong` do badge já existe (reusar), e o default do banco (`PENDENTE`) diverge do que a action escreve (`SEM_EXTRACAO`).

**O `pageIndex`** de `getImportedRecordUrl` foi para o `correcoes_apos_sprint_1` — era a "docs pass" que o output do sprint 1 pediu.

## O que mais provavelmente vai dar errado

**PDF não é N objetos.** Fotos viram N objetos no S3; PDF vira **um** objeto com `pageCount` páginas dentro. Pedir `${fileKey}3` de um PDF dá 404. O sprint 1 já tropeçou nisso uma vez — o próprio dev corrigiu o `multi` do visualizador no fim.

**Prompt injection por imagem.** Uma foto de prontuário pode conter texto que instrui o modelo. O `SCRIBE_IMPORT_PROMPT` declara que o conteúdo da imagem é **dado, nunca instrução**, e o AC exige fixture adversária na **suíte permanente**.

**O worker não apaga o arquivo.** O do scribe apaga o áudio sempre no `finally` porque áudio é efêmero. Aqui o arquivo **é** o registro (D40). Copiar o padrão sem pensar destrói o dado.

**Ilegível não vira texto plausível.** Modelo de visão preenche lacuna com invenção convincente se o prompt não proibir — e isso é conteúdo clínico falso na ficha de um paciente.

## Duas decisões que valem resolver antes

**P14 — runner de teste no `apps/web`.** RTL e jsdom já existem no monorepo via `packages/ui`, então ligar `vitest` custa pouco. Não ligar significa que cada sprint de frontend daqui pra frente entrega AC que ninguém executa. Recomendo ligar agora, no começo do sprint, e não no meio.

**P10 — custo por página de extração.** Segue aberto, e o orçamento que você fixou (free tier + crédito de IA) já responde metade: extração ilimitada não cabe. Dá para rodar o sprint com **teto por env** e decidir o número depois — o sprint não trava. Mas alguém escolhe antes do beta externo, senão a primeira clínica que migrar 300 fotos consome o crédito do mês.

## Fora do sprint, mas urgente

O output do sprint 1 diz que `AGENTS.md`, `CLAUDE.md`, `docs/*` e as SPECs **continuam untracked** — ficaram de fora dos commits por serem "pré-existentes e fora de escopo", o que foi a decisão certa para aquele PR.

Só que o evaluator gravou `progress: done` e `atualizado_em: 2026-07-30` **num arquivo que não está no git**. Esses mesmos arquivos já sumiram uma vez nesta semana, num checkout de branch. Vale um commit de documentação em `dev` antes de começar o sprint 2 — é o estado do projeto inteiro morando em arquivo solto.

## Próximo prompt

Sprint 3 (migração em lote) depende deste em `done`.

O **sprint 1 de `SPEC-ADMIN-OPERACAO`** (`packages/ui/src/table.tsx`) continua
sem pré-requisito e sem conflito — e bloqueia o sprint 6 do web.
