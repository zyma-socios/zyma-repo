# Prompt de execução — SPEC-ADMIN-OPERACAO · Sprint 1

> Gerado pela skill `criar-specs` (Passo 7) a partir de
> `docs/specs/SPEC-ADMIN-OPERACAO.json`. **Não cola conteúdo da SPEC.**
>
> Pré-requisito: **nenhum**. Pode começar a qualquer momento.
>
> Primeiro sprint da fase do admin. Ele **destrava quatro sprints** — os 2,
> 3 e 4 do admin (que precisam de tabela) e o 6 do web já usou a ausência
> dele como bloqueio declarado.

---

## O que mudou desde que a SPEC foi escrita

Este sprint era só o `table.tsx`. Ele agora carrega **também a biblioteca de
gráfico** (decisão **D55**), que estava prevista para o sprint 5 — a revisão
de design.

Movi por três razões: é a mesma natureza de trabalho (primitivo de design
system em `packages/ui`), é o mesmo coder, e evita introduzir dependência
nova **no meio** de uma revisão de design. Quando o sprint 5 chegar, a
ferramenta já existe e a revisão só usa.

---

## Cole isto na sessão de código

```
Sprint 1 — Fundação de design system: tabela e gráfico · projeto Zyma (admin)

1. Rode a skill `contexto-projeto` (Passo 0 + briefing). Modo desta sessão:
   PERGUNTE. Tipo: SaaS/produto próprio · 📱 mobile · 🛒 pagamento · dado de
   saúde. Workflow: W2 feature.

2. Leia, nesta ordem:
   - AGENTS.md — a regra 6 (só tokens, estados completos, 375px) e os
     princípios do painel. O admin NÃO vê dado clínico, e o guard
     `apps/admin/scripts/check-admin-access.mjs` reprova o LINT se alguém
     importar @repo/db fora de lib/business-data-access.ts. Este sprint não
     mexe em dado, mas saiba que a fronteira existe.
   - docs/specs/SPEC-ADMIN-OPERACAO.json, sprint 1 completo, mais as
     decisões D52 (tabela) e D55 (gráfico) e `convencao_de_avaliacao`.
   - docs/DESIGN-ADMIN.md, seção 5 — o diagnóstico de design do painel.
   - O código que você substitui:
     apps/admin/app/(admin)/clientes/_components/clients-table.tsx (table
     nativa escrita à mão — o comentário na linha 8 documenta a ausência do
     componente) e apps/admin/app/(admin)/page.tsx (os dois gráficos feitos
     com <div> e altura calculada).
   - packages/ui/src/styles/theme.css — é de onde TODA cor tem que sair.

3. Rode a skill `design-dashboards`. Este é o caso de uso central dela: é
   literalmente um painel admin. Leia os references que importam aqui —
   `tabelas-e-filtros.md` (a tabela rica completa e o piso mínimo abaixo do
   qual nenhuma tabela deve nascer) e `cards-e-graficos.md` (escolha de
   gráfico por pergunta).
   O Passo 2 dela pede BLUEPRINT antes de código. Aqui o blueprint é a API
   dos dois componentes e a DECISÃO DE PADRÃO MOBILE da tabela — me mostre
   isso antes de implementar.

4. TABELA (D52) — packages/ui/src/table.tsx:
   - Table, TableHeader, TableBody, TableRow, TableHead, TableCell
   - cabeçalho fixo em lista longa; zebra sutil via TOKEN, nunca cor literal
   - alinhamento numérico à direita por prop, não classe no call-site
   - linha inteira clicável com role e tabIndex corretos — NÃO onClick em
     <tr> sem eles, que é o erro clássico e quebra teclado
   - coluna ordenável: o componente expõe o estado e emite aria-sort; a
     ordenação em si é do call-site
   - ESCOLHA UM padrão mobile abaixo de 640px — cards empilhados OU colunas
     secundárias colapsando — e DOCUMENTE no topo do arquivo. Ficar sem
     decisão é como nasce tabela com scroll horizontal.
   - slots de estado vazio e de skeleton com o número certo de colunas
   - migre clients-table.tsx para o componente, SEM regressão visual

5. GRÁFICO (D55) — wrapper em packages/ui:
   - Recharts é a escolha natural: React, composicional, e aceita
     var(--token) direto em fill/stroke, que é o que garante o critério de
     cor. ATENÇÃO: confirme no peerDependencies a versão que declara suporte
     a React 19 ANTES de instalar — versões antigas quebram. Alternativa
     equivalente: o padrão de chart do shadcn (wrapper fino sobre Recharts
     com CSS variables), que encaixa porque o design system já é Radix + cva
     + variáveis CSS.
   - CRITÉRIO INEGOCIÁVEL: cor de série vem de TOKEN. Declare variáveis de
     série no theme.css, em LIGHT e DARK, e a lib consome via var(--...).
     Hardcode de cor reprova no gate `conserta-design-ruim` e viola a regra
     6 do AGENTS.md.
   - migre os DOIS gráficos do Início das <div> para o wrapper. TROCANDO O
     MOTOR, sem inventar visualização nova — redesenho é o sprint 5.
   - todo gráfico com título que é PERGUNTA visível no card ("A base está
     crescendo?"), não rótulo ("Novos clientes por mês"), e tooltip com
     valor exato.

6. NÃO FAÇA neste sprint:
   - a paginação em memória de business-data-access.ts (quando há filtro de
     status, busca tudo e faz slice) — é problema real, mas é do sprint 3
   - planos/loading.tsx ausente — é do sprint 4
   - qualquer redesenho de tela — é o sprint 5
   Se topar com algo estrutural, vira linha no docs/BUGS.md, não conserto de
   carona.

7. Entregável: packages/ui/src/table.tsx consumido por clients-table.tsx com
   a tela visualmente igual ou melhor e navegável por teclado; MAIS o
   wrapper de gráfico com as variáveis de série no theme.css (light e dark)
   e os dois gráficos do Início migrados.

8. Gates (ver `convencao_de_avaliacao`):
   - `testar-sistema:features` → agente `qa-tester`
   - `conserta-design-ruim` → agente `design-review`
   - `acessibilidade` → agente `design-review`

9. Feche com o agente `evaluator` — ele EXECUTA os acceptance criteria e
   COBRA os gates, sem consertar. E com `boas-praticas-git-codigo`: branch
   `feat/admin-s1-design-system`, base `dev`.

Gate vermelho → `corrigir-bugs` e o sprint volta a in_progress.
```

