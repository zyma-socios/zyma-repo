# Prompt de execução — SPEC-ADMIN-OPERACAO · Sprint 2 · Lançamento de avisos

> Gerado pela skill `criar-specs` (Passo 7). **Não cola conteúdo da SPEC.**
>
> **Pré-requisito satisfeito** (06/08/2026): o sprint 1 fechou como `done` na
> 2ª rodada do `evaluator`, com os três gates verdes e registrados em
> `sprints[0].gates_resultado`. Mergeado em `dev` (`c4a8c85`).

---

## Três heranças do sprint 1 — leia antes de colar

O sprint 1 não entregou só tabela e gráfico. Ele estabeleceu três padrões que
este sprint precisa **reusar, não reinventar** — e o terceiro é o que evita
repetir um bug que já custou três rodadas de correção.

**1. Opacidade em controle pendente: 99%, não 70%.**

O `aria-busy:opacity-70` no gatilho compunha com a borda do campo, e a borda
está calibrada no mínimo exato da WCAG 1.4.11 (3,06:1 no claro) — sem folga.
A 70% cai para 2,11:1 e reprova.

E o raciocínio que fecha isso: ao trocar `disabled` por `aria-busy` você
**abre mão de propósito** da isenção de "componente inativo" da 1.4.11 — é o
objetivo do fix. Mas aí não pode manter um tratamento de opacidade que só era
admissível sob aquela isenção. A opacidade mínima que segura 3:1 na borda é
**99% nos dois temas**.

Regra prática para este sprint: **opacidade cai no texto e no ícone, nunca na
caixa.** O editor de aviso e o botão de publicar terão estado pendente.

**2. Estado de URL: uma fonte só, e o destino é montado no clique.**

O bug mais caro do sprint 1 não foi corrida — foi **DOM velho**, e era
determinístico. Os `<Link>` de ordenação e paginação eram renderizados no
servidor, então o `href` ficava congelado até o próximo round-trip. O operador
digitava, clicava no cabeçalho, e o link navegava para o destino antigo — sem
o termo digitado, que ainda sumia da tela.

Cem milissegundos de `mousedown`→`click` contra 255ms de piso do round-trip:
**cai dentro da janela sempre**, não às vezes.

A causa: o sprint unificou a *gramática* de leitura da URL e deixou **duas
fontes** — controles do cliente liam o navegador, `<Link>` liam o servidor.

A tela de avisos tem filtro de estado, filtro de tipo e paginação, todos em
`searchParams`. **Reuse o padrão que o sprint 1 deixou pronto** e não escreva
um segundo mecanismo. Os nomes exatos, em
`apps/admin/app/(admin)/clientes/_components/list-url.ts`:

- `parseClientsState(get)` — lê o estado da URL. Serve o server component
  (`searchParams`) e o cliente (`useSearchParams`), com as mesmas regras. Todo
  valor inválido cai no padrão, nunca vira erro.
- `proximoHref(patch)` — monta o destino **e registra a intenção**. Todo
  controle navega por aqui; é o que faz um enxergar a escolha do outro antes
  de o servidor responder.
- `estadoAtualDaLista()` — o estado incluindo o que está em voo.
- `useSincronizaListaUrl()` — **todo** componente client da lista chama. Numa
  primeira versão só a busca sincronizava, e aí o consumo da intenção passava
  a depender de ela estar montada.
- `limparNavegacaoPendente()` — só no componente que nasce com a tela.

A intenção em voo tem **três guardas**, e cada uma fecha um caminho que as
outras não alcançam: consumo no `destinoUrl`, listener de `popstate`, e um TTL
de 10s como backstop. A regressão está em `test/regressao-origem-url.test.tsx`
e `test/navegacao-em-voo.test.tsx` — o mock deles separa **intenção de
commit**, que é o único jeito de modelar isto com honestidade.

Para copiar o padrão numa tela nova, os arquivos-modelo são
`sort-header-link.tsx` (link que monta o destino no clique, preservando
Ctrl+clique) e `clients-pagination.tsx` (mesma coisa por delegação).

**3. Existe harness de teste no `apps/admin`.** Nasceu com 21 testes e está
em **52**. Critério de componente é teste, não verificação manual — e a razão
é concreta: dois defeitos de camada de dados atravessaram três gates antes de
alguém escrever um teste que os pegasse.

---

## Cole isto na sessão de código

