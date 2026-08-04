# Prompt de execução — SPEC-WEB-SITE · Sprint 6 · Revisão de UI/UX

> Gerado pela skill `criar-specs` (Passo 7) a partir de
> `docs/specs/SPEC-WEB-SITE.json`. **Não cola conteúdo da SPEC.**
>
> Pré-requisito: sprint 5 · pentest fechado, **e os 🔴 corrigidos**. Polir
> tela com buraco de segurança aberto embaixo é trabalho jogado fora.
>
> ⚠️ **`release: true`** — este sprint fecha a fase do produto voltado ao
> usuário e carrega o bloco de fechamento em full.

---

## Antes de colar — duas correções de escopo

**A SPEC listava telas que não existem.** O sprint 6 foi escrito quando o
sprint 3 (migração em lote) ainda estava previsto. Ele está em **standby** e
nunca foi construído. Já corrigi a SPEC, mas vale saber: **não** existe
fluxo de migração em lote nem preview de import-wizard com dedupe para
revisar.

**O B36 entra aqui.** Diálogos devolvem o foco ao `<body>` ao fechar, em 26
telas. É achado do gate de acessibilidade do sprint 4, deliberadamente não
consertado de carona — seria refactor disfarçado de sprint. Este é o sprint
de acessibilidade, então é aqui que ele mora. Já está na SPEC.

---

## Cole isto na sessão de código

```
Sprint 6 — Revisão de UI/UX do apps/web · projeto Zyma

1. Rode a skill `contexto-projeto` (Passo 0 + briefing). Modo desta sessão:
   PERGUNTE. Tipo: SaaS/produto próprio · 📱 mobile · 🛒 pagamento · dado de
   saúde. Workflow: W5 design.

2. Leia, nesta ordem:
   - AGENTS.md, com atenção à regra 6 (só tokens do design system; estados
     completos; 375px verificado) e às invariantes.
   - docs/specs/SPEC-WEB-SITE.json, sprint 6 completo.
   - docs/design-system-app.md e packages/ui/src/styles/theme.css.
   - docs/BUGS.md — o B36 é tarefa deste sprint, não contexto.

3. COMECE pela skill `design-dashboards`, Passos 1 e 2: gere o BLUEPRINT do
   Início e da ficha do paciente ANTES de tocar em código. O blueprint é o
   contrato; se ele divergir do que está implementado, o blueprint vence e a
   divergência é registrada.

4. Superfícies a revisar — são 8, e só estas. NÃO revise migração em lote
   nem preview de wizard com dedupe: são do sprint 3, em standby, nunca
   construídos.
   a) Visualizador de registro importado com extração lado a lado — a mais
      densa da SPEC inteira
   b) Canal de suporte (/suporte, lista e thread)
   c) Combobox (packages/ui, do B16) — teclado, foco, mobile
   d) Editor de modelos de nota (do B26) — 13 campos em seções é denso
   e) 4º card "Por ditado" no MethodChooser (do B27)
   f) E-mails branded (lib/email-templates.ts, do B1)
   g) Prévia da Visão geral do paciente (dívida do B15)
   h) Densidade e hierarquia do dashboard

5. B36 — CORREÇÃO SISTÊMICA, não cosmética: diálogos devolvem o foco ao
   <body> ao fechar, em 26 telas. Trate como uma correção no primitivo de
   Dialog em packages/ui, não como 26 remendos. Use a skill `corrigir-bugs`
   e feche a linha no docs/BUGS.md.

6. Os e-mails precisam de verificação REAL no Gmail e no Outlook, não só no
   preview do dev. Outlook não é caso de borda — é metade da base, e quebra
   com CSS que funciona em qualquer outro lugar. Se quebrar: tabela e CSS
   inline.

7. AGORA existe runner de teste no apps/web (D47, nasceu no sprint 4 com 194
   testes). Os critérios de componente são TESTE, não verificação manual:
   estado vazio com CTA funcional, dirty state, foco, ARIA. Onde a lógica
   couber no domínio, prefira testar em contracts/core.

8. Se alguma tela precisar de TABELA: o packages/ui/src/table.tsx é o sprint
   1 da SPEC-ADMIN-OPERACAO, que ainda NÃO rodou. Essa tela fica bloqueada —
   NÃO recrie tabela à mão, que é exatamente a dívida que aquele sprint
   existe para pagar.

9. Entregável: as 8 superfícies com evidência antes/depois em 375px e
   desktop, o B36 corrigido no primitivo, e os gates verdes.

10. Gates (ver `convencao_de_avaliacao`):
    - `testar-sistema:features` → agente `qa-tester`
    - `conserta-design-ruim` → agente `design-review`
    - `acessibilidade` → agente `design-review`

11. RELEASE — este sprint fecha a fase. Além dos gates, antes do evaluator:
    - `testar-sistema` Passos 1 a 4 (completo, não só features)
    - `verificar-seguranca` completa
    - `configurar-ci-cd` SE a pipeline ainda não garantir que o lint roda
      antes do deploy. Isso importa mais do que parece: o guard de acesso do
      admin roda no lint e não no build, então um deploy que pule o lint
      derruba a fronteira de dado clínico.

12. Feche com o agente `evaluator` e com `boas-praticas-git-codigo`: branch
    `feat/web-s6-revisao-ui`, base `dev`.

Gate vermelho → `corrigir-bugs` e o sprint volta a in_progress.
```

---

## O que costuma dar errado num sprint de revisão

**Virar refactor.** "Revisar" tem fronteira elástica e sprint de design é
onde ela mais estica. Se aparecer problema estrutural — e vai aparecer —,
ele vira linha no `docs/BUGS.md`, não conserto de carona. A exceção
declarada é o B36, que já está no escopo.

**Dark mode regredir.** Funciona hoje. Qualquer tela que piore bloqueia o
`done`, incluindo a scrollbar — a barra clara no tema escuro é o detalhe que
denuncia protótipo.

**Blueprint feito depois.** Se o blueprint sair depois do código, ele vira
documentação do que foi feito em vez de contrato do que fazer. A ordem
importa.

**Gráfico que não responde pergunta.** Se um gráfico não responde a uma
pergunta nomeável, ele não deveria existir. Proponha substituir, não
embelezar.

## Sobre o `release: true`

É a primeira vez neste projeto que um sprint carrega o bloco de fechamento
completo. Ele existe porque depois dele o trabalho migra para o admin, e
deixar o `apps/web` sem uma passada full de teste e segurança significa que a
próxima pessoa a olhar essa base vai ser o cliente.

Vale lembrar do que continua bloqueando go-live, independente deste sprint:
ICP em mock, termos e privacidade em rascunho, e o termo de consentimento de
gravação com texto placeholder. Estão no `CHECKLIST-LANCAMENTO.md` e no
AGENTS.md. `release: true` aqui significa "fase fechada", não "pode
anunciar".

## Depois deste

A fase do `apps/web` fecha. O trabalho migra para a
`SPEC-ADMIN-OPERACAO`, começando pelo sprint 1 (tabela + gráfico), que não
tem pré-requisito e destrava os outros quatro.

E fica pendente a decisão que você adiou: o `/suporte` está em `dev` sem o
lado do admin para responder. Antes de qualquer deploy que exponha a tela,
decida se o item entra no nav ou fica atrás de flag até o sprint 3 do admin.
