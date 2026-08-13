# Sprint 5 · `design-dashboards`

| | |
|---|---|
| **Data** | 2026-08-10 |
| **Dono do gate** | quem rodou o sprint 5 (Claude Code) |
| **Veredito** | 🟡 passou com **2 itens não verificáveis nesta sessão** (7 e 8 da autoauditoria) |
| **Escopo** | O redesenho do painel inteiro — Passos 1 a 7 |

## Por que este gate roda AQUI e só aqui

Regra 6 do `AGENTS.md`: a skill roda **uma vez por redesenho de painel, não por
sprint**. Ela desenha o CONJUNTO das telas, e sprint que acrescenta seção a um
painel já desenhado herda o blueprint em vez de refazê-lo. Os sprints 1–4 não
foram dispensados da regra — ela nunca pediu uma passada por sprint.

## Passos 1 e 2 — contexto e blueprint

O blueprint das 7 telas está em **`docs/BLUEPRINT-ADMIN-S5.md`**, entregue e
aprovado pelo dono antes de qualquer linha de código, que é o portão principal da
skill. Três decisões foram tomadas no Passo 1 e não reabertas: cards em vez de
tabela no celular, drawer em vez de tab bar, e o alvo de toque (24px é piso de
ponteiro; 44/48px é piso de toque e não cede à densidade).

A §9-bis do blueprint registra os **6 desvios** entre o que foi desenhado e o que
foi implementado — o blueprint vence, e onde não venceu está escrito por quê.

## Passo 7 — autoauditoria (10 itens)

| # | Item | Veredito |
|---|---|---|
| 1 | Toda região do blueprint implementada, nada "TODO" silencioso | 🟡 **9 de 10.** O badge de contagem em "Suporte" foi projetado e **não** implementado — buscar o número no shell gravaria uma linha `support.queue_listed` a cada navegação (invariante 8, fail-closed). Registrado, não silenciado |
| 2 | 4 situações por bloco; vazio de filtro ≠ vazio sem dados | 🟢 As 4 listagens já distinguiam os dois vazios, com textos e ações diferentes; o sprint preservou. O erro do Início continua sendo da PÁGINA e não por widget, de propósito: os 5 números vêm de UMA leitura auditada, e fatiá-la daria 5 linhas de `dashboard.viewed` por visita |
| 3 | Zero cor/espaçamento fora dos tokens; dark mode íntegro incluindo scrollbar | 🟢 no código: zero hexadecimal no `apps/admin` (a única ocorrência está num comentário), e **a scrollbar do painel passou a existir** — era o buraco: só o `apps/web` a customizava. 🟡 a conferência visual do dark mode tela por tela não foi feita (exige sessão) |
| 4 | Cards: ícone, delta com sinal e seta (não só cor), CTA ≤ 2 palavras, nenhum parágrafo dentro | 🟢 **corrigido durante esta autoauditoria**: os cards "Ganhos" e "Assinaturas ativas" tinham duas frases explicando a ausência de comparação. Viraram uma linha ("Sem comparação: é o MRR de agora."), com o porquê no rodapé da seção, onde as outras aproximações já moram |
| 5 | Todo gráfico com título-pergunta VISÍVEL | 🟢 "Quais planos sustentam a base?" e "A base está crescendo?" — já eram perguntas e continuam |
| 6 | Tabelas: busca + filtro + paginação + ordenação, na URL, e ordenação sobre o dataset inteiro | 🟢 nas quatro listagens. A de cupons ordena sobre a PÁGINA (cursor do Stripe) e **a tela diz isso** na `NotaDeRecorte` — é a exceção declarada, não silenciosa |
| 7 | Mobile ~375px real (não só "não quebrou") | 🔴 **NÃO VERIFICADO.** As 7 telas exigem sessão com 2FA TOTP e não há uma disponível. O que dá para afirmar é a redução de células por card (8→5 em `/avisos`, 6→4 em `/suporte`, 5→4 em `/clientes`) e o corte de coluna abaixo de `xl`. Geometria real é conferência humana |
| 8 | Interativo funciona: filtros filtram, paginação pagina, modal abre | 🟡 **provado por teste, não por uso**: 942 testes verdes cobrem lógica de URL, ações e foco de diálogo, e o `next build` compila as 7 rotas. Percurso autenticado ponta a ponta não foi feito |
| 9 | `:focus-visible` em tudo; nenhum `outline: none` sem substituto; sticky com `scroll-padding-top` | 🟢 anel de foco em todo interativo novo. `scroll-padding-top` **não se aplica**: o header do mobile deixou de ser candidato a sticky, e não há cabeçalho fixo no painel |
| 10 | Rodar `conserta-design-ruim` e `acessibilidade` como passada final | 🟢 `docs/gates/5-acessibilidade.md` e `docs/gates/5-conserta-design-ruim.md` |

## O que a skill entregou de estrutural

| Peça | Onde | O que resolve |
|---|---|---|
| Prop `from` no `TableCell`/`TableHead` | `packages/ui/src/table.tsx` | B49 e B56 com um conceito só — a tabela passou a saber qual coluna importa. Aditiva: default idêntico ao anterior, `apps/web` intocado |
| `Sheet` (drawer) | `packages/ui/src/sheet.tsx` | B50 e B57 — some o teto de itens da navegação mobile. Herda o mecanismo do B75 por construção |
| `PageHeader` | `apps/admin/.../_components/page-header.tsx` | Contagem visível em toda listagem, uma ação primária por tela e breadcrumb no lugar do "Voltar" duplicado em 4 arquivos |
| `KpiCard` + `KpiGrid` | `apps/admin/.../_components/kpi-card.tsx` | Delta em três canais (seta + sinal + cor) com direção rotulada, e a ausência de comparação dita em vez de inventada |
| 4 abas com `?tab=` | `clientes/[tenantId]/_components/client-tabs.tsx` | O "necessário scrollar para baixo" da crítica do dono, e a tela linkável por seção |

## Pendências que este gate deixa para o `evaluator`

1. **Evidência antes/depois em 375px e desktop** (acceptance criterion) — não
   produzida. Exige humano logado.
2. **Dark mode conferido tela por tela** (acceptance criterion) — idem.
3. **A largura intrínseca da tabela depois do corte** — a estimativa é ~660px
   contra ~686px úteis em 1024px, mas é aritmética, não medição no DOM.

Nenhuma das três é opinião: as três são critérios escritos que **não podem ser
dados como cumpridos** com o que esta sessão conseguiu exercer.
