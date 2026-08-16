# Prompt de execução — SPEC-WEB-SITE · Sprint 1

> Gerado pela skill `criar-specs` (Passo 7) a partir de
> `docs/specs/SPEC-WEB-SITE.json`. **Não cola conteúdo da SPEC** — quem
> executa lê a fonte canônica. Uma fonte da verdade só.
>
> Pré-requisito: nenhum. Pode começar.

---

## Cole isto na sessão de código

```
Sprint 1 — Fundação de anexo clínico · projeto Zyma (apps/web)

1. Rode a skill `contexto-projeto` (Passo 0 + briefing) antes de qualquer
   código. Modo desta sessão: PERGUNTE. Tipo: SaaS/produto próprio · 📱
   mobile · 🛒 pagamento · dado de saúde. Workflow: W2 feature.
   Atenção à auto-escalação: este sprint recebe ARQUIVO com dado pessoal
   sensível de saúde, então `verificar-seguranca` roda em FULL
   independente do modo escolhido (AGENTS.md, regra 2).

2. Leia, nesta ordem:
   - AGENTS.md (constituição — invariantes clínicas e legais são a seção
     que mais importa aqui)
   - docs/specs/SPEC-WEB-SITE.json: o sprint 1 completo, mais os blocos
     `decisoes` (D40, D41, D42), `data_models`, `api_spec`
     (uploadImportedRecord e getImportedRecordUrl), `ui_referencia`,
     `invariantes_que_nao_podem_quebrar` e `convencao_de_avaliacao`
   - docs/REGRA-ACESSO-DADO-CLINICO.md

3. Implemente como agente `backend-developer`, respeitando file_structure,
   api_spec e data_models da SPEC. A feature 1.3 é frontend: a UI segue a
   `ui_referencia` e o `page_structure` da própria feature — não invente
   estrutura, e antes de escrever a seção LEIA a seção de Documentos da
   mesma ficha do paciente, que é o espelho declarado.

4. Entregável: migration aplicada; upload de 3 fotos numa chamada gera 1
   ImportedRecord com pageCount=3, visível na ficha do paciente com a badge
   de D41 e baixável por signed URL.

5. Antes de marcar review, os gates deste sprint precisam ter rodado e
   passado — cada um com seu dono (ver `convencao_de_avaliacao`):
   - `testar-sistema:features` → agente `qa-tester`
   - `verificar-seguranca:full` → agente `security-auditor`
     (é FULL, não piso: upload de arquivo com dado de saúde)
   - `conserta-design-ruim` → na feature 1.3, com `design-review`
   - `acessibilidade` → na feature 1.3 (o visualizador é Dialog: foco
     preso e Esc funcional)

6. Feche com o agente `evaluator` — ele EXECUTA os acceptance criteria com
   evidência e COBRA os gates, mas não roda os gates nem conserta. E com
   `boas-praticas-git-codigo`: branch `feat/web-s1-anexo-clinico`, base
   `dev`, conventional commits, PR pelo template com briefing.

Gate vermelho → `corrigir-bugs` e o sprint volta a in_progress. Não marque
done com gate pendente.
```

---

## Três coisas que costumam ser esquecidas neste sprint

Não fazem parte do prompt — são para você conferir na revisão do PR.

**A badge de D41 é acceptance criteria, não decoração.** Existe um teste que
falha se um `ImportedRecord` renderizar sem ela. O texto vive num componente
único (`imported-record-badge.tsx`) justamente para não divergir entre as
quatro superfícies. Se aparecer texto de badge escrito à mão em outro lugar,
está errado.

**Magic bytes, não header.** O `mimeType` que chega é do cliente. Um `.pdf`
que é ZIP renomeado passa por qualquer validação de header. O AC exige o
teste com header `image/png` e bytes de executável.

**A ordem do upload importa.** `putObject` primeiro, linha no banco depois.
Invertido, uma falha de storage deixa registro apontando para arquivo que
não existe — e o `deletePatient` passa a contar um vínculo fantasma.

## O que pode rodar em paralelo

O **Sprint 1 de `SPEC-ADMIN-OPERACAO`** (o `packages/ui/src/table.tsx`) não
tem pré-requisito e não conflita com este — mexe em `packages/ui` e em
`apps/admin`. Vale soltar em paralelo, porque ele **bloqueia o sprint 6 do
web** e o sprint 2 do admin. Se for rodar os dois, use branches separadas
para o PR não misturar `packages/ui` com `apps/web`.

## Próximo prompt

Sprint 2 (extração por IA) só depois do sprint 1 em `done`. Peça
"gera o prompt do sprint 2" — ele sai com `ai-developer` como coder e com o
teste de prompt injection por imagem já no gate.
