# Bugs abertos — gerado de `docs/BUGS.md`

281 linhas no total · **29 abertas (com você)** · **2 bloqueadas (esperando terceiro)** · 250 fechadas.

Snapshot manual — não acompanha o BUGS.md ao vivo. Regenere com `python bugs_abertos.py docs/BUGS.md -o docs/BUGS-ABERTOS.md` depois de qualquer rodada de gate ou triagem.


## 🔴 (1)

| ID | Data | Tipo | Módulo | SPEC/US | Status |
|----|------|------|--------|---------|--------|
| B100 | 2026-08-13 | — | admin/histórico · estado vazio | SPEC-ADMIN-OPERACAO sprint 10 (10.3) | **reaberto e AGORA corrigido (13/08)** — ⚠️ ESTE BUG FOI DADO COMO FECHADO SEM TER SIDO. Ele entrou na contagem dos "treze achados fechados" da rodada de correção, virou linha de commit e resumo — e o `return` antecipado do estado vazio nunca foi tocado. Causa: o script que aplicaria a mudança juntava o conserto a outras edições, falhou numa asserção ANTES de escrever o arquivo, e o reexecutado continha só as outras partes. Ninguém reconferiu. É a família do B70 — marcar "aplicada" sem aplicar —, e desta vez a afirmação falsa durou dias, dentro de um documento que existe para ser confiável. Derrubada por um EVALUATOR que reproduziu por render, não pelo texto do commit. ⚠️ E passou porque `timeline.tsx` não tinha NENHUM teste de render: não havia o que ficar vermelho. O conserto real: `VoltarAoTopo` no ramo vazio, mais `apps/admin/test/timeline-vazio.test.tsx` (5 testes), validado por MUTAÇÃO — removido o conserto, o teste devolve `expected 0 to be greater than 0`, que é o beco cego literal |

## 🟡 (13)

