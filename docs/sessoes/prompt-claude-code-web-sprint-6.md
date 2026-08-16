# Prompt de execução — SPEC-WEB-SITE · Sprint 6 · Revisão de UI/UX

> Gerado pela skill `criar-specs` (Passo 7), agora **lendo as três skills que
> ele manda rodar** — `design-dashboards`, `conserta-design-ruim` e
> `acessibilidade`. A versão anterior deste arquivo tratava o sprint como
> "revisar e corrigir numa passada"; as três skills trabalham em **duas
> fases, com aprovação no meio**. Isso muda o fluxo inteiro.
>
> Pré-requisito: sprint 5 · pentest fechado, **e os 🔴 corrigidos**.
>
> ⚠️ **`release: true`** — fecha a fase do produto voltado ao usuário e
> carrega o bloco de fechamento em full.

---

## O que eu tinha errado

**As três skills produzem relatório e esperam aprovação antes de aplicar.**

- `conserta-design-ruim`: *"Se o usuário aprovar o relatório, aplique as correções no código — nunca antes da aprovação."*
- `design-dashboards`: *"Entregue primeiro o blueprint da tela para validação… Só implemente depois do ok."*
- `acessibilidade`: no modo auditar, entrega relatório por severidade com correção pronta.

Então o sprint tem **duas fases**, e você é o portão entre elas. Se colar
tudo de uma vez, o agente vai corrigir sem te mostrar — e você perde o único
momento de decidir o que vale mexer.

**Também faltavam três coisas concretas:**

1. Existe **`scripts/contrast_check.py`**, compartilhado pelas duas skills de
   design. Ele calcula par a par, varre um CSS inteiro, e tem `--fix` que
   devolve o hex ajustado minimamente. Contraste não se estima.
2. `conserta-design-ruim` audita **mobile ANTES do desktop** — não é "checar
   375px no fim", é a ordem do trabalho.
