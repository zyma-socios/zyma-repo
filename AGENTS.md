# AGENTS.md — Constituição do projeto para agentes de IA

> Este arquivo é lido por QUALQUER agente (Claude, Gemini, Codex, Cursor...)
> no início de toda sessão. CLAUDE.md e GEMINI.md são só ponteiros para cá.
> Mantenha-o ENXUTO: regra que não vale para toda sessão mora nos docs
> específicos abaixo.

## Projeto

- **Produto**: Zyma — prontuário eletrônico com scribe por IA para clínicas
  e consultórios pequenos no Brasil. A consulta é gravada, a IA estrutura a
  nota, o médico revisa e aprova; agenda, financeiro, estoque e documentos
  (receita, atestado, pedido de exame) completam o dia a dia.
- **Stack**: Turborepo + pnpm · Next.js 16.2 (App Router, RSC) · React 19.2 ·
  TypeScript strict · Prisma + PostgreSQL (Neon) com **RLS por tenant** ·
  Better Auth com plugin organization (e uma segunda instância isolada para
  o admin, com 2FA TOTP obrigatório) · Tailwind v4 + `packages/ui` ·
  AWS S3 · QStash · Stripe · Resend · Sentry (com scrubbing de PHI) ·
  Gemini/Anthropic (estruturação) + Deepgram (ASR) · BRy para ICP-Brasil
  (**hoje em mock**) · Vercel.
  Três apps: `apps/web` (dashboard clínico, porta 3000), `apps/site`
  (institucional), `apps/admin` (backoffice, porta 3002).
- **Estado**: beta interno **encerrado** — a triagem B1–B33 foi corrigida e
  mergeada em `dev`. Pendente de go-live (ver bloqueios abaixo).
- **Tipo de projeto**: SaaS/produto próprio · 📱 mobile (o scribe grava pelo
  celular) · 🛒 pagamento (Stripe) · **dado de saúde** — a régua de
  segurança e de PRD roda no piso mais alto, independente do modo da sessão.
  O **modo de trabalho** (minimalista/moderado/full) NÃO mora aqui: é
  perguntado a cada sessão.

## Mapa da documentação (fonte da verdade de cada assunto)

| Assunto | Doc | Nunca |
|---|---|---|
| O quê e por quê (produto) | ⚠️ **não existe PRD do produto.** Só `docs/PRD-ADMIN.md` (painel). As decisões `D*` vivem nas SPECs | re-decidir o que tem `D*` |
| Como, sprints, contratos | `docs/specs/SPEC-*.json` (canônico) + `.md` espelho | divergir do `api_spec`/`data_models` |
| Organização do código | `docs/arquitetura-mvp.md` | import atravessando fronteira de módulo |
| Visual e tokens | `docs/design-system-app.md` + `packages/ui/src/styles/theme.css` | hardcode de cor/espaçamento/fonte |
| Referência de UI | `apps/web` é o padrão-ouro — antes de criar tela, ler a equivalente lá e espelhar estrutura/componentes | criar variante de componente que já existe em `packages/ui` |
| Bugs e correções | `docs/BUGS.md` | corrigir sem classificar contra a SPEC |
| Pipeline e deploy | `docs/CI-CD.md` (desde 20/08/2026 — `.github/workflows/ci.yml` roda lint+guards+check-types+testes de admin/web em PR e push; deploy continua Vercel, envs em `docs/ENVS-POR-APP.md`) | supor que o CI é gate de deploy sem checar branch protection — ver a limitação PR-time × deploy-time no próprio doc |
| Setup e operação | `docs/README.md` e `apps/web/README.md` | instrução não testada |
| **Acesso a dado clínico** | `docs/REGRA-ACESSO-DADO-CLINICO.md` — o build fiscaliza | ler `ProntuarioDraft`/`ProntuarioEntry` fora de `apps/web/lib/clinical-access.ts` |
| Estado do deploy e do beta | `docs/CONTEXTO-BETA-DEPLOY.md` · `docs/TRIAGEM-BETA.md` | supor que algo está no ar sem conferir a env |
| Bloqueios de lançamento | `docs/CHECKLIST-LANCAMENTO.md` | anunciar go-live com item vermelho |
| **Onde cada doc mora** | `docs/ESTRUTURA.md` — raiz = vivo · `sessoes/` efêmero · `anexos/` html+pdf · `gates/` trilha | criar arquivo novo de contexto no fechamento em vez de escrever no Estado atual |

## Composição (que normas regem este projeto)

> Registrada em 17/08/2026 pelo seletor da skill `normas`. As superfícies
> foram derivadas do código (`apps/site` 6 páginas · `apps/web` com login ·
> `apps/admin` · rotas de API · scribe e assistente com entrada em linguagem
> natural · Stripe), não declaradas de memória.

```
Composição: estado=existente-com-doc · regime=pessoal · preset=livre · visibilidade=aberta
Ativas: [inst★2, dash, admin, api, bot] · Módulo: [billing] · Planejadas: []
Classe: A+B · Normas: NR-02 v1.0 · NR-03 v1.0 · NR-04 v1.0 · NR-06 v1.0 ·
        NR-07 v1.0 · NR-08 v1.0 · ISO-SEG v1.0 · ISO-LGPD v1.0 ·
        ISO-A11Y v1.0 · ISO-PERF v1.0 · ISO-OPS v1.0 · ISO-ENTREGA v1.0
        (todas com vigência 13/08/2026)
Aprovações: []
```

