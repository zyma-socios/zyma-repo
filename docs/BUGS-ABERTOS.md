# Bugs abertos — gerado de `C:/Users/fabio/dev/medicine/docs/BUGS.md`

261 linhas no total · **86 abertas** · 175 fechadas (corrigido/fechado/verificado/resolvido).

Snapshot manual — não acompanha o BUGS.md ao vivo. Regenere com `python bugs_abertos.py docs/BUGS.md -o docs/BUGS-ABERTOS.md` depois de qualquer rodada de gate ou triagem.

> ⚠️ **`bugs_abertos.py` NÃO está versionado neste repositório** — conferido em
> 17/08/2026 (`find` na árvore inteira, fora `node_modules`). A instrução acima
> só funciona para quem tem o script na máquina. Enquanto ele não entrar,
> **quem fecha um bug edita este arquivo à mão**: a linha sai da seção da
> severidade, o contador da seção cai e os três números do topo acompanham.
> Atualizado assim em 17/08/2026, com o fechamento de B64 e B65 (sprint 1 da
> `SPEC-PRE-PENTEST`).


## 🔴 (1)

| ID | Data | Módulo | SPEC/US | Status |
|----|------|--------|---------|--------|
| B100 | 2026-08-13 | admin/histórico · estado vazio | SPEC-ADMIN-OPERACAO sprint 10 (10.3) | **reaberto e AGORA corrigido (13/08)** — ⚠️ ESTE BUG FOI DADO COMO FECHADO SEM TER SIDO. Ele entrou na contagem dos "treze achados fechados" da rodada de correção, virou linha de commit e resumo — e o `return` antecipado do estado vazio nunca foi tocado. Causa: o script que aplicaria a mudança juntava o conserto a outras edições, falhou numa asserção ANTES de escrever o arquivo, e o reexecutado continha só as outras partes. Ninguém reconferiu. É a família do B70 — marcar "aplicada" sem aplicar —, e desta vez a afirmação falsa durou dias, dentro de um documento que existe para ser confiável. Derrubada por um EVALUATOR que reproduziu por render, não pelo texto do commit. ⚠️ E passou porque `timeline.tsx` não tinha NENHUM teste de render: não havia o que ficar vermelho. O conserto real: `VoltarAoTopo` no ramo vazio, mais `apps/admin/test/timeline-vazio.test.tsx` (5 testes), validado por MUTAÇÃO — removido o conserto, o teste devolve `expected 0 to be greater than 0`, que é o beco cego literal |

## 🟡 (37)

