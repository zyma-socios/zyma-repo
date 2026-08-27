# Bugs abertos — gerado de `docs/BUGS.md`

370 linhas no total · **39 abertas (com você)** · **2 bloqueadas (esperando terceiro)** · 329 fechadas.

Snapshot manual — não acompanha o BUGS.md ao vivo. Regenere com `python bugs_abertos.py docs/BUGS.md -o docs/BUGS-ABERTOS.md` depois de qualquer rodada de gate ou triagem.


## 🟡 (8)

| ID | Data | Tipo | Módulo | SPEC/US | Status |
|----|------|------|--------|---------|--------|
| B426 | 2026-08-26 | 🐛 | perfil · PDF · rota pública de verificação | SPEC-ICP-CERTILLION sprint 3 (achado do gate `conserta-design-ruim`, 2ª rodada) | **aberto** — decisão do dono sobre a convenção |
| B425 | 2026-08-25 | 🐛 | CI/gate · os testes de banco de `packages/db` **não rodam no CI** — e o sprint 2 da `SPEC-ICP-CERTILLION` acabou de pôr a trava do seu pior bug lá dentro | achado no reteste do gate `testar-sistema:features` do sprint 2 (achado C2), ao conferir onde a trava do 🔴 B1 vivia | **aberto** — ⚠️ o gate aceitou não bloquear o sprint POR CAUSA deste registro: sem o ID, o buraco desaparecia junto com a sessão |
| B424 | 2026-08-24 | 🐛 | convenção/gate · a tag `@spec:AC-x.y.z` **não tem namespace de SPEC**, e duas SPECs já colidem | achado no gate `testar-sistema` do sprint 1 da `SPEC-ICP-CERTILLION`, ao cruzar criteria contra tags de teste | **aberto** — ⚠️ a mitigação reduz o dano mas **não fecha**: ela depende de quem roda o gate ler o `meta.convencao_de_tag` antes de confiar no número |
| B418 | 2026-08-23 | 🧪 | monorepo · **`pnpm turbo run test` reprova na árvore LIMPA** | infraestrutura de teste (nenhuma SPEC) | **aberto** — fora do escopo do sprint 7 e **não introduzido por ele**. ☠️ **A descrição foi CORRIGIDA em 23/08**: eu tinha registrado como 'reprova sob `turbo`', e o mecanismo é mais amplo. O caso falha por **TIMEOUT** do `await import("@repo/core/adapters")` — medido em **5.017 · 6.674 · 9.382 · 5.112 ms** contra o teto padrão de 5.000ms do vitest, e **também fora do turbo**, bastando a máquina estar carregada. ⚠️ Isso muda o conserto: não é (só) serializar o turbo — é que uma importação dinâmica de pacote vizinho custa segundos quando há contenção, e o caso não tem teto próprio. ⛔ E muda o diagnóstico de quem vier depois: um vermelho ali **não é regressão do `HANDLED_EVENTS`**, é tempo. Registrado em `docs/gates/assistente-ia-7-testar-sistema-features.md` |
| B413 | 2026-08-22 | 🧪 | canárias · a clínica semeada **não tem nenhum profissional cadastrado**, e por isso a D140 não é exercida por canária nenhuma | SPEC-ASSISTENTE-IA sprint 4 · `AC-4.4.4` e a canária `borda-3` | **não corrigir (22/08/2026), decisão do dono — D141.** Provar o conserto exigiria a rodada paga que ele acabou de descartar (*"não vai ter mais rodada de canárias"*), e o que a canária mediria a mais não muda o produto. ⚠️ **A D140 NÃO fica sem prova**: `apps/web/lib/assistant/data.test.ts:480` (`@spec:AC-4.4.4`) asserta que a agenda devolve o PRIMEIRO NOME e não só o id. O que fica sem prova é a canária `borda-3` medir o que o comentário dela diz medir. ⚠️ **GATILHO**: se alguém voltar a rodar as canárias por qualquer motivo, semeie um `member`/`user` ANTES |
| B408 | 2026-08-22 | 🔒 | dependências · 6 pacotes com advisory `high` no grafo de **produção** | Nenhuma SPEC — é do repositório inteiro | **ABERTO — AGENDADO pelo dono em 22/08/2026 para a preparação de PRODUÇÃO**, depois que todas as SPECs fecharem. Não é adiamento por esquecimento: mexer em dependência de importação (`xlsx`) e de imagem (`sharp`) no meio de sprints de feature troca um risco conhecido por um desconhecido, e nenhuma delas tem exploração demonstrada contra este código. ⚠️ **A que entra primeiro na fila é o `xlsx`**: é a única que recebe arquivo enviado pelo usuário por desenho. Achado pelo gate `verificar-seguranca:full` de 22/08/2026 |
| B407 | 2026-08-22 | 🧪 | testes · a suíte do `apps/web` com `RUN_DB_TESTS=1` reprova um caso **diferente a cada rodada** | Nenhuma SPEC — é do harness | **ABERTO** — achado pelo gate `testar-sistema:features` de 22/08/2026 |
| B403 | 2026-08-22 | 🐛 | assistente · franquia debitada e **nada entregue**, sem estorno | SPEC-ASSISTENTE-IA sprint 4 (4.2) | **NÃO SERÁ CORRIGIDO — decisão do dono em 22/08/2026 (D135).** A chamada ao provedor **foi paga pela Zyma** de qualquer jeito: o gasto acontece na chamada, não na entrega, e estornar transferiria para a Zyma o custo de uma instabilidade que ela já pagou. ⛔ **E ainda assim a ordem NÃO se inverte** — debitar depois da entrega abriria a porta a consumir o provedor de graça derrubando a conexão, e aí o prejuízo é ilimitado em vez de uma mensagem. ⚠️ Fica registrado como decisão, não como esquecimento: **se o volume de falha do provedor subir, a conta muda e isto merece ser reaberto.** Achado pelo gate `testar-sistema:falhas` de 22/08/2026, detalhe em `docs/gates/assistente-ia-4-testar-sistema-falhas.md` |

