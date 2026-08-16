# Prompt de execução — SPEC-ADMIN-OPERACAO · Sprint 5 · Revisão de UI/UX do admin

> `pre_requisito: 4`, satisfeito. É o sprint de redesenho do painel inteiro — e
> o único lugar onde as sete dívidas de UI acumuladas podem ser resolvidas de
> uma vez, porque todas elas são decisão de conjunto, não de tela.
>
> **Li as três skills antes de escrever isto.** Elas se contradizem em dois
> pontos, e os dois caem exatamente nos seus bugs. Está resolvido abaixo — não
> deixe o agente descobrir sozinho no meio do caminho.

---

## A ordem das skills, e por que ela não é arbitrária

Só existe uma afirmação direcional em todo o pack, e está em
`design-dashboards/SKILL.md:130`: *"Se existirem as skills
conserta-design-ruim/acessibilidade, rode como passada final."*

Então: **`design-dashboards` desenha, as outras duas fecham.** Entre as duas
finais o pack não diz nada, mas há um motivo forte para uma ordem:

| skill | portão de aprovação |
|---|---|
| `design-dashboards` | blueprint antes de código — **com escape** (`salvo pedido explícito de ir direto`) |
| `acessibilidade` | **nenhum**. Em modo `construir` ela aplica direto |
| `conserta-design-ruim` | **duro, sem escape**: *"nunca antes da aprovação"* |

Se `acessibilidade` rodar depois, ela aplica mudanças **depois** do seu ponto de
revisão. Então `conserta-design-ruim` fica por último, e o portão dele é o
último portão do sprint.

E antes de tudo: **`padroes-ui` é a régua compartilhada** que as três citam em
vez de repetir. Sem ela carregada, as três vão opinar onde deveriam citar.

---

## As duas contradições — decida no Passo 1, não no meio

### Contradição 1 — a tabela no celular (decide B49 e B56)

- `conserta-design-ruim/SKILL.md:46-48`: *"Tabela com scroll horizontal é último
  recurso, nunca padrão."* E `scroll horizontal` está na lista 🔴, que **bloqueia
  entrega**.
- `design-dashboards/references/mobile.md:83-87`: permite *"scroll horizontal
  deliberado com a coluna-âncora travada e corte sinalizado"* — e nota que **a
  WCAG isenta tabela de dados da regra de reflow**. A escolha depende da tarefa
  ser **comparar** (mantém tabela) ou **ler um registro** (cards).

**Minha recomendação: cards.** No celular você abre o painel para ver UMA
clínica — responder um chamado, conferir uma cobrança. Comparação você faz no
computador, onde as 7 colunas cabem. Se escolher cards, o B49 (927px de largura
intrínseca) e o B56 (11 linhas por card em 320px) se resolvem pelo mesmo
desenho, e `conserta-design-ruim` não tem o que reprovar.

Se você discordar e for "comparar", o sprint precisa entregar coluna-âncora
travada + header congelado + sinalização de corte, **e** você vai ter que
dispensar o 🔴 do `conserta-design-ruim` por escrito.

### Contradição 2 — o nav no celular (decide B50 e B57)

Você pediu *"tabs navigation igual em app"*. O painel foi a **6 telas**, e a
régua diz outra coisa:

- `padroes-ui/references/shell-e-navegacao.md:71`: **máximo 5** itens em tab bar
  mobile. E `:115`: Apple **desaconselha a aba "Mais"** — esconde conteúdo.
- `design-dashboards/references/mobile.md:18`: *"Bottom nav para uso diário;
  **drawer para admin usado ocasionalmente no celular**."*

**Minha recomendação: drawer.** São três sócios que abrem o painel no
computador; o celular é exceção. Drawer cabe 6 itens hoje e 10 depois, sem teto
— e o teto é o que transformou o B50 em bug quando o nav foi de 3 para 4.

Se insistir em tabs, a régua manda no máximo 5, e escolher **quais 5** vira
decisão permanente: a cada tela nova alguém perde a vaga.

### Contradição 3 — alvo de toque (24px × 44px)