**De onde sai cada superfície**

| Superfície | Onde vive | Norma | Por quê |
|---|---|---|---|
| `inst` ★2 | `apps/site` | NR-02 | 6 páginas (home, sobre, planos, contato, privacidade, termos) = classe **INST-Vitrine**. ★2 liga `reduced-motion` como [DEVE] em tudo que anima |
| `dash` | `apps/web` | NR-03 | área logada de usuário final — a fronteira dash×admin é **quem opera**, e aqui quem opera é a clínica |
| `admin` | `apps/admin` | NR-04 | painel interno, quem opera é o dono do produto. Toda ação administrativa entra na trilha de auditoria |
| `api` | rotas de API | NR-06 | inclui o webhook cru do Stripe |
| `bot` | scribe + assistente IA | NR-08 | **entrada em linguagem natural** — é a superfície que se esconde dentro de outra e passa batido |
| `billing` | Stripe | NR-06 + NR-07 | módulo, não superfície: ativa o ciclo de vida da assinatura (preço no servidor, conciliação, dunning) |

**Classe A+B — as duas, não uma escada.** `A` = dado sensível (prontuário,
ditado clínico); `B` = dinheiro (assinatura). São eixos ortogonais e o grau
de cada ISO pega o requisito mais alto entre eles. E as **4 defesas** da
`integrar-servicos` (assinatura verificada, idempotência nos dois sentidos,
evento cru gravado, replay possível) valem por haver dinheiro —
independentemente da classe de dado, em qualquer modo de trabalho.

**`estado=existente-com-doc` é o que impede a adoção de virar mutirão**: a
norma aplica ao **trabalho novo**, imediatamente; ao que já existe, por
vigência — na próxima revalidação (W6) ou numa feature grande, com o prazo
de adequação anotado como dívida no `BUGS.md`. **Não** saia auditando o
projeto inteiro contra as 12 normas hoje.

## Estado atual  <!-- substituído ao fim de cada sprint pelo gate sincronizar-docs -->

> Instantâneo, não histórico. Log de bug mora em `docs/BUGS.md`. Esta seção
> responde: "o que a sessão anterior já sabia e eu não deveria reperguntar?"
> — **substitua, nunca acumule.** (O "Não repetir" do fim é a exceção: ali moram
> regras permanentes, que só saem quando o motivo delas deixa de valer.)
>
> Substituída em 20/08/2026, ao fim do **sprint 2 da `SPEC-ASSISTENTE-IA`**.
> Tamanho **medido com `awk`, não a olho** — e os dois números medem coisas
> diferentes, por isso vão separados: o **instantâneo** (até o "Não repetir")
> caiu de **113** para **103** linhas; a **seção inteira** subiu de **180** para
> **205**, e o crescimento está TODO no "Não repetir", que ganhou **duas regras
> permanentes** (o `refId` memoizado e as duas portas do grant). Isso não é
> dívida: o instantâneo é o que se substitui, e regra permanente só sai quando o
> motivo dela deixa de valer. ✅ **A dívida que a passada anterior deixou por
> escrito — 38 linhas de crescimento, com a instrução de que a próxima "deve
> engolir isso" — foi engolida por SUBSTITUIÇÃO, não por compressão**: o sprint 4
> da `SPEC-PRE-PENTEST` virou história e a explicação de por que cinco números
> dele envelheceram foi junto para a SPEC.

- 🟡 **Sprint 2 da `SPEC-ASSISTENTE-IA` — "medir o que já se gasta"**: os **três
  gates 🟢** (`testar-sistema:features`, 2 rodadas — a 1ª reprovou 🔴 ·
  `testar-sistema:falhas` · `verificar-seguranca:full`, 2 rodadas — a 1ª achou o
  S1). `progress` = **`in_progress`**, e é assim que tem de estar: **quem move
  para `done` é o `evaluator`**, e ele é o próximo passo. Entregue: `AiCallUsage`
  + `AiModelPrice` com RLS, `UsageSinkPort`, o retrofit no scribe e na
  importação, **4 migrations** e o script `ai-usage:report`. **13/13** criteria
  com evidência, **8/8** mutações matando teste.
- ⚠️ **Este sprint estreia o campo `gates_executados`** no JSON da SPEC — não
  existia em nenhuma SPEC deste repo. **Copie a forma, não reinvente**: ela está
  em `convencao_de_avaliacao.gates_executados`. É o campo que destrava o `done`.
- ☠️ **O gate de segurança achou o que o sprint deixou passar**: murou-se o
  **derivado** (`AiModelPrice`) e ficaram **UPDATE/DELETE abertos** no **número
  medido** (`AiCallUsage`) — **B385**. O conserto gerou **mecanismo, não só
  parede**: o guard de classe `packages/db/test/append-only-tem-muro.test.ts`,
  que **no dia em que nasceu achou sozinho a 8ª ocorrência** (**B386**).
