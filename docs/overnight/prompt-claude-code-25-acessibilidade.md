# Épico 25 — Acessibilidade (WCAG 2.1 AA)

> Branch: `feat/acessibilidade` (base: `dev`)
> **Skills:** `acessibilidade` (a sua), com `design:accessibility-review` como reforço. Confirme quais estão disponíveis e registre no início do relatório. Se a `acessibilidade` não estiver instalada, siga por WCAG 2.1 AA e diga isso no relatório.
> **Rode por último entre os épicos funcionais** — depois que exportação, cancelamento e primeiros passos existirem, senão você audita telas que ainda vão nascer.

**Por que importa aqui, concretamente:** parte do público é médico de 50+ anos, alguns com baixa visão, abrindo no celular entre consultas. Acessibilidade neste produto não é conformidade abstrata — é o usuário real conseguindo usar.

Os épicos anteriores trataram acessibilidade em pedaços (aria-hidden em ícone, contraste por token, alvo de 44px, foco no menu mobile, o `role="img"` do gráfico). Este torna sistemático e cobre os dois apps.

---

## Bloco 1 — auditoria

Rode a skill (ou o checklist WCAG 2.1 AA) em **todas** as telas dos dois apps, incluindo as novas: `/ajuda`, perfil, exportação, cancelamento, checklist de primeiros passos. Priorize os achados P0/P1/P2 com arquivo:linha, no padrão das auditorias anteriores.

Eixos a cobrir:

**1.1 Teclado.** Tudo operável sem mouse: navegação, diálogos, dropdowns, o kanban de pacientes (drag-and-drop precisa de alternativa por teclado), os selects de filtro. Ordem de foco lógica. Foco visível em todo elemento interativo — não remova outline sem substituir.

**1.2 Foco em conteúdo dinâmico.** Diálogo abre com foco preso e devolve ao fechar (o menu mobile do site já faz — replique o padrão). Toast e erro de formulário anunciados por leitor de tela (`aria-live`). Navegação de rota anuncia a página nova.

**1.3 Leitor de tela.** Landmarks (`main`, `nav`, `header`) corretos — o Épico 11 já garantiu 1 `<h1>` por página; confirme que sobreviveu. Rótulo em todo controle (o Épico 16 achou 3 padrões de label no financeiro — verifique). Ícone decorativo com `aria-hidden`, ícone informativo com rótulo. O gráfico de fluxo de caixa teve o `role="img"` corrigido no Épico 16 com tabela equivalente — confirme que ficou navegável.

**1.4 Contraste.** Já é por token e o Épico 16 auditou, mas há uma pendência conhecida: **a borda de campo reprova (1,87:1 no claro, precisa 3:1)** — está registrada em relatório anterior com o hex já calculado, não aplicada porque muda todo campo do app. Aplique aqui, que é o lugar certo, e re-audite os dois temas.

**1.5 Alvos de toque.** ≥44px. O Épico 16 corrigiu os destrutivos do financeiro; varra o resto (ícones de ação em listas, chips, o menu de 3 pontos).

**1.6 Movimento.** `prefers-reduced-motion` respeitado — o trabalho de motion do Épico 17 fez isso; confirme que cobre tudo, inclusive o parallax do site e as animações do checklist.

**1.7 Formulários.** Label associado, erro descrito em texto (não só cor), campo obrigatório sinalizado além da cor, agrupamento com `fieldset`/`legend` onde couber.

**1.8 Zoom e reflow.** Conteúdo legível a 200% de zoom sem scroll horizontal, e a 320px de largura (o Épico 20 tratou reflow mobile; confirme que não regrediu).

**1.9 Idioma.** `lang="pt-BR"` no html; trechos em outro idioma marcados.

---

## Bloco 2 — corrigir

Aplique as correções P0/P1. As P2 podem virar lista no relatório se forem muitas, mas as que forem baratas, faça.

Onde a correção for sistêmica (um componente de `@repo/ui` usado em todo lugar), corrija na raiz — foi assim que o contraste por token e os alvos de toque escalaram bem. Prefira consertar o componente base a remendar cada uso.

**Cuidado com regressão visual:** você mexe em foco, contraste e tamanho. Confirme que não quebrou o design aprovado — se uma correção de acessibilidade exigir mudar layout aprovado, registre e proponha, não decida sozinho.

---

## Bloco 3 — não deixar regredir

Acessibilidade conquistada volta a quebrar no próximo componente. Deixe uma trava:

- Um teste automatizado de acessibilidade (axe ou equivalente) nas telas principais, no pipeline, que falhe o build em violação nova.
- Uma nota curta no `docs/design-system-app.md` com as regras que este épico fixou (foco visível, rótulo, alvo de 44px, ícone decorativo com aria-hidden), para o próximo componente já nascer certo.

---

## Verificação (DoD)

- [ ] Skills disponíveis listadas no início do relatório
- [ ] Auditoria WCAG 2.1 AA das duas apps, com achados priorizados e arquivo:linha
- [ ] Navegação completa por teclado, com alternativa para o drag-and-drop do kanban
- [ ] Foco preso e devolvido em diálogos; toast e erro anunciados
- [ ] Borda de campo passando 3:1 nos dois temas; contraste re-auditado
- [ ] Alvos de toque ≥44px em todo o app
- [ ] `prefers-reduced-motion` cobrindo todo movimento
- [ ] Teste de acessibilidade no pipeline, falhando em violação nova
- [ ] Regras fixadas no `design-system-app.md`
- [ ] Sem regressão visual do design aprovado
- [ ] `pnpm lint`, `check-types`, `test`, `build` verdes pelo turbo
- [ ] Relatório em `docs/overnight/RELATORIO-ACESSIBILIDADE.md`

---

## Fora do escopo

Redesenho, funcionalidade nova, IA, ICP. Este épico deixa o que existe acessível — não muda o que o produto faz. Se achar um problema funcional, anote.