## 🔵 (31)

| ID | Data | Tipo | Módulo | SPEC/US | Status |
|----|------|------|--------|---------|--------|
| B431 | 2026-08-26 | 🔒 | `/verificar/[protocolo]` | SPEC-ICP-CERTILLION sprint 3 (achado S2 do gate `verificar-seguranca:full`) | **aberto** |
| B429 | 2026-08-26 | 🐛 | `(public)/error.tsx` | SPEC-ICP-CERTILLION sprint 3 (achado A3 do gate `acessibilidade`, reproduzido nas 2 rodadas) | **aberto** — dono: `frontend-developer` |
| B428 | 2026-08-26 | 🐛 | `packages/ui/src/alert.tsx` · rota pública de verificação | SPEC-ICP-CERTILLION sprint 3 (achado R1 do gate `conserta-design-ruim`, 2ª rodada) | **aberto** |
| B427 | 2026-08-26 | 🐛 | rotas públicas (`(public)`) | SPEC-ICP-CERTILLION sprint 3 (achado A1 do gate `acessibilidade`, confirmado como PARCIAL pelo `conserta-design-ruim`) | **aberto** — dono: `frontend-developer` |
| B420 | 2026-08-23 | 🧪 | **NÃO PROCEDE** — o contraste do breadcrumb estava certo; quem errou foi a MEDIÇÃO | acessibilidade · nenhum critério do sprint 7 | **não procede (23/08/2026)** — verificado por medição nas DUAS condições. O `docs/gates/assistente-ia-7-acessibilidade.md`, que afirmava o contrário, foi corrigido |
| B416 | 2026-08-22 | 🧪 | assistente · testes · o aviso **`guardada: false`** (B404) não tem trava nenhuma | SPEC-ASSISTENTE-IA sprint 4 (4.2) · `AC-4.2.6` (vizinho) | **aberto** — deixado FORA do sprint 6 de propósito: é gap do sprint 4/5, e consertá-lo aqui alargaria o diff que o `evaluator` revisa. Registrado no gate `assistente-ia-6-testar-sistema-features.md` |
| B392 | 2026-08-20 | 🐛 | core/medição de custo · a linha de `AiCallUsage` grava o modelo que PEDIMOS, não o que o provedor diz ter rodado | SPEC-ASSISTENTE-IA **D110** (custo carimbado por chamada) e **D111** (`AiModelPrice` tem `@@unique([provider, model, effectiveFrom])` — o nome do modelo É a chave de preço) | **aberto** |
| B372 | 2026-08-17 | teste | core/fuso · `zonedNextMonthStart` nasceu NESTE sprint e não tem guarda de comportamento | SPEC-PRE-PENTEST sprint 3 · achado do `evaluator` · `packages/core/src/time/sao-paulo.ts:211` · **D77** e **D80** | **aberto** |
| B370 | 2026-08-17 | documentação | web/franquia · o docblock de `aiQuotaWarning` defende como load-bearing uma cláusula que é redundante em runtime | SPEC-PRE-PENTEST sprint 3 (critério 4) · achado do `evaluator` · `apps/web/lib/ai-quota-notice.ts` | **aberto** |
| B369 | 2026-08-17 | teste | web/worker do scribe · a semântica real do Postgres para o SQL do lease não está coberta | SPEC-PRE-PENTEST sprint 3 (F3, o conserto da **B357**) · `apps/web/lib/scribe-lease.ts` · irmão do **B367** | **aberto — lacuna NOMEADA em vez de coberta, por decisão do dono.** Fica escrita para que quem mexer no SQL do lease saiba que os 10 casos verdes **não** cobrem o que ele está mexendo |
| B368 | 2026-08-17 | dívida | contracts/auditoria · `AuditActionSchema` é lista de REFERÊNCIA, não fiscal do caminho de escrita | SPEC-PRE-PENTEST sprint 3 · `packages/contracts/src/audit.ts` · invariante 8 do `AGENTS.md` (auditoria fail-closed) | **aberto, com a consequência ACEITA e escrita** (decisão do dono, 17/08 — **opção (a)**: corrigir o docblock e **não** construir a trava): um typo em nome de ação entra na trilha sem ninguém reclamar, e o registro fica **não-consultável** naquela ação. Nada quebra em runtime. Manter a lista atualizada é **convenção, não mecanismo**, e isso passou a estar escrito no próprio arquivo, junto com os números medidos (113 escritas cruas × 4 validadas) |
| B367 | 2026-08-17 | teste | web/franquia · a janela ESTREITA da reentrega não é exercida por ninguém | SPEC-PRE-PENTEST sprint 3 (critério 5) · gate `3-testar-sistema-falhas.md` §6 · `packages/contracts/src/billing.ts` | **aberto** |
| B362 | 2026-08-17 | dívida | a11y/DS · link "faça upgrade do plano" em `apps/web/components/scribe/session-client.tsx:529` | SPEC-PRE-PENTEST sprint 3 · gate `3-acessibilidade.md` §4.1 | **aberto** |
| B361 | 2026-08-17 | dívida | design system · bordas translúcidas (`warning/40`, `danger/40`, `primary/40`) e `--surface-warning` no tema claro | SPEC-PRE-PENTEST sprint 3 · gate `3-conserta-design-ruim.md` §5.3 e §5.4 | **aberto** |
| B360 | 2026-08-17 | dívida | design system · `text-[0.625rem]` na pill "Recomendado" de `apps/web/components/scribe/session-client.tsx:601` | SPEC-PRE-PENTEST sprint 3 · gate `3-conserta-design-ruim.md` §5.1 | **aberto** |
| B359 | 2026-08-17 | dívida | a11y · ícone decorativo filho direto de `<Alert>` sem `aria-hidden` | SPEC-PRE-PENTEST sprint 3 · gate `3-acessibilidade.md` §2.1 · DS §4.1 regra 2 | **aberto** |
| B358 | 2026-08-17 | dívida | design system · `leading-none` no `AlertTitle` de `packages/ui/src/alert.tsx:125` | SPEC-PRE-PENTEST sprint 3 · gate `3-conserta-design-ruim.md` §3.5 e §6.3 | **aberto** |
| B356 | 2026-08-17 | dívida | admin · `date-fns-tz` no `package.json` sem nenhum importador | SPEC-PRE-PENTEST sprint 2 (achado N7 do `evaluator`) | **aberto** — dono: `frontend-developer` |
| B354 | 2026-08-17 | teste | admin/testes · `playbook.test.ts` falha por TEMPO sob carga | SPEC-PRE-PENTEST sprint 2 (observado no gate `testar-sistema:features`) | **aberto** — dono: `qa-tester` |
| B353 | 2026-08-17 | dívida | contracts+core · DUAS implementações de conversão de fuso | SPEC-PRE-PENTEST sprint 2 (critério 9) · D77 | **aberto — mas MEDIDO, e a resposta muda a pergunta (17/08)**. O dono perguntou o que importava: *"são arquivos diferentes mas resultam no mesmo horário? Se sim, n tem problema."* ⚠️ **Comparei as duas implementações instante a instante, e o número que eu publiquei primeiro estava ERRADO** (dizia "todos os dias de 6 anos, 2 divergências"; o `evaluator` derrubou na 2ª rodada). O correto: a varredura passa por **todos os dias de 6 anos**, nas duas direções, e a lista de divergências é **FECHADA em DUAS**. A trava vive em `packages/core/src/time/equivalencia-com-contracts.test.ts` (8 casos), e ela varre TODOS os dias — a primeira versão amostrava, e foi por isso que só achou uma — ela mora no `core` porque `core → contracts` é permitido e a inversa seria ciclo. Varre 6 anos (com e sem horário de verão), nas duas direções (instante→parede e parede→instante) e nos 72 começos de mês. ☠️ **As DUAS divergências são meia-noites que NÃO EXISTIRAM — 15/10/2017 e 04/11/2018, os dias em que o horário de verão começou.** A segunda era inalcançável na primeira versão do teste: a grade de dias nunca a visitava, e o laço pulava em silêncio a classe do desacordo. `fromZonedWallClock` (o módulo à mão) devolve `null`, com round-trip de validação; `inicioDoDiaNoFusoDoNegocio` (o meu, com `date-fns-tz`) devolve `02:00Z`, escolhendo um instante para uma hora que não houve. ⚠️ **O código ESCRITO À MÃO é o mais cuidadoso dos dois — a fraqueza é da implementação NOVA.** Consequência hoje: nenhuma (sem horário de verão desde 2019, e nenhuma superfície grava data anterior). Consequência se o horário de verão voltar: o lado do DINHEIRO aceita em silêncio uma meia-noite inexistente. É argumento A FAVOR de unificar, não contra. **DECIDIDO em 17/08**: o dono optou por **reescrever o critério 9** em vez de abrir sprint agora — ele passou a dizer *"o fuso do DINHEIRO tem fonte única"*, com o módulo da clínica fora do escopo e a equivalência travada por teste. ⚠️ **O bug CONTINUA ABERTO**, e de propósito: a reescrita reconhece que a migração é sprint próprio, não que ela deixou de valer. Se o horário de verão voltar, a divergência de 15/10/2017 deixa de ser teórica — o lado do dinheiro passa a aceitar em silêncio uma meia-noite que não existe. **Dono: `backend-developer`, quando houver janela** |
| B331 | 2026-08-15 | — | design system · `--border` sobre `--surface` (agrupamento visual) | SPEC-ADMIN-OPERACAO sprint 14 (gate `conserta-design-ruim`) · vale para **todo** card e todo `divide-border` do painel | **aberto** |
| B328 | 2026-08-14 | — | processo · worktree vencido na árvore | higiene de busca de código — **não é achado de design** | **aberto** — dono: orquestração |
| B326 | 2026-08-14 | — | processo · árvore compartilhada entre gates | `observacao_de_processo` do sprint 10, **quarta ocorrência** | **aberto** |
| B278 | 2026-08-14 | — | admin/financeiro + custos · dois acabamentos | medição do gate | **(a) corrigido, (b) aberto** — (a) `whitespace-nowrap` nos dois rótulos do `sm`, fechando a janela de 5px (viewport 640–644, só em janeiro, quando "dezembro de 2025" + "fevereiro de 2026" dão 592,1 contra 592,0). Custo declarado: o rótulo pode encostar no mês central nessa faixa — encostar é melhor que quebrar. (b) o `<input type="month">` sem suporte em Safari iOS e Firefox continua **aberto**, e virou pendência de go-live |
| B212 | 2026-08-14 | — | processo dos gates · isolamento de árvore | AGENTS.md regra 2 (gate sem relatório confiável bloqueia o fechamento) | **aberto** — decisão de processo, não de código |
| B127 | 2026-08-13 | — | admin/testes · layout sem malha | SPEC-ADMIN-OPERACAO sprint 5 (5.1) e sprint 10 (10.2) | **aberto** — dono: `qa-tester`/`infra-developer` |
| B118 | 2026-08-13 | — | web/webhook · transação | SPEC-ADMIN-OPERACAO sprint 10 (10.1) | **aberto** — dono: `backend-developer` |
| B115 | 2026-08-13 | — | admin/reativação · trilha | SPEC-ADMIN-OPERACAO sprint 8 (8.3) · D61 | **aberto** — dono: `fullstack-developer` |
| B114 | 2026-08-13 | — | admin/suspensão · Stripe | SPEC-ADMIN-OPERACAO sprint 8 (8.3) · D61 | **aberto** — dono: `fullstack-developer` |
| B97 | 2026-08-13 | — | admin/headers · CSP | SPEC-ADMIN-OPERACAO sprint 5 | **parcialmente corrigido — vira pendência de go-live** — o comentário parou de mentir: ele prometia CSP "no sprint 5, junto do redesenho, com o coletor", o sprint 5 está mergeado e não há `Content-Security-Policy`, nem `Report-Only`, nem `/api/csp-report` no painel. Prazo vencido escrito como promessa é pior que ausência declarada. ⚠️ A CSP continua AUSENTE e sem data prometida no código — a data mora no documento de go-live, que é onde alguém a cobra |
| B59 | 2026-08-07 | — | admin/busca · índice que não serve | SPEC-ADMIN-OPERACAO sprint 7 (7.1) | **aberto** — gatilho: a lista passar de alguns milhares de clínicas, ou a busca aparecer em medição de lentidão |