| ID | Data | Módulo | SPEC/US | Status |
|----|------|--------|---------|--------|
| B330 | 2026-08-14 | admin/financeiro · cabeçalho da página | SPEC-ADMIN-OPERACAO sprint 9 (9.5) · **B200**, fechado por folga · `packages/ui` `PageHeader` | **aberto** |
| B329 | 2026-08-14 | admin/financeiro · solda das três ações · processo | SPEC-ADMIN-OPERACAO sprint 9 (9.2, 9.3, 9.5) · **B190** · régua escrita no **B303** | **aberto — NÃO bloqueia o `done` do sprint 9 (decisão registrada acima)** |
| B327 | 2026-08-14 | admin+web/`packages/ui` · alvo de toque dos gatilhos de aba | piso de 44px do projeto (**B153**, `admin-nav.tsx`) — *passa* na SC 2.5.8 (24px) da norma externa | **aberto** — dono designado: `design-mobile` / `packages/ui` |
| B315 | 2026-08-14 | admin/custos · editor de faixas, 1ª faixa | classe do **B262/B204** (`disabled` como estado visual), aqui PERMANENTE · WCAG 1.4.3 *isenta*, e é esse o ponto | **aberto — `design-mobile`/`packages/ui`, junto do B204/B262** |
| B314 | 2026-08-14 | admin/custos · os dois alertas da D70 | **herda o B275** e o agrava · WCAG **SC 1.4.11** na correção proposta | **aberto — `design`/`packages/ui`, junto do B275** |
| B313 | 2026-08-14 | admin/custos · selos do histórico (D70) | `packages/ui/src/badge.tsx:8-9` (o mapa de papéis do DS) · `docs/design-system-app.md` | **aberto — `design`/`packages/ui`** |
| B312 | 2026-08-14 | admin/custos · editor de faixas (mobile) | WCAG 2.1 AA **SC 1.3.2** e **SC 2.4.3** · efeito colateral do conserto do **B269** (`8f29521`) | **aberto — `design-mobile`** |
| B311 | 2026-08-14 | admin/custos · diálogo, campo de mês | **D70** · continuação do **B302** (que calou o bloco em vez de nomear o estado) · depende do **B278(b)** | **aberto — `frontend-developer`** |
| B310 | 2026-08-14 | admin/custos · alerta da D70 no diálogo | **D70** ("a tela é obrigada a dizer QUAIS meses mudam") · exatidão do bloco que É a garantia | **aberto — produto (copy) + `frontend-developer`** |
| B306 | 2026-08-14 | processo · `docs/specs/SPEC-ADMIN-OPERACAO.json` sprint 13 | **regra 3 do AGENTS.md** ("trabalhe pela SPEC… com seus acceptance criteria") · `gap_de_spec_registrado` do sprint 12 | **aberto** |
| B305 | 2026-08-14 | admin/financeiro · caminho de escrita do sprint 13 nunca exercido | SPEC-ADMIN-OPERACAO sprint 13 · `conferencia_do_dono` | **aberto** |
| B294 | 2026-08-14 | admin/actions/costs · mensagem de conflito | **regra do B124** (texto/nome que descreve o mundo errado) · **D70** | corrigi/` e PROÍBE `/mês seguinte/`, senão o conselho vencido volta sem acender nada |
| B275 | 2026-08-14 | admin/custos · aviso da env | classe do **B159**/**B53** (caixa sem forma) · contradiz o docblock do próprio arquivo | **aberto — `design`/`packages/ui`** |
| B274 | 2026-08-14 | admin/custos · histórico | SPEC sprint 12 (o histórico é metade do valor da tela) | **aberto — `frontend-developer` + produto** |
| B272 | 2026-08-14 | admin/custos + financeiro · alvo de toque | piso de 44px do projeto (**B153**) — *passa* na SC 2.5.8 (24px) da norma externa | **(a) e (b) corrigidos** — (b) fechado junto do B269 em `8f29521`: o botão de remover saiu de `size="sm"` (40px) para `size-11` = **44px** no celular (`editor-de-faixas.tsx:235`), e não rouba largura do preço porque a grade nova o pôs em coluna própria. Reconferido no rerun (B318). ⚠️ Fica `sm:size-9` = 36px no desktop, contra o `sm:h-10` = 40px de todos os outros botões do diálogo — divergência de ritmo, não de norma (passa folgado na SC 2.5.8), a alinhar junto do **B312** |
| B270 | 2026-08-14 | admin/custos · diálogo (mobile) | `padroes-ui` (modal que rola) | **aberto — `frontend-developer`** |
| B265 | 2026-08-14 | admin/custos · editor de faixas | SPEC sprint 12 (o "até" derivado é a garantia central) | **aberto — `frontend-developer` + produto** |
| B264 | 2026-08-14 | admin/custos · editor de faixas | WCAG 2.1 AA (SC 4.1.2, contexto) · higiene de React | **aberto — `frontend-developer`** |
| B263 | 2026-08-14 | admin/custos · diálogo | **metade do B165** (fechado no sprint 9 nos dois diálogos irmãos) | **aberto — `frontend-developer`** |
| B262 | 2026-08-14 | admin/custos · editor de faixas | **reintrodução do B166/B204** · `_components/pendente.tsx` (o arquivo que existe para proibir isto) | **aberto — mesmo dono do B204 (`design-mobile`/`packages/ui`)** |
| B213 | 2026-08-14 | processo dos gates · árvore compartilhada | AGENTS.md regra 2 · **B212** (o simétrico, aberto pelo `security-auditor` na mesma noite) | **aberto** — decisão de processo |
| B208 | 2026-08-14 | admin/financeiro · barra de abas em 375px | SPEC-ADMIN-OPERACAO sprint 9 (9.5) · **superfície nova de `f01a208`, nunca revisada** | **aberto** — dono designado: `frontend-developer`; o `Tabs` é compartilhado por 6 consumidores |
| B205 | 2026-08-14 | admin · `KpiGrid` de 3 colunas | sprint 5 (`kpi-card.tsx`) · consequência do conserto do **B150** | **aberto** |
| B204 | 2026-08-14 | admin/financeiro · estado "salvando" dos campos | SPEC-ADMIN-OPERACAO sprint 9 (9.3, 9.5) · **B166 (metade)** | **aberto** |
| B190 | 2026-08-14 | admin/financeiro · solda da 9.2 com a página | SPEC-ADMIN-OPERACAO sprint 9 (9.2) · resíduo do **B141** · irmão do **B181** | **aberto** |
| B123 | 2026-08-13 | admin/histórico · varredura | SPEC-ADMIN-OPERACAO sprint 10 (10.3) | **aberto** — espera aprovação do dono |
| B119 | 2026-08-13 | admin/shell · altura do documento | SPEC-ADMIN-OPERACAO sprint 10 (10.3) | **aberto** — dono: `frontend-developer`. ⚠️ Enquanto estiver aberto, NÃO reintroduzir `max-h` na linha do tempo: o sintoma volta e volta parecendo bug do teto |
| B106 | 2026-08-13 | admin/detalhe · toque | SPEC-ADMIN-OPERACAO sprint 8 (8.4) · AGENTS.md §6 | **aberto — espera aprovação do dono. ⚠️ NÃO VERIFICADO em navegador** |
| B105 | 2026-08-13 | admin/detalhe · proximidade destrutiva | SPEC-ADMIN-OPERACAO sprint 8 (8.4) | **aberto — espera aprovação do dono** |
| B83 | 2026-08-10 | admin/suspensão · reconciliação | SPEC-ADMIN-OPERACAO sprint 8 (8.3) · D61 | **(a) corrigido (11/08) · (b) ABERTO** — (a) o ramo de falha do Stripe grava `tenant.suspension_partial` com `etapa: "stripe"`, o `kind` do erro e `cobrancaPausada: "indeterminado"` — string, e não booleano, porque a informação que diria sim ou não é justamente a que se perdeu. Só nos `kind` em que a dúvida existe (`indisponivel`, `rate_limit`, `desconhecido`); `auth` e `invalid` são recusas ANTES de qualquer efeito e não geram linha. `metadata.etapa` entrou porque a literal da trilha é a mesma nos dois sentidos do meio-caminho (`"banco"` = pausou com certeza e não gravamos). A mensagem na tela deixou de afirmar "nada foi alterado" e passou a mandar conferir o Stripe. (b) segue aberto: é FEATURE (tela nova de reconciliação), não conserto — precisa de decisão de escopo |
| B80 | 2026-08-10 | admin/Stripe · credencial | SPEC-ADMIN-OPERACAO sprint 8 (8.3) · D8 · D61 | **aberto — é configuração, não código** — dono: dono/infra. ⚠️ Mitigação de código aplicada em 11/08: as duas escritas em assinatura passam pelo `comoErroDeEscritaDeAssinatura`, que ao classificar `auth` reescreve a mensagem para NOMEAR a permissão que falta (`subscriptions.write`) e o caminho no dashboard. Não conserta a chave — transforma meia hora investigando rede e id de assinatura numa frase. Coberto por teste que lê a mensagem, não só o `kind` |
| B72 | 2026-08-09 | web/assentos · corrida na conclusão da intenção | Épico 21 · achado pelo `qa-tester` ao escrever a prova de banco do B70 | **aberto** — dono: `backend-developer` |
| B68 | 2026-08-09 | web/financeiro · diálogo reabre com dado velho | Épico de financeiro — achado na **varredura de irmãos do B67**, não é da mesma classe | **aberto** — dono: `frontend-developer` |
| B63 | 2026-08-07 | design system · `Select` aberto quebra `aria-hidden-focus` | SPEC-ADMIN-OPERACAO sprint 1 (componente) · medido no sprint 3 | **aberto** — dono: `frontend-developer` |
| B61 | 2026-08-07 | design system · `Alert` sem variante de aviso | SPEC-ADMIN-OPERACAO sprint 3 (3.3) | **aberto** — dono: `frontend-developer` (ou o sprint 5, que redesenha as 6 telas) |
| B60 | 2026-08-07 | admin/suporte · e-mail de resposta em produção | SPEC-ADMIN-OPERACAO sprint 3 (3.3) · SPEC-WEB-SITE 4.3 | **aberto** — dono: decisão do dono no GRANT (view `support_reply_recipient` × `GRANT SELECT ON "user"`, as duas saídas registradas em `grant-admin-write.sql`); o comportamento já está travado por teste |
| B54 | 2026-08-06 | admin/fuso do editor de avisos | SPEC-ADMIN-OPERACAO sprint 2 | **aberto** — dono: `fullstack-developer` |

## 🔵 (48)

| ID | Data | Módulo | SPEC/US | Status |
|----|------|--------|---------|--------|
| B335 | 2026-08-15 | core/Stripe · retaguarda de finalização em `motivoDaRecusa` | SPEC-ADMIN-OPERACAO sprint 14 · `packages/core/src/adapters/stripe-payment.ts:638` | **aberto — não bloqueia o `done` do sprint 14** |
| B334 | 2026-08-15 | core/Stripe · `paymentIntentIdFromInvoice` (forma legada) | SPEC-ADMIN-OPERACAO sprint 14 (critérios 1 e 13) · `packages/core/src/adapters/stripe-payment.ts:813` · mesma classe do **A4** do evaluator | **aberto — não bloqueia o `done` do sprint 14** |
| B333 | 2026-08-15 | admin/cobrança · alvo de toque do link do aviso | SPEC-ADMIN-OPERACAO sprint 14 · `cobrancas.tsx` (`AvisoDeDuplicataNoTopo`) | **aberto** |
| B332 | 2026-08-15 | design system · `AlertTitle` é `<h5>` fixo | SPEC-ADMIN-OPERACAO sprint 14 (gate `acessibilidade`) · `packages/ui/src/alert.tsx:48` · vale para **todo** `Alert` do painel | **aberto** |
| B331 | 2026-08-15 | design system · `--border` sobre `--surface` (agrupamento visual) | SPEC-ADMIN-OPERACAO sprint 14 (gate `conserta-design-ruim`) · vale para **todo** card e todo `divide-border` do painel | **aberto** |
| B328 | 2026-08-14 | processo · worktree vencido na árvore | higiene de busca de código — **não é achado de design** | **aberto** — dono: orquestração |
| B326 | 2026-08-14 | processo · árvore compartilhada entre gates | `observacao_de_processo` do sprint 10, **quarta ocorrência** | **aberto** |
| B317 | 2026-08-14 | admin/custos · diálogo | **espelho do B268** (região viva que anuncia o que não devia) | **aberto — `frontend-developer`** |
| B316 | 2026-08-14 | admin/custos · histórico | extensão do **B274** (aberto), com o argumento que a D70 acrescentou | **aberto — `frontend-developer` + produto** |
| B278 | 2026-08-14 | admin/financeiro + custos · dois acabamentos | medição do gate | **aberto** |
| B277 | 2026-08-14 | admin/custos · navegação | conferência do dono em 14/08 (o motivo do commit `fe4cca2`) | **aberto — `frontend-developer`** |
| B268 | 2026-08-14 | admin/custos · aviso da env | classe do **B169** (região viva que não anuncia) | **aberto** |
| B267 | 2026-08-14 | admin/custos · estrutura | WCAG 2.1 AA (SC 2.4.6/1.3.1) · **B170** alcançando a tela nova | **aberto** |
| B266 | 2026-08-14 | admin/custos · editor de faixas | WCAG 2.1 AA (SC 2.4.6) | **aberto** |
| B246 | 2026-08-14 | admin/financeiro/custos · idioma da mensagem de erro | `AGENTS.md` → Restrições do projeto ("mensagem de erro em **pt-BR**") | **aberto** |
| B245 | 2026-08-14 | admin/business-data-access · leitura sem teto | SPEC-ADMIN-OPERACAO sprint 12 · classe do **B143** (teto na leitura do painel) | **aberto** |
| B244 | 2026-08-14 | admin/clientes · admin/início · fonte do custo | SPEC-ADMIN-OPERACAO sprint 12 (`escopo`: "A env var vira fallback… e a tela diz quando está usando") · classe do **B211** (docblock contradiz o código) | **aberto** |
| B243 | 2026-08-14 | db/grants · custos variáveis | SPEC-ADMIN-OPERACAO sprint 12 · `docs/specs/SEGURANCA-ADMIN.md` (condição de produção D5/D6) | **aberto** |
| B228 | 2026-08-14 | contracts/company-cost · admin/financeiro/custos · acabamento | SPEC-ADMIN-OPERACAO sprint 12 | **aberto** |
| B227 | 2026-08-14 | admin · numerador e denominador do custo medido | SPEC-ADMIN-OPERACAO sprint 12 (`escopo` item 4) · `AGENTS.md` invariante 9 (fuso) | **aberto** |
| B226 | 2026-08-14 | admin · duas implementações do "preço vigente" | SPEC-ADMIN-OPERACAO sprint 12 (`risco_razao`: "três telas passam a ler da mesma fonte") · vizinho do **B244** | **aberto** |
| B225 | 2026-08-14 | admin/financeiro/custos · editor de faixas (prosa × código) | SPEC-ADMIN-OPERACAO sprint 12 (`escopo` item 3) · `AGENTS.md` regra 1 (divergência doc↔código se REPORTA) | **aberto** |
| B212 | 2026-08-14 | processo dos gates · isolamento de árvore | AGENTS.md regra 2 (gate sem relatório confiável bloqueia o fechamento) | **aberto** — decisão de processo, não de código |
| B211 | 2026-08-14 | admin/financeiro · docblock contradiz a decisão | **D69** · SPEC-ADMIN-OPERACAO sprint 9 (9.5) · AGENTS.md regra 1 (divergência doc↔código se REPORTA) | **aberto** |
| B210 | 2026-08-14 | admin/stripe-admin · ordem da classificação | SPEC-ADMIN-OPERACAO sprint 9 (9.2) · sprint 8 (8.3) · resíduo do **B172** | **aberto** |
| B170 | 2026-08-13 | admin/financeiro · landmarks e cabeçalho | SPEC-ADMIN-OPERACAO sprint 9 (9.5) | **aberto** |
| B160 | 2026-08-13 | admin/financeiro · navegação de mês | SPEC-ADMIN-OPERACAO sprint 9 (9.4) | **aberto** |
| B159 | 2026-08-13 | packages/ui · selo `warning` sem forma | SPEC-ADMIN-OPERACAO sprint 9 (9.5) · D68 | **aberto** — fora do território do sprint 9 |
| B158 | 2026-08-13 | admin/financeiro · densidade de 12px | SPEC-ADMIN-OPERACAO sprint 9 (9.5) · `theme.css` §tipografia | **aberto** |
| B157 | 2026-08-13 | admin/financeiro · classe redundante | SPEC-ADMIN-OPERACAO sprint 9 (9.5) | **aberto** |
| B127 | 2026-08-13 | admin/testes · layout sem malha | SPEC-ADMIN-OPERACAO sprint 5 (5.1) e sprint 10 (10.2) | **aberto** — dono: `qa-tester`/`infra-developer` |
| B125 | 2026-08-13 | web/testes · achado sem trava | SPEC-ADMIN-OPERACAO sprint 10 (10.1) | **aberto** — dono: `qa-tester` |
| B121 | 2026-08-13 | admin/testes · cobertura | SPEC-ADMIN-OPERACAO sprint 5 (5.1) | **aberto** — dono: `qa-tester` |
| B118 | 2026-08-13 | web/webhook · transação | SPEC-ADMIN-OPERACAO sprint 10 (10.1) | **aberto** — dono: `backend-developer` |
| B115 | 2026-08-13 | admin/reativação · trilha | SPEC-ADMIN-OPERACAO sprint 8 (8.3) · D61 | **aberto** — dono: `fullstack-developer` |
| B114 | 2026-08-13 | admin/suspensão · Stripe | SPEC-ADMIN-OPERACAO sprint 8 (8.3) · D61 | **aberto** — dono: `fullstack-developer` |
| B111 | 2026-08-13 | admin/capacidades · design system | SPEC-ADMIN-OPERACAO sprint 5 | **aberto** |
| B110 | 2026-08-13 | admin/detalhe · doc de código | SPEC-ADMIN-OPERACAO sprint 8 (8.4) | **aberto** |
| B109 | 2026-08-13 | admin/detalhe · copy | SPEC-ADMIN-OPERACAO sprint 5 / 10 | **aberto — espera aprovação do dono** |
| B108 | 2026-08-13 | admin/histórico · hierarquia | SPEC-ADMIN-OPERACAO sprint 10 (10.3) | **aberto — espera aprovação do dono** |
| B98 | 2026-08-13 | web/guards · cobertura | SPEC-ADMIN-OPERACAO sprint 8 (8.2) · D66 | **aberto** — dono: `backend-developer` |
| B97 | 2026-08-13 | admin/headers · CSP | SPEC-ADMIN-OPERACAO sprint 5 | **aberto** — dono: `infra-developer` |
| B96 | 2026-08-13 | admin/linha do tempo · trilha | SPEC-ADMIN-OPERACAO sprint 10 (10.2) · US4 | **aberto** — dono: `frontend-developer` |
| B76 | 2026-08-09 | web/financeiro · opção destrutiva fica ligada entre aberturas | Achado colateral do B68, não tocado | **aberto** — dono: `frontend-developer` |
| B73 | 2026-08-09 | web/assentos · `lastAdmin` não revalidado na aplicação | Épico 21 · mesmo achado do B72 | **aberto** — dono: `backend-developer` |
| B62 | 2026-08-07 | design system · `AlertTitle` é `<h5>` fixo | SPEC-ADMIN-OPERACAO sprint 3 (3.3) | **aberto** — dono: `frontend-developer` |
| B59 | 2026-08-07 | admin/busca · índice que não serve | SPEC-ADMIN-OPERACAO sprint 7 (7.1) | **aberto** — gatilho: a lista passar de alguns milhares de clínicas, ou a busca aparecer em medição de lentidão |
| B51 | 2026-08-06 | design system · vazamento de CSS em menu | SPEC-ADMIN-OPERACAO sprint 2 | **aberto** — dono: `frontend-developer` |