`conserta-design-ruim` reprova `toque < 44px` como 🔴.
`design-dashboards/references/tabelas-e-filtros.md:26` abençoa ícone de ação de
linha com **≥24px**.

**Resolução, e ela não é arbitragem:** 24px é piso legal (SC 2.5.8) para
ponteiro; 44/48px é o piso de **toque**. Material é explícito que o alvo continua
≥48px *independentemente da escala de densidade*. Então: **densidade compacta no
desktop com alvo ≥24px é aceitável; no mobile o alvo é ≥44px, sempre.** Escreva
isso no relatório para o gate não reabrir a discussão.

---

## Cole isto na sessão de código

```
Sprint 5 — Revisão de UI/UX do admin · projeto Zyma

Este sprint REDESENHA o painel. Não é polish: é o único ponto da SPEC onde
decisão de conjunto (densidade, navegação, escala tipográfica) pode ser
tomada, e sete dívidas foram adiadas até aqui exatamente por isso.

FASE 0 — contexto e régua
  1. `contexto-projeto` (Passo 0 + briefing). Modo: PERGUNTE. Tipo: SaaS/
     produto próprio · 📱 mobile · 🛒 pagamento · dado de saúde. Workflow: W2.
  2. Carregue `padroes-ui` ANTES das outras três — é a régua que elas citam
     em vez de repetir. Sem ela, as três opinam onde deveriam citar.
  3. Leia:
     - AGENTS.md, regra 6 (tokens, estados, 375px, autoauditoria) e as
       invariantes. O painel NÃO vê dado clínico; o guard reprova o lint.
     - docs/specs/SPEC-ADMIN-OPERACAO.json, sprint 5 e `ui_referencia`.
     - docs/DESIGN-ADMIN.md — §5 (direção visual) e §A7 (a aba Financeiro
       que vem depois; o desenho de hoje precisa comportá-la).
     - docs/BUGS.md: B49, B50, B52, B53, B56, B57 e B66. São a fila deste
       sprint, e cada um já traz medição.

FASE 1 — design-dashboards, Passo 1 (contexto). NÃO PULE.
  As três perguntas que o Passo 1 manda fazer já têm resposta registrada,
  para você não gastar rodada com elas:
  - QUEM USA: três sócios. Dono que olha, não operador de 8h/dia. Mas a
    fila de suporte (sprint 3) é trabalho recorrente — trate /suporte com
    densidade de operador e o resto com densidade de leitura.
  - VOLUME: 22 clínicas hoje. Dezenas, não milhares. Nada de virtualização,
    nada de command palette ainda — mas o desenho não pode IMPEDIR os dois.
  - MOBILE: exceção, não uso diário. Isso decide a contradição 2 abaixo.

  DUAS DECISÕES DO DONO, já tomadas — não reabra:
  (a) TABELA NO CELULAR → CARDS. `conserta-design-ruim` trata scroll
      horizontal como 🔴 que bloqueia entrega; `design-dashboards` o
      permitiria se a tarefa fosse COMPARAR. No celular a tarefa é LER UM
      REGISTRO. Cards com 2-3 campos + detalhe no toque. Isso resolve B49 e
      B56 pelo mesmo desenho.
  (b) NAV NO CELULAR → DRAWER, não tab bar. O painel tem 6 telas e a régua
      (padroes-ui/shell-e-navegacao.md:71) põe teto de 5 em tab bar; a Apple
      desaconselha a aba "Mais". E o pack diz textualmente: drawer para
      admin usado ocasionalmente no celular. Isso resolve B50 e B57 — e note
      que o B57 REGISTRA que a máscara de gradiente proposta no B50 seria
      paliativo sobre o padrão errado. Não faça a máscara.

  ALVO DE TOQUE — a terceira contradição, resolvida: 24px é piso de
  PONTEIRO (SC 2.5.8); 44/48px é piso de TOQUE, independente da densidade
  (Material é explícito). Densidade compacta no desktop com alvo ≥24px
  passa; no mobile é ≥44px, sempre. Escreva isso no relatório para o gate
  não reabrir.

FASE 2 — design-dashboards, Passo 2: BLUEPRINT. PARE E ESPERE.
  Entregue o blueprint de CADA tela do painel (texto/árvore, uma por bloco):
  shell + regiões + componentes + dados + estados. Enumere as telas você
  mesmo a partir de apps/admin/app/(admin)/ — o número mudou desde que a
  SPEC foi escrita (o sprint 3 acrescentou /suporte, o 4 acrescentou a seção
  de cupons em /planos).
  A skill manda PROPOR, não perguntar o que colocar: se uma região está
  fraca, sugira KPI/gráfico/filtro com o porquê ligado ao Passo 1.
  NÃO implemente nada antes do meu ok. Este é o portão principal do sprint.

FASE 3 — design-dashboards, Passos 3 a 6 (shell, conteúdo, interações,
  mobile). Só depois do ok da Fase 2.
  Restrições do projeto que a skill não conhece:
  - ZERO cor crua. Só token (regra 6). O gate do sprint 4 conferiu isso por
    ausência de literal hexadecimal nos `_components/` — o mesmo vale aqui.
  - `packages/ui/src/table.tsx` é do sprint 1 e é COMPARTILHADO. O B49 pede
    uma prop de breakpoint no `TableCell` (hoje só existe `mobile="hidden"`,
    que corta em 640px). Mudança ali afeta admin E web — trate como mudança
    de design system, com o porquê escrito.
  - `apps/admin/lib/navegacao-em-voo.ts` (sprint 1, extraído no 2) resolve
    estado de URL em voo e tem teste próprio. Se o nav mudar de forma, ele
    PRECISA continuar valendo. Não reescreva; se precisar adaptar, mantenha
    `test/navegacao-em-voo.test.tsx` verde.
  - `packages/ui/src/use-restore-focus.ts` acabou de mudar (B75): a captura
    do gatilho virou componente `null` renderizado como PRIMEIRO FILHO do
    conteúdo do diálogo, porque o `onOpenAutoFocus` do Radix nunca dispara
    quando há `autoFocus`. NÃO desfaça isso, e qualquer diálogo novo herda
    o mesmo mecanismo.
  - O desenho precisa comportar a aba Financeiro (DESIGN-ADMIN.md §A7) sem
    reforma: ela vem depois e traz tabela de lançamentos + dois relatórios.

FASE 4 — acessibilidade (modo AUDITAR primeiro, depois construir).
  Varra na ordem que a skill manda: semântica → teclado/foco → formulários →
  imagens → contraste (script) → ARIA suspeito.
  Entra aqui, com medição já feita:
  - B52: o sino do apps/web entrega corpo a 12px, fora da escala do DS. A
    entrada diz que metade da correção é PIOR que nenhuma — mexer só no
    aviso o deixa divergente da notificação irmã no mesmo menu. Passada
    única nos dois.
  - B66: `--input-border` #5ba180 sobre `--bg` #f7faf5 = 2,91:1 no tema
    claro, reprova a 1.4.11 (piso 3:1). Os outros três cruzamentos passam
    RASPANDO (3,06 / 3,42 / 3,05) — a margem do token é 0,06. Recalibre o
    token, não a tela.
  - B53: pílula `neutral` (badge.tsx:15, bg-surface-2) contra `--table-zebra`
    dá 1,03:1. Não é falha WCAG (o texto carrega a informação), é ritmo
    visual quebrado — metade das linhas mostra pílula, metade parece texto
    solto.
  O SCRIPT DE CONTRASTE **NÃO EXISTE NESTE REPO**. Está no dev-pack:
    C:\Users\fabio\dev\dev-pack\skills\conserta-design-ruim\scripts\contrast_check.py
  Três coisas sobre ele que nem a skill documenta:
  - `--fix` aceita um QUARTO argumento com a razão alvo:
      python contrast_check.py --fix "#5ba180" "#f7faf5" 3.0
    Sem ele o padrão é 4.5, que é o piso de TEXTO — errado para borda de
    componente, cujo piso é 3.0.
  - `--css` só entende `#hex`. Se algum token estiver em `oklch()`/`hsl()`,
    ele reporta ZERO cores e parece aprovação. O theme.css usa hex hoje
    (o B66 cita os valores), mas CONFIRA antes de confiar no resultado.
  - `--fix` desloca os três canais RGB pelo mesmo passo, então NÃO preserva
    matiz. A cor que ele devolve é ponto de partida, não resposta final —
    ajuste à mão para não desbotar a marca.
  Recomende no relatório a validação que análise estática não pega: axe
  DevTools, um percurso real de teclado, e leitor de tela nos fluxos
  críticos.

