# Prompt Claude Code — Épico 11 (Onda 2): Design review de todas as páginas (+ correções)

> Rode na raiz do repo (base: `dev`), branch `feat/design-review`, **POR ÚLTIMO na onda 2** (depois de 8, 9, 10 e 12 — revisar o estado final). Prioridade máxima: **Ajustes (índice, Usuários, Cobrança)** e **todas as páginas do site institucional**; depois o resto do app.

## Skill de review
1. **Primeiro tente a skill do usuário**: verifique se a skill/comando **`/design-review` (plugin gstack)** está disponível (`/help`, lista de skills/plugins). O Zyma a tem instalada na máquina, possivelmente sob outra conta Claude — se não aparecer, avise no relatório e siga o fallback. NÃO tente instalar nada sozinho.
2. **Fallback (se indisponível)**: aplique o checklist abaixo, página a página, com a mesma disciplina.

## Checklist de review (fallback e complemento)
Para CADA página (screenshot antes, quando possível via dev server + browser):
- **Hierarquia**: 1 h1 claro; títulos/subtítulos com escala consistente; ação primária óbvia (1 botão primary por vista); informação mais importante acima da dobra.
- **Espaçamento/alinhamento**: grid 4/8px; gaps consistentes entre cards/seções; larguras de leitura (texto corrido ≤ ~72ch); alinhamento de labels/inputs.
- **Consistência com o DS**: só tokens (nada de hex/cinza arbitrário); variantes corretas de Button (primary/tonal/secondary/ghost); Badge sempre cor+texto; radius/sombras padrão; ícones lucide no mesmo tamanho.
- **Estados**: loading (skeleton coerente com o layout final), empty (ilustração/ação útil), erro (mensagem acionável), hover/focus/active/disabled visíveis; foco por teclado nunca invisível.
- **Formulários**: labels sempre visíveis (placeholder não é label), erros por campo, máscaras (R$, CPF, telefone), submit com estado loading, Enter funciona.
- **Responsivo**: 360px, 768px, 1280px sem overflow horizontal, sem texto truncado sem tooltip, tabelas viram cards/scroll intencional no mobile.
- **A11y**: contraste AA (usar os tokens já auditados), aria nos interativos, ordem de tabulação lógica, `prefers-reduced-motion`.
- **Dark mode**: sem cores "vazadas" (superfícies claras hard-coded), imagens/OG legíveis.
- **Microdetalhes**: números tabulares em valores (R$/datas), datas pt-BR consistentes, pluralização correta, truncamento de nomes longos.

## Escopo (ordem)
1. `apps/web` Ajustes: `/ajustes` (índice com cards + PricingCard), `/ajustes/usuarios` (tabela de membros/convites, dialogs), `/ajustes/cobranca` (PlanPicker, barras de uso, estados de assinatura — página densa, foi apontada como a mais carregada).
2. `apps/site`: TODAS as páginas (Home, Planos, Sobre, Contato, Privacidade, Termos, 404) nos 2 temas + mobile.
3. `apps/web` fluxo clínico: Início, Agenda, Pacientes (board + ficha), Consultas (lista, nova, sessão, revisão — telas críticas de produto), Documentos, Financeiro.
4. Auth/onboarding/aceite de convite/portal do paciente `/p/[token]` (primeira impressão de quem chega de fora).

## Regras de correção
- Corrigir direto: P0 (quebra visual, contraste ruim, overflow, estado faltando, inconsistência gritante com o DS) e P1 (espaçamento/hierarquia/alinhamento). Commit por página/área: `fix(design): <página> — <o quê>`.
- P2 (ideias de redesign, mudanças estruturais de layout): NÃO implementar; registrar na tabela final com screenshot e proposta.
- Proibido: mudar comportamento/fluxo, criar dependência nova, tocar em copy além do cosmético (Épico 9 é o dono da copy), tocar em `legal-terms`/conteúdo jurídico.

## Definition of Done
- [ ] `pnpm lint && pnpm check-types && pnpm build` verdes; vitest passando.
- [ ] Review executado em 100% das páginas do escopo (com `/design-review` do gstack se disponível, senão checklist).
- [ ] Relatório `docs/overnight/RELATORIO-DESIGN-REVIEW.md`: tabela página → achados (P0/P1 corrigidos com commit, P2 propostos), screenshots antes/depois dos P0/P1 relevantes, e nota sobre a disponibilidade da skill gstack.
- [ ] Zero regressão funcional (smoke test dos fluxos após as correções).