```
Sprint 2 — Lançamento de avisos · projeto Zyma (admin)

1. Rode `contexto-projeto` (Passo 0 + briefing). Modo: PERGUNTE. Tipo: SaaS/
   produto próprio · 📱 mobile · 🛒 pagamento · dado de saúde. Workflow: W2.

2. Leia, nesta ordem:
   - AGENTS.md — regra 6 e os princípios do painel. O admin NÃO vê dado
     clínico; o guard reprova o LINT se alguém importar @repo/db fora de
     lib/business-data-access.ts. Announcement precisa entrar na allowlist.
   - docs/specs/SPEC-ADMIN-OPERACAO.json, sprint 2 completo, mais a decisão
     D50 e `convencao_de_avaliacao`.
   - O que o sprint 1 deixou: packages/ui/src/table.tsx, o wrapper de
     gráfico, e principalmente o mecanismo de navegação em voo com
     test/navegacao-em-voo.test.tsx. REUSE, não reinvente.
   - apps/web/components/dashboard/app-shell.tsx (o NotificationsMenu que a
     feature 2.3 estende) e packages/db/prisma/schema.prisma:587-604 (o
     model Notification, que a D50 explica por que NÃO serve).

3. FEATURE 2.1 — model Announcement, GLOBAL de propósito:
   - sem tenantId e SEM entrada na migration de RLS. Documente isso no
     doc-comment, seguindo o padrão do AdminAuditLog — senão parece
     esquecimento numa auditoria futura.
   - índice (state, startsAt), que é o que torna o fan-out barato.
   - AnnouncementRead ENTRA (decisão P21): registra quem dispensou cada
     aviso, para o dispensar acompanhar o usuário entre dispositivos e para
     haver métrica de leitura.
     ATENÇÃO À ASSIMETRIA: Announcement é GLOBAL de propósito (sem tenantId,
     sem RLS). Mas AnnouncementRead guarda userId, que é dado de tenant —
     então ele DEVE ter tenantId e ENTRAR na migration de RLS, como o resto
     das tabelas do app. Não copie a exceção do Announcement por analogia.
   - adicione Announcement e AnnouncementRead à allowlist de
     apps/admin/scripts/check-admin-access.mjs. O admin lê a contagem
     agregada por business-data-access.ts, que é a porta designada.

4. FEATURE 2.2 — tela /avisos. O nav vai de 3 para 4 itens.
   - Table do sprint 1, Badge de estado, filtros de estado e tipo em
     searchParams USANDO O MECANISMO DE NAVEGAÇÃO EM VOO do sprint 1.
   - editor em Dialog, espelhando entitlement-editor.tsx, COM PRÉVIA de como
     o aviso aparece no sino do usuário.
   - publicar mostra a contagem de clínicas alcançadas ANTES de confirmar.
   - crie avisos/loading.tsx com skeleton.
   - recordAdminAudit em toda ação, e adicione announcement.created/
     .updated/.published/.archived ao union tipado de admin-audit.ts:35-48.
   - Estado pendente: opacidade no CONTEÚDO, não na caixa (herança 1).

5. FEATURE 2.3 — entrega no apps/web, reusando o sino existente:
   - crie apps/web/lib/announcements.ts resolvendo na LEITURA quais avisos
     valem para o tenant, por state, janela e audience (D50). Fan-out na
     leitura, não escrita em massa.
   - renderize no NotificationsMenu que já existe, com visual distinto de
     notificação de clínica.
   - as notificações do TENANT continuam priorizadas acima dos avisos: a
     notificação da clínica é mais urgente que a novidade do produto.
   - dispensar é requisito, não extra — aviso que não some vira ruído. E
     grava em AnnouncementRead, não em localStorage (P21).

6. XSS É O RISCO PRINCIPAL DESTE SPRINT, e é o de maior alcance do produto:
   o corpo do aviso é renderizado no app de TODA a base de clientes.
   Escape na RENDERIZAÇÃO via JSX, sem dangerouslySetInnerHTML — é o mesmo
   padrão que o sprint 4 do web estabeleceu e o gate de segurança validou.
   Não sanitize na entrada: sanitizar corrompe o que a pessoa escreveu e
   ainda deixa passar o que você não previu.

   DECISÃO D56 — o corpo é TEXTO PURO. Nada de markdown, nada de HTML. Para
   o caso do link (aviso de manutenção apontando para página de status), o
   modelo tem um par OPCIONAL `linkLabel` + `linkUrl`, e a URL nunca passa
   por renderizador: vira o href de um <a> montado pelo código.
   Regras, todas verificáveis:
   - `linkUrl` passa por `new URL()` e SÓ aceita protocolo https: — isso
     barra javascript:, data: e file: de uma vez.
   - os dois campos andam JUNTOS. Valide como par no Zod: URL sem rótulo
     renderiza link cru e feio; rótulo sem URL é texto morto.
   - `linkLabel` com teto curto (~40 caracteres) — vive dentro de um item de
     notificação, não numa página.
   - na renderização, o <a> leva target="_blank" E rel="noopener noreferrer".
     Sem o noopener, a página aberta ganha acesso ao window.opener do app
     clínico.
   - o domínio NÃO é restrito à Zyma de propósito: página de status
     costuma morar em serviço de terceiro.

7. Gates (ver `convencao_de_avaliacao`):
   - `testar-sistema:features` → `qa-tester`
   - `verificar-seguranca:piso` → `security-auditor` (o alvo é o XSS)
   - `conserta-design-ruim` e `acessibilidade` → `design-review`

8. Feche com `evaluator` e `boas-praticas-git-codigo`: branch
   `feat/admin-s2-avisos`, base `dev`.

Gate vermelho → `corrigir-bugs` e o sprint volta a in_progress.
```

