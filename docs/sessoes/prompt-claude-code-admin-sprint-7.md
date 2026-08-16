# Prompt de execução — SPEC-ADMIN-OPERACAO · Sprint 7 · Busca, paginação e leitura da lista de clientes

> Gerado à mão (não pela skill `criar-specs`) para fechar o handoff de 07/08.
>
> **Este é o sprint que roda ENTRE o 2 e o 3** — a própria SPEC registra isso em
> `sprints[6].nota_de_sequencia`. O sprint 2 (avisos) fechou `done` e está
> mergeado em `dev`. O sprint 3 (fila de suporte) **NÃO está destravado ainda**
> — `sprints[2].pre_requisito` é `7`, não `1`. Se uma sessão anterior te disse
> o contrário (o `docs/HANDOFF-SESSAO-07-08.md` dizia, e estava errado), a
> fonte de verdade é o `.json`: leia `sprints[2].por_que_depende_do_7` antes de
> discordar.

---

## Por que este sprint existe, e por que agora

B48 já está reproduzível com número, no seed de teste: buscar `clinica` acha
3 de 22 clínicas; `clínica` acha 10; CNPJ sem pontuação não acha nada. É bug
aberto em `docs/BUGS.md`, não é limite conhecido tolerado.

O sprint 3 (fila de suporte) tem busca por assunto no baseline dele. Se ele
rodar antes deste, essa segunda busca nasce com o **mesmo** defeito de acento
— dois lugares com o mesmo bug, dobro do custo pra consertar depois. É o
raciocínio da D55 (lib de gráfico): fazer quando existe um consumidor é
barato, fazer quando existem três é retrabalho garantido.

O sprint 2 não tinha busca textual — por isso pôde furar a fila e rodar antes
deste sem prejuízo.

---

## O que já está pronto e este sprint reusa

- **Escape de curinga de LIKE** (`apps/admin/lib/like-escape.ts`, sprint 1) —
  continua valendo, aplicado ANTES da comparação contra `searchKey`. `?q=%`
  não pode voltar a devolver a base inteira.
- **Desempate `{ id: 'asc' }` no `orderBy`** (sprint 1) — sem ele, `LIMIT/OFFSET`
  muda de plano de sort entre páginas e a mesma linha fecha uma e abre a
  seguinte (medido no sprint 1: 25 de 80 rodadas com perda). Os DOIS caminhos
  de paginação deste sprint (com e sem filtro de status) precisam dele.
- **`check-admin-access.mjs`** barra SQL cru no admin, com exceção só para o
  `SELECT 1` do health. É por isso que a normalização mora em TypeScript
  (`$extends` do Prisma Client), não em `unaccent`/trigger no banco — D58
  fechou essa decisão, não é escolha em aberto.
- **Seed de teste com o bug reproduzível**: `pnpm --filter web seed:contas` já
  deixou 22 clínicas com e sem acento no nome. Não precisa recriar cenário
  para validar o fix.

---

## Cole isto na sessão de código