FASE 5 — conserta-design-ruim. RELATÓRIO PRIMEIRO, SEMPRE.
  Esta skill tem portão duro: "aplique as correções no código — nunca antes
  da aprovação". Não é sugestão.
  Ordem obrigatória dela: MOBILE (~375px) ANTES do desktop. Auditoria sem
  mobile é auditoria pela metade, e ela manda dizer isso no relatório.
  Contraste já foi medido na Fase 4 — NÃO remedir. Cite o resultado de lá.
  Formato do relatório: 🔴 bloqueia entrega · 🟡 antes do cliente ver · 🔵
  recomendação. Cada item: localização exata → valor MEDIDO → valor
  esperado → correção proposta. "Melhorar o mobile" não é achado.

FASE 6 — fechamento
  - Autoauditoria do Passo 7 do design-dashboards (10 itens).
  - Gates: design-dashboards + conserta-design-ruim + acessibilidade →
    `design-review`; `testar-sistema:features` → `qa-tester`.
  - Relatório de cada gate em docs/gates/5-<gate>.md (a convenção criada na
    CORREÇÃO 3 pós-sprint 4; sem artefato o evaluator avalia relato).
  - `evaluator`, depois `boas-praticas-git-codigo`: branch
    feat/admin-s5-redesign, base dev.