- **Oito IDs novos, B380–B387** (a história de cada um no `BUGS.md`). **B385–B387
  corrigidos e verificados**; **B380–B384 abertos**, para o bloco pré-sprint-3 —
  todos do **leitor** (`ai-usage-report.mts`, o único critério sem rede
  automatizada) ou de código anterior. Nenhum perde dinheiro na gravação: todos
  fazem o relatório dizer `R$ 0,00` onde a resposta certa seria "não sei". A
  **B384** **não será consertada agora**, por decisão sua.
- **Suítes no fechamento, medidas com a árvore parada e EM SÉRIE** (paralelismo
  contra o mesmo Neon é o que gerou a B379): `@repo/contracts` **517/24** ·
  `@repo/core` **678/54** · `apps/web` **570 +6 skipped /59** · `@repo/db` com
  `RUN_DB_TESTS=1` **142, 0 skipped /18**. ⚠️ `check-types` da RAIZ segue
  vermelho por **B371** (ambiental). ☠️ **`@repo/core` NÃO é typechecado pelo
  CI** — foi por esse buraco que a **B377** chegou até o gate, e a B377 fechou o
  sintoma, não o buraco. Decisão de pipeline, sua, recomendada **antes do sprint
  3**, que mexe em `packages/core` de novo.
- **Decidido nesta sessão** (⚠️ **nenhum `D*` foi cunhado — `D131` em diante está
  livre**; numerar é ato seu): `whatsapp_intent` entra no `AI_USAGE_KINDS` e a
  fiação do `deepseek-intent` é do **sprint 3** — ☠️ **até lá o total medido é
  PISO, não custo** · **`P6` RESOLVIDO**: o port distingue "payload grande
  demais" de "provedor caiu", implementação no sprint 3, **antes** da queda
  automática da D128 · `AiModelPrice` **não** ganha UPDATE para o `zyma_admin`
  (preço se corrige por vigência nova, que é a série histórica da D111) · o
  índice redundante de `AiModelPrice` **fica** (consciente — não "conserte") ·
  erasure da LGPD roda **como painel** (`apps/admin`), não pelo runtime.
- **Escopo NOVO do sprint 3**: o **contador de perdas** (F4+F5 do gate de
  falhas). Hoje, se o Gemini parar de mandar `usageMetadata`, o custo medido cai
  a quase zero, **nada quebra e ninguém é avisado**.
- ⚠️ **Os `P*` passam a ser únicos no PROJETO, não por SPEC.** Havia colisão: o
  `P7` citado acima nesta seção era da `SPEC-PRE-PENTEST`, e a
  `SPEC-ASSISTENTE-IA` ia numerar o próprio `P7` por cima. A rodada nova pulou
  para **`P8`–`P12`**; **o próximo ID livre é `P13`**. Abertos de verdade: `P8`
  (fusível de host no relatório) e `P12` (duas listas manuais); `P9` só decidiu
  o *onde* da erasure — **a política de retenção POR TABELA continua sem
  resposta e precisa existir antes do sprint 7**.
- **Outras SPECs**: `SPEC-ASSISTENTE-IA` 1 `done` (commitado, `646f200`, no
  `origin`) · `SPEC-PRE-PENTEST` 1, 2, 3 e 4 `done` · `SPEC-ADMIN-OPERACAO` 12 e
  13 `in_progress`, 6 `pending`, 11 `archived`.
- **Árvore**: branch **`feat/assistente-ia-s2-medir-custo`** sobre `9f541cb`.
  **Nada do sprint 2 está commitado** — inclusive as 4 migrations, que **já foram
  aplicadas no Neon de DEV** e **não** em produção (o passo de produção é manual;
  ver a seção dos dois bancos). ☠️ Descrição de árvore envelhece em horas —
  confira com `git status`.
- **Em aberto**: de **313** IDs no `docs/BUGS.md`, **47 abertos com você**
  [🔴2 🟡20 🔵25] e **2 bloqueados esperando terceiro** (B25 templates na Meta ·
  B80 chave restrita do Stripe, depende do CNPJ). ⚠️ **B373 continua
  `corrigido`, não `verificado`** — falta merge. 🔴 **B374** (remoção do
  `bry-signature.ts`) segue aberta.
- ⚠️ **`python .claude/sessao.py --status` está apontando para o sprint ERRADO**:
  reporta `12 · SPEC-ADMIN-OPERACAO` como `in_progress`, com os gates
  `verificar-seguranca:piso` etc. — não o sprint 2 da `SPEC-ASSISTENTE-IA`, cujos
  gates são os três acima. **Do jeito que está, o `evaluator` vai cobrar os gates
  do sprint 12.** Acerte o marcador antes de chamá-lo. (Registrado nas duas
  rodadas do gate de segurança e ainda não corrigido.)
- 🔴 **DOIS agentes divergem do pacote por hash, e um deles é o `evaluator`** —
  que é justamente o próximo a rodar. A passada anterior registrava **um** só
  (`product-manager.md`, 14/15). ⚠️ **A cópia local do `evaluator` está ATRÁS do
  pacote, não customizada**: faltam-lhe **38 linhas**, entre elas a régua de que
  *criterion de UI se OBSERVA, não se descreve* (sem navegador, declare o limite
  e trate como não provado) e o tratamento do gate
  `testar-sistema:discriminacao`. Não recopiei: mexer no roster é seu.
  `python .claude/verificar_projeto.py --reparar` faz isso, se for o que você
  quer.