## ⏸️ Bloqueados — a bola não é sua (2)

Código pronto ou diagnóstico fechado, esperando alguém de fora (aprovação, credencial, resposta). Não conta como dívida de código — cobre o dono da vez.

| ID | Data | Tipo | Módulo | SPEC/US | Status |
|----|------|------|--------|---------|--------|
| B80 | 2026-08-10 | ⏸️ | admin/Stripe · credencial | SPEC-ADMIN-OPERACAO sprint 8 (8.3) · D8 · D61 | bloqueado (dono — `Subscriptions: write` na restricted key de produção, depois do CNPJ) |
| B25 | 2026-07-29 | ⏸️ | notificações | pedido de feature → decisão do dono | bloqueado (dono — aprovar templates na Meta + setar envs; runbook em `docs/RUNBOOK-lembretes-whatsapp.md`) |

## ⚠️ Linhas com colunas DESALINHADAS (B400)

Um `|` literal dentro de uma célula sem o escape `\\|` parte a linha em células a mais. Quando o pipe solto cai DENTRO do Status, a última célula vira um PEDAÇO do status e a classificação abaixo é sorte — foi assim que duas linhas FECHADAS apareceram como abertas.

⚠️ O conserto é na FONTE (`docs/BUGS.md`), escrevendo `\\|`. Este aviso não conserta nada — ele só impede que o erro seja silencioso:

- **B403** — 11 células (esperado 9) · lido como **aberto**
- **B417** — 11 células (esperado 9) · lido como **fechado**


## ⚠️ Status fora do vocabulário

O combinado é `aberto` · `investigando` · `corrigido` · `verificado` · `bloqueado` (template-bugs.md). Estes não batem; cada um está contado no balde indicado — confira se é onde ele deveria estar:

- `fechado` — 69 linha(s), contadas como **fechado**
- `não` — 3 linha(s), contadas como **aberto**
- `resolvido` — 2 linha(s), contadas como **fechado**
- `parcialmente` — 1 linha(s), contadas como **aberto**
- `(a)` — 1 linha(s), contadas como **aberto**