---

## Uma decisão sua

**P21 está resolvida: tabela no banco.** O `AnnouncementRead` entra, o
dispensar acompanha o usuário entre dispositivos, e você passa a ter métrica
de quantos leram.

Uma armadilha de simetria que vale evitar: o `Announcement` é **global de
propósito** — sem `tenantId`, sem RLS —, mas o `AnnouncementRead` guarda
`userId`, que é dado de tenant. Ele precisa de `tenantId` e **entra** na RLS,
como o resto das tabelas do app. Copiar a exceção do `Announcement` por
analogia seria o erro natural, e está avisado no prompt.

**D56 também está fechada: corpo em texto puro, link em campos separados.**
O modelo ganhou `linkLabel` e `linkUrl`, ambos opcionais e validados como
par, com `https:` obrigatório.

Um risco residual que vale você saber, porque validação nenhuma resolve: um
admin comprometido pode publicar link de phishing para toda a base de uma
vez. Restringir protocolo não impede isso — o que impede é saber quem
publicou. A trilha do `recordAdminAudit` registra, mas o painel **não tem
RBAC** hoje (dívida DIV1, com gatilho já definido: antes da primeira pessoa
não-sócia ganhar conta). Vale ter isso em mente quando esse dia chegar.

**Nenhuma decisão sua pendente neste sprint.**

## O que costuma dar errado neste sprint

**Reinventar o estado de URL.** A tela tem dois filtros e paginação. O sprint
1 pagou caro para acertar isso e deixou o mecanismo pronto — mas ele não é
óbvio, e a tentação de escrever `<Link href={...}>` direto é grande. O teste
`navegacao-em-voo.test.tsx` existe para pegar isso.

**Segmentação que ninguém confere.** O `audience` é `Json`. Publicar para o
segmento errado significa mandar aviso de manutenção para quem não é afetado
— ou pior, não mandar para quem é. Por isso a contagem antes de confirmar é
acceptance criteria, não enfeite.

**Aviso editado depois de publicado.** É permitido, mas quem já leu não vê a
correção. A UI precisa dizer isso na hora da edição, senão alguém "corrige"
um aviso achando que corrigiu para todo mundo.

## O que ficou aberto no sprint 1, e que este sprint NÃO deve tentar resolver

Está tudo registrado, com razão escrita. Se topar com algum destes, é linha no
`docs/BUGS.md` ou insumo do sprint 5 — não conserto de carona:

- **B48** — a busca de clientes é acento-sensível (`clinica` alcança 13 de 20
  organizações numa base onde quase tudo se chama "Clínica X") e o CNPJ só é
  encontrável com pontuação. Exige `unaccent` ou coluna normalizada: mudança
  de schema.
- **B49** — a tabela de clientes tem 7 colunas, 927px de largura intrínseca, e
  rola 243px num notebook de 1024px. Qual coluna cai é decisão de densidade do
  painel inteiro.
- **Verificação visual do sprint 1** — o "lado a lado com o antes" na tela de
  clientes nunca foi executado por agente (exige autenticar e capturar tela).
  O dono conferiu manualmente em 06/08 e aprovou: "está melhor".

## Feedback do dono na verificação de 06/08 — insumo do sprint 5

Ele abriu o painel e disse, textualmente: a tela de Início **está ok**; a de
clientes **melhorou**, mas tem "filtros escassos"; e a de detalhe do cliente
(`/clientes/[tenantId]`) "continua bem fraca, sendo necessário scrollar para
baixo e parecer um mosaico de cards sem sentido" — com uma referência
concreta: deveria parecer com a **ficha de paciente do `apps/web`**.

Isso é do **sprint 5** (revisão de UI/UX das 6 telas), não deste. O
`product-manager` está registrando na SPEC para a crítica não se perder — uma
referência concreta vale mais para o redesenho do que "deixar mais bonito".

A contagem total de clientes, que só aparecia quando havia 2+ páginas, já foi
corrigida no cabeçalho da lista.

## Depois deste

O **sprint 3** (controle do suporte) destrava — ele depende do sprint 1 e do
sprint 4 do web, que já está `done`. É o que fecha o laço do `/suporte`, que
hoje aceita chamado sem ninguém do outro lado para responder.

E continua pendente a decisão de expor ou não o `/suporte` no nav antes disso.