```
Sprint 7 — Busca, paginação e leitura da lista de clientes · projeto Zyma (admin)

1. Rode `contexto-projeto` (Passo 0 + briefing). Modo: PERGUNTE. Tipo: SaaS/
   produto próprio · 📱 mobile · 🛒 pagamento · dado de saúde. Workflow: W2.

2. Leia, nesta ordem:
   - AGENTS.md — regra 6 e os princípios do painel (admin não vê dado
     clínico; guard de lint bloqueia @repo/db fora de business-data-access.ts).
   - docs/specs/SPEC-ADMIN-OPERACAO.json, sprint 7 completo (id 7, "Busca,
     paginação e leitura da lista de clientes"), mais a decisão D58 e D57 (o
     motivo dos filtros de plano/período NÃO entrarem aqui — isso é DIV8,
     sprint futuro).
   - docs/BUGS.md — B48, para o número exato que este sprint precisa zerar.
   - apps/admin/lib/business-data-access.ts (readOrganizations) — é o método
     que muda.
   - packages/db/src/client.ts e apps/web/lib/auth.ts (prismaAdapter) — os
     dois caminhos de escrita de organization que a extensão do Prisma
     precisa cobrir.
   - apps/admin/lib/like-escape.ts (sprint 1) — reusar, não reescrever.

3. FEATURE 7.1 — coluna searchKey, database:
   - migration aditiva: `searchKey String?` em organization + `@@index`.
   - normalizador em módulo PRÓPRIO e testável (ex.: packages/db/src/
     search-key.ts): nome/slug sem acento e minúsculo (normalize('NFD') +
     remoção de diacríticos), CNPJ reduzido a dígitos, concatenado com
     espaço. CADA parte tem tratamento próprio — aplicar filtro de dígitos
     na string inteira apaga o nome.
   - preenchimento por `$extends` em packages/db/src/client.ts, interceptando
     organization.create/update/upsert. Cobre Better Auth (prismaAdapter) e
     apps/web/lib/actions/onboarding.ts:57 de uma vez.
   - RECUO REGISTRADO se o $extends quebrar o tipo do cliente exportado
     (client.ts exporta `prisma: PrismaClient` e o monorepo inteiro importa
     dali): chamar o normalizador nos dois pontos de escrita conhecidos.
     Funciona, mas volta a depender de ninguém esquecer um caminho novo — e
     isso PRECISA ficar escrito no arquivo se for o caminho tomado.
   - backfill das linhas existentes na própria migration (UPDATE em SQL — a
     LÓGICA continua em TypeScript, a migration só aplica).

4. FEATURE 7.2 — busca e paginação real, api_endpoint:
   - readOrganizations passa a comparar o termo normalizado contra
     searchKey — um `contains` só, no lugar dos três OR de hoje.
   - termo do usuário recebe a MESMA normalização; se tiver dígito, entra
     também a variante só-dígitos (CNPJ com ou sem pontuação).
   - like-escape.ts continua aplicado ANTES da comparação.
   - paginação REAL no caminho COM filtro de status: hoje carrega todas as
     assinaturas do status e corta com .slice() (business-data-access.ts
     231-250). Subscription não tem relação Prisma com organization — o
     join é feito em código; resolver sem carregar a base é o miolo.
   - `{ id: 'asc' }` no orderBy nos DOIS caminhos (herança do sprint 1).

5. FEATURE 7.3 — pageSize 50 → 10, frontend:
   - a razão é ROLAGEM, escrita no código — não velocidade. Página menor não
     acelera busca (D58): o banco varre o recorte inteiro do mesmo jeito, o
     LIMIT só reduz o que trafega.
   - contagem do cabeçalho continua sendo a do RECORTE, não a da página.

6. DÍVIDA HERDADA DO SPRINT 1 — feche o 8º acceptance criteria aqui.
   O sprint 1 fechou com 7 de 8 critérios; o que sobrou é "tela de clientes
   visualmente igual ou melhor, lado a lado com o antes"
   (sprints[0].avaliacao_fechada.nao_executado). Ele ficou aberto porque
   exigia autenticar no painel, e o B47 impedia — o B47 está corrigido
   (migration 20260805000000_admin_2fa_lockout) e existe conta de admin.
   Este sprint é o lugar certo para fechar: mexe NA MESMA TELA (pageSize
   50→10, busca), então a captura serve aos dois de uma vez.
   - capture /clientes ANTES de tocar em qualquer coisa — é o "antes" do
     lado a lado, e depois do primeiro commit ele não existe mais.
   - capture de novo no fim, nas MESMAS larguras.
   - larguras: 320, 375, 1024 e 1280. As duas primeiras porque o B56 acabou
     de mostrar que o modo card empilha coluna demais; 1024 porque o B49
     mediu 243px de rolagem horizontal ali.
   - o veredito é do avaliador humano, não seu: entregue as capturas e a
     diferença que você introduziu, sem declarar o critério aprovado.
   - se aparecer regressão visual, ela é DESTE sprint e volta para você. Se
     for defeito preexistente, registre em docs/BUGS.md e NÃO conserte aqui
     — B49, B50, B53, B56 e B57 já estão registrados e são do sprint 5.

7. Gates (ver convencao_de_avaliacao) — SEM design-review: a única mudança
   visual é o tamanho da página, sem tela nem componente novo. A captura do
   item 6 é dívida do sprint 1, não gate deste.
   - testar-sistema:features → qa-tester
   - verificar-seguranca:piso → security-auditor (a busca é entrada de
     usuário numa cláusula de comparação — área 3, injeção; conferir que o
     escape de LIKE continua valendo contra a coluna nova)

8. Feche com evaluator e boas-praticas-git-codigo: branch
   feat/admin-s7-busca, base dev.

Gate vermelho → corrigir-bugs e o sprint volta a in_progress.
```

---

## Casos que o evaluator vai rodar (não são extra, são o critério)

- Buscar `clinica` e `clínica` devolve o **mesmo** conjunto.
- CNPJ com e sem pontuação devolve o **mesmo** conjunto.
- `?q=%` e `?q=_` devolvem zero, não a base inteira.
- Varredura de **todas** as páginas com filtro de status ativo → zero perda,
  zero duplicata (mesmo método de prova do sprint 1: varrer e comparar
  conjuntos, não olhar uma página por vez).
- Log de query confirma `skip`/`take` no caminho com filtro (não mais
  `.slice()` em memória).
- Criar organização pelo caminho do Better Auth preenche `searchKey`; editar
  o nome REFAZ `searchKey` (a chave não pode nascer e morrer congelada — o
  onboarding já edita o nome, `onboarding.ts:57`).
- Trilha de auditoria continua gravando o termo buscado.

## O que ficou de fora de propósito, e onde foi parar

- **Filtros de plano e período de cadastro** — D57/DIV8. O pedido do dono em
  06/08 ("filtros escassos") foi arbitrado para um sprint fullstack futuro,
  gatilho: lista passar de 50 clínicas OU o dono confirmar o pedido mesmo
  sabendo que hoje são só 27 linhas numa página só.
- **Seletor de itens por página (10/25/50)** — baseline do tipo_ui, só entra
  se pedido explicitamente. Hoje o pedido é o oposto (menos por página).

## Depois deste

Sprint 3 (**Controle do suporte**) destrava de verdade — `pre_requisito: 7`
fica satisfeito. Ele já encontra pronto: `/suporte` exposto no nav do
`apps/web`, e o e-mail de aviso de chamado aberto
(`apps/web/lib/support-inbox.ts`, `SUPPORT_INBOX_EMAIL`) — sem link de
propósito, porque a fila que o botão apontaria é exatamente o que o sprint 3
constrói. Falta antes dele: `grant-admin-write.sql` ainda não concede
`SupportTicket`/`SupportMessage` a `zyma_admin` — é passo novo do sprint 3, no
mesmo molde do que foi feito para `Announcement`.