- **Ferramental em `.claude/`**: `sessao.py`, `verificar_projeto.py`,
  `bugs_abertos.py`, `spec_audit.py`. ⚠️ **`docs/BUGS-ABERTOS.md` é GERADO, nunca
  editado à mão** (`python .claude/bugs_abertos.py docs/BUGS.md -o
  docs/BUGS-ABERTOS.md`) — já esteve errado por **57 unidades** por ser mantido à
  mão, e **estava vencido de novo nesta passada** (dizia 300 linhas / 41 abertas
  contra 305 / 42 reais). **Editar arquivo exige rodar o `painel` antes.**
- **Não repetir** (a história de cada uma está no ID citado):
  - ☠️ **O contexto de consumo é injetado na CONSTRUÇÃO do adapter de IA — quem
    memoizar `buildLLM()` carimba TODAS as linhas de `AiCallUsage` com o `refId`
    do primeiro job do processo.** E **não quebra nada**: as somas do mês seguem
    certas, o total bate com a fatura, nenhum teste fica vermelho — só a
    atribuição POR RASCUNHO fica errada, que é justamente o que o sprint 7 vai
    desenhar em tela e o que decide repasse entre sócios. Cachear construtor
    parece otimização óbvia e barata; aqui é o `refId` de todo mundo virando um
    só. **Mesma família do B67**: defeito que o ESLint não pega, o teste não
    acende e a leitura casual do código aprova. Se precisar de cache, cacheie o
    que não carrega contexto — nunca o adapter já construído. **A razão longa já
    está no código, e esta linha é PONTEIRO, não cópia**:
    `apps/web/lib/scribe-services.ts:55-60` (o `buildLLM`) e o alerta em
    `AiCallContext` (`packages/core/src/ports/usage-sink.ts`), repetido nos dois
    adapters — *"uma instância serve a UM `refId`"*. ⚠️ **O que não existe é
    MECANISMO**: nada impede a memoização, nenhum teste acende, e por isso a
    regra mora aqui — hoje ela depende de alguém lembrar.
  - ☠️ **Neste banco TODA tabela é gravável pelo `zyma_app` por padrão, por DUAS
    portas — não só a tabela NOVA.** A porta nova é o `ALTER DEFAULT PRIVILEGES`
    (linhas 52-53 de `20260721000001_app_role_grants`), que alcança tudo que
    nascer depois. A porta ANTIGA é o `GRANT … ON ALL TABLES IN SCHEMA public`
    (linha 48 do MESMO arquivo), que alcançou de uma vez as **33 tabelas do
    `0_init`** — e dessas, até 20/08/2026, **só UMA tinha muro**. ⚠️ **A
    formulação "toda tabela NOVA nasce gravável" é INCOMPLETA, e o custo dela
    está medido**: `terms_acceptance` — evidência jurídica de consentimento, com
    IP, sem `tenantId` e sem RLS, onde o GRANT é a ÚNICA parede — passou **oito
    ocorrências** da classe despercebida, porque toda vez que alguém revisava a
    regra ela mandava olhar só para o que era novo. Tabela só-leitura exige
    `REVOKE` **e** entrada em `TABELAS_SO_LEITURA`
    (`packages/db/scripts/check-app-write-grants.mts`); tabela que se declara
    append-only tem ainda o guard de classe
    (`packages/db/test/append-only-tem-muro.test.ts`), que casa a PALAVRA e não o
    conceito — furo declarado, ver `P10`. ⛔ **Isto NÃO autoriza um REVOKE em
    massa nas 33**: boa parte tem mutação legítima e a varredura quebraria o
    produto (`P11`, decidido: não agora). **Lastro: B385, B386, B387**, mais as
    oito ocorrências anteriores que o guard de grants já lista.
  - ☠️ **NUNCA embutir o corpo do erro do provedor na mensagem da exceção NEM no
    `cause`.** Ele pode conter o payload enviado (prontuário, fala do paciente,
    telefone), e o **Sentry serializa a cadeia de `cause`** — tirar da string e
    pendurar no `cause` reabre a mesma porta por dentro. Forma certa:
    `Provedor HTTP <status>.` e `cause` só com erro **local**. ☠️ **NÃO use
    `bry-signature.ts` como exemplo bom** — esta linha já disse isso e era
    **falso**: a mensagem dele é limpa, mas ele passa 500 chars do corpo no
    `cause` em 4 sites. Quem quiser modelo, leia
    `packages/core/src/adapters/gemini-llm.ts` e o teste ao lado. **Lastro: 6
    adapters consertados** (2 no sprint 1 da `SPEC-ASSISTENTE-IA`, 4 no sprint 4
    da `SPEC-PRE-PENTEST`), **e o `bry` de pé por decisão do dono** — o adapter
    vai deixar de existir; mantê-lo reabre o item. A trava é
    `scripts/check-provider-error-body.mjs`, no `lint` da raiz, **e ela não pega
    indireção** (furos declarados no topo do script — foi assim que o `bry`
    escondeu o defeito). Ver **B373**.
  - ⚠️ **A tag `@spec:` vale no título do `it(` — em `describe(` ela NÃO é
    cobertura.** É o título do `it` que o `spec_audit` cruza e que o `evaluator`
    filtra; no `describe` a tag parece cobertura, conta zero e some na hora de
    provar. **Lastro: QUATRO ocorrências na MESMA sessão** (sprint 4 da
    `SPEC-PRE-PENTEST`) — (1) seis dos oito criteria na abertura; (2) o bloco de
    sabotagem promovido a permanente logo depois de o gate consertar; (3) a que
    o `sincronizar-docs` pegou; (4) o próprio arquivo escrito para consertar o
    achado da 1ª rodada do `evaluator`. ☠️ **Esta regra, escrita aqui, NÃO
    segurou nenhuma das quatro** — porque dependia de alguém lembrar. Por isso
    virou mecanismo: **`scripts/check-spec-tags.mjs`, ligado no `lint` da
    RAIZ**, com **4 furos declarados no topo do próprio script** (cobre grafia e
    não semântica · não entende `it.each` · não sabe se o criterion existe ·
    escopo `*.test.ts(x)` em `apps/` e `packages/`). Provado nos dois sentidos:
    tag no `describe` → exit 1 com arquivo e linha; corrigida → exit 0. **A
    regra fica porque explica o porquê; quem impede é o script.**
  - ☠️ **Lista de endereços num prompt é PISTA, nunca INVENTÁRIO — ela FECHA a
    busca sem avisar.** Quatro agentes trabalharam por uma lista de três e nenhum
    dos três era o que importava. **A pergunta certa é "QUEM MAIS PRODUZ ISTO?"**,
    e ela é um `grep`. ⚠️ **Prova parcial não sustenta afirmação total** — irmã da
    armadilha de escopo do **B371**, e foi ela que achou os três sites da B373.
  - ☠️ **Trava por varredura de texto cobre GRAFIA, não COMPORTAMENTO** nesta base
    (`check-fuso.mjs`, 6 furos declarados no próprio script). Quem propuser trava
    nova por `grep` **declara os furos no primeiro dia ou não a propõe**. O
    `check-audit-actions.mjs` foi **avaliado e RECUSADO** — não o reproponha
    (**B368**).
  - ☠️ **Não mexer nas duas escolhas do lease do scribe** (razão escrita nos
    arquivos): o perdedor devolve **409, não 200**, e o **fail-open** fica aberto
    — o lease é guarda de **custo**, não invariante de segurança. E **não propor
    teste de banco atrás de `RUN_DB_TESTS=1`** para o SQL dele: recusado, porque
    `packages/db` já tem 104 testes skipped e teste que ninguém roda é cobertura
    cega (**B369**).
  - **Não preencher `gates` retroativamente** no `SPEC-admin.json` nem no
    `SPEC-CORRECOES-BETA.json` (7/7 `done` os dois) — o achado do `spec_audit`
    sobre eles é **esperado**; não abra bug. **Não taggear as SPECs antigas com
    `@spec:AC-…`** — a `SPEC-ASSISTENTE-IA` **estreia a convenção**, e o **sprint
    4 da `SPEC-PRE-PENTEST` também a adota** (⚠️ esta linha dizia "e é a única
    que a usa", e envelheceu no mesmo dia). São **duas** SPECs; o resto continua
    sem tag de propósito. **Não substituir o `.claude/settings.json`** (mudança ali é
    **MERGE**). **Não reescrever** os status `fechado` antigos nem classificar a
    coluna Tipo das linhas antigas.
  - **Não "consertar"** `apps/web/app/api/deepgram/token/route.ts:33` (código de
    franquia num 402): **não tem consumidor no app**, e código estável em 402 é
    design correto de API. Deliberado, 17/08.
  - **Não abrir ID no `BUGS.md` para achado que nasce e morre dentro do sprint** —
    precedente já aplicado a **oito** achados (os cinco do sprint 3 da
    `SPEC-PRE-PENTEST`; o F2, o **E1** e o **E2** do sprint 1 do assistente — e os
    dois últimos nasceram na AVALIAÇÃO, não em gate, o que não muda a régua).
    ID é para o defeito que **sobreviveu**; o que
    nasceu e morreu tem sua evidência no relatório do gate. Contagem inflada por
    trabalho que funcionou é o que faz o rollup mentir.

## 🔴 Dois bancos Neon desde 07/08/2026. Migration em dev NÃO chega em produção sozinha.

Até 06/08 eram a mesma instância; **07/08 separou** produção para um endpoint
próprio, depois do incidente abaixo. A matriz completa de variável×papel está
em `docs/ENVS-POR-APP.md` — resumo:

| | dev | produção |
|---|---|---|
| Endpoint | `ep-falling-mouse-ac8j4kxb` | `ep-solitary-paper-acgp34ew` |
| Região / PG | sa-east-1 / 17 | sa-east-1 / 17 |
| `zyma_admin` | não existe | existe |
| `PlanPricing` | 6 linhas (Stripe test) | vazio — espera o Stripe live |
| Clínicas/contas | de teste | vazio, como deve ser |

`DIRECT_URL` significa **"sem pooler"**, não "como owner": na Vercel os dois
(`DATABASE_URL`/`DIRECT_URL`) levam o papel restrito; o `neondb_owner` **nunca
sai da máquina**. Os comentários do código que dizem "em dev … em produção"
(`grant-admin-write.sql`, `provision-admin-role.sql`,
`business-data-access.ts`, `check-admin-access.mjs`) falam do **papel**, e
continuam certos — mas hoje o papel também implica banco diferente.

> **06/08/2026, 21:40 — o banco (então único) foi APAGADO.** Um
> `prisma migrate diff` com `--shadow-database-url` apontado para o
> `DIRECT_URL`. `--shadow-database-url` autoriza o Prisma a **resetar** o
> banco apontado: ele dropou tudo, reaplicou as 30 migrations e devolveu o
> diff. 57 tabelas zeradas, incluindo `organization`, `user`, `Patient` e
> `AdminUser`. A janela de restauração do Neon começava **depois** do dano.
> Nada voltou. A separação de bancos do dia seguinte é consequência direta
> disto — não elimina o risco de dropar, só tira a produção da linha de fogo
> de um comando rodado em dev.

Por isso: **toda operação de banco continua sendo tratada como arriscada, em
QUALQUER dos dois.** Não existe "é dado de teste, tudo bem" nem em dev — as
contas QA e o histórico de sondas deste projeto vivem lá. Antes de qualquer
comando que toque schema, conferir se ele pode dropar — e um hook
(`.claude/hooks/bloqueia-reset-de-banco.mjs`) barra `--shadow-database-url`,
`prisma migrate reset` e `prisma db push` antes de executarem, nos dois
bancos igualmente (o hook não distingue).

Para gerar o SQL de uma migration, a forma **offline**, que não conecta em
banco nenhum:

```
prisma migrate diff --from-schema-datamodel <antigo>.prisma \
  --to-schema-datamodel <novo>.prisma --script
```

**Aplicar em dev não aplica em produção.** Migration rodada por
`pnpm --filter @repo/db migrate:deploy` (ou `prisma migrate deploy` direto)
lê o bloco de dev do `packages/db/.env` — produção fica intocada até alguém
rodar o passo manual abaixo. Já aconteceu de duas migrations ficarem
pendentes em produção por dias (B47 e o `searchKey` do sprint 7, ambas
fechadas em 07/08 num único `migrate:prod` — um `migrate deploy` aplica
TUDO que está pendente, não uma migration por vez).

**Rotina para migrar produção** (`packages/db/scripts/migrate-prod.mts` —
único caminho, só sabe rodar `migrate deploy`, exige digitar o host de
destino antes de aplicar):

1. Descomentar o bloco `#Prod` em `packages/db/.env`.
2. `pnpm --filter @repo/db migrate:prod <host>` — o `<host>` é o hostname do
   `DIRECT_URL` de produção sem o domínio (hoje `ep-solitary-paper-acgp34ew`);
   o script imprime o alvo e recusa seguir se o que você digitou não bater.
3. **Comentar o bloco de volta na mesma hora.** Enquanto ativo, tudo que lê
   aquele `.env` fala com produção como `neondb_owner`, fora da RLS.

## Regras para todo agente, toda sessão

1. **Contexto antes de código**: rode a skill `contexto-projeto` — Passo 0
   (modo de trabalho, tipo, workflow) e briefing (≤20 linhas) antes de
   implementar. Divergência doc↔código se REPORTA, nunca se resolve em
   silêncio.
2. **Gates antes de `done`**: o campo `gates` do sprint na SPEC lista o que
   precisa ter rodado e passado. Aqui **toda** feature que toca paciente,
   prontuário, documento, upload ou pagamento sobe `verificar-seguranca`
   para full — não é opcional por modo de sessão. Gate vermelho ou sem
   relatório bloqueia o fechamento. **O relatório é um arquivo**, escrito
   por quem RODOU o gate: `docs/gates/<sprint>-<gate>.md`, com data,
   veredito, o que foi exercido e os achados. O `:` do nome do gate vira
   `-` (`4-verificar-seguranca-full.md`) — `:` é ilegal em nome de arquivo
   no Windows. Relato em conversa não é relatório.
3. **Trabalhe pela SPEC**: implemente a feature designada, com seus casos
   alternativos e acceptance criteria. Escopo fora da SPEC = perguntar antes.
   **Nenhum sprint entra em `review` sem `acceptance_criteria`.** Quem os
   escreve é o `product-manager`, na **abertura** do sprint — antes do coder.
   Coder que receber sprint sem critério **para antes de codar** e chama o
   `product-manager`; `evaluator` que receber sprint sem critério devolve para
   `in_progress` sem avaliar. Critério escrito **depois** da implementação é
   prova mais fraca — descreve o que foi feito, não o que era preciso: se for
   inevitável, nasce marcado com data e motivo, e o `evaluator` o trata como
   tal. Régua para escrever: critério é o que se **roda**, com o resultado
   observável dito; lista em que tudo passa é lista escrita para caber.
4. **Git**: padrão da skill `boas-praticas-git-codigo` — branch própria
   `tipo/spec-ref-slug`, conventional commits, PR pelo template com
   briefing. NUNCA force push; NUNCA commitar segredo. Base é `dev`.
5. **Código**: anatomia de módulos do `docs/arquitetura-mvp.md`; TS strict;
   validação na borda com Zod em `packages/contracts` (o mesmo schema serve
   cliente e servidor); comentários no padrão da skill `documentar-codigo`.
6. **UI**: só tokens do design system; estados completos (loading, vazio,
   erro, sucesso); mobile ~375px verificado; autoauditoria com
   `conserta-design-ruim` + `acessibilidade` antes do PR. Dashboard e painel
   admin passam pela skill `design-dashboards` (blueprint antes de código)
   **uma vez por redesenho de painel, não por sprint**: ela desenha o
   CONJUNTO das telas, e sprint que acrescenta seção a um painel já
   desenhado herda o blueprint em vez de refazê-lo.
7. **Fim de tarefa**: acceptance criteria RODADOS, `progress` da SPEC
   atualizado, docs tocadas se contrato mudou.

## Invariantes clínicas e legais (não se negocia por sprint)

Estas nasceram de decisão registrada e o código as fiscaliza. Quebrar
qualquer uma é bug 🔴, não escolha de implementação.

1. `ProntuarioEntry` só nasce de `approveDraft`, com `contentHash`, e **não
   tem `updatedAt`**. Depois de 30 min ou da assinatura ICP (o que vier
   primeiro), a correção é por **adendo** — que também não se edita nem se
   apaga.
2. Quem aprova é quem conduziu o encontro; quem assina é quem aprovou; quem
   emite documento é quem conduziu. Tudo fail-closed no servidor.
3. Conteúdo clínico só sai de `apps/web/lib/clinical-access.ts` —
   `scripts/check-clinical-access.mjs` **falha o build** se for lido de outro
   lugar. Metadado (existência, data, contagem, `contentHash`) ≠ conteúdo.
4. Prontuário e documento **nunca** são apagados — retenção de 20 anos
   (CFM 1.821/2007). Paciente se **arquiva**; hard delete só quando nada
   está vinculado.
5. Consentimento só é gravado quando o ato consentido aconteceu, com `scope`
   e `termVersion` próprios. Não se registra na trilha um ato que não houve.
6. PDF original nunca é sobrescrito: assinatura escreve em chave nova.
7. O `apps/admin` **não vê dado clínico**. `scripts/check-admin-access.mjs`
   reprova o **lint** (não o build) se qualquer arquivo importar `@repo/db`
   fora de `lib/business-data-access.ts`. Toda tabela nova entra na allowlist.
8. Auditoria do admin é fail-closed: sem `recordAdminAudit`, sem dado.
9. Datas passam por `apps/web/lib/date-format.ts` com fuso da clínica. A
   regra de ESLint proíbe `toLocaleDateString`/`format`/`startOf*` crus em
   `app/**` e `lib/**` — a Vercel roda em UTC e isso já carimbou hora errada
   em documento assinado uma vez (B9).
10. Nada de conteúdo de IA em modo demonstração vira registro aprovado — o
    `DEMO_MARKER` bloqueia `approveSession`.

## Agentes do time

Roster em `.claude/agents/` (15 agentes). Ciclo: `product-manager`
(PRD/SPEC/escopo) → `design`/`design-mobile` → coder conforme
`coder_agent_id` da SPEC (`frontend-developer`, `backend-developer`,
`fullstack-developer`, `node-developer`, `python-developer`,
`ai-developer`, `infra-developer`) → `design-review` (se UI) →
`qa-tester` (roda suítes e cenários de falha) e `security-auditor` (se
auth/pagamento/dado sensível) → `evaluator` (valida acceptance criteria,
cobra os gates e atualiza `progress` — **não roda os gates nem conserta**)
→ `docs-writer` (sync).

## Skills instaladas

Processo: `criar-prd` · `criar-specs` · `contexto-projeto` ·
`design-system-figma` · `criar-design-system` · `design-dashboards` ·
`boas-praticas-git-codigo` · `modular-arquitetura` · `documentar-codigo` ·
`verificar-seguranca` · `testar-sistema` · `corrigir-bugs` · `pentest`
(opt-in) · `configurar-ci-cd` · `consultar-stacks`.
Ecossistema: `conserta-design-ruim` · `acessibilidade` · `anima-ai` ·
`3d-wow` · `copywriting-persuasivo` · `metadata-seo` ·
`arquitetura-software` · `proposta-comercial`.

## Restrições do projeto

- **Orçamento de infra: free tier, com duas exceções conscientes.** Não há
  verba mensal de infraestrutura. Os gastos aceitos são **crédito de IA** e
  **crédito de assinatura ICP-Brasil (BRy)** — os dois em modelo de recarga
  automática, porque são custo variável atrelado a uso clínico real. A
  assinatura médica custa 1,10 crédito por documento, já com os metadados
  (decisão D49). Consequências práticas, não teóricas:
  - Antes de propor serviço novo, confirmar que tem free tier que atende —
    e dizer qual é o teto. Serviço sem free tier precisa de aprovação.
  - **S3**: o free tier são 5 GB por 12 meses. Feature que guarda arquivo
    em volume (ex.: migração de acervo em foto) tem custo real e precisa de
    teto declarado.
  - **Neon**: free tier limita horas de compute. Cron de alta frequência
    acorda o banco — o RUNBOOK do WhatsApp já registra isso.
  - **IA**: preferir Gemini (chave gratuita) ao Anthropic enquanto não
    houver crédito. `LLM_ADAPTER` controla, e o kill-switch tem precedência
    (B7).
  - Rate limit em memória (`Map`) é dívida conhecida; a troca prevista é
    Upstash Redis, que tem free tier.
- **Compliance**: LGPD + dado de saúde (art. 5º, II) · CFM 1.821/2007
  (prontuário, 20 anos) · CFM 2.381/2024 (documento eletrônico) ·
  ICP-Brasil / Lei 14.063/2020 para assinatura.
- **Idioma**: código e identificadores em inglês; comentários, doc, copy de
  interface e mensagem de erro em **pt-BR**.
- **Bloqueios de go-live** (ver `docs/CHECKLIST-LANCAMENTO.md`): política de
  privacidade e termos em rascunho (`NEXT_PUBLIC_TERMS_DRAFT=1`) pendentes
  de revisão jurídica · assinatura ICP em mock (tarja "SEM VALIDADE") ·
  termo de consentimento de gravação com texto placeholder. Consentimento
  colhido sobre placeholder não sustenta base legal.

## Pendências estruturais (não implemente em cima sem checar)

Quatro coisas estão paradas esperando terceiros ou decisão. Agente que
encontrar código relacionado deve REPORTAR, não "consertar" nem construir
em cima achando que é descuido.

| Item | Estado | Espera |
|---|---|---|
| **Assinatura ICP-Brasil** | mock, com tarja "SEM VALIDADE" no PDF | **DESTRAVADA em 31/07/2026** — a BRy respondeu, conta criada, 10 créditos de homologação. Era o sprint 7 da SPEC-WEB-SITE; **removido de lá em 20/08/2026** por decisão do dono — vira **SPEC própria**, a escrever depois da `SPEC-ASSISTENTE-IA` (levantamento preservado em `docs/specs/RASCUNHO-SPEC-ICP-BRASIL.md`). **Continua bloqueando go-live** até aquela SPEC fechar: documento assinado por mock é juridicamente nulo. |
| **IA (LLM)** | Gemini com chave gratuita; Anthropic sem crédito | crédito. `LLM_ADAPTER` controla e o kill-switch tem precedência. |
| **Importação de acervo em LOTE** (SPEC-WEB-SITE sprint 3) | **stand-by**, decidido em 30/07/2026 | o ICP. Ver abaixo. |
| **Conta Stripe de produção** (e a permissão da chave do painel) | a config de produção do Stripe está deliberadamente por ÚLTIMO | o cadastro de **CNPJ e pessoa física** que vincula a conta. Decisão do dono, 11/08/2026. Ver abaixo. |

**Por que a importação em lote parou:** migrar acervo existe para justificar
a clínica trocar de sistema. Enquanto o prontuário não tem assinatura com
validade jurídica, migrar o acervo para cá não resolve o problema dela —
ela continua dependendo do papel. Construir o lote agora seria investir na
ponta errada da corrente.

**O que continua de pé:** os sprints 1 e 2 estão mergeados e o caminho de
**foto única** existe (anexar, extrair, revisar, exportar). O stand-by é só
do lote — não desfaça o que está no ar.

**Por que o Stripe de produção ficou por último:** vincular a conta depende
do cadastro de CNPJ e pessoa física, que está em andamento. Até isso fechar,
**nada de produção do Stripe é acionável** — e agente nenhum deve tratar isso
como descuido de configuração nem tentar contornar em código.

⚠️ **O que fica pendurado nessa espera, e quebra em silêncio se for esquecido:**
a **restricted key do painel precisa de `subscriptions.write`**. Ela hoje tem
escrita só em Prices, Products e Subscription Schedules — e `Subscription
Schedules` **não é** `Subscriptions` na matriz do Stripe. **Suspender uma
clínica** (`apps/admin/lib/stripe-admin.ts`) chama `subscriptions.update` para
pausar a cobrança, então a operação **funciona em dev e falha na primeira
suspensão real em produção**. Em dev a chave é a `sk_test_` completa do web
como stand-in, que é justamente o que esconde o problema aqui.

O caminho, quando a conta existir: Dashboard → Developers → API keys → a chave
restrita → **Subscriptions: Write** e **Invoices: Read**. A segunda entrou em
13/08/2026 com a D68: o Financeiro lê FATURAS PAGAS para saber quanto entrou de
verdade — a alternativa (plano × assentos × preço) é o que *deveria* ser cobrado e
ignora inadimplência, cupom e reembolso, que são as três coisas que corroem margem. Confirmar no mesmo passo que ela **não**
ganhou `Customers` nem `Invoices` junto. Depois de mexer, atualizar
`docs/specs/SEGURANCA-ADMIN.md:159-160` e o docblock de `stripe-admin.ts`, que
passariam a mentir. O erro do painel já **nomeia essa permissão** no texto, para
quem estiver de plantão não investigar rede e id de assinatura à toa.

**Antes de descongelar** a importação em lote, revisitar três coisas nesta ordem: o teto de
`ai_imports` (hoje `"unlimited"` em todo plano, e o orçamento é free tier);
a estratégia de storage (guardar original × comprimir × expirar por janela);
e o `pre_requisito_bloqueante` A-1 registrado no sprint 3.