NÃO ENTRA NESTE SPRINT:
  - B59 (índice que não serve — gatilho de volume, não de design)
  - B77 (guarda de lastAdmin por pessoa — é backend)
  - RBAC (DIV1), filtros de /clientes (DIV8), reconciliação automática (DIV5)
  - A aba Financeiro (A7) — o desenho a COMPORTA, não a constrói.

⚠️ O `pnpm` está quebrado nesta máquina (`Permission denied` no binário —
Device Guard ou antivírus). Se cair nisso, rode os vitest pelos bins locais
de cada pacote, como a sessão anterior fez, e diga no relatório que os
números são por pacote e não por turbo.

Gate vermelho → `corrigir-bugs` e o sprint volta a in_progress.
```

---

## A fila de dívida que este sprint fecha

| bug | o que é | como o sprint fecha |
|---|---|---|
| B49 | 7 colunas, 927px intrínsecos, 243px de rolagem num notebook de 1024 | prop de breakpoint no `TableCell` + decisão de quais colunas caem |
| B56 | modo card empilha as 6 colunas: ~11 linhas por registro em 320px | cards de verdade (2-3 campos + detalhe), não transposição mecânica |
| B50 | com 4 itens, "Avisos" nasce 78px fora da tela em 375px | drawer — o teto some |
| B57 | a sidebar vira tira rolável em vez de padrão de app | drawer. **Não faça a máscara de gradiente do B50** |
| B52 | sino do web entrega corpo a 12px, fora da escala | passada única nos dois itens do menu |
| B53 | pílula `neutral` a 1,03:1 contra a zebra | recalibrar a variante |
| B66 | `--input-border` a 2,91:1 sobre `--bg` no claro | recalibrar o token, não a tela |

## O que eu vigiaria neste sprint

**A Fase 2 é o sprint inteiro.** Se você aprovar um blueprint fraco, as fases 3
a 5 executam bem uma decisão ruim. Vale gastar tempo ali e pouco depois.

**As três skills se sobrepõem em contraste, foco visível e reduced motion.** Se
cada uma remedir, o sprint gasta o dobro e produz relatórios que discordam por
arredondamento. O prompt manda medir uma vez, na Fase 4, e citar depois.

**A margem do tema é de 0,06.** Três dos quatro cruzamentos do B66 passam
raspando. Qualquer recalibração de token precisa reconferir os quatro, não só o
que reprovou — senão consertar um quebra outro, e ninguém vai perceber porque
todos passam "quase".