| ID | Data | Tipo | Módulo | SPEC/US | Status |
|----|------|------|--------|---------|--------|
| B355 | 2026-08-17 | — | admin/financeiro · informar saldo é RECUSADO nas 9 primeiras horas do dia | SPEC-ADMIN-OPERACAO sprint 13 (capital de giro) · classe da **D77**, e o OITAVO ponto de fuso à mão | **aberto** — dono: `frontend-developer`. Pré-existente ao sprint 2 (nasceu no sprint 13), mas é da classe que ele existe para eliminar |
| B351 | 2026-08-16 | — | web/testes · cobertura de três comportamentos que ninguém guarda | SPEC-ADMIN-OPERACAO sprint 15 · desmembrado do **B343** | **(b) corrigido — (a) e (c) seguem abertos** — o descarte do áudio ganhou trava: `apps/web/test/scribe-worker-audio.test.ts`, seis testes, e o worker do scribe não tinha NENHUM antes disto. Cobre os DOIS caminhos de descarte, que são diferentes e uma refatoração unificadora perderia um: a recusa por franquia (apaga antes de processar, num `catch` próprio, 200 para não reentregar) e o `finally` (caminho feliz e falha de pipeline). Mais o zeramento do `audioKey` no rascunho — apagar do bucket e deixar o ponteiro é fazer a próxima pessoa acreditar que o áudio existe — e a porta de confiança. As duas mutações do evaluator reprovam. ⚠️ (a) o gate de assinatura e (c) a decisão do feed ICS continuam sem guarda; e o DONO propôs janela de retenção curta para reprocessar, que é decisão de produto com dependência jurídica — está no documento de go-live, não aqui |
| B343 | 2026-08-17 | — | processo/testes · `apps/admin/test/playbook.test.ts` (`provas`) | SPEC-ADMIN-OPERACAO sprint 15 (`risco_razao`: *"o risco é ela envelhecer sem ninguém notar"*) · sucessor do **B337** | **parcialmente corrigido, e o resto virou B351** — as afirmações que alcançam um módulo importável passaram a ser PERGUNTADAS: `HANDLED_EVENTS.has("charge.refunded")` (o Set foi exportado do `@repo/core` para isso), `resumoDoGrupo` é CHAMADA e comparada com os `sinal` do roteiro, e as chaves de capacidade vêm do `ENTITLEMENT_KEYS`. ⚠️ E o docblock do tipo parou de prometer o que não entrega: `provas` DETECTA ROTEIRO DESATUALIZADO, não garante comportamento — as quatro afirmações que moram no `apps/web` continuam com busca por literal, porque o playbook do painel não vai importar o runtime do app clínico para se provar. O achado maior — três mutações que não acendem NADA no repositório inteiro — é de cobertura do produto e está no **B351** |
| B330 | 2026-08-14 | — | admin/financeiro · cabeçalho da página | SPEC-ADMIN-OPERACAO sprint 9 (9.5) · **B200**, fechado por folga · `packages/ui` `PageHeader` | **(a) aberto, (b) corrigido** — (b) a contagem de ações do cabeçalho passou a ser afirmada: uma QUARTA ação chega vermelha no teste em vez de chegar em produção, e quem a acrescentar lê o porquê do B200 antes de seguir. (a) tirar o `shrink-0` do slot do `PageHeader` mexe em componente que seis telas usam e **continua aberto** — dono: `frontend-developer`/`design-mobile` |
| B306 | 2026-08-14 | — | processo · `docs/specs/SPEC-ADMIN-OPERACAO.json` sprint 13 | **regra 3 do AGENTS.md** ("trabalhe pela SPEC… com seus acceptance criteria") · `gap_de_spec_registrado` do sprint 12 | **aberto** |
| B305 | 2026-08-14 | — | admin/financeiro · caminho de escrita do sprint 13 nunca exercido | SPEC-ADMIN-OPERACAO sprint 13 · `conferencia_do_dono` | **aberto** |
| B294 | 2026-08-14 | — | admin/actions/costs · mensagem de conflito | **regra do B124** (texto/nome que descreve o mundo errado) · **D70** | corrigi/` e PROÍBE `/mês seguinte/`, senão o conselho vencido volta sem acender nada |
| B272 | 2026-08-14 | — | admin/custos + financeiro · alvo de toque | piso de 44px do projeto (**B153**) — *passa* na SC 2.5.8 (24px) da norma externa | **(a) e (b) corrigidos** — (b) fechado junto do B269 em `8f29521`: o botão de remover saiu de `size="sm"` (40px) para `size-11` = **44px** no celular (`editor-de-faixas.tsx:235`), e não rouba largura do preço porque a grade nova o pôs em coluna própria. Reconferido no rerun (B318). ⚠️ Fica `sm:size-9` = 36px no desktop, contra o `sm:h-10` = 40px de todos os outros botões do diálogo — divergência de ritmo, não de norma (passa folgado na SC 2.5.8), a alinhar junto do **B312** |
| B213 | 2026-08-14 | — | processo dos gates · árvore compartilhada | AGENTS.md regra 2 · **B212** (o simétrico, aberto pelo `security-auditor` na mesma noite) | **aberto** — decisão de processo |
| B119 | 2026-08-13 | — | admin/shell · altura do documento | SPEC-ADMIN-OPERACAO sprint 10 (10.3) | **NÃO REPRODUZ (17/08)** — ⚠️ **e "não reproduz" NÃO é "consertei": a causa do desaparecimento não foi encontrada, e isso é o que mais importa neste registro.** Medido no NAVEGADOR, em `next dev`, na tela original (`/clientes/[id]?tab=historico`), com o teto aplicado ao vivo pelo console — sem tocar no código, respeitando o aviso do próprio arquivo. Linha do tempo inflada por clonagem até passar dos 2976px do relato: **sem teto → documento 5669 · shell 5669 · caixa 3872 · sobra 0**; **com teto de 420px → documento 2218 · shell 2218 · caixa 420 · sobra 0**. A caixa encolheu 3452px e o documento encolheu 3451px (1px de arredondamento). O documento ACOMPANHA o container, que é exatamente o que o defeito negava. O passo que faltava também foi feito: os filhos DIRETOS do `body` são o shell mais scripts `display:none` e dois `absolute` de altura zero (`next-route-announcer`) — nada estica. E uma bancada à parte, com a folha compilada e o shell reproduzido fora do Next, deu `documento 720 = janela 720 = shell 720`: a estrutura do shell é inocente. **Entre 13/08 e 17/08 passaram sete commits pelo shell, pela ficha do cliente e pelo `globals.css`** (`f900974`, `8542b0c`, `3b16155`, `0496ebe` entre eles) — algum deles fechou isto de carona, e nenhum sabia. ⚠️ **Consequência prática**: o `max-h` da linha do tempo pode voltar, e o comentário do `timeline.tsx` foi atualizado para dizer isso. Mas a volta é **decisão do dono** — o teto saiu por escolha dele (rolagem mais longa em troca de tela sem defeito), e a medição só remove o impedimento técnico. ⚠️ **Risco residual declarado**: bug que some sem causa conhecida pode voltar sem aviso; se voltar, comece pelos números acima em vez de repetir a investigação do zero |
| B83 | 2026-08-10 | — | admin/suspensão · reconciliação | SPEC-ADMIN-OPERACAO sprint 8 (8.3) · D61 | **(a) corrigido (11/08) · (b) ABERTO** — (a) o ramo de falha do Stripe grava `tenant.suspension_partial` com `etapa: "stripe"`, o `kind` do erro e `cobrancaPausada: "indeterminado"` — string, e não booleano, porque a informação que diria sim ou não é justamente a que se perdeu. Só nos `kind` em que a dúvida existe (`indisponivel`, `rate_limit`, `desconhecido`); `auth` e `invalid` são recusas ANTES de qualquer efeito e não geram linha. `metadata.etapa` entrou porque a literal da trilha é a mesma nos dois sentidos do meio-caminho (`"banco"` = pausou com certeza e não gravamos). A mensagem na tela deixou de afirmar "nada foi alterado" e passou a mandar conferir o Stripe. (b) segue aberto: é FEATURE (tela nova de reconciliação), não conserto — precisa de decisão de escopo |
| B63 | 2026-08-07 | — | design system · `Select` aberto quebra `aria-hidden-focus` | SPEC-ADMIN-OPERACAO sprint 1 (componente) · medido no sprint 3 | **aberto** — dono: `frontend-developer` |
| B60 | 2026-08-07 | — | admin/suporte · e-mail de resposta em produção | SPEC-ADMIN-OPERACAO sprint 3 (3.3) · SPEC-WEB-SITE 4.3 | **aberto** — dono: decisão do dono no GRANT (view `support_reply_recipient` × `GRANT SELECT ON "user"`, as duas saídas registradas em `grant-admin-write.sql`); o comportamento já está travado por teste |

## 🔵 (15)

| ID | Data | Tipo | Módulo | SPEC/US | Status |
|----|------|------|--------|---------|--------|
| B354 | 2026-08-17 | teste | admin/testes · `playbook.test.ts` falha por TEMPO sob carga | SPEC-PRE-PENTEST sprint 2 (observado no gate `testar-sistema:features`) | **aberto** — dono: `qa-tester` |
| B353 | 2026-08-17 | dívida | contracts+core · DUAS implementações de conversão de fuso | SPEC-PRE-PENTEST sprint 2 (critério 9) · D77 | **aberto** — decisão do dono: vale um sprint próprio? |
| B331 | 2026-08-15 | — | design system · `--border` sobre `--surface` (agrupamento visual) | SPEC-ADMIN-OPERACAO sprint 14 (gate `conserta-design-ruim`) · vale para **todo** card e todo `divide-border` do painel | **aberto** |
| B328 | 2026-08-14 | — | processo · worktree vencido na árvore | higiene de busca de código — **não é achado de design** | **aberto** — dono: orquestração |
| B326 | 2026-08-14 | — | processo · árvore compartilhada entre gates | `observacao_de_processo` do sprint 10, **quarta ocorrência** | **aberto** |
| B278 | 2026-08-14 | — | admin/financeiro + custos · dois acabamentos | medição do gate | **(a) corrigido, (b) aberto** — (a) `whitespace-nowrap` nos dois rótulos do `sm`, fechando a janela de 5px (viewport 640–644, só em janeiro, quando "dezembro de 2025" + "fevereiro de 2026" dão 592,1 contra 592,0). Custo declarado: o rótulo pode encostar no mês central nessa faixa — encostar é melhor que quebrar. (b) o `<input type="month">` sem suporte em Safari iOS e Firefox continua **aberto**, e virou pendência de go-live |
| B227 | 2026-08-14 | — | admin · numerador e denominador do custo medido | SPEC-ADMIN-OPERACAO sprint 12 (`escopo` item 4) · `AGENTS.md` invariante 9 (fuso) | **decidido e declarado** — a régua está escrita em `getPainelDeCustos`: manda o denominador (o mês do custo medido é o mês de São Paulo do CONSUMO), e a janela do gasto é UTC porque a data é digitada à mão. ⚠️ ALINHAR os dois mexe no DRE do sprint 9 junto — é decisão do dono, e está na lista de pendências de go-live |
| B212 | 2026-08-14 | — | processo dos gates · isolamento de árvore | AGENTS.md regra 2 (gate sem relatório confiável bloqueia o fechamento) | **aberto** — decisão de processo, não de código |
| B210 | 2026-08-14 | — | admin/stripe-admin · ordem da classificação | SPEC-ADMIN-OPERACAO sprint 9 (9.2) · sprint 8 (8.3) · resíduo do **B172** | 403) return "auth"` hoistado para ANTES dos dois `return` por `code` e do `switch`. Matriz de sete combinações travada em `financeiro-faturas-stripe.test.ts`; devolver a checagem para dentro do `case` reprova nas duas. ⚠️ Duas das combinações custavam mais que a frase: nos ramos `api_error` e `rate_limit` a leitura queimava o backoff de três tentativas antes de falhar por uma credencial que não melhora com espera |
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

## ⚠️ Status fora do vocabulário

O combinado é `aberto` · `investigando` · `corrigido` · `verificado` · `bloqueado` (template-bugs.md). Estes não batem; cada um está contado no balde indicado — confira se é onde ele deveria estar:

- `fechado` — 65 linha(s), contadas como **fechado**
- `(a)` — 4 linha(s), contadas como **aberto**
- `parcialmente` — 2 linha(s), contadas como **aberto**
- `resolvido` — 1 linha(s), contadas como **fechado**
- `reaberto` — 1 linha(s), contadas como **aberto**
- `não` — 1 linha(s), contadas como **aberto**
- `403)` — 1 linha(s), contadas como **aberto**
- `decidido` — 1 linha(s), contadas como **aberto**
- `corrigi/` — 1 linha(s), contadas como **aberto**
- `(b)` — 1 linha(s), contadas como **aberto**