---

## O que costuma dar errado

**O componente importar de `apps/`.** Ele vive em `packages/ui` e serve os
dois apps — o `apps/web` vai consumir a tabela no futuro. Um import de
`apps/` quebra o build do pacote. Vale um `grep 'apps/'` no arquivo antes de
fechar.

**Linha clicável sem teclado.** `onClick` em `<tr>` é o atalho natural e
deixa a linha inalcançável por Tab. A tela de clientes existe para ser
navegada — se só funciona com mouse, o gate de acessibilidade reprova.

**Padrão mobile por omissão.** Se ninguém decidir, sai tabela com scroll
horizontal, que o `conserta-design-ruim` classifica como último recurso e
nunca padrão. Por isso está no blueprint, antes do código.

**Redesenhar os gráficos.** A tentação é grande — eles são `<div>` com
altura calculada. Mas redesenho é o sprint 5, com a skill de design
conduzindo. Aqui é troca de motor.

**Dark mode.** O painel tem dark mode funcionando hoje. Gráfico com cor
literal fica ilegível num dos dois temas, e é o jeito mais comum de
quebrar isso sem perceber.

## Depois deste

Com a tabela pronta, os sprints 2 (avisos), 3 (suporte) e 4 (cupons) do
admin destravam. O 3 depende também do sprint 4 do web, que já está `done`.

E o sprint 6 do web tinha registrado bloqueio por ausência de tabela — se
alguma tela de lá ficou marcada como bloqueada, agora dá para voltar nela.