3. **O B36 é exatamente o pilar 8 da `acessibilidade`** ("modal fechado
   devolve o foco para quem o abriu"), e a skill tem
   `references/componentes.md` com implementação pronta. Não improvise.

---

## Fase 1 — cole isto primeiro

```
Sprint 6 (fase 1: AUDITAR) — Revisão de UI/UX do apps/web · projeto Zyma

Esta fase NÃO corrige nada. Entrega três relatórios e para. As skills exigem
aprovação antes de aplicar, e eu quero exercer isso.

1. Rode `contexto-projeto` (Passo 0 + briefing). Modo: PERGUNTE. Tipo: SaaS/
   produto próprio · 📱 mobile · 🛒 pagamento · dado de saúde. Workflow: W5.

2. Leia: AGENTS.md (regra 6 e as invariantes), docs/specs/SPEC-WEB-SITE.json
   sprint 6, docs/design-system-app.md, packages/ui/src/styles/theme.css, e
   docs/BUGS.md (o B36 é tarefa deste sprint).

3. `design-dashboards`, Passos 1 e 2 — sobre o Início e a ficha do paciente.
   O Passo 1 pede contexto que eu respondo aqui:
   - QUEM abre: médico de clínica pequena (1-5 pessoas), abre todo dia,
     várias vezes; e secretária, que vive na agenda.
   - QUE DECISÕES toma olhando: "quem chega agora?", "o que ficou pendente de
     aprovar?", "alguém faltou?", "o caixa fecha?".
   - VISUAL: nesta ordem — packages/ui/src/styles/theme.css e
     docs/design-system-app.md > telas existentes do próprio produto.
     NÃO buscar referência externa: o produto já tem identidade.
   - VOLUME: dezenas, não milhares. Clínica pequena.
   Entregue o BLUEPRINT (texto/árvore, uma tela por bloco) e PARE.

4. `conserta-design-ruim` — auditoria, sem corrigir.
   - Passo 0: registre o BASELINE de branding no topo (cores, tipografia,
     escala de espaçamento, raio, sombra), extraído do theme.css.
   - Audite MOBILE (~375px) ANTES do desktop. É a ordem do trabalho, não um
     item de checklist.
   - Contraste: use scripts/contrast_check.py, inclusive `--css` no
     theme.css inteiro. Não estime a olho. Para o que reprovar, traga o hex
     do `--fix`.
   - Relatório no formato da skill: baseline · resumo com veredito em 2-3
     frases · 🔴 (bloqueiam entrega) · 🟡 · 🔵. Cada item com localização
     exata → valor medido → valor esperado → correção proposta.

5. `acessibilidade` — modo AUDITAR, sem corrigir.
   - Varra na ordem da skill: semântica → teclado/foco → formulários →
     imagens → contraste → ARIA suspeito.
   - Simule o percurso de teclado das telas novas e descreva o que um leitor
     de tela anunciaria nos fluxos críticos.
   - O B36 é o pilar 8 (foco em SPAs). Diagnostique com essa lente.

6. SUPERFÍCIES — são 8, e só estas. NÃO audite migração em lote nem preview
   de wizard com dedupe: são do sprint 3, em STANDBY, nunca construídos.
   a) Visualizador de registro importado com extração lado a lado (a mais
      densa da SPEC)
   b) Canal de suporte (/suporte, lista e thread)
   c) Combobox (packages/ui, do B16) — teclado, foco, mobile
   d) Editor de modelos de nota (do B26) — 13 campos em seções
   e) 4º card "Por ditado" no MethodChooser (do B27)
   f) E-mails branded (lib/email-templates.ts, do B1)
   g) Prévia da Visão geral do paciente (dívida do B15)
   h) Densidade e hierarquia do dashboard

7. Se alguma tela precisar de TABELA: packages/ui/src/table.tsx é o sprint 1
   da SPEC-ADMIN-OPERACAO e ainda NÃO rodou. Registre como bloqueada — não
   recrie tabela à mão.

Entregue os três relatórios e ESPERE minha aprovação. Não toque em código.
```

## Fase 2 — depois que você aprovar

```
Sprint 6 (fase 2: APLICAR) — aplique o que aprovei dos três relatórios.

1. B36 primeiro, como CORREÇÃO SISTÊMICA no primitivo de Dialog em
   packages/ui — não 26 remendos. Use references/componentes.md da skill
   `acessibilidade` (tem implementação de referência do contrato de modal);
   não improvise o gerenciamento de foco. Skill `corrigir-bugs`, e feche a
   linha no docs/BUGS.md.

2. O resto na ordem de severidade: 🔴 antes de 🟡, 🔵 só se sobrar tempo.
   Problema ESTRUTURAL (não cosmético) vira linha no docs/BUGS.md, não
   conserto de carona — a exceção declarada é o B36.

3. Existe runner no apps/web desde o sprint 4 (D47, 194 testes). Critério de
   componente é TESTE, não verificação manual: estado vazio com CTA
   funcional, dirty state, foco, ARIA. O que couber no domínio, teste em
   contracts/core.

4. E-mails: verificação REAL no Gmail e no Outlook, não no preview do dev.
   Outlook é metade da base e quebra com CSS que funciona em todo lugar. Se
   quebrar: tabela e CSS inline.

5. Gates (ver `convencao_de_avaliacao`):
   - `testar-sistema:features` → `qa-tester`
   - `conserta-design-ruim` e `acessibilidade` → `design-review`

6. RELEASE — antes do evaluator, o bloco de fechamento em full:
   - `testar-sistema` Passos 1 a 4 (completo)
   - `verificar-seguranca` completa
   - `configurar-ci-cd` SE a pipeline ainda não garantir lint antes do
     deploy. Importa: o guard de acesso do admin roda no lint, não no build.

7. Feche com `evaluator` e `boas-praticas-git-codigo`: branch
   `feat/web-s6-revisao-ui`, base `dev`.

Gate vermelho → `corrigir-bugs` e o sprint volta a in_progress.
```

---

## O que esperar do relatório de contraste

O `theme.css` já levou dois ajustes reativos: o `--warning-strong` no sprint
1 (a badge de D41 estava em 2,79:1) e o WCAG nível A do sprint 4 (links
distinguidos só por cor, 1,34:1 no tema escuro).

Os dois foram achados **um de cada vez, por acidente**. Rodar
`contrast_check.py --css` no arquivo inteiro é a primeira vez que o tema
inteiro passa pela régua de uma vez — espere achar mais.

## Uma nota que vale para o cliente, não só para o código

A skill `acessibilidade` cita a **LBI (Lei 13.146/2015)**, que exige
acessibilidade em site de empresa. Num produto de saúde, com médico usando
todo dia e paciente eventualmente recebendo link de compartilhamento, isso
deixa de ser refinamento e vira exposição — na mesma prateleira do ICP em
mock e dos termos em rascunho.

Vale registrar o resultado desta auditoria no `CHECKLIST-LANCAMENTO.md`, não
só no `BUGS.md`.

## Depois deste

A fase do `apps/web` fecha e o trabalho migra para a
`SPEC-ADMIN-OPERACAO`, começando pelo sprint 1 (tabela + gráfico), que não
tem pré-requisito e destrava os outros quatro.

E continua pendente: o `/suporte` está em `dev` sem o lado do admin para
responder. Antes de qualquer deploy que exponha a tela, decida se o item
entra no nav ou fica atrás de flag até o sprint 3 do admin.
